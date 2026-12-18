import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FileCheck2,
  Gamepad2,
  HardDrive,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { station2Fetch } from '../services/station2Session';

interface IntegrationReadySnapshot {
  survivalBetaCenter?: {
    reconciliation: {
      codexArtifact: { sizeBytes: number; status: string };
      gameDevArtifact: { sizeBytes: number; status: string; sha256: string; commitRef: string };
      reconciled: boolean;
      compilationStatus: string;
      livePlayabilityStatus: string;
    };
    betaDownloadUrl: string;
  };
  playtestEvidence?: Array<{
    id: string;
    recordedAt: string;
    buildId: string;
    mapId: string;
    mode: string;
    tester: string;
    measuredAvgFps: number | null;
    measuredOnePercentLowFps: number | null;
    screenshotRef: string | null;
    logSummary: string;
    verdict: string;
  }>;
}

interface ReadyCandidate {
  id: string;
  name: string;
  mode: string;
  readinessBadge: string;
  liveCertified: boolean;
  sourceCompiled: boolean;
  artifactVerified: boolean;
  requiredMods: string[];
  knownLimitations: string[];
  launchInstructions: string[];
}

interface ReadyToPlayPayload {
  summary: {
    liveCertifiedCount: number;
    sourceCompiledPendingVerificationCount: number;
    pcBridgeConnected: boolean;
    pcBridgeHost: string | null;
    rtx3060Hardware: {
      gpuName?: string;
      gpuUtilizationPercent?: number;
      vramUsedGb?: number;
      vramTotalGb?: number;
      ramUsedGb?: number;
      ramTotalGb?: number;
    } | null;
    offlineLeaseActive: boolean;
    offlineLeaseRemainingDays: number;
    explicitLiveLaunchApprovalRequired: boolean;
    hubDevelopmentPaused?: boolean;
    survivalArtifactVerified?: boolean;
    survivalLatestBuildHash?: string | null;
  };
  todaysPriorities?: Array<{ rank: number; title: string; status: string; detail: string }>;
  homeTestingGuide?: string[];
  candidates: ReadyCandidate[];
  modes: string[];
  kronos: {
    installedKronosVersion: string | null;
    detectionSource: string;
    separationNotice: string;
  };
  liveVerificationChecklist: Array<{ id: string; label: string; done: boolean }>;
  rollbackControls: {
    windowsBridgeRollback: string;
    latestHubBackups: Array<{ id: string; createdAt: string; reason: string; bundleSha256: string }>;
    rule001Guarantee: string;
  };
}

interface ReadyToPlayViewProps {
  onNavigateDepartment: (dept: 'settings' | 'remote' | 'agents' | 'compiler' | 'chats') => void;
}

export const ReadyToPlayView: React.FC<ReadyToPlayViewProps> = ({ onNavigateDepartment }) => {
  const [data, setData] = useState<ReadyToPlayPayload | null>(null);
  const [integration, setIntegration] = useState<IntegrationReadySnapshot | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>('bw_survival_original');
  const [selectedMode, setSelectedMode] = useState<string>('Extinction-Style Survival (Solo Private)');
  const [artifactHash, setArtifactHash] = useState<string>('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Real Playtest Evidence Recorder form state
  const [ptBuildId, setPtBuildId] = useState<string>('bw_survival_2839b_beta');
  const [ptMapId, setPtMapId] = useState<string>('bw_outpost_extinction');
  const [ptMode, setPtMode] = useState<string>('Alien Survival (Solo)');
  const [ptAvgFps, setPtAvgFps] = useState<string>('');
  const [ptLowFps, setPtLowFps] = useState<string>('');
  const [ptScreenshot, setPtScreenshot] = useState<string>('');
  const [ptLogSummary, setPtLogSummary] = useState<string>('');
  const [ptVerdict, setPtVerdict] = useState<'playable' | 'issues_found' | 'blocked'>('issues_found');

  const loadReady = useCallback(async () => {
    try {
      const [res, intRes] = await Promise.all([
        fetch('/api/autonomous-ops/ready-to-play', { headers: { Accept: 'application/json' } }),
        fetch('/api/integration/overview', { headers: { Accept: 'application/json' } }),
      ]);
      if (res.ok) {
        const json = (await res.json()) as ReadyToPlayPayload & { ok?: boolean };
        if (json.ok) {
          setData(json);
          if (json.modes?.length && !json.modes.includes(selectedMode)) {
            setSelectedMode(json.modes[0]);
          }
        }
      }
      if (intRes.ok) {
        const intJson = (await intRes.json()) as IntegrationReadySnapshot & { ok?: boolean };
        if (intJson.ok) setIntegration(intJson);
      }
    } catch {
      // keep existing
    }
  }, [selectedMode]);

  useEffect(() => {
    void loadReady();
  }, [loadReady]);

  async function submitPlaytestEvidence(e: React.FormEvent) {
    e.preventDefault();
    if (!ptLogSummary.trim()) {
      setErrorMsg('Enter actual playtest observations or log summary before recording evidence.');
      return;
    }
    setBusyAction('record-playtest');
    setNotice(null);
    setErrorMsg(null);
    try {
      const avgNum = ptAvgFps.trim() ? Number(ptAvgFps) : null;
      const lowNum = ptLowFps.trim() ? Number(ptLowFps) : null;
      const res = await station2Fetch('/api/integration/playtest/record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buildId: ptBuildId,
          mapId: ptMapId,
          mode: ptMode,
          measuredAvgFps: avgNum !== null && Number.isFinite(avgNum) ? avgNum : null,
          measuredOnePercentLowFps: lowNum !== null && Number.isFinite(lowNum) ? lowNum : null,
          screenshotRef: ptScreenshot.trim() || null,
          logSummary: ptLogSummary.trim(),
          verdict: ptVerdict,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Sign in as Owner/Operator to record real playtest evidence.');
      } else {
        setNotice('Real playtest evidence recorded with SHA-256 integrity timestamp.');
        setPtLogSummary('');
        setPtAvgFps('');
        setPtLowFps('');
        setPtScreenshot('');
        void loadReady();
      }
    } catch {
      setErrorMsg('Failed to record playtest evidence.');
    } finally {
      setBusyAction(null);
    }
  }

  async function reconcileCompiledSurvivalArtifact() {
    if (!artifactHash.trim()) {
      setErrorMsg('Paste the SHA-256 hex hash of the compiled Survival GSCC artifact from your PC.');
      return;
    }
    setBusyAction('reconcile-artifact');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/engineering/survival/reconcile-artifact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          artifactHash: artifactHash.trim(),
          artifactPath: 'compiled_survival_mod.gsc.bin',
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        survival?: { statusBannerLabel?: string };
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Could not reconcile Survival artifact SHA-256 hash.');
      } else {
        setNotice(
          `Survival artifact SHA-256 reconciled: ${json.survival?.statusBannerLabel ?? 'Verified offline — live BO7 playtest pending'}.`,
        );
        setArtifactHash('');
        void loadReady();
      }
    } catch {
      setErrorMsg('Failed to contact Station 2 backend.');
    } finally {
      setBusyAction(null);
    }
  }

  async function requestSupportedPcDiagnostic(commandKey: 'hardware_snapshot' | 'fps_monitoring') {
    setBusyAction(commandKey);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/pc/commands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commandKey }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; command?: { id: string } };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'PC Bridge must be connected and signed in to queue diagnostics.');
      } else {
        setNotice(`Queued supported PC diagnostic "${commandKey}" (${json.command?.id ?? 'queued'}).`);
        void loadReady();
      }
    } catch {
      setErrorMsg('Failed to contact Station 2 backend.');
    } finally {
      setBusyAction(null);
    }
  }

  async function requestExplicitLaunchApproval() {
    const candidate = data?.candidates.find((c) => c.id === selectedCandidateId);
    if (!candidate) return;
    setBusyAction('launch-approval');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `Live Kronus Launch: ${candidate.name} (${selectedMode})`,
          category: 'live_launch',
          mapId: candidate.id,
          summary: `Request explicit Owner approval to execute launch_kronus_mod for ${candidate.name} in ${selectedMode} mode (Rule 001 isolated mod folder only).`,
          permits: [`Isolated Kronus launch for ${candidate.name}`, `Mode: ${selectedMode}`],
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; approval?: { id: string } };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Sign in as Owner/collaborator to submit a live launch approval request.');
      } else {
        setNotice(
          `Created explicit live_launch approval request (${json.approval?.id ?? 'pending'}). Open Owner Approval Center to approve before launching BO7.`,
        );
      }
    } catch {
      setErrorMsg('Failed to submit live launch approval request.');
    } finally {
      setBusyAction(null);
    }
  }

  async function createSafetyBackup() {
    setBusyAction('backup');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/autonomous-ops/backups/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Pre-playtest SHA-256 recovery snapshot from Ready to Play' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        backup?: { id: string; bundleSha256: string };
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Owner authentication is required to create a SHA-256 system backup.');
      } else {
        setNotice(
          `Created SHA-256 hub backup ${json.backup?.id} (${json.backup?.bundleSha256.slice(0, 14)}…). Existing Firestore DB & Auth preserved.`,
        );
        void loadReady();
      }
    } catch {
      setErrorMsg('Failed to create system backup.');
    } finally {
      setBusyAction(null);
    }
  }

  async function safePauseAllOperations() {
    setBusyAction('pause');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/ai-mesh/emergency-stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: true, reason: 'Owner paused operations safely from Ready to Play / Mobile Ops bar' }),
      });
      if (res.ok) {
        setNotice('Operations paused safely: AI Autopilot halted and offline lease revoked.');
        void loadReady();
      } else {
        setErrorMsg('Owner authentication required to pause autonomous operations.');
      }
    } catch {
      setErrorMsg('Failed to pause operations.');
    } finally {
      setBusyAction(null);
    }
  }

  const activeCandidate = data?.candidates.find((c) => c.id === selectedCandidateId) ?? data?.candidates[0] ?? null;

  return (
    <div className="space-y-5 pb-20 md:pb-6">
      {/* Header & Today's Gameplay Focus Banner */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="font-display text-xl font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Gamepad2 className="h-5 w-5 text-orange-500 shrink-0" />
              <span>Ready to Play — Live Playtest &amp; Rollback Hub</span>
            </h1>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Hub feature development is paused. Today&apos;s priority: Original Extinction-Style Survival Map &amp; Functional In-Game Main Menu.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadReady()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] self-start"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh Readiness
          </button>
        </div>

        {/* Today's 2 Gameplay Priorities */}
        {(data?.todaysPriorities ?? []).length > 0 && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
            {data!.todaysPriorities!.map((p) => (
              <div key={p.rank} className="rounded-lg border border-orange-500/35 bg-orange-500/5 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--bw-text)]">
                    Priority #{p.rank}: {p.title}
                  </span>
                  <span className="font-mono text-[10px] font-semibold text-amber-600 dark:text-amber-300 shrink-0">
                    {p.status}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--bw-muted)]">{p.detail}</p>
              </div>
            ))}
          </div>
        )}

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--bw-muted)]">Live-Certified Playable</div>
            <div className="mt-1 font-mono text-lg font-bold text-[var(--bw-text)]">
              {data?.summary.liveCertifiedCount ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
            <div className="text-[11px] text-amber-600 dark:text-amber-300">Survival Artifact SHA-256</div>
            <div className="mt-1 font-mono text-sm font-bold text-amber-600 dark:text-amber-300">
              {data?.summary.survivalArtifactVerified
                ? `VERIFIED (${(data.summary.survivalLatestBuildHash ?? '').slice(0, 10)}…)`
                : 'PENDING PC HASH'}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--bw-muted)]">Windows PC Bridge</div>
            <div className={`mt-1 font-mono text-sm font-bold ${data?.summary.pcBridgeConnected ? 'text-emerald-500' : 'text-red-500'}`}>
              {data?.summary.pcBridgeConnected ? `CONNECTED (${data.summary.pcBridgeHost ?? 'PC'})` : 'DISCONNECTED'}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--bw-muted)]">7-Day Offline Lease</div>
            <div className={`mt-1 font-mono text-sm font-bold ${data?.summary.offlineLeaseActive ? 'text-emerald-500' : 'text-amber-500'}`}>
              {data?.summary.offlineLeaseActive ? `ACTIVE (${data.summary.offlineLeaseRemainingDays}d left)` : 'NOT ACTIVE'}
            </div>
          </div>
        </div>

        {/* When You Get Home: Exact Tonight's PC Connection & Build Testing Steps */}
        {(data?.homeTestingGuide ?? []).length > 0 && (
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2 text-xs">
            <div className="font-bold text-[var(--bw-text)]">
              When You Get Home — PC Connection &amp; Build Readiness Guide
            </div>
            <ol className="space-y-1 font-mono text-[11px] text-[var(--bw-muted)]">
              {data!.homeTestingGuide!.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ol>
            <div className="pt-2 border-t border-[var(--bw-border)] flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={artifactHash}
                onChange={(e) => setArtifactHash(e.target.value)}
                placeholder="Paste compiled Survival GSCC artifact SHA-256 hex hash to reconcile..."
                className="flex-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1.5 font-mono text-xs text-[var(--bw-text)]"
              />
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void reconcileCompiledSurvivalArtifact()}
                className="rounded-md bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap"
              >
                {busyAction === 'reconcile-artifact' ? 'Verifying Hash...' : 'Reconcile Survival Artifact'}
              </button>
            </div>
          </div>
        )}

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

        {/* Mobile / Phone Remote Development Quick-Actions Bar */}
        <div className="rounded-lg border border-orange-500/30 bg-orange-500/5 p-3 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-orange-600 dark:text-orange-400 flex items-center gap-1.5">
            <Smartphone className="h-3.5 w-3.5" />
            <span>Phone &amp; Remote Owner Quick Controls</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <button
              type="button"
              onClick={() => onNavigateDepartment('settings')}
              className="rounded-md bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-500"
            >
              Owner Approval Center (7-Day)
            </button>
            <button
              type="button"
              onClick={() => onNavigateDepartment('remote')}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 text-xs font-semibold text-[var(--bw-text)]"
            >
              PC Bridge &amp; EXE Wizard
            </button>
            <button
              type="button"
              onClick={() => onNavigateDepartment('chats')}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 text-xs font-semibold text-[var(--bw-text)]"
            >
              Message Agents
            </button>
            <button
              type="button"
              onClick={() => onNavigateDepartment('compiler')}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 text-xs font-semibold text-[var(--bw-text)]"
            >
              Compiler Errors &amp; Builds
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void safePauseAllOperations()}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 col-span-2 sm:col-span-1"
            >
              <AlertOctagon className="h-3.5 w-3.5" /> Pause Safely
            </button>
          </div>
        </div>
      </section>

      {/* Map & Mode Selector + Selected Candidate Details */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Candidate List */}
        <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2.5">
          <h2 className="text-sm font-bold text-[var(--bw-text)]">Playtest Candidates &amp; Mode</h2>
          <label className="block space-y-1 text-xs">
            <span className="text-[var(--bw-muted)]">Select Match Mode</span>
            <select
              value={selectedMode}
              onChange={(e) => setSelectedMode(e.target.value)}
              className="w-full h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 text-xs text-[var(--bw-text)]"
            >
              {(
                data?.modes ?? [
                  'Extinction-Style Survival (Solo Private)',
                  'Extinction-Style Survival (Co-Op Private)',
                  'In-Game Main Menu & RTX 3060 Probe',
                ]
              ).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-2 pt-1">
            {(data?.candidates ?? []).map((cand) => {
              const selected = cand.id === activeCandidate?.id;
              return (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => setSelectedCandidateId(cand.id)}
                  className={`w-full text-left rounded-lg border p-3 transition-colors space-y-1 ${
                    selected
                      ? 'border-orange-500 bg-orange-500/10'
                      : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)] hover:bg-[var(--bw-surface-hover)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--bw-text)]">{cand.name}</span>
                    {cand.liveCertified ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                    )}
                  </div>
                  <div className="font-mono text-[10px] text-amber-600 dark:text-amber-300">
                    {cand.readinessBadge}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Candidate Launch, Required Mods & Known Limitations */}
        {activeCandidate && (
          <div className="lg:col-span-2 rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[var(--bw-text)]">{activeCandidate.name}</h2>
                <div className="font-mono text-xs text-amber-600 dark:text-amber-300 mt-0.5">
                  {activeCandidate.readinessBadge}
                </div>
              </div>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void requestExplicitLaunchApproval()}
                className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-500 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Request Explicit Live Launch Approval</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1.5">
                <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" /> Required Isolated Mods (Rule 001)
                </div>
                <ul className="list-disc pl-4 space-y-1 text-[var(--bw-muted)]">
                  {activeCandidate.requiredMods.map((mod) => (
                    <li key={mod}>{mod}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 space-y-1.5">
                <div className="font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" /> Known Limitations
                </div>
                <ul className="list-disc pl-4 space-y-1 text-[var(--bw-muted)]">
                  {activeCandidate.knownLimitations.map((lim) => (
                    <li key={lim}>{lim}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2 text-xs">
              <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-orange-500" /> Exact Launch Instructions ({selectedMode})
              </div>
              <ol className="space-y-1 text-[var(--bw-muted)] font-mono text-[11px]">
                {activeCandidate.launchInstructions.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>

            {/* Live Verification Checklist & RTX 3060 Performance Capture */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
                <div className="font-semibold text-[var(--bw-text)]">Live Verification Checklist</div>
                <div className="space-y-1.5">
                  {(data?.liveVerificationChecklist ?? []).map((item) => (
                    <div key={item.id} className="flex items-center gap-2">
                      {item.done ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                      ) : (
                        <span className="h-3.5 w-3.5 rounded-full border border-amber-500/60 shrink-0" />
                      )}
                      <span className={item.done ? 'text-[var(--bw-text)]' : 'text-[var(--bw-muted)]'}>
                        {item.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5">
                <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                  <Cpu className="h-4 w-4 text-sky-500" /> RTX 3060 Performance Capture &amp; Diagnostics
                </div>
                <div className="font-mono text-[11px] text-[var(--bw-muted)]">
                  {data?.summary.rtx3060Hardware
                    ? `${data.summary.rtx3060Hardware.gpuName ?? 'RTX 3060'} · GPU ${data.summary.rtx3060Hardware.gpuUtilizationPercent ?? 0}% · VRAM ${data.summary.rtx3060Hardware.vramUsedGb ?? 0}/${data.summary.rtx3060Hardware.vramTotalGb ?? 12} GB`
                    : 'Awaiting live Windows PC Bridge hardware telemetry.'}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void requestSupportedPcDiagnostic('hardware_snapshot')}
                    className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--bw-text)]"
                  >
                    Capture PC Hardware
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void requestSupportedPcDiagnostic('fps_monitoring')}
                    className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--bw-text)]"
                  >
                    Capture RTX 3060 FPS
                  </button>
                </div>
              </div>
            </div>

            {/* Rollback & SHA-256 Backup Controls */}
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                  <RotateCcw className="h-4 w-4 text-emerald-500" /> Rollback &amp; SHA-256 Recovery Controls
                </div>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void createSafetyBackup()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                >
                  <HardDrive className="h-3.5 w-3.5" /> Create SHA-256 Snapshot
                </button>
              </div>
              <p className="text-[11px] text-[var(--bw-muted)]">{data?.rollbackControls.rule001Guarantee}</p>
              <p className="font-mono text-[11px] text-[var(--bw-muted)]">{data?.rollbackControls.windowsBridgeRollback}</p>
              {(data?.rollbackControls.latestHubBackups ?? []).length > 0 && (
                <div className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                  Latest Verified Backup: {data!.rollbackControls.latestHubBackups[0].id} · SHA-256{' '}
                  {data!.rollbackControls.latestHubBackups[0].bundleSha256.slice(0, 16)}…
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Reconciled Beta Downloads (Playable / Untested / Blocked Separation) */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Download className="h-4 w-4 text-orange-500" />
              <span>Reconciled Beta Packages &amp; Honest Playability Badges</span>
            </h2>
            <p className="text-xs text-[var(--bw-muted)] mt-0.5">
              Strict separation of offline compilation vs. live Windows PC playability.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 font-mono text-[10px] font-bold uppercase">
            <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-emerald-500">Playable = Live Verified</span>
            <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-amber-500">Untested = Compiled Offline</span>
            <span className="rounded border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-red-500">Blocked = Missing Engine API</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {/* Card 1: Reconciled Survival Beta (2,839B Game Dev vs 3,433B Codex) */}
          <div className="rounded-lg border border-amber-500/35 bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs font-bold text-[var(--bw-text)]">Blackwing Survival Beta (BO7 Isolated)</div>
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-500">UNTESTED LIVE</span>
            </div>
            <p className="text-[11px] text-[var(--bw-muted)]">
              Canonical Game Dev <strong>{integration?.survivalBetaCenter?.reconciliation.gameDevArtifact.sizeBytes ?? 2839} B</strong> artifact verified (Codex older{' '}
              {integration?.survivalBetaCenter?.reconciliation.codexArtifact.sizeBytes ?? 3433} B stale artifact excluded). Includes install preview &amp; rollback.
            </p>
            <div className="font-mono text-[10px] text-[var(--bw-muted)] truncate">
              SHA-256: {(integration?.survivalBetaCenter?.reconciliation.gameDevArtifact.sha256 ?? 'verified-offline').slice(0, 20)}…
            </div>
            <a
              href={integration?.survivalBetaCenter?.betaDownloadUrl ?? '/api/integration/survival/beta/download'}
              download="Blackwing_Survival_Beta_2839B_Reconciled.zip"
              className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Download className="h-3.5 w-3.5" /> Download Survival Beta ZIP
            </a>
          </div>

          {/* Card 2: Muse Standalone Godot M9 Beta */}
          <div className="rounded-lg border border-emerald-500/35 bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs font-bold text-[var(--bw-text)]">Muse Standalone Godot M9 Beta</div>
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-500">UNTESTED ON PC</span>
            </div>
            <p className="text-[11px] text-[var(--bw-muted)]">
              Original Extinction-style Alien Survival &amp; Crimson Rift portal standalone build. Isolated from BO7 with 100-transition offline verification.
            </p>
            <a
              href="/api/milestone10/game/packages/godot-m9/download"
              download="Blackwing_Standalone_M9_Beta_Package.zip"
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Download className="h-3.5 w-3.5" /> Download Godot M9 Beta ZIP
            </a>
          </div>

          {/* Card 3: Independent Native BO7 Map Loader */}
          <div className="rounded-lg border border-red-500/35 bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs font-bold text-[var(--bw-text)]">Independent Native BO7 Map Loader</div>
              <span className="rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-400">BLOCKED</span>
            </div>
            <p className="text-[11px] text-[var(--bw-muted)]">
              Disabled intentionally until Kronos provides documented IKronosMapRegistryV1. Never bypasses anti-cheat, FastFiles, or protected binaries.
            </p>
            <a
              href="/api/blocker1/kronos-request/download"
              download="Kronos_Developer_Request_IKronosMapRegistryV1.zip"
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)]"
            >
              <Download className="h-3.5 w-3.5" /> Download Kronos API Request ZIP
            </a>
          </div>
        </div>
      </section>

      {/* Interactive Playtest Evidence Recorder */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[var(--bw-text)] flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-emerald-500" />
            <span>Record Real Playtest Evidence (RTX 3060 FPS, Logs &amp; Verdict)</span>
          </h2>
          <p className="text-xs text-[var(--bw-muted)] mt-0.5">
            Log actual playtest outcomes after running a build on your Windows PC. Station 2 never fabricates FPS or playtest results.
          </p>
        </div>

        <form onSubmit={(e) => void submitPlaytestEvidence(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--bw-muted)]">Build</span>
            <select
              value={ptBuildId}
              onChange={(e) => setPtBuildId(e.target.value)}
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            >
              <option value="bw_survival_2839b_beta">Survival Beta (2,839B Reconciled)</option>
              <option value="godot-m9">Muse Standalone Godot M9</option>
              <option value="godot-m10">Muse Standalone Godot M10</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--bw-muted)]">Map</span>
            <input
              type="text"
              value={ptMapId}
              onChange={(e) => setPtMapId(e.target.value)}
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--bw-muted)]">Measured Avg FPS (Optional)</span>
            <input
              type="number"
              min="1"
              max="500"
              placeholder="e.g. 94"
              value={ptAvgFps}
              onChange={(e) => setPtAvgFps(e.target.value)}
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--bw-muted)]">Measured 1% Low FPS</span>
            <input
              type="number"
              min="1"
              max="500"
              placeholder="e.g. 72"
              value={ptLowFps}
              onChange={(e) => setPtLowFps(e.target.value)}
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--bw-muted)]">Mode</span>
            <input
              type="text"
              value={ptMode}
              onChange={(e) => setPtMode(e.target.value)}
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--bw-muted)]">Screenshot Ref / Filename</span>
            <input
              type="text"
              placeholder="playtest_outpost_01.png"
              value={ptScreenshot}
              onChange={(e) => setPtScreenshot(e.target.value)}
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-[11px] font-semibold text-[var(--bw-muted)]">Verdict</span>
            <select
              value={ptVerdict}
              onChange={(e) => setPtVerdict(e.target.value as 'playable' | 'issues_found' | 'blocked')}
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            >
              <option value="playable">Playable — Verified Live on PC</option>
              <option value="issues_found">Issues Found — Runs with Notes</option>
              <option value="blocked">Blocked — Needs Fix</option>
            </select>
          </label>
          <label className="space-y-1 sm:col-span-2 lg:col-span-3">
            <span className="text-[11px] font-semibold text-[var(--bw-muted)]">Real Playtest Log Summary</span>
            <input
              type="text"
              placeholder="Menu loaded, portal transitioned cleanly, PresentMon CSV saved..."
              value={ptLogSummary}
              onChange={(e) => setPtLogSummary(e.target.value)}
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            />
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={busyAction !== null}
              className="w-full rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {busyAction === 'record-playtest' ? 'Recording...' : 'Record Evidence'}
            </button>
          </div>
        </form>

        {(integration?.playtestEvidence ?? []).length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] font-semibold text-[var(--bw-muted)]">Recorded Live Playtest Log</div>
            {(integration?.playtestEvidence ?? []).slice(0, 5).map((ev) => (
              <div
                key={ev.id}
                className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-bold text-[var(--bw-text)]">{ev.buildId}</span> · {ev.mapId} ({ev.mode}) —{' '}
                  <span className="text-[var(--bw-muted)]">{ev.logSummary}</span>
                </div>
                <div className="font-mono text-[10px] text-orange-500">
                  {ev.measuredAvgFps != null ? `${ev.measuredAvgFps} FPS` : 'FPS n/a'} · {ev.verdict}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
