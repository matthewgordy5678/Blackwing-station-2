import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type ExternalIntegrationScope =
  | 'read:progress'
  | 'write:messages'
  | 'submit:tasks'
  | 'sync:reports';

export interface ExternalIntegrationTokenRecord {
  id: string;
  label: string;
  provider: 'chatgpt' | 'external_ai' | 'pc_sync_agent';
  tokenPrefix: string; // e.g., bw_ext_a1b2c3d4
  tokenHash: string; // SHA-256 hex digest (raw token NEVER stored)
  scopes: ExternalIntegrationScope[];
  createdBy: string;
  createdAt: string;
  lastUsedAt: string | null;
  usageCount: number;
  revokedAt: string | null;
}

export interface DiagnosticCheckEvidence {
  id: string;
  category:
    | 'pc_nexus_bridge'
    | 'ai_exchange'
    | 'report_sync'
    | 'chatgpt_integration'
    | 'autopilot_background'
    | 'quota_handoff'
    | 'approvals_estop'
    | 'recovery_resilience'
    | 'zero_spend_policy';
  title: string;
  status: 'verified' | 'awaiting_pc' | 'awaiting_credentials' | 'warning' | 'failed';
  checkedAt: string;
  messageId: string | null;
  challengeNonce: string | null;
  latencyMs: number | null;
  summary: string;
  evidenceDetail: string;
}

export interface DiagnosticsRunReport {
  runId: string;
  ranAt: string;
  triggeredBy: string;
  hostedOrigin: string;
  summary: {
    verified: number;
    awaitingPc: number;
    awaitingCredentials: number;
    warnings: number;
    failed: number;
    total: number;
  };
  spendingAudit: {
    additionalAiSpendUsd: number;
    paidFallbackDisabled: boolean;
    autoBillingDisabled: boolean;
    freeTierOnlyEnforced: boolean;
    hostingTrackedSeparately: boolean;
    externalApiKeysOptional: boolean;
    policyCompliant: boolean;
  };
  checks: DiagnosticCheckEvidence[];
}

export interface ImportedBundleReceipt {
  id: string;
  importedAt: string;
  sourceHost: string;
  contentSha256: string;
  deduplicated: boolean;
  reportsImported: number;
  tasksImported: number;
  blockersUpdated: number;
  mapsUpdated: number;
  summary: string;
}

interface ProductionIntegrationDiskState {
  version: number;
  tokens: ExternalIntegrationTokenRecord[];
  latestDiagnostics: DiagnosticsRunReport | null;
  diagnosticsHistory: DiagnosticsRunReport[];
  importedBundles: ImportedBundleReceipt[];
  lastChatGptExchange: {
    timestamp: string;
    messageId: string;
    action: string;
    tokenPrefix: string;
    summary: string;
  } | null;
}

const VALID_SCOPES: ExternalIntegrationScope[] = [
  'read:progress',
  'write:messages',
  'submit:tasks',
  'sync:reports',
];

function nowIso(): string {
  return new Date().toISOString();
}

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

export class ProductionIntegrationEngine {
  private readonly dataDir: string;
  private readonly statePath: string;
  private state: ProductionIntegrationDiskState;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.statePath = path.join(this.dataDir, 'production-integration-state.json');
    this.state = this.loadOrInit();
  }

  private loadOrInit(): ProductionIntegrationDiskState {
    if (fs.existsSync(this.statePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf8')) as Partial<ProductionIntegrationDiskState>;
        return {
          version: parsed.version ?? 1,
          tokens: Array.isArray(parsed.tokens) ? parsed.tokens : [],
          latestDiagnostics: parsed.latestDiagnostics ?? null,
          diagnosticsHistory: Array.isArray(parsed.diagnosticsHistory) ? parsed.diagnosticsHistory.slice(0, 20) : [],
          importedBundles: Array.isArray(parsed.importedBundles) ? parsed.importedBundles.slice(0, 50) : [],
          lastChatGptExchange: parsed.lastChatGptExchange ?? null,
        };
      } catch {
        // Fallback to clean state if corrupted
      }
    }
    const fresh: ProductionIntegrationDiskState = {
      version: 1,
      tokens: [],
      latestDiagnostics: null,
      diagnosticsHistory: [],
      importedBundles: [],
      lastChatGptExchange: null,
    };
    this.state = fresh;
    this.save();
    return fresh;
  }

  private save(): void {
    fs.writeFileSync(this.statePath, JSON.stringify(this.state, null, 2), 'utf8');
  }

  // ==========================================================================
  // 1. SCOPED EXTERNAL INTEGRATION TOKENS (HASHED AT REST, NEVER PLAINTEXT)
  // ==========================================================================
  public createIntegrationToken(input: {
    label: string;
    provider?: ExternalIntegrationTokenRecord['provider'];
    scopes?: string[];
    createdBy: string;
  }): { record: Omit<ExternalIntegrationTokenRecord, 'tokenHash'>; plainTokenOnce: string } {
    const label = input.label.trim().slice(0, 80) || 'ChatGPT External Action';
    const provider = input.provider ?? 'chatgpt';
    const rawScopes = Array.isArray(input.scopes) ? input.scopes : ['read:progress', 'write:messages', 'submit:tasks'];
    const scopes = Array.from(
      new Set(rawScopes.filter((s): s is ExternalIntegrationScope => VALID_SCOPES.includes(s as ExternalIntegrationScope))),
    );
    if (scopes.length === 0) {
      scopes.push('read:progress');
    }

    const randomSecret = crypto.randomBytes(24).toString('base64url');
    const plainTokenOnce = `bw_ext_${randomSecret}`;
    const tokenPrefix = plainTokenOnce.slice(0, 15);
    const tokenHash = sha256Hex(plainTokenOnce);

    const record: ExternalIntegrationTokenRecord = {
      id: makeId('exttok'),
      label,
      provider,
      tokenPrefix,
      tokenHash,
      scopes,
      createdBy: input.createdBy,
      createdAt: nowIso(),
      lastUsedAt: null,
      usageCount: 0,
      revokedAt: null,
    };

    this.state.tokens.unshift(record);
    if (this.state.tokens.length > 50) {
      this.state.tokens = this.state.tokens.slice(0, 50);
    }
    this.save();

    const { tokenHash: _redacted, ...safeRecord } = record;
    return { record: safeRecord, plainTokenOnce };
  }

  public listIntegrationTokens(): Array<Omit<ExternalIntegrationTokenRecord, 'tokenHash'>> {
    return this.state.tokens.map(({ tokenHash: _redacted, ...rest }) => rest);
  }

  public revokeIntegrationToken(tokenId: string): boolean {
    const found = this.state.tokens.find((t) => t.id === tokenId);
    if (!found || found.revokedAt) return false;
    found.revokedAt = nowIso();
    this.save();
    return true;
  }

  public verifyScopedToken(
    rawToken: string,
    requiredScope: ExternalIntegrationScope,
  ):
    | { ok: true; token: Omit<ExternalIntegrationTokenRecord, 'tokenHash'> }
    | { ok: false; status: 401 | 403; error: string } {
    const candidate = (rawToken || '').trim();
    if (!candidate.startsWith('bw_ext_') || candidate.length < 24) {
      return { ok: false, status: 401, error: 'Valid scoped external integration Bearer token required.' };
    }
    const candidateHash = sha256Hex(candidate);
    const candidateBuf = Buffer.from(candidateHash, 'utf8');

    const match = this.state.tokens.find((t) => {
      const storedBuf = Buffer.from(t.tokenHash, 'utf8');
      return storedBuf.length === candidateBuf.length && crypto.timingSafeEqual(storedBuf, candidateBuf);
    });

    if (!match || match.revokedAt) {
      return { ok: false, status: 401, error: 'Integration token is invalid or has been revoked.' };
    }

    if (!match.scopes.includes(requiredScope)) {
      return {
        ok: false,
        status: 403,
        error: `Integration token "${match.label}" lacks required scope "${requiredScope}".`,
      };
    }

    match.lastUsedAt = nowIso();
    match.usageCount += 1;
    this.save();

    const { tokenHash: _redacted, ...safeRecord } = match;
    return { ok: true, token: safeRecord };
  }

  public recordChatGptExchange(input: { messageId: string; action: string; tokenPrefix: string; summary: string }): void {
    this.state.lastChatGptExchange = {
      timestamp: nowIso(),
      messageId: input.messageId,
      action: input.action,
      tokenPrefix: input.tokenPrefix,
      summary: input.summary.slice(0, 240),
    };
    this.save();
  }

  public getLastChatGptExchange() {
    return this.state.lastChatGptExchange;
  }

  // ==========================================================================
  // 2. CHATGPT CUSTOM GPT OPENAPI 3.1.0 SCHEMA GENERATOR
  // ==========================================================================
  public buildChatGptOpenApiSchema(baseOrigin: string) {
    const serverUrl = baseOrigin.replace(/\/$/, '');
    return {
      openapi: '3.1.0',
      info: {
        title: 'Blackwing Station 2 — Authorized ChatGPT Collaboration API',
        version: '2.5.0',
        description:
          'Scoped, owner-authorized external integration API allowing ChatGPT to read live Blackwing Station 2 progress, exchange messages in the shared AI Mesh room, and submit authorized offline engineering tasks. Privileged deployments, installations, live game launches, and paid billing remain strictly owner-locked.',
      },
      servers: [{ url: serverUrl, description: 'Blackwing Station 2 Hosted Hub' }],
      components: {
        securitySchemes: {
          BlackwingScopedBearer: {
            type: 'http',
            scheme: 'bearer',
            description: 'Owner-issued scoped integration token (bw_ext_...)',
          },
        },
        schemas: {
          SendMessageRequest: {
            type: 'object',
            required: ['content'],
            properties: {
              roomId: {
                type: 'string',
                default: 'general-collective',
                description: 'Shared AI Mesh room ID (e.g., general-collective, bo7-zombies-p0, code-review-muse-codex).',
              },
              toAgentIds: {
                type: 'array',
                items: { type: 'string' },
                description: 'Target agent IDs such as bw-muse, bw-codex, agent-claude-code, bw-anti, local-ollama.',
              },
              content: {
                type: 'string',
                minLength: 2,
                maxLength: 4000,
                description: 'Message or engineering instruction to deliver to the AI team.',
              },
              challengeNonce: {
                type: 'string',
                description: 'Optional verification nonce echoed in receipt for authenticated exchange proof.',
              },
            },
          },
          SubmitTaskRequest: {
            type: 'object',
            required: ['title'],
            properties: {
              title: { type: 'string', minLength: 3, maxLength: 180 },
              description: { type: 'string', maxLength: 2000 },
              requiredCapability: {
                type: 'string',
                enum: ['fastfile_binary', 'map_editor', 'code_review', 'verification', 'architecture', 'gsc_scripting'],
                default: 'verification',
              },
              targetFiles: {
                type: 'array',
                items: { type: 'string' },
                description: 'Optional relative paths to lock against conflicting edits.',
              },
              touchesLinker: { type: 'boolean', default: false },
              linkedBlockerId: { type: 'string' },
            },
          },
        },
      },
      security: [{ BlackwingScopedBearer: [] }],
      paths: {
        '/api/external/chatgpt/progress': {
          get: {
            operationId: 'getBlackwingProgress',
            summary: 'Read live Station 2 progress, blockers, 12-map readiness, and connected AI statuses',
            responses: {
              '200': {
                description: 'Live verified progress snapshot (never simulated).',
                content: { 'application/json': { schema: { type: 'object' } } },
              },
            },
          },
        },
        '/api/external/chatgpt/messages': {
          get: {
            operationId: 'listBlackwingMessages',
            summary: 'Read recent messages from the shared AI Mesh rooms',
            parameters: [
              {
                name: 'roomId',
                in: 'query',
                required: false,
                schema: { type: 'string', default: 'general-collective' },
              },
              {
                name: 'limit',
                in: 'query',
                required: false,
                schema: { type: 'integer', default: 25, minimum: 1, maximum: 100 },
              },
            ],
            responses: {
              '200': {
                description: 'Recent shared AI conversation messages.',
                content: { 'application/json': { schema: { type: 'object' } } },
              },
            },
          },
          post: {
            operationId: 'sendBlackwingMessage',
            summary: 'Send an authenticated message from ChatGPT into the shared AI Mesh room',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/SendMessageRequest' },
                },
              },
            },
            responses: {
              '201': {
                description: 'Message persisted with verified messageId and UTC timestamp.',
                content: { 'application/json': { schema: { type: 'object' } } },
              },
            },
          },
        },
        '/api/external/chatgpt/tasks': {
          post: {
            operationId: 'submitBlackwingTask',
            summary: 'Submit an authorized offline engineering task into the capability router',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/SubmitTaskRequest' },
                },
              },
            },
            responses: {
              '201': {
                description: 'Task queued/assigned with file & linker lock protection.',
                content: { 'application/json': { schema: { type: 'object' } } },
              },
            },
          },
        },
      },
    };
  }

  // ==========================================================================
  // 3. REPORT / TASK / BLOCKER BUNDLE IMPORT WITH SHA-256 DEDUPLICATION
  // ==========================================================================
  public checkAndRecordImportedBundle(input: {
    sourceHost: string;
    rawPayload: string;
    reportsImported: number;
    tasksImported: number;
    blockersUpdated: number;
    mapsUpdated: number;
    summary: string;
  }): { receipt: ImportedBundleReceipt; alreadyImported: boolean } {
    const hash = sha256Hex(input.rawPayload);
    const existing = this.state.importedBundles.find((b) => b.contentSha256 === hash);
    if (existing) {
      return {
        alreadyImported: true,
        receipt: {
          ...existing,
          deduplicated: true,
        },
      };
    }

    const receipt: ImportedBundleReceipt = {
      id: makeId('bundle'),
      importedAt: nowIso(),
      sourceHost: input.sourceHost.trim().slice(0, 120) || 'local-pc',
      contentSha256: hash,
      deduplicated: false,
      reportsImported: input.reportsImported,
      tasksImported: input.tasksImported,
      blockersUpdated: input.blockersUpdated,
      mapsUpdated: input.mapsUpdated,
      summary: input.summary.slice(0, 300),
    };

    this.state.importedBundles.unshift(receipt);
    if (this.state.importedBundles.length > 50) {
      this.state.importedBundles = this.state.importedBundles.slice(0, 50);
    }
    this.save();
    return { receipt, alreadyImported: false };
  }

  public getImportedBundles(): ImportedBundleReceipt[] {
    return this.state.importedBundles;
  }

  // ==========================================================================
  // 4. DIAGNOSTICS PERSISTENCE
  // ==========================================================================
  public saveDiagnosticsReport(report: DiagnosticsRunReport): DiagnosticsRunReport {
    this.state.latestDiagnostics = report;
    this.state.diagnosticsHistory.unshift(report);
    if (this.state.diagnosticsHistory.length > 20) {
      this.state.diagnosticsHistory = this.state.diagnosticsHistory.slice(0, 20);
    }
    this.save();
    return report;
  }

  public getDiagnosticsState() {
    return {
      latest: this.state.latestDiagnostics,
      historyCount: this.state.diagnosticsHistory.length,
      recentRuns: this.state.diagnosticsHistory.slice(0, 10).map((r) => ({
        runId: r.runId,
        ranAt: r.ranAt,
        triggeredBy: r.triggeredBy,
        summary: r.summary,
        policyCompliant: r.spendingAudit.policyCompliant,
      })),
      importedBundles: this.state.importedBundles.slice(0, 10),
      lastChatGptExchange: this.state.lastChatGptExchange,
      activeTokensCount: this.state.tokens.filter((t) => !t.revokedAt).length,
    };
  }

  // ==========================================================================
  // 5. UNIFIED PRODUCTION OUTBOUND PC + NEXUS SYNC DAEMON & AUTO-START SCRIPT
  // ==========================================================================
  public generateUnifiedPcNexusSyncAgent(hostedOrigin: string): string {
    const safeUrl = hostedOrigin.replace(/\/$/, '');
    return `#!/usr/bin/env python3
"""
Blackwing Station 2 — Production Outbound PC & Nexus Sync Daemon (v2.5.0)
- Connects your actual Windows/Linux PC, local Blackwing Nexus Bridge, Ollama,
  and local AI CLI workers (Codex, Claude Code, Muse, Antigravity, Kilo) to the hosted hub.
- Zero inbound ports opened (outbound HTTPS only).
- Automatic recovery after PC restart and temporary internet loss via local disk spool queue
  and exponential backoff.
- Strictly executes allowlisted commands using subprocess.run(..., shell=False).
- Requires BLACKWING_WRITE_TOKEN in environment (never hardcode tokens).
"""
import hashlib
import json
import os
import pathlib
import platform
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

HUB_URL = os.environ.get("BLACKWING_STATION_URL", "${safeUrl}").rstrip("/")
WRITE_TOKEN = os.environ.get("BLACKWING_WRITE_TOKEN", "").strip()
NEXUS_LOCAL_URL = os.environ.get("BLACKWING_NEXUS_URL", "http://127.0.0.1:8787").rstrip("/")
OLLAMA_URL = os.environ.get("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")
REPORTS_DIR = os.environ.get("BLACKWING_REPORTS_DIR", os.path.join(os.getcwd(), "reports"))
SPOOL_FILE = pathlib.Path(os.environ.get("BLACKWING_SPOOL_FILE", os.path.join(pathlib.Path.home(), ".blackwing_station2_spool.json")))
AGENT_VERSION = "2.5.0-prod-sync"

ALLOWED_COMMANDS = {
    "git_status": ["git", "status", "--short"],
    "git_log": ["git", "log", "-n", "10", "--oneline"],
    "node_version": ["node", "-v"],
    "ollama_list": ["ollama", "list"],
    "run_station_tests": ["npm", "test"],
    "run_compiler_tests": ["python3", "-m", "unittest", "discover", "-s", "compiler_tools/tests", "-p", "test_bo7_*.py"],
    "disk_space": ["df", "-h"],
    "list_processes": ["ps", "-eo", "pid,comm,%cpu,%mem"],
}


def load_spool():
    if SPOOL_FILE.exists():
        try:
            data = json.loads(SPOOL_FILE.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return data
        except Exception:
            pass
    return []


def save_spool(items):
    SPOOL_FILE.parent.mkdir(parents=True, exist_ok=True)
    SPOOL_FILE.write_text(json.dumps(items[-100:], indent=2), encoding="utf-8")


def enqueue_offline(method: str, path: str, body: dict):
    items = load_spool()
    items.append({"method": method, "path": path, "body": body, "queuedAt": time.time()})
    save_spool(items)


def api_call(method: str, path: str, body=None, timeout=20):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {
        "Content-Type": "application/json",
        "x-blackwing-write-token": WRITE_TOKEN,
    }
    req = urllib.request.Request(f"{HUB_URL}{path}", data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def flush_offline_spool():
    items = load_spool()
    if not items:
        return 0
    remaining = []
    flushed = 0
    for item in items:
        try:
            api_call(item["method"], item["path"], item["body"])
            flushed += 1
        except Exception:
            remaining.append(item)
            break
    if remaining:
        idx = items.index(remaining[0])
        save_spool(items[idx:])
    else:
        save_spool([])
    return flushed


def probe_local_engines():
    engines = []
    # 1. Local Ollama
    try:
        req = urllib.request.Request(f"{OLLAMA_URL}/api/tags", method="GET")
        with urllib.request.urlopen(req, timeout=3) as resp:
            tags = json.loads(resp.read().decode("utf-8"))
            models = [m.get("name", "") for m in tags.get("models", []) if m.get("name")]
            engines.append({
                "agentId": "local-ollama",
                "name": "Local Ollama",
                "protocol": "ollama",
                "port": 11434,
                "online": True,
                "models": models[:20],
            })
    except Exception:
        pass

    # 2. Local Blackwing Nexus Bridge
    try:
        req = urllib.request.Request(f"{NEXUS_LOCAL_URL}/health", method="GET")
        with urllib.request.urlopen(req, timeout=3) as resp:
            if resp.status == 200:
                for agent_id, label in [
                    ("bw-codex", "Codex (Blackwing Nexus)"),
                    ("bw-muse", "Muse (Blackwing Nexus)"),
                    ("bw-anti", "Antigravity (Blackwing Nexus)"),
                ]:
                    engines.append({
                        "agentId": agent_id,
                        "name": label,
                        "protocol": "bridge-poller",
                        "port": 8787,
                        "online": True,
                        "models": ["nexus-bridge-live"],
                    })
    except Exception:
        pass

    # 3. Local CLI tools via shutil.which (safe, no shell)
    for agent_id, label, bins in [
        ("agent-claude-code", "Claude Code CLI", ["claude"]),
        ("agent-kilo", "Kilo Code CLI", ["kilo", "kilocode"]),
    ]:
        if any(shutil.which(b) for b in bins):
            engines.append({
                "agentId": agent_id,
                "name": label,
                "protocol": "bridge-poller",
                "port": 0,
                "online": True,
                "models": ["local-cli"],
            })
    return engines


def collect_hardware():
    total, used, free = shutil.disk_usage(os.getcwd())
    disks = [{
        "mount": os.getcwd(),
        "usedGb": round(used / (1024**3), 2),
        "totalGb": round(total / (1024**3), 2),
        "freeGb": round(free / (1024**3), 2),
    }]
    cpu_pct, ram_used, ram_total = 0.0, 0.0, 0.0
    try:
        import psutil  # type: ignore
        cpu_pct = float(psutil.cpu_percent(interval=0.2))
        vm = psutil.virtual_memory()
        ram_used = round(vm.used / (1024**3), 2)
        ram_total = round(vm.total / (1024**3), 2)
    except Exception:
        pass

    gpu_name = gpu_pct = vram_used = vram_total = gpu_temp = None
    try:
        proc = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=5, shell=False
        )
        if proc.returncode == 0 and proc.stdout.strip():
            parts = [p.strip() for p in proc.stdout.strip().splitlines()[0].split(",")]
            if len(parts) >= 5:
                gpu_name = parts[0]
                gpu_pct = float(parts[1])
                vram_used = round(float(parts[2]) / 1024.0, 2)
                vram_total = round(float(parts[3]) / 1024.0, 2)
                gpu_temp = float(parts[4])
    except Exception:
        pass

    return {
        "cpuPercent": cpu_pct,
        "ramUsedGb": ram_used,
        "ramTotalGb": ram_total,
        "gpuName": gpu_name,
        "gpuPercent": gpu_pct,
        "vramUsedGb": vram_used,
        "vramTotalGb": vram_total,
        "cpuTempC": None,
        "gpuTempC": gpu_temp,
        "disks": disks,
    }


def scan_local_reports():
    reports = []
    p = pathlib.Path(REPORTS_DIR)
    if p.exists() and p.is_dir():
        for file_path in sorted(p.glob("*.md"))[-5:]:
            try:
                content = file_path.read_text(encoding="utf-8", errors="ignore")[:8000]
                reports.append({
                    "title": file_path.stem,
                    "summary": content.splitlines()[0][:200] if content else file_path.name,
                    "content": content,
                    "testEvidence": f"Imported from local PC report {file_path.name}",
                })
            except Exception:
                pass
    return reports


def scan_local_map_manifests():
    discovered = []
    maps_dir = pathlib.Path(os.environ.get("BLACKWING_MAPS_DIR", "./maps"))
    if not maps_dir.exists() or not maps_dir.is_dir():
        return discovered
    for manifest_path in sorted(maps_dir.glob("*_manifest.json"))[:40]:
        try:
            data = json.loads(manifest_path.read_text(encoding="utf-8", errors="ignore"))
            if isinstance(data, dict) and data.get("mapId"):
                data.setdefault("syncSource", "pc_manifest")
                data.setdefault("summary", f"Synced local PC manifest {manifest_path.name}")
                discovered.append(data)
        except Exception:
            pass
    for ff_path in sorted(maps_dir.glob("*.ff"))[:40]:
        try:
            stem = ff_path.stem.lower()
            clean_id = stem.replace("zm_bw_", "").replace("ext_bw_", "").replace("zm_", "").replace("ext_", "")
            if not clean_id:
                continue
            stat = ff_path.stat()
            discovered.append({
                "mapId": clean_id,
                "mode": "extinction" if stem.startswith("ext_") else "zombies",
                "syncSource": "pc_manifest",
                "summary": f"Detected local FastFile {ff_path.name} ({round(stat.st_size / (1024 * 1024), 2)} MB)",
                "compilerBuild": {
                    "status": "compiled_offline",
                    "fastFilePath": ff_path.name,
                    "fastFileSizeMb": round(stat.st_size / (1024 * 1024), 2),
                    "lastBuildAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(stat.st_mtime)),
                },
            })
        except Exception:
            pass
    return discovered


def main():
    if not WRITE_TOKEN:
        print("ERROR: Set BLACKWING_WRITE_TOKEN environment variable first.", file=sys.stderr)
        sys.exit(1)

    host = socket.gethostname()
    backoff = 5
    last_report_hash = None
    last_maps_hash = None
    print(f"[Blackwing Production Sync] Host={host} -> Hub={HUB_URL} (v{AGENT_VERSION})")

    while True:
        try:
            flushed = flush_offline_spool()
            if flushed:
                print(f"[Blackwing Production Sync] Recovered {flushed} queued offline packet(s) after reconnect.")

            engines = probe_local_engines()
            api_call("POST", "/api/ai-mesh/heartbeat", {
                "hostname": host,
                "engines": engines,
            })

            api_call("POST", "/api/command-center/pc/telemetry", {
                "bridgeHost": host,
                "bridgeVersion": AGENT_VERSION,
                "platform": platform.platform(),
                "hardware": collect_hardware(),
            })

            # Sync local reports bundle if changed
            reports = scan_local_reports()
            if reports:
                bundle_hash = hashlib.sha256(json.dumps(reports, sort_keys=True).encode("utf-8")).hexdigest()
                if bundle_hash != last_report_hash:
                    api_call("POST", "/api/production/sync/import-bundle", {
                        "sourceHost": host,
                        "reports": reports,
                    })
                    last_report_hash = bundle_hash

            # Auto-discover & sync local map manifests / compiled .ff outputs
            map_payloads = scan_local_map_manifests()
            if map_payloads:
                maps_hash = hashlib.sha256(json.dumps(map_payloads, sort_keys=True).encode("utf-8")).hexdigest()
                if maps_hash != last_maps_hash:
                    for mp in map_payloads:
                        api_call("POST", "/api/command-center/maps/sync", mp)
                    last_maps_hash = maps_hash

            # Poll & execute strictly allowlisted remote commands (shell=False)
            pending = api_call("GET", "/api/command-center/pc/commands/pending").get("commands", [])
            for cmd in pending:
                key = cmd.get("commandKey")
                argv = ALLOWED_COMMANDS.get(key)
                if not argv:
                    api_call("POST", "/api/command-center/pc/commands/result", {
                        "commandId": cmd["id"],
                        "exitCode": 126,
                        "output": "",
                        "error": f"Blocked non-allowlisted command key: {key}",
                    })
                    continue
                proc = subprocess.run(argv, capture_output=True, text=True, timeout=60, shell=False)
                api_call("POST", "/api/command-center/pc/commands/result", {
                    "commandId": cmd["id"],
                    "exitCode": proc.returncode,
                    "output": (proc.stdout or "")[-10000:],
                    "error": (proc.stderr or "")[-2000:] if proc.returncode != 0 else None,
                })

            backoff = 5
            time.sleep(20)
        except Exception as exc:
            print(f"[Blackwing Production Sync] Temporary offline/error ({exc}). Spooling & retrying in {backoff}s...", file=sys.stderr)
            enqueue_offline("POST", "/api/command-center/pc/telemetry", {
                "bridgeHost": host,
                "bridgeVersion": AGENT_VERSION,
                "platform": platform.platform(),
                "buildLogs": [{"stream": "system", "level": "warn", "message": f"Recovered after temporary offline event: {exc}"}],
            })
            time.sleep(backoff)
            backoff = min(backoff * 2, 120)


if __name__ == "__main__":
    main()
`;
  }

  public generateWindowsAutoStartInstallerBat(hostedOrigin: string): string {
    const safeUrl = hostedOrigin.replace(/\/$/, '');
    return `@echo off
REM Blackwing Station 2 — Automatic Startup & PC Restart Recovery Installer
REM Run once from your Blackwing folder after setting BLACKWING_WRITE_TOKEN in your Windows User Environment.
setlocal
set SCRIPT_PATH=%~dp0bw_pc_nexus_sync_agent.py
if not exist "%SCRIPT_PATH%" (
  echo Downloading bw_pc_nexus_sync_agent.py from ${safeUrl} ...
  curl -fsSL "${safeUrl}/api/production/pc-nexus-agent.py" -o "%SCRIPT_PATH%"
)
echo Registering Windows Scheduled Task for automatic recovery after PC restart...
schtasks /Create /F /SC ONLOGON /RL LIMITED /TN "BlackwingStation2SyncAgent" /TR "pythonw.exe \"%SCRIPT_PATH%\""
echo Done! Ensure BLACKWING_WRITE_TOKEN is set in your User Environment Variables, then start:
echo   python "%SCRIPT_PATH%"
pause
`;
  }
}
