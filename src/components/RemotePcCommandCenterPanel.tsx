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
  Wrench,
} from 'lucide-react';
import { station2Fetch } from '../services/station2Session';
import { PcBridgeWindowsWizardPanel } from './PcBridgeWindowsWizardPanel';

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

type PcLifecycleState = 'pending_approval' | 'queued' | 'executing' | 'succeeded' | 'failed' | 'expired';

interface InGameControlMatrixEntry {
  id: string;
  label: string;
  category: string;
  supported: boolean;
  requiresOwnerApproval: boolean;
  blockerId: string | null;
  disabledReason: string | null;
  verifiedInterface: string | null;
  lifecycleState: PcLifecycleState | 'ready' | 'disabled_unsupported';
  lastCommandId: string | null;
  lastError: string | null;
}

interface RecentPcCommand {
  id: string;
  commandKey: string;
  status: string;
  lifecycleState?: PcLifecycleState;
  bridgeHost?: string | null;
  acknowledgedAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  approvalId?: string | null;
  exitCode?: number | null;
  output?: string;
  error?: string;
  createdAt: string;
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
  allowedCommands: Array<{ id: string; label: string; description: string; category: string; requiresOwnerApproval?: boolean }>;
  recentCommands: RecentPcCommand[];
  securityModel: string;
}

function getNormalizedLifecycle(cmd: RecentPcCommand): PcLifecycleState {
  if (cmd.lifecycleState) return cmd.lifecycleState;
  if (cmd.status === 'pending') return 'queued';
  if (cmd.status === 'dispatched') return 'executing';
  if (cmd.status === 'completed') return 'succeeded';
  return 'failed';
}

function lifecycleBadgeClasses(state: PcLifecycleState | 'awaiting_approval' | 'offline' | 'idle' | 'ready' | 'disabled_unsupported'): string {
  switch (state) {
    case 'queued':
      return 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300';
    case 'executing':
      return 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300';
    case 'succeeded':
      return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    case 'failed':
    case 'expired':
      return 'border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300';
    case 'awaiting_approval':
    case 'pending_approval':
      return 'border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-300';
    default:
      return 'border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)]';
  }
}

export const RemotePcCommandCenterPanel: React.FC = () => {
  const [pc, setPc] = useState<RemotePcSnapshot | null>(null);
  const [controlMatrix, setControlMatrix] = useState<InGameControlMatrixEntry[]>([]);
  const [showAll16Controls, setShowAll16Controls] = useState(false);
  const [gameMeta, setGameMeta] = useState<{
    controlsAvailable: boolean;
    controlsDisabledReason: string | null;
    gameStatus: {
      kronusLauncherStatus: string;
      bo7Running: boolean;
      currentMap: string | null;
      currentRound: number | null;
      currentGameMode: string | null;
      liveFps: number | null;
      telemetrySource: string;
      lastGameTelemetryAt: string | null;
    };
  } | null>(null);
  const [pendingApprovalsByAction, setPendingApprovalsByAction] = useState<Record<string, string>>({});
  const [selectedCmd, setSelectedCmd] = useState('git_status');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showWizard, setShowWizard] = useState<boolean>(true);

  const loadPc = useCallback(async () => {
    try {
      const [pcRes, gameRes, matrixRes] = await Promise.all([
        station2Fetch('/api/command-center/pc', { headers: { Accept: 'application/json' } }),
        station2Fetch('/api/command-center/pc/game-status', { headers: { Accept: 'application/json' } }),
        station2Fetch('/api/command-center/pc/game-controls/matrix', { headers: { Accept: 'application/json' } }),
      ]);
      if (pcRes.ok) {
        const data = (await pcRes.json()) as { pc?: RemotePcSnapshot };
        if (data.pc) setPc(data.pc);
      }
      if (gameRes.ok) {
        const gData = (await gameRes.json()) as typeof gameMeta;
        if (gData && gData.gameStatus) setGameMeta(gData);
      }
      if (matrixRes.ok) {
        const mData = (await matrixRes.json()) as { ok?: boolean; controls?: InGameControlMatrixEntry[] };
        if (mData.ok && Array.isArray(mData.controls)) setControlMatrix(mData.controls);
      }
    } catch {
      // Keep last known state
    }
  }, []);

  useEffect(() => {
    void loadPc();
    const timer = window.setInterval(() => {
      void loadPc();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [loadPc]);

  function getGameActionState(action: 'check_kronus_status' | 'launch_kronus_mod' | 'stop_bo7_session'): {
    label: string;
    state: PcLifecycleState | 'awaiting_approval' | 'offline' | 'idle';
    inFlight: boolean;
    detail: string | null;
  } {
    if (!pc?.connected) {
      return { label: 'OFFLINE', state: 'offline', inFlight: false, detail: 'PC Bridge disconnected' };
    }
    const latest = (pc.recentCommands ?? []).find((c) => c.commandKey === action);
    if (latest) {
      const lc = getNormalizedLifecycle(latest);
      const label = lc.toUpperCase();
      return {
        label,
        state: lc,
        inFlight: lc === 'queued' || lc === 'executing',
        detail:
          lc === 'failed'
            ? latest.error || `Exit ${latest.exitCode ?? 1}`
            : lc === 'succeeded'
              ? latest.completedAt
                ? `Completed ${new Date(latest.completedAt).toLocaleTimeString()}`
                : 'Succeeded'
              : lc === 'executing'
                ? `ACK by ${latest.bridgeHost ?? pc.bridgeHost ?? 'PC'}`
                : 'Waiting for PC Bridge poll',
      };
    }
    if (pendingApprovalsByAction[action]) {
      return {
        label: 'AWAITING APPROVAL',
        state: 'awaiting_approval',
        inFlight: false,
        detail: `Gate ${pendingApprovalsByAction[action]} pending in Authorization Center`,
      };
    }
    return { label: 'READY', state: 'idle', inFlight: false, detail: null };
  }

  async function requestGameControl(action: string) {
    setBusyAction(action);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/pc/game-control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
        pc?: RemotePcSnapshot;
        approval?: { id: string };
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? 'Owner sign-in and active PC bridge are required.');
      } else {
        if (data.pc) setPc(data.pc);
        if (data.approval?.id) {
          setPendingApprovalsByAction((prev) => ({ ...prev, [action]: data.approval!.id }));
        }
        setNotice(data.message ?? `Queued ${action}.`);
        void loadPc();
      }
    } catch {
      setErrorMsg('Failed queueing game control.');
    } finally {
      setBusyAction(null);
    }
  }

  async function queueCommand(commandKey: string, targetTaskId?: string) {
    setBusyAction(targetTaskId ? `${commandKey}:${targetTaskId}` : commandKey);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/pc/commands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commandKey, targetTaskId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        pc?: RemotePcSnapshot;
        command?: RecentPcCommand;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Owner authentication is required to queue restricted PC commands.');
      } else {
        if (data.pc) setPc(data.pc);
        setNotice(
          `Command "${commandKey}" (${data.command?.id ?? 'queued'}) is now QUEUED for authenticated outbound PC bridge execution.`,
        );
      }
    } catch {
      setErrorMsg('Failed to queue restricted PC command.');
    } finally {
      setBusyAction(null);
    }
  }

  const terminalCommands = (pc?.allowedCommands ?? []).filter(
    (c) => c.category !== 'task_control' && !c.requiresOwnerApproval,
  );

  const gameControls: Array<{
    action: 'check_kronus_status' | 'launch_kronus_mod' | 'stop_bo7_session';
    label: string;
    hint: string;
    buttonStyle: string;
  }> = [
    {
      action: 'check_kronus_status',
      label: 'Check Kronus',
      hint: 'Read-only PC check: queues immediately and returns queued -> executing -> succeeded/failed',
      buttonStyle:
        'border border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]',
    },
    {
      action: 'launch_kronus_mod',
      label: 'Launch Kronus',
      hint: 'Requires explicit Owner approval; approving immediately dispatches to PC Bridge',
      buttonStyle: 'bg-emerald-600 hover:bg-emerald-500 text-white',
    },
    {
      action: 'stop_bo7_session',
      label: 'Stop BO7',
      hint: 'Requires explicit Owner approval; approving immediately dispatches to PC Bridge',
      buttonStyle: 'bg-red-600 hover:bg-red-500 text-white',
    },
  ];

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
              {pc?.connected
                ? `CONNECTED (${pc.bridgeHost}${pc.bridgeVersion ? ` v${pc.bridgeVersion}` : ''})`
                : 'AWAITING OUTBOUND PC BRIDGE'}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--bw-muted)]">
            {pc?.securityModel ??
              'Authenticated outbound PC bridge only (strict command allowlist, zero arbitrary shell execution).'}
            {pc?.lastHeartbeatAt ? ` · Last heartbeat: ${new Date(pc.lastHeartbeatAt).toLocaleTimeString()} (auto-polls every 5s)` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowWizard((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-500 min-h-[36px]"
          >
            <Wrench className="h-3.5 w-3.5" />
            {showWizard ? 'Hide Windows .EXE Wizard' : 'Windows .EXE Install Wizard'}
          </button>
          <a
            href="/api/command-center/pc/bridge-script"
            download="bw_pc_command_bridge.py"
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] min-h-[36px]"
          >
            <Download className="h-3.5 w-3.5" />
            Bridge Script (.py)
          </a>
          <button
            type="button"
            onClick={() => void loadPc()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] min-h-[36px]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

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

      {showWizard && <PcBridgeWindowsWizardPanel onTelemetryUpdated={() => void loadPc()} />}

      {/* Kronus Launcher & BO7 Live Game Status + Live 4-State Command Controls */}
      <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-3">
        <div className="space-y-1">
          <div className="text-xs font-bold text-[var(--bw-text)]">
            Kronus Launcher &amp; BO7 Runtime Telemetry (Genuine PC Bridge Command States)
          </div>
          <div className="text-[11px] font-mono text-[var(--bw-muted)]">
            Kronus: <strong className="text-[var(--bw-text)] uppercase">{gameMeta?.gameStatus.kronusLauncherStatus ?? 'offline'}</strong> · BO7:{' '}
            <strong className="text-[var(--bw-text)]">{gameMeta?.gameStatus.bo7Running ? 'RUNNING' : 'NOT RUNNING'}</strong> · Map:{' '}
            <strong className="text-[var(--bw-text)]">{gameMeta?.gameStatus.currentMap ?? 'No telemetry'}</strong>
            {gameMeta?.gameStatus.currentRound != null ? ` · Round ${gameMeta.gameStatus.currentRound}` : ''}
            {gameMeta?.gameStatus.currentGameMode ? ` · ${gameMeta.gameStatus.currentGameMode}` : ''}
            {gameMeta?.gameStatus.liveFps != null ? ` · ${gameMeta.gameStatus.liveFps} FPS` : ''}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {gameControls.map((ctrl) => {
            const st = getGameActionState(ctrl.action);
            const disabled = busyAction !== null || !gameMeta?.controlsAvailable || st.inFlight;
            return (
              <div
                key={ctrl.action}
                className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void requestGameControl(ctrl.action)}
                    title={gameMeta?.controlsDisabledReason ?? ctrl.hint}
                    className={`rounded px-3 py-1.5 text-xs font-semibold min-h-[34px] disabled:opacity-50 disabled:cursor-not-allowed ${ctrl.buttonStyle}`}
                  >
                    {busyAction === ctrl.action ? 'Submitting...' : ctrl.label}
                  </button>
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold uppercase whitespace-nowrap ${lifecycleBadgeClasses(st.state)}`}
                  >
                    {st.label}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--bw-muted)] leading-snug">
                  {st.detail ?? ctrl.hint}
                </div>
              </div>
            );
          })}
        </div>

        {gameMeta?.controlsDisabledReason && (
          <p className="text-[11px] text-amber-700 dark:text-amber-400">{gameMeta.controlsDisabledReason}</p>
        )}

        {/* Complete 16 In-Game Controls Matrix (Honest 6-State Lifecycle + Disabled Blockers) */}
        <div className="border-t border-[var(--bw-border)] pt-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--bw-text)]">
              Complete 16 In-Game Controls Audit Matrix ({controlMatrix.filter((c) => c.supported).length} Verified Supported · {controlMatrix.filter((c) => !c.supported).length} Honestly Blocked)
            </span>
            <button
              type="button"
              onClick={() => setShowAll16Controls((prev) => !prev)}
              className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              {showAll16Controls ? 'Collapse 16 Controls Matrix' : 'Inspect All 16 In-Game Controls'}
            </button>
          </div>
          {showAll16Controls && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              {controlMatrix.map((item) => {
                const canRun = item.supported && Boolean(pc?.connected) && busyAction === null;
                return (
                  <div
                    key={item.id}
                    className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 flex flex-col justify-between gap-1.5"
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-semibold text-[var(--bw-text)] leading-snug">{item.label}</span>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase whitespace-nowrap ${lifecycleBadgeClasses(item.lifecycleState)}`}
                      >
                        {item.lifecycleState.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="text-[10px] text-[var(--bw-muted)] leading-snug">
                      {item.supported
                        ? item.verifiedInterface
                        : item.disabledReason}
                    </div>
                    <button
                      type="button"
                      disabled={!canRun}
                      onClick={() => void requestGameControl(item.id)}
                      title={item.supported ? (pc?.connected ? 'Run supported control' : 'Requires live PC Bridge') : item.disabledReason ?? 'Blocked'}
                      className={`mt-1 rounded px-2 py-1 text-[11px] font-semibold disabled:opacity-50 disabled:cursor-not-allowed ${
                        item.supported
                          ? 'bg-orange-600 hover:bg-orange-500 text-white'
                          : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)]'
                      }`}
                    >
                      {item.supported
                        ? item.requiresOwnerApproval
                          ? 'Request Owner Approval'
                          : 'Run Verified Probe'
                        : `Disabled (${item.blockerId ?? 'Blocked'})`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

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
            <span>All Drives ({pc?.hardware?.disks?.length ?? 0})</span>
            <HardDrive className="h-3.5 w-3.5 text-red-500" />
          </div>
          {pc?.hardware?.disks && pc.hardware.disks.length > 0 ? (
            <div className="mt-1 space-y-0.5 font-mono text-[11px] tabular-nums max-h-16 overflow-y-auto">
              {pc.hardware.disks.map((d) => (
                <div key={d.mount} className="flex items-center justify-between gap-2 text-[var(--bw-text)]">
                  <span className="font-semibold">{d.mount}</span>
                  <span>
                    {d.freeGb} GB free <span className="text-[var(--bw-muted)]">/ {d.totalGb} GB</span>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="mt-1 font-mono text-lg font-bold text-[var(--bw-text)]">Awaiting PC</div>
              <div className="text-[11px] text-[var(--bw-muted)]">No live C:/D:/E:/F: stats</div>
            </>
          )}
        </div>
      </div>

      {/* Active Dev Tasks & Restricted Remote Terminal */}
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
                      disabled={busyAction !== null}
                      onClick={() => void queueCommand('pause_task', task.id)}
                      className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] px-2 py-1 text-[11px] text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] disabled:opacity-50"
                    >
                      <Pause className="h-3 w-3" /> Pause
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void queueCommand('resume_task', task.id)}
                      className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] px-2 py-1 text-[11px] text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] disabled:opacity-50"
                    >
                      <Play className="h-3 w-3" /> Resume
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void queueCommand('cancel_task', task.id)}
                      className="inline-flex items-center gap-1 rounded border border-red-500/40 bg-red-500/10 px-2 py-1 text-[11px] text-red-600 dark:text-red-300 disabled:opacity-50"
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
              disabled={busyAction !== null || !pc?.connected}
              title={pc?.connected ? 'Queue allowlisted command' : 'Connect outbound PC Bridge first'}
              onClick={() => void queueCommand(selectedCmd)}
              className="h-9 rounded-md bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              {busyAction === selectedCmd ? 'Queueing...' : 'Queue Command'}
            </button>
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {(pc?.recentCommands ?? []).length === 0 ? (
              <div className="text-[11px] text-[var(--bw-muted)]">No remote commands queued yet.</div>
            ) : (
              (pc?.recentCommands ?? []).slice(0, 8).map((c) => {
                const lc = getNormalizedLifecycle(c);
                return (
                  <div
                    key={c.id}
                    className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2 text-[11px] font-mono space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--bw-text)]">
                        {c.commandKey}
                        {c.exitCode != null ? ` (exit ${c.exitCode})` : ''}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${lifecycleBadgeClasses(lc)}`}
                      >
                        {lc}
                      </span>
                    </div>
                    <div className="text-[10px] text-[var(--bw-muted)]">
                      {c.bridgeHost ? `Host: ${c.bridgeHost} · ` : ''}
                      {c.acknowledgedAt ? `ACK: ${new Date(c.acknowledgedAt).toLocaleTimeString()} · ` : ''}
                      Queued: {new Date(c.createdAt).toLocaleTimeString()}
                    </div>
                    {c.output && (
                      <pre className="text-[10px] text-[var(--bw-text-secondary)] whitespace-pre-wrap break-all max-h-20 overflow-y-auto">
                        {c.output}
                      </pre>
                    )}
                    {c.error && <div className="text-red-500">{c.error}</div>}
                  </div>
                );
              })
            )}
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
                <div
                  key={l.id}
                  className={
                    l.level === 'error'
                      ? 'text-red-400'
                      : l.level === 'warn'
                        ? 'text-amber-300'
                        : 'text-slate-200'
                  }
                >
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
