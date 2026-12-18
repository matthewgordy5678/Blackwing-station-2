import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  Clock,
  Cpu,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

interface ApprovalRequestRecord {
  id: string;
  title: string;
  category: string;
  requestedBy: string;
  summary: string;
  permits: string[];
  forbids: string[];
  requiresExplicitOwnerApproval: boolean;
  status: string;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  decisionNote: string | null;
}

interface PcAuthGateSyncState {
  syncVersion: number;
  leaseHash: string;
  syncedAt: string;
  syncedToPcBridge: boolean;
  lastPcAckAt: string | null;
  lastPcHost: string | null;
  requiresPcSync: boolean;
}

interface ScopedAutoApprovalLease {
  enabled: boolean;
  allowedOfflineScopes: string[];
  allowedMapIds: string[];
  allowedAgentIds: string[];
  explicitlyExcludedCategories: string[];
  durationDays: number;
  expiresAt: string | null;
  maxTasksPerLease: number;
  tasksApprovedInLease: number;
  grantedBy: string | null;
  grantedAt: string | null;
  renewalCount: number;
  lastRenewedAt: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
  pcAuthGateSync: PcAuthGateSyncState;
}

interface LeaseCountdown {
  active: boolean;
  expiresAt: string | null;
  remainingMs: number;
  remainingHours: number;
  remainingDays: number;
  renewalReminderActive: boolean;
  reminderLevel: 'none' | 'renew_soon' | 'expired_or_inactive';
  reminderMessage: string;
}

interface AuthorizationAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  summary: string;
}

interface ApprovalCenterSnapshot {
  scopedAutoApproval: ScopedAutoApprovalLease;
  leaseCountdown?: LeaseCountdown;
  securityReviewPolicy?: {
    independentSecurityReviewRequired: boolean;
    selfReviewBlocked: boolean;
    separateApprovalRequiredFor: string[];
    ollamaExcluded: boolean;
  };
  pendingCount: number;
  approvals: ApprovalRequestRecord[];
  auditLog: AuthorizationAuditEntry[];
}

const DEFAULT_MAP_SCOPE_OPTIONS = [
  'all_eligible_offline_maps',
  'bw_survival_original',
  'bw_independent_original_01',
  'giant',
  'mustafar',
];

const DEFAULT_OFFLINE_SCOPES = [
  'offline_validation',
  'offline_code_review',
  'offline_knowledge_sync',
  'offline_compiler_diagnostics',
  'offline_build_prep',
];

export const OwnerApprovalCenterPanel: React.FC = () => {
  const [data, setData] = useState<ApprovalCenterSnapshot | null>(null);
  const [selectedMaps, setSelectedMaps] = useState<string[]>(['all_eligible_offline_maps', 'bw_survival_original']);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadApprovals = useCallback(async () => {
    try {
      const res = await station2Fetch('/api/command-center/approvals', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const snap = (await res.json()) as ApprovalCenterSnapshot;
        setData(snap);
        if (snap.scopedAutoApproval?.allowedMapIds?.length) {
          setSelectedMaps(snap.scopedAutoApproval.allowedMapIds);
        }
      }
    } catch {
      // keep existing
    }
  }, []);

  useEffect(() => {
    void loadApprovals();
  }, [loadApprovals]);

  function toggleMapScope(mapId: string) {
    setSelectedMaps((prev) => {
      if (prev.includes(mapId)) {
        const next = prev.filter((id) => id !== mapId);
        return next.length > 0 ? next : ['bw_survival_original'];
      }
      return [...prev, mapId];
    });
  }

  async function handleRenewSevenDayLease() {
    setBusyId('renew-7d');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/approvals/lease/renew', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          allowedMapIds: selectedMaps,
          allowedOfflineScopes: DEFAULT_OFFLINE_SCOPES,
          maxTasksPerLease: 200,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as ApprovalCenterSnapshot & { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) {
        setErrorMsg(payload.error || 'Owner sign-in is required to approve or renew the 7-day offline lease.');
      } else {
        setData(payload);
        setNotice(
          `Approved & renewed 7-day offline development lease (sync v${payload.scopedAutoApproval.pcAuthGateSync.syncVersion}, hash ${payload.scopedAutoApproval.pcAuthGateSync.leaseHash}). Security clearance, installations, live launches, and destructive operations remain strictly separate.`,
        );
      }
    } catch {
      setErrorMsg('Failed to renew 7-day offline development lease.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevokeLease() {
    setBusyId('revoke-lease');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/approvals/lease/revoke', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ reason: 'Owner revoked 7-day offline lease from Owner Approval Center' }),
      });
      const payload = (await res.json().catch(() => ({}))) as ApprovalCenterSnapshot & { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) {
        setErrorMsg(payload.error || 'Owner sign-in is required to revoke the offline lease.');
      } else {
        setData(payload);
        setNotice('Revoked offline development lease immediately and queued PC authorization gate revocation sync.');
      }
    } catch {
      setErrorMsg('Failed to revoke offline lease.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDecision(approvalId: string, decision: 'approved' | 'denied') {
    setBusyId(approvalId);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch(`/api/command-center/approvals/${encodeURIComponent(approvalId)}/decide`, {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ decision }),
      });
      const payload = (await res.json().catch(() => ({}))) as ApprovalCenterSnapshot & { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) {
        setErrorMsg(payload.error || 'Owner sign-in is required to approve or deny requests.');
      } else {
        setData(payload);
        setNotice(`Recorded owner decision: ${decision.toUpperCase()}.`);
      }
    } catch {
      setErrorMsg('Failed to submit approval decision.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleBatchApproveRoutine() {
    setBusyId('batch-routine');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/approvals/batch-decide', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          decision: 'approved',
          note: 'Owner safe batch approval for non-security-sensitive routine offline tasks.',
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as ApprovalCenterSnapshot & {
        ok?: boolean;
        decidedIds?: string[];
        skippedSecuritySensitive?: Array<{ id: string; title: string; category: string }>;
        error?: string;
      };
      if (!res.ok || !payload.ok) {
        setErrorMsg(payload.error || 'Owner sign-in is required to batch-approve routine requests.');
      } else {
        setData(payload);
        const approvedCount = payload.decidedIds?.length ?? 0;
        const skippedCount = payload.skippedSecuritySensitive?.length ?? 0;
        setNotice(
          `Batch approved ${approvedCount} routine offline task(s). ${
            skippedCount > 0
              ? `Skipped ${skippedCount} security-sensitive request(s) that require separate explicit Owner approval.`
              : 'No security-sensitive requests were pending.'
          }`,
        );
      }
    } catch {
      setErrorMsg('Failed to execute safe routine batch approval.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleEmergencyRevoke() {
    setBusyId('estop');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/ai-mesh/emergency-stop', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ active: true, reason: 'Owner triggered Emergency Stop from Approval Center' }),
      });
      if (res.ok) {
        setNotice('Emergency Stop activated: AI Autopilot halted, 7-day lease revoked, pending requests suspended.');
        void loadApprovals();
      } else {
        setErrorMsg('Owner or Editor authentication required for Emergency Stop.');
      }
    } catch {
      setErrorMsg('Failed to trigger Emergency Stop.');
    } finally {
      setBusyId(null);
    }
  }

  const lease = data?.scopedAutoApproval;
  const countdown = data?.leaseCountdown;
  const pcSync = lease?.pcAuthGateSync;

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-orange-500" />
              <span>Centralized Owner Approval Center</span>
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Connected directly to the reviewed authorization workflow and PC authorization gate. One 7-day approval covers routine offline development while preserving independent security reviews and separate explicit approvals for security clearance, installations, live launches, and destructive operations.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadApprovals()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            <button
              type="button"
              disabled={busyId === 'estop'}
              onClick={() => void handleEmergencyRevoke()}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
            >
              <AlertOctagon className="h-3.5 w-3.5" />
              Pause Operations &amp; Revoke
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

        {/* Renewal Reminder / Expiration Countdown Banner */}
        {countdown && (
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between ${
              countdown.active && !countdown.renewalReminderActive
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : countdown.renewalReminderActive
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)]'
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              <CalendarClock className="h-4 w-4 shrink-0" />
              <span>{countdown.reminderMessage}</span>
            </div>
            {countdown.active && (
              <span className="font-mono text-[11px] font-bold shrink-0">
                {countdown.remainingDays}d ({countdown.remainingHours}h) remaining
              </span>
            )}
          </div>
        )}

        {/* 7-Day Scoped Offline Development Authorization Lease */}
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-3.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-semibold text-[var(--bw-text)] flex items-center gap-2">
                <Clock className="h-4 w-4 text-orange-500" />
                <span>7-Day Routine Offline Development Authorization</span>
              </div>
              <p className="text-xs text-[var(--bw-muted)]">
                One approval covers eligible offline validation, code review, knowledge sync, compiler diagnostics, and build prep across selected maps &amp; non-Ollama agents.
              </p>
            </div>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase self-start ${
                countdown?.active
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-500/40 bg-slate-500/15 text-[var(--bw-muted)]'
              }`}
            >
              {countdown?.active ? '7-DAY LEASE ACTIVE' : 'INACTIVE / REVOKED'}
            </span>
          </div>

          {/* Explicit Approved Map Scopes */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--bw-muted)]">
              Approved Map Scopes (Tap to include/exclude)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DEFAULT_MAP_SCOPE_OPTIONS.map((mapId) => {
                const active = selectedMaps.includes(mapId);
                return (
                  <button
                    key={mapId}
                    type="button"
                    onClick={() => toggleMapScope(mapId)}
                    className={`rounded border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                      active
                        ? 'border-orange-500/60 bg-orange-500/15 text-orange-600 dark:text-orange-300 font-semibold'
                        : 'border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)]'
                    }`}
                  >
                    {mapId}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Approved Agent Scopes & Separate Security Gates */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[11px]">
            <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 space-y-1">
              <div className="font-semibold text-[var(--bw-text)]">Approved Agent Scopes (Ollama Excluded)</div>
              <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                {(lease?.allowedAgentIds ?? ['all_authorized_codex_1_to_30', 'bw-muse', 'bw-kilo', 'bw-gamedev']).join(', ')}
              </div>
            </div>
            <div className="rounded border border-red-500/30 bg-red-500/5 p-2.5 space-y-1">
              <div className="font-semibold text-red-600 dark:text-red-400 flex items-center gap-1">
                <Lock className="h-3 w-3" /> Separate Explicit Owner Approval Mandatory
              </div>
              <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                security_clearance · installation · live_launch · destructive_operation · privileged_change · public_deployment · spending_request (Independent non-self security review always enforced)
              </div>
            </div>
          </div>

          {/* One-Tap Renew / Revoke Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void handleRenewSevenDayLease()}
              className="h-9 rounded-md bg-orange-600 px-3.5 text-xs font-semibold text-white hover:bg-orange-500 disabled:opacity-50"
            >
              {busyId === 'renew-7d' ? 'Applying 7-Day Lease...' : countdown?.active ? 'Renew 7-Day Offline Lease' : 'Approve 7-Day Offline Development'}
            </button>
            {lease?.enabled && (
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleRevokeLease()}
                className="h-9 rounded-md border border-red-500/40 bg-red-500/10 px-3 text-xs font-semibold text-red-600 dark:text-red-300 hover:bg-red-500/20 disabled:opacity-50"
              >
                {busyId === 'revoke-lease' ? 'Revoking...' : 'Immediate Revoke Lease'}
              </button>
            )}
          </div>

          {/* Lease Metadata + Automatic PC Authorization Gate Sync */}
          <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between text-[11px] font-mono">
            <div className="flex items-center gap-1.5 text-[var(--bw-text)]">
              <Cpu className="h-3.5 w-3.5 text-sky-500 shrink-0" />
              <span>
                PC Auth Gate Sync v{pcSync?.syncVersion ?? 1} · Hash {pcSync?.leaseHash ?? 'pending'}
              </span>
            </div>
            <span
              className={
                pcSync?.syncedToPcBridge
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }
            >
              {pcSync?.syncedToPcBridge
                ? `PC ACKED (${pcSync.lastPcHost ?? 'local-pc'})`
                : 'Awaiting Windows PC Bridge ACK'}
            </span>
          </div>

          {lease?.enabled && lease.expiresAt && (
            <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
              Expires: {new Date(lease.expiresAt).toLocaleString()} · Renewals: {lease.renewalCount ?? 0} · Used {lease.tasksApprovedInLease}/{lease.maxTasksPerLease} offline tasks
            </div>
          )}
        </div>

        {/* Consolidated Pending & Recent Approvals */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--bw-text)]">
              Approval Queue ({data?.pendingCount ?? 0} Pending / {data?.approvals.length ?? 0} Total)
            </h3>
            <button
              type="button"
              disabled={busyId === 'batch-routine'}
              onClick={() => void handleBatchApproveRoutine()}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Safe Batch Approve Routine Offline Tasks</span>
            </button>
          </div>
          {(data?.approvals ?? []).length === 0 ? (
            <p className="text-xs text-[var(--bw-muted)]">No approval requests recorded yet.</p>
          ) : (
            data!.approvals.slice(0, 12).map((req) => (
              <div
                key={req.id}
                className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-[var(--bw-text)]">{req.title}</span>
                      {req.requiresExplicitOwnerApproval && (
                        <span className="inline-flex items-center gap-1 rounded bg-red-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-600 dark:text-red-400">
                          <Lock className="h-3 w-3" /> EXPLICIT OWNER REQUIRED
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--bw-muted)]">
                      [{req.category}] Requested by {req.requestedBy}
                    </div>
                  </div>
                  <span className="rounded border border-[var(--bw-border)] px-2 py-0.5 font-mono text-[10px] uppercase text-[var(--bw-text)]">
                    {req.status.replace(/_/g, ' ')}
                  </span>
                </div>

                <p className="text-xs text-[var(--bw-text-secondary)]">{req.summary}</p>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[11px]">
                  <div className="rounded bg-emerald-500/5 border border-emerald-500/20 p-2">
                    <div className="font-semibold text-emerald-700 dark:text-emerald-300">Permits:</div>
                    <ul className="list-disc pl-4 text-[var(--bw-muted)]">
                      {req.permits.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded bg-red-500/5 border border-red-500/20 p-2">
                    <div className="font-semibold text-red-700 dark:text-red-300">Explicitly Forbids:</div>
                    <ul className="list-disc pl-4 text-[var(--bw-muted)]">
                      {req.forbids.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {req.status === 'pending' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => void handleDecision(req.id, 'approved')}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => void handleDecision(req.id, 'denied')}
                      className="inline-flex items-center gap-1 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Deny
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Authorization & Lease History Audit Log */}
        <div className="space-y-2 border-t border-[var(--bw-border)] pt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--bw-muted)] flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
            <span>Approval &amp; Lease History ({data?.auditLog.length ?? 0})</span>
          </h3>
          <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
            {(data?.auditLog ?? []).slice(0, 20).map((entry) => (
              <div
                key={entry.id}
                className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-[11px] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
              >
                <span className="text-[var(--bw-text)]">{entry.summary}</span>
                <span className="font-mono text-[10px] text-[var(--bw-muted)] shrink-0">
                  {entry.actor} · {new Date(entry.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
