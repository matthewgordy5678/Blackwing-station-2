import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  Bot,
  CheckCircle2,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { getStation2AuthHeaders } from '../services/station2Session';
import type { DepartmentId } from '../types/blackwing';

interface UnifiedCommandReply {
  id: string;
  fromAgentName: string;
  content: string;
  modelUsed?: string;
  deliveryStatus: string;
}

interface CompactOwnerSummary {
  connectedAgents: number;
  totalAgents: number;
  emergencyStopped: boolean;
  autopilotStatus: string;
  pendingApprovals: number;
  isDashboardStale: boolean;
  hostedVersion: string;
  localBridgeVersion: string | null;
  verifiedTasksCompleted: number;
  openBlockersCount: number;
  avgMapOfflinePct: number;
  remainingHoursMin: number;
  remainingHoursMax: number;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface UnifiedOwnerCommandBarProps {
  onNavigateDepartment: (dept: DepartmentId) => void;
}

export const UnifiedOwnerCommandBar: React.FC<UnifiedOwnerCommandBarProps> = ({
  onNavigateDepartment,
}) => {
  const [command, setCommand] = useState('');
  const [targetScope, setTargetScope] = useState('all_authorized');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [replies, setReplies] = useState<UnifiedCommandReply[]>([]);
  const [queuedIds, setQueuedIds] = useState<string[]>([]);
  const [summary, setSummary] = useState<CompactOwnerSummary | null>(null);

  // Voice command support via browser Web Speech API
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    setVoiceSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  const loadCompactSummary = useCallback(async () => {
    try {
      const [meshRes, apprRes, syncRes, fcRes] = await Promise.all([
        fetch('/api/ai-mesh/state', { headers: { Accept: 'application/json' } }),
        fetch('/api/command-center/approvals', { headers: { Accept: 'application/json' } }),
        fetch('/api/command-center/hub-sync', { headers: { Accept: 'application/json' } }),
        fetch('/api/command-center/forecast', { headers: { Accept: 'application/json' } }),
      ]);
      const mesh = meshRes.ok ? ((await meshRes.json()) as {
        emergencyStopped?: boolean;
        autopilot?: { status?: string };
        summary?: { connectedCount?: number; totalAgents?: number };
      }) : null;
      const appr = apprRes.ok ? ((await apprRes.json()) as { pendingCount?: number }) : null;
      const sync = syncRes.ok ? ((await syncRes.json()) as {
        hubSync?: { isDashboardStale?: boolean; hostedVersion?: string; localBridgeVersion?: string | null };
      }) : null;
      const fc = fcRes.ok ? ((await fcRes.json()) as {
        forecast?: {
          verifiedTasksCompleted?: number;
          openBlockersCount?: number;
          averageMapOfflineReadinessPct?: number;
          estimatedRemainingHoursMin?: number;
          estimatedRemainingHoursMax?: number;
        };
      }) : null;

      setSummary({
        connectedAgents: mesh?.summary?.connectedCount ?? 0,
        totalAgents: mesh?.summary?.totalAgents ?? 0,
        emergencyStopped: Boolean(mesh?.emergencyStopped),
        autopilotStatus: mesh?.autopilot?.status ?? 'idle',
        pendingApprovals: appr?.pendingCount ?? 0,
        isDashboardStale: Boolean(sync?.hubSync?.isDashboardStale),
        hostedVersion: sync?.hubSync?.hostedVersion ?? '2.4.0',
        localBridgeVersion: sync?.hubSync?.localBridgeVersion ?? null,
        verifiedTasksCompleted: fc?.forecast?.verifiedTasksCompleted ?? 0,
        openBlockersCount: fc?.forecast?.openBlockersCount ?? 0,
        avgMapOfflinePct: fc?.forecast?.averageMapOfflineReadinessPct ?? 0,
        remainingHoursMin: fc?.forecast?.estimatedRemainingHoursMin ?? 0,
        remainingHoursMax: fc?.forecast?.estimatedRemainingHoursMax ?? 0,
      });
    } catch {
      // Keep last known state
    }
  }, []);

  useEffect(() => {
    void loadCompactSummary();
  }, [loadCompactSummary]);

  function toggleVoiceCapture() {
    if (!voiceSupported || typeof window === 'undefined') return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript?.trim();
      if (spoken) {
        setCommand((prev) => (prev ? `${prev} ${spoken}` : spoken));
      }
    };
    rec.onerror = () => {
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
    };
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  async function handleSendCommand(e: React.FormEvent) {
    e.preventDefault();
    if (command.trim().length < 2) return;
    setSending(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/ai-mesh/command', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          command: command.trim(),
          targetScope,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        replies?: UnifiedCommandReply[];
        queuedAgentIds?: string[];
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Owner or allowed Editor sign-in required to dispatch AI commands.');
      } else {
        setReplies(Array.isArray(data.replies) ? data.replies : []);
        setQueuedIds(Array.isArray(data.queuedAgentIds) ? data.queuedAgentIds : []);
        const replyCount = data.replies?.length ?? 0;
        const qCount = data.queuedAgentIds?.length ?? 0;
        setFeedback(
          `Command dispatched: ${replyCount} live response(s), ${qCount} queued for authenticated bridge worker(s).`,
        );
        setCommand('');
        void loadCompactSummary();
      }
    } catch {
      setErrorMsg('Unable to reach Station 2 Unified Command endpoint.');
    } finally {
      setSending(false);
    }
  }

  async function handleQuickEmergencyStop() {
    const nextActive = !(summary?.emergencyStopped ?? false);
    try {
      const res = await fetch('/api/ai-mesh/emergency-stop', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          active: nextActive,
          reason: nextActive ? 'Owner triggered Emergency Stop from Compact Command Bar' : 'Owner cleared Emergency Stop',
        }),
      });
      if (res.ok) {
        void loadCompactSummary();
      } else {
        setErrorMsg('Owner or Editor authentication required to toggle Emergency Stop.');
      }
    } catch {
      setErrorMsg('Could not toggle Emergency Stop.');
    }
  }

  return (
    <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
      {/* Compact Owner Command Strip */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-red-500">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Compact Owner Command Center</span>
            <span className="text-emerald-500">• $0 Spend Lock</span>
          </div>
          <h2 className="mt-0.5 font-display text-base sm:text-lg font-bold text-[var(--bw-text)]">
            Single Command Box — Communicate with All Authorized AIs
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCompactSummary()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleQuickEmergencyStop()}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              summary?.emergencyStopped
                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                : 'bg-red-600 text-white hover:bg-red-500'
            }`}
          >
            <AlertOctagon className="h-3.5 w-3.5" />
            {summary?.emergencyStopped ? 'Resume (Clear E-Stop)' : 'Emergency Stop'}
          </button>
        </div>
      </div>

      {/* Live Compact Telemetry Row (Mobile 2-col -> Desktop 4-col) */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigateDepartment('ai')}
          className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 text-left hover:border-red-500/50 transition min-w-0"
        >
          <div className="flex items-center justify-between text-[11px] text-[var(--bw-muted)]">
            <span className="truncate">Live AIs Connected</span>
            <Bot className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-[var(--bw-text)] tabular-nums">
            {summary ? `${summary.connectedAgents}/${summary.totalAgents}` : '—'}
          </div>
          <div className="text-[11px] text-[var(--bw-muted)] truncate">
            Autopilot: {summary?.autopilotStatus ?? 'idle'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateDepartment('settings')}
          className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 text-left hover:border-red-500/50 transition min-w-0"
        >
          <div className="flex items-center justify-between text-[11px] text-[var(--bw-muted)]">
            <span className="truncate">Owner Approvals</span>
            {summary && summary.pendingApprovals > 0 ? (
              <ShieldAlert className="h-3.5 w-3.5 text-amber-500 shrink-0" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
            )}
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-[var(--bw-text)] tabular-nums">
            {summary?.pendingApprovals ?? 0} Pending
          </div>
          <div className="text-[11px] text-[var(--bw-muted)] truncate">
            Privileged actions locked
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateDepartment('maps')}
          className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 text-left hover:border-red-500/50 transition min-w-0"
        >
          <div className="flex items-center justify-between text-[11px] text-[var(--bw-muted)]">
            <span className="truncate">12 Maps Offline Avg</span>
            <CheckCircle2 className="h-3.5 w-3.5 text-sky-500 shrink-0" />
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-[var(--bw-text)] tabular-nums">
            {summary ? `${summary.avgMapOfflinePct}%` : '—'}
          </div>
          <div className="text-[11px] text-[var(--bw-muted)] truncate">
            7 Zombies + 5 Extinction
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateDepartment('remote')}
          className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 text-left hover:border-red-500/50 transition min-w-0"
        >
          <div className="flex items-center justify-between text-[11px] text-[var(--bw-muted)]">
            <span className="truncate">Est. Remaining Effort</span>
            <TrendingUp className="h-3.5 w-3.5 text-amber-500 shrink-0" />
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-[var(--bw-text)] tabular-nums">
            {summary ? `${summary.remainingHoursMin}–${summary.remainingHoursMax}h` : '—'}
          </div>
          <div className="text-[11px] text-[var(--bw-muted)] truncate">
            {summary?.isDashboardStale ? 'Hub sync stale' : `v${summary?.hostedVersion ?? '2.4.0'} synced`}
          </div>
        </button>
      </div>

      {/* Unified Command Input + Target Scope + Voice Command */}
      <form onSubmit={(e) => void handleSendCommand(e)} className="flex flex-col gap-2 sm:flex-row">
        <select
          aria-label="Target AI agents"
          value={targetScope}
          onChange={(e) => setTargetScope(e.target.value)}
          className="h-10 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 text-xs font-medium text-[var(--bw-text)] sm:w-48 shrink-0"
        >
          <option value="all_authorized">All Authorized AIs</option>
          <option value="nexus_local">Nexus &amp; Local PC First</option>
          <option value="cloud-openai">ChatGPT</option>
          <option value="bw-codex">Codex (Blackwing Bridge)</option>
          <option value="agent-claude-code">Claude Code</option>
          <option value="cloud-gemini-free">Gemini (Free Tier)</option>
          <option value="bw-anti">Antigravity (Anti)</option>
          <option value="bw-muse">Muse</option>
          <option value="agent-kilo">Kilo</option>
          <option value="local-ollama">Local Ollama</option>
        </select>

        <div className="flex flex-1 gap-2 min-w-0">
          <input
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="Issue one command across your AI team (e.g., Audit Nacht navmesh blockers and hand off to Codex)..."
            className="h-10 flex-1 min-w-0 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 text-xs text-[var(--bw-text)] focus-visible:outline-2 focus-visible:outline-red-600"
          />

          {voiceSupported && (
            <button
              type="button"
              onClick={toggleVoiceCapture}
              title={listening ? 'Stop voice capture' : 'Speak command'}
              aria-label={listening ? 'Stop voice capture' : 'Speak command'}
              className={`h-10 w-10 inline-flex items-center justify-center rounded-md border shrink-0 transition ${
                listening
                  ? 'border-red-500 bg-red-600 text-white animate-pulse'
                  : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}

          <button
            type="submit"
            disabled={sending || command.trim().length < 2}
            className="h-10 inline-flex items-center justify-center gap-1.5 rounded-md bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{sending ? 'Sending...' : 'Dispatch'}</span>
          </button>
        </div>
      </form>

      {errorMsg && (
        <div role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {feedback && (
        <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200 space-y-2">
          <div>{feedback}</div>
          {queuedIds.length > 0 && (
            <div className="font-mono text-[11px] opacity-90">
              Queued for bridge pollers: {queuedIds.join(', ')}
            </div>
          )}
          {replies.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {replies.map((r) => (
                <div
                  key={r.id}
                  className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 text-[var(--bw-text)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-semibold">
                    <span>{r.fromAgentName}</span>
                    {r.modelUsed && <span className="font-mono text-[10px] text-[var(--bw-muted)]">{r.modelUsed}</span>}
                  </div>
                  <p className="mt-1 text-xs text-[var(--bw-text-secondary)] whitespace-pre-wrap break-words">
                    {r.content}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
