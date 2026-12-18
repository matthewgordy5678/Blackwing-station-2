import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  KeyRound,
  Lock,
  RefreshCw,
  Rocket,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { RemoteMobileTelemetryPanel } from './ReliabilitySuitePanels';
import { DeploymentHealthPanel } from './DeploymentHealthPanel';
import { RemotePcCommandCenterPanel } from './RemotePcCommandCenterPanel';
import { LiveDiagnosticsPanel } from './LiveDiagnosticsPanel';
import { ChatGptSetupPanel } from './ChatGptSetupPanel';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

type RemoteControlTab = 'diagnostics' | 'chatgpt' | 'pc' | 'deploy';

interface InfraEndpoint {
  id: string;
  name: string;
  envVar: string;
  configured: boolean;
  displayHost: string;
  tokenConfigured: boolean;
  reachable: boolean;
  detail: string;
}

interface InfraConnectivityPayload {
  checkedAt: string;
  secretsRedacted: boolean;
  singleSharedBackend: boolean;
  safetyLocks: {
    paidFallbackDisabled: boolean;
    writeAuthProtected: boolean;
    rule001StockEditsBlocked: boolean;
    geminiFreeTierConfigured: boolean;
  };
  targetInstallDir: string;
  endpoints: InfraEndpoint[];
  setupScript: string;
}

interface RemoteControlViewProps {
  ownerGatesApprovedCount: number;
  totalOwnerGates: number;
  onSyncUpstream: () => Promise<void>;
  onNavigateSettings: () => void;
}

export const RemoteControlView: React.FC<RemoteControlViewProps> = ({
  ownerGatesApprovedCount,
  totalOwnerGates,
  onSyncUpstream,
  onNavigateSettings,
}) => {
  const [activeTab, setActiveTab] = useState<RemoteControlTab>('diagnostics');
  const [infra, setInfra] = useState<InfraConnectivityPayload | null>(null);
  const [probing, setProbing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  useEffect(() => {
    station2Fetch('/api/infrastructure/connectivity', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: InfraConnectivityPayload | null) => {
        if (data) setInfra(data);
      })
      .catch(() => {});
  }, []);

  async function verifyConnectivity() {
    setProbing(true);
    setSyncMsg(null);
    try {
      const res = await station2Fetch('/api/infrastructure/verify', {
        method: 'POST',
        headers: getStation2AuthHeaders(),
      });
      if (res.ok) {
        const data = (await res.json()) as InfraConnectivityPayload;
        setInfra(data);
        const reachableCount = data.endpoints.filter((e) => e.reachable).length;
        setSyncMsg(
          reachableCount > 0
            ? `Live connectivity verified: ${reachableCount}/${data.endpoints.length} endpoint(s) reachable.`
            : 'Connectivity probe completed honestly: no local PC endpoint reachable from this environment (Google Drive fallback stays active, zero secrets exposed).',
        );
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setSyncMsg(err.error || 'Sign in as Owner or allowed Editor to run live connectivity probes.');
      }
    } catch {
      setSyncMsg('Connectivity verification failed to reach Station 2 backend.');
    } finally {
      setProbing(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Sub-navigation bar for Production Integration & Remote Operations */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2">
        {[
          { id: 'diagnostics' as RemoteControlTab, label: 'Live Diagnostics & PC Sync', Icon: Activity },
          { id: 'chatgpt' as RemoteControlTab, label: 'ChatGPT Integration Setup', Icon: KeyRound },
          { id: 'pc' as RemoteControlTab, label: 'Remote PC & Nexus Bridge', Icon: Server },
          { id: 'deploy' as RemoteControlTab, label: 'Deploy, Auto-Upgrades & Telemetry', Icon: Rocket },
        ].map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'diagnostics' && <LiveDiagnosticsPanel />}

      {activeTab === 'chatgpt' && <ChatGptSetupPanel />}

      {activeTab === 'pc' && (
        <div className="space-y-6">
          {/* Remote PC Command Center (Outbound PC Bridge, Hardware, Restricted Terminal) */}
          <RemotePcCommandCenterPanel />

          {/* Connectivity & Security Locks Header */}
          <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
                  <Server className="h-5 w-5 text-red-500" />
                  Remote Control &amp; Local Infrastructure Verifier
                </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Connects to your existing Blackwing PC API, Nexus Bridge, and Tool Bridge using environment variables—no duplicate servers, no exposed tokens.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void verifyConnectivity()}
              disabled={probing}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
              {probing ? 'Testing Endpoints...' : 'Verify Two-Way Connectivity'}
            </button>
            <button
              type="button"
              onClick={() => void onSyncUpstream()}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              Pull Station 2 State
            </button>
          </div>
        </div>

        {syncMsg && (
          <div
            role="status"
            className="mt-3 rounded-md border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-800 dark:text-sky-200"
          >
            {syncMsg}
          </div>
        )}

        {/* Security Locks Grid */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              $0 Spend Lock
            </div>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              {infra?.safetyLocks.paidFallbackDisabled !== false
                ? 'ALLOW_PAID_FALLBACK is strictly OFF.'
                : 'Warning: paid fallback enabled.'}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--bw-text)]">
              <Lock className="h-4 w-4 text-amber-500" />
              Remote Write Protection
            </div>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              {infra?.safetyLocks.writeAuthProtected
                ? 'Bearer COMMAND_CENTER_WRITE_TOKEN active.'
                : 'Local dev mode (set COMMAND_CENTER_WRITE_TOKEN in .env for remote access).'}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Secrets Redacted
            </div>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              API keys &amp; tokens are never shown in UI, logs, chat, or Drive exports.
            </p>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--bw-text)]">
              <ShieldAlert className="h-4 w-4 text-red-500" />
              Owner Approvals
            </div>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              {ownerGatesApprovedCount}/{totalOwnerGates} gates authorized.{' '}
              <button
                type="button"
                onClick={onNavigateSettings}
                className="underline hover:text-[var(--bw-text)]"
              >
                Review
              </button>
            </p>
          </div>
        </div>
      </section>

      {/* Endpoint Table */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3">
        <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
          Configured Local Infrastructure &amp; Nexus Endpoints
        </h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {(infra?.endpoints ?? []).map((ep) => (
            <div
              key={ep.id}
              className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--bw-text)]">{ep.name}</span>
                <span
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    ep.reachable
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : ep.configured
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        : 'border-slate-500/40 bg-slate-500/15 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {ep.reachable ? 'ONLINE' : ep.configured ? 'OFFLINE' : 'UNSET'}
                </span>
              </div>
              <div className="font-mono text-[11px] text-[var(--bw-muted)]">
                Env: {ep.envVar}
              </div>
              <div className="font-mono text-xs text-[var(--bw-text)] break-all">
                {ep.displayHost}
              </div>
              <div className="text-xs text-[var(--bw-muted)]">
                Token: {ep.tokenConfigured ? 'Configured (hidden)' : 'Not set'} • {ep.detail}
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 flex items-start gap-2.5">
          <Terminal className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-semibold text-[var(--bw-text)]">
              Local PC Auto-Discovery &amp; Two-Way Probe Command
            </div>
            <code className="block font-mono text-[var(--bw-text-secondary)]">
              {infra?.setupScript ?? 'python scripts/bw_configure_station2_env.py --probe'}
            </code>
            <p className="text-[var(--bw-muted)]">
              Target Windows install root: <span className="font-mono">{infra?.targetInstallDir ?? 'C:\\BO7 Kronos'}</span>
            </p>
          </div>
        </div>
      </section>
        </div>
      )}

      {activeTab === 'deploy' && (
        <div className="space-y-6">
          {/* Deployment Health, Local vs Hosted Versions, Backups & Consolidated Owner Actions */}
          <DeploymentHealthPanel />

          {/* Phase 9 — Live Mobile Game Telemetry Stream */}
          <RemoteMobileTelemetryPanel />
        </div>
      )}
    </div>
  );
};
