import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Database,
  Download,
  GitBranch,
  History,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  TestTube2,
  Trash2,
  Users,
} from 'lucide-react';
import {
  clearExpiredDriveToken,
  DEFAULT_BLACKWING_DRIVE_FILE_ID,
  DEFAULT_BLACKWING_DRIVE_URL,
  initDriveAuth,
  parseDriveFileId,
  signInWithGoogleDrive,
  signOutGoogleDrive,
} from '../services/googleDriveAuth';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';
import type { WorkspaceState, WorkspaceView } from '../types/blackwing';
import { KnowledgeRepairForecastPanel } from './KnowledgeRepairForecastPanel';

interface DependencyNode {
  blockerId: string;
  rank: number;
  title: string;
  priority: string;
  status: string;
  ownerTeam: string;
  blockedByIds: string[];
  blocksIds: string[];
  transitiveUnlocksCount: number;
  requiresLocalPc: boolean;
  requiresSingleLinkerSlot: boolean;
  eligibility:
    | 'eligible-now'
    | 'blocked-by-dependency'
    | 'awaiting-owner-decision'
    | 'requires-local-pc'
    | 'cleared';
  eligibilityReason: string;
}

interface AgentAssignmentItem {
  blockerId: string;
  rank: number;
  title: string;
  eligibility: string;
  assignedAgent: string;
  agentAuthState: string;
  reassignedFrom: string | null;
  linkerQueuePosition: number | null;
  reason: string;
}

interface OwnerDecisionItem {
  id: string;
  severity: 'critical' | 'high' | 'medium';
  category: string;
  title: string;
  detail: string;
  actionLabel: string;
  targetView: WorkspaceView;
  gateId?: string;
}

interface CompletedWorkItem {
  id: string;
  blockerId: string;
  title: string;
  assignedAgent: string;
  reviewerModel: string;
  completedAt: string;
  verificationStatus: string;
  summary: string;
  unifiedPatch: string;
  independentReviewNotes: string[];
  findingsCount: number;
}

interface DriveSyncMeta {
  fileId: string;
  fileName: string;
  sizeBytes: number;
  modifiedTime: string | null;
  syncedAt: string;
  splitFileNames: string[];
  wasMultiFileBundle: boolean;
}

interface RegressionRunItem {
  id: string;
  ranAt: string;
  command: string;
  exitCode: number;
  passed: number;
  failed: number;
  total: number;
  durationMs: number;
  summary: string;
}

interface NexusPacketItem {
  id: string;
  createdAt: string;
  kind: string;
  targetAgent: string;
  title: string;
  payloadSummary: string;
  deliveryStatus: string;
  attempts: number;
  lastError: string | null;
}

interface AutonomousOverview {
  generatedAt: string;
  dependencyGraph: DependencyNode[];
  workloadPlan: {
    verifiedCount: number;
    expiredCount: number;
    unverifiedCount: number;
    totalAgents: number;
    singleLinkerQueue: string[];
    assignments: AgentAssignmentItem[];
    agentLoads: Record<string, number>;
  };
  ownerDecisions: OwnerDecisionItem[];
  driveSync: DriveSyncMeta | null;
  stagedDrivePatch?: {
    filename: string;
    patchCount: number;
    findingsCount: number;
    patchedFiles: string[];
    summary: string;
    unifiedPatch: string;
  } | null;
  completedWork: CompletedWorkItem[];
  snapshots: Array<{ id: string; createdAt: string; reason: string }>;
  nexusOutbox: NexusPacketItem[];
  regressionRuns: RegressionRunItem[];
  recoveryLog: Array<{
    taskId: string;
    blockerId: string;
    originalAgent: string;
    reassignedAgent: string;
    reason: string;
    recoveredAt: string;
  }>;
  storage: {
    dataDirBytes: number;
    memoryEntries: number;
    snapshotCount: number;
    outboxCount: number;
    driveBundleBytes: number;
  };
  nexus: {
    configured: boolean;
    connected: boolean;
    baseUrlHost: string | null;
    warning?: string;
  };
  gemini: {
    configured: boolean;
    allowPaidFallback: false;
    rotationPool?: Array<{
      model: string;
      family: string;
      status: 'ready' | 'cooldown';
      cooldownRemainingSec: number;
    }>;
  };
}

interface ResolveRunResult {
  ranAt: string;
  snapshotId: string;
  driveBundleSynced: boolean;
  stagedDrivePatch?: {
    filename: string;
    patchCount: number;
    patchedFiles: string[];
    unifiedPatch: string;
  } | null;
  processed: Array<{
    blockerId: string;
    rank: number;
    title: string;
    assignedAgent: string;
    reusedFromMemory: boolean;
    linkerQueueSlot: number | null;
    reviewApproved: boolean;
    summary: string;
    findingsCount: number;
    hasUnifiedPatch: boolean;
  }>;
  skipped: Array<{
    blockerId: string;
    rank: number;
    title: string;
    eligibility: string;
    reason: string;
  }>;
  regressionRun: RegressionRunItem | null;
  nexusPacketsQueued: number;
}

interface Props {
  onNavigateView: (view: WorkspaceView) => void;
  onToggleOperatorGate: (gateId: string) => void;
  onRestoreWorkspaceState: (state: WorkspaceState) => void;
}

type SubTab = 'operations' | 'dependencies' | 'memory' | 'knowledge' | 'repair' | 'forecast';

export function AutonomousCenterView({
  onNavigateView,
  onToggleOperatorGate,
  onRestoreWorkspaceState,
}: Props) {
  const [subTab, setSubTab] = useState<SubTab>('operations');
  const [overview, setOverview] = useState<AutonomousOverview | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  // Firebase Auth / Google Drive OAuth state (token stored strictly in memory)
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [driveInput, setDriveInput] = useState(DEFAULT_BLACKWING_DRIVE_URL);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [driveNotice, setDriveNotice] = useState<string | null>(null);
  const [driveError, setDriveError] = useState<string | null>(null);

  // Autonomous resolution & regression states
  const [resolving, setResolving] = useState(false);
  const [runningRegression, setRunningRegression] = useState(false);
  const [runRegressionOnResolve, setRunRegressionOnResolve] = useState(true);
  const [useFreeAiReview, setUseFreeAiReview] = useState(false);
  const [lastResolveResult, setLastResolveResult] = useState<ResolveRunResult | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Mobile browser notifications for genuine owner decisions
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported',
  );

  // Explicit user confirmation modal for uploading staged patch or full BO7 Tools ZIP bundle to Google Drive
  const [pendingUpload, setPendingUpload] = useState<
    | { mode: 'patch'; filename: string; content: string; title: string }
    | { mode: 'package'; kind: 'bundle-all' | 'tools-zip'; filename: string; title: string }
    | null
  >(null);
  const [uploadingToDrive, setUploadingToDrive] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await station2Fetch('/api/autonomous/overview', {
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const data = (await res.json()) as AutonomousOverview;
        setOverview(data);
      }
    } catch {
      // Preserve last loaded state
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (signedInUser, token) => {
        setDriveUser(signedInUser);
        setDriveToken(token);
        setIsCheckingAuth(false);
      },
      () => {
        setDriveUser(null);
        setDriveToken(null);
        setIsCheckingAuth(false);
      },
    );
    return unsubscribe;
  }, []);

  const syncDriveFile = useCallback(
    async (tokenOverride?: string, force = false) => {
      const activeToken = tokenOverride ?? driveToken;
      if (!activeToken) {
        setDriveError('Sign in with Google Drive first to retrieve the engineering file.');
        return;
      }
      const parsedId = parseDriveFileId(driveInput) ?? DEFAULT_BLACKWING_DRIVE_FILE_ID;
      setSyncingDrive(true);
      setDriveError(null);

      try {
        const res = await station2Fetch('/api/drive/sync', {
          method: 'POST',
          headers: getStation2AuthHeaders({
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`,
          }),
          body: JSON.stringify({ fileId: parsedId, force }),
        });
        const data = await res.json();
        if (res.status === 401 || data?.sessionExpired) {
          clearExpiredDriveToken();
          setDriveToken(null);
          setDriveError('Google Drive session expired. Tap "Sign in with Google" to reconnect automatically.');
          return;
        }
        if (!res.ok) {
          setDriveError(data?.error || `Google Drive sync failed (HTTP ${res.status}).`);
          return;
        }
        setDriveNotice(
          data.skippedUnchanged
            ? `Up to date: ${data.driveSync.fileName} (${data.driveSync.splitFileNames.length} file(s), unchanged since last sync).`
            : `Synced ${data.driveSync.fileName} (${Math.round(data.driveSync.sizeBytes / 1024)} KB, split into ${data.driveSync.splitFileNames.length} file(s)).`,
        );
        await loadOverview();
      } catch {
        setDriveError('Network error syncing Google Drive file.');
      } finally {
        setSyncingDrive(false);
      }
    },
    [driveToken, driveInput, loadOverview],
  );

  // Automatic background synchronization every 60s when signed in & enabled
  useEffect(() => {
    if (!driveToken || !autoSyncEnabled) return;
    const timer = window.setInterval(() => {
      void syncDriveFile(driveToken, false);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [driveToken, autoSyncEnabled, syncDriveFile]);

  async function handleGoogleDriveSignIn() {
    setIsSigningIn(true);
    setDriveError(null);
    try {
      const res = await signInWithGoogleDrive();
      setDriveUser(res.user);
      setDriveToken(res.accessToken);
      setDriveNotice(`Connected Google Drive as ${res.user.email ?? 'authorized user'}. Syncing engineering file...`);
      await syncDriveFile(res.accessToken, false);
    } catch (err) {
      setDriveError(
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or blocked. Allow pop-ups and try again.',
      );
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleGoogleDriveSignOut() {
    await signOutGoogleDrive();
    setDriveUser(null);
    setDriveToken(null);
    setDriveNotice('Disconnected Google Drive session and cleared in-memory token.');
  }

  async function handleResolveAllEligible(forceRerun = false) {
    setResolving(true);
    setActionNotice(null);
    try {
      const res = await station2Fetch('/api/autonomous/resolve-eligible', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          forceRerun,
          runRegressionTests: runRegressionOnResolve,
          useFreeAiReview,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionNotice(data?.error || `Autonomous run failed (HTTP ${res.status}).`);
        return;
      }
      const typed = data as ResolveRunResult;
      setLastResolveResult(typed);
      setActionNotice(
        `Processed ${typed.processed.length} eligible blocker(s), preserved ${typed.skipped.length} gated/local-PC blocker(s), saved rollback snapshot ${typed.snapshotId}.`,
      );
      await loadOverview();
    } catch {
      setActionNotice('Could not reach backend to run eligible blockers.');
    } finally {
      setResolving(false);
    }
  }

  async function handleRunRegressionOnly() {
    setRunningRegression(true);
    setActionNotice(null);
    try {
      const res = await station2Fetch('/api/autonomous/regression-test', {
        method: 'POST',
        headers: getStation2AuthHeaders(),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<RegressionRunItem> & { error?: string };
      if (!res.ok) {
        setActionNotice(data.error ?? 'Sign in as Owner or allowed Editor to run regression tests.');
        return;
      }
      setActionNotice(data.summary ?? 'Regression test suite completed.');
      await loadOverview();
    } catch {
      setActionNotice('Failed to execute local regression suite.');
    } finally {
      setRunningRegression(false);
    }
  }

  async function handleNexusExchange() {
    setActionNotice(null);
    try {
      const res = await station2Fetch('/api/nexus/exchange', {
        method: 'POST',
        headers: getStation2AuthHeaders(),
      });
      const data = (await res.json()) as { message: string };
      setActionNotice(data.message);
      await loadOverview();
    } catch {
      setActionNotice('Failed to contact Nexus exchange route.');
    }
  }

  async function handleRollback(snapshotId: string) {
    try {
      const res = await station2Fetch(`/api/autonomous/rollback/${encodeURIComponent(snapshotId)}`, {
        method: 'POST',
        headers: getStation2AuthHeaders(),
      });
      const data = (await res.json()) as { restored?: boolean; state?: WorkspaceState; error?: string };
      if (!res.ok || !data.state) {
        setActionNotice(data.error || 'Rollback failed.');
        return;
      }
      onRestoreWorkspaceState(data.state);
      setActionNotice(`Restored workspace state from rollback snapshot ${snapshotId}.`);
      await loadOverview();
    } catch {
      setActionNotice('Network error while restoring snapshot.');
    }
  }

  async function handlePruneStorage() {
    try {
      const res = await station2Fetch('/api/autonomous/storage/prune', {
        method: 'POST',
        headers: getStation2AuthHeaders(),
      });
      const data = (await res.json()) as {
        pruned: { removedSnapshots: number; removedDeliveredOutbox: number };
      };
      setActionNotice(
        `Storage cleaned: removed ${data.pruned.removedSnapshots} old snapshot(s) and ${data.pruned.removedDeliveredOutbox} delivered packet(s). Active memory & stock files untouched.`,
      );
      await loadOverview();
    } catch {
      setActionNotice('Storage cleanup request failed.');
    }
  }

  async function handleEnableMobileNotifications() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setActionNotice('This browser does not support native mobile notifications.');
      return;
    }
    const perm = await window.Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      const count = overview?.ownerDecisions.length ?? 0;
      new window.Notification('Blackwing Station 2 Alerts Enabled', {
        body:
          count > 0
            ? `${count} genuine owner decision(s) currently require your input.`
            : 'You will only be alerted when genuine owner approval or recovery is required.',
      });
    }
  }

  async function handleConfirmDriveUpload() {
    if (!pendingUpload) return;
    setUploadingToDrive(true);
    setDriveError(null);
    try {
      let token = driveToken;
      if (!token) {
        const authResult = await signInWithGoogleDrive();
        setDriveUser(authResult.user);
        setDriveToken(authResult.accessToken);
        token = authResult.accessToken;
      }

      if (pendingUpload.mode === 'package') {
        const res = await station2Fetch('/api/drive/upload-package', {
          method: 'POST',
          headers: getStation2AuthHeaders({
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          }),
          body: JSON.stringify({
            kind: pendingUpload.kind,
            confirmedByUser: true,
          }),
        });
        const data = await res.json();
        if (res.status === 401 || data?.sessionExpired) {
          clearExpiredDriveToken();
          setDriveToken(null);
          setDriveError('Google Drive session expired. Please reconnect and retry.');
        } else if (!res.ok) {
          setDriveError(data?.error || 'Upload to Google Drive failed.');
        } else {
          const uploadedList = (data.files ?? []) as Array<{ name: string; folderPath: string }>;
          const folder = data.folderPath ?? uploadedList[0]?.folderPath ?? 'My Drive/';
          const updatedCount = Number(data.updatedCount ?? 0);
          const createdCount = Number(data.createdCount ?? uploadedList.length);
          const names = uploadedList.map((f) => f.name).join(', ');
          setDriveNotice(
            `Saved ${uploadedList.length} file(s) to ${folder} (${updatedCount} updated, ${createdCount} added): ${names}. Your PC Drive app will sync them automatically!`,
          );
          setActionNotice(
            `Uploaded ${uploadedList.length} BO7 tool files to ${folder} (${updatedCount} updated, ${createdCount} added).`,
          );
        }
      } else {
        const res = await station2Fetch('/api/drive/upload', {
          method: 'POST',
          headers: getStation2AuthHeaders({
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          }),
          body: JSON.stringify({
            filename: pendingUpload.filename,
            content: pendingUpload.content,
            confirmedByUser: true,
          }),
        });
        const data = await res.json();
        if (res.status === 401 || data?.sessionExpired) {
          clearExpiredDriveToken();
          setDriveToken(null);
          setDriveError('Google Drive session expired. Please reconnect and retry.');
        } else if (!res.ok) {
          setDriveError(data?.error || 'Upload to Google Drive failed.');
        } else {
          const savedName = data.file?.name ?? pendingUpload.filename;
          const folderPath = data.folderPath ?? 'My Drive/';
          setDriveNotice(
            `Saved verified patch "${folderPath}${savedName}" to your Google Drive! Ready for your PC agent to pull and apply.`,
          );
          setActionNotice(
            `Saved "${folderPath}${savedName}" to Google Drive. You can reply "saved" now.`,
          );
        }
      }
    } catch (err) {
      setDriveError(
        err instanceof Error
          ? err.message
          : 'Network error saving staged files to Google Drive.',
      );
    } finally {
      setUploadingToDrive(false);
      setPendingUpload(null);
    }
  }

  function downloadPatchLocally(filename: string, diffText: string) {
    const blob = new Blob([diffText], { type: 'text/x-diff;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const eligibleCount =
    overview?.dependencyGraph.filter((n) => n.eligibility === 'eligible-now').length ?? 0;
  const ownerDecisionCount = overview?.ownerDecisions.length ?? 0;
  const latestRegression = overview?.regressionRuns[0] ?? null;
  const freeReadyCount =
    overview?.gemini.rotationPool?.filter((m) => m.status === 'ready').length ?? 6;
  const freeTotalCount = overview?.gemini.rotationPool?.length ?? 6;

  return (
    <div className="space-y-5">
      {/* Compact KPI Row — Real Telemetry Only */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#111723] border border-[#1E283A] rounded-lg p-3.5">
          <div className="text-[11px] text-[#8C9AB0]">Eligible Now</div>
          <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
            {loadingOverview ? '—' : eligibleCount}
          </div>
          <div className="mt-0.5 text-[11px] text-[#738299]">
            Single-linker queue: {overview?.workloadPlan.singleLinkerQueue.length ?? 0}
          </div>
        </div>

        <div className="bg-[#111723] border border-[#1E283A] rounded-lg p-3.5">
          <div className="text-[11px] text-[#8C9AB0]">Owner Decisions</div>
          <div className="mt-1 font-display text-2xl font-bold text-[#F59E0B] tabular-nums">
            {loadingOverview ? '—' : ownerDecisionCount}
          </div>
          <div className="mt-0.5 text-[11px] text-[#738299]">
            Gates &amp; auth recovery
          </div>
        </div>

        <div className="bg-[#111723] border border-[#1E283A] rounded-lg p-3.5">
          <div className="text-[11px] text-[#8C9AB0]">Verified Agents</div>
          <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
            {overview
              ? `${overview.workloadPlan.verifiedCount}/${overview.workloadPlan.totalAgents}`
              : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-[#738299]">
            {overview?.workloadPlan.expiredCount ?? 0} expired auto-bypassed
          </div>
        </div>

        <div className="bg-[#111723] border border-[#1E283A] rounded-lg p-3.5">
          <div className="text-[11px] text-[#8C9AB0]">Free Models ($0)</div>
          <div className="mt-1 font-display text-2xl font-bold text-[#10B981] tabular-nums">
            {freeReadyCount}/{freeTotalCount}
          </div>
          <div className="mt-0.5 text-[11px] text-[#738299]">
            {latestRegression
              ? `Tests: ${latestRegression.passed}/${latestRegression.total}`
              : 'Paid fallback locked off'}
          </div>
        </div>
      </section>

      {/* Phone-Friendly Sub-View Switcher */}
      <div
        role="tablist"
        aria-label="Autonomous resolution center sections"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 bg-[#0E131E] border border-[#1E283A] p-1 rounded-lg"
      >
        {[
          { id: 'operations' as const, label: 'Drive & Resolve' },
          { id: 'dependencies' as const, label: 'Graph & Agents' },
          { id: 'memory' as const, label: 'Memory & Nexus' },
          { id: 'knowledge' as const, label: 'AI Knowledge' },
          { id: 'repair' as const, label: 'Auto Repair' },
          { id: 'forecast' as const, label: 'Forecast & Sync' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={subTab === t.id}
            onClick={() => setSubTab(t.id)}
            className={`min-h-[42px] px-2.5 py-2 text-xs font-medium rounded-md transition-colors ${
              subTab === t.id
                ? 'bg-[#192335] text-white'
                : 'text-[#8C9AB0] hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'knowledge' && <KnowledgeRepairForecastPanel mode="knowledge" />}
      {subTab === 'repair' && <KnowledgeRepairForecastPanel mode="repair" />}
      {subTab === 'forecast' && <KnowledgeRepairForecastPanel mode="forecast" />}

      {/* TAB 1: Google Drive Sync + Resolve All Eligible Blockers + Owner Decisions */}
      {subTab === 'operations' && (
        <div className="space-y-5">
          {/* 1. Resolve All Eligible Blockers Hero Card */}
          <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-display text-base sm:text-lg font-semibold text-white">
                  Autonomous Blocker Resolution Engine
                </h2>
                <p className="text-xs sm:text-sm text-[#8C9AB0] leading-relaxed">
                  Processes authorized, unblocked engineering work across Mustafar BO3/BO7, Giant v7 &amp; Kino navmesh, Havok collision, 18 compiler contracts, FPS/Extinction, and Claude Stop-hook guards. Respects stock files, rollback snapshots, approval gates, single-linker queue, and <span className="text-[#10B981] font-medium">$0 spend</span>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-[#CBD5E1]">
              <label className="inline-flex items-center gap-2 min-h-[36px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={runRegressionOnResolve}
                  onChange={(e) => setRunRegressionOnResolve(e.target.checked)}
                  className="accent-[#DC2626] w-4 h-4"
                />
                <span>Run real regression suite after pass</span>
              </label>
              <label className="inline-flex items-center gap-2 min-h-[36px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useFreeAiReview}
                  onChange={(e) => setUseFreeAiReview(e.target.checked)}
                  className="accent-[#DC2626] w-4 h-4"
                />
                <span>Include free Gemma/Gemini second-opinion review ($0)</span>
              </label>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={resolving}
                onClick={() => void handleResolveAllEligible(false)}
                className="min-h-[48px] flex-1 px-5 py-3 text-sm font-semibold bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white rounded-md inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>
                  {resolving
                    ? 'Resolving Eligible Blockers & Running Tests...'
                    : `Resolve All Eligible Blockers (${eligibleCount})`}
                </span>
              </button>

              <button
                type="button"
                disabled={runningRegression}
                onClick={() => void handleRunRegressionOnly()}
                className="min-h-[48px] px-4 py-3 text-sm font-medium bg-[#172031] hover:bg-[#1F2C43] disabled:opacity-60 text-[#E6ECF5] border border-[#27344A] rounded-md inline-flex items-center justify-center gap-2"
              >
                <TestTube2 className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                <span>{runningRegression ? 'Testing...' : 'Run Regression Tests'}</span>
              </button>
            </div>

            {actionNotice && (
              <div className="p-3 text-xs text-[#E6ECF5] bg-[#0B0F17] border border-[#263348] rounded-md">
                {actionNotice}
              </div>
            )}

            {lastResolveResult && (
              <div className="space-y-3 pt-1 border-t border-[#1E283A]">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white">
                    Latest Run Report — Snapshot{' '}
                    <span className="font-mono text-[#9BA8BE]">{lastResolveResult.snapshotId}</span>
                  </span>
                  {lastResolveResult.regressionRun && (
                    <span
                      className={`font-mono ${
                        lastResolveResult.regressionRun.exitCode === 0
                          ? 'text-[#10B981]'
                          : 'text-[#FCA5A5]'
                      }`}
                    >
                      Regression: {lastResolveResult.regressionRun.passed}/
                      {lastResolveResult.regressionRun.total} passed
                    </span>
                  )}
                </div>

                <div className="space-y-2">
                  {lastResolveResult.processed.map((item) => (
                    <div
                      key={item.blockerId}
                      className="bg-[#0B0F17] border border-[#1E283A] border-l-4 border-l-[#10B981] rounded-md p-3 space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-white">
                          #{item.rank} {item.title}
                        </span>
                        <span className="font-mono text-[11px] text-[#9BA8BE]">
                          {item.assignedAgent}
                          {item.reusedFromMemory ? ' · Memory Hit' : ''}
                          {item.linkerQueueSlot ? ` · Linker #${item.linkerQueueSlot}` : ''}
                        </span>
                      </div>
                      <p className="text-xs text-[#9BA8BE]">{item.summary}</p>
                    </div>
                  ))}
                </div>

                {lastResolveResult.stagedDrivePatch && (
                  <div className="bg-[#0B1E1A] border border-[#1E523F] rounded-md p-3.5 space-y-2.5">
                    <div className="text-xs font-semibold text-[#6EE7B7]">
                      Verified Patch Staged ({lastResolveResult.stagedDrivePatch.filename} ·{' '}
                      {lastResolveResult.stagedDrivePatch.patchedFiles.join(', ')})
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPendingUpload({
                            mode: 'patch',
                            filename: lastResolveResult.stagedDrivePatch!.filename,
                            content: lastResolveResult.stagedDrivePatch!.unifiedPatch,
                            title: `Verified BO7 fixes (${lastResolveResult.stagedDrivePatch!.patchedFiles.join(', ')})`,
                          })
                        }
                        className="min-h-[44px] flex-1 px-4 py-2 text-xs font-semibold bg-[#10B981] hover:bg-[#059669] text-[#05150F] rounded-md inline-flex items-center justify-center gap-2"
                      >
                        <CloudUpload className="w-4 h-4" aria-hidden="true" />
                        <span>Save {lastResolveResult.stagedDrivePatch.filename} to Google Drive</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadPatchLocally(
                            lastResolveResult.stagedDrivePatch!.filename,
                            lastResolveResult.stagedDrivePatch!.unifiedPatch,
                          )
                        }
                        className="min-h-[44px] px-4 py-2 text-xs font-medium bg-[#172031] hover:bg-[#1F2C43] text-[#E6ECF5] border border-[#27344A] rounded-md inline-flex items-center justify-center gap-2"
                      >
                        <Download className="w-4 h-4" aria-hidden="true" />
                        <span>Download .patch</span>
                      </button>
                    </div>
                  </div>
                )}

                {lastResolveResult.skipped.length > 0 && (
                  <details className="bg-[#0B0F17] border border-[#1E283A] rounded-md p-3">
                    <summary className="text-xs font-medium text-[#FCD34D] cursor-pointer">
                      Preserved / Skipped Blockers ({lastResolveResult.skipped.length} — gates, dependencies, or local PC required)
                    </summary>
                    <div className="mt-2.5 space-y-1.5">
                      {lastResolveResult.skipped.map((s) => (
                        <div key={s.blockerId} className="text-xs text-[#9BA8BE]">
                          <span className="font-mono text-[#E6ECF5]">#{s.rank} {s.title}:</span>{' '}
                          {s.reason}
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}
          </section>

          {/* 2. Google Drive Retrieval & Auto-Sync Card */}
          <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                  <Cloud className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                  <span>Google Drive Engineering File Sync</span>
                </h2>
                <p className="text-xs text-[#8C9AB0]">
                  Connect your Google account to automatically retrieve and sync{' '}
                  <span className="font-mono text-[#E6ECF5]">1kzJvFic3FGAsRGgqZMiOWjMBG3vW3yID</span>{' '}
                  and optionally save verified staged patches back to Drive (with your confirmation).
                </p>
              </div>
              {driveUser && driveToken && (
                <button
                  type="button"
                  onClick={() => void handleGoogleDriveSignOut()}
                  className="min-h-[40px] px-3 py-1.5 text-xs text-[#9BA8BE] hover:text-white bg-[#172031] border border-[#27344A] rounded-md self-start"
                >
                  Disconnect ({driveUser.email ?? 'Google'})
                </button>
              )}
            </div>

            {isCheckingAuth ? (
              <div className="p-4 text-xs text-[#8C9AB0] bg-[#0B0F17] border border-[#1E283A] rounded-md">
                Checking Google Drive connection state...
              </div>
            ) : !driveToken ? (
              <div className="bg-[#0B0F17] border border-[#243146] rounded-lg p-4 space-y-3">
                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                  Sign in with Google to unlock live retrieval and 60-second automatic sync for your shared Blackwing engineering file. Your access token stays strictly in memory and is never persisted to browser storage.
                </p>
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={() => void handleGoogleDriveSignIn()}
                  className="min-h-[44px] px-4 py-2.5 bg-white hover:bg-[#F3F4F6] text-[#1F1F1F] font-medium text-sm rounded-md inline-flex items-center justify-center gap-3 border border-[#D1D5DB] transition-colors disabled:opacity-60"
                >
                  <svg
                    className="w-5 h-5 shrink-0"
                    viewBox="0 0 48 48"
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                  <span>{isSigningIn ? 'Connecting Google Drive...' : 'Sign in with Google'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    aria-label="Google Drive file URL or ID"
                    value={driveInput}
                    onChange={(e) => setDriveInput(e.target.value)}
                    className="flex-1 min-h-[44px] px-3 py-2 text-xs font-mono bg-[#0B0F17] border border-[#263348] rounded-md text-[#E6ECF5]"
                  />
                  <button
                    type="button"
                    disabled={syncingDrive}
                    onClick={() => void syncDriveFile(driveToken, true)}
                    className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-[#182234] hover:bg-[#22304A] text-white border border-[#2C3C57] rounded-md inline-flex items-center justify-center gap-2 shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${syncingDrive ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{syncingDrive ? 'Syncing...' : 'Sync Now'}</span>
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSyncEnabled}
                    onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                    className="accent-[#DC2626] w-4 h-4"
                  />
                  <span>Automatic background sync every 60s (downloads only when file changes)</span>
                </label>
              </div>
            )}

            {driveNotice && (
              <div className="p-3 text-xs text-[#A7F3D0] bg-[#0B1E1A] border border-[#14532D] rounded-md">
                {driveNotice}
              </div>
            )}
            {driveError && (
              <div
                role="alert"
                className="p-3 text-xs text-[#FCA5A5] bg-[#2A1215] border border-[#7F1D1D] rounded-md"
              >
                {driveError}
              </div>
            )}

            {overview?.driveSync && (
              <div className="bg-[#0B0F17] border border-[#1E283A] rounded-md p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-white">
                    {overview.driveSync.fileName}
                  </span>
                  <span className="font-mono text-[#738299]">
                    {Math.round(overview.driveSync.sizeBytes / 1024)} KB · Synced{' '}
                    {new Date(overview.driveSync.syncedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {overview.driveSync.splitFileNames.map((name) => (
                    <span
                      key={name}
                      className="font-mono text-[11px] px-2 py-0.5 bg-[#141B29] border border-[#243146] rounded text-[#CBD5E1]"
                    >
                      {name}
                    </span>
                  ))}
                </div>

                <div className="pt-2.5 mt-2 border-t border-[#1E283A] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#6EE7B7]">
                      Update &amp; Add All BO7 Tools in Same Drive Folder
                    </span>
                    <span className="font-mono text-[11px] text-[#9BA8BE]">
                      ZIP + .patch + 8 New BO7 .py/.bat Tools
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPendingUpload({
                          mode: 'package',
                          kind: 'bundle-all',
                          filename: 'ZIP + .patch + 8 standalone BO7 tools (.py/.bat)',
                          title: 'same Drive folder as your synced Blackwing file (updating existing app files and adding the new BO7 upgrader, zone builder, preflight checker, and patch installer)',
                        })
                      }
                      className="min-h-[44px] flex-1 px-4 py-2 text-xs font-semibold bg-[#10B981] hover:bg-[#059669] text-[#05150F] rounded-md inline-flex items-center justify-center gap-2"
                    >
                      <CloudUpload className="w-4 h-4" aria-hidden="true" />
                      <span>Update &amp; Add All BO7 Tools to Drive</span>
                    </button>
                    {overview.stagedDrivePatch && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingUpload({
                              mode: 'patch',
                              filename: overview.stagedDrivePatch!.filename,
                              content: overview.stagedDrivePatch!.unifiedPatch,
                              title: `Verified BO7 fixes (${overview.stagedDrivePatch!.patchedFiles.join(', ')})`,
                            })
                          }
                          className="min-h-[44px] px-4 py-2 text-xs font-medium bg-[#182924] hover:bg-[#1F3A32] text-[#A7F3D0] border border-[#245946] rounded-md inline-flex items-center justify-center gap-2"
                        >
                          <CloudUpload className="w-4 h-4" aria-hidden="true" />
                          <span>Save .patch Only</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadPatchLocally(
                              overview.stagedDrivePatch!.filename,
                              overview.stagedDrivePatch!.unifiedPatch,
                            )
                          }
                          className="min-h-[44px] px-4 py-2 text-xs font-medium bg-[#172031] hover:bg-[#1F2C43] text-[#E6ECF5] border border-[#27344A] rounded-md inline-flex items-center justify-center gap-2"
                        >
                          <Download className="w-4 h-4" aria-hidden="true" />
                          <span>Download .patch</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 3. Mobile Notifications & Genuine Owner Decisions */}
          <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div>
                <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
                  <span>Genuine Owner Decisions ({ownerDecisionCount})</span>
                </h2>
                <p className="text-xs text-[#8C9AB0]">
                  Only real owner approvals, Codex 5 clearances, or expired auth sessions appear here.
                </p>
              </div>
              {notifPermission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => void handleEnableMobileNotifications()}
                  className="min-h-[44px] px-3.5 py-2 text-xs font-medium bg-[#172031] hover:bg-[#1F2C43] text-[#E6ECF5] border border-[#27344A] rounded-md self-start sm:self-auto"
                >
                  {notifPermission === 'granted'
                    ? 'Mobile Alerts Active'
                    : 'Enable Mobile Alerts'}
                </button>
              )}
            </div>

            {overview && overview.ownerDecisions.length > 0 ? (
              <div className="space-y-2.5">
                {overview.ownerDecisions.map((dec) => (
                  <div
                    key={dec.id}
                    className={`bg-[#0B0F17] border border-[#1E283A] border-l-4 rounded-md p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                      dec.severity === 'critical'
                        ? 'border-l-[#DC2626]'
                        : dec.severity === 'high'
                          ? 'border-l-[#F59E0B]'
                          : 'border-l-[#38BDF8]'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-medium text-white">{dec.title}</div>
                      <div className="text-xs text-[#9BA8BE] leading-relaxed">{dec.detail}</div>
                    </div>
                    {dec.gateId ? (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleOperatorGate(dec.gateId!);
                          window.setTimeout(() => void loadOverview(), 300);
                        }}
                        className="min-h-[44px] px-3.5 py-2 text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md shrink-0"
                      >
                        {dec.actionLabel}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onNavigateView(dec.targetView)}
                        className="min-h-[44px] px-3.5 py-2 text-xs font-medium bg-[#182234] hover:bg-[#22304A] text-white border border-[#2C3C57] rounded-md shrink-0"
                      >
                        {dec.actionLabel}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-3.5 text-xs text-[#10B981] bg-[#0B1E1A] border border-[#14532D] rounded-md">
                No genuine owner decisions pending right now.
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Dependency Graph, Single-Linker Queue & Agent Workload Balancing */}
      {subTab === 'dependencies' && overview && (
        <div className="space-y-5">
          <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-[#DC2626]" aria-hidden="true" />
                <span>Dependency Graph &amp; Eligibility ({overview.dependencyGraph.length})</span>
              </h2>
              <span className="text-xs font-mono text-[#9BA8BE]">
                Single-Linker Queue: {overview.workloadPlan.singleLinkerQueue.length} serialized
              </span>
            </div>

            <div className="space-y-2.5">
              {overview.dependencyGraph.map((node) => {
                const badgeClass =
                  node.eligibility === 'eligible-now'
                    ? 'text-[#10B981] border-l-[#10B981]'
                    : node.eligibility === 'awaiting-owner-decision'
                      ? 'text-[#F59E0B] border-l-[#F59E0B]'
                      : node.eligibility === 'requires-local-pc'
                        ? 'text-[#38BDF8] border-l-[#38BDF8]'
                        : 'text-[#9BA8BE] border-l-[#475569]';
                return (
                  <div
                    key={node.blockerId}
                    className={`bg-[#0B0F17] border border-[#1E283A] border-l-4 rounded-md p-3.5 space-y-1.5 ${badgeClass}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-white">
                        #{node.rank} {node.title}
                      </span>
                      <span className="font-mono text-[11px] uppercase">
                        {node.eligibility.replace(/-/g, ' ')}
                      </span>
                    </div>
                    <div className="text-xs text-[#9BA8BE]">{node.eligibilityReason}</div>
                    <div className="flex flex-wrap gap-3 text-[11px] font-mono text-[#738299]">
                      <span>Owner: {node.ownerTeam}</span>
                      <span>Unlocks: {node.transitiveUnlocksCount} downstream</span>
                      {node.blockedByIds.length > 0 && (
                        <span>Upstream open: {node.blockedByIds.length}</span>
                      )}
                      {node.requiresSingleLinkerSlot && (
                        <span className="text-[#FCD34D]">Single-Linker Queue</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
              <span>Agent Workload Balancing &amp; Auto-Reassignment</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {Object.entries(overview.workloadPlan.agentLoads).map(([agent, load]) => (
                <div
                  key={agent}
                  className="bg-[#0B0F17] border border-[#1E283A] rounded-md px-3 py-2.5 flex items-center justify-between"
                >
                  <span className="text-xs font-medium text-[#E6ECF5] truncate">{agent}</span>
                  <span className="font-mono text-xs text-[#10B981] shrink-0">
                    {load} active
                  </span>
                </div>
              ))}
            </div>

            {overview.recoveryLog.length > 0 && (
              <div className="pt-2 space-y-2">
                <div className="text-xs font-semibold text-[#FCD34D]">
                  Recent Automatic Recovery &amp; Reassignment Events
                </div>
                {overview.recoveryLog.slice(0, 6).map((rec) => (
                  <div
                    key={rec.taskId}
                    className="bg-[#0B0F17] border border-[#1E283A] rounded-md p-2.5 text-xs text-[#9BA8BE]"
                  >
                    <span className="text-white font-medium">{rec.originalAgent}</span> →{' '}
                    <span className="text-[#10B981] font-medium">{rec.reassignedAgent}</span>:{' '}
                    {rec.reason}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: Persistent Project Memory, Rollback Snapshots, Nexus Outbox & Storage */}
      {subTab === 'memory' && overview && (
        <div className="space-y-5">
          {/* Persistent Project Memory */}
          <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
              <span>Persistent Project Memory ({overview.completedWork.length} verified records)</span>
            </h2>
            <p className="text-xs text-[#8C9AB0]">
              Content-hashed records prevent agents from repeating verified work across sessions.
            </p>

            {overview.completedWork.length === 0 ? (
              <div className="p-3.5 text-xs text-[#8C9AB0] bg-[#0B0F17] border border-[#1E283A] rounded-md">
                No completed runs recorded yet. Tap &ldquo;Resolve All Eligible Blockers&rdquo; in the Drive &amp; Resolve tab to populate verified memory.
              </div>
            ) : (
              <div className="space-y-2.5">
                {overview.completedWork.slice(0, 12).map((entry) => (
                  <div
                    key={entry.id}
                    className="bg-[#0B0F17] border border-[#1E283A] rounded-md p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-white">{entry.title}</span>
                      <span className="font-mono text-[11px] text-[#10B981]">
                        {entry.verificationStatus} · {entry.assignedAgent}
                      </span>
                    </div>
                    <p className="text-xs text-[#9BA8BE]">{entry.summary}</p>
                    <div className="text-[11px] font-mono text-[#738299]">
                      Reviewed by: {entry.reviewerModel} ·{' '}
                      {new Date(entry.completedAt).toLocaleString()}
                    </div>
                    {entry.unifiedPatch && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            downloadPatchLocally(`${entry.blockerId}.patch`, entry.unifiedPatch)
                          }
                          className="min-h-[40px] px-3 py-1.5 text-xs font-medium bg-[#182234] hover:bg-[#22304A] text-white border border-[#2C3C57] rounded-md inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Download .patch</span>
                        </button>
                        {driveToken && (
                          <button
                            type="button"
                            onClick={() =>
                              setPendingUpload({
                                mode: 'patch',
                                filename: `${entry.blockerId}_verified.patch`,
                                content: entry.unifiedPatch,
                                title: entry.title,
                              })
                            }
                            className="min-h-[40px] px-3 py-1.5 text-xs font-medium bg-[#141B29] hover:bg-[#1C2638] text-[#CBD5E1] border border-[#263348] rounded-md inline-flex items-center gap-1.5"
                          >
                            <CloudUpload className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                            <span>Save to Google Drive</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Secure Blackwing Nexus Outbox */}
          <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div>
                <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                  <Send className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                  <span>Blackwing Nexus Exchange ({overview.nexusOutbox.length} packets)</span>
                </h2>
                <p className="text-xs text-[#8C9AB0]">
                  Status:{' '}
                  {overview.nexus.connected
                    ? `Connected (${overview.nexus.baseUrlHost})`
                    : 'Offline local queue — packets stage safely until local PC / Nexus connects'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleNexusExchange()}
                className="min-h-[44px] px-4 py-2 text-xs font-medium bg-[#182234] hover:bg-[#22304A] text-white border border-[#2C3C57] rounded-md self-start sm:self-auto"
              >
                Exchange with Nexus Now
              </button>
            </div>

            {overview.nexusOutbox.slice(0, 6).map((pkt) => (
              <div
                key={pkt.id}
                className="bg-[#0B0F17] border border-[#1E283A] rounded-md p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-white truncate">
                    [{pkt.targetAgent}] {pkt.title}
                  </div>
                  <div className="text-[#8C9AB0] truncate">{pkt.payloadSummary}</div>
                </div>
                <span className="font-mono text-[11px] text-[#9BA8BE] shrink-0">
                  {pkt.deliveryStatus}
                </span>
              </div>
            ))}
          </section>

          {/* Rollback Snapshots & Storage Management */}
          <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div>
                <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
                  <span>Rollback Snapshots &amp; Storage</span>
                </h2>
                <p className="text-xs text-[#8C9AB0] font-mono">
                  Confined data/: {Math.max(1, Math.round(overview.storage.dataDirBytes / 1024))} KB ·{' '}
                  {overview.storage.snapshotCount} snapshot(s) · Drive cache:{' '}
                  {Math.round(overview.storage.driveBundleBytes / 1024)} KB
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handlePruneStorage()}
                className="min-h-[44px] px-3.5 py-2 text-xs font-medium bg-[#172031] hover:bg-[#1F2C43] text-[#CBD5E1] border border-[#27344A] rounded-md inline-flex items-center gap-1.5 self-start sm:self-auto"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Prune Old Snapshots</span>
              </button>
            </div>

            {overview.snapshots.length === 0 ? (
              <div className="p-3 text-xs text-[#8C9AB0] bg-[#0B0F17] border border-[#1E283A] rounded-md">
                Automatic rollback snapshots are captured before every autonomous resolution run.
              </div>
            ) : (
              <div className="space-y-2">
                {overview.snapshots.slice(0, 6).map((snap) => (
                  <div
                    key={snap.id}
                    className="bg-[#0B0F17] border border-[#1E283A] rounded-md p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                  >
                    <div className="text-xs min-w-0">
                      <div className="font-mono text-white">{snap.id}</div>
                      <div className="text-[#8C9AB0]">
                        {snap.reason} · {new Date(snap.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRollback(snap.id)}
                      className="min-h-[40px] px-3 py-1.5 text-xs font-medium bg-[#182234] hover:bg-[#22304A] text-white border border-[#2C3C57] rounded-md inline-flex items-center gap-1.5 shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Restore</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {overview.regressionRuns.length > 0 && (
              <div className="pt-2 border-t border-[#1E283A] space-y-2">
                <div className="text-xs font-semibold text-white">Real Regression Test History</div>
                {overview.regressionRuns.slice(0, 5).map((run) => (
                  <div
                    key={run.id}
                    className="bg-[#0B0F17] border border-[#1E283A] rounded-md p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
                      {run.exitCode === 0 ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626]" aria-hidden="true" />
                      )}
                      {run.summary}
                    </span>
                    <span className="font-mono text-[11px] text-[#738299]">
                      {new Date(run.ranAt).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Explicit Confirmation Modal Before Uploading Staged Patch to Google Drive */}
      {pendingUpload && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-upload-confirm-title"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-[#111723] border border-[#263348] rounded-lg p-5 space-y-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h3
                  id="drive-upload-confirm-title"
                  className="font-display text-base font-semibold text-white"
                >
                  Confirm Save to Google Drive
                </h3>
                <p className="text-xs text-[#9BA8BE] leading-relaxed">
                  Save{' '}
                  <span className="font-mono text-white">{pendingUpload.filename}</span> into the{' '}
                  <span className="font-mono text-[#6EE7B7]">same Google Drive folder</span> (or My Drive / Blackwing/ fallback) for{' '}
                  <span className="text-white">{pendingUpload.title}</span>? Your original synced files will not be deleted.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingUpload(null)}
                className="min-h-[44px] px-4 py-2 text-xs font-medium text-[#CBD5E1] bg-[#172031] hover:bg-[#1F2C43] rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={uploadingToDrive}
                onClick={() => void handleConfirmDriveUpload()}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white rounded-md"
              >
                {uploadingToDrive ? 'Uploading...' : 'Confirm & Save to Drive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
