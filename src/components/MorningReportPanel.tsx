import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  Sunrise,
  TrendingUp,
} from 'lucide-react';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

interface MorningReportRecord {
  id: string;
  generatedAt: string;
  triggeredBy: string;
  periodHours: number;
  workCompletedOvernight: Array<{ id: string; title: string; source: string; completedAt: string }>;
  mapsReadyForTesting: Array<{ mapId: string; name: string; offlineReadinessPct: number; buildVersion: string }>;
  remainingBlockers: Array<{ id: string; title: string; priority: string; status: string; ownerTeam: string }>;
  agentActivity: {
    totalRegistered: number;
    connectedNow: number;
    activeWorkers: number;
    codexFleetCount: number;
    ollamaExcludedFromDev: true;
    missingCompletionReports: number;
    summary: string;
  };
  buildAndTestResults: {
    offlineCompiledMaps: number;
    totalMaps: number;
    verifiedRepairs: number;
    rolledBackRepairs: number;
    latestDiagnosticsRunAt: string | null;
  };
  requiredOwnerActions: Array<{ id: string; category: string; title: string; reason: string }>;
  changesSincePrevious: {
    previousReportId: string | null;
    previousGeneratedAt: string | null;
    completedTasksDelta: number;
    openBlockersDelta: number;
    avgMapReadinessDeltaPct: number;
    newMapsDiscoveredCount: number;
    summary: string;
  };
}

export const MorningReportPanel: React.FC = () => {
  const [latest, setLatest] = useState<MorningReportRecord | null>(null);
  const [history, setHistory] = useState<MorningReportRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    try {
      const res = await station2Fetch('/api/command-center/morning-report', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = (await res.json()) as {
          latest?: MorningReportRecord | null;
          history?: MorningReportRecord[];
        };
        setLatest(data.latest ?? null);
        if (Array.isArray(data.history)) setHistory(data.history);
      }
    } catch {
      // Keep cached report
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  async function generateReport() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/morning-report/generate', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        report?: MorningReportRecord;
        history?: MorningReportRecord[];
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? 'Sign in as Hub Owner or approved Editor to generate a Morning Report.');
      } else {
        if (data.report) setLatest(data.report);
        if (Array.isArray(data.history)) setHistory(data.history);
      }
    } catch {
      setErrorMsg('Failed contacting Morning Report endpoint.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
            <Sunrise className="h-4 w-4 text-amber-500 shrink-0" />
            <span>Automated Morning Report</span>
          </h3>
          <p className="text-xs text-[var(--bw-muted)]">
            Overnight completed work, playtest-ready maps, remaining blockers, agent status, and exact diff since the previous report.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void generateReport()}
          className="inline-flex items-center gap-1.5 rounded-md bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap self-start sm:self-auto disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
          {busy ? 'Generating...' : 'Generate Morning Report'}
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {!latest ? (
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 text-xs text-[var(--bw-muted)] flex items-center gap-2">
          <ClipboardList className="h-4 w-4 shrink-0 text-amber-500" />
          <span>No Morning Report generated yet. Click &ldquo;Generate Morning Report&rdquo; to capture your real Station 2 baseline and daily delta.</span>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Diff Since Previous Report */}
          <div className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-3.5 py-2.5 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between text-xs">
            <div className="flex items-start gap-2 text-sky-900 dark:text-sky-200">
              <TrendingUp className="h-4 w-4 shrink-0 mt-0.5 text-sky-500" />
              <span>{latest.changesSincePrevious.summary}</span>
            </div>
            <span className="font-mono text-[11px] text-[var(--bw-muted)] shrink-0 tabular-nums">
              {new Date(latest.generatedAt).toLocaleString()} ({history.length} saved)
            </span>
          </div>

          {/* 4-Column Crisp Telemetry Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
              <div className="text-[11px] text-[var(--bw-muted)]">Overnight Completed</div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--bw-text)]">
                {latest.workCompletedOvernight.length}
              </div>
              <div className="text-[11px] text-[var(--bw-muted)]">
                Delta: {latest.changesSincePrevious.completedTasksDelta >= 0 ? '+' : ''}
                {latest.changesSincePrevious.completedTasksDelta}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
              <div className="text-[11px] text-[var(--bw-muted)]">Maps Ready for Testing</div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--bw-text)]">
                {latest.mapsReadyForTesting.length} / {latest.buildAndTestResults.totalMaps}
              </div>
              <div className="text-[11px] text-[var(--bw-muted)]">
                Compiled offline: {latest.buildAndTestResults.offlineCompiledMaps}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
              <div className="text-[11px] text-[var(--bw-muted)]">Remaining Blockers</div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--bw-text)]">
                {latest.remainingBlockers.length}
              </div>
              <div className="text-[11px] text-[var(--bw-muted)]">
                Delta: {latest.changesSincePrevious.openBlockersDelta >= 0 ? '+' : ''}
                {latest.changesSincePrevious.openBlockersDelta}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
              <div className="text-[11px] text-[var(--bw-muted)]">AI Collective Activity</div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--bw-text)]">
                {latest.agentActivity.connectedNow}/{latest.agentActivity.totalRegistered}
              </div>
              <div className="text-[11px] text-[var(--bw-muted)]">
                Codex Fleet: {latest.agentActivity.codexFleetCount} · Missing: {latest.agentActivity.missingCompletionReports}
              </div>
            </div>
          </div>

          {/* Required Owner Actions & Playtest-Ready Maps */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
              <div className="text-xs font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                Required Owner Actions ({latest.requiredOwnerActions.length})
              </div>
              {latest.requiredOwnerActions.length === 0 ? (
                <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  No owner intervention currently required.
                </p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {latest.requiredOwnerActions.slice(0, 5).map((act) => (
                    <li key={act.id} className="border-b border-[var(--bw-border)] pb-1.5 last:border-none last:pb-0">
                      <div className="font-medium text-[var(--bw-text)]">{act.title}</div>
                      <div className="text-[11px] text-[var(--bw-muted)]">{act.reason}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
              <div className="text-xs font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                Completed Overnight &amp; Build Results
              </div>
              <div className="text-[11px] font-mono text-[var(--bw-muted)]">
                Repairs Verified: {latest.buildAndTestResults.verifiedRepairs} · Rolled Back:{' '}
                {latest.buildAndTestResults.rolledBackRepairs} · Ollama Excluded: YES
              </div>
              {latest.workCompletedOvernight.length === 0 ? (
                <p className="text-xs text-[var(--bw-muted)]">
                  No completed AI Mesh tasks recorded in the last 24 hours.
                </p>
              ) : (
                <ul className="space-y-1 text-xs">
                  {latest.workCompletedOvernight.slice(0, 5).map((t) => (
                    <li key={t.id} className="text-[var(--bw-text-secondary)] truncate">
                      • {t.title} <span className="font-mono text-[10px] text-[var(--bw-muted)]">({t.source})</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
