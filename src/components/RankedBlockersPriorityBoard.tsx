import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  Download,
  Flame,
  Play,
  Rocket,
  Send,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { BlockerStatus, DepartmentId, WorkspaceState } from '../types/blackwing';
import { station2Fetch } from '../services/station2Session';

export interface RankedBlockerSpec {
  rank: number;
  linkedId: string;
  blocker: string;
  prevents: string;
  statusLabel: string;
  severity: 'critical' | 'candidate' | 'testing';
  candidateSolution?: boolean;
  topPriorityNumber?: 1 | 2 | 3;
  targetDepartment: DepartmentId;
  recommendedAgents: string[];
  dispatchPrompt: string;
}

export const RANKED_BLACKWING_BLOCKERS: RankedBlockerSpec[] = [
  {
    rank: 1,
    linkedId: 'blk-01-native-world',
    blocker: 'Independent native map loading',
    prevents: 'Loading custom maps without stock host maps',
    statusLabel: 'Unresolved',
    severity: 'critical',
    topPriorityNumber: 1,
    targetDepartment: 'compiler',
    recommendedAgents: ['bw-muse', 'bw-codex'],
    dispatchPrompt:
      'Priority #1: Eliminate host-map dependency (zm_sat_firefly) so an independent original Blackwing map loads natively in BO7 Kronos.',
  },
  {
    rank: 2,
    linkedId: 'blk-03-compiler-integration',
    blocker: 'Native world compiler',
    prevents: 'Complete geometry, collision, navigation and world streaming',
    statusLabel: 'Unresolved',
    severity: 'critical',
    topPriorityNumber: 2,
    targetDepartment: 'compiler',
    recommendedAgents: ['bw-muse', 'bw-codex', 'agent-claude-code'],
    dispatchPrompt:
      'Priority #2: Finish the native BO7 world compiler pipeline covering geometry, Havok collision tiles, navmesh serialization, and world streaming.',
  },
  {
    rank: 3,
    linkedId: 'blk-02-codex5-clearance',
    blocker: 'Ghosts conversion clearance',
    prevents: 'Closing the outstanding security and compatibility reviews',
    statusLabel: 'HOLD',
    severity: 'critical',
    targetDepartment: 'extinction',
    recommendedAgents: ['bw-codex', 'bw-anti'],
    dispatchPrompt:
      'Complete independent security and compatibility verification artifacts for Ghosts IW6 extraction clearance without bypassing review gates.',
  },
  {
    rank: 4,
    linkedId: 'blk-10-materials',
    blocker: 'Transparent materials',
    prevents: 'Correct glass, foliage, water and decals',
    statusLabel: 'Probe designed',
    severity: 'candidate',
    candidateSolution: true,
    targetDepartment: 'compiler',
    recommendedAgents: ['bw-muse', 'bw-codex'],
    dispatchPrompt:
      'Integrate and verify the transparent materials probe for glass, foliage, water, and decals in the native BO7 material compiler.',
  },
  {
    rank: 5,
    linkedId: 'blk-09-mustafar-crash',
    blocker: 'Compiler storage',
    prevents: 'Completing large builds without exhausting disk space',
    statusLabel: 'Cache prototype ready',
    severity: 'candidate',
    candidateSolution: true,
    targetDepartment: 'doctor',
    recommendedAgents: ['agent-kilo', 'bw-codex'],
    dispatchPrompt:
      'Integrate the compiler storage cache prototype and incremental build pruning so large map builds complete safely within disk headroom.',
  },
  {
    rank: 6,
    linkedId: 'blk-05-havok-physics',
    blocker: 'Map switching',
    prevents: 'Changing maps without restarting BO7',
    statusLabel: 'Prototype ready',
    severity: 'candidate',
    candidateSolution: true,
    targetDepartment: 'maps',
    recommendedAgents: ['bw-muse', 'agent-kilo'],
    dispatchPrompt:
      'Integrate the map-switching prototype into the Blackwing BO7 menu/loader so custom maps switch cleanly without restarting BO7.',
  },
  {
    rank: 7,
    linkedId: 'blk-06-navmesh',
    blocker: 'Gameplay integration',
    prevents: 'Reliable enemies, rounds, objectives, progression and co-op',
    statusLabel: 'In development',
    severity: 'candidate',
    targetDepartment: 'extinction',
    recommendedAgents: ['agent-kilo', 'bw-codex'],
    dispatchPrompt:
      'Advance Zombies and Extinction gameplay integration: enemies, rounds, objectives, Teeth/classes/Relics progression, and co-op stability.',
  },
  {
    rank: 8,
    linkedId: 'blk-08-fps-perf',
    blocker: 'FPS optimization',
    prevents: 'Stable 60–120 FPS on your RTX 3060',
    statusLabel: 'Benchmark prototype ready',
    severity: 'candidate',
    candidateSolution: true,
    targetDepartment: 'playtest',
    recommendedAgents: ['bw-codex', 'bw-muse'],
    dispatchPrompt:
      'Run and integrate the RTX 3060 FPS benchmark prototype: LOD generation, draw-call batching, and VRAM budget tuning for 60–120 FPS.',
  },
  {
    rank: 9,
    linkedId: 'blk-07-live-gameplay',
    blocker: 'Live gameplay verification',
    prevents: 'Certifying maps as genuinely playable',
    statusLabel: 'Testing required',
    severity: 'testing',
    targetDepartment: 'playtest',
    recommendedAgents: ['bw-muse', 'agent-kilo'],
    dispatchPrompt:
      'Prepare preflight checks and 14-point private-match verification checklist to certify our first independent original map as genuinely playable.',
  },
  {
    rank: 10,
    linkedId: 'blk-11-agent-provisioning',
    blocker: 'AI workforce connectivity',
    prevents: 'Getting all 30 Codex agents working continuously',
    statusLabel: 'Audit requested',
    severity: 'candidate',
    candidateSolution: true,
    topPriorityNumber: 3,
    targetDepartment: 'ai',
    recommendedAgents: ['bw-muse', 'agent-kilo', 'cloud-openai'],
    dispatchPrompt:
      'Priority #3: Complete the AI workforce connectivity audit and bring all available Codex 1–30, Claude, Antigravity, Muse, Kilo, and T3 agents online continuously.',
  },
  {
    rank: 11,
    linkedId: 'blk-04-nexus-auth',
    blocker: 'Hub connectivity',
    prevents: 'Reliable PC, mobile and agent synchronization',
    statusLabel: 'Partially working',
    severity: 'candidate',
    targetDepartment: 'remote',
    recommendedAgents: ['bw-muse', 'agent-kilo'],
    dispatchPrompt:
      'Verify reliable PC Bridge, mobile PWA, and Nexus agent synchronization across Station 2 without manual copy-paste.',
  },
  {
    rank: 12,
    linkedId: 'blk-12-google-ai-bridge',
    blocker: 'Hub automatic deployment',
    prevents: 'Eliminating manual Publish clicks',
    statusLabel: 'Activation unverified',
    severity: 'candidate',
    targetDepartment: 'remote',
    recommendedAgents: ['bw-muse', 'agent-kilo'],
    dispatchPrompt:
      'Verify GitHub CI/CD automatic deployment and independent Windows PC hub hosting so approved Station 2 updates ship without manual Publish clicks.',
  },
];

const TOP_PRIORITIES = [
  {
    num: 1,
    title: 'Eliminate host-map dependency',
    detail: 'Boot standalone custom maps without relying on stock host maps underneath.',
    targetDepartment: 'compiler' as DepartmentId,
    rank: 1,
  },
  {
    num: 2,
    title: 'Finish the native world compiler',
    detail: 'Complete geometry, Havok collision, navmesh serialization, and world streaming.',
    targetDepartment: 'compiler' as DepartmentId,
    rank: 2,
  },
  {
    num: 3,
    title: 'Get all available agents working on implementation',
    detail: 'Audit connectivity across all 30 Codex identities plus Muse, Kilo, Claude, and Antigravity.',
    targetDepartment: 'ai' as DepartmentId,
    rank: 10,
  },
];

interface RankedBlockersPriorityBoardProps {
  state: WorkspaceState;
  onNavigateDepartment: (dept: DepartmentId) => void;
  onUpdateBlockerStatus?: (blockerId: string, status: BlockerStatus) => void;
}

export const RankedBlockersPriorityBoard: React.FC<RankedBlockersPriorityBoardProps> = ({
  state,
  onNavigateDepartment,
  onUpdateBlockerStatus,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'top3' | 'critical' | 'candidate'>('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [milestoneChecks, setMilestoneChecks] = useState<{
    ranAt: string;
    passedCount: number;
    warningsCount: number;
    summary: string;
  } | null>(null);

  const visibleRows = useMemo(() => {
    return RANKED_BLACKWING_BLOCKERS.filter((item) => {
      if (filterMode === 'top3') return Boolean(item.topPriorityNumber);
      if (filterMode === 'critical') return item.severity === 'critical' || item.severity === 'testing';
      if (filterMode === 'candidate') return Boolean(item.candidateSolution);
      return true;
    });
  }, [filterMode]);

  const workspaceBlockerById = useMemo(
    () => new Map(state.blockers.map((b) => [b.id, b])),
    [state.blockers],
  );

  async function dispatchBlockerToAi(item: RankedBlockerSpec) {
    setBusyKey(`dispatch:${item.rank}`);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/ai-mesh/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          command: `[Blocker #${item.rank} — ${item.blocker}] ${item.dispatchPrompt}`,
          targetScope: 'all_authorized',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        replies?: Array<{ fromAgentName: string }>;
        queuedAgentIds?: string[];
      };
      if (!res.ok || !data.ok) {
        setNotice({
          kind: 'error',
          text: data.error || 'Sign in as Owner or allowed Editor to dispatch blocker assignments to AI agents.',
        });
      } else {
        const replyCount = data.replies?.length ?? 0;
        const queuedCount = data.queuedAgentIds?.length ?? 0;
        setNotice({
          kind: 'ok',
          text: `Dispatched Blocker #${item.rank} (${item.blocker}): ${replyCount} live response(s), ${queuedCount} queued for authenticated bridge agent(s).`,
        });
      }
    } catch {
      setNotice({ kind: 'error', text: 'Could not reach AI Mesh command endpoint.' });
    } finally {
      setBusyKey(null);
    }
  }

  async function runBreakthroughPreflight() {
    setBusyKey('breakthrough');
    setNotice(null);
    try {
      const res = await station2Fetch('/api/playtest/preflight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mapId: 'bw_independent_original_01',
          packNames: ['bw_independent_original_01', 'bw_native_collision', 'bw_navmesh_core', 'bw_gameplay_core'],
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        preflight?: { passedChecks?: string[]; warnings?: string[] };
        error?: string;
      };
      if (!res.ok) {
        setNotice({
          kind: 'error',
          text: data.error || 'Sign in as Owner or Editor to run Breakthrough Milestone preflight checks.',
        });
      } else {
        const passed = data.preflight?.passedChecks?.length ?? 0;
        const warns = data.preflight?.warnings?.length ?? 0;
        setMilestoneChecks({
          ranAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          passedCount: passed,
          warningsCount: warns,
          summary: `${passed} offline preflight check(s) passed, ${warns} live PC/in-game gate(s) remaining.`,
        });
        setNotice({
          kind: 'ok',
          text: `Breakthrough Milestone preflight ran: ${passed} offline checks passed; live BO7 verification remains required.`,
        });
      }
    } catch {
      setNotice({ kind: 'error', text: 'Failed to reach preflight verification endpoint.' });
    } finally {
      setBusyKey(null);
    }
  }

  async function downloadSolverKit() {
    setBusyKey('solver-kit');
    setNotice(null);
    try {
      const res = await station2Fetch('/api/blockers/solve-kit/download?mapId=bw_independent_original_01');
      if (!res.ok) {
        setNotice({ kind: 'error', text: 'Failed to generate Game Blocker Solver Kit ZIP.' });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'blackwing-blocker-solver-kit-bw_independent_original_01.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice({
        kind: 'ok',
        text: 'Downloaded Experimental Solver Kit (.zip): read-only storage preview + SHA-256 rollback script and unverified candidate compiler contracts. Live BO7 verification on PC is still required.',
      });
    } catch {
      setNotice({ kind: 'error', text: 'Could not reach Solver Kit download endpoint.' });
    } finally {
      setBusyKey(null);
    }
  }

  function cycleWorkspaceStatus(linkedId: string) {
    if (!onUpdateBlockerStatus) return;
    const current = workspaceBlockerById.get(linkedId)?.status ?? 'Blocked';
    const order: BlockerStatus[] = ['Blocked', 'In Progress', 'In Review', 'Cleared'];
    const next = order[(order.indexOf(current) + 1) % order.length];
    onUpdateBlockerStatus(linkedId, next);
    setNotice({
      kind: 'ok',
      text: `Updated board tracking status for ${linkedId} to "${next}" (does not bypass live BO7 runtime verification or security clearances).`,
    });
  }

  return (
    <section className="rounded-xl border border-orange-500/35 bg-[var(--bw-surface)] p-5 space-y-5">
      {/* Breakthrough North Star Banner */}
      <div className="rounded-lg border border-orange-500/40 bg-gradient-to-r from-orange-600/15 via-red-600/10 to-transparent p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-orange-400">
            <Rocket className="h-3.5 w-3.5 shrink-0" />
            <span>Breakthrough North Star Milestone</span>
            <span>•</span>
            <span>5 Candidate Solutions Ready for Integration &amp; Live Verification</span>
          </div>
          <h2 className="font-display text-base sm:text-lg font-bold text-[var(--bw-text)]">
            Load One Independent Original Map (Collision + Navigation + Gameplay)
          </h2>
          <p className="text-xs text-[var(--bw-muted)] max-w-3xl">
            Successfully booting one standalone original Blackwing map without a stock host map creates our reusable foundation for every future Zombies, Extinction, and Special Ops map.
          </p>
          {milestoneChecks && (
            <p className="text-[11px] font-mono text-emerald-400 pt-0.5">
              Last preflight ({milestoneChecks.ranAt}): {milestoneChecks.summary}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busyKey === 'solver-kit'}
            onClick={() => void downloadSolverKit()}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white transition disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            {busyKey === 'solver-kit' ? 'Building ZIP...' : 'Download PC Solver Kit (.zip)'}
          </button>
          <button
            type="button"
            disabled={busyKey === 'breakthrough'}
            onClick={() => void runBreakthroughPreflight()}
            className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3.5 py-2 text-xs font-semibold text-white transition disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            {busyKey === 'breakthrough' ? 'Running Preflight...' : 'Run Breakthrough Preflight'}
          </button>
          <button
            type="button"
            onClick={() => onNavigateDepartment('compiler')}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
          >
            <Wrench className="h-3.5 w-3.5 text-orange-400" />
            Open Native Compiler
          </button>
        </div>
      </div>

      {/* Top 3 Priorities */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-[var(--bw-text)] flex items-center gap-2">
            <Flame className="h-4 w-4 text-orange-500" />
            Top Three Priorities
          </h3>
          <span className="font-mono text-[11px] text-[var(--bw-muted)]">
            Every priority button dispatches live tasks or opens the owning workbench
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {TOP_PRIORITIES.map((p) => {
            const spec = RANKED_BLACKWING_BLOCKERS.find((b) => b.rank === p.rank)!;
            return (
              <div
                key={p.num}
                className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold uppercase text-orange-400">
                      Priority #{p.num} · Blocker #{p.rank}
                    </span>
                    <span className="font-mono text-[10px] uppercase text-red-400">
                      {spec.statusLabel}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-[var(--bw-text)]">{p.title}</div>
                  <p className="text-xs text-[var(--bw-muted)]">{p.detail}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyKey === `dispatch:${spec.rank}`}
                    onClick={() => void dispatchBlockerToAi(spec)}
                    className="inline-flex items-center gap-1 rounded-md bg-red-600 hover:bg-red-500 px-2.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-60"
                  >
                    <Send className="h-3 w-3" />
                    {busyKey === `dispatch:${spec.rank}` ? 'Dispatching...' : 'Assign AI Team'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateDepartment(p.targetDepartment)}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
                  >
                    Open Lab
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Feedback Notice */}
      {notice && (
        <div
          role="status"
          className={`rounded-md border px-3 py-2 text-xs flex items-center gap-2 ${
            notice.kind === 'error'
              ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {notice.kind === 'error' ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Ranked 12 Blockers Table + Filters */}
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-sm font-bold text-[var(--bw-text)] flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-red-500" />
              Biggest Blackwing Blockers — Ranked (1–12)
            </h3>
            <p className="text-xs text-[var(--bw-muted)]">
              4 critical/testing gates + 5 candidate solutions awaiting integration &amp; live verification + 3 infrastructure/gameplay tracks.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All 12' },
                { id: 'top3', label: 'Top 3 Priorities' },
                { id: 'critical', label: 'Critical / Testing (4)' },
                { id: 'candidate', label: '5 Candidate Solutions' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  filterMode === tab.id
                    ? 'bg-orange-600 text-white'
                    : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-[var(--bw-border)]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bw-surface-alt)] text-[11px] uppercase font-mono text-[var(--bw-muted)] border-b border-[var(--bw-border)]">
              <tr>
                <th className="px-3 py-2.5 w-14">Rank</th>
                <th className="px-3 py-2.5">Blocker</th>
                <th className="px-3 py-2.5">What It Prevents</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--bw-border)]">
              {visibleRows.map((item) => {
                const wsBlocker = workspaceBlockerById.get(item.linkedId);
                const isRed = item.severity === 'critical' || item.severity === 'testing';
                return (
                  <tr key={item.rank} className="hover:bg-[var(--bw-surface-alt)]/60">
                    <td className="px-3 py-2.5 font-mono font-bold text-[var(--bw-text)] tabular-nums">
                      #{item.rank}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-[var(--bw-text)] flex flex-wrap items-center gap-1.5">
                        <span>{item.blocker}</span>
                        {item.topPriorityNumber && (
                          <span className="font-mono text-[10px] font-bold text-orange-400">
                            [P{item.topPriorityNumber}]
                          </span>
                        )}
                        {item.candidateSolution && (
                          <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-amber-400">
                            <Sparkles className="h-2.5 w-2.5" />
                            Candidate
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[10px] font-mono text-[var(--bw-muted)]">
                        Assigned: {wsBlocker?.ownerTeam ? `${wsBlocker.ownerTeam} · ` : ''}
                        {item.recommendedAgents.join(', ')}
                      </div>
                      {wsBlocker?.diskPaths && wsBlocker.diskPaths.length > 0 && (
                        <div
                          className="mt-0.5 text-[10px] font-mono text-sky-600 dark:text-sky-400 truncate max-w-xs"
                          title={wsBlocker.diskPaths.join(' | ')}
                        >
                          Evidence: {wsBlocker.diskPaths[0]}
                          {wsBlocker.diskPaths.length > 1 ? ` (+${wsBlocker.diskPaths.length - 1})` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-[var(--bw-muted)]">{item.prevents}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold ${
                          isRed
                            ? 'text-red-500 dark:text-red-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${isRed ? 'bg-red-500' : 'bg-amber-400'}`}
                          aria-hidden="true"
                        />
                        {item.statusLabel}
                      </span>
                      {wsBlocker && (
                        <div className="text-[10px] font-mono text-[var(--bw-muted)]">
                          Board: {wsBlocker.status}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyKey === `dispatch:${item.rank}`}
                          onClick={() => void dispatchBlockerToAi(item)}
                          className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1 text-[11px] font-medium text-[var(--bw-text)] hover:border-orange-500/60 hover:text-orange-400 disabled:opacity-50"
                          title="Dispatch this blocker to authorized AI agents"
                        >
                          <Bot className="h-3 w-3" />
                          {busyKey === `dispatch:${item.rank}` ? '...' : 'Dispatch'}
                        </button>
                        {onUpdateBlockerStatus && (
                          <button
                            type="button"
                            onClick={() => cycleWorkspaceStatus(item.linkedId)}
                            className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1 text-[11px] font-medium text-[var(--bw-text)] hover:border-emerald-500/60"
                            title="Advance board status"
                          >
                            <Cpu className="h-3 w-3" />
                            Cycle
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onNavigateDepartment(item.targetDepartment)}
                          className="inline-flex items-center gap-1 rounded bg-red-600 hover:bg-red-500 px-2 py-1 text-[11px] font-semibold text-white"
                        >
                          Open
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
