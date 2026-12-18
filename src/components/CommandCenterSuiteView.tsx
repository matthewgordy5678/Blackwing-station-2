import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  HardDrive,
  Milestone,
  PackageCheck,
  Play,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Terminal,
  Zap,
} from 'lucide-react';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';
import type { DepartmentId } from '../types/blackwing';

type SuiteTab =
  | 'play'
  | 'connection-doctor'
  | 'roadmap-releases'
  | 'crash-perf'
  | 'usage-storage-recovery';

interface OneClickPlayEntry {
  mapId: string;
  name: string;
  mode: 'zombies' | 'extinction';
  sourceGame: string;
  playtestStatus: 'live_verified' | 'offline_verified' | 'in_progress' | 'blocked';
  pcBridgeConnected: boolean;
  kronusStatus: string;
  canLaunchNow: boolean;
  blockedReasons: string[];
  installPathTarget: string;
  lastVerifiedBuildVersion: string | null;
}

interface ConnectionDoctorReport {
  runId: string;
  ranAt: string;
  triggeredBy: string;
  endpointsVerified: number;
  endpointsTotal: number;
  agentsConnectedVerified: number;
  agentsTotal: number;
  buttonsWiredCount: number;
  buttonsTotal: number;
  endpoints: Array<{
    id: string;
    label: string;
    method: string;
    path: string;
    status: string;
    httpStatus: number | null;
    latencyMs: number;
    detail: string;
  }>;
  buttons: Array<{
    id: string;
    label: string;
    department: string;
    endpoint: string;
    status: string;
    detail: string;
  }>;
  honestSummary: string;
}

interface RoadmapMilestone {
  id: string;
  phase: string;
  title: string;
  status: 'completed' | 'in_progress' | 'blocked';
  progressPct: number;
  dependencies: string[];
  coordinationOwners: string[];
  evidenceNote: string;
}

interface ReleasePackageRecord {
  id: string;
  category: 'map' | 'weapon' | 'character' | 'diagnostic';
  channel?: 'stable' | 'beta' | 'experimental' | 'diagnostic';
  name: string;
  version: string;
  packageHash?: string;
  verificationState: 'live_verified_release' | 'staged_offline_only' | 'in_development';
  installReady: boolean;
  rule001Compliant: boolean;
  compatibilityRequirements?: string;
  releaseNotes?: string;
  knownIssues?: string[];
  rollbackPackageRef?: string | null;
  testSummary: string;
  installSteps: string[];
  blockedReason: string | null;
}

interface CrashDiagnosis {
  id: string;
  title: string;
  signature: string;
  severity: string;
  rootCause: string;
  recommendedFix: string;
  assignedAgentName: string;
  status: string;
  createdAt: string;
}

interface PerfProfile {
  mapId: string;
  mapName: string;
  mode: 'zombies' | 'extinction';
  targetFpsFloor: number;
  targetFpsIdeal: number;
  vramBudgetGb: number;
  lodBias: string;
  drawCallCap: number;
  measuredFps: number | null;
  measuredFrameTimeMs: number | null;
  measuredVramGb: number | null;
  telemetryState: 'live_measured' | 'awaiting_pc_telemetry';
}

interface PcServiceItem {
  serviceId: string;
  name: string;
  autoRestartSupported: boolean;
  recoveryMechanism: string;
  liveStatus: string;
  lastHeartbeatAt: string | null;
  detail: string;
}

interface RoutineAutoApprovalRules {
  enabled: boolean;
  allowReadOnlyDiagnostics: boolean;
  allowRoutineStateSync: boolean;
  allowSafeCacheVerification: boolean;
  allowNonDestructiveBackups: boolean;
}

interface SuiteOverviewPayload {
  generatedAt: string;
  oneClickPlay: OneClickPlayEntry[];
  performanceProfiles: PerfProfile[];
  releases: ReleasePackageRecord[];
  roadmap: RoadmapMilestone[];
  pcServices: PcServiceItem[];
  crashDiagnoses: CrashDiagnosis[];
  lastConnectionDoctorReport: ConnectionDoctorReport | null;
  routineAutoApproval: RoutineAutoApprovalRules;
  usageManager: {
    zeroSpendLocked: boolean;
    ollamaExcludedFromDev: boolean;
    lastRedistributionAt: string | null;
    lastRedistributionNote: string | null;
    totalRegisteredAgents: number;
    rateLimitedCount: number;
  };
  pcHardware: {
    connected: boolean;
    bridgeHost: string | null;
    lastHeartbeatAt: string | null;
    telemetry: {
      cpuPct: number | null;
      gpuPct: number | null;
      vramUsedGb: number | null;
      vramTotalGb: number | null;
      ramUsedGb: number | null;
      ramTotalGb: number | null;
      diskFreeGb: number | null;
    } | null;
    liveBuildLogs: Array<{ id: string; timestamp: string; level: string; line: string }>;
  };
  coordination: {
    museLane: string;
    kiloLane: string;
    nonConflictingFileLocksActive: boolean;
  };
}

interface CommandCenterSuiteViewProps {
  onNavigateDepartment: (dept: DepartmentId) => void;
}

export const CommandCenterSuiteView: React.FC<CommandCenterSuiteViewProps> = ({
  onNavigateDepartment,
}) => {
  const [activeTab, setActiveTab] = useState<SuiteTab>('play');
  const [overview, setOverview] = useState<SuiteOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Crash Doctor input state
  const [crashTitle, setCrashTitle] = useState('');
  const [crashMapId, setCrashMapId] = useState('mustafar');
  const [crashLogText, setCrashLogText] = useState('');

  // Release Center category filter
  const [releaseFilter, setReleaseFilter] = useState<'all' | 'map' | 'weapon' | 'character'>('all');

  const loadOverview = useCallback(async () => {
    try {
      const res = await station2Fetch('/api/command-center/suite/overview', {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const json = (await res.json()) as SuiteOverviewPayload & { ok?: boolean };
      if (json.ok) setOverview(json);
    } catch {
      // Keep last loaded state
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleOneClickLaunch(mapId: string) {
    setBusyAction(`launch-${mapId}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/suite/one-click-play/launch', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ mapId }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
        blockedReasons?: string[];
      };
      if (!res.ok || !json.ok) {
        const extra = Array.isArray(json.blockedReasons) ? ` (${json.blockedReasons.join('; ')})` : '';
        setErrorMsg(`${json.error ?? 'Launch blocked.'}${extra}`);
      } else {
        setNotice(json.message ?? 'Kronus launch request queued for Owner execution.');
        await loadOverview();
      }
    } catch {
      setErrorMsg('Could not reach One-Click Play launch endpoint.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunConnectionDoctor() {
    setBusyAction('connection-doctor');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/suite/connection-doctor/run', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        report?: ConnectionDoctorReport;
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Sign in as Owner or Editor to run Connection Doctor sweep.');
      } else {
        setNotice(json.report?.honestSummary ?? 'Connection Doctor verification complete.');
        await loadOverview();
      }
    } catch {
      setErrorMsg('Connection Doctor failed to reach backend.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDiagnoseCrash(e: React.FormEvent) {
    e.preventDefault();
    if (crashLogText.trim().length < 6) return;
    setBusyAction('crash-doctor');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/suite/crash-doctor/diagnose', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: crashTitle.trim() || undefined,
          mapId: crashMapId,
          logText: crashLogText.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        diagnosis?: CrashDiagnosis;
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Sign in as Owner or Editor to run Crash Doctor diagnosis.');
      } else {
        setNotice(
          `Diagnosed ${json.diagnosis?.signature ?? 'fault'} and assigned repair job to ${json.diagnosis?.assignedAgentName ?? 'authorized agent'}.`,
        );
        setCrashTitle('');
        setCrashLogText('');
        await loadOverview();
      }
    } catch {
      setErrorMsg('Crash Doctor could not reach backend.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRedistributeUsage() {
    setBusyAction('usage-redistribute');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/suite/usage/redistribute', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        details?: string[];
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Sign in as Owner or Editor to redistribute AI tasks.');
      } else {
        setNotice((json.details ?? ['AI Usage Manager check complete ($0 spend locked).']).join(' '));
        await loadOverview();
      }
    } catch {
      setErrorMsg('Could not reach AI Usage Manager endpoint.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRoutineApprovalToggle(
    key: keyof RoutineAutoApprovalRules,
    value: boolean,
  ) {
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/suite/routine-approvals', {
        method: 'PATCH',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ [key]: value }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Sign in as Owner or Editor to update routine auto-approval rules.');
      } else {
        await loadOverview();
      }
    } catch {
      setErrorMsg('Could not update routine approval policy.');
    }
  }

  const tabs: Array<{ id: SuiteTab; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'play', label: 'One-Click Play', Icon: Play },
    { id: 'connection-doctor', label: 'Connection Doctor', Icon: Activity },
    { id: 'roadmap-releases', label: 'Roadmap & Releases', Icon: Milestone },
    { id: 'crash-perf', label: 'Crash Doctor & Perf', Icon: Stethoscope },
    { id: 'usage-storage-recovery', label: 'Usage, Storage & PC Recovery', Icon: Server },
  ];

  const releases = (overview?.releases ?? []).filter(
    (r) => releaseFilter === 'all' || r.category === releaseFilter,
  );

  return (
    <section
      aria-label="Centralized Autonomous Operations Suite"
      className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-display text-lg font-bold text-[var(--bw-text)]">
            Autonomous Operations &amp; Gaming Suite
          </h3>
          <p className="text-xs text-[var(--bw-muted)]">
            Real PC/Nexus backend integration across One-Click Play, Connection Doctor, Roadmap, Releases, Crash Doctor, Performance Profiles, Usage Redistribution, and Auto-Recovery.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] self-start sm:self-auto whitespace-nowrap"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh Suite</span>
        </button>
      </div>

      {/* Segmented Tab Bar */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--bw-border)] pb-3">
        {tabs.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                active
                  ? 'bg-red-600 text-white'
                  : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {notice && (
        <div role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {loading && !overview ? (
        <div className="py-6 text-xs text-[var(--bw-muted)] font-mono">
          Loading live Station 2 Operations Suite...
        </div>
      ) : null}

      {/* TAB 1: ONE-CLICK PLAY (KRONUS VERIFIED MAPS & EXTINCTION) */}
      {activeTab === 'play' && overview && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--bw-muted)]">
            <span>
              PC Bridge:{' '}
              <strong className={overview.pcHardware.connected ? 'text-emerald-500' : 'text-amber-500'}>
                {overview.pcHardware.connected ? 'ONLINE' : 'OFFLINE (Awaiting Local PC Bridge)'}
              </strong>
              {' · '}
              One-Click Play only unlocks for maps with live private-match gameplay verification and active Kronus bridge.
            </span>
            <button
              type="button"
              onClick={() => onNavigateDepartment('playtest')}
              className="font-semibold text-red-500 hover:underline whitespace-nowrap"
            >
              Record Live Playtest Evidence →
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--bw-border)] text-[var(--bw-muted)]">
                  <th className="py-2 pr-3 font-semibold">Map</th>
                  <th className="py-2 pr-3 font-semibold">Mode</th>
                  <th className="py-2 pr-3 font-semibold">Verification Status</th>
                  <th className="py-2 pr-3 font-semibold">Prerequisites</th>
                  <th className="py-2 text-right font-semibold">Kronus Launch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bw-border)]">
                {overview.oneClickPlay.map((entry) => (
                  <tr key={entry.mapId}>
                    <td className="py-2.5 pr-3 font-semibold text-[var(--bw-text)] whitespace-nowrap">
                      {entry.name}
                    </td>
                    <td className="py-2.5 pr-3 text-[var(--bw-muted)] capitalize whitespace-nowrap">
                      {entry.mode} · {entry.sourceGame}
                    </td>
                    <td className="py-2.5 pr-3 font-mono whitespace-nowrap">
                      <span
                        className={
                          entry.playtestStatus === 'live_verified'
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : 'text-amber-600 dark:text-amber-400'
                        }
                      >
                        {entry.playtestStatus}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-[11px] text-[var(--bw-muted)] max-w-md">
                      {entry.canLaunchNow
                        ? `Ready in ${entry.installPathTarget}`
                        : entry.blockedReasons[0] ?? 'Awaiting verification'}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={!entry.canLaunchNow || busyAction === `launch-${entry.mapId}`}
                        onClick={() => void handleOneClickLaunch(entry.mapId)}
                        title={entry.canLaunchNow ? `Launch ${entry.name} via Kronus` : entry.blockedReasons.join(' | ')}
                        className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                          entry.canLaunchNow
                            ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                            : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] cursor-not-allowed opacity-70'
                        }`}
                      >
                        <Play className="h-3 w-3" />
                        <span>{entry.canLaunchNow ? 'One-Click Play' : 'Locked'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: CONNECTION DOCTOR (ENDPOINTS, AGENTS & BUTTONS) */}
      {activeTab === 'connection-doctor' && overview && (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-[var(--bw-muted)]">
              Actively probes live Station 2 backend endpoints, checks verified AI agent heartbeats, and audits every functional button binding.
            </div>
            <button
              type="button"
              disabled={busyAction === 'connection-doctor'}
              onClick={() => void handleRunConnectionDoctor()}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60 whitespace-nowrap self-start sm:self-auto"
            >
              <Activity className="h-3.5 w-3.5" />
              <span>
                {busyAction === 'connection-doctor'
                  ? 'Verifying Endpoints...'
                  : 'Run Connection Doctor Sweep'}
              </span>
            </button>
          </div>

          {overview.lastConnectionDoctorReport ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs font-mono tabular-nums">
                <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
                  <div className="text-[var(--bw-muted)] font-sans">Backend Endpoints Verified</div>
                  <div className="mt-1 text-xl font-bold text-emerald-600 dark:text-emerald-400">
                    {overview.lastConnectionDoctorReport.endpointsVerified}/
                    {overview.lastConnectionDoctorReport.endpointsTotal}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
                  <div className="text-[var(--bw-muted)] font-sans">Live Verified AI Agents</div>
                  <div className="mt-1 text-xl font-bold text-[var(--bw-text)]">
                    {overview.lastConnectionDoctorReport.agentsConnectedVerified}/
                    {overview.lastConnectionDoctorReport.agentsTotal}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
                  <div className="text-[var(--bw-muted)] font-sans">Functional Buttons Wired</div>
                  <div className="mt-1 text-xl font-bold text-sky-600 dark:text-sky-400">
                    {overview.lastConnectionDoctorReport.buttonsWiredCount}/
                    {overview.lastConnectionDoctorReport.buttonsTotal}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--bw-border)] text-[var(--bw-muted)]">
                      <th className="py-2 pr-3 font-semibold">Endpoint</th>
                      <th className="py-2 pr-3 font-semibold">Route</th>
                      <th className="py-2 pr-3 font-semibold">HTTP</th>
                      <th className="py-2 text-right font-semibold">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--bw-border)] font-mono tabular-nums">
                    {overview.lastConnectionDoctorReport.endpoints.map((ep) => (
                      <tr key={ep.id}>
                        <td className="py-2 pr-3 font-sans font-medium text-[var(--bw-text)]">{ep.label}</td>
                        <td className="py-2 pr-3 text-[var(--bw-muted)]">{ep.path}</td>
                        <td
                          className={`py-2 pr-3 font-semibold ${
                            ep.status === 'verified' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
                          }`}
                        >
                          {ep.httpStatus ?? 'ERR'}
                        </td>
                        <td className="py-2 text-right text-[var(--bw-muted)]">{ep.latencyMs}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--bw-border)] text-[var(--bw-muted)]">
                      <th className="py-2 pr-3 font-semibold">Functional Button</th>
                      <th className="py-2 pr-3 font-semibold">Backend Route</th>
                      <th className="py-2 font-semibold">Wiring Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--bw-border)]">
                    {overview.lastConnectionDoctorReport.buttons.map((btn) => (
                      <tr key={btn.id}>
                        <td className="py-2 pr-3 font-medium text-[var(--bw-text)]">{btn.label}</td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-[var(--bw-muted)]">{btn.endpoint}</td>
                        <td className="py-2 text-[11px]">
                          <span
                            className={
                              btn.status === 'wired_live'
                                ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                : 'font-semibold text-amber-600 dark:text-amber-400'
                            }
                          >
                            {btn.status === 'wired_live' ? 'Wired Live' : 'Wired · Requires PC Bridge'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 text-xs text-[var(--bw-muted)]">
              No Connection Doctor sweep recorded yet. Click <strong>Run Connection Doctor Sweep</strong> to verify every Station 2 endpoint, AI connection, and button right now.
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DEVELOPMENT ROADMAP & RELEASE CENTER */}
      {activeTab === 'roadmap-releases' && overview && (
        <div className="space-y-6">
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-[var(--bw-text)] flex items-center gap-1.5">
              <Milestone className="h-4 w-4 text-red-500" />
              Development Roadmap (Computed from Live Blockers &amp; Map Readiness)
            </h4>
            <div className="divide-y divide-[var(--bw-border)] border-t border-b border-[var(--bw-border)]">
              {overview.roadmap.map((ms) => (
                <div key={ms.id} className="py-3 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-[var(--bw-text)]">
                      {ms.phase} · {ms.title}
                    </div>
                    <div className="text-[var(--bw-muted)]">{ms.evidenceNote}</div>
                    <div className="text-[11px] text-[var(--bw-muted)]">
                      Owners: {ms.coordinationOwners.join(', ')}
                      {ms.dependencies.length > 0 ? ` · Depends on: ${ms.dependencies.join(', ')}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                    <span
                      className={
                        ms.status === 'completed'
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : ms.status === 'blocked'
                            ? 'text-red-500 font-semibold'
                            : 'text-amber-600 dark:text-amber-400 font-semibold'
                      }
                    >
                      {ms.status}
                    </span>
                    <span className="font-bold text-[var(--bw-text)] w-10 text-right">
                      {ms.progressPct}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[var(--bw-text)] flex items-center gap-1.5">
                <PackageCheck className="h-4 w-4 text-emerald-500" />
                Release Center (Maps, Weapons &amp; Characters)
              </h4>
              <div className="flex items-center gap-1">
                {(['all', 'map', 'weapon', 'character'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setReleaseFilter(cat)}
                    className={`rounded px-2.5 py-1 text-xs font-semibold capitalize transition ${
                      releaseFilter === cat
                        ? 'bg-red-600 text-white'
                        : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-text)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[var(--bw-border)] border-t border-b border-[var(--bw-border)] text-xs">
              {releases.map((pkg) => (
                <div key={pkg.id} className="py-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-[var(--bw-text)]">
                      {pkg.name}{' '}
                      <span className="font-mono text-[11px] text-[var(--bw-muted)]">{pkg.version}</span>
                      {pkg.channel && (
                        <span className="ml-2 font-mono text-[10px] uppercase text-sky-600 dark:text-sky-400">
                          [{pkg.channel}]
                        </span>
                      )}
                    </div>
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        pkg.installReady
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {pkg.installReady ? 'VERIFIED RELEASE' : 'STAGED — AWAITING LIVE PLAYTEST'}
                    </span>
                  </div>
                  <p className="text-[var(--bw-muted)]">{pkg.testSummary}</p>
                  {pkg.packageHash && (
                    <p className="font-mono text-[10px] text-[var(--bw-muted)]">
                      Hash: {pkg.packageHash}
                      {pkg.rollbackPackageRef ? ` · Rollback: ${pkg.rollbackPackageRef}` : ''}
                    </p>
                  )}
                  {pkg.knownIssues && pkg.knownIssues.length > 0 && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      Known Issues: {pkg.knownIssues.join(' · ')}
                    </p>
                  )}
                  <p className="text-[11px] text-[var(--bw-muted)]">
                    Install Steps: {pkg.installSteps.join(' → ')}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CRASH DOCTOR & PERFORMANCE OPTIMIZER */}
      {activeTab === 'crash-perf' && overview && (
        <div className="space-y-6">
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-[var(--bw-text)] flex items-center gap-1.5">
              <Stethoscope className="h-4 w-4 text-red-500" />
              Crash Doctor (Automated Diagnosis, Repair Assignment &amp; Regression Guard)
            </h4>
            <form onSubmit={(e) => void handleDiagnoseCrash(e)} className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={crashTitle}
                  onChange={(e) => setCrashTitle(e.target.value)}
                  placeholder="Optional crash label (e.g., Mustafar FastFile pointer error)"
                  className="h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 text-xs text-[var(--bw-text)]"
                />
                <select
                  aria-label="Affected map"
                  value={crashMapId}
                  onChange={(e) => setCrashMapId(e.target.value)}
                  className="h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 text-xs text-[var(--bw-text)]"
                >
                  {overview.oneClickPlay.map((m) => (
                    <option key={m.mapId} value={m.mapId}>
                      {m.name} ({m.mode})
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={3}
                value={crashLogText}
                onChange={(e) => setCrashLogText(e.target.value)}
                placeholder="Paste real BO7 linker, Havok, GSC, VRAM, or runtime crash log text to diagnose and auto-assign repair..."
                className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 font-mono text-xs text-[var(--bw-text)]"
              />
              <button
                type="submit"
                disabled={busyAction === 'crash-doctor' || crashLogText.trim().length < 6}
                className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
              >
                <Stethoscope className="h-3.5 w-3.5" />
                <span>{busyAction === 'crash-doctor' ? 'Diagnosing...' : 'Diagnose & Assign Repair'}</span>
              </button>
            </form>

            {overview.crashDiagnoses.length > 0 && (
              <div className="divide-y divide-[var(--bw-border)] border-t border-b border-[var(--bw-border)] text-xs">
                {overview.crashDiagnoses.slice(0, 6).map((c) => (
                  <div key={c.id} className="py-2.5 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--bw-text)]">{c.title}</span>
                      <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
                        {c.signature} · Assigned: {c.assignedAgentName}
                      </span>
                    </div>
                    <p className="text-[var(--bw-muted)]">Root Cause: {c.rootCause}</p>
                    <p className="text-[var(--bw-text-secondary)]">Fix: {c.recommendedFix}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-bold text-[var(--bw-text)] flex items-center gap-1.5">
              <Cpu className="h-4 w-4 text-sky-500" />
              Performance Optimizer (RTX 3060 12GB Map Profiles · Zero Simulated FPS)
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--bw-border)] text-[var(--bw-muted)]">
                    <th className="py-2 pr-3 font-semibold">Map</th>
                    <th className="py-2 pr-3 font-semibold">Profile Target</th>
                    <th className="py-2 pr-3 font-semibold">VRAM Cap</th>
                    <th className="py-2 pr-3 font-semibold">LOD / Culling</th>
                    <th className="py-2 text-right font-semibold">Measured Telemetry</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bw-border)] font-mono tabular-nums">
                  {overview.performanceProfiles.map((p) => (
                    <tr key={p.mapId}>
                      <td className="py-2 pr-3 font-sans font-semibold text-[var(--bw-text)] whitespace-nowrap">
                        {p.mapName}
                      </td>
                      <td className="py-2 pr-3 text-[var(--bw-muted)] whitespace-nowrap">
                        {p.targetFpsFloor}–{p.targetFpsIdeal} FPS
                      </td>
                      <td className="py-2 pr-3 text-[var(--bw-muted)] whitespace-nowrap">{p.vramBudgetGb} GB</td>
                      <td className="py-2 pr-3 font-sans text-[11px] text-[var(--bw-muted)]">{p.lodBias}</td>
                      <td className="py-2 text-right whitespace-nowrap">
                        {p.measuredFps !== null ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            {p.measuredFps} FPS ({p.measuredFrameTimeMs}ms)
                          </span>
                        ) : (
                          <span className="font-sans text-[11px] text-[var(--bw-muted)]">
                            Awaiting PC telemetry
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: AI USAGE MANAGER, ROUTINE APPROVALS, STORAGE, LIVE COMPILER & PC RECOVERY */}
      {activeTab === 'usage-storage-recovery' && overview && (
        <div className="space-y-6 text-xs">
          {/* AI Usage Manager */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--bw-border)] pb-4">
            <div className="space-y-1">
              <div className="font-bold text-sm text-[var(--bw-text)] flex items-center gap-1.5">
                <Zap className="h-4 w-4 text-amber-500" />
                AI Usage Manager ($0 Spend Redistribution)
              </div>
              <p className="text-[var(--bw-muted)]">
                Registered agents: <strong className="font-mono text-[var(--bw-text)]">{overview.usageManager.totalRegisteredAgents}</strong>
                {' · '}
                Currently rate-limited: <strong className="font-mono text-[var(--bw-text)]">{overview.usageManager.rateLimitedCount}</strong>
                {' · '}
                Ollama excluded from dev assignments.
              </p>
              {overview.usageManager.lastRedistributionNote && (
                <p className="text-[11px] text-[var(--bw-text-secondary)]">
                  Last check: {overview.usageManager.lastRedistributionNote}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={busyAction === 'usage-redistribute'}
              onClick={() => void handleRedistributeUsage()}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60 whitespace-nowrap self-start sm:self-auto"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'usage-redistribute' ? 'animate-spin' : ''}`} />
              <span>Redistribute Limited Tasks ($0)</span>
            </button>
          </div>

          {/* Routine Auto-Approval Rules */}
          <div className="space-y-2.5 border-b border-[var(--bw-border)] pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm text-[var(--bw-text)] flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                Routine Auto-Approval Policy (Owner-Only Actions Stay Locked)
              </div>
              <button
                type="button"
                onClick={() => onNavigateDepartment('settings')}
                className="font-semibold text-red-500 hover:underline"
              >
                Open Full Approval Center →
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(
                [
                  ['allowReadOnlyDiagnostics', 'Auto-approve read-only diagnostics & health probes'],
                  ['allowRoutineStateSync', 'Auto-approve routine Nexus & map state sync'],
                  ['allowSafeCacheVerification', 'Auto-approve safe cache & checksum checks'],
                  ['allowNonDestructiveBackups', 'Auto-approve non-destructive version backups'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 cursor-pointer"
                >
                  <span className="text-[var(--bw-text)]">{label}</span>
                  <input
                    type="checkbox"
                    checked={overview.routineAutoApproval[key]}
                    onChange={(e) => void handleRoutineApprovalToggle(key, e.target.checked)}
                    className="h-4 w-4 accent-red-600 shrink-0"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* PC Service Auto-Recovery & Storage / Version Links */}
          <div className="space-y-3 border-b border-[var(--bw-border)] pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm text-[var(--bw-text)] flex items-center gap-1.5">
                <Server className="h-4 w-4 text-sky-500" />
                PC Restart Automatic Service Recovery &amp; Live Compiler Monitor
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateDepartment('downloads')}
                  className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                >
                  <HardDrive className="h-3.5 w-3.5" />
                  Storage &amp; Drive Archive →
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateDepartment('remote')}
                  className="inline-flex items-center gap-1 font-semibold text-red-500 hover:underline"
                >
                  <Terminal className="h-3.5 w-3.5" />
                  Live Compiler &amp; PC Bridge →
                </button>
              </div>
            </div>

            <div className="divide-y divide-[var(--bw-border)] border-t border-b border-[var(--bw-border)]">
              {overview.pcServices.map((svc) => (
                <div key={svc.serviceId} className="py-2.5 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="font-semibold text-[var(--bw-text)]">{svc.name}</div>
                    <div className="text-[11px] text-[var(--bw-muted)]">{svc.recoveryMechanism}</div>
                    <div className="text-[11px] text-[var(--bw-text-secondary)]">{svc.detail}</div>
                  </div>
                  <div className="font-mono text-[11px] shrink-0">
                    <span
                      className={
                        svc.liveStatus === 'online_verified'
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : 'text-amber-600 dark:text-amber-400 font-semibold'
                      }
                    >
                      {svc.liveStatus === 'online_verified' ? 'ONLINE VERIFIED' : 'AWAITING PC BRIDGE'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Live Compiler Logs Snapshot */}
          <div className="space-y-2">
            <div className="font-semibold text-[var(--bw-text)] flex items-center justify-between">
              <span>Live Compiler Log Stream ({overview.pcHardware.liveBuildLogs.length} lines)</span>
              <span className="font-mono text-[11px] text-[var(--bw-muted)]">
                {overview.pcHardware.connected
                  ? `Host: ${overview.pcHardware.bridgeHost ?? 'local-pc'}`
                  : 'No live PC build active (honest empty log)'}
              </span>
            </div>
            {overview.pcHardware.liveBuildLogs.length > 0 ? (
              <pre className="max-h-40 overflow-y-auto rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 font-mono text-[11px] text-[var(--bw-text-secondary)]">
                {overview.pcHardware.liveBuildLogs
                  .map((l) => `[${l.timestamp.slice(11, 19)}] [${l.level}] ${l.line}`)
                  .join('\n')}
              </pre>
            ) : (
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 text-[11px] text-[var(--bw-muted)] flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-500 shrink-0" />
                <span>
                  Awaiting genuine PC compiler output via outbound Nexus Bridge. Station 2 never displays fabricated build logs.
                </span>
              </div>
            )}
          </div>

          {/* Muse & Kilo Coordination Status */}
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--bw-muted)]">
            <span className="flex items-center gap-1.5 text-[var(--bw-text)] font-medium">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              Muse &amp; Kilo Coordination Guard Active
            </span>
            <span>
              {overview.coordination.museLane} · {overview.coordination.kiloLane}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
