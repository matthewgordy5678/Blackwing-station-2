import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  Download,
  Flame,
  Gamepad2,
  Map,
  Send,
  ShieldCheck,
  Stethoscope,
  Terminal,
  Users,
  Wrench,
} from 'lucide-react';
import type { BlockerStatus, DepartmentId, WorkspaceState } from '../types/blackwing';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';
import { computeSummaryMetrics } from '../utils/triageLogic';
import {
  STATION_MIGRATION_COMPARISON,
  type MigrationComparisonRow,
} from '../../compiler_tools/station2MigrationData';
import { UnifiedOwnerCommandBar } from './UnifiedOwnerCommandBar';
import { MorningReportPanel } from './MorningReportPanel';
import { HomeAutopilotHero } from './HomeAutopilotHero';
import { CommandCenterSuiteView } from './CommandCenterSuiteView';
import { RankedBlockersPriorityBoard } from './RankedBlockersPriorityBoard';

interface HomeOverviewPayload {
  migrationComparison: MigrationComparisonRow[];
  rollbackSafety: {
    station1Preserved: boolean;
    backupScriptPath: string;
    rule001StockEditsBlocked: boolean;
    paidFallbackDisabled: boolean;
  };
  summary: {
    departmentsCount: number;
    toolDoctor: { GREEN: number; YELLOW: number; RED: number; GRAY: number; total: number };
    playtestInGameGreen: number;
    playtestInGameTotal: number;
    supportedCodGames: number;
  };
}

interface HomeActivityEntry {
  id: string;
  actorEmail: string;
  actorRole: 'owner' | 'editor' | 'viewer';
  category: string;
  summary: string;
  detail: string;
  createdAt: string;
}

interface HomeDepartmentViewProps {
  state: WorkspaceState;
  onNavigateDepartment: (dept: DepartmentId) => void;
  onUpdateBlockerStatus?: (blockerId: string, status: BlockerStatus) => void;
  onOpenCollaborators?: () => void;
  onOpenSearch: () => void;
}

export const HomeDepartmentView: React.FC<HomeDepartmentViewProps> = ({
  state,
  onNavigateDepartment,
  onUpdateBlockerStatus,
  onOpenCollaborators,
  onOpenSearch,
}) => {
  const summary = computeSummaryMetrics(state);
  const [overview, setOverview] = useState<HomeOverviewPayload | null>(null);
  const [activityEntries, setActivityEntries] = useState<HomeActivityEntry[]>([]);
  const [activitySummary, setActivitySummary] = useState('');
  const [activityBusy, setActivityBusy] = useState(false);
  const [activityFeedback, setActivityFeedback] = useState<string | null>(null);
  const [proofGates, setProofGates] = useState<
    Array<{
      id: string;
      number: number;
      title: string;
      status: string;
      progressLabel: string;
      detail: string;
      targetDepartment: DepartmentId;
    }>
  >([]);

  useEffect(() => {
    let active = true;
    Promise.all([
      station2Fetch('/api/station2/overview', { headers: { Accept: 'application/json' } }).then((r) => (r.ok ? r.json() : null)),
      station2Fetch('/api/proof-gates', { headers: { Accept: 'application/json' } }).then((r) => (r.ok ? r.json() : null)),
      station2Fetch('/api/activity', { headers: { Accept: 'application/json' } }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([ov, pg, act]) => {
        if (!active) return;
        if (ov) setOverview(ov as HomeOverviewPayload);
        if (pg && Array.isArray((pg as { gates?: unknown }).gates)) {
          setProofGates((pg as { gates: typeof proofGates }).gates);
        }
        if (act && Array.isArray((act as { entries?: unknown }).entries)) {
          setActivityEntries((act as { entries: HomeActivityEntry[] }).entries);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handlePostActivity(e: React.FormEvent) {
    e.preventDefault();
    if (activitySummary.trim().length < 3) return;
    setActivityBusy(true);
    setActivityFeedback(null);
    try {
      const res = await station2Fetch('/api/activity', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          category: 'announcement',
          summary: activitySummary.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        entries?: HomeActivityEntry[];
      };
      if (!res.ok || !data.ok) {
        setActivityFeedback(data.error ?? 'Sign in as Owner or allowed Editor to post team updates.');
      } else {
        if (Array.isArray(data.entries)) setActivityEntries(data.entries);
        setActivitySummary('');
      }
    } catch {
      setActivityFeedback('Could not reach activity feed endpoint.');
    } finally {
      setActivityBusy(false);
    }
  }

  const rows = overview?.migrationComparison ?? STATION_MIGRATION_COMPARISON;
  const toolCounts = overview?.summary.toolDoctor ?? {
    GREEN: 3,
    YELLOW: 6,
    RED: 1,
    GRAY: 1,
    total: 11,
  };

  return (
    <div className="space-y-6">
      {/* Ranked 12 Blackwing Blockers, Top 3 Priorities, Breakthrough Milestone & PC Solver Kit */}
      <RankedBlockersPriorityBoard
        state={state}
        onNavigateDepartment={onNavigateDepartment}
        onUpdateBlockerStatus={onUpdateBlockerStatus}
      />

      {/* Prominent Home Autopilot ON/OFF Master Control, Permissions & Quiet Mode */}
      <HomeAutopilotHero onNavigateDepartment={onNavigateDepartment} />

      {/* Compact Owner Command Strip + Single Multi-AI Command Box */}
      <UnifiedOwnerCommandBar onNavigateDepartment={onNavigateDepartment} />

      {/* Centralized 15-System Operations & Gaming Suite */}
      <CommandCenterSuiteView onNavigateDepartment={onNavigateDepartment} />

      {/* Automated Morning Report with Diff vs Previous Report */}
      <MorningReportPanel />

      {/* Compact Hero Overview */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono uppercase tracking-wider text-red-600 dark:text-red-400">
              <span>Blackwing Station 2</span>
              <span aria-hidden="true">•</span>
              <span>Station 1 Fully Migrated &amp; Rollback Protected</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[var(--bw-text)]">
              Unified Operations Overview
            </h2>
            <p className="max-w-2xl text-sm text-[var(--bw-muted)]">
              All 13 departments, Universal Call of Duty Converter, Native BO7 Compiler, Tool Doctor,
              Extinction Center, and AI Nexus consolidated into one workspace—Rule 001 active, $0 spend locked.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <button
              type="button"
              onClick={() => onNavigateDepartment('ai')}
              className="inline-flex items-center gap-2 rounded-md bg-red-600 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap transition hover:bg-red-500"
            >
              <Bot className="h-3.5 w-3.5" />
              Universal AI-to-AI Mesh
            </button>
            <button
              type="button"
              onClick={() => onNavigateDepartment('maps')}
              className="inline-flex items-center gap-2 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-2 text-xs font-semibold text-[var(--bw-text)] whitespace-nowrap transition hover:bg-[var(--bw-surface-hover)]"
            >
              <Map className="h-3.5 w-3.5" />
              Universal COD Converter
            </button>
            <button
              type="button"
              onClick={() => onNavigateDepartment('playtest')}
              className="inline-flex items-center gap-2 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-2 text-xs font-semibold text-[var(--bw-text)] whitespace-nowrap transition hover:bg-[var(--bw-surface-hover)]"
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              Playtest Center
            </button>
            {onOpenCollaborators && (
              <button
                type="button"
                onClick={onOpenCollaborators}
                className="inline-flex items-center gap-2 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-2 text-xs font-semibold text-[var(--bw-text)] whitespace-nowrap transition hover:bg-[var(--bw-surface-hover)]"
              >
                <Users className="h-3.5 w-3.5 text-emerald-500" />
                Manage Editors
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSearch}
              className="inline-flex items-center gap-2 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-2 text-xs font-medium text-[var(--bw-muted)] whitespace-nowrap transition hover:text-[var(--bw-text)]"
            >
              Search (Ctrl+K)
            </button>
          </div>
        </div>
      </section>

      {/* 5 Proof Gates to Playable Gameplay */}
      {proofGates.length > 0 && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-[var(--bw-text)]">
                5 Proof Gates Standing Between Us &amp; Playable Native BO7 Maps
              </h3>
              <p className="text-xs text-[var(--bw-muted)]">
                Integration, blocker clearance, and real in-game verification tracker—click any gate to jump straight into resolving it.
              </p>
            </div>
            <span className="font-mono text-xs text-red-600 dark:text-red-400">
              {proofGates.filter((g) => g.status === 'PROVEN').length}/5 Proven
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-5">
            {proofGates.map((gate) => {
              const proven = gate.status === 'PROVEN';
              return (
                <button
                  key={gate.id}
                  type="button"
                  onClick={() => onNavigateDepartment(gate.targetDepartment)}
                  className="text-left rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1.5 hover:border-red-500/60 transition flex flex-col justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-bold text-red-500">GATE #{gate.number}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                          proven
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {proven ? 'PROVEN' : 'ACTIVE'}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[var(--bw-text)] leading-snug">{gate.title}</div>
                    <div className="font-mono text-[10px] text-sky-700 dark:text-sky-300">{gate.progressLabel}</div>
                  </div>
                  <p className="text-[11px] text-[var(--bw-muted)] leading-snug">{gate.detail}</p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Top KPI Strip (4 focused cards) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigateDepartment('doctor')}
          className="text-left rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 transition hover:border-red-500/50"
        >
          <div className="flex items-center justify-between text-xs text-[var(--bw-muted)]">
            <span>Tool Doctor Status</span>
            <Stethoscope className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--bw-text)]">
            {toolCounts.GREEN}G / {toolCounts.YELLOW}Y / {toolCounts.RED}R
          </div>
          <p className="mt-1 text-xs text-[var(--bw-muted)]">
            {toolCounts.total} audited tools • {toolCounts.GRAY} archived duplicates
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateDepartment('compiler')}
          className="text-left rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 transition hover:border-red-500/50"
        >
          <div className="flex items-center justify-between text-xs text-[var(--bw-muted)]">
            <span>Native BO7 Blockers &amp; Gates</span>
            <Wrench className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--bw-text)]">
            {summary.criticalOpen} Critical
          </div>
          <p className="mt-1 text-xs text-[var(--bw-muted)]">
            {summary.passingMapGates}/{summary.totalMapGates} map gates • 6 native contracts staged
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateDepartment('playtest')}
          className="text-left rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 transition hover:border-red-500/50"
        >
          <div className="flex items-center justify-between text-xs text-[var(--bw-muted)]">
            <span>Live Playtest Verification</span>
            <Gamepad2 className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--bw-text)]">
            {overview?.summary.playtestInGameGreen ?? 0}/{overview?.summary.playtestInGameTotal ?? 14} Live
          </div>
          <p className="mt-1 text-xs text-[var(--bw-muted)]">
            Offline tests stay YELLOW until live private match
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateDepartment('performance')}
          className="text-left rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 transition hover:border-red-500/50"
        >
          <div className="flex items-center justify-between text-xs text-[var(--bw-muted)]">
            <span>RTX 3060 12GB Target</span>
            <Cpu className="h-4 w-4 text-sky-500" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--bw-text)]">
            90–120+ FPS
          </div>
          <p className="mt-1 text-xs text-[var(--bw-muted)]">
            60 floor • 144 stretch • i7-12700F / 48GB RAM
          </p>
        </button>
      </div>

      {/* Quick Department Launch Grid */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
              Department Shortcuts
            </h3>
            <p className="text-xs text-[var(--bw-muted)]">
              Jump straight into any Station 2 studio, compiler, or diagnostic module.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              id: 'maps' as DepartmentId,
              title: 'Map Studio & Universal Converter',
              desc: 'BO3, Ghosts, BO1/2, WaW, IW, AW, WWII -> BW-IAF/1 -> BO7',
              icon: Map,
            },
            {
              id: 'extinction' as DepartmentId,
              title: 'Extinction Center',
              desc: 'All 5 Ghosts maps: Point of Contact, Nightfall, Mayday, Awakening, Exodus',
              icon: Flame,
            },
            {
              id: 'compiler' as DepartmentId,
              title: 'Compiler Center',
              desc: 'P0 atomic verifier, P1 core, Phases 6-12, 6 Native Contracts & Code Patcher',
              icon: Wrench,
            },
            {
              id: 'doctor' as DepartmentId,
              title: 'Blocker & Tool Doctor',
              desc: 'GREEN/YELLOW/RED/GRAY audit, duplicate archiving, auto-repair & retest',
              icon: Stethoscope,
            },
            {
              id: 'remote' as DepartmentId,
              title: 'Live Diagnostics, ChatGPT Setup & PC Bridge',
              desc: 'Real verification receipts, ChatGPT Actions setup, PC/Nexus auto-restart sync & $0 audit',
              icon: Terminal,
            },
            {
              id: 'downloads' as DepartmentId,
              title: 'Downloads (PWA, Windows, APK)',
              desc: 'Web PWA install, Windows Desktop, Android APK & Station 1 backup tools',
              icon: Download,
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigateDepartment(card.id)}
                className="group flex items-start justify-between gap-3 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 text-left transition hover:border-red-500/50 hover:bg-[var(--bw-surface-hover)]"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--bw-text)]">
                    <Icon className="h-4 w-4 text-red-500 shrink-0" />
                    <span>{card.title}</span>
                  </div>
                  <p className="text-xs text-[var(--bw-muted)] leading-relaxed">{card.desc}</p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-[var(--bw-muted)] transition group-hover:translate-x-0.5 group-hover:text-red-500" />
              </button>
            );
          })}
        </div>
      </section>

      {/* Shared Hub Activity & Collective Updates */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--bw-text)] flex items-center gap-2">
              <Activity className="h-4 w-4 text-red-500" />
              Shared Hub Activity &amp; Team Updates
            </h3>
            <p className="text-xs text-[var(--bw-muted)]">
              Live log of Owner &amp; allowed Editor updates, collaborator changes, and backup restores.
            </p>
          </div>
          {onOpenCollaborators && (
            <button
              type="button"
              onClick={onOpenCollaborators}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] self-start sm:self-auto"
            >
              <Users className="h-3.5 w-3.5 text-emerald-500" />
              Collaborators &amp; Access
            </button>
          )}
        </div>

        <form onSubmit={(e) => void handlePostActivity(e)} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={activitySummary}
            onChange={(e) => setActivitySummary(e.target.value)}
            placeholder="Post a quick update for the Blackwing team (Owner & allowed Editors)..."
            maxLength={180}
            className="flex-1 h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 text-xs text-[var(--bw-text)] focus-visible:outline-2 focus-visible:outline-red-600"
          />
          <button
            type="submit"
            disabled={activityBusy || activitySummary.trim().length < 3}
            className="h-9 inline-flex items-center justify-center gap-1.5 rounded-md bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="h-3.5 w-3.5" />
            Post Update
          </button>
        </form>

        {activityFeedback && (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            {activityFeedback}
          </div>
        )}

        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
          {activityEntries.slice(0, 8).map((entry) => (
            <div
              key={entry.id}
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-medium text-[var(--bw-text)]">{entry.summary}</div>
                {entry.detail && <div className="text-[11px] text-[var(--bw-muted)]">{entry.detail}</div>}
              </div>
              <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono text-[var(--bw-muted)]">
                <span className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-1.5 py-0.5 uppercase text-[10px]">
                  {entry.actorRole}
                </span>
                <span className="truncate max-w-[160px]">{entry.actorEmail}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Station 1 -> Station 2 Feature Parity & Rollback Protection */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
              Station 1 → Station 2 Migration Summary &amp; Rollback Safety
            </h3>
            <p className="text-xs text-[var(--bw-muted)]">
              Every existing Station 1 map, preset, relic, rule menu, and launch workflow is preserved with non-destructive backup.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Rollback Ready • Zero Deletions
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--bw-border)] text-[var(--bw-muted)]">
                <th className="py-2.5 pr-4 font-semibold">Area</th>
                <th className="py-2.5 pr-4 font-semibold">Station 1 Baseline</th>
                <th className="py-2.5 pr-4 font-semibold">Station 2 Unified</th>
                <th className="py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--bw-border)]">
              {rows.map((row) => (
                <tr key={row.area}>
                  <td className="py-3 pr-4 font-medium text-[var(--bw-text)] whitespace-nowrap">
                    {row.area}
                  </td>
                  <td className="py-3 pr-4 text-[var(--bw-muted)]">{row.station1}</td>
                  <td className="py-3 pr-4 text-[var(--bw-text-secondary)]">{row.station2}</td>
                  <td className="py-3 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
