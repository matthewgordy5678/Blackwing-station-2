import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ChevronDown,
  Clock,
  DownloadCloud,
  GitBranch,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { station2Fetch } from '../services/station2Session';

export type UpdateHubMode = 'quick_sync' | 'full_update' | 'repair_and_sync';

interface UpdateHubStepResult {
  id: string;
  label: string;
  status: 'synced' | 'checked' | 'awaiting_pc' | 'skipped_active_build' | 'approval_required' | 'failed';
  checkedAt: string;
  detail: string;
}

interface UpdateHubChangelogEntry {
  id: string;
  timestamp: string;
  mode: UpdateHubMode;
  triggeredBy: string;
  version: string;
  backupSnapshotId: string | null;
  summary: string;
  failedComponents: string[];
  steps: UpdateHubStepResult[];
}

interface UpdateHubState {
  currentVersion: string;
  latestAvailableVersion: string;
  autoSyncEnabled: boolean;
  syncIntervalSeconds: number;
  lastSuccessfulUpdateAt: string | null;
  nextScheduledSyncAt: string | null;
  lastBackupSnapshotId: string | null;
  failedComponents: string[];
  lastRunSteps: UpdateHubStepResult[];
  changelog: UpdateHubChangelogEntry[];
}

interface CicdStageProgress {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'passed' | 'skipped' | 'failed' | 'rolled_back';
  detail: string;
  updatedAt: string;
}

interface CicdDeploymentRun {
  runId: string;
  mode: string;
  status:
    | 'idle'
    | 'verifying'
    | 'deploying'
    | 'deployed'
    | 'rolled_back'
    | 'deferred_active_session'
    | 'awaiting_owner_approval'
    | 'failed';
  progressPct: number;
  version: string;
  commitSha: string | null;
  revision: string | null;
  previousRevision: string | null;
  backupSnapshotId: string | null;
  securitySensitive: boolean;
  ownerApprovalRequired: boolean;
  autoRolledBack: boolean;
  workflowUrl: string | null;
  triggeredBy: string;
  startedAt: string;
  finishedAt: string | null;
  summary: string;
  stages: CicdStageProgress[];
}

interface CicdAttentionNotification {
  id: string;
  severity: 'error' | 'action_required';
  title: string;
  detail: string;
  runId: string | null;
  createdAt: string;
  acknowledged: boolean;
}

interface CicdStatusSnapshot {
  ok: boolean;
  generatedAt: string;
  currentVersion: string;
  currentCommitSha: string | null;
  latestDetectedVersion: string;
  latestDetectedCommitSha: string | null;
  latestDetectedChangelog: string;
  updateAvailable: boolean;
  lastVersionCheckAt: string | null;
  lastVersionCheckNote: string;
  activeRevision: string | null;
  lastHealthyRevision: string | null;
  policy: {
    routineAutoUpdateEnabled: boolean;
    autoRollbackOnFailure: boolean;
    notifyOnlyOnFailureOrAttention: boolean;
    preserveExistingAddressAndData: boolean;
    zeroAdditionalSpendLocked: boolean;
    neverInterruptGameplayOrBuilds: boolean;
    requireIndividualOwnerApprovalForSecurityChanges: boolean;
    githubRepository: string | null;
    githubBranch: string;
    cloudRunServiceName: string | null;
    cloudRunRegion: string;
  };
  artifactsReady: {
    githubWorkflowPresent: boolean;
    dockerfilePresent: boolean;
    canaryHealthScriptPresent: boolean;
  };
  connections: {
    githubRepositoryConfigured: boolean;
    githubDispatchTokenConfigured: boolean;
    signedCallbackSecretConfigured: boolean;
    zeroAdditionalSpendEnforced: boolean;
  };
  activeSessionGuard: {
    activeBuildRunning: boolean;
    activeGameplayRunning: boolean;
    pcConnected: boolean;
    safeToDeployNow: boolean;
  };
  aiStudioPublishingAssessment: {
    existingAddressPreserved: string;
    supportsHeadlessAutoDeploy: boolean;
    explanation: string;
    recommendedZeroSpendApproach: string;
    migrationHeldPendingOwnerApproval: boolean;
  };
  activeRun: CicdDeploymentRun | null;
  runs: CicdDeploymentRun[];
  attentionNotifications: CicdAttentionNotification[];
  unreadAttentionCount: number;
}

interface UpdateHubResponse {
  ok?: boolean;
  updateHub?: UpdateHubState;
  cicd?: CicdStatusSnapshot;
  hostedVersion?: string;
  activeBuildRunning?: boolean;
  activeGameplayRunning?: boolean;
  pcConnected?: boolean;
  publishWebhookConfigured?: boolean;
  publishWebhookHost?: string | null;
  zeroAdditionalSpendEnforced?: boolean;
  error?: string;
}

interface CentralizedUpdateHubControlProps {
  compact?: boolean;
  onSyncCompleted?: () => void;
}

function formatShortTime(iso: string | null): string {
  if (!iso) return 'Never';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return iso.slice(11, 19);
  }
}

export const CentralizedUpdateHubControl: React.FC<CentralizedUpdateHubControlProps> = ({
  compact = false,
  onSyncCompleted,
}) => {
  const [open, setOpen] = useState(false);
  const [hub, setHub] = useState<UpdateHubState | null>(null);
  const [cicd, setCicd] = useState<CicdStatusSnapshot | null>(null);
  const [meta, setMeta] = useState<{
    activeBuildRunning: boolean;
    activeGameplayRunning: boolean;
    pcConnected: boolean;
    publishWebhookConfigured: boolean;
    publishWebhookHost: string | null;
  }>({
    activeBuildRunning: false,
    activeGameplayRunning: false,
    pcConnected: false,
    publishWebhookConfigured: false,
    publishWebhookHost: null,
  });
  const [runningMode, setRunningMode] = useState<UpdateHubMode | null>(null);
  const [checkingVersion, setCheckingVersion] = useState(false);
  const [runningRollback, setRunningRollback] = useState(false);
  const [reportingToChatGpt, setReportingToChatGpt] = useState(false);
  const [ackingId, setAckingId] = useState<string | null>(null);
  const [togglingAuto, setTogglingAuto] = useState(false);
  const [sseLive, setSseLive] = useState(false);
  const [lastSseEvent, setLastSseEvent] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refreshClientCachesAndSw = useCallback(async () => {
    if (typeof window === 'undefined') return;
    try {
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
    } catch {
      // Non-blocking client cache refresh
    }
  }, []);

  const loadState = useCallback(async () => {
    try {
      const res = await station2Fetch('/api/command-center/update-hub', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = (await res.json()) as UpdateHubResponse;
        if (data.updateHub) setHub(data.updateHub);
        if (data.cicd) setCicd(data.cicd);
        setMeta({
          activeBuildRunning: Boolean(data.activeBuildRunning),
          activeGameplayRunning: Boolean(data.activeGameplayRunning),
          pcConnected: Boolean(data.pcConnected),
          publishWebhookConfigured: Boolean(data.publishWebhookConfigured),
          publishWebhookHost: data.publishWebhookHost ?? null,
        });
      }
    } catch {
      // Keep cached status if offline
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  // Real-time SSE listener + automatic background status synchronization
  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/command-center/maps/stream');
      es.addEventListener('connected', () => setSseLive(true));
      es.addEventListener('sync', (evt: MessageEvent) => {
        setSseLive(true);
        try {
          const parsed = JSON.parse(evt.data) as { type?: string; summary?: string };
          if (parsed.summary) setLastSseEvent(parsed.summary);
          if (parsed.type === 'hub_updated') {
            void refreshClientCachesAndSw();
          }
        } catch {
          // ignore malformed payload
        }
        void loadState();
        onSyncCompleted?.();
      });
      es.onerror = () => setSseLive(false);
    } catch {
      setSseLive(false);
    }

    const intervalMs = Math.max(60, hub?.syncIntervalSeconds ?? 120) * 1000;
    const timer = window.setInterval(() => {
      if (hub?.autoSyncEnabled !== false) {
        void loadState();
      }
    }, intervalMs);

    return () => {
      es?.close();
      window.clearInterval(timer);
    };
  }, [hub?.autoSyncEnabled, hub?.syncIntervalSeconds, loadState, onSyncCompleted, refreshClientCachesAndSw]);

  async function runUpdateMode(mode: UpdateHubMode) {
    setRunningMode(mode);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/command-center/update-hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, publishLive: mode === 'full_update' }),
      });
      const data = (await res.json().catch(() => ({}))) as UpdateHubResponse & {
        entry?: UpdateHubChangelogEntry;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? 'Sign in as Hub Owner or an Owner-approved Editor to run updates.');
      } else {
        if (data.updateHub) setHub(data.updateHub);
        if (data.cicd) setCicd(data.cicd);

        // On Full Update, also trigger managed CI/CD verification/deployment pipeline (routine, active-session guarded)
        if (mode === 'full_update') {
          await refreshClientCachesAndSw();
          const cicdRes = await station2Fetch('/api/command-center/cicd/deploy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'full_update',
              securitySensitive: false,
            }),
          });
          const cicdData = (await cicdRes.json().catch(() => ({}))) as {
            ok?: boolean;
            error?: string;
            run?: CicdDeploymentRun;
            cicd?: CicdStatusSnapshot;
          };
          if (cicdData.cicd) setCicd(cicdData.cicd);
          if (!cicdRes.ok && cicdData.error) {
            setErrorMsg(cicdData.error);
          } else if (cicdData.run?.summary) {
            setNotice(cicdData.run.summary);
          } else {
            setNotice(data.entry?.summary ?? 'Full Update completed.');
          }
        } else {
          setNotice(data.entry?.summary ?? 'Synchronization completed.');
        }
        onSyncCompleted?.();
      }
    } catch {
      setErrorMsg('Network error contacting Station 2 Update Hub.');
    } finally {
      setRunningMode(null);
    }
  }

  async function runVersionCheck() {
    setCheckingVersion(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/command-center/cicd/check-version', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        note?: string;
        error?: string;
        cicd?: CicdStatusSnapshot;
      };
      if (data.cicd) setCicd(data.cicd);
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Sign in to check latest repository version.');
      } else if (data.note) {
        setNotice(data.note);
      }
    } catch {
      setErrorMsg('Could not reach version detection endpoint.');
    } finally {
      setCheckingVersion(false);
    }
  }

  async function runRollback() {
    setRunningRollback(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/command-center/cicd/rollback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetRevision: cicd?.lastHealthyRevision ?? undefined,
          backupSnapshotId: hub?.lastBackupSnapshotId ?? undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        run?: CicdDeploymentRun;
        cicd?: CicdStatusSnapshot;
      };
      if (data.cicd) setCicd(data.cicd);
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? 'Rollback could not be triggered. Sign in as Owner or approved Editor.');
      } else {
        setNotice(data.run?.summary ?? 'Rollback verified and staged.');
        onSyncCompleted?.();
      }
    } catch {
      setErrorMsg('Network error triggering rollback.');
    } finally {
      setRunningRollback(false);
    }
  }

  async function acknowledgeAlert(notificationId: string) {
    setAckingId(notificationId);
    try {
      const res = await station2Fetch(`/api/command-center/cicd/notifications/${encodeURIComponent(notificationId)}/ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; cicd?: CicdStatusSnapshot };
      if (res.ok && data.cicd) {
        setCicd(data.cicd);
      }
    } finally {
      setAckingId(null);
    }
  }

  async function reportStatusToChatGpt() {
    setReportingToChatGpt(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/command-center/cicd/report-to-chatgpt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        reportedTo?: string[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? 'Sign in to dispatch CI/CD report to Muse, Kilo & ChatGPT.');
      } else {
        setNotice(`CI/CD status report queued via Nexus & AI Mesh to ${(data.reportedTo ?? []).join(', ')}.`);
      }
    } catch {
      setErrorMsg('Network error sending report to ChatGPT, Muse & Kilo.');
    } finally {
      setReportingToChatGpt(false);
    }
  }

  async function toggleAutoUpdate() {
    if (!hub) return;
    setTogglingAuto(true);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/update-hub/auto', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoSyncEnabled: !hub.autoSyncEnabled }),
      });
      const data = (await res.json().catch(() => ({}))) as UpdateHubResponse;
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? 'Sign in as Owner or approved Editor to change Auto Update.');
      } else if (data.updateHub) {
        setHub(data.updateHub);
      }
    } catch {
      setErrorMsg('Could not update Auto Update setting.');
    } finally {
      setTogglingAuto(false);
    }
  }

  const unreadAlerts = (cicd?.attentionNotifications ?? []).filter((n) => !n.acknowledged);
  const hasFailures = (hub?.failedComponents?.length ?? 0) > 0 || unreadAlerts.length > 0;
  const currentVersion = cicd?.currentVersion ?? hub?.currentVersion ?? '2.4.0';
  const latestVersion = cicd?.latestDetectedVersion ?? hub?.latestAvailableVersion ?? currentVersion;
  const isBusy = runningMode !== null || runningRollback;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          void loadState();
        }}
        aria-label="Open Blackwing Automated Update & CI/CD Hub"
        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
          hasFailures
            ? 'border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-300 hover:bg-amber-500/25'
            : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
        }`}
      >
        <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {unreadAlerts.length > 0 ? `Update (${unreadAlerts.length})` : 'Update'}
        </span>
        <ChevronDown className="h-3 w-3 opacity-75" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Blackwing Automated Update & CI/CD Deployment Hub"
        >
          <div className="w-full max-w-2xl rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] shadow-2xl overflow-hidden my-auto">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[var(--bw-border)] px-4 sm:px-5 py-3.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base font-bold text-[var(--bw-text)]">
                    Blackwing Automated Update &amp; CI/CD Hub
                  </h2>
                  <span className="font-mono text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                    v{currentVersion}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-semibold uppercase ${
                      sseLive ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {sseLive ? '• LIVE SYNC' : '• AUTO-SYNC'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[var(--bw-muted)]">
                  Automated version detection, routine updates, canary auto-rollback &amp; $0 CI/CD protection while preserving your address, auth, and Firestore data.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Update Hub"
                className="p-1.5 rounded-md text-[var(--bw-muted)] hover:text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              {/* Failure / Owner-Attention-Only Notifications */}
              {unreadAlerts.length > 0 && (
                <div className="space-y-2">
                  {unreadAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      role="alert"
                      className={`rounded-lg border px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs ${
                        alert.severity === 'error'
                          ? 'border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-300'
                          : 'border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold flex items-center gap-1.5">
                          <BellRing className="h-3.5 w-3.5 shrink-0" />
                          <span>{alert.title}</span>
                        </div>
                        <p className="text-[11px] opacity-90 leading-snug">{alert.detail}</p>
                        <div className="font-mono text-[10px] opacity-75">{formatShortTime(alert.createdAt)}</div>
                      </div>
                      <button
                        type="button"
                        disabled={ackingId === alert.id}
                        onClick={() => void acknowledgeAlert(alert.id)}
                        className="rounded-md border border-current/30 px-2.5 py-1 text-[11px] font-semibold hover:bg-black/10 shrink-0 disabled:opacity-50"
                      >
                        {ackingId === alert.id ? 'Saving...' : 'Acknowledge'}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Version Detection Strip */}
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px]">
                    <span className="text-[var(--bw-muted)]">
                      Running:{' '}
                      <strong className="text-[var(--bw-text)] tabular-nums">
                        v{currentVersion}
                        {cicd?.currentCommitSha
                          ? ` (${cicd.currentCommitSha.slice(0, 7)})`
                          : cicd?.activeRevision
                            ? ` (${cicd.activeRevision})`
                            : ' (untagged container build)'}
                      </strong>
                    </span>
                    <span className="text-[var(--bw-muted)]">
                      Latest:{' '}
                      <strong
                        className={`tabular-nums ${
                          cicd?.updateAvailable
                            ? 'text-amber-600 dark:text-amber-300'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        v{latestVersion}
                        {cicd?.latestDetectedCommitSha ? ` (${cicd.latestDetectedCommitSha.slice(0, 7)})` : ''}
                      </strong>
                    </span>
                    <span
                      className={`font-semibold uppercase text-[10px] ${
                        cicd?.updateAvailable
                          ? 'text-amber-600 dark:text-amber-300'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {cicd?.updateAvailable ? '• UPDATE AVAILABLE' : '• UP TO DATE'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--bw-muted)] leading-snug">
                    {cicd?.latestDetectedChangelog ?? 'Running verified Blackwing Station 2 release.'}
                  </p>
                  {cicd?.lastVersionCheckAt && (
                    <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                      Checked: {formatShortTime(cicd.lastVersionCheckAt)} · {cicd.lastVersionCheckNote}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={checkingVersion}
                  onClick={() => void runVersionCheck()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 shrink-0 disabled:opacity-50"
                >
                  <GitBranch className={`h-3.5 w-3.5 ${checkingVersion ? 'animate-spin' : ''}`} />
                  {checkingVersion ? 'Checking...' : 'Check Version'}
                </button>
              </div>

              {/* 3 Required Primary Controls: Quick Update, Full Update, Repair & Sync */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void runUpdateMode('quick_sync')}
                  className="text-left rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/15 p-3 transition disabled:opacity-50 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 dark:text-sky-300">
                      <Zap className="h-3.5 w-3.5" />
                      Quick Update
                    </span>
                    {runningMode === 'quick_sync' && <RefreshCw className="h-3.5 w-3.5 animate-spin text-sky-500" />}
                  </div>
                  <p className="text-[11px] text-[var(--bw-muted)] leading-snug">
                    Refresh live Nexus status, map &amp; Extinction progress, PC telemetry, and version state without disruption.
                  </p>
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void runUpdateMode('full_update')}
                  className="text-left rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15 p-3 transition disabled:opacity-50 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      <DownloadCloud className="h-3.5 w-3.5" />
                      Full Update
                    </span>
                    {runningMode === 'full_update' && <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-500" />}
                  </div>
                  <p className="text-[11px] text-[var(--bw-muted)] leading-snug">
                    Save rollback backup, refresh caches, run Rule 001/$0 checks &amp; dispatch verified GitHub CI/CD update.
                  </p>
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void runUpdateMode('repair_and_sync')}
                  className="text-left rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/15 p-3 transition disabled:opacity-50 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                      <Wrench className="h-3.5 w-3.5" />
                      Repair &amp; Sync
                    </span>
                    {runningMode === 'repair_and_sync' && <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-500" />}
                  </div>
                  <p className="text-[11px] text-[var(--bw-muted)] leading-snug">
                    Diagnose connection drops, audit missing agent reports &amp; safely recover stalled routine services.
                  </p>
                </button>
              </div>

              {/* Active CI/CD Deployment Progress & Rollback Bar */}
              {cicd?.activeRun && (
                <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 text-xs font-bold text-[var(--bw-text)]">
                        <span>Deployment Progress</span>
                        <span className="font-mono text-[10px] uppercase text-sky-700 dark:text-sky-300">
                          {cicd.activeRun.status.replace(/_/g, ' ')} · {cicd.activeRun.progressPct}%
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--bw-muted)]">{cicd.activeRun.summary}</p>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runRollback()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 shrink-0 disabled:opacity-50"
                    >
                      <RotateCcw className={`h-3.5 w-3.5 ${runningRollback ? 'animate-spin' : ''}`} />
                      {runningRollback ? 'Rolling Back...' : 'Rollback'}
                    </button>
                  </div>

                  <div className="h-1.5 w-full rounded-sm bg-black/20 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        cicd.activeRun.status === 'failed'
                          ? 'bg-red-500'
                          : cicd.activeRun.status === 'rolled_back' || cicd.activeRun.status === 'deferred_active_session'
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.max(8, Math.min(100, cicd.activeRun.progressPct))}%` }}
                    />
                  </div>

                  {cicd.activeRun.stages.length > 0 && (
                    <div className="space-y-1">
                      {cicd.activeRun.stages.map((st) => (
                        <div key={st.id} className="flex items-start justify-between gap-2 text-[11px]">
                          <div className="min-w-0">
                            <span className="font-semibold text-[var(--bw-text)]">{st.label}:</span>{' '}
                            <span className="text-[var(--bw-muted)]">{st.detail}</span>
                          </div>
                          <span className="font-mono text-[10px] uppercase text-[var(--bw-muted)] shrink-0">
                            {st.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Auto-Update, Rollback & Safety Policy Strip */}
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px]">
                    <span className="text-[var(--bw-muted)]">
                      Last Update:{' '}
                      <strong className="text-[var(--bw-text)] tabular-nums">
                        {formatShortTime(hub?.lastSuccessfulUpdateAt ?? null)}
                      </strong>
                    </span>
                    <span className="text-[var(--bw-muted)]">
                      Next Sync:{' '}
                      <strong className="text-[var(--bw-text)] tabular-nums">
                        {hub?.autoSyncEnabled ? formatShortTime(hub?.nextScheduledSyncAt ?? null) : 'Manual Only'}
                      </strong>
                    </span>
                    <span className="text-[var(--bw-muted)]">
                      PC Bridge:{' '}
                      <strong className={meta.pcConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                        {meta.pcConnected ? 'ONLINE' : 'OFFLINE'}
                      </strong>
                    </span>
                    <span className="text-[var(--bw-muted)]">
                      Alerts:{' '}
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        {cicd?.policy.notifyOnlyOnFailureOrAttention !== false ? 'Failures & Attention Only' : 'All Runs'}
                      </strong>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--bw-muted)]">
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Routine auto-deploy ON · Security changes Owner-gated · $0 spend locked
                    </span>
                    {meta.activeBuildRunning && (
                      <span className="text-amber-600 dark:text-amber-400 font-semibold">• Linker Build Active (Protected)</span>
                    )}
                    {meta.activeGameplayRunning && (
                      <span className="text-amber-600 dark:text-amber-400 font-semibold">• BO7 Gameplay Active (Protected)</span>
                    )}
                  </div>
                  {lastSseEvent && (
                    <div className="text-[11px] text-sky-700 dark:text-sky-300 font-mono truncate">
                      Last live push: {lastSseEvent}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!cicd?.activeRun && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runRollback()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 px-2.5 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 disabled:opacity-50"
                    >
                      <RotateCcw className={`h-3.5 w-3.5 ${runningRollback ? 'animate-spin' : ''}`} />
                      Rollback
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={togglingAuto}
                    onClick={() => void toggleAutoUpdate()}
                    className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-semibold shrink-0 transition ${
                      hub?.autoSyncEnabled
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)]'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    Auto Sync: {hub?.autoSyncEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              {/* AI Studio Publishing vs $0 GitHub-to-Cloud Run Readiness Box */}
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--bw-text)]">
                    CI/CD Hosting &amp; Zero-Spend Status ($0 Additional Spend)
                  </span>
                  <button
                    type="button"
                    disabled={reportingToChatGpt}
                    onClick={() => void reportStatusToChatGpt()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 px-2.5 py-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300 disabled:opacity-50"
                  >
                    <Send className="h-3 w-3" />
                    {reportingToChatGpt ? 'Reporting...' : 'Report to Muse, Kilo & ChatGPT'}
                  </button>
                </div>
                <p className="text-[11px] text-[var(--bw-muted)] leading-snug">
                  <strong>Preserved Address:</strong>{' '}
                  <span className="font-mono text-[var(--bw-text)]">
                    {cicd?.aiStudioPublishingAssessment.existingAddressPreserved ?? 'https://blackwing-station-2.ai.studio'}
                  </span>{' '}
                  (untouched — no migration without your approval). AI Studio publishing is interactive-only; automated push-to-deploy uses the staged GitHub Actions + Cloud Run Always Free Tier workflow sharing your exact Firebase Auth &amp; Firestore database.
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10px] text-[var(--bw-muted)]">
                  <span className={cicd?.artifactsReady.githubWorkflowPresent ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}>
                    {cicd?.artifactsReady.githubWorkflowPresent ? '✓' : '○'} GitHub Actions CI/CD
                  </span>
                  <span className={cicd?.artifactsReady.dockerfilePresent ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}>
                    {cicd?.artifactsReady.dockerfilePresent ? '✓' : '○'} Cloud Run Dockerfile
                  </span>
                  <span className={cicd?.artifactsReady.canaryHealthScriptPresent ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}>
                    {cicd?.artifactsReady.canaryHealthScriptPresent ? '✓' : '○'} Canary Auto-Rollback
                  </span>
                  <span className={cicd?.connections.githubRepositoryConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                    {cicd?.connections.githubRepositoryConfigured
                      ? `✓ Repo: ${cicd.policy.githubRepository}`
                      : '○ Link GitHub Repo to Activate'}
                  </span>
                </div>
              </div>

              {notice && (
                <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                  {notice}
                </div>
              )}
              {errorMsg && (
                <div role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                  {errorMsg}
                </div>
              )}

              {/* Failed Components Notice */}
              {(hub?.failedComponents?.length ?? 0) > 0 && (
                <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Failed components: {hub?.failedComponents.join(', ')}</span>
                </div>
              )}

              {/* Latest Run Step-by-Step Progress */}
              {hub && hub.lastRunSteps.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--bw-muted)]">
                    Latest Verification &amp; Sync Steps
                  </h3>
                  <div className="space-y-1.5">
                    {hub.lastRunSteps.map((step) => (
                      <div
                        key={step.id}
                        className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                            {step.status === 'synced' || step.status === 'checked' ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <AlertTriangle
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  step.status === 'failed' ? 'text-red-500' : 'text-amber-500'
                                }`}
                              />
                            )}
                            <span>{step.label}</span>
                          </div>
                          <p className="text-[11px] text-[var(--bw-muted)] mt-0.5 leading-snug">{step.detail}</p>
                        </div>
                        <span className="font-mono text-[10px] uppercase text-[var(--bw-muted)] shrink-0 tabular-nums">
                          {step.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Detailed Changelog (CI/CD Runs + Update Hub Runs) */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--bw-muted)]">
                  Deployment &amp; Sync Changelog ({(cicd?.runs.length ?? 0) + (hub?.changelog.length ?? 0)})
                </h3>
                {(!hub || hub.changelog.length === 0) && (!cicd || cicd.runs.length === 0) ? (
                  <p className="text-xs text-[var(--bw-muted)]">
                    No updates recorded yet. Tap Quick Update, Full Update, or Repair &amp; Sync above.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {(cicd?.runs ?? []).slice(0, 5).map((run) => (
                      <div
                        key={run.runId}
                        className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs space-y-0.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                          <span className="font-semibold text-[var(--bw-text)] uppercase">
                            CI/CD {run.mode.replace(/_/g, ' ')} · v{run.version} · {run.status.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[var(--bw-muted)] tabular-nums">
                            {formatShortTime(run.startedAt)} · {run.triggeredBy}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--bw-muted)]">{run.summary}</p>
                        {run.backupSnapshotId && (
                          <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                            Rollback backup preserved: {run.backupSnapshotId}
                          </div>
                        )}
                      </div>
                    ))}
                    {(hub?.changelog ?? []).slice(0, 6).map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs space-y-0.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                          <span className="font-semibold text-[var(--bw-text)] uppercase">
                            {entry.mode === 'quick_sync' ? 'QUICK UPDATE' : entry.mode.replace(/_/g, ' ')} · v{entry.version}
                          </span>
                          <span className="text-[var(--bw-muted)] tabular-nums">
                            {formatShortTime(entry.timestamp)} · {entry.triggeredBy}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--bw-muted)]">{entry.summary}</p>
                        {entry.backupSnapshotId && (
                          <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                            Rollback backup preserved: {entry.backupSnapshotId}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
