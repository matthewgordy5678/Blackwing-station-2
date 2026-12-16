import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { getStation2AuthHeaders } from '../services/station2Session';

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

interface ScopedAutoApprovalLease {
  enabled: boolean;
  allowedOfflineScopes: string[];
  explicitlyExcludedCategories: string[];
  expiresAt: string | null;
  maxTasksPerLease: number;
  tasksApprovedInLease: number;
  grantedBy: string | null;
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
  pendingCount: number;
  approvals: ApprovalRequestRecord[];
  auditLog: AuthorizationAuditEntry[];
}

export const OwnerApprovalCenterPanel: React.FC = () => {
  const [data, setData] = useState<ApprovalCenterSnapshot | null>(null);
  const [durationMin, setDurationMin] = useState(60);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadApprovals = useCallback(async () => {
    try {
      const res = await fetch('/api/command-center/approvals', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        setData((await res.json()) as ApprovalCenterSnapshot);
      }
    } catch {
      // keep existing
    }
  }, []);

  useEffect(() => {
    void loadApprovals();
  }, [loadApprovals]);

  async function handleToggleLease(enabled: boolean) {
    setBusyId('lease');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/command-center/approvals/scoped-lease', {
        method: 'PATCH',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          enabled,
          durationMinutes: durationMin,
          allowedOfflineScopes: ['offline_validation', 'offline_code_review', 'offline_knowledge_sync'],
          maxTasksPerLease: 15,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as ApprovalCenterSnapshot & { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) {
        setErrorMsg(payload.error || 'Owner authentication is required to modify auto-approval leases.');
      } else {
        setData(payload);
        setNotice(
          enabled
            ? `Enabled time-limited (${durationMin}m) offline scoped auto-approval. Installations, live launches, privileged changes, and public deployments remain explicitly locked.`
            : 'Disabled offline scoped auto-approval lease.',
        );
      }
    } catch {
      setErrorMsg('Failed to update scoped auto-approval lease.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDecision(approvalId: string, decision: 'approved' | 'denied') {
    setBusyId(approvalId);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/command-center/approvals/${encodeURIComponent(approvalId)}/decide`, {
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

  async function handleEmergencyRevoke() {
    setBusyId('estop');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai-mesh/emergency-stop', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ active: true, reason: 'Owner triggered Emergency Stop from Approval Center' }),
      });
      if (res.ok) {
        setNotice('Emergency Stop activated: AI Autopilot halted, scoped auto-approval disabled, pending requests revoked.');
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

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-red-500" />
              <span>Consolidated Owner Approval Center</span>
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Shows exactly what each approval permits and forbids. Installations, live game launches, privileged changes, public deployments, and spending requests ALWAYS require explicit owner approval.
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
              Emergency Stop &amp; Revoke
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

        {/* Time-Limited Scoped Auto-Approval Lease */}
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-semibold text-[var(--bw-text)] flex items-center gap-2">
                <Clock className="h-4 w-4 text-sky-500" />
                <span>Narrowly Scoped Offline Auto-Approval Lease</span>
              </div>
              <p className="text-xs text-[var(--bw-muted)]">
                Permits ONLY offline validation, code review, and knowledge sync within the lease window. Never permits installs, live launches, privileged edits, or public deploys.
              </p>
            </div>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase self-start ${
                lease?.enabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-500/40 bg-slate-500/15 text-[var(--bw-muted)]'
              }`}
            >
              {lease?.enabled ? 'ACTIVE LEASE' : 'DISABLED'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Lease duration"
              value={durationMin}
              onChange={(e) => setDurationMin(Number(e.target.value))}
              className="h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 text-xs text-[var(--bw-text)]"
            >
              <option value={30}>30 minutes</option>
              <option value={60}>60 minutes</option>
              <option value={180}>3 hours</option>
              <option value={360}>6 hours</option>
            </select>
            <button
              type="button"
              disabled={busyId === 'lease'}
              onClick={() => void handleToggleLease(true)}
              className="h-9 rounded-md bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              Grant Time-Limited Offline Lease
            </button>
            {lease?.enabled && (
              <button
                type="button"
                disabled={busyId === 'lease'}
                onClick={() => void handleToggleLease(false)}
                className="h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 text-xs font-medium text-[var(--bw-text)]"
              >
                Revoke Lease
              </button>
            )}
          </div>

          {lease?.enabled && lease.expiresAt && (
            <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
              Expires: {new Date(lease.expiresAt).toLocaleString()} · Used {lease.tasksApprovedInLease}/{lease.maxTasksPerLease} offline tasks
            </div>
          )}
        </div>

        {/* Consolidated Pending & Recent Approvals */}
        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-[var(--bw-text)]">
            Approval Queue ({data?.pendingCount ?? 0} Pending / {data?.approvals.length ?? 0} Total)
          </h3>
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

        {/* Authorization Audit Log */}
        <div className="space-y-2 border-t border-[var(--bw-border)] pt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--bw-muted)] flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
            <span>Authorization Audit Log ({data?.auditLog.length ?? 0})</span>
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
