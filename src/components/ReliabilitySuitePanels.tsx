import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  BookOpen,
  Bug,
  CheckCircle2,
  Cpu,
  Database,
  HardDrive,
  HeartPulse,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Wrench,
} from 'lucide-react';
import type {
  AgentHealthHeartbeat,
  AssetConversionFailure,
  CompilerRepairCandidate,
  DiagnosticCategory,
  DriveStorageStatus,
  IncrementalBuildPlan,
  InGameDiagnosticEvent,
  KnowledgeBaseEntry,
  MobileTelemetryState,
  ReferenceBuildSnapshot,
  RegressionEvaluationResult,
  SmartFpsAnalysis,
  SourceAssetInput,
  StorageArtifactCandidate,
  ToolUpdatePackage,
} from '../../compiler_tools/reliabilityEngine';
import { station2Fetch } from '../services/station2Session';

interface ReliabilitySnapshot {
  phase1Failures: AssetConversionFailure[];
  phase1Repairs: CompilerRepairCandidate[];
  phase2Diagnostics: InGameDiagnosticEvent[];
  phase3ReferenceBuilds: ReferenceBuildSnapshot[];
  phase3RegressionResults: RegressionEvaluationResult[];
  phase5Assets: SourceAssetInput[];
  phase5CacheCount: number;
  phase6Heartbeats: AgentHealthHeartbeat[];
  phase6KnowledgeBase: KnowledgeBaseEntry[];
  phase7Drives: DriveStorageStatus[];
  phase7Artifacts: StorageArtifactCandidate[];
  phase9Telemetry: MobileTelemetryState;
  phase9ToolUpdates: ToolUpdatePackage[];
}

function useReliabilitySnapshot() {
  const [data, setData] = useState<ReliabilitySnapshot | null>(null);
  const reload = () => {
    station2Fetch('/api/reliability/state', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: ReliabilitySnapshot | null) => {
        if (d) setData(d);
      })
      .catch(() => {});
  };
  useEffect(() => {
    reload();
  }, []);
  return { data, setData, reload };
}

// ── Phases 1 & 5: Intelligent Compiler Repair + Incremental Compiler ─────────

export const CompilerRepairIncrementalPanel: React.FC = () => {
  const { data } = useReliabilitySnapshot();
  const [repairs, setRepairs] = useState<CompilerRepairCandidate[]>([]);
  const [incPlan, setIncPlan] = useState<IncrementalBuildPlan | null>(null);
  const [mutateId, setMutateId] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data?.phase1Repairs) setRepairs(data.phase1Repairs);
  }, [data]);

  async function runRepair(failureId: string) {
    setBusy(true);
    try {
      const res = await station2Fetch('/api/reliability/compiler-repair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ failureId }),
      });
      if (res.ok) {
        const out = (await res.json()) as { repairs: CompilerRepairCandidate[] };
        setRepairs(out.repairs);
      }
    } finally {
      setBusy(false);
    }
  }

  async function runIncrementalBuild(resume = false) {
    setBusy(true);
    try {
      const res = await station2Fetch('/api/reliability/incremental-build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mapId: 'zm_factory',
          mutateAssetId: mutateId || undefined,
          resumeCheckpointId: resume ? incPlan?.jobId : undefined,
        }),
      });
      if (res.ok) {
        const out = (await res.json()) as { plan: IncrementalBuildPlan };
        setIncPlan(out.plan);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Phase 1: Intelligent Compiler Repair & Asset Dependency Doctor */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Wrench className="h-4 w-4 text-red-500" />
              Phase 1 — Native Compiler Auto-Repair &amp; Asset Dependency Doctor
            </h2>
            <p className="text-xs text-[var(--bw-muted)] mt-0.5">
              Diagnoses failed conversions, traces missing textures/models/sounds/collision, generates isolated repair candidates, retests automatically, and preserves known-good builds.
            </p>
          </div>
          <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
            Known-Good Protected
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {(data?.phase1Failures ?? []).map((fail) => {
            const candidate = repairs.find((r) => r.failureId === fail.id);
            return (
              <div
                key={fail.id}
                className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-red-500">{fail.errorCode}</span>
                    <span className="font-mono text-[10px] text-[var(--bw-muted)]">{fail.mapId} • {fail.assetKind}</span>
                  </div>
                  <div className="text-xs font-semibold text-[var(--bw-text)]">{fail.assetName}</div>
                  <p className="text-xs text-[var(--bw-muted)]">{fail.message}</p>
                  {fail.missingDependencies.length > 0 && (
                    <div className="text-[11px] font-mono text-amber-700 dark:text-amber-300">
                      Missing Deps: {fail.missingDependencies.join(', ')}
                    </div>
                  )}
                  {candidate && (
                    <div className="rounded border border-emerald-500/30 bg-emerald-500/10 p-2 text-[11px] text-emerald-700 dark:text-emerald-300 space-y-1">
                      <div className="font-semibold">
                        {candidate.retestPassed ? 'Isolated Repair Retest PASSED' : 'Quarantined'}
                      </div>
                      <div>{candidate.isolatedPatchSummary}</div>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runRepair(fail.id)}
                  className="w-full rounded-md bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {candidate ? 'Re-Run Isolated Repair & Retest' : 'Diagnose, Repair & Retest'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Phase 5: Incremental Compiler (SHA-256 Hash Cache + Single-Linker Lock) */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Database className="h-4 w-4 text-sky-500" />
              Phase 5 — Incremental Compiler &amp; Single-Linker Queue
            </h2>
            <p className="text-xs text-[var(--bw-muted)] mt-0.5">
              SHA-256 hashes source assets, tracks dependency invalidation, skips verified unchanged assets, prevents conflicting linker jobs, and resumes interrupted builds.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Simulate modified asset"
              value={mutateId}
              onChange={(e) => setMutateId(e.target.value)}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            >
              <option value="">No source edits (100% cache hit after 1st run)</option>
              {(data?.phase5Assets ?? []).map((a) => (
                <option key={a.assetId} value={a.assetId}>
                  Modify: {a.assetId}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runIncrementalBuild(false)}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Play className="h-3.5 w-3.5" />
              Run Incremental Build
            </button>
          </div>
        </div>

        {incPlan && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
              <div className="text-[11px] text-[var(--bw-muted)]">Rebuilt Assets</div>
              <div className="font-mono text-lg font-bold text-[var(--bw-text)]">{incPlan.rebuiltAssets.length}/{incPlan.totalAssets}</div>
            </div>
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
              <div className="text-[11px] text-[var(--bw-muted)]">Cached Skipped</div>
              <div className="font-mono text-lg font-bold text-emerald-500">{incPlan.cachedSkippedAssets.length}</div>
            </div>
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
              <div className="text-[11px] text-[var(--bw-muted)]">Build Time Saved</div>
              <div className="font-mono text-lg font-bold text-sky-500">{incPlan.timeSavedPct}%</div>
            </div>
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
              <div className="text-[11px] text-[var(--bw-muted)]">Single-Linker Lock</div>
              <div className="font-mono text-xs font-bold text-emerald-500 mt-1">
                {incPlan.linkerLockAcquired ? 'ACQUIRED • CLEAN' : 'LOCKED'}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

// ── Phases 2 & 3: In-Game Debugger + Automatic Regression Laboratory ─────────

export const InGameDebuggerAndRegressionPanel: React.FC = () => {
  const { data } = useReliabilitySnapshot();
  const [diagnostics, setDiagnostics] = useState<InGameDiagnosticEvent[]>([]);
  const [regressions, setRegressions] = useState<RegressionEvaluationResult[]>([]);
  const [category, setCategory] = useState<DiagnosticCategory>('script_error');
  const [mapId, setMapId] = useState('zm_factory');
  const [summaryInput, setSummaryInput] = useState('Perk machine trigger missed bind on Round 3');
  const [refId, setRefId] = useState('ref-giant-v1');
  const [candFps, setCandFps] = useState(92);
  const [candVram, setCandVram] = useState(8.1);
  const [candCrash, setCandCrash] = useState(false);

  useEffect(() => {
    if (data?.phase2Diagnostics) setDiagnostics(data.phase2Diagnostics);
    if (data?.phase3RegressionResults) setRegressions(data.phase3RegressionResults);
  }, [data]);

  async function recordDiagnostic(e: React.FormEvent) {
    e.preventDefault();
    const res = await station2Fetch('/api/reliability/ingame-diagnostics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mapId, category, summary: summaryInput, authorizedSession: true }),
    });
    if (res.ok) {
      const out = (await res.json()) as { diagnostics: InGameDiagnosticEvent[] };
      setDiagnostics(out.diagnostics);
    }
  }

  async function runRegressionLab() {
    const res = await station2Fetch('/api/reliability/regression-lab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        referenceId: refId,
        avgFps: candFps,
        vramGb: candVram,
        crashDetected: candCrash,
      }),
    });
    if (res.ok) {
      const out = (await res.json()) as { history: RegressionEvaluationResult[] };
      setRegressions(out.history);
    }
  }

  return (
    <div className="space-y-6">
      {/* Phase 2: In-Game Diagnostic Engine */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div>
          <h3 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
            <Bug className="h-4 w-4 text-red-500" />
            Phase 2 — In-Game Debugger &amp; Diagnostic Engine
          </h3>
          <p className="text-xs text-[var(--bw-muted)] mt-0.5">
            Ingests authorized private-match telemetry (script errors, missing assets, crashes, navmesh/collision/weapon faults) and routes directly into Tool Doctor &amp; Blocker Doctor.
          </p>
        </div>

        <form onSubmit={(e) => void recordDiagnostic(e)} className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
          <select
            aria-label="Diagnostic map"
            value={mapId}
            onChange={(e) => setMapId(e.target.value)}
            className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-2 text-xs text-[var(--bw-text)]"
          >
            <option value="zm_factory">The Giant (zm_factory)</option>
            <option value="zombie_theater">Kino der Toten (zombie_theater)</option>
            <option value="zm_mustafar">Mustafar (zm_mustafar)</option>
            <option value="mp_alien_town">Point of Contact (Extinction)</option>
          </select>
          <select
            aria-label="Diagnostic category"
            value={category}
            onChange={(e) => setCategory(e.target.value as DiagnosticCategory)}
            className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-2 text-xs text-[var(--bw-text)]"
          >
            <option value="script_error">Script Error (GSC/Lua)</option>
            <option value="missing_asset">Missing Asset</option>
            <option value="broken_function">Broken Gameplay Function</option>
            <option value="crash">Runtime Crash</option>
            <option value="navmesh_ai">Zombie Navigation / AI</option>
            <option value="collision">Havok Collision</option>
            <option value="weapon_fx">Weapon / Audio FX</option>
          </select>
          <input
            type="text"
            value={summaryInput}
            onChange={(e) => setSummaryInput(e.target.value)}
            aria-label="Diagnostic summary"
            className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-2 text-xs text-[var(--bw-text)]"
          />
          <button
            type="submit"
            className="rounded-md bg-red-600 hover:bg-red-500 px-3 py-2 text-xs font-semibold text-white"
          >
            Ingest &amp; Route to Doctors
          </button>
        </form>

        {diagnostics.length > 0 && (
          <div className="space-y-2">
            {diagnostics.slice(0, 4).map((d) => (
              <div key={d.id} className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--bw-text)]">
                    [{d.mapId}] {d.summary}
                  </span>
                  <span className="font-mono text-[10px] text-amber-700 dark:text-amber-300">
                    Tool: {d.linkedToolDoctorId} • Blocker: {d.linkedBlockerId}
                  </span>
                </div>
                <p className="text-[var(--bw-muted)]">{d.recommendedAction}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Phase 3: Automatic Regression Laboratory */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div>
          <h3 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-500" />
            Phase 3 — Automatic Regression Laboratory &amp; Quarantine
          </h3>
          <p className="text-xs text-[var(--bw-muted)] mt-0.5">
            Compares candidate builds against known-good reference builds, auto-quarantines gameplay/visual/FPS/VRAM regressions, and prepares instant rollback packages.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] text-[var(--bw-muted)] mb-1">Reference Build</label>
            <select
              value={refId}
              onChange={(e) => setRefId(e.target.value)}
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            >
              {(data?.phase3ReferenceBuilds ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.mapId} ({r.avgFps} FPS ref)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-[var(--bw-muted)] mb-1">Candidate Avg FPS</label>
            <input
              type="number"
              value={candFps}
              onChange={(e) => setCandFps(Number(e.target.value))}
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs font-mono text-[var(--bw-text)]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--bw-muted)] mb-1">Candidate VRAM (GB)</label>
            <input
              type="number"
              step="0.1"
              value={candVram}
              onChange={(e) => setCandVram(Number(e.target.value))}
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs font-mono text-[var(--bw-text)]"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--bw-text)] pb-1.5">
            <input type="checkbox" checked={candCrash} onChange={(e) => setCandCrash(e.target.checked)} />
            <span>Crash detected</span>
          </label>
          <button
            type="button"
            onClick={() => void runRegressionLab()}
            className="rounded-md bg-red-600 hover:bg-red-500 px-3 py-2 text-xs font-semibold text-white"
          >
            Compare &amp; Guard
          </button>
        </div>

        {regressions.length > 0 && (
          <div className="space-y-2">
            {regressions.slice(0, 3).map((res) => (
              <div
                key={res.candidateId}
                className={`rounded-lg border p-3 text-xs space-y-1 ${
                  res.passed
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  <span>
                    {res.mapId} — {res.passed ? 'PASS (No Regression)' : 'QUARANTINED (Regression Detected)'}
                  </span>
                  <span className="font-mono text-[10px]">
                    Rollback Ready: {res.rollbackPackage.packageId}
                  </span>
                </div>
                {res.regressions.map((r) => (
                  <div key={r}>• {r}</div>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

// ── Phase 4: Smart FPS Bottleneck Analyzer (RTX 3060 12GB / i7-12700F / 48GB) ─

export const SmartFpsBottleneckPanel: React.FC = () => {
  const [analysis, setAnalysis] = useState<SmartFpsAnalysis | null>(null);
  const [busy, setBusy] = useState(false);

  async function runAnalyze() {
    setBusy(true);
    try {
      const res = await station2Fetch('/api/reliability/fps-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mapId: 'zm_mustafar', avgFps: 68, vramUsedGb: 9.7, drawCalls: 2890, triangles: 1650000 }),
      });
      if (res.ok) {
        const out = (await res.json()) as { analysis: SmartFpsAnalysis };
        setAnalysis(out.analysis);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="border border-[#222D40] bg-[#111723] rounded-lg p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Cpu className="h-4 w-4 text-sky-400" />
            Phase 4 — Smart FPS Bottleneck Analyzer (RTX 3060 12GB • i7-12700F • 48GB RAM)
          </h3>
          <p className="text-xs text-[#8C9AB0] mt-0.5">
            Identifies expensive geometry, draw calls, VRAM pressure, and script ticks while preserving original map visuals.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void runAnalyze()}
          disabled={busy}
          className="rounded-md bg-[#DC2626] hover:bg-[#B91C1C] px-3.5 py-2 text-xs font-semibold text-white shrink-0"
        >
          {busy ? 'Analyzing Bottlenecks...' : 'Analyze RTX 3060 Bottlenecks'}
        </button>
      </div>

      {analysis && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-amber-300">
              Primary Bottleneck: {analysis.primaryBottleneck}
            </span>
            <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-emerald-300">
              Est. Post-Opt: {analysis.estimatedPostOptFps} FPS ({analysis.tierStatus})
            </span>
            <span className="text-[#8C9AB0]">{analysis.sourceNotice}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {analysis.recommendations.map((rec) => (
              <div key={rec.area} className="rounded border border-[#1E283A] bg-[#0B0F17] p-3 text-xs space-y-1">
                <div className="flex items-center justify-between font-semibold text-white">
                  <span>{rec.area}</span>
                  <span className="font-mono text-[#4ADE80]">+{rec.expectedGainFps} FPS</span>
                </div>
                <p className="text-[#9AA8BE]">{rec.action}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};

// ── Phase 6: AI Self-Healing System & Shared AI Knowledge Base ───────────────

export const AIRecoveryKnowledgePanel: React.FC = () => {
  const { data } = useReliabilitySnapshot();
  const [heartbeats, setHeartbeats] = useState<AgentHealthHeartbeat[]>([]);
  const [kb, setKb] = useState<KnowledgeBaseEntry[]>([]);
  const [reassignments, setReassignments] = useState<
    Array<{ abandonedJobId: string; fromAgent: string; reassignedTo: string; reason: string }>
  >([]);
  const [proposal, setProposal] = useState('ship raw .gscc inside scripts/compiled/');
  const [proposalCheck, setProposalCheck] = useState<{ blocked: boolean; matchingEntry?: KnowledgeBaseEntry } | null>(null);

  useEffect(() => {
    if (data?.phase6Heartbeats) setHeartbeats(data.phase6Heartbeats);
    if (data?.phase6KnowledgeBase) setKb(data.phase6KnowledgeBase);
  }, [data]);

  async function runSelfHealing() {
    const res = await station2Fetch('/api/reliability/ai-recovery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'recover' }),
    });
    if (res.ok) {
      const out = (await res.json()) as {
        heartbeats: AgentHealthHeartbeat[];
        recovery: { reassignments: typeof reassignments };
      };
      setHeartbeats(out.heartbeats);
      setReassignments(out.recovery.reassignments);
    }
  }

  async function checkProposal() {
    const res = await station2Fetch('/api/reliability/ai-recovery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'check-approach', proposedApproach: proposal }),
    });
    if (res.ok) {
      setProposalCheck((await res.json()) as { blocked: boolean; matchingEntry?: KnowledgeBaseEntry });
    }
  }

  return (
    <div className="space-y-6">
      {/* Self-Healing Recovery */}
      <section className="rounded-lg border border-[#222D40] bg-[#111723] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <HeartPulse className="h-4 w-4 text-emerald-400" />
              Phase 6 — Autonomous AI Self-Healing Recovery ($0 Spend Locked)
            </h3>
            <p className="text-xs text-[#8C9AB0] mt-0.5">
              Detects stalled, disconnected, or rate-limited agents and safely reassigns abandoned jobs within free-tier quotas (paid fallback strictly disabled).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runSelfHealing()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#DC2626] hover:bg-[#B91C1C] px-3.5 py-2 text-xs font-semibold text-white shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Recover Stalled Jobs Now
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {heartbeats.map((hb) => (
            <div key={hb.agent} className="rounded border border-[#1E283A] bg-[#0B0F17] p-3 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">{hb.agent}</span>
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                    hb.status === 'online'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {hb.status.toUpperCase()}
                </span>
              </div>
              <div className="text-[11px] text-[#8C9AB0] truncate">
                Job: {hb.activeJobId ?? 'Idle / Reassigned'}
              </div>
              <div className="font-mono text-[10px] text-[#738299]">
                Quota: {hb.freeTierQuotaPctUsed}% • {hb.lastHeartbeatMinutesAgo}m ago
              </div>
            </div>
          ))}
        </div>

        {reassignments.length > 0 && (
          <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200 space-y-1">
            <div className="font-semibold">Safe Autonomous Reassignments Executed (Paid Fallback Blocked):</div>
            {reassignments.map((r) => (
              <div key={r.abandonedJobId}>
                • {r.abandonedJobId}: {r.fromAgent} → <strong>{r.reassignedTo}</strong> ({r.reason})
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Shared AI Knowledge Base */}
      <section className="rounded-lg border border-[#222D40] bg-[#111723] p-5 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-sky-400" />
            Shared AI Knowledge Base (Prevent Repeated Failed Approaches)
          </h3>
          <p className="text-xs text-[#8C9AB0] mt-0.5">
            Checks proposed agent patches against known failed approaches and shares verified solutions across all 7 agents.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={proposal}
            onChange={(e) => setProposal(e.target.value)}
            aria-label="Test proposed AI approach against Shared Knowledge Base"
            className="flex-1 rounded-md border border-[#222D40] bg-[#0B0F17] px-3 py-2 text-xs text-white"
          />
          <button
            type="button"
            onClick={() => void checkProposal()}
            className="rounded-md bg-[#1A2232] hover:bg-[#243044] px-3.5 py-2 text-xs font-semibold text-white shrink-0"
          >
            Check Before Executing
          </button>
        </div>

        {proposalCheck && (
          <div
            className={`rounded-md border p-3 text-xs ${
              proposalCheck.blocked
                ? 'border-red-500/40 bg-red-500/10 text-red-200'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
            }`}
          >
            {proposalCheck.blocked
              ? `BLOCKED REPEATED FAILURE: Matches "${proposalCheck.matchingEntry?.topic}" — ${proposalCheck.matchingEntry?.summary}`
              : 'No known failed-approach conflict detected — safe to stage.'}
          </div>
        )}

        <div className="space-y-2">
          {kb.slice(0, 5).map((entry) => (
            <div key={entry.id} className="rounded border border-[#1E283A] bg-[#0B0F17] p-3 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-white">{entry.topic}</span>
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                    entry.outcome === 'verified_solution'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-red-500/15 text-red-300'
                  }`}
                >
                  {entry.outcome === 'verified_solution' ? 'VERIFIED SOLUTION' : 'DO NOT REPEAT'}
                </span>
              </div>
              <p className="text-[#9AA8BE]">{entry.summary}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

// ── Phases 7 & 9: Smart Storage Manager + Automatic Update Manager ───────────

export const SmartStorageAndUpdatesPanel: React.FC = () => {
  const { data } = useReliabilitySnapshot();
  const [artifacts, setArtifacts] = useState<StorageArtifactCandidate[]>([]);
  const [updates, setUpdates] = useState<ToolUpdatePackage[]>([]);
  const [storageMsg, setStorageMsg] = useState<string | null>(null);

  useEffect(() => {
    if (data?.phase7Artifacts) setArtifacts(data.phase7Artifacts);
    if (data?.phase9ToolUpdates) setUpdates(data.phase9ToolUpdates);
  }, [data]);

  async function archiveArtifact(artifactId: string) {
    setStorageMsg(null);
    const res = await station2Fetch('/api/reliability/storage-action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'archive', artifactId }),
    });
    const out = (await res.json().catch(() => ({}))) as { artifacts?: StorageArtifactCandidate[]; error?: string };
    if (!res.ok) {
      setStorageMsg(out.error ?? 'Protected artifact blocked.');
    } else if (out.artifacts) {
      setArtifacts(out.artifacts);
      setStorageMsg('Safely archived generated artifact into reversible rollback folder (zero originals deleted).');
    }
  }

  async function toggleUpdate(packageId: string, mode: 'update' | 'rollback') {
    const res = await station2Fetch('/api/reliability/remote-updates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageId, mode }),
    });
    const out = (await res.json().catch(() => ({}))) as { toolUpdates?: ToolUpdatePackage[]; error?: string };
    if (res.ok && out.toolUpdates) {
      setUpdates(out.toolUpdates);
      setStorageMsg(mode === 'update' ? 'Applied staged tool update.' : 'Rolled back tool package safely.');
    } else if (!res.ok) {
      setStorageMsg(out.error ?? 'Sign in as Owner or Editor to manage tool updates.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Phase 7: Smart Storage Manager */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-red-500" />
              Phase 7 — Smart Storage Manager (Zero Original/Backup Deletion)
            </h3>
            <p className="text-xs text-[var(--bw-muted)] mt-0.5">
              Monitors Blackwing drives, predicts build headroom, archives duplicate/obsolete generated builds safely, and hard-locks original assets &amp; backups.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
            <Lock className="h-3 w-3" />
            Originals &amp; Backups Locked
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {(data?.phase7Drives ?? []).map((d) => (
            <div key={d.driveId} className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 text-xs space-y-1">
              <div className="font-semibold text-[var(--bw-text)]">{d.label}</div>
              <div className="font-mono text-sm font-bold text-[var(--bw-text)]">{d.freeGb} GB free</div>
              <div className="text-[11px] text-[var(--bw-muted)]">{d.usedGb}/{d.totalGb} GB used</div>
            </div>
          ))}
        </div>

        {storageMsg && (
          <div role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            {storageMsg}
          </div>
        )}

        <div className="space-y-2">
          {artifacts.map((art) => (
            <div
              key={art.id}
              className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-mono text-[11px] text-[var(--bw-text)] truncate">{art.path}</div>
                <div className="text-[11px] text-[var(--bw-muted)]">
                  {art.kind} • {art.sizeMb} MB {art.protectedOriginalOrBackup ? '• PROTECTED ORIGINAL/BACKUP' : ''}
                </div>
              </div>
              <button
                type="button"
                disabled={art.archived}
                onClick={() => void archiveArtifact(art.id)}
                className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] disabled:opacity-50 shrink-0"
              >
                <Archive className="h-3 w-3" />
                {art.archived ? 'Archived Safely' : art.protectedOriginalOrBackup ? 'Test Delete Lock' : 'Safe Archive'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Phase 9: Automatic Tool Update Manager with Safe Rollback */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3">
        <h3 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-500" />
          Phase 9 — Automatic Tool Update Manager (Pre-Update Snapshot &amp; Rollback)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {updates.map((u) => (
            <div key={u.id} className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2 text-xs">
              <div className="font-semibold text-[var(--bw-text)]">{u.toolName}</div>
              <div className="font-mono text-[11px] text-sky-700 dark:text-sky-300">
                v{u.currentVersion} → v{u.availableVersion} ({u.status})
              </div>
              <p className="text-[var(--bw-muted)]">{u.changelog}</p>
              <div className="flex items-center gap-2 pt-1">
                {u.status !== 'installed' && (
                  <button
                    type="button"
                    onClick={() => void toggleUpdate(u.id, 'update')}
                    className="rounded bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    Update Safely
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void toggleUpdate(u.id, 'rollback')}
                  className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1 text-xs font-medium text-[var(--bw-text)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Rollback
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

// ── Phase 9: Live Mobile Game Telemetry Stream (inside Remote Control) ───────

export const RemoteMobileTelemetryPanel: React.FC = () => {
  const { data } = useReliabilitySnapshot();
  const tel = data?.phase9Telemetry;
  if (!tel) return null;

  return (
    <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-red-500" />
            Phase 9 — Live Mobile Game Telemetry &amp; Owner Notifications
          </h3>
          <p className="text-xs text-[var(--bw-muted)] mt-0.5">
            Streams authorized build progress, FPS/VRAM diagnostics, crash counts, and playable-candidate notifications straight to your phone PWA.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
          <Activity className="h-3.5 w-3.5" />
          {tel.connectedDevices} Authorized Device Stream Ready
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
          <div className="text-[11px] text-[var(--bw-muted)]">Active Build</div>
          <div className="mt-1 text-xs font-semibold text-[var(--bw-text)]">{tel.activeBuildLabel}</div>
          <div className="mt-1 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">{tel.buildProgressPct}% staged</div>
        </div>
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
          <div className="text-[11px] text-[var(--bw-muted)]">Latest FPS (Ref)</div>
          <div className="mt-1 font-mono text-xl font-bold text-[var(--bw-text)]">{tel.latestFps} FPS</div>
        </div>
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
          <div className="text-[11px] text-[var(--bw-muted)]">VRAM Usage</div>
          <div className="mt-1 font-mono text-xl font-bold text-[var(--bw-text)]">{tel.latestVramGb} GB</div>
        </div>
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
          <div className="text-[11px] text-[var(--bw-muted)]">Recorded Crashes</div>
          <div className="mt-1 font-mono text-xl font-bold text-[var(--bw-text)]">{tel.crashCount}</div>
        </div>
      </div>

      <div className="space-y-2">
        {tel.candidateReadyNotifications.map((n) => (
          <div
            key={n.id}
            className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{n.title}</span>
            </div>
            <span className="font-mono text-[10px] text-amber-800 dark:text-amber-300 shrink-0">
              Owner Launch Approval Required
            </span>
          </div>
        ))}
      </div>
    </section>
  );
};
