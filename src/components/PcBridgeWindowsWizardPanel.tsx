import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileCode2,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { station2Fetch } from '../services/station2Session';

interface WizardCheckpoint {
  id: string;
  label: string;
  status: 'verified' | 'pending_pc_connection' | 'pending_runtime_test';
  detail: string;
}

interface WizardTroubleshootingItem {
  id: string;
  symptom: string;
  cause: string;
  fix: string;
}

interface WizardStatusSnapshot {
  ok: boolean;
  pcConnected: boolean;
  bridgeHost: string | null;
  bridgeVersion: string | null;
  lastHeartbeatAt: string | null;
  liveWindowsExecutionVerified: boolean;
  exeFileName: string;
  exeBuildMethod: string;
  reusesExistingInfrastructure: boolean;
  introducesNewGateway: boolean;
  verifiedCount: number;
  totalCheckpoints: number;
  checkpoints: WizardCheckpoint[];
  troubleshooting: WizardTroubleshootingItem[];
  honestyNotice: string;
}

interface WizardManifestFile {
  archivePath: string;
  description: string;
  sha256: string;
  bytes: number;
}

interface ActiveE2eState {
  commandId: string;
  lifecycleState: string;
  completed: boolean;
  passed: boolean;
  bridgeHost?: string | null;
  acknowledgedAt?: string | null;
  exitCode?: number | null;
  output?: string;
  error?: string;
}

interface PcBridgeWindowsWizardPanelProps {
  onTelemetryUpdated?: () => void;
}

export const PcBridgeWindowsWizardPanel: React.FC<PcBridgeWindowsWizardPanelProps> = ({
  onTelemetryUpdated,
}) => {
  const [status, setStatus] = useState<WizardStatusSnapshot | null>(null);
  const [p0Audit, setP0Audit] = useState<{
    allChecksPassed: boolean;
    passedCount: number;
    totalChecks: number;
    bridgeVersion: string;
  } | null>(null);
  const [manifestFiles, setManifestFiles] = useState<WizardManifestFile[]>([]);
  const [showManifest, setShowManifest] = useState(false);
  const [showTroubleshooting, setShowTroubleshooting] = useState(false);
  const [e2eBusy, setE2eBusy] = useState(false);
  const [e2eError, setE2eError] = useState<string | null>(null);
  const [e2eNotice, setE2eNotice] = useState<string | null>(null);
  const [activeE2e, setActiveE2e] = useState<ActiveE2eState | null>(null);

  const loadWizardStatus = useCallback(async () => {
    try {
      const [statusRes, auditRes] = await Promise.all([
        station2Fetch('/api/command-center/pc/wizard/status', { headers: { Accept: 'application/json' } }),
        station2Fetch('/api/command-center/pc/wizard/audit', { headers: { Accept: 'application/json' } }),
      ]);
      if (statusRes.ok) {
        const json = (await statusRes.json()) as WizardStatusSnapshot;
        if (json.ok) setStatus(json);
      }
      if (auditRes.ok) {
        const auditJson = (await auditRes.json()) as {
          ok?: boolean;
          audit?: {
            allChecksPassed: boolean;
            passedCount: number;
            totalChecks: number;
            bridgeVersion: string;
          };
        };
        if (auditJson.ok && auditJson.audit) setP0Audit(auditJson.audit);
      }
    } catch {
      // Keep last known snapshot
    }
  }, []);

  const loadManifest = useCallback(async () => {
    try {
      const res = await station2Fetch('/api/command-center/pc/wizard/manifest', {
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; files?: WizardManifestFile[] };
        if (json.ok && Array.isArray(json.files)) setManifestFiles(json.files);
      }
    } catch {
      // Ignore transient failure
    }
  }, []);

  useEffect(() => {
    void loadWizardStatus();
    const timer = window.setInterval(() => {
      void loadWizardStatus();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [loadWizardStatus]);

  useEffect(() => {
    if (!activeE2e || activeE2e.completed) return;
    const poll = window.setInterval(async () => {
      try {
        const res = await station2Fetch(`/api/command-center/pc/wizard/e2e-test/${encodeURIComponent(activeE2e.commandId)}`, {
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          lifecycleState?: string;
          completed?: boolean;
          passed?: boolean;
          command?: {
            bridgeHost?: string | null;
            acknowledgedAt?: string | null;
            exitCode?: number | null;
            output?: string;
            error?: string;
          };
          wizard?: WizardStatusSnapshot;
        };
        if (data.wizard) setStatus(data.wizard);
        if (data.ok) {
          setActiveE2e((prev) =>
            prev
              ? {
                  ...prev,
                  lifecycleState: data.lifecycleState ?? prev.lifecycleState,
                  completed: Boolean(data.completed),
                  passed: Boolean(data.passed),
                  bridgeHost: data.command?.bridgeHost ?? prev.bridgeHost,
                  acknowledgedAt: data.command?.acknowledgedAt ?? prev.acknowledgedAt,
                  exitCode: data.command?.exitCode ?? prev.exitCode,
                  output: data.command?.output ?? prev.output,
                  error: data.command?.error ?? prev.error,
                }
              : null,
          );
          if (data.completed) {
            onTelemetryUpdated?.();
          }
        }
      } catch {
        // Retry on next tick
      }
    }, 2000);
    return () => window.clearInterval(poll);
  }, [activeE2e, onTelemetryUpdated]);

  async function runLiveE2eTest() {
    setE2eBusy(true);
    setE2eError(null);
    setE2eNotice(null);
    try {
      const res = await station2Fetch('/api/command-center/pc/wizard/e2e-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
        command?: { id: string; lifecycleState?: string; status?: string };
        wizard?: WizardStatusSnapshot;
      };
      if (data.wizard) setStatus(data.wizard);
      if (!res.ok || !data.ok || !data.command) {
        setE2eError(data.error ?? 'Owner authentication and an active Windows PC Bridge are required.');
      } else {
        setE2eNotice(data.message ?? `Dispatched live E2E test (${data.command.id}).`);
        setActiveE2e({
          commandId: data.command.id,
          lifecycleState: data.command.lifecycleState ?? 'queued',
          completed: false,
          passed: false,
        });
        onTelemetryUpdated?.();
      }
    } catch {
      setE2eError('Could not reach Station 2 backend for E2E connection test.');
    } finally {
      setE2eBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-orange-500/40 bg-[var(--bw-surface-alt)] p-4 space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Wrench className="h-4 w-4 text-orange-500 shrink-0" />
              <span>One-Click Windows PC Bridge (.exe) Installation &amp; Connection Wizard</span>
            </h3>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                status?.liveWindowsExecutionVerified
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : status?.pcConnected
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300'
              }`}
            >
              {status?.liveWindowsExecutionVerified
                ? 'LIVE WINDOWS E2E VERIFIED'
                : status?.pcConnected
                  ? 'PC ONLINE — RUN E2E TEST'
                  : 'WINDOWS EXE NOT CONNECTED YET'}
            </span>
            {p0Audit && (
              <span
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  p0Audit.allChecksPassed
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300'
                }`}
              >
                P0 AUDIT: {p0Audit.passedCount}/{p0Audit.totalChecks} · v{p0Audit.bridgeVersion} (PS 5.1 + Non-Admin)
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--bw-muted)]">
            Builds native <code className="font-mono text-[var(--bw-text)]">BlackwingPCBridge.exe</code> right on your Windows PC ($0 spend), detects existing Nexus &amp; BO7 Kronos services, preserves credentials, prevents duplicate processes (Global Mutex), enables auto-start/recovery, and includes SHA-256 rollback. Reuses your existing PC Bridge &amp; Nexus — <strong>zero new gateways</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/api/command-center/pc/wizard/download"
            download="Blackwing_PC_Bridge_Windows_EXE_Wizard.zip"
            className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3.5 py-2 text-xs font-semibold text-white min-h-[38px]"
          >
            <Download className="h-3.5 w-3.5" />
            Download Windows .EXE Wizard (.zip)
          </a>
          <button
            type="button"
            disabled={e2eBusy}
            onClick={() => void runLiveE2eTest()}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 min-h-[38px]"
          >
            <PlayCircle className="h-3.5 w-3.5" />
            {e2eBusy ? 'Starting Test...' : 'Run Live E2E Connection Test'}
          </button>
          <button
            type="button"
            onClick={() => void loadWizardStatus()}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-2 text-xs text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] min-h-[38px]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Check
          </button>
        </div>
      </div>

      {/* 3-Step Windows Activation Instructions */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3 text-xs">
        <div className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-3 space-y-1">
          <div className="font-mono text-[11px] font-bold text-orange-500">STEP 1 · ONE-CLICK BUILD &amp; INSTALL</div>
          <div className="text-[var(--bw-text)] font-medium">
            Extract ZIP → double-click <code className="font-mono">BlackwingPCBridge_Install_And_Build_EXE.cmd</code>
          </div>
          <p className="text-[11px] text-[var(--bw-muted)]">
            Compiles native <code className="font-mono">BlackwingPCBridge.exe</code> via built-in Windows .NET <code className="font-mono">csc.exe</code>, creates a Desktop shortcut, stops duplicate instances, and registers Windows auto-start &amp; 1-min crash recovery.
          </p>
        </div>

        <div className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-3 space-y-1">
          <div className="font-mono text-[11px] font-bold text-orange-500">STEP 2 · CREDENTIALS &amp; NEXUS PRESERVED</div>
          <div className="text-[var(--bw-text)] font-medium">Zero secrets in download · Zero new gateways</div>
          <p className="text-[11px] text-[var(--bw-muted)]">
            Automatically detects existing <code className="font-mono">BLACKWING_WRITE_TOKEN</code> and local Nexus (<code className="font-mono">127.0.0.1:8778</code>). Prompts securely only if no token is saved yet.
          </p>
        </div>

        <div className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-3 space-y-1">
          <div className="font-mono text-[11px] font-bold text-orange-500">STEP 3 · VERIFY OR ROLL BACK</div>
          <div className="text-[var(--bw-text)] font-medium">Live E2E Test + SHA-256 Rollback</div>
          <p className="text-[11px] text-[var(--bw-muted)]">
            Click <strong>Run Live E2E Connection Test</strong> above to verify real ACK + exit code 0. Double-click <code className="font-mono">BlackwingPCBridge_Rollback.cmd</code> anytime to revert cleanly without touching credentials or Nexus.
          </p>
        </div>
      </div>

      {/* Live E2E Feedback Banner */}
      {e2eError && (
        <div role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
          {e2eError}
        </div>
      )}
      {e2eNotice && (
        <div role="status" className="rounded-md border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-700 dark:text-sky-300">
          {e2eNotice}
        </div>
      )}
      {activeE2e && (
        <div className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-3 text-xs font-mono space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[var(--bw-text)]">
              Live E2E Command {activeE2e.commandId}
            </span>
            <span
              className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                activeE2e.lifecycleState === 'succeeded'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : activeE2e.lifecycleState === 'failed'
                    ? 'border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300'
                    : 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300'
              }`}
            >
              {activeE2e.lifecycleState}
              {activeE2e.exitCode != null ? ` (exit ${activeE2e.exitCode})` : ''}
            </span>
          </div>
          <div className="text-[11px] text-[var(--bw-muted)]">
            {activeE2e.bridgeHost ? `PC Host: ${activeE2e.bridgeHost} · ` : ''}
            {activeE2e.acknowledgedAt ? `ACK: ${new Date(activeE2e.acknowledgedAt).toLocaleTimeString()}` : 'Waiting for Windows PC Bridge ACK...'}
          </div>
          {activeE2e.output && (
            <pre className="text-[10px] text-[var(--bw-text-secondary)] whitespace-pre-wrap break-all max-h-20 overflow-y-auto">
              {activeE2e.output}
            </pre>
          )}
          {activeE2e.error && <div className="text-red-500">{activeE2e.error}</div>}
        </div>
      )}

      {/* 6-Point Live Verification Checklist */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--bw-text)]">
            Live Activation Verification Checklist ({status?.verifiedCount ?? 0}/{status?.totalCheckpoints ?? 6} Verified)
          </span>
          <span className="text-[11px] text-[var(--bw-muted)]">{status?.honestyNotice}</span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(status?.checkpoints ?? []).map((cp) => (
            <div
              key={cp.id}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 text-xs space-y-1"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-[var(--bw-text)] leading-snug">{cp.label}</span>
                {cp.status === 'verified' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                ) : cp.status === 'pending_runtime_test' ? (
                  <Clock className="h-4 w-4 text-sky-500 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                )}
              </div>
              <div className="text-[11px] text-[var(--bw-muted)] leading-snug">{cp.detail}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Footer Toggles: Package Manifest (SHA-256) & Troubleshooting / Rollback */}
      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--bw-border)] pt-3 text-xs">
        <button
          type="button"
          onClick={() => {
            const next = !showManifest;
            setShowManifest(next);
            if (next && manifestFiles.length === 0) void loadManifest();
          }}
          className="inline-flex items-center gap-1.5 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
        >
          <FileCode2 className="h-3.5 w-3.5 text-orange-500" />
          {showManifest ? 'Hide ZIP Contents & SHA-256' : 'Inspect ZIP Contents & SHA-256 (8 files + Read-Only Preview)'}
        </button>
        <button
          type="button"
          onClick={() => setShowTroubleshooting((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
        >
          <RotateCcw className="h-3.5 w-3.5 text-amber-500" />
          {showTroubleshooting ? 'Hide Troubleshooting & Rollback' : 'Troubleshooting & Rollback Guide'}
        </button>
        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--bw-muted)] ml-auto">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
          Rule 001 Safe · Ollama Excluded · $0 Spend
        </span>
      </div>

      {showManifest && (
        <div className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-3 space-y-1.5 text-[11px] font-mono">
          {manifestFiles.length === 0 ? (
            <div className="text-[var(--bw-muted)]">Loading package manifest...</div>
          ) : (
            manifestFiles.map((f) => (
              <div key={f.archivePath} className="border-b border-[var(--bw-border)] last:border-b-0 pb-1.5 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--bw-text)] font-semibold">
                  <span>{f.archivePath}</span>
                  <span className="text-[10px] text-[var(--bw-muted)]">
                    {f.bytes} B · SHA256:{f.sha256.slice(0, 16)}
                  </span>
                </div>
                <div className="font-sans text-[11px] text-[var(--bw-muted)]">{f.description}</div>
              </div>
            ))
          )}
        </div>
      )}

      {showTroubleshooting && (
        <div className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-3 space-y-2 text-xs">
          {(status?.troubleshooting ?? []).map((item) => (
            <div key={item.id} className="border-b border-[var(--bw-border)] last:border-b-0 pb-2 last:pb-0 space-y-0.5">
              <div className="font-semibold text-[var(--bw-text)]">{item.symptom}</div>
              <div className="text-[11px] text-[var(--bw-muted)]">
                <strong>Cause:</strong> {item.cause}
              </div>
              <div className="text-[11px] text-[var(--bw-text-secondary)]">
                <strong>Fix:</strong> {item.fix}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
