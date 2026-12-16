import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Download,
  HardDrive,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  Square,
  Terminal,
  Thermometer,
} from 'lucide-react';
import { getStation2AuthHeaders } from '../services/station2Session';

interface PcHardwareTelemetry {
  cpuPercent: number;
  ramUsedGb: number;
  ramTotalGb: number;
  gpuName: string | null;
  gpuPercent: number | null;
  vramUsedGb: number | null;
  vramTotalGb: number | null;
  cpuTempC: number | null;
  gpuTempC: number | null;
  disks: Array<{ mount: string; usedGb: number; totalGb: number; freeGb: number }>;
}

interface RemotePcSnapshot {
  connected: boolean;
  connectionStatus: string;
  staleSeconds: number | null;
  bridgeHost: string | null;
  bridgeVersion: string | null;
  platform: string | null;
  lastHeartbeatAt: string | null;
  runningAiProcesses: Array<{ pid: number; name: string; cpuPercent: number; memoryMb: number; status: string }>;
  activeDevTasks: Array<{ id: string; title: string; agentId: string; status: string; progressPct?: number }>;
  buildLogs: Array<{ id: string; timestamp: string; stream: string; level: string; message: string }>;
  hardware: PcHardwareTelemetry | null;
  screenPreview: {
    available: boolean;
    readOnly: true;
    capturedAt: string | null;
    dataUrl: string | null;
    note: string;
  };
  allowedCommands: Array<{ id: string; label: string; description: string; category: string }>;
  recentCommands: Array<{
    id: string;
    commandKey: string;
    status: string;
    exitCode?: number | null;
    output?: string;
    error?: string;
    createdAt: string;
  }>;
  securityModel: string;
}

export const RemotePcCommandCenterPanel: React.FC = () => {
  const [pc, setPc] = useState<RemotePcSnapshot | null>(null);
  const [selectedCmd, setSelectedCmd] = useState('git_status');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPc = useCallback(async () => {
    try {
      const res = await fetch('/api/command-center/pc', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = (await res.json()) as { pc?: RemotePcSnapshot };
        if (data.pc) setPc(data.pc);
      }
    } catch {
      // Keep last known state
    }
  }, []);

  useEffect(() => {
    void loadPc();
  }, [loadPc]);

  async function queueCommand(commandKey: string, targetTaskId?: string) {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/command-center/pc/commands', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ commandKey, targetTaskId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        pc?: RemotePcSnapshot;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Owner authentication is required to queue restricted PC commands.');
      } else {
        if (data.pc) setPc(data.pc);
        setNotice(`Queued allowlisted command "${commandKey}" for authenticated outbound PC bridge execution.`);
      }
    } catch {
      setErrorMsg('Failed to queue restricted PC command.');
    } finally {
      setBusy(false);
    }
  }

  const terminalCommands = (pc?.allowedCommands ?? []).filter((c) => c.category !== 'task_control');

  return (
    <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Monitor className="h-5 w-5 text-red-500 shrink-0" />
              <span>Remote PC Command Center</span>
            </h2>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                pc?.connected
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300'
              }`}
            >
              {pc?.connected ? `CONNECTED (${pc.bridgeHost})` : 'AWAITING OUTBOUND PC BRIDGE'}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--bw-muted)]">
            {pc?.securityModel ??
              'Authenticated outbound PC bridge only (strict command allowlist, zero arbitrary shell execution).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/api/command-center/pc/bridge-script"
            download="bw_pc_command_bridge.py"
            className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
          >
            <Download className="h-3.5 w-3.5" />
            Download PC Bridge (.py)
          </a>
          <button
            type="button"
            onClick={() => void loadPc()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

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

      {/* Hardware Telemetry Grid */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
          <div className="flex items-center justify-between text-[11px] text-[var(--bw-muted)]">
            <span>CPU &amp; Temp</span>
            <Cpu className="h-3.5 w-3.5 text-sky-500" />
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-[var(--bw-text)]">
            {pc?.hardware ? `${pc.hardware.cpuPercent}%` : 'Awaiting PC'}
          </div>
          <div className="text-[11px] text-[var(--bw-muted)]">
            Temp: {pc?.hardware?.cpuTempC != null ? `${pc.hardware.cpuTempC}°C` : '—'}
          </div>
        </div>

        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
          <div className="flex items-center justify-between text-[11px] text-[var(--bw-muted)]">
            <span>GPU &amp; VRAM</span>
            <Thermometer className="h-3.5 w-3.5 text-amber-500" />
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-[var(--bw-text)]">
            {pc?.hardware?.gpuPercent != null ? `${pc.hardware.gpuPercent}%` : 'Awaiting PC'}
          </div>
          <div className="text-[11px] text-[var(--bw-muted)] truncate">
            {pc?.hardware?.vramTotalGb != null
              ? `${pc.hardware.vramUsedGb}/${pc.hardware.vramTotalGb} GB • ${pc.hardware.gpuTempC ?? '—'}°C`
              : pc?.hardware?.gpuName ?? 'No live GPU reading'}
          </div>
        </div>

        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
          <div className="flex items-center justify-between text-[11px] text-[var(--bw-muted)]">
            <span>System RAM</span>
            <Activity className="h-3.5 w-3.5 text-emerald-500" />
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-[var(--bw-text)]">
            {pc?.hardware && pc.hardware.ramTotalGb > 0
              ? `${pc.hardware.ramUsedGb}/${pc.hardware.ramTotalGb} GB`
              : 'Awaiting PC'}
          </div>
          <div className="text-[11px] text-[var(--bw-muted)]">
            AI Processes: {pc?.runningAiProcesses.length ?? 0}
          </div>
        </div>

        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
          <div className="flex items-center justify-between text-[11px] text-[var(--bw-muted)]">
            <span>Disk Space</span>
            <HardDrive className="h-3.5 w-3.5 text-red-500" />
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-[var(--bw-text)]">
            {pc?.hardware?.disks?.[0] ? `${pc.hardware.disks[0].freeGb} GB free` : 'Awaiting PC'}
          </div>
          <div className="text-[11px] text-[var(--bw-muted)] truncate">
            {pc?.hardware?.disks?.[0]
              ? `${pc.hardware.disks[0].usedGb}/${pc.hardware.disks[0].totalGb} GB used`
              : 'No live drive stats'}
          </div>
        </div>
      </div>

      {/* Active Dev Tasks & Running AI Processes */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5">
          <div className="text-xs font-semibold text-[var(--bw-text)]">
            Active PC Development Tasks ({pc?.activeDevTasks.length ?? 0})
          </div>
          {(pc?.activeDevTasks ?? []).length === 0 ? (
            <p className="text-xs text-[var(--bw-muted)]">
              No active PC development tasks reported yet. Start <code className="font-mono">bw_pc_command_bridge.py</code> on your PC.
            </p>
          ) : (
            <div className="space-y-2">
              {pc!.activeDevTasks.map((task) => (
                <div
                  key={task.id}
                  className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--bw-text)] truncate">{task.title}</div>
                    <div className="text-[11px] font-mono text-[var(--bw-muted)]">
                      {task.agentId} · {task.status.toUpperCase()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void queueCommand('pause_task', task.id)}
                      className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] px-2 py-1 text-[11px] text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
                    >
                      <Pause className="h-3 w-3" /> Pause
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void queueCommand('resume_task', task.id)}
                      className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] px-2 py-1 text-[11px] text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
                    >
                      <Play className="h-3 w-3" /> Resume
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void queueCommand('cancel_task', task.id)}
                      className="inline-flex items-center gap-1 rounded border border-red-500/40 bg-red-500/10 px-2 py-1 text-[11px] text-red-600 dark:text-red-300"
                    >
                      <Square className="h-3 w-3" /> Cancel
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Restricted Allowlisted Remote Terminal */}
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5">
          <div className="text-xs font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
            <Terminal className="h-3.5 w-3.5 text-red-500" />
            <span>Restricted Remote Terminal (Allowlisted Commands Only)</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              aria-label="Restricted remote command"
              value={selectedCmd}
              onChange={(e) => setSelectedCmd(e.target.value)}
              className="flex-1 h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 text-xs text-[var(--bw-text)]"
            >
              {terminalCommands.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label} — {c.description}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => void queueCommand(selectedCmd)}
              className="h-9 rounded-md bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 shrink-0"
            >
              Queue Command
            </button>
          </div>
          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
            {(pc?.recentCommands ?? []).slice(0, 6).map((c) => (
              <div
                key={c.id}
                className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2 text-[11px] font-mono space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--bw-text)]">{c.commandKey}</span>
                  <span className="uppercase text-[var(--bw-muted)]">{c.status}</span>
                </div>
                {c.output && (
                  <pre className="text-[10px] text-[var(--bw-text-secondary)] whitespace-pre-wrap break-all max-h-20 overflow-y-auto">
                    {c.output}
                  </pre>
                )}
                {c.error && <div className="text-red-500">{c.error}</div>}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Live Build Logs & Read-Only Remote Screen View */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
          <div className="text-xs font-semibold text-[var(--bw-text)]">
            Live Build &amp; Compiler Logs ({pc?.buildLogs.length ?? 0})
          </div>
          <div className="max-h-44 overflow-y-auto rounded bg-black/80 p-2.5 font-mono text-[11px] text-slate-200 space-y-1">
            {(pc?.buildLogs ?? []).length === 0 ? (
              <div className="text-slate-400">No build/compiler log lines streamed yet.</div>
            ) : (
              pc!.buildLogs.slice(-20).map((l) => (
                <div key={l.id} className={l.level === 'error' ? 'text-red-400' : l.level === 'warn' ? 'text-amber-300' : 'text-slate-200'}>
                  [{l.stream}] {l.message}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
          <div className="text-xs font-semibold text-[var(--bw-text)]">
            Read-Only Remote Screen Viewer (Optional Bridge Feed)
          </div>
          {pc?.screenPreview.available && pc.screenPreview.dataUrl ? (
            <img
              src={pc.screenPreview.dataUrl}
              alt="Read-only remote PC preview"
              className="w-full max-h-44 object-contain rounded border border-[var(--bw-border)] bg-black"
            />
          ) : (
            <div className="rounded border border-dashed border-[var(--bw-border)] p-4 text-xs text-[var(--bw-muted)]">
              {pc?.screenPreview.note ??
                'Read-only screen preview unavailable until pushed by the authenticated outbound PC bridge.'}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
