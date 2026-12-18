import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FileWarning,
  HardDrive,
  Layers,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wrench,
} from 'lucide-react';
import { station2Fetch } from '../services/station2Session';

interface EngineeringOverview {
  compiler: {
    sections: Array<{
      id: string;
      label: string;
      status: string;
      ownerAgentId: string;
      blockerRank: number | null;
      latestBuildHash: string | null;
      knownErrors: string[];
      notes: string;
    }>;
    builds: Array<{
      id: string;
      mapId: string;
      buildHash: string;
      outcome: 'succeeded' | 'failed';
      recordedAt: string;
      firstFailingSectionLabel: string | null;
      detectedSurvivalThreadBuiltinBug: boolean;
      highlightedErrors: Array<{
        lineNumber: number;
        text: string;
        severity: 'error' | 'warn';
        sourceFile: string | null;
        sourceLine: number | null;
      }>;
    }>;
    proposedFixes: Array<{ id: string; sectionId: string; summary: string; proposedBy: string; status: string }>;
    verifiedFixes: Array<{ id: string; sectionId: string; summary: string; verifiedBy: string | null; verificationEvidence: string | null }>;
  };
  firstMapMilestone: {
    stages: Array<{
      id: string;
      order: number;
      label: string;
      requiresLiveBo7Runtime: boolean;
      status: string;
      evidenceType: string | null;
      evidenceSummary: string | null;
    }>;
    completedCount: number;
    totalStages: number;
  };
  survival: {
    projectName: string;
    gscCompilationStatus: string;
    statusBannerLabel?: string;
    lastReconciledAt?: string | null;
    reconciliationSource?: string | null;
    gsccArtifactVerified: boolean;
    currentCompilerError: string | null;
    menuRoutingStatus: string;
    gameplayInitialization: string;
    hostMapDependency: string;
    latestBuildHash: string | null;
    playtestReadiness: string;
    assignedTeam: string[];
    systems: Array<{
      id: string;
      label: string;
      status: string;
      assignedAgentId: string;
      gscScriptPath: string;
      lastRegressionResult: string;
      notes: string;
    }>;
    incidents: Array<{
      id: string;
      recordedAt: string;
      signature: string;
      sourceFile: string | null;
      sourceLine: number | null;
      status: string;
    }>;
  };
  canBuildRun: {
    verdict: 'CAN_RUN' | 'BLOCKED' | 'UNKNOWN_PC_OFFLINE';
    canRun: boolean;
    requiredBuildGb: number;
    reasons: string[];
    bestDrive: { mount: string; freeGb: number; totalGb: number } | null;
    ramFreeGb: number | null;
    gpuPercent: number | null;
    linkerAvailable: boolean;
  };
  mapSwitching: {
    subsystems: Array<{ id: string; label: string; pythonPrototypeReady: boolean; liveInGameVerified: boolean; notes: string }>;
    targetCycles: number;
    pythonPrototypePassedCount: number;
    liveInGamePassedCount: number;
    liveInGameVerified: boolean;
  };
  rtx3060Performance: {
    targetGpu: string;
    targetFpsRange: string;
    activePreset: string;
    presets: Array<{ id: string; description: string; liveVerified: boolean }>;
  };
  weaponAndCharacter: {
    referenceMaterial: Array<{ id: string; title: string; source: string; note: string }>;
    authorizedIntegrationAssets: Array<{ id: string; title: string; licenseClearance: string }>;
  };
  specialOps: {
    missions: Array<{ id: string; name: string; templateValidated: boolean; playable: boolean; blockingReason: string }>;
  };
  qaCenter: {
    independentReviewRequired: boolean;
    categories: Array<{ id: string; label: string; status: string; notes: string }>;
  };
  releaseCenter: {
    candidates: Array<{
      id: string;
      name: string;
      compilerPassed: boolean;
      independentReviewPassed: boolean;
      liveBo7PlaytestPassed: boolean;
      readyForMeToPlay: boolean;
      blockingReasons: string[];
    }>;
  };
}

interface MorningReport {
  generatedAt: string;
  headline: string;
  topPriorities: string[];
  pendingOwnerApprovals: number;
}

interface AutonomousOpsOverview {
  reconciliation: {
    lastSuccessfulSyncAt: string | null;
    reportsCount: number;
    openConflicts: Array<{
      id: string;
      targetId: string;
      reportA: { agentId: string; claimedStatus: string };
      reportB: { agentId: string; claimedStatus: string };
    }>;
    staleItems: Array<{ key: string; status: string; updatedAt: string }>;
  };
  scheduling: {
    lastScheduleRunAt: string | null;
    totalScheduledCount: number;
    abandonedTasksRescuedCount: number;
    lastScheduleSummary: string | null;
  };
  diagnostics: {
    groupedErrors: Array<{
      id: string;
      signature: string;
      occurrences: number;
      associatedKnownFix: string | null;
      dispatchedAgentId: string | null;
      status: string;
      regressionTestPassed: boolean;
    }>;
    openErrorsCount: number;
    compilerVersionsObserved: string[];
  };
  buildPrep: {
    queue: Array<{
      id: string;
      mapId: string;
      status: string;
      blockingReasons: string[];
      artifactHash: string | null;
      installPackageReady: boolean;
    }>;
  };
  kronos: {
    installedKronosVersion: string | null;
    detectionSource: string;
    separationNotice: string;
    editorCapabilities: Array<{ id: string; label: string; status: string; notes: string }>;
    inGameRuntimeCapabilities: Array<{ id: string; label: string; status: string; notes: string }>;
  };
  backups: {
    records: Array<{ id: string; createdAt: string; reason: string; bundleSha256: string; includedFiles: Array<{ fileName: string }> }>;
    lastRecoveryTestAt: string | null;
    lastRecoveryTestPassed: boolean | null;
  };
  workforceMetrics?: {
    actualCompletionsCount: number;
    messagesSentCount: number;
    activeConnectedWorkersCount: number;
    activeCoordinatorId: string | null;
    failoverChain: string[];
  };
}

export const ProductionEngineeringWorkspace: React.FC = () => {
  const [subTab, setSubTab] = useState<'compiler' | 'survival' | 'ops' | 'autonomous'>('compiler');
  const [data, setData] = useState<EngineeringOverview | null>(null);
  const [autoOps, setAutoOps] = useState<AutonomousOpsOverview | null>(null);
  const [morningReport, setMorningReport] = useState<MorningReport | null>(null);
  const [compilerLog, setCompilerLog] = useState('');
  const [survivalLog, setSurvivalLog] = useState('');
  const [artifactHashInput, setArtifactHashInput] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [ovRes, mrRes, aoRes] = await Promise.all([
        station2Fetch('/api/engineering/overview', { headers: { Accept: 'application/json' } }),
        station2Fetch('/api/engineering/morning-report', { headers: { Accept: 'application/json' } }),
        station2Fetch('/api/autonomous-ops/overview', { headers: { Accept: 'application/json' } }),
      ]);
      if (ovRes.ok) {
        const json = (await ovRes.json()) as EngineeringOverview & { ok?: boolean };
        if (json.ok) setData(json);
      }
      if (mrRes.ok) {
        const json = (await mrRes.json()) as { ok?: boolean; report?: MorningReport };
        if (json.ok && json.report) setMorningReport(json.report);
      }
      if (aoRes.ok) {
        const json = (await aoRes.json()) as AutonomousOpsOverview & { ok?: boolean };
        if (json.ok) setAutoOps(json);
      }
    } catch {
      // Keep last known snapshot
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function submitCompilerLog() {
    if (!compilerLog.trim()) {
      setErrorMsg('Paste a real compiler or GSCC log before running analysis.');
      return;
    }
    setBusyAction('compiler');
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/engineering/compiler/analyze-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logText: compilerLog, mapId: 'bw_independent_original_01' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        build?: { buildHash: string; firstFailingSectionLabel: string | null; detectedSurvivalThreadBuiltinBug: boolean };
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Sign in as Owner/collaborator to submit compiler logs.');
      } else {
        setNotice(
          `Analyzed build ${json.build?.buildHash ?? ''}: ${
            json.build?.firstFailingSectionLabel
              ? `First failing section = ${json.build.firstFailingSectionLabel}`
              : 'No failing compiler lines detected'
          }${json.build?.detectedSurvivalThreadBuiltinBug ? ' · Auto-ingested into Blackwing Survival: Original.' : ''}`,
        );
        setCompilerLog('');
        void loadAll();
      }
    } catch {
      setErrorMsg('Could not reach Station 2 backend for compiler log analysis.');
    } finally {
      setBusyAction(null);
    }
  }

  async function ingestSurvivalReport() {
    if (!survivalLog.trim()) {
      setErrorMsg('Paste a GSCC report or compilation output to ingest.');
      return;
    }
    setBusyAction('survival');
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/engineering/survival/ingest-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logText: survivalLog }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        detectedThreadBuiltinBug?: boolean;
        isSuccess?: boolean;
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Sign in as Owner/collaborator to ingest Survival reports.');
      } else {
        setNotice(
          json.isSuccess
            ? 'Ingested clean GSCC compilation report (offline compiled; live BO7 playtest still required).'
            : json.detectedThreadBuiltinBug
              ? 'Ingested "Usage of thread modifier on a builtin call" report and updated Survival blockers.'
              : 'Ingested Survival GSCC report.',
        );
        setSurvivalLog('');
        void loadAll();
      }
    } catch {
      setErrorMsg('Could not reach Station 2 backend for Survival report ingestion.');
    } finally {
      setBusyAction(null);
    }
  }

  async function reconcileSurvivalArtifact() {
    if (!artifactHashInput.trim()) {
      setErrorMsg('Enter the real compiled GSCC artifact SHA-256 hex hash (16–64 hex chars).');
      return;
    }
    setBusyAction('survival-artifact');
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/engineering/survival/reconcile-artifact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          artifactHash: artifactHashInput.trim(),
          artifactPath: 'compiled_survival_mod.gsc.bin',
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; survival?: { statusBannerLabel?: string } };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Failed to reconcile compiled Survival artifact hash.');
      } else {
        setNotice(`Reconciled Survival compiled artifact SHA-256: ${json.survival?.statusBannerLabel ?? 'Verified offline; live BO7 playtest pending'}.`);
        setArtifactHashInput('');
        void loadAll();
      }
    } catch {
      setErrorMsg('Could not reach Station 2 backend for Survival artifact reconciliation.');
    } finally {
      setBusyAction(null);
    }
  }

  async function runSafeCleanupPreview() {
    setBusyAction('cleanup');
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/engineering/storage/preview-cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetDrive: data?.canBuildRun.bestDrive?.mount ?? 'C:' }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; note?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Cleanup preview blocked or requires authentication.');
      } else {
        setNotice(json.note ?? 'Read-only cleanup preview completed (zero files deleted).');
      }
    } catch {
      setErrorMsg('Could not reach Station 2 backend for storage preview.');
    } finally {
      setBusyAction(null);
    }
  }

  async function runIntelligentScheduler() {
    setBusyAction('schedule');
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/autonomous-ops/schedule/run', { method: 'POST' });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; scheduling?: { lastScheduleSummary?: string } };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Authentication required to run intelligent task scheduling.');
      } else {
        setNotice(json.scheduling?.lastScheduleSummary ?? 'Intelligent task schedule run completed.');
        void loadAll();
      }
    } catch {
      setErrorMsg('Failed to contact scheduler endpoint.');
    } finally {
      setBusyAction(null);
    }
  }

  async function runAutomatedBuildPrep() {
    setBusyAction('build-prep');
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/autonomous-ops/build-prep', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mapId: 'bw_survival_original' }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; item?: { status: string; blockingReasons: string[] } };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Authentication required for automated build prep.');
      } else {
        setNotice(
          json.item?.status === 'queued_for_pc'
            ? 'Automated build prep passed all prerequisites and queued for PC Bridge.'
            : `Build prep checked prerequisites (${json.item?.blockingReasons.join('; ') || 'blocked'}).`,
        );
        void loadAll();
      }
    } catch {
      setErrorMsg('Failed to run automated build preparation.');
    } finally {
      setBusyAction(null);
    }
  }

  async function createHubBackup() {
    setBusyAction('backup-create');
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/autonomous-ops/backups/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Owner manual SHA-256 backup from Autonomous Operations' }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; backup?: { id: string; bundleSha256: string } };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Owner authentication required to create a SHA-256 backup.');
      } else {
        setNotice(`Created SHA-256 backup ${json.backup?.id} (${json.backup?.bundleSha256.slice(0, 14)}…). Existing Firestore DB & Auth preserved.`);
        void loadAll();
      }
    } catch {
      setErrorMsg('Failed to create system backup.');
    } finally {
      setBusyAction(null);
    }
  }

  async function testBackupRecovery(backupId: string) {
    setBusyAction(`recover-${backupId}`);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch(`/api/autonomous-ops/backups/${encodeURIComponent(backupId)}/recover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun: true }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; verifiedFilesCount?: number };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Recovery integrity test failed.');
      } else {
        setNotice(`Dry-run recovery integrity verified (${json.verifiedFilesCount ?? 0} SHA-256 state files matched).`);
        void loadAll();
      }
    } catch {
      setErrorMsg('Failed to run recovery integrity verification.');
    } finally {
      setBusyAction(null);
    }
  }

  const latestBuild = data?.compiler.builds[0] ?? null;

  return (
    <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
            <Wrench className="h-5 w-5 text-orange-500 shrink-0" />
            <span>Production Engineering: Native Compiler, Blackwing Survival &amp; Build Safety</span>
          </h3>
          {morningReport && (
            <p className="mt-1 text-xs font-mono text-[var(--bw-muted)]">
              Morning Report: {morningReport.headline}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {([
            { id: 'compiler', label: 'Native Compiler & 1st Map (12 + 9)' },
            { id: 'survival', label: 'Blackwing Survival: Original (10)' },
            { id: 'ops', label: 'Can Build Run?, 20-Cycle, QA & Releases' },
            { id: 'autonomous', label: 'Autonomous Ops, Kronos & Backups' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                subTab === t.id
                  ? 'bg-orange-600 text-white'
                  : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
              }`}
            >
              {t.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* SUBTAB 1: NATIVE COMPILER (12 SECTIONS) + 9-STAGE MILESTONE */}
      {subTab === 'compiler' && data && (
        <div className="space-y-4">
          {/* 9-Stage First Independent Original Map Milestone */}
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[var(--bw-text)]">
                First Independent Original Map Milestone ({data.firstMapMilestone.completedCount}/{data.firstMapMilestone.totalStages} Complete)
              </span>
              <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
                Honesty Guard Active: Registration, Gameplay &amp; Performance require live BO7 runtime evidence
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-9 text-[11px]">
              {data.firstMapMilestone.stages.map((st) => (
                <div
                  key={st.id}
                  className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2 text-center space-y-1"
                >
                  <div className="font-mono text-[10px] text-[var(--bw-muted)]">#{st.order}</div>
                  <div className="font-semibold text-[var(--bw-text)] truncate">{st.label}</div>
                  <div
                    className={`font-mono text-[9px] uppercase font-bold ${
                      st.status === 'complete_verified'
                        ? 'text-emerald-500'
                        : st.status === 'in_progress' || st.status === 'offline_only'
                          ? 'text-amber-500'
                          : 'text-[var(--bw-muted)]'
                    }`}
                  >
                    {st.status.replace(/_/g, ' ')}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Compiler Log Analyzer */}
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[var(--bw-text)] flex items-center gap-1.5">
                <Terminal className="h-4 w-4 text-orange-500" />
                Upload Compiler / GSCC Log (First Failing Stage + Source Line Highlight)
              </span>
              <span className="font-mono text-[11px] text-[var(--bw-muted)]">
                Proposed Fixes: {data.compiler.proposedFixes.length} · Verified Fixes: {data.compiler.verifiedFixes.length}
              </span>
            </div>
            <textarea
              value={compilerLog}
              onChange={(e) => setCompilerLog(e.target.value)}
              rows={3}
              placeholder="Paste compiler or GSCC output (e.g. scripts/survival/bw_survival_waves.gsc:42 error: Usage of thread modifier on a builtin call)..."
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 font-mono text-xs text-[var(--bw-text)]"
            />
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void submitCompilerLog()}
              className="rounded-md bg-orange-600 hover:bg-orange-500 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {busyAction === 'compiler' ? 'Analyzing Log...' : 'Analyze Compiler Log'}
            </button>

            {latestBuild && (
              <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 text-xs font-mono space-y-1">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-bold text-[var(--bw-text)]">
                    Latest Build {latestBuild.buildHash} ({latestBuild.outcome.toUpperCase()})
                  </span>
                  <span className="text-amber-500">
                    {latestBuild.firstFailingSectionLabel ?? 'Clean'}
                  </span>
                </div>
                {latestBuild.highlightedErrors.slice(0, 4).map((hl) => (
                  <div key={`${hl.lineNumber}-${hl.text}`} className="text-[11px] text-red-500 dark:text-red-400">
                    L{hl.lineNumber}
                    {hl.sourceFile ? ` [${hl.sourceFile}:${hl.sourceLine ?? '?'}]` : ''}: {hl.text}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 12 Separate Engineering Sections */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {data.compiler.sections.map((sec) => (
              <div key={sec.id} className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--bw-text)]">{sec.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] uppercase font-bold ${
                      sec.status === 'live_verified'
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : sec.status === 'blocked'
                          ? 'bg-red-500/15 text-red-500'
                          : 'bg-amber-500/15 text-amber-500'
                    }`}
                  >
                    {sec.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                  Owner: {sec.ownerAgentId} {sec.blockerRank ? `· Blocker #${sec.blockerRank}` : ''}
                </div>
                <div className="text-[11px] text-[var(--bw-muted)]">{sec.knownErrors[0] ?? sec.notes}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUBTAB 2: BLACKWING SURVIVAL: ORIGINAL (10 SYSTEMS + THREAD BUILTIN BLOCKER) */}
      {subTab === 'survival' && data && (
        <div className="space-y-4">
          <div
            className={`rounded-lg border p-3.5 space-y-2 text-xs ${
              data.survival.gscCompilationStatus === 'blocked_thread_builtin'
                ? 'border-red-500/40 bg-red-500/10'
                : 'border-amber-500/40 bg-amber-500/10'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`font-bold flex items-center gap-1.5 ${
                  data.survival.gscCompilationStatus === 'blocked_thread_builtin'
                    ? 'text-red-700 dark:text-red-300'
                    : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                <FileWarning className="h-4 w-4 shrink-0" />
                {data.survival.statusBannerLabel ?? 'SOURCE COMPILED — ARTIFACT AND LIVE VERIFICATION PENDING'}
              </span>
              <span className="font-mono text-[11px] uppercase font-bold text-[var(--bw-text)]">
                GSC: {data.survival.gscCompilationStatus} · Playtest: {data.survival.playtestReadiness}
              </span>
            </div>
            <div className="font-mono text-xs text-[var(--bw-text)]">
              Current Compiler Error: <strong>{data.survival.currentCompilerError ?? 'None (GSC source compiled cleanly; artifact SHA-256 & live BO7 playtest pending)'}</strong>
            </div>
            <div className="text-[11px] text-[var(--bw-muted)]">
              GSCC Artifact Verified: {data.survival.gsccArtifactVerified ? 'YES' : 'PENDING'} · Host Dependency: {data.survival.hostMapDependency} · Team: {data.survival.assignedTeam.join(', ')}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
            <div className="text-xs font-semibold text-[var(--bw-text)]">
              Ingest GSCC / Survival Compiler Report (Auto-detects &ldquo;Usage of thread modifier on a builtin call&rdquo;)
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={survivalLog}
                onChange={(e) => setSurvivalLog(e.target.value)}
                placeholder="scripts/survival/bw_survival_waves.gsc:42: Usage of thread modifier on a builtin call"
                className="flex-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 font-mono text-xs text-[var(--bw-text)]"
              />
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void ingestSurvivalReport()}
                className="rounded-md bg-orange-600 hover:bg-orange-500 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap"
              >
                {busyAction === 'survival' ? 'Ingesting...' : 'Ingest GSCC Report'}
              </button>
            </div>
            <div className="pt-2 border-t border-[var(--bw-border)] space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--bw-text)]">
                Reconcile Compiled Survival Artifact SHA-256 (From Windows PC Build Output)
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={artifactHashInput}
                  onChange={(e) => setArtifactHashInput(e.target.value)}
                  placeholder="Paste SHA-256 hex hash of compiled Survival GSCC artifact..."
                  className="flex-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 font-mono text-xs text-[var(--bw-text)]"
                />
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void reconcileSurvivalArtifact()}
                  className="rounded-md bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap"
                >
                  {busyAction === 'survival-artifact' ? 'Verifying...' : 'Reconcile Artifact Hash'}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
            {data.survival.systems.map((sys) => (
              <div key={sys.id} className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--bw-text)]">{sys.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] uppercase font-bold ${
                      sys.status === 'blocked_compiler'
                        ? 'bg-red-500/15 text-red-500'
                        : sys.status === 'live_verified'
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : 'bg-amber-500/15 text-amber-500'
                    }`}
                  >
                    {sys.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                  {sys.gscScriptPath} · {sys.assignedAgentId} · Regression: {sys.lastRegressionResult}
                </div>
                <div className="text-[11px] text-[var(--bw-muted)]">{sys.notes}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUBTAB 3: CAN THIS BUILD RUN?, 20-CYCLE MAP SWITCHING, RTX 3060, QA & READY TO PLAY */}
      {subTab === 'ops' && data && (
        <div className="space-y-4 text-xs">
          {/* Can This Build Run? */}
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[var(--bw-text)] flex items-center gap-1.5">
                <HardDrive className="h-4 w-4 text-orange-500" />
                &ldquo;Can This Build Run?&rdquo; Live Storage &amp; Resource Check
              </div>
              <span
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  data.canBuildRun.verdict === 'CAN_RUN'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500'
                    : data.canBuildRun.verdict === 'BLOCKED'
                      ? 'border-red-500/40 bg-red-500/15 text-red-500'
                      : 'border-amber-500/40 bg-amber-500/15 text-amber-500'
                }`}
              >
                {data.canBuildRun.verdict.replace(/_/g, ' ')}
              </span>
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[var(--bw-muted)]">
              {data.canBuildRun.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void runSafeCleanupPreview()}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              {busyAction === 'cleanup' ? 'Checking Locks...' : 'Run Read-Only Safe Cleanup Preview (Blocked During Active Builds)'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {/* 20-Cycle Map Switching & RTX 3060 */}
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
              <div className="font-bold text-[var(--bw-text)] flex items-center gap-1.5">
                <Layers className="h-4 w-4 text-sky-500" />
                Map Switching (20-Cycle Tracker) &amp; RTX 3060
              </div>
              <div className="font-mono text-[11px] text-[var(--bw-muted)]">
                Python Prototype Cycles: <strong>{data.mapSwitching.pythonPrototypePassedCount}</strong> · Live BO7 In-Game Cycles:{' '}
                <strong className={data.mapSwitching.liveInGameVerified ? 'text-emerald-500' : 'text-amber-500'}>
                  {data.mapSwitching.liveInGamePassedCount}/{data.mapSwitching.targetCycles}
                </strong>
              </div>
              <div className="font-mono text-[11px] text-[var(--bw-muted)] flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-orange-500" />
                {data.rtx3060Performance.targetGpu} · Target {data.rtx3060Performance.targetFpsRange} · Preset: {data.rtx3060Performance.activePreset}
              </div>
              <div className="text-[11px] text-[var(--bw-muted)]">
                Spec Ops Missions: {data.specialOps.missions.map((m) => `${m.name} (${m.playable ? 'PLAYABLE' : 'NOT PLAYABLE'})`).join(' · ')}
              </div>
            </div>

            {/* Release Center: Ready for Me to Play */}
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
              <div className="font-bold text-[var(--bw-text)] flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                Release Center (&ldquo;Ready for Me to Play&rdquo; Gate)
              </div>
              <div className="space-y-1.5">
                {data.releaseCenter.candidates.map((cand) => (
                  <div key={cand.id} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--bw-text)]">{cand.name}</span>
                      <span className={`font-mono text-[10px] font-bold ${cand.readyForMeToPlay ? 'text-emerald-500' : 'text-amber-500'}`}>
                        {cand.readyForMeToPlay ? 'READY TO PLAY' : 'NOT READY'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--bw-muted)]">{cand.blockingReasons[0]}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* QA Center 11 Categories */}
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--bw-text)]">QA Center (11 Categories · Independent Review Gate Required)</span>
              <span className="font-mono text-[10px] text-emerald-500">NO SELF-REVIEW</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {data.qaCenter.categories.map((cat) => (
                <div key={cat.id} className="flex items-center justify-between gap-2 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5">
                  <span className="truncate text-[var(--bw-text)]">{cat.label}</span>
                  <span
                    className={`font-mono text-[10px] uppercase font-bold shrink-0 ${
                      cat.status === 'live_verified'
                        ? 'text-emerald-500'
                        : cat.status === 'failing'
                          ? 'text-red-500'
                          : cat.status === 'offline_passed'
                            ? 'text-sky-500'
                            : 'text-[var(--bw-muted)]'
                    }`}
                  >
                    {cat.status === 'live_verified' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 inline" />
                    ) : cat.status === 'failing' ? (
                      <ShieldAlert className="h-3.5 w-3.5 inline" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 inline" />
                    )}{' '}
                    {cat.status.replace(/_/g, ' ')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 4: AUTONOMOUS OPERATIONS, KRONOS COMPATIBILITY & SHA-256 BACKUPS */}
      {subTab === 'autonomous' && autoOps && (
        <div className="space-y-4 text-xs">
          {/* §1 Progress Reconciliation & §3 Intelligent Scheduler */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--bw-text)]">Automatic Progress Reconciliation</span>
                <span className="font-mono text-[10px] text-emerald-500">
                  Last Sync: {autoOps.reconciliation.lastSuccessfulSyncAt ? new Date(autoOps.reconciliation.lastSuccessfulSyncAt).toLocaleString() : 'Never'}
                </span>
              </div>
              <div className="font-mono text-[11px] text-[var(--bw-muted)]">
                Reports Ingested: {autoOps.reconciliation.reportsCount} · Open Conflicts: {autoOps.reconciliation.openConflicts.length} · Stale Items: {autoOps.reconciliation.staleItems.length}
              </div>
              {autoOps.reconciliation.openConflicts.length > 0 && (
                <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-700 dark:text-amber-300">
                  {autoOps.reconciliation.openConflicts.length} conflicting agent report(s) awaiting independent non-self review.
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--bw-text)]">Intelligent Task Scheduling &amp; Failover</span>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void runIntelligentScheduler()}
                  className="rounded-md bg-orange-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-orange-500 disabled:opacity-50"
                >
                  {busyAction === 'schedule' ? 'Scheduling...' : 'Run Scheduler Now'}
                </button>
              </div>
              <div className="font-mono text-[11px] text-[var(--bw-muted)]">
                Actual Completions: <strong>{autoOps.workforceMetrics?.actualCompletionsCount ?? 0}</strong> vs Messages Sent:{' '}
                <strong>{autoOps.workforceMetrics?.messagesSentCount ?? 0}</strong> · Online Workers:{' '}
                <strong>{autoOps.workforceMetrics?.activeConnectedWorkersCount ?? 0}</strong>
              </div>
              <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                Coordinator Failover: {(autoOps.workforceMetrics?.failoverChain ?? ['Muse', 'Kilo', 'Iceman']).join(' → ')}
              </div>
              {autoOps.scheduling.lastScheduleSummary && (
                <div className="text-[11px] text-[var(--bw-text)]">{autoOps.scheduling.lastScheduleSummary}</div>
              )}
            </div>
          </div>

          {/* §4 Grouped Developer Errors & §5 Automated Build Preparation */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--bw-text)]">Grouped Developer Errors (Regression Test Mandatory)</span>
                <span className="font-mono text-[10px] text-[var(--bw-muted)]">Open: {autoOps.diagnostics.openErrorsCount}</span>
              </div>
              {autoOps.diagnostics.groupedErrors.length === 0 ? (
                <div className="text-[11px] text-[var(--bw-muted)]">
                  No open recurring compiler errors. Passing regression tests are enforced before any issue can close.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {autoOps.diagnostics.groupedErrors.slice(0, 4).map((err) => (
                    <div key={err.id} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2 space-y-0.5">
                      <div className="flex justify-between gap-2 font-mono text-[10px]">
                        <span className="font-bold text-red-500 truncate">{err.signature}</span>
                        <span className="shrink-0">×{err.occurrences} · {err.status}</span>
                      </div>
                      {err.associatedKnownFix && (
                        <div className="text-[11px] text-[var(--bw-muted)]">Known Fix: {err.associatedKnownFix}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--bw-text)]">Automated Build Preparation</span>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void runAutomatedBuildPrep()}
                  className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--bw-text)]"
                >
                  {busyAction === 'build-prep' ? 'Checking...' : 'Check & Prep Survival Build'}
                </button>
              </div>
              {autoOps.buildPrep.queue.length === 0 ? (
                <div className="text-[11px] text-[var(--bw-muted)]">
                  Verifies storage, dependencies, active 7-day offline lease, linker lock, SHA-256 artifacts, and rollback manifests before notifying Owner.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {autoOps.buildPrep.queue.slice(0, 3).map((bp) => (
                    <div key={bp.id} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2 text-[11px]">
                      <div className="flex justify-between font-mono">
                        <span className="font-semibold text-[var(--bw-text)]">{bp.mapId}</span>
                        <span className="text-amber-500 uppercase">{bp.status.replace(/_/g, ' ')}</span>
                      </div>
                      {bp.blockingReasons.length > 0 && (
                        <div className="text-[10px] text-[var(--bw-muted)]">{bp.blockingReasons[0]}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* §6 Kronos Compatibility Tracker (Strictly Separated Editor vs In-Game Runtime) */}
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[var(--bw-text)]">Kronos Compatibility Tracker (Editor vs. In-Game Runtime Strictly Separated)</span>
              <span className="font-mono text-[10px] text-amber-500">
                Installed Version: {autoOps.kronos.installedKronosVersion ?? 'Not detected (PC Bridge offline)'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--bw-muted)]">{autoOps.kronos.separationNotice}</p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded border border-sky-500/30 bg-sky-500/5 p-2.5 space-y-1.5">
                <div className="font-semibold text-sky-600 dark:text-sky-300">Editor / World Builder Functionality (Offline)</div>
                {autoOps.kronos.editorCapabilities.map((cap) => (
                  <div key={cap.id} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[var(--bw-text)] truncate">{cap.label}</span>
                    <span className="font-mono text-[10px] text-sky-500 shrink-0">{cap.status.replace(/_/g, ' ')}</span>
                  </div>
                ))}
              </div>
              <div className="rounded border border-amber-500/30 bg-amber-500/5 p-2.5 space-y-1.5">
                <div className="font-semibold text-amber-600 dark:text-amber-300">In-Game BO7 Runtime Functionality (Live Required)</div>
                {autoOps.kronos.inGameRuntimeCapabilities.map((cap) => (
                  <div key={cap.id} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[var(--bw-text)] truncate">{cap.label}</span>
                    <span className="font-mono text-[10px] text-amber-500 shrink-0">{cap.status.replace(/_/g, ' ')}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* §9 Automatic Backups & Recovery (SHA-256 Verified, Preserves Firestore & Auth) */}
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-bold text-[var(--bw-text)]">Automatic Backups &amp; SHA-256 Recovery</span>
                <div className="text-[11px] text-[var(--bw-muted)]">
                  Preserves existing Firestore database and Firebase Authentication. Verifies SHA-256 manifests before restoring.
                </div>
              </div>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void createHubBackup()}
                className="rounded-md bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {busyAction === 'backup-create' ? 'Creating...' : 'Create SHA-256 Backup'}
              </button>
            </div>
            {autoOps.backups.records.length > 0 && (
              <div className="space-y-1.5">
                {autoOps.backups.records.slice(0, 4).map((bkp) => (
                  <div
                    key={bkp.id}
                    className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="font-mono text-[10px]">
                      <div className="font-bold text-[var(--bw-text)]">{bkp.id} ({bkp.includedFiles.length} state files)</div>
                      <div className="text-[var(--bw-muted)]">SHA-256: {bkp.bundleSha256.slice(0, 20)}…</div>
                    </div>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void testBackupRecovery(bkp.id)}
                      className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1 text-[10px] font-semibold text-[var(--bw-text)]"
                    >
                      Verify Integrity (Dry Run)
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
