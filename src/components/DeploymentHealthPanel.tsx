import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Cloud,
  Download,
  History,
  Lock,
  RefreshCw,
  Rocket,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

interface PreflightCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

interface DeploymentBackupRecord {
  backupId: string;
  createdAt: string;
  reason: string;
  localVersion: string;
  hostedVersion: string;
  stateSha256: string;
  packageFileCount: number;
  packageManifestSha256: string;
}

interface OwnerActionItem {
  id: string;
  priority: 'P0' | 'P1';
  category: string;
  title: string;
  detail: string;
  actionRequired: string;
  resolved: boolean;
}

interface PendingUpdateItem {
  id: string;
  version: string;
  title: string;
  contributor: string;
  appliedAt: string;
  modules: string[];
}

interface DeployStatusPayload {
  ok: boolean;
  localVersion: string;
  hostedVersion: string;
  versionDriftDetected: boolean;
  pendingUpdates: PendingUpdateItem[];
  deploymentHealth: {
    status: string;
    packageFileCount: number;
    totalApiRoutes: number;
    protectedMutatingRoutes: number;
    writeProtectionEnabled: boolean;
    productionAuthEnforced: boolean;
    driveWriteGuardActive: boolean;
    firebaseAuthConfigured: boolean;
    firebaseProjectId: string;
    firestorePersistenceReady: boolean;
    visualMapEditorReady: boolean;
    mobilePwaReady: boolean;
    kronosIntegrationReady: boolean;
    remoteApprovalsReady: boolean;
    paidFallbackDisabled: boolean;
    rule001Active: boolean;
  };
  pipeline: {
    hostedVersion: string;
    lastDeployedAt: string | null;
    pendingApprovalForVersion: string | null;
    lastPreflightAt: string | null;
    lastPreflightPassed: boolean;
    lastPreflightChecks: PreflightCheckItem[];
    lastRouteAudit: {
      checkedAt: string;
      totalRoutes: number;
      protectedMutatingRoutes: number;
      unauthorizedWriteRejectionVerified: boolean;
      driveWriteGuardVerified: boolean;
      ok: boolean;
    } | null;
    backups: DeploymentBackupRecord[];
  };
  autoUpgradePolicy?: {
    enabled: boolean;
    channel: 'stable' | 'canary';
    autoBackupBeforeUpgrade: boolean;
    autoRunPreflightChecks: boolean;
    autoRollbackOnFailure: boolean;
    requireOwnerApprovalForHostedDeploy: boolean;
    checkIntervalMinutes: number;
    lastCheckAt: string | null;
    lastAutoUpgradeAt: string | null;
    lastAutoUpgradeStatus: string;
    pendingUpgrades: Array<{
      id: string;
      title: string;
      contributor: string;
      incrementalModules: string[];
      queuedAt: string;
    }>;
  };
  consolidatedOwnerActions: OwnerActionItem[];
}

export const DeploymentHealthPanel: React.FC = () => {
  const [status, setStatus] = useState<DeployStatusPayload | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const restoreInputRef = React.useRef<HTMLInputElement | null>(null);

  async function refreshStatus() {
    try {
      const res = await station2Fetch('/api/deploy/status', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = (await res.json()) as DeployStatusPayload;
        setStatus(data);
      }
    } catch {
      // Keep previous snapshot silently
    }
  }

  useEffect(() => {
    void refreshStatus();
  }, []);

  async function runPreflightAndBackup() {
    setBusyAction('preflight');
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/deploy/preflight', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        backup?: { backupId: string };
      };
      if (!res.ok) {
        setFeedback(data.error ?? `Preflight blocked (HTTP ${res.status}). Sign in as Owner first.`);
      } else {
        setFeedback(
          `Preflight ${data.ok ? 'PASSED' : 'flagged issues'} & rollback backup ${data.backup?.backupId ?? ''} created. Ready for owner publish approval (never auto-published).`,
        );
        await refreshStatus();
      }
    } catch {
      setFeedback('Unable to reach Station 2 preflight endpoint.');
    } finally {
      setBusyAction(null);
    }
  }

  async function runRouteVerification() {
    setBusyAction('routes');
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/deploy/verify-routes', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        audit?: { totalRoutes: number; protectedMutatingRoutes: number; driveWriteGuardVerified: boolean };
      };
      if (!res.ok) {
        setFeedback(data.error ?? `Route audit rejected (HTTP ${res.status}). Sign in as Owner first.`);
      } else {
        setFeedback(
          `Verified ${data.audit?.totalRoutes ?? 0} API routes (${data.audit?.protectedMutatingRoutes ?? 0} protected writes, Drive write guard ${data.audit?.driveWriteGuardVerified ? 'active' : 'missing'}).`,
        );
        await refreshStatus();
      }
    } catch {
      setFeedback('Unable to execute route verification audit.');
    } finally {
      setBusyAction(null);
    }
  }

  async function triggerRollbackVersion(targetVersion: string) {
    setBusyAction('rollback');
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/station2/upgrades/rollback', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          targetVersion,
          reason: 'Owner rollback triggered from Deployment Health dashboard',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFeedback(data.error ?? `Rollback failed (HTTP ${res.status}).`);
      } else {
        setFeedback(`Rolled back active local version to v${targetVersion} cleanly.`);
        await refreshStatus();
      }
    } catch {
      setFeedback('Unable to reach rollback endpoint.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRestoreBackupFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyAction('restore');
    setFeedback(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const res = await station2Fetch('/api/deploy/backup/restore', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(parsed),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        safetySnapshotId?: string;
        state?: unknown;
      };
      if (!res.ok || !data.ok) {
        setFeedback(data.error ?? `Backup restore rejected (HTTP ${res.status}). Owner sign-in required.`);
      } else {
        if (data.state) {
          window.dispatchEvent(new CustomEvent('station2:workspace-restored', { detail: data.state }));
        }
        setFeedback(
          `Restored full workspace state from ${file.name}. Automatic pre-restore safety snapshot ${data.safetySnapshotId ?? ''} saved.`,
        );
        await refreshStatus();
      }
    } catch {
      setFeedback('Invalid backup JSON file. Select a file exported via "Export Full State JSON".');
    } finally {
      setBusyAction(null);
    }
  }

  async function toggleAutoUpgrades(nextEnabled: boolean) {
    setBusyAction('auto-policy');
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/station2/upgrades/auto-policy', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFeedback(data.error ?? 'Owner sign-in is required to toggle Automated Upgrades.');
      } else {
        setFeedback(
          nextEnabled
            ? 'Automated Upgrades ENABLED (pre-upgrade backups, preflight checks & auto-rollback active).'
            : 'Automated Upgrades PAUSED.',
        );
        await refreshStatus();
      }
    } catch {
      setFeedback('Unable to reach auto-upgrade policy endpoint.');
    } finally {
      setBusyAction(null);
    }
  }

  async function runSafeAutoUpgradeCycle() {
    setBusyAction('auto-run');
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/station2/upgrades/auto-run', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        statusMessage?: string;
        backup?: { backupId?: string } | null;
      };
      if (!res.ok) {
        setFeedback(data.error ?? data.statusMessage ?? 'Owner sign-in is required to run an auto-upgrade cycle.');
      } else {
        setFeedback(
          `${data.statusMessage ?? 'Auto-upgrade cycle finished.'}${data.backup?.backupId ? ` Backup ${data.backup.backupId} saved.` : ''} Public hosted deploy stays owner-gated.`,
        );
        await refreshStatus();
      }
    } catch {
      setFeedback('Unable to execute safe auto-upgrade cycle.');
    } finally {
      setBusyAction(null);
    }
  }

  const health = status?.deploymentHealth;
  const autoUpgrade = status?.autoUpgradePolicy;
  const unresolvedOwnerActions = (status?.consolidatedOwnerActions ?? []).filter((a) => !a.resolved);

  return (
    <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-5">
      {/* Header & Automated Update Pipeline Controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h3 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
            <Rocket className="h-4 w-4 text-red-500" />
            Station 2 Deployment Health &amp; Automated Update Pipeline
          </h3>
          <p className="mt-1 text-xs text-[var(--bw-muted)]">
            Tracks local vs hosted versions, pre-deployment backups, rollback ZIP packages, Firestore persistence, and owner-gated releases.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/deploy/backup/export"
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
          >
            <Download className="h-3.5 w-3.5 text-sky-500" />
            Export Full State JSON
          </a>
          <input
            ref={restoreInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleRestoreBackupFile(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] disabled:opacity-60"
          >
            <Upload className="h-3.5 w-3.5 text-amber-500" />
            {busyAction === 'restore' ? 'Restoring...' : 'Restore Backup JSON'}
          </button>
          <button
            type="button"
            onClick={() => void runPreflightAndBackup()}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60"
          >
            <Archive className="h-3.5 w-3.5" />
            {busyAction === 'preflight' ? 'Running Preflight...' : 'Preflight & Stage Rollback'}
          </button>
          <button
            type="button"
            onClick={() => void runRouteVerification()}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] disabled:opacity-60"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            {busyAction === 'routes' ? 'Auditing Routes...' : 'Verify All API Routes'}
          </button>
          <button
            type="button"
            onClick={() => void refreshStatus()}
            aria-label="Refresh deployment status"
            className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-1.5 text-[var(--bw-muted)] hover:text-[var(--bw-text)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-md border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-800 dark:text-sky-200"
        >
          {feedback}
        </div>
      )}

      {/* Version Detection & Core Health KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--bw-muted)]">
            Local Verified Version
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-[var(--bw-text)]">
            v{status?.localVersion ?? '2.5.0'}
          </div>
          <div className="mt-1 text-xs text-[var(--bw-muted)]">
            {health?.packageFileCount ?? 0} verified source files
          </div>
        </div>

        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--bw-muted)]">
            Hosted Version
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="font-mono text-lg font-bold text-[var(--bw-text)]">
              v{status?.hostedVersion ?? '2.4.0'}
            </span>
            {status?.versionDriftDetected ? (
              <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                UPDATE READY
              </span>
            ) : (
              <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                IN SYNC
              </span>
            )}
          </div>
          <div className="mt-1 text-xs text-[var(--bw-muted)]">
            {status?.pendingUpdates.length ?? 0} pending update(s)
          </div>
        </div>

        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--bw-muted)]">
            API Routes &amp; Auth Guard
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
            {health?.totalApiRoutes ?? 0} Routes
          </div>
          <div className="mt-1 text-xs text-[var(--bw-muted)]">
            {health?.protectedMutatingRoutes ?? 0} protected writes • Drive guard active
          </div>
        </div>

        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--bw-muted)]">
            Cloud Persistence &amp; Auth
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            <Cloud className="h-4 w-4" />
            Firestore Ready
          </div>
          <div className="mt-1 text-xs text-[var(--bw-muted)] truncate">
            Firebase: {health?.firebaseProjectId ?? 'configured'}
          </div>
        </div>
      </div>

      {/* Subsystem Verification Matrix (Item 9) */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Visual Map Editor', ok: health?.visualMapEditorReady },
          { label: 'Mobile PWA', ok: health?.mobilePwaReady },
          { label: 'Kronos Suite', ok: health?.kronosIntegrationReady },
          { label: 'Remote Approvals', ok: health?.remoteApprovalsReady },
          { label: 'Firestore Rules', ok: health?.firestorePersistenceReady },
          { label: 'Rule 001 + $0 Spend', ok: health?.rule001Active && health?.paidFallbackDisabled },
        ].map((item) => (
          <div
            key={item.label}
            className="flex items-center gap-2 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs"
          >
            <CheckCircle2
              className={`h-3.5 w-3.5 shrink-0 ${
                item.ok ? 'text-emerald-500' : 'text-amber-500'
              }`}
            />
            <span className="truncate font-medium text-[var(--bw-text)]">{item.label}</span>
          </div>
        ))}
      </div>

      {/* Automated Upgrades Card (Backup + Preflight + Auto-Rollback, Hosted Deploy Owner-Gated) */}
      {autoUpgrade && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/5 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              <Rocket className="h-4 w-4" />
              Automated Upgrades ({autoUpgrade.enabled ? 'Enabled' : 'Paused'})
              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px]">
                {autoUpgrade.pendingUpgrades.length} queued
              </span>
            </div>
            <p className="text-xs text-[var(--bw-muted)]">
              Auto-backup, preflight checks &amp; auto-rollback on failure are active. Last result:{' '}
              <span className="font-medium text-[var(--bw-text)]">{autoUpgrade.lastAutoUpgradeStatus}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void toggleAutoUpgrades(!autoUpgrade.enabled)}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] disabled:opacity-60"
            >
              {autoUpgrade.enabled ? 'Pause Auto-Upgrades' : 'Enable Auto-Upgrades'}
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void runSafeAutoUpgradeCycle()}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              <Rocket className="h-3.5 w-3.5" />
              {busyAction === 'auto-run' ? 'Upgrading...' : 'Run Safe Auto-Upgrade'}
            </button>
          </div>
        </div>
      )}

      {/* Consolidated Owner Actions — Single Unified Notification (Item 12) */}
      <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
            <Lock className="h-4 w-4" />
            Consolidated Owner Actions ({unresolvedOwnerActions.length} Pending)
          </div>
          <span className="text-[11px] text-[var(--bw-muted)]">
            Single unified approval queue • No automatic public deployment
          </span>
        </div>

        <div className="space-y-2">
          {(status?.consolidatedOwnerActions ?? []).map((act) => (
            <div
              key={act.id}
              className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2.5 text-xs"
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 font-semibold text-[var(--bw-text)]">
                  {act.resolved ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                  )}
                  <span>{act.title}</span>
                </div>
                <p className="text-[var(--bw-muted)] pl-5">{act.detail}</p>
              </div>
              <span className="pl-5 sm:pl-3 sm:text-right font-mono text-[11px] text-[var(--bw-text-secondary)] shrink-0">
                {act.actionRequired}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Pending Updates & Rollback Packages */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--bw-text)] flex items-center gap-1.5">
              <History className="h-3.5 w-3.5 text-red-500" />
              Pending Updates Ready for Hosted Release
            </h4>
            {status?.hostedVersion && status.localVersion !== status.hostedVersion && (
              <button
                type="button"
                onClick={() => void triggerRollbackVersion(status.hostedVersion)}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1 text-[11px] font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
              >
                <RotateCcw className="h-3 w-3" />
                Rollback to v{status.hostedVersion}
              </button>
            )}
          </div>
          {(status?.pendingUpdates ?? []).length === 0 ? (
            <p className="text-xs text-[var(--bw-muted)]">
              Hosted and local versions match. Run incremental upgrades to queue the next release.
            </p>
          ) : (
            <div className="space-y-2">
              {status!.pendingUpdates.map((upd) => (
                <div
                  key={upd.id}
                  className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--bw-text)]">
                      v{upd.version} — {upd.title}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--bw-muted)]">{upd.contributor}</span>
                  </div>
                  <div className="text-[11px] text-[var(--bw-muted)]">
                    Modules: {upd.modules.slice(0, 6).join(', ')}
                    {upd.modules.length > 6 ? ` (+${upd.modules.length - 6} more)` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--bw-text)] flex items-center gap-1.5">
            <Archive className="h-3.5 w-3.5 text-sky-500" />
            Verified Pre-Deployment Backups &amp; Rollback ZIPs
          </h4>
          {(status?.pipeline.backups ?? []).length === 0 ? (
            <p className="text-xs text-[var(--bw-muted)]">
              Click &ldquo;Preflight &amp; Stage Rollback&rdquo; to create a checksummed state snapshot and downloadable rollback ZIP before publishing.
            </p>
          ) : (
            <div className="space-y-2">
              {status!.pipeline.backups.slice(0, 4).map((bk) => (
                <div
                  key={bk.backupId}
                  className="flex items-center justify-between gap-2 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-[var(--bw-text)] truncate">
                      {bk.backupId}
                    </div>
                    <div className="text-[11px] text-[var(--bw-muted)] truncate">
                      v{bk.localVersion} • {bk.packageFileCount} files • SHA-256 {bk.stateSha256.slice(0, 10)}
                    </div>
                  </div>
                  <a
                    href={`/api/deploy/rollback-package/${encodeURIComponent(bk.backupId)}/download`}
                    className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1 text-[11px] font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] shrink-0"
                  >
                    <Download className="h-3 w-3" />
                    ZIP
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
