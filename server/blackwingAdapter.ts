import fs from 'node:fs';
import path from 'node:path';
import type { BlockerItem, WorkspaceState } from '../src/types/blackwing.ts';

export interface BlackwingIntegrationConfig {
  packageName: string;
  targetInstallDir: string;
  endpoints: {
    health: string;
    blockers: string;
    nexusAgents: string;
    compilerStatus: string;
    performanceLatest: string;
    ownerApprovals: string;
  };
  timeoutMs: number;
}

export interface UpstreamStatus {
  configured: boolean;
  connected: boolean;
  mode: 'standalone-local' | 'blackwing-connected';
  baseUrlHost: string | null;
  nexusAuthConfigured: boolean;
  writeProtectionEnabled: boolean;
  lastCheckedAt: string;
  endpoints: BlackwingIntegrationConfig['endpoints'];
  message: string;
}

export interface UpstreamSyncResult {
  synced: boolean;
  source: 'blackwing-api' | 'local-store';
  updatedSections: string[];
  warnings: string[];
  state: WorkspaceState;
}

const DEFAULT_CONFIG: BlackwingIntegrationConfig = {
  packageName: 'blackwing-blocker-command-center',
  targetInstallDir: 'C:\\BO7 Kronos\\integrations\\blackwing-blocker-command-center',
  endpoints: {
    health: '/api/v1/health',
    blockers: '/api/v1/blockers',
    nexusAgents: '/api/v1/nexus/agents',
    compilerStatus: '/api/v1/compiler/status',
    performanceLatest: '/api/v1/performance/latest',
    ownerApprovals: '/api/v1/approvals',
  },
  timeoutMs: 4000,
};

export function loadIntegrationConfig(rootDir: string): BlackwingIntegrationConfig {
  try {
    const configPath = path.resolve(rootDir, 'config', 'blackwing.integration.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Partial<BlackwingIntegrationConfig>;
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        endpoints: {
          ...DEFAULT_CONFIG.endpoints,
          ...(parsed.endpoints ?? {}),
        },
      };
    }
  } catch {
    // Fall back to defaults cleanly
  }
  return DEFAULT_CONFIG;
}

export function parseAllowedBaseUrl(rawUrl: string | undefined): URL | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export class BlackwingStationAdapter {
  private readonly config: BlackwingIntegrationConfig;
  private readonly baseUrl: URL | null;
  private readonly apiToken: string;
  private readonly nexusToken: string;
  private readonly writeToken: string;

  constructor(rootDir: string, env: NodeJS.ProcessEnv = process.env) {
    this.config = loadIntegrationConfig(rootDir);
    this.baseUrl = parseAllowedBaseUrl(env.BLACKWING_API_BASE_URL);
    this.apiToken = (env.BLACKWING_API_TOKEN ?? '').trim();
    this.nexusToken = (env.NEXUS_AUTH_TOKEN ?? '').trim();
    this.writeToken = (env.COMMAND_CENTER_WRITE_TOKEN ?? '').trim();
  }

  isWriteProtected(): boolean {
    return this.writeToken.length > 0;
  }

  getExpectedWriteToken(): string {
    return this.writeToken;
  }

  getConfig(): BlackwingIntegrationConfig {
    return this.config;
  }

  private buildHeaders(includeNexus = false): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Blackwing-Client': 'blocker-command-center',
    };
    if (this.apiToken) {
      headers.Authorization = `Bearer ${this.apiToken}`;
    }
    if (includeNexus && this.nexusToken) {
      headers['X-Nexus-Auth'] = `Bearer ${this.nexusToken}`;
    }
    return headers;
  }

  private async fetchJson<T>(relativePath: string, init?: RequestInit, includeNexus = false): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
    if (!this.baseUrl) {
      return { ok: false, error: 'BLACKWING_API_BASE_URL is not configured.' };
    }
    if (!relativePath.startsWith('/')) {
      return { ok: false, error: 'Upstream endpoint path must be relative.' };
    }

    const target = new URL(relativePath, this.baseUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(target.toString(), {
        ...init,
        headers: {
          ...this.buildHeaders(includeNexus),
          ...(init?.headers as Record<string, string> | undefined),
        },
        signal: controller.signal,
      });
      if (!response.ok) {
        return { ok: false, error: `Upstream HTTP ${response.status}` };
      }
      const data = (await response.json()) as T;
      return { ok: true, data };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Upstream connection failed',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async checkStatus(): Promise<UpstreamStatus> {
    const now = new Date().toISOString();
    if (!this.baseUrl) {
      return {
        configured: false,
        connected: false,
        mode: 'standalone-local',
        baseUrlHost: null,
        nexusAuthConfigured: this.nexusToken.length > 0,
        writeProtectionEnabled: this.isWriteProtected(),
        lastCheckedAt: now,
        endpoints: this.config.endpoints,
        message: 'Running with local persistent file storage. Set BLACKWING_API_BASE_URL in .env to connect to your live Blackwing Station 2 backend.',
      };
    }

    const ping = await this.fetchJson<Record<string, unknown>>(this.config.endpoints.health);
    return {
      configured: true,
      connected: ping.ok,
      mode: ping.ok ? 'blackwing-connected' : 'standalone-local',
      baseUrlHost: this.baseUrl.host,
      nexusAuthConfigured: this.nexusToken.length > 0,
      writeProtectionEnabled: this.isWriteProtected(),
      lastCheckedAt: now,
      endpoints: this.config.endpoints,
      message: ping.ok
        ? `Connected to Blackwing Station 2 API at ${this.baseUrl.host}.`
        : `Blackwing Station 2 API (${this.baseUrl.host}) unreachable (${ping.error}); operating on local persistent store.`,
    };
  }

  async syncFromUpstream(currentState: WorkspaceState): Promise<UpstreamSyncResult> {
    if (!this.baseUrl) {
      return {
        synced: false,
        source: 'local-store',
        updatedSections: [],
        warnings: ['BLACKWING_API_BASE_URL not configured in server environment; using local persistent store.'],
        state: currentState,
      };
    }

    const next: WorkspaceState = structuredClone(currentState);
    const updatedSections: string[] = [];
    const warnings: string[] = [];

    // 1. Live blockers
    const blockersRes = await this.fetchJson<{ blockers?: Partial<BlockerItem>[] }>(
      this.config.endpoints.blockers
    );
    if (blockersRes.ok && Array.isArray(blockersRes.data.blockers)) {
      const incomingMap = new Map(blockersRes.data.blockers.map((b) => [b.id, b]));
      next.blockers = next.blockers.map((existing) => {
        const patch = incomingMap.get(existing.id);
        if (!patch) return existing;
        return {
          ...existing,
          status: patch.status ?? existing.status,
          notes: typeof patch.notes === 'string' ? patch.notes : existing.notes,
        };
      });
      updatedSections.push('blockers');
    } else if (!blockersRes.ok) {
      warnings.push(`Blockers endpoint: ${blockersRes.error}`);
    }

    // 2. Nexus authenticated agents
    const agentsRes = await this.fetchJson<{
      agents?: Array<{ id: string; authState?: 'Verified' | 'Auth Expired' | 'Unverified'; nexusVerified?: boolean; lastHeartbeat?: string }>;
    }>(this.config.endpoints.nexusAgents, undefined, true);
    if (agentsRes.ok && Array.isArray(agentsRes.data.agents)) {
      const byId = new Map(agentsRes.data.agents.map((a) => [a.id, a]));
      next.agents = next.agents.map((ag) => {
        const patch = byId.get(ag.id);
        if (!patch) return ag;
        return {
          ...ag,
          authState: patch.authState ?? ag.authState,
          nexusVerified: typeof patch.nexusVerified === 'boolean' ? patch.nexusVerified : ag.nexusVerified,
          lastHeartbeat: typeof patch.lastHeartbeat === 'string' ? patch.lastHeartbeat : ag.lastHeartbeat,
        };
      });
      updatedSections.push('nexusAgents');
    } else if (!agentsRes.ok) {
      warnings.push(`Nexus agents endpoint: ${agentsRes.error}`);
    }

    // 3. Compiler map asset gate results
    const compilerRes = await this.fetchJson<{
      mapAssetGates?: Array<{ assetType: string; newMapGatePassed?: boolean; unresolvedContracts?: number }>;
    }>(this.config.endpoints.compilerStatus);
    if (compilerRes.ok && Array.isArray(compilerRes.data.mapAssetGates)) {
      const byType = new Map(compilerRes.data.mapAssetGates.map((m) => [m.assetType, m]));
      next.mapAssetGates = next.mapAssetGates.map((gate) => {
        const patch = byType.get(gate.assetType);
        if (!patch) return gate;
        return {
          ...gate,
          newMapGatePassed:
            typeof patch.newMapGatePassed === 'boolean' ? patch.newMapGatePassed : gate.newMapGatePassed,
          unresolvedContracts:
            typeof patch.unresolvedContracts === 'number' ? patch.unresolvedContracts : gate.unresolvedContracts,
        };
      });
      updatedSections.push('compilerStatus');
    } else if (!compilerRes.ok) {
      warnings.push(`Compiler status endpoint: ${compilerRes.error}`);
    }

    return {
      synced: updatedSections.length > 0,
      source: updatedSections.length > 0 ? 'blackwing-api' : 'local-store',
      updatedSections,
      warnings,
      state: next,
    };
  }

  async forwardOwnerApproval(gateId: string, authorized: boolean): Promise<{ forwarded: boolean; message: string }> {
    if (!this.baseUrl) {
      return {
        forwarded: false,
        message: 'Saved locally (set BLACKWING_API_BASE_URL in .env to forward owner approvals to Blackwing Station 2).',
      };
    }

    const res = await this.fetchJson<Record<string, unknown>>(
      `${this.config.endpoints.ownerApprovals}/${encodeURIComponent(gateId)}`,
      {
        method: 'POST',
        body: JSON.stringify({
          gateId,
          authorized,
          recordedAt: new Date().toISOString(),
        }),
      },
      true
    );

    return res.ok
      ? { forwarded: true, message: `Owner approval forwarded to ${this.baseUrl.host}.` }
      : { forwarded: false, message: `Saved locally; upstream forward failed (${res.error}).` };
  }
}
