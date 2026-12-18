import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { station2Fetch } from '../services/station2Session';

interface CoordinatorChainItem {
  priority: number;
  agentId: string;
  name: string;
  connectionStatus: string;
  workState: string;
  isOnline: boolean;
  lastHeartbeatAt: string | null;
  lastAcknowledgedAt: string | null;
  statusDetail: string;
}

interface CodexWorkerRow {
  agentId: string;
  name: string;
  connectionStatus: string;
  isActiveWorker: boolean;
  workState: string;
  currentAssignment: { id: string; title: string; status: string; linkedBlockerId: string | null } | null;
  lastHeartbeatAt: string | null;
  lastAcknowledgedAt: string | null;
  lastCompletedTask: { id: string; title: string; completedAt: string } | null;
  credentialExpiry: string;
  usageStatus: string;
  blockingDependencies: string[];
  idleDurationMinutes: number | null;
  taskHistoryCount: number;
  completedTasksCount: number;
  completionEvidenceCount: number;
}

interface WorkforceRecoverySnapshot {
  ok: boolean;
  ollamaExcluded: boolean;
  museAvailable: boolean;
  activeCoordinatorId: string | null;
  failoverActive: boolean;
  failoverState: 'primary_muse_online' | 'failover_coordinator_active' | 'no_online_coordinator';
  failoverReason: string;
  coordinatorChain: CoordinatorChainItem[];
  lastFailoverAction: {
    activeCoordinatorId: string | null;
    failoverTriggeredAt: string | null;
    failoverBy: string | null;
    reason: string | null;
    reassignedTaskIds: string[];
  } | null;
  registeredIdentitiesCount: number;
  activeConnectedWorkersCount: number;
  offlineRegisteredIdentitiesCount: number;
  disconnectedSessionsCount?: number;
  stalledTasks?: Array<{ id: string; title: string; assignedAgentId: string | null; stalledMinutes: number }>;
  expiredCredentialsAgents?: Array<{ agentId: string; name: string; credentialExpiresAt: string }>;
  idleAvailableWorkers?: Array<{ agentId: string; name: string }>;
  failedTasksHistory?: Array<{ id: string; title: string; retryCount: number }>;
  fileOwnershipLocks?: Array<{ filePath: string; agentId: string; taskId: string }>;
  reviewerAuthorityPolicy?: { selfReviewBlocked: boolean; impersonationBlocked: boolean; securityReviewers: string[] };
  codexSummary: {
    registeredCount: number;
    activeConnectedCount: number;
    offlineCount: number;
    workingCount: number;
  };
  codexRoster: CodexWorkerRow[];
  honestyNotice: string;
}

export const WorkforceRecoveryPanel: React.FC = () => {
  const [data, setData] = useState<WorkforceRecoverySnapshot | null>(null);
  const [codexFilter, setCodexFilter] = useState<'all' | 'active' | 'offline'>('all');
  const [showCodexTable, setShowCodexTable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadRecovery = useCallback(async () => {
    try {
      const res = await station2Fetch('/api/ai-mesh/workforce-recovery', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const json = (await res.json()) as WorkforceRecoverySnapshot;
        if (json.ok) setData(json);
      }
    } catch {
      // Keep last known snapshot
    }
  }, []);

  useEffect(() => {
    void loadRecovery();
    const timer = window.setInterval(() => {
      void loadRecovery();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [loadRecovery]);

  async function triggerFailover(preferredCoordinatorId?: string) {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/ai-mesh/workforce-recovery/failover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferredCoordinatorId }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        summary?: string;
        error?: string;
        snapshot?: WorkforceRecoverySnapshot;
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || json.summary || 'Coordinator failover requires Owner/collaborator authentication.');
      } else {
        if (json.snapshot) setData(json.snapshot);
        setNotice(json.summary ?? 'Coordinator failover executed.');
      }
    } catch {
      setErrorMsg('Could not reach Station 2 backend for coordinator failover.');
    } finally {
      setBusy(false);
    }
  }

  async function triggerAutoQueue() {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/ai-mesh/workforce-recovery/auto-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        assignedCount?: number;
        skippedReasons?: string[];
        error?: string;
        snapshot?: WorkforceRecoverySnapshot;
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Auto-queue requires Owner/collaborator authentication.');
      } else {
        if (json.snapshot) setData(json.snapshot);
        setNotice(
          json.assignedCount
            ? `Auto-queued ${json.assignedCount} eligible task(s) to online idle workers with independent security reviewers.`
            : json.skippedReasons?.[0] ?? 'No eligible unassigned tasks ready for online idle workers.',
        );
      }
    } catch {
      setErrorMsg('Could not reach Station 2 backend for workforce auto-queue.');
    } finally {
      setBusy(false);
    }
  }

  const filteredCodex = (data?.codexRoster ?? []).filter((row) => {
    if (codexFilter === 'active') return row.isActiveWorker;
    if (codexFilter === 'offline') return !row.isActiveWorker;
    return true;
  });

  return (
    <div className="rounded-xl border border-[#1E283A] bg-[#101726] p-4 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Users className="h-4 w-4 text-orange-400" />
              <span>Workforce Recovery &amp; Coordinator Failover (Muse → Kilo → Iceman)</span>
            </h3>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                data?.failoverState === 'primary_muse_online'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : data?.failoverState === 'failover_coordinator_active'
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              }`}
            >
              {data?.activeCoordinatorId ? `ACTIVE: ${data.activeCoordinatorId}` : 'NO ONLINE COORDINATOR'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-300">
            {data?.failoverReason ?? 'Checking live coordinator chain (Muse -> Kilo -> Iceman)...'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={() => void triggerAutoQueue()}
            className="rounded-md bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {busy ? 'Working...' : 'Auto-Queue Eligible Work'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void triggerFailover('agent-kilo')}
            className="rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {busy ? 'Running Failover...' : 'Failover to Kilo / Iceman'}
          </button>
          <button
            type="button"
            onClick={() => void loadRecovery()}
            className="inline-flex items-center gap-1 rounded-md border border-[#2A3955] bg-[#162033] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#1E2C45]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className="rounded border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Honest Active vs Registered Separation */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
        <div className="rounded-lg border border-[#1E283A] bg-[#0B0F17] p-2.5">
          <div className="text-[11px] text-slate-400">Active Connected Workers</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-emerald-400 tabular-nums">
            {data?.activeConnectedWorkersCount ?? 0}
          </div>
          <div className="text-[10px] text-slate-400">
            Idle Ready: {data?.idleAvailableWorkers?.length ?? 0} · Verified HB only
          </div>
        </div>
        <div className="rounded-lg border border-[#1E283A] bg-[#0B0F17] p-2.5">
          <div className="text-[11px] text-slate-400">Registered Identities</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-slate-200 tabular-nums">
            {data?.registeredIdentitiesCount ?? 0}
          </div>
          <div className="text-[10px] text-slate-400">
            Disconnected: {data?.offlineRegisteredIdentitiesCount ?? 0} · Expired Creds: {data?.expiredCredentialsAgents?.length ?? 0}
          </div>
        </div>
        <div className="rounded-lg border border-[#1E283A] bg-[#0B0F17] p-2.5">
          <div className="text-[11px] text-slate-400">Codex 1–30 &amp; Stalled Tasks</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-orange-400 tabular-nums">
            {data?.codexSummary.activeConnectedCount ?? 0} / {data?.codexSummary.registeredCount ?? 30}
          </div>
          <div className="text-[10px] text-slate-400">
            Stalled: {data?.stalledTasks?.length ?? 0} · File Locks: {data?.fileOwnershipLocks?.length ?? 0}
          </div>
        </div>
        <div className="rounded-lg border border-[#1E283A] bg-[#0B0F17] p-2.5">
          <div className="text-[11px] text-slate-400">Coordinator Priority (No Impersonation)</div>
          <div className="mt-1 space-y-0.5 font-mono text-[10px]">
            {(data?.coordinatorChain ?? []).map((c) => (
              <div key={c.agentId} className="flex items-center justify-between gap-1">
                <span className="truncate text-slate-200">
                  {c.priority}. {c.name}
                </span>
                <span className={c.isOnline ? 'text-emerald-400 font-bold' : 'text-amber-400'}>
                  {c.isOnline ? 'ONLINE' : 'OFFLINE'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex items-center gap-1.5">
          {data?.activeConnectedWorkersCount ? (
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          ) : (
            <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          )}
          <span>
            {data?.honestyNotice ?? 'Ollama excluded. Only connected agents count as active workers.'} · Self-Review Blocked
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowCodexTable((prev) => !prev)}
          className="rounded border border-[#2A3955] bg-[#162033] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-[#1E2C45]"
        >
          {showCodexTable ? 'Hide Codex 1–30 Diagnostics' : `Inspect Codex 1–30 Roster (${data?.codexSummary.registeredCount ?? 30})`}
        </button>
      </div>

      {showCodexTable && (
        <div className="space-y-2 border-t border-[#1E283A] pt-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(['all', 'active', 'offline'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setCodexFilter(f)}
                className={`rounded px-2.5 py-1 text-[11px] font-semibold uppercase ${
                  codexFilter === f
                    ? 'bg-orange-600 text-white'
                    : 'border border-[#2A3955] bg-[#0B0F17] text-slate-300'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="max-h-64 overflow-auto rounded-lg border border-[#1E283A] bg-[#0B0F17]">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead>
                <tr className="border-b border-[#1E283A] text-slate-400 font-mono">
                  <th className="px-2.5 py-2">Worker</th>
                  <th className="px-2.5 py-2">Status</th>
                  <th className="px-2.5 py-2">Assignment</th>
                  <th className="px-2.5 py-2">Heartbeat / ACK</th>
                  <th className="px-2.5 py-2">Usage &amp; Blockers</th>
                  <th className="px-2.5 py-2 text-right">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E283A] font-mono">
                {filteredCodex.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-4 text-center text-slate-400">
                      No Codex workers match filter "{codexFilter}".
                    </td>
                  </tr>
                ) : (
                  filteredCodex.map((row) => (
                    <tr key={row.agentId} className="hover:bg-[#162033]/50">
                      <td className="px-2.5 py-1.5 font-semibold text-white whitespace-nowrap">{row.name}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        <span className={row.isActiveWorker ? 'text-emerald-400 font-bold' : 'text-amber-400'}>
                          {row.isActiveWorker ? `ONLINE (${row.workState})` : 'OFFLINE'}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 text-slate-300 max-w-[180px] truncate">
                        {row.currentAssignment ? row.currentAssignment.title : 'Idle / unassigned'}
                      </td>
                      <td className="px-2.5 py-1.5 text-slate-400 whitespace-nowrap">
                        HB: {row.lastHeartbeatAt ? new Date(row.lastHeartbeatAt).toLocaleTimeString() : 'None'} · ACK:{' '}
                        {row.lastAcknowledgedAt ? new Date(row.lastAcknowledgedAt).toLocaleTimeString() : 'None'}
                      </td>
                      <td className="px-2.5 py-1.5 text-slate-300 max-w-[200px] truncate">
                        {row.usageStatus}
                        {row.blockingDependencies.length > 0 ? ` · ${row.blockingDependencies[0]}` : ''}
                      </td>
                      <td className="px-2.5 py-1.5 text-right text-slate-300 whitespace-nowrap tabular-nums">
                        {row.completedTasksCount} done / {row.completionEvidenceCount} ev
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
