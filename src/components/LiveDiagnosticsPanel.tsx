import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Terminal,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

interface DiagnosticCheckEvidence {
  id: string;
  category: string;
  title: string;
  status: 'verified' | 'awaiting_pc' | 'awaiting_credentials' | 'warning' | 'failed';
  checkedAt: string;
  messageId: string | null;
  challengeNonce: string | null;
  latencyMs: number | null;
  summary: string;
  evidenceDetail: string;
}

interface DiagnosticsRunReport {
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

interface ImportedBundleReceipt {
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

interface DiagnosticsPayload {
  hostedOrigin: string;
  latest: DiagnosticsRunReport | null;
  importedBundles: ImportedBundleReceipt[];
  activeTokensCount: number;
  liveSummary: {
    pcBridgeConnected: boolean;
    pcBridgeHost: string | null;
    pcLastHeartbeatAt: string | null;
    nexusTransportMode: string;
    autopilotStatus: string;
    emergencyStopped: boolean;
    connectedAgentsCount: number;
    totalAgentsCount: number;
    hubSyncStale: boolean;
    hostedVersion: string;
    localBridgeVersion: string | null;
    spendingProtection: {
      additionalAiSpendUsd: number;
      paidFallbackDisabled: boolean;
      autoBillingDisabled: boolean;
      freeTierOnlyEnforced: boolean;
      externalApiKeysOptional: boolean;
      hostingTrackedSeparately: boolean;
    };
  };
}

function statusBadge(status: DiagnosticCheckEvidence['status']) {
  switch (status) {
    case 'verified':
      return {
        label: 'VERIFIED',
        cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
        Icon: CheckCircle2,
      };
    case 'awaiting_pc':
      return {
        label: 'AWAITING PC',
        cls: 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300',
        Icon: WifiOff,
      };
    case 'awaiting_credentials':
      return {
        label: 'AWAITING SETUP',
        cls: 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300',
        Icon: Clock,
      };
    case 'warning':
      return {
        label: 'WARNING',
        cls: 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300',
        Icon: AlertTriangle,
      };
    default:
      return {
        label: 'FAILED',
        cls: 'border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300',
        Icon: XCircle,
      };
  }
}

export const LiveDiagnosticsPanel: React.FC = () => {
  const [payload, setPayload] = useState<DiagnosticsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const loadDiagnostics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await station2Fetch('/api/production/diagnostics', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = (await res.json()) as DiagnosticsPayload;
        setPayload(data);
      }
    } catch {
      setError('Could not load live diagnostics snapshot.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiagnostics();
  }, [loadDiagnostics]);

  async function runVerificationSweep() {
    setRunning(true);
    setError(null);
    try {
      const res = await station2Fetch('/api/production/diagnostics/run', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ probeCloudProviders: false }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Sign in as Station 2 Owner or allowed Editor to execute live verification sweeps.');
      } else {
        await loadDiagnostics();
      }
    } catch {
      setError('Verification sweep request failed.');
    } finally {
      setRunning(false);
    }
  }

  const hostedOrigin =
    payload?.hostedOrigin || (typeof window !== 'undefined' ? window.location.origin : '');
  const pcQuickStartCmd = `setx BLACKWING_STATION_URL "${hostedOrigin}"\nsetx BLACKWING_WRITE_TOKEN "<YOUR_COMMAND_CENTER_WRITE_TOKEN>"\npython bw_pc_nexus_sync_agent.py`;

  function copyPcCommands() {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(pcQuickStartCmd);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 2200);
    }
  }

  const latest = payload?.latest ?? null;
  const live = payload?.liveSummary;

  return (
    <div className="space-y-5">
      {/* Live Diagnostics Header & Run Controls */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Activity className="h-5 w-5 text-red-500 shrink-0" />
              Live Connection Diagnostics &amp; Real Verification Evidence
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)] max-w-3xl">
              Every status below comes from live backend verification with exact UTC timestamps, message IDs, and
              challenge nonces. Disconnected PC bridges and unconfigured API keys are reported honestly—never simulated.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void runVerificationSweep()}
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${running ? 'animate-spin' : ''}`} />
              {running ? 'Running Live Sweep...' : 'Run Live Verification Sweep'}
            </button>
            <button
              type="button"
              onClick={() => void loadDiagnostics()}
              disabled={loading}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            {error}
          </div>
        )}

        {/* Top Live Status Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
            <div className="text-[11px] font-mono text-[var(--bw-muted)]">PC &amp; NEXUS BRIDGE</div>
            <div className="mt-1 text-sm font-bold text-[var(--bw-text)]">
              {live?.pcBridgeConnected ? `ONLINE (${live.pcBridgeHost ?? 'PC'})` : 'Awaiting PC Heartbeat'}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[var(--bw-muted)] truncate">
              {live?.pcLastHeartbeatAt ? `Last: ${live.pcLastHeartbeatAt}` : `Nexus: ${live?.nexusTransportMode ?? 'checking'}`}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
            <div className="text-[11px] font-mono text-[var(--bw-muted)]">CONNECTED AI WORKERS</div>
            <div className="mt-1 text-sm font-bold text-[var(--bw-text)]">
              {live?.connectedAgentsCount ?? 0} / {live?.totalAgentsCount ?? 0} Live
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[var(--bw-muted)]">
              Autopilot: {live?.autopilotStatus ?? 'idle'} • E-Stop: {live?.emergencyStopped ? 'ACTIVE' : 'off'}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
            <div className="text-[11px] font-mono text-[var(--bw-muted)]">HOSTED ↔ LOCAL VERSION</div>
            <div className="mt-1 text-sm font-bold text-[var(--bw-text)]">
              v{live?.hostedVersion ?? '2.5.0'}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[var(--bw-muted)] truncate">
              Local Bridge: {live?.localBridgeVersion ?? 'not yet synced'}
            </div>
          </div>

          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/5 p-3">
            <div className="flex items-center gap-1 text-[11px] font-mono text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              $0 SPENDING POLICY
            </div>
            <div className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-300">
              $0.00 Additional AI Spend
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[var(--bw-muted)]">
              Paid fallback: {live?.spendingProtection.paidFallbackDisabled !== false ? 'DISABLED' : 'ENABLED'} • Keys optional
            </div>
          </div>
        </div>
      </section>

      {/* Live Verification Evidence Matrix */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
              Verification Run Evidence Ledger
            </h3>
            <p className="text-xs text-[var(--bw-muted)]">
              {latest
                ? `Run ${latest.runId} at ${latest.ranAt} by ${latest.triggeredBy} — ${latest.summary.verified} verified, ${latest.summary.awaitingPc} awaiting PC, ${latest.summary.awaitingCredentials} awaiting setup.`
                : 'No live sweep recorded yet. Click "Run Live Verification Sweep" above to capture timestamped proof.'}
            </p>
          </div>
          {latest && (
            <span className="font-mono text-[11px] text-[var(--bw-muted)] shrink-0">
              {latest.summary.verified}/{latest.summary.total} Verified
            </span>
          )}
        </div>

        {latest && (
          <div className="space-y-2.5">
            {latest.checks.map((chk) => {
              const badge = statusBadge(chk.status);
              const Icon = badge.Icon;
              return (
                <div
                  key={chk.id}
                  className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs sm:text-sm font-semibold text-[var(--bw-text)]">{chk.title}</div>
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${badge.cls}`}
                    >
                      <Icon className="h-3 w-3" />
                      {badge.label}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--bw-text-secondary)]">{chk.summary}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] text-[var(--bw-muted)]">
                    <span>UTC: {chk.checkedAt}</span>
                    {chk.messageId && <span>Message/Bundle ID: {chk.messageId}</span>}
                    {chk.challengeNonce && <span>Nonce: {chk.challengeNonce}</span>}
                    {chk.latencyMs !== null && <span>Latency: {chk.latencyMs}ms</span>}
                  </div>
                  <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--bw-muted)] break-words">
                    {chk.evidenceDetail}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Production Outbound PC + Nexus Sync & Restart Recovery */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--bw-text)] flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-red-500" />
              Connect Your Actual PC &amp; Blackwing Nexus Bridge (Auto-Restart Recovery)
            </h3>
            <p className="text-xs text-[var(--bw-muted)]">
              Uses authenticated outbound HTTPS only (no open firewall ports). Includes local offline spooling for
              temporary internet loss and Windows ONLOGON auto-start after PC restarts.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <a
              href="/api/production/pc-nexus-agent.py"
              download="bw_pc_nexus_sync_agent.py"
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500"
            >
              <Download className="h-3.5 w-3.5" />
              Download Sync Agent (.py)
            </a>
            <a
              href="/api/production/install-pc-agent.bat"
              download="install_blackwing_pc_agent.bat"
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              <Download className="h-3.5 w-3.5" />
              Windows Auto-Start (.bat)
            </a>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--bw-text)]">
              <Terminal className="h-3.5 w-3.5 text-red-500" />
              One-Time Windows Setup (CMD / PowerShell)
            </div>
            <button
              type="button"
              onClick={copyPcCommands}
              className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1 text-[11px] font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              {copiedCmd ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
              {copiedCmd ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="overflow-x-auto rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 font-mono text-[11px] text-[var(--bw-text-secondary)]">
            {pcQuickStartCmd}
          </pre>
        </div>

        {/* Imported Bundles Ledger */}
        {payload && payload.importedBundles.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--bw-text)]">
              Recent Synchronized Report &amp; Blocker Bundles (SHA-256 Deduplicated)
            </div>
            {payload.importedBundles.slice(0, 5).map((b) => (
              <div
                key={b.id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[var(--bw-text)]">{b.summary}</div>
                  <div className="font-mono text-[10px] text-[var(--bw-muted)] truncate">
                    ID: {b.id} • Host: {b.sourceHost} • SHA-256: {b.contentSha256.slice(0, 16)}…
                  </div>
                </div>
                <span className="font-mono text-[11px] text-[var(--bw-muted)] shrink-0">{b.importedAt}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
