/**
 * Blackwing Station 2 — Gemini Permanent Development Agent Adapter
 *
 * Server-side @google/genai adapter enforcing:
 *  - Automatic model discovery with free-tier eligibility filtering
 *  - Strict $0 spend guard (allowPaidFallback === false hard-enforced)
 *  - Rolling RPM / daily RPD / estimated TPM quota monitoring persisted in a confined ledger
 *  - Credential isolation (process.env.GEMINI_API_KEY only; never logged or serialized)
 *  - Injectable transport for offline mock integration tests
 */

import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

export interface DiscoveredModel {
  name: string;
  displayName?: string;
  supportedActions: string[];
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  freeTierEligible: boolean;
  rejectionReason?: string;
}

export interface FreeQuotaLimits {
  /** Hard safety ceiling below published free-tier RPM */
  maxRequestsPerMinute: number;
  /** Hard safety ceiling below published free-tier RPD */
  maxRequestsPerDay: number;
  /** Hard safety ceiling for estimated daily tokens */
  maxEstimatedTokensPerDay: number;
  /** Must remain false to guarantee $0 additional spending */
  allowPaidFallback: false;
}

export interface QuotaLedgerState {
  utcDate: string;
  requestsToday: number;
  estimatedTokensToday: number;
  recentRequestTimestampsMs: number[];
  blockedPaidFallbackAttempts: number;
  lastModelSelected: string | null;
}

export interface GeminiClientTransport {
  listModels(): Promise<
    Array<{
      name?: string;
      displayName?: string;
      supportedActions?: string[];
      inputTokenLimit?: number;
      outputTokenLimit?: number;
    }>
  >;
  generateText(params: {
    model: string;
    prompt: string;
    systemInstruction?: string;
    maxOutputTokens?: number;
  }): Promise<{
    text: string;
    promptTokens?: number;
    outputTokens?: number;
  }>;
}

export class PaidFallbackDisabledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaidFallbackDisabledError';
  }
}

export class FreeQuotaExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FreeQuotaExceededError';
  }
}

export const DEFAULT_FREE_QUOTA_LIMITS: FreeQuotaLimits = {
  maxRequestsPerMinute: 10,
  maxRequestsPerDay: 200,
  maxEstimatedTokensPerDay: 250_000,
  allowPaidFallback: false,
};

/**
 * Preferred rotation order for Smart Free-Tier Model Switcher ($0 spend).
 * Automatically rotates to the next healthy free model if a model hits 429 / RPM cooldown.
 * Paid-only / legacy deprecated models remain permanently blocked below.
 */
export const PREFERRED_FREE_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemma-4-31b-it',
  'gemma-3-27b-it',
];

const BLOCKED_MODEL_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /gemini-1\.0|gemini-1\.5|gemini-2\.0/i, reason: 'Deprecated legacy model family' },
  { pattern: /gemini-4-(neon|carbon|argon)/i, reason: 'Paid-tier or preview flagship model blocked under $0 policy' },
  { pattern: /imagen|veo|lyria|embedding|aqa|bison|gecko/i, reason: 'Non-text or paid media generation model' },
  { pattern: /-pro(-|$)|ultra/i, reason: 'Pro/Ultra tier blocked when allowPaidFallback is false' },
];

export function normalizeModelId(rawName: string): string {
  return rawName.replace(/^models\//i, '').trim();
}

export function classifyModelForFreeTier(model: {
  name?: string;
  displayName?: string;
  supportedActions?: string[];
  inputTokenLimit?: number;
  outputTokenLimit?: number;
}): DiscoveredModel {
  const name = normalizeModelId(model.name ?? '');
  const actions = Array.isArray(model.supportedActions) ? model.supportedActions : [];

  if (!name) {
    return {
      name: '',
      displayName: model.displayName,
      supportedActions: actions,
      freeTierEligible: false,
      rejectionReason: 'Missing model identifier',
    };
  }

  if (actions.length > 0 && !actions.some((a) => /generateContent/i.test(a))) {
    return {
      name,
      displayName: model.displayName,
      supportedActions: actions,
      inputTokenLimit: model.inputTokenLimit,
      outputTokenLimit: model.outputTokenLimit,
      freeTierEligible: false,
      rejectionReason: 'Does not support generateContent',
    };
  }

  for (const rule of BLOCKED_MODEL_PATTERNS) {
    if (rule.pattern.test(name)) {
      return {
        name,
        displayName: model.displayName,
        supportedActions: actions,
        inputTokenLimit: model.inputTokenLimit,
        outputTokenLimit: model.outputTokenLimit,
        freeTierEligible: false,
        rejectionReason: rule.reason,
      };
    }
  }

  const isKnownFreeSafe =
    PREFERRED_FREE_MODELS.includes(name) ||
    /^gemini-(2\.5|3(\.\d+)?|4)-.*(flash|hydrogen|lite)/i.test(name) ||
    /^gemma-[34]-.*-it$/i.test(name);

  if (!isKnownFreeSafe) {
    return {
      name,
      displayName: model.displayName,
      supportedActions: actions,
      inputTokenLimit: model.inputTokenLimit,
      outputTokenLimit: model.outputTokenLimit,
      freeTierEligible: false,
      rejectionReason: 'Not on verified free-tier model allowlist ($0 policy)',
    };
  }

  return {
    name,
    displayName: model.displayName,
    supportedActions: actions,
    inputTokenLimit: model.inputTokenLimit,
    outputTokenLimit: model.outputTokenLimit,
    freeTierEligible: true,
  };
}

export function createLiveGoogleGenAITransport(apiKey: string): GeminiClientTransport {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  return {
    async listModels() {
      const results: Array<{
        name?: string;
        displayName?: string;
        supportedActions?: string[];
        inputTokenLimit?: number;
        outputTokenLimit?: number;
      }> = [];
      const pager = await ai.models.list();
      for await (const m of pager) {
        results.push({
          name: m.name,
          displayName: m.displayName,
          supportedActions: m.supportedActions,
          inputTokenLimit: m.inputTokenLimit,
          outputTokenLimit: m.outputTokenLimit,
        });
      }
      return results;
    },

    async generateText(params) {
      const response = await ai.models.generateContent({
        model: params.model,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          maxOutputTokens: params.maxOutputTokens,
        },
      });
      const usage = response.usageMetadata;
      return {
        text: response.text ?? '',
        promptTokens: usage?.promptTokenCount,
        outputTokens: usage?.candidatesTokenCount,
      };
    },
  };
}

export interface GeminiAdapterOptions {
  transport?: GeminiClientTransport;
  limits?: Partial<FreeQuotaLimits>;
  ledgerFilePath?: string;
  nowFn?: () => number;
}

export interface FreeModelSlot {
  model: string;
  family: 'gemini' | 'gemma';
  status: 'ready' | 'cooldown';
  cooldownRemainingSec: number;
}

export interface FailoverAttempt {
  model: string;
  reason: string;
}

export function isRecoverableModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /\b(429|503|500|404)\b|resource_exhausted|rate[_\s-]*limit|quota|too many requests|overloaded|not found|unavailable/i.test(
    msg,
  );
}

export class BlackwingGeminiAdapter {
  private readonly transport: GeminiClientTransport | null;
  private readonly limits: FreeQuotaLimits;
  private readonly ledgerFilePath: string | null;
  private readonly nowFn: () => number;
  private readonly cooldownDurationMs: number;
  private readonly modelCooldownsMs = new Map<string, number>();
  private ledger: QuotaLedgerState;
  private discoveredModels: DiscoveredModel[] = [];

  constructor(options: GeminiAdapterOptions = {}) {
    if ((options.limits as { allowPaidFallback?: boolean } | undefined)?.allowPaidFallback === true) {
      throw new PaidFallbackDisabledError(
        'Blackwing $0 spend policy forbids enabling allowPaidFallback.',
      );
    }

    this.limits = {
      ...DEFAULT_FREE_QUOTA_LIMITS,
      ...options.limits,
      allowPaidFallback: false,
    };
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.cooldownDurationMs = 60_000;
    this.ledgerFilePath = options.ledgerFilePath ?? null;
    this.ledger = this.loadLedger();

    if (options.transport) {
      this.transport = options.transport;
    } else {
      const envKey = process.env.GEMINI_API_KEY?.trim();
      const paidEnv = process.env.ALLOW_PAID_FALLBACK?.trim().toLowerCase();
      if (paidEnv === 'true' || paidEnv === '1') {
        throw new PaidFallbackDisabledError(
          'ALLOW_PAID_FALLBACK=true is rejected by Blackwing $0 spend policy.',
        );
      }
      this.transport = envKey ? createLiveGoogleGenAITransport(envKey) : null;
    }
  }

  public isConfigured(): boolean {
    return this.transport !== null;
  }

  public getLimits(): FreeQuotaLimits {
    return { ...this.limits };
  }

  public getFreeRotationPool(): FreeModelSlot[] {
    const now = this.nowFn();
    const seen = new Set<string>();
    const ordered: string[] = [];

    for (const model of PREFERRED_FREE_MODELS) {
      if (!seen.has(model)) {
        seen.add(model);
        ordered.push(model);
      }
    }
    for (const discovered of this.discoveredModels) {
      if (discovered.freeTierEligible && !seen.has(discovered.name)) {
        seen.add(discovered.name);
        ordered.push(discovered.name);
      }
    }

    return ordered.map((model) => {
      const until = this.modelCooldownsMs.get(model) ?? 0;
      const remainingMs = Math.max(0, until - now);
      if (remainingMs === 0 && until > 0) {
        this.modelCooldownsMs.delete(model);
      }
      return {
        model,
        family: model.toLowerCase().startsWith('gemma') ? 'gemma' : 'gemini',
        status: remainingMs > 0 ? 'cooldown' : 'ready',
        cooldownRemainingSec: Math.ceil(remainingMs / 1000),
      };
    });
  }

  public getQuotaSnapshot(): {
    utcDate: string;
    requestsInLastMinute: number;
    maxRequestsPerMinute: number;
    requestsToday: number;
    maxRequestsPerDay: number;
    estimatedTokensToday: number;
    maxEstimatedTokensPerDay: number;
    allowPaidFallback: false;
    blockedPaidFallbackAttempts: number;
    lastModelSelected: string | null;
    configured: boolean;
    rotationPool: FreeModelSlot[];
  } {
    this.rollWindow();
    return {
      utcDate: this.ledger.utcDate,
      requestsInLastMinute: this.ledger.recentRequestTimestampsMs.length,
      maxRequestsPerMinute: this.limits.maxRequestsPerMinute,
      requestsToday: this.ledger.requestsToday,
      maxRequestsPerDay: this.limits.maxRequestsPerDay,
      estimatedTokensToday: this.ledger.estimatedTokensToday,
      maxEstimatedTokensPerDay: this.limits.maxEstimatedTokensPerDay,
      allowPaidFallback: false,
      blockedPaidFallbackAttempts: this.ledger.blockedPaidFallbackAttempts,
      lastModelSelected: this.ledger.lastModelSelected,
      configured: this.isConfigured(),
      rotationPool: this.getFreeRotationPool(),
    };
  }

  public async discoverModels(): Promise<{
    eligible: DiscoveredModel[];
    rejected: DiscoveredModel[];
    recommendedModel: string | null;
  }> {
    if (!this.transport) {
      throw new Error(
        'Gemini transport is not configured. Set GEMINI_API_KEY in secure local environment or pass a mock transport for tests.',
      );
    }

    const rawList = await this.transport.listModels();
    const classified = rawList.map(classifyModelForFreeTier);

    const eligible = classified
      .filter((m) => m.freeTierEligible)
      .sort((a, b) => {
        const idxA = PREFERRED_FREE_MODELS.indexOf(a.name);
        const idxB = PREFERRED_FREE_MODELS.indexOf(b.name);
        const rankA = idxA === -1 ? 999 : idxA;
        const rankB = idxB === -1 ? 999 : idxB;
        if (rankA !== rankB) return rankA - rankB;
        return a.name.localeCompare(b.name);
      });

    const rejected = classified.filter((m) => !m.freeTierEligible);
    this.discoveredModels = [...eligible, ...rejected];
    const recommendedModel = eligible[0]?.name ?? null;
    if (recommendedModel) {
      this.ledger.lastModelSelected = recommendedModel;
      this.saveLedger();
    }

    return { eligible, rejected, recommendedModel };
  }

  public async generate(params: {
    prompt: string;
    systemInstruction?: string;
    preferredModel?: string;
    maxOutputTokens?: number;
  }): Promise<{
    model: string;
    text: string;
    estimatedTokensUsed: number;
    quotaRemainingToday: number;
  }> {
    if (!this.transport) {
      throw new Error('Gemini adapter is unconfigured (no GEMINI_API_KEY in local environment).');
    }

    this.rollWindow();

    // Enforce preferredModel free-tier check if explicitly requested
    let selectedModel = params.preferredModel ? normalizeModelId(params.preferredModel) : null;
    if (selectedModel) {
      const check = classifyModelForFreeTier({ name: selectedModel });
      if (!check.freeTierEligible) {
        this.ledger.blockedPaidFallbackAttempts += 1;
        this.saveLedger();
        throw new PaidFallbackDisabledError(
          `Model "${selectedModel}" blocked (${check.rejectionReason}). Paid fallback is permanently disabled ($0 policy).`,
        );
      }
    } else {
      if (this.discoveredModels.length === 0) {
        const discovery = await this.discoverModels();
        selectedModel = discovery.recommendedModel;
      } else {
        selectedModel =
          this.discoveredModels.find((m) => m.freeTierEligible)?.name ?? null;
      }
      if (!selectedModel) {
        throw new PaidFallbackDisabledError(
          'No free-tier eligible Gemini models discovered; paid fallback is disabled ($0 policy).',
        );
      }
    }

    const estimatedPromptTokens = this.assertQuotaBudget(params.prompt, params.systemInstruction);

    const res = await this.transport.generateText({
      model: selectedModel,
      prompt: params.prompt,
      systemInstruction: params.systemInstruction,
      maxOutputTokens: params.maxOutputTokens,
    });

    return this.recordUsageAndFormat(selectedModel, res, estimatedPromptTokens);
  }

  /**
   * Smart Free-Tier Model Switcher ($0 spend):
   * Automatically rotates across free Gemini and Gemma models on HTTP 429 / rate-limit /
   * quota / unavailable responses, placing stalled models on temporary cooldown.
   * Paid models remain permanently blocked.
   */
  public async generateWithFreeFailover(params: {
    prompt: string;
    systemInstruction?: string;
    preferredModel?: string;
    maxOutputTokens?: number;
  }): Promise<{
    model: string;
    text: string;
    estimatedTokensUsed: number;
    quotaRemainingToday: number;
    switchedFrom: FailoverAttempt[];
  }> {
    if (!this.transport) {
      throw new Error('Gemini adapter is unconfigured (no GEMINI_API_KEY in local environment).');
    }

    this.rollWindow();

    const candidates: string[] = [];
    if (params.preferredModel && params.preferredModel !== 'auto') {
      const normalized = normalizeModelId(params.preferredModel);
      const check = classifyModelForFreeTier({ name: normalized });
      if (!check.freeTierEligible) {
        this.ledger.blockedPaidFallbackAttempts += 1;
        this.saveLedger();
        throw new PaidFallbackDisabledError(
          `Model "${normalized}" blocked (${check.rejectionReason}). Paid fallback is permanently disabled ($0 policy).`,
        );
      }
      candidates.push(normalized);
    }

    const pool = this.getFreeRotationPool();
    for (const slot of pool) {
      if (slot.status === 'ready' && !candidates.includes(slot.model)) {
        candidates.push(slot.model);
      }
    }
    // If every slot is in cooldown, retry in priority order only if none are ready
    if (candidates.length === 0) {
      for (const slot of pool) {
        if (!candidates.includes(slot.model)) {
          candidates.push(slot.model);
        }
      }
    }

    const estimatedPromptTokens = this.assertQuotaBudget(params.prompt, params.systemInstruction);
    const switchedFrom: FailoverAttempt[] = [];
    let lastError: unknown = null;

    for (const candidate of candidates) {
      try {
        const res = await this.transport.generateText({
          model: candidate,
          prompt: params.prompt,
          systemInstruction: params.systemInstruction,
          maxOutputTokens: params.maxOutputTokens,
        });
        const formatted = this.recordUsageAndFormat(candidate, res, estimatedPromptTokens);
        return {
          ...formatted,
          switchedFrom,
        };
      } catch (err) {
        lastError = err;
        if (!isRecoverableModelError(err)) {
          throw err;
        }
        const reason = err instanceof Error ? err.message.slice(0, 140) : 'Rate-limited or unavailable';
        this.modelCooldownsMs.set(candidate, this.nowFn() + this.cooldownDurationMs);
        switchedFrom.push({ model: candidate, reason });
      }
    }

    const reasonText =
      lastError instanceof Error ? lastError.message : 'All free-tier models are currently rate-limited';
    throw new FreeQuotaExceededError(
      `All ${candidates.length} free-tier Gemini/Gemma models hit rate limits or cooldown (${reasonText}). Paid fallback remains disabled ($0 policy).`,
    );
  }

  private assertQuotaBudget(prompt: string, systemInstruction?: string): number {
    const estimatedPromptTokens = Math.ceil(
      ((prompt?.length ?? 0) + (systemInstruction?.length ?? 0)) / 4,
    );

    if (this.ledger.recentRequestTimestampsMs.length >= this.limits.maxRequestsPerMinute) {
      throw new FreeQuotaExceededError(
        `Free-tier RPM safety ceiling reached (${this.limits.maxRequestsPerMinute}/min). Paid fallback is disabled.`,
      );
    }
    if (this.ledger.requestsToday >= this.limits.maxRequestsPerDay) {
      throw new FreeQuotaExceededError(
        `Free-tier daily request ceiling reached (${this.limits.maxRequestsPerDay}/day). Paid fallback is disabled.`,
      );
    }
    if (
      this.ledger.estimatedTokensToday + estimatedPromptTokens >
      this.limits.maxEstimatedTokensPerDay
    ) {
      throw new FreeQuotaExceededError(
        `Free-tier daily token safety ceiling reached (${this.limits.maxEstimatedTokensPerDay} tokens/day). Paid fallback is disabled.`,
      );
    }
    return estimatedPromptTokens;
  }

  private recordUsageAndFormat(
    selectedModel: string,
    res: { text: string; promptTokens?: number; outputTokens?: number },
    estimatedPromptTokens: number,
  ): {
    model: string;
    text: string;
    estimatedTokensUsed: number;
    quotaRemainingToday: number;
  } {
    const totalTokens =
      (res.promptTokens ?? estimatedPromptTokens) +
      (res.outputTokens ?? Math.ceil(res.text.length / 4));

    const now = this.nowFn();
    this.ledger.recentRequestTimestampsMs.push(now);
    this.ledger.requestsToday += 1;
    this.ledger.estimatedTokensToday += totalTokens;
    this.ledger.lastModelSelected = selectedModel;
    this.saveLedger();

    return {
      model: selectedModel,
      text: res.text,
      estimatedTokensUsed: totalTokens,
      quotaRemainingToday: Math.max(0, this.limits.maxRequestsPerDay - this.ledger.requestsToday),
    };
  }

  private getCurrentUtcDate(): string {
    return new Date(this.nowFn()).toISOString().slice(0, 10);
  }

  private rollWindow(): void {
    const now = this.nowFn();
    const today = this.getCurrentUtcDate();
    if (this.ledger.utcDate !== today) {
      this.ledger.utcDate = today;
      this.ledger.requestsToday = 0;
      this.ledger.estimatedTokensToday = 0;
    }
    this.ledger.recentRequestTimestampsMs = this.ledger.recentRequestTimestampsMs.filter(
      (ts) => now - ts < 60_000,
    );
  }

  private loadLedger(): QuotaLedgerState {
    const empty: QuotaLedgerState = {
      utcDate: this.getCurrentUtcDate(),
      requestsToday: 0,
      estimatedTokensToday: 0,
      recentRequestTimestampsMs: [],
      blockedPaidFallbackAttempts: 0,
      lastModelSelected: null,
    };

    if (!this.ledgerFilePath || !fs.existsSync(this.ledgerFilePath)) {
      return empty;
    }

    try {
      const raw = JSON.parse(fs.readFileSync(this.ledgerFilePath, 'utf8')) as Partial<QuotaLedgerState>;
      return {
        utcDate: typeof raw.utcDate === 'string' ? raw.utcDate : empty.utcDate,
        requestsToday: typeof raw.requestsToday === 'number' ? raw.requestsToday : 0,
        estimatedTokensToday:
          typeof raw.estimatedTokensToday === 'number' ? raw.estimatedTokensToday : 0,
        recentRequestTimestampsMs: Array.isArray(raw.recentRequestTimestampsMs)
          ? raw.recentRequestTimestampsMs.filter((n): n is number => typeof n === 'number')
          : [],
        blockedPaidFallbackAttempts:
          typeof raw.blockedPaidFallbackAttempts === 'number'
            ? raw.blockedPaidFallbackAttempts
            : 0,
        lastModelSelected:
          typeof raw.lastModelSelected === 'string' ? raw.lastModelSelected : null,
      };
    } catch {
      return empty;
    }
  }

  private saveLedger(): void {
    if (!this.ledgerFilePath) return;
    const dir = path.dirname(this.ledgerFilePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${this.ledgerFilePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.ledger, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.ledgerFilePath);
  }
}
