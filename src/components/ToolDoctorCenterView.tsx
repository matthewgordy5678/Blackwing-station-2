import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Copy,
  Download,
  Gamepad2,
  Layers,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Stethoscope,
  Terminal,
  Wrench,
} from 'lucide-react';
import {
  INITIAL_TOOL_DOCTOR_ENTRIES,
  summarizeToolStatuses,
  type ToolDoctorEntry,
  type ToolHealthStatus,
} from '../../compiler_tools/toolDoctorEngine';
import { station2Fetch } from '../services/station2Session';
import {
  COD_GAME_PROFILES,
  getGamesByFranchise,
} from '../../compiler_tools/universalCodConverter';
import {
  LIVE_INGAME_TOOL_MODULES,
  generateLiveInGameToolBundle,
  type LiveInGameToolBundle,
  type LiveToolModuleId,
} from '../../compiler_tools/liveInGameTools';
import { ProductionEngineeringWorkspace } from './ProductionEngineeringWorkspace';

interface ToolDoctorCenterViewProps {
  onOpenConverterForGame?: (gameId: string, mapId?: string) => void;
}

const STATUS_TEXT_COLOR: Record<ToolHealthStatus, string> = {
  GREEN: 'text-emerald-700 dark:text-emerald-400',
  YELLOW: 'text-amber-700 dark:text-amber-400',
  RED: 'text-red-700 dark:text-red-400',
  GRAY: 'text-[var(--bw-muted)]',
};

const AGENTS_LIST = ['Google', 'Anti', 'Codex', 'DeepSeek', 'Muse', 'Game Dev', 'Kilo'] as const;

export const ToolDoctorCenterView: React.FC<ToolDoctorCenterViewProps> = ({
  onOpenConverterForGame,
}) => {
  const [workspaceTab, setWorkspaceTab] = useState<'health' | 'engineering' | 'live-suite' | 'matrix'>('engineering');
  const [tools, setTools] = useState<ToolDoctorEntry[]>(INITIAL_TOOL_DOCTOR_ENTRIES);
  const [statusFilter, setStatusFilter] = useState<'ALL' | ToolHealthStatus>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Combined Live In-Game Tool Suite state (All CODs 2003-2025 + Halo + Shooters)
  const [liveFranchise, setLiveFranchise] = useState<'all' | 'cod' | 'halo' | 'shooter'>('all');
  const [selectedGameId, setSelectedGameId] = useState<string>('bo7');
  const [selectedModules, setSelectedModules] = useState<LiveToolModuleId[]>(
    LIVE_INGAME_TOOL_MODULES.map((m) => m.id),
  );
  const [hotkey, setHotkey] = useState('F7');
  const [liveBundle, setLiveBundle] = useState<LiveInGameToolBundle>(() =>
    generateLiveInGameToolBundle({ gameId: 'bo7' }),
  );
  const [copiedScript, setCopiedScript] = useState(false);

  // Engine matrix search/filter
  const [matrixFilter, setMatrixFilter] = useState<'all' | 'cod' | 'halo' | 'shooter'>('all');
  const [matrixSearch, setMatrixSearch] = useState('');

  const [pcHw, setPcHw] = useState<{
    connected: boolean;
    bridgeHost: string | null;
    hardware: {
      ramUsedGb: number;
      ramTotalGb: number;
      gpuName: string | null;
      gpuPercent: number | null;
      vramUsedGb: number | null;
      vramTotalGb: number | null;
      disks: Array<{ mount: string; usedGb: number; totalGb: number; freeGb: number }>;
    } | null;
  } | null>(null);
  const [openBlockers, setOpenBlockers] = useState<
    Array<{ id: string; title: string; priority: string; status: string; ownerTeam: string; notes?: string }>
  >([]);
  const [blockerDiagData, setBlockerDiagData] = useState<{
    livePcConnected: boolean;
    livePcBuildLogsCount: number;
    blockers: Array<{
      rank: number;
      id: string;
      title: string;
      stage: string;
      rootCause: string;
      assignedAgentId: string;
      nextActionableStep: string;
      acceptanceCriteria: string[];
      classification: string;
      diagnosisCount: number;
      latestDiagnosis: {
        id: string;
        diagnosedAt: string;
        firstFailingStageLabel: string;
        matchedSignature: string;
        nextEvidenceBasedTest: string;
      } | null;
    }>;
  } | null>(null);
  const [solverAudit, setSolverAudit] = useState<{
    allChecksPassed: boolean;
    artifactCount: number;
    honestyVerdict: string;
    checks: Array<{ id: string; title: string; passed: boolean; detail: string }>;
  } | null>(null);
  const [logInput, setLogInput] = useState('');
  const [diagBusy, setDiagBusy] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [latestDiagResult, setLatestDiagResult] = useState<{
    firstFailingStageLabel: string;
    matchedBlockerRank: number;
    matchedBlockerTitle: string;
    matchedSignature: string;
    matchedExcerpt: string;
    rootCause: string;
    nextEvidenceBasedTest: string;
    recommendedAgentId: string;
    honestyNotice: string;
  } | null>(null);
  const [showAll12Blockers, setShowAll12Blockers] = useState(false);

  const loadBlockerDiagnostics = () => {
    station2Fetch('/api/blockers/diagnostics', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: (typeof blockerDiagData & { ok?: boolean }) | null) => {
        if (data?.ok) setBlockerDiagData(data);
      })
      .catch(() => {});
    station2Fetch('/api/blockers/solve-kit/audit', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ok?: boolean; audit?: typeof solverAudit } | null) => {
        if (data?.ok && data.audit) setSolverAudit(data.audit);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadBlockerDiagnostics();
    station2Fetch('/api/tool-doctor/audit', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { tools?: ToolDoctorEntry[] } | null) => {
        if (data?.tools) setTools(data.tools);
      })
      .catch(() => {});
    station2Fetch('/api/command-center/pc', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { pc?: typeof pcHw } | null) => {
        if (data?.pc) setPcHw(data.pc);
      })
      .catch(() => {});
    station2Fetch('/api/state', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { state?: { blockers?: typeof openBlockers } } | null) => {
        if (data?.state?.blockers) {
          setOpenBlockers(data.state.blockers.filter((b) => b.status !== 'Verified'));
        }
      })
      .catch(() => {});
  }, []);

  const summary = summarizeToolStatuses(tools);
  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(tools.map((t) => t.category)))],
    [tools],
  );

  const filteredTools = useMemo(() => {
    return tools.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        t.name.toLowerCase().includes(q) ||
        t.path.toLowerCase().includes(q) ||
        t.assignedAgent.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [tools, statusFilter, categoryFilter, query]);

  const liveGamesList = useMemo(() => getGamesByFranchise(liveFranchise), [liveFranchise]);
  const matrixGames = useMemo(() => {
    const base = getGamesByFranchise(matrixFilter);
    if (!matrixSearch.trim()) return base;
    const q = matrixSearch.toLowerCase();
    return base.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.shortName.toLowerCase().includes(q) ||
        g.engineId.toLowerCase().includes(q) ||
        g.liveHook.hookMethod.toLowerCase().includes(q) ||
        String(g.releaseYear).includes(q),
    );
  }, [matrixFilter, matrixSearch]);

  const codCount = useMemo(() => COD_GAME_PROFILES.filter((g) => g.franchise === 'cod').length, []);
  const haloAndShooterCount = COD_GAME_PROFILES.length - codCount;

  async function runAction(
    toolId: string,
    action: 'retest' | 'retest-all' | 'dep-check' | 'repair' | 'archive' | 'rollback',
  ) {
    setBusyId(`${toolId}:${action}`);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/tool-doctor/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toolId, action }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        tools?: ToolDoctorEntry[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setNotice(data.error ?? 'Tool action failed.');
      } else {
        if (data.tools) setTools(data.tools);
        if (data.message) setNotice(data.message);
      }
    } catch {
      setNotice('Could not reach Station 2 backend for tool action.');
    } finally {
      setBusyId(null);
    }
  }

  async function runLogDiagnosis(useLivePcLogs: boolean) {
    setDiagBusy(true);
    setDiagError(null);
    try {
      const res = await station2Fetch('/api/blockers/diagnose-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          useLivePcLogs,
          logText: useLivePcLogs ? undefined : logInput,
          mapId: 'bw_independent_original_01',
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        diagnosis?: typeof latestDiagResult;
      };
      if (!res.ok || !json.ok || !json.diagnosis) {
        setDiagError(json.error ?? 'Diagnosis failed. Sign in as Owner/collaborator and supply real compiler or runtime logs.');
      } else {
        setLatestDiagResult(json.diagnosis);
        loadBlockerDiagnostics();
      }
    } catch {
      setDiagError('Could not reach Station 2 backend for Blocker Doctor log diagnosis.');
    } finally {
      setDiagBusy(false);
    }
  }

  async function rebuildLiveBundle(nextGameId: string, nextModules: LiveToolModuleId[], nextHotkey: string) {
    setSelectedGameId(nextGameId);
    setSelectedModules(nextModules);
    setHotkey(nextHotkey);
    try {
      const res = await station2Fetch('/api/live-tools/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: nextGameId,
          enabledModules: nextModules,
          hotkey: nextHotkey,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { bundle?: LiveInGameToolBundle };
        if (data.bundle) {
          setLiveBundle(data.bundle);
          return;
        }
      }
    } catch {
      // Fall back cleanly to local deterministic generator
    }
    setLiveBundle(
      generateLiveInGameToolBundle({
        gameId: nextGameId,
        enabledModules: nextModules,
        hotkey: nextHotkey,
      }),
    );
  }

  function toggleModule(modId: LiveToolModuleId) {
    const exists = selectedModules.includes(modId);
    const next = exists
      ? selectedModules.length > 1
        ? selectedModules.filter((m) => m !== modId)
        : selectedModules
      : [...selectedModules, modId];
    void rebuildLiveBundle(selectedGameId, next, hotkey);
  }

  function downloadScriptFile() {
    const blob = new Blob([liveBundle.primaryScriptContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = liveBundle.primaryScriptFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Unified Tools Header & Workspace Switcher */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1.5 max-w-3xl">
            <h2 className="font-display text-xl font-bold tracking-tight text-[var(--bw-text)] flex items-center gap-2">
              <Stethoscope className="h-5 w-5 text-red-500 shrink-0" />
              Unified Tools Center &amp; Live In-Game Suite
            </h2>
            <p className="text-sm text-[var(--bw-muted)] leading-relaxed">
              Combines Tool Doctor auto-repair, live in-game tool overlays, and cross-engine adapters covering every Call of Duty from COD 1 (2003) through BO7 (2025), Halo MCC &amp; Infinite, and other PC shooters.
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--bw-muted)] font-mono tabular-nums pt-0.5">
              <span>{COD_GAME_PROFILES.length} Supported Titles</span>
              <span aria-hidden="true">·</span>
              <span>{codCount} Call of Duty (2003–2025)</span>
              <span aria-hidden="true">·</span>
              <span>{haloAndShooterCount} Halo &amp; Other Shooters</span>
              <span aria-hidden="true">·</span>
              <span>Rule 001 Zero Stock Edits</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void runAction('all', 'retest-all')}
              disabled={busyId !== null}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 disabled:opacity-60 transition-colors"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {busyId === 'all:retest-all' ? 'Running Real Tests...' : 'Verify & Promote Passing (GREEN)'}
            </button>
            <button
              type="button"
              onClick={() => void runAction('all', 'rollback')}
              disabled={busyId !== null}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap shrink-0 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore Baseline
            </button>
          </div>
        </div>

        {/* Clean Segmented Workspace Tabs */}
        <div
          role="tablist"
          aria-label="Unified Tools workspaces"
          className="flex flex-wrap items-center gap-1.5 border-t border-[var(--bw-border)] pt-4"
        >
          {[
            { id: 'engineering' as const, label: 'Compiler, Survival & Build Safety (P0/P1/P2)', icon: Terminal },
            { id: 'health' as const, label: `Tool Health & Auto-Repair (${summary.total})`, icon: Wrench },
            { id: 'live-suite' as const, label: 'Combined Live In-Game Suite (All CODs & Shooters)', icon: Gamepad2 },
            { id: 'matrix' as const, label: `Engine & Game Matrix (${COD_GAME_PROFILES.length} Titles)`, icon: Layers },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = workspaceTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setWorkspaceTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-red-600 text-white'
                    : 'bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {notice && (
          <div
            role="status"
            className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300"
          >
            {notice}
          </div>
        )}
      </section>

      {workspaceTab === 'engineering' && <ProductionEngineeringWorkspace />}

      {/* PC Drives, RAM, GPU, VRAM & Open Blockers Diagnostic Strip */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="font-display text-sm font-bold text-[var(--bw-text)]">
            Blocker Doctor — PC Storage Drives, RAM, GPU/VRAM &amp; Active Blockers ({openBlockers.length})
          </h3>
          <span className="font-mono text-[11px] text-[var(--bw-muted)]">
            {pcHw?.connected ? `LIVE PC: ${pcHw.bridgeHost}` : 'PC BRIDGE OFFLINE (Awaiting Live Telemetry)'}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1">
            <div className="text-[11px] text-[var(--bw-muted)] font-medium">RAM · GPU · VRAM</div>
            <div className="font-mono font-semibold text-[var(--bw-text)] tabular-nums">
              RAM: {pcHw?.hardware ? `${pcHw.hardware.ramUsedGb}/${pcHw.hardware.ramTotalGb} GB` : 'Awaiting PC'}
            </div>
            <div className="font-mono text-[11px] text-[var(--bw-muted)] tabular-nums">
              GPU: {pcHw?.hardware?.gpuPercent != null ? `${pcHw.hardware.gpuPercent}%` : '—'} · VRAM:{' '}
              {pcHw?.hardware?.vramTotalGb != null
                ? `${pcHw.hardware.vramUsedGb}/${pcHw.hardware.vramTotalGb} GB`
                : pcHw?.hardware?.gpuName ?? 'Awaiting PC'}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1">
            <div className="text-[11px] text-[var(--bw-muted)] font-medium">All PC Drives Disk Space</div>
            {pcHw?.hardware?.disks && pcHw.hardware.disks.length > 0 ? (
              <div className="space-y-0.5 font-mono text-[11px] tabular-nums">
                {pcHw.hardware.disks.map((d) => (
                  <div key={d.mount} className="flex justify-between gap-2 text-[var(--bw-text)]">
                    <span>{d.mount}</span>
                    <span>{d.freeGb} GB free / {d.totalGb} GB</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[11px] text-[var(--bw-muted)]">Connect PC Bridge to monitor all local drives (C:, D:, G:).</div>
            )}
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1">
            <div className="text-[11px] text-[var(--bw-muted)] font-medium">Open Project Blockers ({openBlockers.length})</div>
            {openBlockers.length === 0 ? (
              <div className="text-emerald-700 dark:text-emerald-400">All tracked blockers verified closed.</div>
            ) : (
              <ul className="space-y-1 text-[11px]">
                {openBlockers.slice(0, 3).map((b) => (
                  <li key={b.id} className="truncate text-[var(--bw-text)]">
                    <span className="font-mono text-red-500 mr-1">[{b.priority}]</span>
                    {b.title} <span className="text-[var(--bw-muted)]">({b.ownerTeam})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Real Compiler & Runtime Log Diagnostics + First Failing Stage Analyzer */}
        <div className="border-t border-[var(--bw-border)] pt-3 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-xs font-bold text-[var(--bw-text)]">
                Real Compiler / Runtime Log Diagnostics (First-Failing-Stage Analyzer)
              </div>
              <div className="text-[11px] text-[var(--bw-muted)]">
                Paste genuine Kronus/BO7 compiler or crash output, or pull live PC build logs ({blockerDiagData?.livePcBuildLogsCount ?? 0} lines streamed). Never marks a blocker GREEN from a report alone.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={diagBusy}
                onClick={() => void runLogDiagnosis(true)}
                className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] disabled:opacity-50"
              >
                {diagBusy ? 'Analyzing...' : `Pull Live PC Build Logs (${blockerDiagData?.livePcBuildLogsCount ?? 0})`}
              </button>
              <button
                type="button"
                onClick={() => setShowAll12Blockers((prev) => !prev)}
                className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
              >
                {showAll12Blockers ? 'Hide All 12 Blockers' : 'Inspect All 12 Blockers'}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <textarea
              rows={2}
              value={logInput}
              onChange={(e) => setLogInput(e.target.value)}
              placeholder="Paste real compiler/linker or BO7 crash log (e.g. 0xc0000005 collision: 4 tiles were missing, ENOSPC, missing techset, GSC runtime error)..."
              aria-label="Compiler or runtime log input"
              className="flex-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2 font-mono text-xs text-[var(--bw-text)]"
            />
            <button
              type="button"
              disabled={diagBusy || logInput.trim().length < 4}
              onClick={() => void runLogDiagnosis(false)}
              className="rounded-md bg-red-600 hover:bg-red-500 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 shrink-0 self-start sm:self-stretch"
            >
              {diagBusy ? 'Diagnosing...' : 'Diagnose Failing Stage'}
            </button>
          </div>

          {diagError && (
            <div role="alert" className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {diagError}
            </div>
          )}

          {latestDiagResult && (
            <div className="rounded-lg border border-orange-500/40 bg-orange-500/10 p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-[var(--bw-text)]">
                  First Failing Stage: {latestDiagResult.firstFailingStageLabel} → Blocker #{latestDiagResult.matchedBlockerRank} ({latestDiagResult.matchedBlockerTitle})
                </strong>
                <span className="font-mono text-[11px] text-orange-700 dark:text-orange-300">
                  Assigned: {latestDiagResult.recommendedAgentId}
                </span>
              </div>
              <div className="font-mono text-[11px] text-[var(--bw-muted)]">
                Signature: {latestDiagResult.matchedSignature} · Excerpt: {latestDiagResult.matchedExcerpt}
              </div>
              <div className="text-[var(--bw-text-secondary)]">
                <strong>Root Cause:</strong> {latestDiagResult.rootCause}
              </div>
              <div className="text-[var(--bw-text-secondary)]">
                <strong>Next Evidence-Based Test:</strong> {latestDiagResult.nextEvidenceBasedTest}
              </div>
              <div className="text-[11px] text-amber-700 dark:text-amber-300">{latestDiagResult.honestyNotice}</div>
            </div>
          )}

          {solverAudit && (
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <strong className={solverAudit.allChecksPassed ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}>
                  Solver Kit Independent Safety Audit: {solverAudit.allChecksPassed ? 'PASSED' : 'FAILED'} ({solverAudit.checks.filter((c) => c.passed).length}/{solverAudit.checks.length})
                </strong>
                <span className="text-[var(--bw-muted)]"> — {solverAudit.honestyVerdict}</span>
              </div>
            </div>
          )}

          {showAll12Blockers && blockerDiagData && (
            <div className="max-h-72 overflow-auto rounded-lg border border-[var(--bw-border)]">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[11px] text-[var(--bw-muted)]">
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Blocker &amp; Root Cause</th>
                    <th className="px-3 py-2">Agent</th>
                    <th className="px-3 py-2">Next Actionable Step</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bw-border)]">
                  {blockerDiagData.blockers.map((b) => (
                    <tr key={b.id} className="align-top">
                      <td className="px-3 py-2 font-mono font-bold text-red-500">#{b.rank}</td>
                      <td className="px-3 py-2">
                        <div className="font-semibold text-[var(--bw-text)]">{b.title}</div>
                        <div className="text-[11px] text-[var(--bw-muted)]">{b.rootCause}</div>
                        {b.latestDiagnosis && (
                          <div className="mt-1 font-mono text-[10px] text-orange-600 dark:text-orange-300">
                            Latest Log: {b.latestDiagnosis.matchedSignature}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">{b.assignedAgentId}</td>
                      <td className="px-3 py-2 text-[11px] text-[var(--bw-text-secondary)]">{b.nextActionableStep}</td>
                      <td className="px-3 py-2 font-mono text-[10px] whitespace-nowrap">{b.classification}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* TAB 1: TOOL HEALTH & AUTO-REPAIR */}
      {workspaceTab === 'health' && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] overflow-hidden">
          {/* Compact Tabular Summary & Filter Toolbar */}
          <div className="border-b border-[var(--bw-border)] p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {(['ALL', 'GREEN', 'YELLOW', 'RED', 'GRAY'] as const).map((key) => {
                const count = key === 'ALL' ? summary.total : summary[key];
                const active = statusFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusFilter(key)}
                    className={`rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-red-500 bg-red-500/10'
                        : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)] hover:bg-[var(--bw-surface-hover)]'
                    }`}
                  >
                    <div className="text-[11px] font-medium text-[var(--bw-muted)]">
                      {key === 'ALL' ? 'All Audited' : key}
                    </div>
                    <div
                      className={`mt-0.5 font-mono text-2xl font-bold tabular-nums ${
                        key === 'ALL' ? 'text-[var(--bw-text)]' : STATUS_TEXT_COLOR[key]
                      }`}
                    >
                      {count}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--bw-muted)]">
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                <select
                  aria-label="Filter tools by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat === 'ALL' ? 'All Categories' : cat}
                    </option>
                  ))}
                </select>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {AGENTS_LIST.map((a) => `${a} (${tools.filter((t) => t.assignedAgent === a).length})`).join(' · ')}
                </span>
              </div>

              <div className="relative sm:w-72 shrink-0">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--bw-muted)]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search tool, script path, agent..."
                  aria-label="Search audited tools"
                  className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] pl-8 pr-3 py-1.5 text-xs text-[var(--bw-text)]"
                />
              </div>
            </div>
          </div>

          {/* High-Density Hairline Tool Rows */}
          <div className="divide-y divide-[var(--bw-border)]">
            {filteredTools.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--bw-muted)]">
                No tools match the current filter. Clear your search or select All Audited.
              </div>
            ) : (
              filteredTools.map((tool) => (
                <div
                  key={tool.id}
                  className="p-4 sm:px-5 hover:bg-[var(--bw-surface-hover)]/40 transition-colors space-y-2"
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className={`font-mono text-xs font-bold tabular-nums ${STATUS_TEXT_COLOR[tool.status]}`}>
                          {tool.status}
                        </span>
                        <span aria-hidden="true" className="text-[var(--bw-border)]">/</span>
                        <span className="font-semibold text-[var(--bw-text)]">{tool.name}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--bw-muted)] font-mono">
                        <span>{tool.source}</span>
                        <span aria-hidden="true">·</span>
                        <span>{tool.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{tool.language}</span>
                        <span aria-hidden="true">·</span>
                        <span>Owner: {tool.assignedAgent}</span>
                        <span aria-hidden="true">·</span>
                        <span className="break-all">{tool.path}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void runAction(tool.id, 'retest')}
                        disabled={busyId !== null}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Retest
                      </button>
                      <button
                        type="button"
                        onClick={() => void runAction(tool.id, 'dep-check')}
                        disabled={busyId !== null}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap"
                      >
                        <ShieldCheck className="h-3 w-3" />
                        Deps
                      </button>
                      {tool.status === 'RED' && (
                        <button
                          type="button"
                          onClick={() => void runAction(tool.id, 'repair')}
                          disabled={busyId !== null}
                          className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 whitespace-nowrap"
                        >
                          <Wrench className="h-3 w-3" />
                          Repair
                        </button>
                      )}
                      {tool.status !== 'GRAY' && (
                        <button
                          type="button"
                          onClick={() => void runAction(tool.id, 'archive')}
                          disabled={busyId !== null}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs font-medium text-[var(--bw-muted)] hover:text-[var(--bw-text)] whitespace-nowrap"
                        >
                          <Archive className="h-3 w-3" />
                          Archive
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs font-mono text-[var(--bw-text-secondary)]">
                    {tool.lastLog}
                  </p>
                  {tool.issues.length > 0 && (
                    <div className="text-xs text-amber-700 dark:text-amber-300 space-y-0.5">
                      {tool.issues.map((iss) => (
                        <div key={iss}>Note: {iss}</div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* TAB 2: COMBINED LIVE IN-GAME TOOL SUITE (ALL CODS 2003-2025, HALO & SHOOTERS) */}
      {workspaceTab === 'live-suite' && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between border-b border-[var(--bw-border)] pb-4">
            <div className="space-y-1">
              <h3 className="font-display text-base font-bold text-[var(--bw-text)]">
                Combined Live In-Game Tool Suite (Single Drop-In Bundle)
              </h3>
              <p className="text-xs text-[var(--bw-muted)]">
                Merges Rules Menu, Weapon/Entity Spawner, Collision Inspector, RTX 3060 FPS Governor, Script Debugger, and Map Hot-Swap into one unified in-game script tailored to your selected game engine.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {[
                { id: 'all' as const, label: `All (${COD_GAME_PROFILES.length})` },
                { id: 'cod' as const, label: `Call of Duty: COD 1–BO7 (${codCount})` },
                { id: 'halo' as const, label: 'Halo (2)' },
                { id: 'shooter' as const, label: 'Other Shooters (9)' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setLiveFranchise(f.id);
                    const nextList = getGamesByFranchise(f.id);
                    if (nextList.length > 0 && !nextList.some((g) => g.gameId === selectedGameId)) {
                      void rebuildLiveBundle(nextList[0].gameId, selectedModules, hotkey);
                    }
                  }}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    liveFranchise === f.id
                      ? 'bg-red-600 text-white'
                      : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left column: Game selector + 6 combined modules */}
            <div className="lg:col-span-5 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="live-game-select" className="block text-xs font-medium text-[var(--bw-muted)] mb-1">
                    Target Game (Live In-Game Host)
                  </label>
                  <select
                    id="live-game-select"
                    value={selectedGameId}
                    onChange={(e) => void rebuildLiveBundle(e.target.value, selectedModules, hotkey)}
                    className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs text-[var(--bw-text)]"
                  >
                    {liveGamesList.map((g) => (
                      <option key={g.gameId} value={g.gameId}>
                        [{g.releaseYear}] {g.title} ({g.engineId})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="live-hotkey-input" className="block text-xs font-medium text-[var(--bw-muted)] mb-1">
                    Toggle Hotkey
                  </label>
                  <input
                    id="live-hotkey-input"
                    type="text"
                    value={hotkey}
                    onChange={(e) => void rebuildLiveBundle(selectedGameId, selectedModules, e.target.value)}
                    className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 font-mono text-xs text-[var(--bw-text)]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--bw-text)]">
                    Combined Live Modules ({selectedModules.length}/{LIVE_INGAME_TOOL_MODULES.length})
                  </span>
                  <span className="font-mono text-[var(--bw-muted)] tabular-nums">
                    Est. Overhead: {liveBundle.totalEstimatedOverheadMs.toFixed(2)} ms/frame
                  </span>
                </div>
                <div className="divide-y divide-[var(--bw-border)] rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)]">
                  {LIVE_INGAME_TOOL_MODULES.map((mod) => {
                    const checked = selectedModules.includes(mod.id);
                    return (
                      <label
                        key={mod.id}
                        className="flex items-start gap-3 p-3 cursor-pointer hover:bg-[var(--bw-surface-hover)]/50 transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleModule(mod.id)}
                          className="mt-0.5 h-4 w-4 accent-red-600 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[var(--bw-text)]">{mod.name}</span>
                            <span className="font-mono text-[11px] text-[var(--bw-muted)] tabular-nums shrink-0">
                              {mod.hotkey} · {mod.estimatedOverheadMs}ms
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--bw-muted)] leading-relaxed">
                            {mod.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right column: Generated Live Script + Bridge CLI + Honesty Status */}
            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="text-sm font-semibold text-[var(--bw-text)]">
                      {liveBundle.gameTitle}
                    </div>
                    <div className="text-xs font-mono text-[var(--bw-muted)]">
                      {liveBundle.engineId} · {liveBundle.overlayType} · {liveBundle.primaryScriptLanguage} · Hotkey {liveBundle.hotkey}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(liveBundle.primaryScriptContent);
                        setCopiedScript(true);
                        window.setTimeout(() => setCopiedScript(false), 1800);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copiedScript ? 'Copied' : 'Copy Script'}
                    </button>
                    <button
                      type="button"
                      onClick={downloadScriptFile}
                      className="inline-flex items-center gap-1.5 rounded-md bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download {liveBundle.primaryScriptFilename}
                    </button>
                  </div>
                </div>

                <div className="text-xs text-[var(--bw-text-secondary)]">
                  <strong>Live Hook Protocol:</strong> {liveBundle.hookMethod}
                </div>

                <pre className="max-h-72 overflow-auto rounded-md border border-[var(--bw-border)] bg-[#0B0F17] p-3 font-mono text-[11px] leading-relaxed text-[#E6ECF5]">
                  {liveBundle.primaryScriptContent}
                </pre>

                <div className="flex items-start gap-2 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 text-xs">
                  <Terminal className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1">
                    <div className="font-medium text-[var(--bw-text)]">Local PC Live Bridge Command</div>
                    <code className="block font-mono text-[11px] text-[var(--bw-muted)] break-all">
                      {liveBundle.companionBridgeCommand}
                    </code>
                  </div>
                </div>

                <div className="flex flex-col gap-1 border-t border-[var(--bw-border)] pt-2.5 text-xs text-[var(--bw-muted)]">
                  <div>
                    <strong className="text-emerald-600 dark:text-emerald-400">Offline Generator: GREEN</strong>
                    <span aria-hidden="true"> · </span>
                    <strong className="text-amber-600 dark:text-amber-400">Live In-Game Execution: YELLOW</strong>
                    <span aria-hidden="true"> · </span>
                    <span>{liveBundle.verificationStatus.reason}</span>
                  </div>
                  <div>{liveBundle.antiCheatComplianceNote}</div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: COMPLETE 31-GAME ENGINE & CONVERTER MATRIX (COD 1 -> BO7 + HALO + SHOOTERS) */}
      {workspaceTab === 'matrix' && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] overflow-hidden">
          <div className="border-b border-[var(--bw-border)] p-4 sm:p-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all' as const, label: `All Titles (${COD_GAME_PROFILES.length})` },
                { id: 'cod' as const, label: `Call of Duty 2003–2025 (${codCount})` },
                { id: 'halo' as const, label: 'Halo Series (2)' },
                { id: 'shooter' as const, label: 'Halo & Other Shooters (9)' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMatrixFilter(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    matrixFilter === tab.id
                      ? 'bg-red-600 text-white'
                      : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="relative sm:w-72">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--bw-muted)]" />
              <input
                type="search"
                value={matrixSearch}
                onChange={(e) => setMatrixSearch(e.target.value)}
                placeholder="Filter by title, year, engine..."
                aria-label="Filter supported game engines"
                className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] pl-8 pr-3 py-1.5 text-xs text-[var(--bw-text)]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[11px] font-semibold text-[var(--bw-muted)]">
                  <th className="py-2.5 px-4">Year</th>
                  <th className="py-2.5 px-4">Game Title</th>
                  <th className="py-2.5 px-4">Engine / VM</th>
                  <th className="py-2.5 px-4">Live In-Game Hook</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bw-border)]">
                {matrixGames.map((g) => (
                  <tr key={g.gameId} className="hover:bg-[var(--bw-surface-hover)]/40 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-[var(--bw-muted)] whitespace-nowrap">
                      {g.releaseYear}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[var(--bw-text)]">{g.title}</div>
                      <div className="text-[11px] text-[var(--bw-muted)]">
                        {g.era} · {g.supportedModes.join(', ')}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[var(--bw-text-secondary)] whitespace-nowrap">
                      <div>{g.engineId}</div>
                      <div className="text-[11px] text-[var(--bw-muted)]">{g.scriptVm}</div>
                    </td>
                    <td className="py-3 px-4 text-[var(--bw-text-secondary)] max-w-xs">
                      <div className="font-medium text-[var(--bw-text)]">{g.liveHook.overlayType}</div>
                      <div className="text-[11px] text-[var(--bw-muted)]">{g.liveHook.hookMethod}</div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setWorkspaceTab('live-suite');
                            void rebuildLiveBundle(g.gameId, selectedModules, g.liveHook.hotkey);
                          }}
                          className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
                        >
                          Live Script
                        </button>
                        {onOpenConverterForGame && (
                          <button
                            type="button"
                            onClick={() => onOpenConverterForGame(g.gameId, g.sampleMaps[0]?.id)}
                            className="rounded-md bg-red-600 hover:bg-red-500 px-2.5 py-1 text-xs font-semibold text-white"
                          >
                            Convert Map
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
