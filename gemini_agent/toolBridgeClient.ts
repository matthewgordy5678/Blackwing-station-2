/**
 * Blackwing Station 2 — Authenticated Tool Bridge Client & Controlled Workspace Guard
 *
 * IMPORTANT CONTRACT HONESTY NOTICE:
 * All remote Blackwing Tool Bridge endpoint paths and authentication headers below are marked
 * `NEEDS_ANTI_CONFIRMATION` until Anti confirms the exact production Station 2 / Nexus bridge
 * routes and token scheme. Nothing in this file fabricates or assumes unverified Blackwing APIs.
 *
 * Capabilities:
 *  - Anti-configurable approved directory roots across C:, D:, E:, F:, and Google Drive
 *  - Strict path-traversal rejection + secret/stock-file protection
 *  - Controlled folder listing, bounded source inspection, and deterministic code search
 *  - Staged unified-diff patch generation (.patch + .meta.json) without direct file overwrite
 *  - Strict allowlisted test execution (execFile with shell: false — never arbitrary shell)
 *  - Agent-to-agent messaging, task polling/completion reporting, shared knowledge access
 *  - Crash-safe session recovery and task checkpointing
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type DriveCategory = 'C:' | 'D:' | 'E:' | 'F:' | 'GOOGLE_DRIVE' | 'LOCAL_POSIX';

export interface ApprovedRootEntry {
  id: string;
  label: string;
  drive: DriveCategory;
  /** Absolute Windows or POSIX path configured by Anti */
  rootPath: string;
  access: 'read-only' | 'read-and-stage-patches';
  enabled: boolean;
}

export interface BridgeContractConfig {
  /** Must be changed from NEEDS_ANTI_CONFIRMATION to CONFIRMED_BY_ANTI before live calls */
  contractStatus: 'NEEDS_ANTI_CONFIRMATION' | 'CONFIRMED_BY_ANTI';
  baseUrlEnvVar: string;
  authTokenEnvVar: string;
  authHeaderScheme: string;
  /** Placeholder templates — MUST be verified against live Station 2 docs by Anti */
  endpoints: {
    agentHeartbeat: string | null;
    pollTasks: string | null;
    completeTask: string | null;
    sendAgentMessage: string | null;
    fetchInbox: string | null;
    sharedKnowledgeSearch: string | null;
  };
}

export const UNCONFIRMED_BRIDGE_CONTRACT: BridgeContractConfig = {
  contractStatus: 'NEEDS_ANTI_CONFIRMATION',
  baseUrlEnvVar: 'BLACKWING_TOOL_BRIDGE_URL',
  authTokenEnvVar: 'BLACKWING_TOOL_BRIDGE_TOKEN',
  authHeaderScheme: 'NEEDS_ANTI_CONFIRMATION (e.g. Authorization: Bearer <token>)',
  endpoints: {
    agentHeartbeat: null,
    pollTasks: null,
    completeTask: null,
    sendAgentMessage: null,
    fetchInbox: null,
    sharedKnowledgeSearch: null,
  },
};

export interface BridgeTask {
  id: string;
  title: string;
  blockerRank?: number;
  assignedAgent: string;
  priority: 'critical' | 'high' | 'medium';
  status: 'queued' | 'in_progress' | 'staged_for_review' | 'completed' | 'blocked';
  requiredPaths?: string[];
  acceptanceCriteria?: string[];
}

export interface AgentMessage {
  id: string;
  fromAgent: string;
  toAgent: string;
  channel: string;
  subject: string;
  body: string;
  createdAt: string;
  requiresSecurityReview?: boolean;
}

export interface KnowledgeArticle {
  id: string;
  title: string;
  category: string;
  summary: string;
  sourceFile?: string;
}

export interface BridgeTransport {
  request<T>(opts: {
    method: 'GET' | 'POST' | 'PUT';
    path: string;
    body?: unknown;
  }): Promise<{ ok: boolean; status: number; data?: T; error?: string }>;
}

const FORBIDDEN_FILE_PATTERNS = [
  /(^|[\\/])\.env(\..+)?$/i,
  /\.(pem|key|pfx|p12|crt|jks)$/i,
  /(^|[\\/])(id_rsa|id_ed25519)(\.pub)?$/i,
  /(^|[\\/])secrets?\.(json|ya?ml|txt)$/i,
  /(^|[\\/])credentials?\.json$/i,
];

const STOCK_PROTECTED_EXTENSIONS = new Set(['.ff', '.fp', '.pak', '.xpak', '.exe', '.dll']);

function normalizeForComparison(inputPath: string): {
  normalized: string;
  isWindowsDrive: boolean;
  drivePrefix: string;
} {
  const trimmed = inputPath.trim();
  const winMatch = /^([a-zA-Z]):([\\/].*)?$/.exec(trimmed);
  if (winMatch) {
    const drive = winMatch[1].toUpperCase();
    const rest = (winMatch[2] ?? '/').replace(/\\/g, '/');
    const collapsed = path.posix.normalize(rest);
    return {
      normalized: `${drive}:${collapsed.startsWith('/') ? collapsed : `/${collapsed}`}`,
      isWindowsDrive: true,
      drivePrefix: `${drive}:`,
    };
  }
  return {
    normalized: path.posix.normalize(trimmed.replace(/\\/g, '/')),
    isWindowsDrive: false,
    drivePrefix: '',
  };
}

export class DirectoryAccessPolicy {
  private readonly roots: ApprovedRootEntry[];

  constructor(roots: ApprovedRootEntry[]) {
    this.roots = roots.filter((r) => r.enabled);
  }

  public getApprovedRoots(): ApprovedRootEntry[] {
    return this.roots.map((r) => ({ ...r }));
  }

  public validatePath(
    candidatePath: string,
    mode: 'read' | 'stage-patch' = 'read',
  ): { allowed: true; root: ApprovedRootEntry; normalizedPath: string } | { allowed: false; reason: string } {
    if (!candidatePath || candidatePath.includes('\0')) {
      return { allowed: false, reason: 'Empty or null-byte path rejected.' };
    }

    const candidateNorm = normalizeForComparison(candidatePath);

    // Reject raw traversal fragments that escape root
    if (candidateNorm.normalized.split('/').includes('..')) {
      return { allowed: false, reason: 'Path traversal sequence (..) rejected.' };
    }

    for (const pattern of FORBIDDEN_FILE_PATTERNS) {
      if (pattern.test(candidateNorm.normalized)) {
        return {
          allowed: false,
          reason: 'Access to credential/secret files is permanently blocked.',
        };
      }
    }

    if (mode === 'stage-patch') {
      const ext = path.posix.extname(candidateNorm.normalized).toLowerCase();
      if (STOCK_PROTECTED_EXTENSIONS.has(ext)) {
        return {
          allowed: false,
          reason: `Binary/stock asset extension (${ext}) cannot be patched directly.`,
        };
      }
    }

    for (const root of this.roots) {
      const rootNorm = normalizeForComparison(root.rootPath);
      if (rootNorm.isWindowsDrive !== candidateNorm.isWindowsDrive) {
        continue;
      }

      const candCmp = rootNorm.isWindowsDrive
        ? candidateNorm.normalized.toLowerCase()
        : candidateNorm.normalized;
      const rootCmp = rootNorm.isWindowsDrive
        ? rootNorm.normalized.toLowerCase().replace(/\/+$/, '')
        : rootNorm.normalized.replace(/\/+$/, '');

      const matchesExact = candCmp === rootCmp;
      const matchesChild = candCmp.startsWith(`${rootCmp}/`);

      if (matchesExact || matchesChild) {
        if (mode === 'stage-patch' && root.access !== 'read-and-stage-patches') {
          return {
            allowed: false,
            reason: `Approved root "${root.id}" is read-only; staging patches is disallowed.`,
          };
        }
        return {
          allowed: true,
          root,
          normalizedPath: candidateNorm.normalized,
        };
      }
    }

    return {
      allowed: false,
      reason: `Path "${candidatePath}" is outside all Anti-approved roots.`,
    };
  }
}

export interface SearchMatch {
  filePath: string;
  line: number;
  snippet: string;
}

export interface StagedPatchArtifact {
  patchId: string;
  targetFile: string;
  patchFilePath: string;
  metadataFilePath: string;
  baseSha256: string;
  proposedSha256: string;
  summary: string;
  createdAt: string;
  requiresReviewBy: string[];
}

export interface ApprovedTestCommand {
  id: string;
  description: string;
  executable: string;
  args: string[];
  cwd: string;
  timeoutMs: number;
}

export interface TaskCheckpoint {
  sessionId: string;
  taskId: string;
  blockerRank?: number;
  stage: 'discovered' | 'investigating' | 'patch_staged' | 'tests_passed' | 'awaiting_review';
  notes: string[];
  stagedPatchIds: string[];
  updatedAt: string;
}

export class CheckpointManager {
  private readonly dirPath: string;

  constructor(dirPath: string) {
    this.dirPath = path.resolve(dirPath);
  }

  private resolveCheckpointPath(sessionId: string): string {
    const safeId = sessionId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeId) throw new Error('Invalid checkpoint sessionId');
    const resolved = path.resolve(this.dirPath, `${safeId}.checkpoint.json`);
    if (!resolved.startsWith(this.dirPath + path.sep)) {
      throw new Error('Checkpoint path escaped confined directory');
    }
    return resolved;
  }

  public save(checkpoint: TaskCheckpoint): string {
    fs.mkdirSync(this.dirPath, { recursive: true });
    const target = this.resolveCheckpointPath(checkpoint.sessionId);
    const tmp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(checkpoint, null, 2), 'utf8');
    fs.renameSync(tmp, target);
    return target;
  }

  public load(sessionId: string): TaskCheckpoint | null {
    const target = this.resolveCheckpointPath(sessionId);
    if (!fs.existsSync(target)) return null;
    return JSON.parse(fs.readFileSync(target, 'utf8')) as TaskCheckpoint;
  }

  public listSessions(): TaskCheckpoint[] {
    if (!fs.existsSync(this.dirPath)) return [];
    return fs
      .readdirSync(this.dirPath)
      .filter((f) => f.endsWith('.checkpoint.json'))
      .map((f) => JSON.parse(fs.readFileSync(path.join(this.dirPath, f), 'utf8')) as TaskCheckpoint)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}

function buildSimpleUnifiedDiff(
  fileLabel: string,
  originalText: string,
  proposedText: string,
): string {
  const oldLines = originalText.split(/\r?\n/);
  const newLines = proposedText.split(/\r?\n/);
  const lines: string[] = [
    `--- a/${fileLabel}`,
    `+++ b/${fileLabel}`,
    `@@ -1,${oldLines.length} +1,${newLines.length} @@`,
  ];
  const maxLen = Math.max(oldLines.length, newLines.length);
  for (let i = 0; i < maxLen; i++) {
    const o = oldLines[i];
    const n = newLines[i];
    if (o === n) {
      if (o !== undefined) lines.push(` ${o}`);
    } else {
      if (o !== undefined) lines.push(`-${o}`);
      if (n !== undefined) lines.push(`+${n}`);
    }
  }
  return lines.join('\n') + '\n';
}

export class BlackwingToolBridgeClient {
  private readonly policy: DirectoryAccessPolicy;
  private readonly stagingDir: string;
  private readonly approvedTests: Map<string, ApprovedTestCommand>;
  private readonly contract: BridgeContractConfig;
  private readonly transport: BridgeTransport | null;
  private readonly checkpoints: CheckpointManager;
  private readonly agentId: string;

  constructor(options: {
    agentId?: string;
    policy: DirectoryAccessPolicy;
    stagingDir: string;
    checkpointDir: string;
    approvedTests?: ApprovedTestCommand[];
    contract?: BridgeContractConfig;
    transport?: BridgeTransport | null;
  }) {
    this.agentId = options.agentId ?? 'gemini-dev-agent';
    this.policy = options.policy;
    this.stagingDir = path.resolve(options.stagingDir);
    this.checkpoints = new CheckpointManager(options.checkpointDir);
    this.approvedTests = new Map((options.approvedTests ?? []).map((t) => [t.id, t]));
    this.contract = options.contract ?? UNCONFIRMED_BRIDGE_CONTRACT;
    this.transport = options.transport ?? null;
  }

  public getPolicy(): DirectoryAccessPolicy {
    return this.policy;
  }

  public getContractStatus(): BridgeContractConfig {
    return {
      ...this.contract,
      endpoints: { ...this.contract.endpoints },
    };
  }

  public getCheckpointManager(): CheckpointManager {
    return this.checkpoints;
  }

  public listApprovedDirectory(dirPath: string): Array<{ name: string; type: 'file' | 'dir' }> {
    const check = this.policy.validatePath(dirPath, 'read');
    if (!check.allowed) {
      throw new Error(`Directory access denied: ${check.reason}`);
    }
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    return entries
      .filter((entry) => {
        const child = path.join(dirPath, entry.name);
        return this.policy.validatePath(child, 'read').allowed;
      })
      .map((entry) => ({
        name: entry.name,
        type: (entry.isDirectory() ? 'dir' : 'file') as 'file' | 'dir',
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  public readFileSlice(
    filePath: string,
    startLine = 1,
    endLine = 200,
  ): { filePath: string; totalLines: number; content: string } {
    const check = this.policy.validatePath(filePath, 'read');
    if (!check.allowed) {
      throw new Error(`File read denied: ${check.reason}`);
    }
    const stat = fs.statSync(filePath);
    if (stat.size > 2 * 1024 * 1024) {
      throw new Error('File exceeds 2 MiB safe inspection cap.');
    }
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    const safeStart = Math.max(1, startLine);
    const safeEnd = Math.min(lines.length, Math.max(safeStart, endLine));
    return {
      filePath,
      totalLines: lines.length,
      content: lines.slice(safeStart - 1, safeEnd).join('\n'),
    };
  }

  public searchSourceCode(
    rootDir: string,
    query: string,
    maxMatches = 40,
  ): SearchMatch[] {
    const check = this.policy.validatePath(rootDir, 'read');
    if (!check.allowed) {
      throw new Error(`Source search denied: ${check.reason}`);
    }
    const needle = query.trim().toLowerCase();
    if (!needle) return [];

    const matches: SearchMatch[] = [];
    const skipDirs = new Set(['node_modules', 'dist', '.git', '.playwright-cli', 'staged_patches']);

    const walk = (dir: string, depth: number) => {
      if (depth > 8 || matches.length >= maxMatches) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (matches.length >= maxMatches) break;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!skipDirs.has(entry.name)) walk(full, depth + 1);
          continue;
        }
        if (!this.policy.validatePath(full, 'read').allowed) continue;
        const stat = fs.statSync(full);
        if (stat.size > 512 * 1024) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (!['.ts', '.tsx', '.js', '.json', '.md', '.txt', '.csv', '.lua', '.gsc', '.py', '.h', '.cpp'].includes(ext)) {
          continue;
        }
        const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().includes(needle)) {
            matches.push({
              filePath: full,
              line: i + 1,
              snippet: lines[i].trim().slice(0, 180),
            });
            if (matches.length >= maxMatches) break;
          }
        }
      }
    };

    walk(rootDir, 0);
    return matches;
  }

  public stagePatch(params: {
    targetFile: string;
    proposedContent: string;
    summary: string;
    requiresReviewBy?: string[];
  }): StagedPatchArtifact {
    const check = this.policy.validatePath(params.targetFile, 'stage-patch');
    if (!check.allowed) {
      throw new Error(`Patch staging denied: ${check.reason}`);
    }

    const originalContent = fs.existsSync(params.targetFile)
      ? fs.readFileSync(params.targetFile, 'utf8')
      : '';
    const baseSha256 = crypto.createHash('sha256').update(originalContent).digest('hex');
    const proposedSha256 = crypto.createHash('sha256').update(params.proposedContent).digest('hex');

    const patchId = `patch_${Date.now()}_${proposedSha256.slice(0, 8)}`;
    fs.mkdirSync(this.stagingDir, { recursive: true });

    const patchFilePath = path.resolve(this.stagingDir, `${patchId}.patch`);
    const metadataFilePath = path.resolve(this.stagingDir, `${patchId}.meta.json`);
    if (
      !patchFilePath.startsWith(this.stagingDir + path.sep) ||
      !metadataFilePath.startsWith(this.stagingDir + path.sep)
    ) {
      throw new Error('Staged patch path escaped staging directory.');
    }

    const diffText = buildSimpleUnifiedDiff(
      path.basename(params.targetFile),
      originalContent,
      params.proposedContent,
    );
    fs.writeFileSync(patchFilePath, diffText, 'utf8');

    const artifact: StagedPatchArtifact = {
      patchId,
      targetFile: params.targetFile,
      patchFilePath,
      metadataFilePath,
      baseSha256,
      proposedSha256,
      summary: params.summary,
      createdAt: new Date().toISOString(),
      requiresReviewBy: params.requiresReviewBy ?? ['Anti', 'Muse'],
    };

    fs.writeFileSync(metadataFilePath, JSON.stringify(artifact, null, 2), 'utf8');
    return artifact;
  }

  public async runApprovedTest(testId: string): Promise<{
    testId: string;
    ok: boolean;
    exitCode: number;
    stdout: string;
    stderr: string;
  }> {
    const spec = this.approvedTests.get(testId);
    if (!spec) {
      throw new Error(
        `Test command "${testId}" is not in the Anti-approved test allowlist. Arbitrary command execution is disabled.`,
      );
    }

    try {
      const { stdout, stderr } = await execFileAsync(spec.executable, spec.args, {
        cwd: spec.cwd,
        timeout: spec.timeoutMs,
        windowsHide: true,
        shell: false,
      });
      return { testId, ok: true, exitCode: 0, stdout, stderr };
    } catch (err: unknown) {
      const e = err as { code?: number; stdout?: string; stderr?: string; message?: string };
      return {
        testId,
        ok: false,
        exitCode: typeof e.code === 'number' ? e.code : 1,
        stdout: e.stdout ?? '',
        stderr: e.stderr ?? e.message ?? 'Test execution failed',
      };
    }
  }

  private assertRemoteBridgeReady(
    endpointKey: keyof BridgeContractConfig['endpoints'],
  ): string {
    if (this.contract.contractStatus !== 'CONFIRMED_BY_ANTI') {
      throw new Error(
        `Blackwing Tool Bridge contract is "${this.contract.contractStatus}". Anti must confirm exact Station 2 endpoints before live remote calls.`,
      );
    }
    const route = this.contract.endpoints[endpointKey];
    if (!route) {
      throw new Error(`Bridge endpoint "${endpointKey}" is not configured.`);
    }
    if (!this.transport) {
      throw new Error('Bridge HTTP transport is not configured.');
    }
    return route;
  }

  public async pollNextTask(): Promise<BridgeTask | null> {
    const route = this.assertRemoteBridgeReady('pollTasks');
    const res = await this.transport!.request<{ task: BridgeTask | null }>({
      method: 'GET',
      path: `${route}?agent=${encodeURIComponent(this.agentId)}`,
    });
    if (!res.ok) throw new Error(res.error ?? `Bridge pollTasks failed (${res.status})`);
    return res.data?.task ?? null;
  }

  public async reportTaskCompletion(payload: {
    taskId: string;
    status: 'staged_for_review' | 'completed' | 'blocked';
    summary: string;
    stagedPatchIds: string[];
    testSummary: string;
  }): Promise<{ accepted: boolean }> {
    const route = this.assertRemoteBridgeReady('completeTask');
    const res = await this.transport!.request<{ accepted: boolean }>({
      method: 'POST',
      path: route.replace(':taskId', encodeURIComponent(payload.taskId)),
      body: { ...payload, agentId: this.agentId },
    });
    if (!res.ok) throw new Error(res.error ?? `Bridge completeTask failed (${res.status})`);
    return { accepted: Boolean(res.data?.accepted) };
  }

  public async sendAgentMessage(message: Omit<AgentMessage, 'id' | 'fromAgent' | 'createdAt'>): Promise<AgentMessage> {
    const route = this.assertRemoteBridgeReady('sendAgentMessage');
    const res = await this.transport!.request<AgentMessage>({
      method: 'POST',
      path: route,
      body: {
        ...message,
        fromAgent: this.agentId,
        createdAt: new Date().toISOString(),
      },
    });
    if (!res.ok || !res.data) {
      throw new Error(res.error ?? `Bridge sendAgentMessage failed (${res.status})`);
    }
    return res.data;
  }

  public async fetchAgentInbox(): Promise<AgentMessage[]> {
    const route = this.assertRemoteBridgeReady('fetchInbox');
    const res = await this.transport!.request<{ messages: AgentMessage[] }>({
      method: 'GET',
      path: `${route}?agent=${encodeURIComponent(this.agentId)}`,
    });
    if (!res.ok) throw new Error(res.error ?? `Bridge fetchInbox failed (${res.status})`);
    return res.data?.messages ?? [];
  }

  public async querySharedKnowledge(query: string): Promise<KnowledgeArticle[]> {
    const route = this.assertRemoteBridgeReady('sharedKnowledgeSearch');
    const res = await this.transport!.request<{ articles: KnowledgeArticle[] }>({
      method: 'GET',
      path: `${route}?q=${encodeURIComponent(query)}`,
    });
    if (!res.ok) throw new Error(res.error ?? `Bridge sharedKnowledgeSearch failed (${res.status})`);
    return res.data?.articles ?? [];
  }
}
