import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  ChevronDown,
  ChevronUp,
  Power,
  RefreshCw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';
import type { DepartmentId } from '../types/blackwing';

interface AutopilotPermissionsPolicy {
  autoDelegateTasks: boolean;
  autoDependencyAdvance: boolean;
  autoRecoverInactiveAgents: boolean;
  autoRunRegressionTests: boolean;
  autoRedistributeOnQuotaLimit: boolean;
  autoRoutineSync: boolean;
  autoApproveSafeReadOnly: boolean;
  allowStockFileEdits: false;
  allowUnverifiedReleaseInstall: false;
  allowPaidSpend: false;
  allowUnapprovedPublicDeploy: false;
  updatedAt: string;
  updatedBy: string;
}

interface QuietModeConfig {
  enabled: boolean;
  emergencyOnlyNotifications: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  dailyReportEnabled: boolean;
  dailyReportTime: string;
  phoneNotificationsAllowed: boolean;
  updatedAt: string;
  updatedBy: string;
}

interface AutopilotHeroPayload {
  autopilot: {
    status: string;
    emergencyStopped: boolean;
    connectedAgents: number;
    totalAgents: number;
    activeTasks: number;
    completedTasks: number;
    permissions: AutopilotPermissionsPolicy;
  };
  quietMode: QuietModeConfig;
  coordination: {
    museLane: string;
    kiloLane: string;
    nonConflictingFileLocksActive: boolean;
  };
}

interface HomeAutopilotHeroProps {
  onNavigateDepartment: (dept: DepartmentId) => void;
}

export const HomeAutopilotHero: React.FC<HomeAutopilotHeroProps> = ({
  onNavigateDepartment,
}) => {
  const [data, setData] = useState<AutopilotHeroPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [showPermissions, setShowPermissions] = useState(false);
  const [showQuietConfig, setShowQuietConfig] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notifState, setNotifState] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );

  const loadState = useCallback(async () => {
    try {
      const res = await station2Fetch('/api/command-center/suite/overview', {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const json = (await res.json()) as AutopilotHeroPayload & { ok?: boolean };
      if (json.ok) {
        setData({
          autopilot: json.autopilot,
          quietMode: json.quietMode,
          coordination: json.coordination,
        });
      }
    } catch {
      // Keep last loaded state
    }
  }, []);

  useEffect(() => {
    void loadState();
    const timer = window.setInterval(() => {
      void loadState();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [loadState]);

  const isRunning = data?.autopilot.status === 'running' && !data?.autopilot.emergencyStopped;

  async function handleToggleAutopilot() {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const endpoint = isRunning ? '/api/ai-mesh/autopilot/stop' : '/api/ai-mesh/autopilot/start';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          reason: isRunning
            ? 'Owner switched Blackwing Autopilot OFF from Home Dashboard'
            : 'Owner switched Blackwing Autopilot ON from Home Dashboard',
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setErrorMsg(json.error ?? 'Sign in as Owner or allowed Editor to toggle Blackwing Autopilot.');
      } else {
        setFeedback(
          isRunning
            ? 'Blackwing Autopilot turned OFF safely. In-flight work checkpointed.'
            : 'Blackwing Autopilot turned ON. Persistent background event-driven coordination active ($0 spend locked).',
        );
        await loadState();
      }
    } catch {
      setErrorMsg('Could not reach Blackwing Autopilot endpoint.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSafeRecovery() {
    setRecovering(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/ai-mesh/recover-inactive', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        recoveredCount?: number;
        reassignedTasksCount?: number;
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Sign in as Owner or Editor to run Safe Service & Agent Recovery.');
      } else {
        setFeedback(
          `Safe recovery completed: ${json.recoveredCount ?? 0} inactive agent(s) checked, ${json.reassignedTasksCount ?? 0} routine task(s) safely reassigned without interrupting active builds.`,
        );
        await loadState();
      }
    } catch {
      setErrorMsg('Could not reach safe recovery endpoint.');
    } finally {
      setRecovering(false);
    }
  }

  async function handlePermissionToggle(
    key: keyof Pick<
      AutopilotPermissionsPolicy,
      | 'autoDelegateTasks'
      | 'autoDependencyAdvance'
      | 'autoRecoverInactiveAgents'
      | 'autoRunRegressionTests'
      | 'autoRedistributeOnQuotaLimit'
      | 'autoRoutineSync'
      | 'autoApproveSafeReadOnly'
    >,
    value: boolean,
  ) {
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/suite/autopilot-policy', {
        method: 'PATCH',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ [key]: value }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Sign in as Owner or Editor to update Autopilot permissions.');
      } else {
        await loadState();
      }
    } catch {
      setErrorMsg('Could not update Autopilot permission.');
    }
  }

  async function handleQuietModePatch(patch: Partial<QuietModeConfig>) {
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/suite/quiet-mode', {
        method: 'PATCH',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(patch),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Sign in as Owner or Editor to update Quiet Mode settings.');
      } else {
        await loadState();
      }
    } catch {
      setErrorMsg('Could not update Quiet Mode settings.');
    }
  }

  async function handleEnablePhoneNotifications() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifState('unsupported');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifState(perm);
    if (perm === 'granted') {
      await handleQuietModePatch({ phoneNotificationsAllowed: true });
      setFeedback('Browser / phone notifications enabled for critical approvals and emergency alerts.');
    }
  }

  const perms = data?.autopilot.permissions;
  const quiet = data?.quietMode;

  return (
    <section
      aria-label="Blackwing Autopilot Master Control"
      className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--bw-muted)]">
            <span className="font-semibold text-[var(--bw-text)]">Blackwing Autopilot</span>
            <span aria-hidden="true">·</span>
            <span>Persistent Background Backend</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              $0 Spend Locked
            </span>
            <span aria-hidden="true">·</span>
            <span>Rule 001 Active</span>
          </div>

          <h2 className="font-display text-xl sm:text-2xl font-bold text-[var(--bw-text)]">
            Autonomous Command Center —{' '}
            <span
              className={
                data?.autopilot.emergencyStopped
                  ? 'text-red-500'
                  : isRunning
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
              }
            >
              {data?.autopilot.emergencyStopped
                ? 'Emergency Stopped'
                : isRunning
                  ? 'Autopilot ON'
                  : 'Autopilot OFF'}
            </span>
          </h2>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--bw-muted)] font-mono tabular-nums">
            <span>
              Verified AIs: {data ? `${data.autopilot.connectedAgents}/${data.autopilot.totalAgents}` : '—'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Active Queue: {data?.autopilot.activeTasks ?? 0}</span>
            <span aria-hidden="true">·</span>
            <span>Completed: {data?.autopilot.completedTasks ?? 0}</span>
            <span aria-hidden="true">·</span>
            <span>
              Quiet Mode: {quiet?.enabled ? `ON (${quiet.quietHoursStart}–${quiet.quietHoursEnd})` : 'OFF'}
            </span>
          </div>
        </div>

        {/* Prominent Master ON/OFF Switch + Quiet Mode & Permissions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleToggleAutopilot()}
            disabled={busy || Boolean(data?.autopilot.emergencyStopped)}
            className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-bold transition whitespace-nowrap disabled:opacity-50 ${
              isRunning
                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                : 'bg-red-600 text-white hover:bg-red-500'
            }`}
          >
            <Power className="h-4 w-4 shrink-0" />
            <span>
              {busy
                ? 'Updating...'
                : isRunning
                  ? 'Autopilot ON — Turn OFF'
                  : 'Autopilot OFF — Turn ON'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleQuietModePatch({ enabled: !(quiet?.enabled ?? false) })}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs font-semibold transition whitespace-nowrap ${
              quiet?.enabled
                ? 'border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]'
            }`}
          >
            {quiet?.enabled ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
            <span>{quiet?.enabled ? 'Quiet Mode ON' : 'Quiet Mode'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSafeRecovery()}
            disabled={recovering}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2.5 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${recovering ? 'animate-spin' : ''}`} />
            <span>Safe Recovery</span>
          </button>
        </div>
      </div>

      {/* Expandable Policy & Quiet Mode Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--bw-border)] text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowPermissions((v) => !v);
              setShowQuietConfig(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap"
          >
            <Sliders className="h-3.5 w-3.5 text-red-500" />
            <span>Autopilot Permissions</span>
            {showPermissions ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowQuietConfig((v) => !v);
              setShowPermissions(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap"
          >
            <Bell className="h-3.5 w-3.5 text-sky-500" />
            <span>Quiet Hours &amp; Daily Report</span>
            {showQuietConfig ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => onNavigateDepartment('ai')}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap"
          >
            <span>Open AI Group Chat</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-[var(--bw-muted)]">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
          <span>Muse &amp; Kilo file-lock coordination active · Ollama excluded from dev</span>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {feedback && (
        <div role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
          {feedback}
        </div>
      )}

      {/* Configurable Autopilot Permissions Panel */}
      {showPermissions && perms && (
        <div className="pt-3 border-t border-[var(--bw-border)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--bw-text)]">
              Configurable Autopilot Permissions (Server-Persisted)
            </span>
            <span className="text-[var(--bw-muted)] font-mono text-[11px]">
              Updated by {perms.updatedBy}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {(
              [
                ['autoDelegateTasks', 'Automatic task delegation by capability'],
                ['autoDependencyAdvance', 'Advance dependent tasks when blockers clear'],
                ['autoRecoverInactiveAgents', 'Safely recover inactive authorized agents'],
                ['autoRunRegressionTests', 'Run regression tests after proposed repairs'],
                ['autoRedistributeOnQuotaLimit', 'Redistribute tasks on quota limits ($0 spend)'],
                ['autoRoutineSync', 'Automatic routine data synchronization'],
                ['autoApproveSafeReadOnly', 'Auto-approve read-only diagnostics'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 cursor-pointer"
              >
                <span className="text-[var(--bw-text)]">{label}</span>
                <input
                  type="checkbox"
                  checked={perms[key]}
                  onChange={(e) => void handlePermissionToggle(key, e.target.checked)}
                  className="h-4 w-4 accent-red-600 shrink-0"
                />
              </label>
            ))}
          </div>
          <p className="text-[11px] text-[var(--bw-muted)]">
            Hard-locked safety boundaries (cannot be enabled): Stock retail file edits (Rule 001), unverified package installs, paid fallback spending, and unapproved public deployments always require explicit Owner authorization.
          </p>
        </div>
      )}

      {/* Quiet Mode & Daily Report Schedule Panel */}
      {showQuietConfig && quiet && (
        <div className="pt-3 border-t border-[var(--bw-border)] space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 cursor-pointer">
              <span className="text-[var(--bw-text)]">Emergency-only alerts</span>
              <input
                type="checkbox"
                checked={quiet.emergencyOnlyNotifications}
                onChange={(e) => void handleQuietModePatch({ emergencyOnlyNotifications: e.target.checked })}
                className="h-4 w-4 accent-red-600"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2">
              <span className="text-[var(--bw-muted)]">Quiet Start</span>
              <input
                type="time"
                value={quiet.quietHoursStart}
                onChange={(e) => void handleQuietModePatch({ quietHoursStart: e.target.value })}
                className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-0.5 font-mono text-[var(--bw-text)]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2">
              <span className="text-[var(--bw-muted)]">Quiet End</span>
              <input
                type="time"
                value={quiet.quietHoursEnd}
                onChange={(e) => void handleQuietModePatch({ quietHoursEnd: e.target.value })}
                className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-0.5 font-mono text-[var(--bw-text)]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2">
              <span className="text-[var(--bw-muted)]">Daily Report</span>
              <input
                type="time"
                value={quiet.dailyReportTime}
                onChange={(e) => void handleQuietModePatch({ dailyReportTime: e.target.value })}
                className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-0.5 font-mono text-[var(--bw-text)]"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--bw-muted)]">
              Browser / Phone Push Status: <strong className="font-mono text-[var(--bw-text)]">{notifState}</strong>
            </span>
            <button
              type="button"
              onClick={() => void handleEnablePhoneNotifications()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              <Bell className="h-3.5 w-3.5 text-sky-500" />
              <span>Enable Phone / Browser Alerts</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
