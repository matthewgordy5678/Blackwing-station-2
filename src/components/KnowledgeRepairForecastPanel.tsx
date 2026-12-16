import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Copy,
  FileUp,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import { getStation2AuthHeaders } from '../services/station2Session';

type PanelMode = 'knowledge' | 'repair' | 'forecast';

interface KnowledgeEntry {
  id: string;
  title: string;
  category: string;
  summary: string;
  details: string;
  tags: string[];
  sourceAgent: string;
  confidence: string;
  linkedMapIds: string[];
  createdAt: string;
}

interface CompactHandoffBrief {
  id: string;
  taskTitle: string;
  targetAgentId: string;
  compactPromptText: string;
  estimatedTokens: number;
  rawContextTokens: number;
  estimatedTokenSavingsPct: number;
}

interface RepairJobRecord {
  id: string;
  title: string;
  source: string;
  status: string;
  assignedAgentId: string;
  reviewerAgentId: string | null;
  proposedFixSummary: string | null;
  backupSnapshotId: string;
  validationWeakenedDetected: boolean;
  rollbackTriggered: boolean;
  rollbackReason: string | null;
  parsedErrors: Array<{ code: string; file?: string; line?: number; message: string }>;
  history: Array<{ timestamp: string; actor: string; event: string }>;
}

interface ForecastSnapshot {
  generatedAt: string;
  verifiedTasksCompleted: number;
  activeTasksCount: number;
  queuedTasksCount: number;
  blockedTasksCount: number;
  openBlockersCount: number;
  resolvedBlockersCount: number;
  averageMapOfflineReadinessPct: number;
  liveVerifiedMapsCount: number;
  totalMapsCount: number;
  estimatedRemainingHoursMin: number;
  estimatedRemainingHoursMax: number;
  measuredVelocityTasksPerDay: number | null;
  velocityNote: string;
  blockerDependencies: Array<{
    id: string;
    title: string;
    status: string;
    severity: string;
    dependsOn: string[];
    blocks: string[];
  }>;
  milestones: Array<{
    id: string;
    title: string;
    progressPct: number;
    remainingHoursMin: number;
    remainingHoursMax: number;
    estimatedWindow: string;
    basis: 'measured_progress' | 'uncertain_research_estimate';
    uncertaintyNote: string;
  }>;
}

interface HubSyncSnapshot {
  hostedVersion: string;
  localBridgeVersion: string | null;
  lastReportSyncAt: string | null;
  isDashboardStale: boolean;
  staleReason: string;
  versionMismatch: boolean;
  syncedReportsCount: number;
  nexusConnected: boolean;
  driveConnected: boolean;
}

interface Props {
  mode: PanelMode;
}

export const KnowledgeRepairForecastPanel: React.FC<Props> = ({ mode }) => {
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Knowledge Base state
  const [kbQuery, setKbQuery] = useState('');
  const [kbCategory, setKbCategory] = useState('all');
  const [kbEntries, setKbEntries] = useState<KnowledgeEntry[]>([]);
  const [importTitle, setImportTitle] = useState('');
  const [importFormat, setImportFormat] = useState<'report' | 'conversation_export' | 'markdown'>('report');
  const [importContent, setImportContent] = useState('');
  const [handoffTask, setHandoffTask] = useState('');
  const [handoffAgent, setHandoffAgent] = useState('codex');
  const [handoffMap, setHandoffMap] = useState('nacht');
  const [latestHandoff, setLatestHandoff] = useState<CompactHandoffBrief | null>(null);

  // Repair System state
  const [repairJobs, setRepairJobs] = useState<RepairJobRecord[]>([]);
  const [repairTitle, setRepairTitle] = useState('');
  const [repairSource, setRepairSource] = useState<'typescript' | 'vite_build' | 'python_compiler' | 'linker' | 'test_suite'>('typescript');
  const [repairLog, setRepairLog] = useState('');

  // Forecast & Hub Sync state
  const [forecast, setForecast] = useState<ForecastSnapshot | null>(null);
  const [hubSync, setHubSync] = useState<HubSyncSnapshot | null>(null);
  const [syncTitle, setSyncTitle] = useState('');
  const [syncSummary, setSyncSummary] = useState('');
  const [syncEvidence, setSyncEvidence] = useState('');

  const loadKnowledge = useCallback(async () => {
    const params = new URLSearchParams();
    if (kbQuery.trim()) params.set('q', kbQuery.trim());
    if (kbCategory !== 'all') params.set('category', kbCategory);
    const res = await fetch(`/api/command-center/knowledge?${params.toString()}`);
    if (res.ok) {
      const data = (await res.json()) as { entries?: KnowledgeEntry[]; recentHandoffs?: CompactHandoffBrief[] };
      if (Array.isArray(data.entries)) setKbEntries(data.entries);
      if (Array.isArray(data.recentHandoffs) && data.recentHandoffs[0] && !latestHandoff) {
        setLatestHandoff(data.recentHandoffs[0]);
      }
    }
  }, [kbQuery, kbCategory, latestHandoff]);

  const loadRepairs = useCallback(async () => {
    const res = await fetch('/api/command-center/repair');
    if (res.ok) {
      const data = (await res.json()) as { jobs?: RepairJobRecord[] };
      if (Array.isArray(data.jobs)) setRepairJobs(data.jobs);
    }
  }, []);

  const loadForecastAndSync = useCallback(async () => {
    const [fcRes, syncRes] = await Promise.all([
      fetch('/api/command-center/forecast'),
      fetch('/api/command-center/hub-sync'),
    ]);
    if (fcRes.ok) {
      const d = (await fcRes.json()) as { forecast?: ForecastSnapshot };
      if (d.forecast) setForecast(d.forecast);
    }
    if (syncRes.ok) {
      const d = (await syncRes.json()) as { hubSync?: HubSyncSnapshot };
      if (d.hubSync) setHubSync(d.hubSync);
    }
  }, []);

  useEffect(() => {
    setNotice(null);
    setErrorMsg(null);
    if (mode === 'knowledge') void loadKnowledge();
    if (mode === 'repair') void loadRepairs();
    if (mode === 'forecast') void loadForecastAndSync();
  }, [mode, loadKnowledge, loadRepairs, loadForecastAndSync]);

  async function handleImportDocument(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    const res = await fetch('/api/command-center/knowledge/import', {
      method: 'POST',
      headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        title: importTitle,
        format: importFormat,
        content: importContent,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      importedEntries?: KnowledgeEntry[];
    };
    if (!res.ok || !data.ok) {
      setErrorMsg(data.error || 'Owner or Editor sign-in required to import knowledge reports.');
    } else {
      setNotice(`Imported ${data.importedEntries?.length ?? 1} structured knowledge entry(s) into shared AI memory.`);
      setImportTitle('');
      setImportContent('');
      void loadKnowledge();
    }
  }

  async function handleGenerateHandoff(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    const res = await fetch('/api/command-center/knowledge/handoff', {
      method: 'POST',
      headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        taskTitle: handoffTask,
        targetAgentId: handoffAgent,
        mapId: handoffMap || undefined,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      brief?: CompactHandoffBrief;
    };
    if (!res.ok || !data.ok || !data.brief) {
      setErrorMsg(data.error || 'Sign in as Owner or Editor to generate compact handoffs.');
    } else {
      setLatestHandoff(data.brief);
      setNotice(
        `Generated compact handoff (~${data.brief.estimatedTokens} tokens, ${data.brief.estimatedTokenSavingsPct}% token savings vs full context).`,
      );
    }
  }

  async function handleDetectRepair(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    const res = await fetch('/api/command-center/repair/detect', {
      method: 'POST',
      headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        title: repairTitle,
        source: repairSource,
        errorLog: repairLog,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      job?: RepairJobRecord;
      jobs?: RepairJobRecord[];
    };
    if (!res.ok || !data.ok) {
      setErrorMsg(data.error || 'Sign in as Owner or Editor to register a build repair job.');
    } else {
      if (Array.isArray(data.jobs)) setRepairJobs(data.jobs);
      setNotice(
        `Repair job assigned to ${data.job?.assignedAgentId} with pre-repair backup snapshot ${data.job?.backupSnapshotId}.`,
      );
      setRepairTitle('');
      setRepairLog('');
    }
  }

  async function handleSyncReport(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    const res = await fetch('/api/command-center/hub-sync/report', {
      method: 'POST',
      headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        title: syncTitle,
        summary: syncSummary,
        testEvidence: syncEvidence,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      setErrorMsg(data.error || 'Sign in as Owner or Editor to synchronize verified reports.');
    } else {
      setNotice('Verified AI report synchronized into Knowledge Base and Hub freshness ledger.');
      setSyncTitle('');
      setSyncSummary('');
      setSyncEvidence('');
      void loadForecastAndSync();
    }
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* MODE 1: UNIVERSAL AI KNOWLEDGE & MEMORY */}
      {mode === 'knowledge' && (
        <>
          <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-sky-400" />
                  <span>Universal AI Knowledge &amp; Project Memory ({kbEntries.length})</span>
                </h2>
                <p className="text-xs text-[#8C9AB0]">
                  Shared across ChatGPT, Codex, Claude, Gemini, Antigravity, Muse, Kilo &amp; Ollama — preserves verified discoveries, failed hypotheses, and compiler contracts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadKnowledge()}
                className="inline-flex items-center gap-1.5 self-start rounded-md border border-[#27344A] bg-[#172031] px-3 py-1.5 text-xs text-white hover:bg-[#1F2C43]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C9AB0]" />
                <input
                  type="search"
                  value={kbQuery}
                  onChange={(e) => setKbQuery(e.target.value)}
                  placeholder="Search discoveries, failed hypotheses, compiler contracts..."
                  className="w-full h-9 rounded-md border border-[#263348] bg-[#0B0F17] pl-8 pr-3 text-xs text-white"
                />
              </div>
              <select
                aria-label="Filter knowledge category"
                value={kbCategory}
                onChange={(e) => setKbCategory(e.target.value)}
                className="h-9 rounded-md border border-[#263348] bg-[#0B0F17] px-3 text-xs text-white"
              >
                <option value="all">All Categories</option>
                <option value="verified_discovery">Verified Discoveries</option>
                <option value="failed_hypothesis">Failed Hypotheses</option>
                <option value="compiler_contract">Compiler Contracts</option>
                <option value="report_import">Imported Reports</option>
                <option value="conversation_export">Conversation Exports</option>
              </select>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {kbEntries.map((entry) => (
                <div
                  key={entry.id}
                  className={`rounded-md border border-[#1E283A] bg-[#0B0F17] p-3 space-y-1 border-l-4 ${
                    entry.category === 'failed_hypothesis'
                      ? 'border-l-red-500'
                      : entry.category === 'compiler_contract'
                        ? 'border-l-amber-500'
                        : 'border-l-emerald-500'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{entry.title}</span>
                    <span className="font-mono text-[10px] uppercase text-[#9BA8BE]">
                      {entry.category.replace(/_/g, ' ')} · {entry.sourceAgent}
                    </span>
                  </div>
                  <p className="text-xs text-[#CBD5E1]">{entry.summary}</p>
                </div>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Compact Token-Saving Handoff Generator */}
            <form
              onSubmit={(e) => void handleGenerateHandoff(e)}
              className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 space-y-3"
            >
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-400" />
                <span>Generate Compact Token-Saving Handoff</span>
              </h3>
              <input
                type="text"
                required
                value={handoffTask}
                onChange={(e) => setHandoffTask(e.target.value)}
                placeholder="Task title (e.g., Fix Nacht navmesh link conversion)"
                className="w-full h-9 rounded-md border border-[#263348] bg-[#0B0F17] px-3 text-xs text-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={handoffAgent}
                  onChange={(e) => setHandoffAgent(e.target.value)}
                  className="h-9 rounded-md border border-[#263348] bg-[#0B0F17] px-2.5 text-xs text-white"
                >
                  <option value="codex">Target: Codex</option>
                  <option value="claude">Target: Claude</option>
                  <option value="muse">Target: Muse</option>
                  <option value="antigravity">Target: Antigravity</option>
                  <option value="kilo">Target: Kilo</option>
                  <option value="ollama">Target: Ollama</option>
                </select>
                <select
                  value={handoffMap}
                  onChange={(e) => setHandoffMap(e.target.value)}
                  className="h-9 rounded-md border border-[#263348] bg-[#0B0F17] px-2.5 text-xs text-white"
                >
                  <option value="nacht">Map: Nacht</option>
                  <option value="giant">Map: The Giant</option>
                  <option value="kino">Map: Kino</option>
                  <option value="origins">Map: Origins</option>
                  <option value="mustafar">Map: Mustafar</option>
                  <option value="asylum">Map: Asylum</option>
                  <option value="temple">Map: Temple</option>
                  <option value="point_of_contact">Extinction: Point of Contact</option>
                  <option value="nightfall">Extinction: Nightfall</option>
                  <option value="mayday">Extinction: Mayday</option>
                  <option value="awakening">Extinction: Awakening</option>
                  <option value="exodus">Extinction: Exodus</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full h-9 rounded-md bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
              >
                Build Compact Handoff Brief
              </button>

              {latestHandoff && (
                <div className="rounded-md border border-[#263348] bg-[#0B0F17] p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono text-emerald-400">
                    <span>
                      ~{latestHandoff.estimatedTokens} tokens ({latestHandoff.estimatedTokenSavingsPct}% saved)
                    </span>
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard?.writeText(latestHandoff.compactPromptText)}
                      className="inline-flex items-center gap-1 text-[#CBD5E1] hover:text-white"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-[#CBD5E1] whitespace-pre-wrap break-words max-h-40 overflow-y-auto">
                    {latestHandoff.compactPromptText}
                  </pre>
                </div>
              )}
            </form>

            {/* Import Authorized Report / Conversation Export */}
            <form
              onSubmit={(e) => void handleImportDocument(e)}
              className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 space-y-3"
            >
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <FileUp className="h-4 w-4 text-sky-400" />
                <span>Import Authorized Report or Chat Export</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={importTitle}
                  onChange={(e) => setImportTitle(e.target.value)}
                  placeholder="Report / export title"
                  className="sm:col-span-2 h-9 rounded-md border border-[#263348] bg-[#0B0F17] px-3 text-xs text-white"
                />
                <select
                  value={importFormat}
                  onChange={(e) => setImportFormat(e.target.value as 'report' | 'conversation_export' | 'markdown')}
                  className="h-9 rounded-md border border-[#263348] bg-[#0B0F17] px-2.5 text-xs text-white"
                >
                  <option value="report">Dev Report</option>
                  <option value="conversation_export">AI Chat Export</option>
                  <option value="markdown">Markdown Notes</option>
                </select>
              </div>
              <textarea
                required
                rows={4}
                value={importContent}
                onChange={(e) => setImportContent(e.target.value)}
                placeholder="Paste verified report or conversation export. Lines noting 'failed hypothesis' or 'compiler contract' are auto-indexed..."
                className="w-full rounded-md border border-[#263348] bg-[#0B0F17] p-2.5 text-xs text-white"
              />
              <button
                type="submit"
                className="w-full h-9 rounded-md bg-[#182234] hover:bg-[#22304A] border border-[#2C3C57] text-xs font-semibold text-white"
              >
                Import Into Shared AI Memory
              </button>
            </form>
          </div>
        </>
      )}

      {/* MODE 2: AUTOMATIC AI REPAIR SYSTEM */}
      {mode === 'repair' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handleDetectRepair(e)}
            className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-3"
          >
            <div>
              <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <Wrench className="h-4 w-4 text-red-500" />
                <span>Automatic AI Build Repair &amp; Auto-Rollback Guard</span>
              </h2>
              <p className="text-xs text-[#8C9AB0]">
                Parses build/compiler errors, preserves a pre-repair backup snapshot, assigns capable agents, requires independent peer review, and automatically rolls back failed regressions without weakening validation.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={repairTitle}
                onChange={(e) => setRepairTitle(e.target.value)}
                placeholder="Build failure title (e.g., BO7 Navmesh CRC mismatch)"
                className="sm:col-span-2 h-9 rounded-md border border-[#263348] bg-[#0B0F17] px-3 text-xs text-white"
              />
              <select
                value={repairSource}
                onChange={(e) => setRepairSource(e.target.value as typeof repairSource)}
                className="h-9 rounded-md border border-[#263348] bg-[#0B0F17] px-2.5 text-xs text-white"
              >
                <option value="typescript">TypeScript / Vite</option>
                <option value="python_compiler">BO7 Python Compiler</option>
                <option value="linker">FastFile Linker</option>
                <option value="test_suite">Regression Test Suite</option>
              </select>
            </div>
            <textarea
              required
              rows={3}
              value={repairLog}
              onChange={(e) => setRepairLog(e.target.value)}
              placeholder="Paste compiler, linker, or test error log..."
              className="w-full rounded-md border border-[#263348] bg-[#0B0F17] p-2.5 text-xs font-mono text-white"
            />
            <button
              type="submit"
              className="h-9 px-4 rounded-md bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
            >
              Analyze Failure, Create Backup &amp; Assign AI Repair
            </button>
          </form>

          <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Repair Pipeline Jobs ({repairJobs.length})</h3>
            {repairJobs.length === 0 ? (
              <p className="text-xs text-[#8C9AB0]">No build failures queued for repair.</p>
            ) : (
              <div className="space-y-2.5">
                {repairJobs.map((job) => (
                  <div
                    key={job.id}
                    className="rounded-md border border-[#1E283A] bg-[#0B0F17] p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">{job.title}</span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                          job.status === 'verified_fixed'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : job.status === 'rolled_back'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-sky-500/20 text-sky-300'
                        }`}
                      >
                        {job.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-[#9BA8BE]">
                      Assigned: {job.assignedAgentId} · Peer Reviewer: {job.reviewerAgentId ?? 'pending'} · Backup: {job.backupSnapshotId}
                    </div>
                    {job.rollbackTriggered && job.rollbackReason && (
                      <div className="flex items-center gap-1.5 text-xs text-amber-300">
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                        <span>{job.rollbackReason}</span>
                      </div>
                    )}
                    {job.parsedErrors.length > 0 && (
                      <div className="text-[11px] font-mono text-red-300 bg-red-950/30 border border-red-900/40 rounded p-2">
                        {job.parsedErrors[0].code}: {job.parsedErrors[0].message}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* MODE 3: COMPLETION FORECASTING & HUB SYNC */}
      {mode === 'forecast' && (
        <div className="space-y-4">
          {forecast && (
            <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-emerald-400" />
                    <span>Completion Forecasting &amp; Blocker Dependencies</span>
                  </h2>
                  <p className="text-xs text-[#8C9AB0]">{forecast.velocityNote}</p>
                </div>
                <span className="font-mono text-xs text-amber-300">
                  Est. Remaining: {forecast.estimatedRemainingHoursMin}–{forecast.estimatedRemainingHoursMax} eng. hrs
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="rounded-md border border-[#1E283A] bg-[#0B0F17] p-3">
                  <div className="text-[11px] text-[#8C9AB0]">Verified Completed</div>
                  <div className="mt-1 font-mono text-xl font-bold text-emerald-400">{forecast.verifiedTasksCompleted}</div>
                </div>
                <div className="rounded-md border border-[#1E283A] bg-[#0B0F17] p-3">
                  <div className="text-[11px] text-[#8C9AB0]">Active / Queued</div>
                  <div className="mt-1 font-mono text-xl font-bold text-white">
                    {forecast.activeTasksCount} / {forecast.queuedTasksCount}
                  </div>
                </div>
                <div className="rounded-md border border-[#1E283A] bg-[#0B0F17] p-3">
                  <div className="text-[11px] text-[#8C9AB0]">Open Blockers</div>
                  <div className="mt-1 font-mono text-xl font-bold text-amber-400">{forecast.openBlockersCount}</div>
                </div>
                <div className="rounded-md border border-[#1E283A] bg-[#0B0F17] p-3">
                  <div className="text-[11px] text-[#8C9AB0]">Live Verified Maps</div>
                  <div className="mt-1 font-mono text-xl font-bold text-sky-400">
                    {forecast.liveVerifiedMapsCount}/{forecast.totalMapsCount}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                {forecast.milestones.map((ms) => (
                  <div key={ms.id} className="rounded-md border border-[#1E283A] bg-[#0B0F17] p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">{ms.title}</span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                          ms.basis === 'measured_progress'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {ms.basis === 'measured_progress' ? 'Measured Progress' : 'Uncertain Research Estimate'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#1E283A] overflow-hidden">
                      <div className="h-full bg-red-500" style={{ width: `${ms.progressPct}%` }} />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono text-[#CBD5E1]">
                      <span>{ms.progressPct}% complete</span>
                      <span>{ms.estimatedWindow}</span>
                    </div>
                    <p className="text-[11px] text-[#8C9AB0] flex items-start gap-1.5">
                      {ms.basis === 'uncertain_research_estimate' ? (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      )}
                      <span>{ms.uncertaintyNote}</span>
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Hub Synchronization & Stale Data Detector */}
          <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <ShieldAlert className={`h-4 w-4 ${hubSync?.isDashboardStale ? 'text-amber-400' : 'text-emerald-400'}`} />
                  <span>Automatic Hub Synchronization &amp; Version Status</span>
                </h3>
                <p className="text-xs text-[#8C9AB0]">{hubSync?.staleReason ?? 'Checking hub freshness...'}</p>
              </div>
              <div className="font-mono text-[11px] text-[#CBD5E1]">
                Hosted: v{hubSync?.hostedVersion ?? '2.4.0'} · Local Bridge: {hubSync?.localBridgeVersion ?? 'not connected'}
              </div>
            </div>

            <form onSubmit={(e) => void handleSyncReport(e)} className="space-y-2.5 border-t border-[#1E283A] pt-3">
              <div className="text-xs font-semibold text-white">Sync Verified AI Report Into Hub</div>
              <input
                type="text"
                required
                value={syncTitle}
                onChange={(e) => setSyncTitle(e.target.value)}
                placeholder="Verified report title"
                className="w-full h-9 rounded-md border border-[#263348] bg-[#0B0F17] px-3 text-xs text-white"
              />
              <input
                type="text"
                required
                value={syncSummary}
                onChange={(e) => setSyncSummary(e.target.value)}
                placeholder="Summary of verified findings"
                className="w-full h-9 rounded-md border border-[#263348] bg-[#0B0F17] px-3 text-xs text-white"
              />
              <input
                type="text"
                required
                value={syncEvidence}
                onChange={(e) => setSyncEvidence(e.target.value)}
                placeholder="Test command / verification evidence"
                className="w-full h-9 rounded-md border border-[#263348] bg-[#0B0F17] px-3 text-xs font-mono text-white"
              />
              <button
                type="submit"
                className="h-9 px-4 rounded-md bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
              >
                Synchronize Verified Report
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
};
