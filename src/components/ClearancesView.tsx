import { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { ReviewStatus, WorkspaceState } from '../types/blackwing';
import {
  DEFAULT_BUILD_ARTIFACT_HASH,
  deriveCodexReviewStatus,
  validateOperatorGatePermission,
} from '../../compiler_tools/securityClearanceEngine';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

interface ClearancesViewProps {
  state: WorkspaceState;
  onUpdateReviewStatus: (reviewId: string, status: ReviewStatus) => void;
  onAssignSupportAgent: (reviewId: string, agentName: string) => void;
  onToggleReviewCheck: (reviewId: string, checkId: string) => void;
  onToggleOperatorGate: (gateId: string) => void;
  onReplaceWorkspaceState?: (next: WorkspaceState) => void;
}

const SUPPORT_AGENTS = [
  'Unassigned',
  'Muse (Format verification)',
  'Anti (Pre-audit diff)',
  'Codex-01 (Verified support)',
  'Codex-02 (Verified support)',
  'Codex-03 (Verified support)',
];

const REVIEW_STATUS_COLOR: Record<ReviewStatus, string> = {
  'Pending Review': 'text-[#FBBF24]',
  'Support Assigned': 'text-[#93C5FD]',
  Cleared: 'text-[#4ADE80]',
  Hold: 'text-[#F87171]',
};

export function ClearancesView({
  state,
  onUpdateReviewStatus,
  onAssignSupportAgent,
  onToggleOperatorGate,
  onReplaceWorkspaceState,
}: ClearancesViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [evidenceDrafts, setEvidenceDrafts] = useState<Record<string, string>>({});
  const [signoffNotes, setSignoffNotes] = useState<Record<string, string>>({});
  const [activeSignoffId, setActiveSignoffId] = useState<string | null>(null);

  const derivedById = new Map(
    state.codexReviews.map((r) => [r.id, deriveCodexReviewStatus(r, { preserveHold: true })]),
  );
  const genuinelyClearedCount = state.codexReviews.filter(
    (r) => derivedById.get(r.id)?.status === 'Cleared',
  ).length;
  const totalChecksDone = state.codexReviews.reduce(
    (acc, r) => acc + r.independentChecks.filter((c) => c.checked).length,
    0,
  );
  const totalChecks = state.codexReviews.reduce((acc, r) => acc + r.independentChecks.length, 0);
  const authorizedCount = state.operatorGates.filter((g) => g.authorized && !g.revokedAt).length;

  async function handlePrepareCheck(reviewId: string, checkId: string, nextChecked: boolean, supportAgent: string) {
    const key = `${reviewId}:${checkId}`;
    const evidenceRef =
      evidenceDrafts[key]?.trim() ||
      `Verified by ${supportAgent !== 'Unassigned' ? supportAgent : 'Support Agent'} on staged diff`;
    setBusyId(key);
    setBanner(null);
    try {
      const res = await station2Fetch('/api/clearances/prepare-check', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          reviewId,
          checkId,
          checked: nextChecked,
          preparedBy: supportAgent !== 'Unassigned' ? supportAgent : 'Support Agent',
          evidenceRef,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        state?: WorkspaceState;
        codex5ReadyNotifications?: string[];
        error?: string;
      };
      if (!res.ok) {
        setBanner({ kind: 'error', text: data.error ?? 'Failed to record verification check.' });
      } else {
        if (data.state && onReplaceWorkspaceState) onReplaceWorkspaceState(data.state);
        const readyList = data.codex5ReadyNotifications ?? [];
        setBanner({
          kind: 'ok',
          text:
            readyList.length > 0
              ? `Evidence recorded. Codex 5 notified for independent sign-off: ${readyList.join(', ')}.`
              : 'Support evidence recorded. Codex 5 independent sign-off remains required.',
        });
      }
    } catch {
      setBanner({ kind: 'error', text: 'Could not reach Station 2 backend for clearance check.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCodex5SignOff(reviewId: string) {
    const note = (signoffNotes[reviewId] ?? '').trim();
    setBusyId(`signoff:${reviewId}`);
    setBanner(null);
    try {
      const res = await station2Fetch('/api/clearances/codex5-signoff', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          reviewId,
          codex5VerificationNote: note,
          actorRole: 'Codex 5',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        state?: WorkspaceState;
        unlockedBlockers?: string[];
        signature?: { signatureHash: string };
        error?: string;
      };
      if (!res.ok) {
        setBanner({ kind: 'error', text: data.error ?? 'Codex 5 sign-off rejected.' });
      } else {
        if (data.state && onReplaceWorkspaceState) onReplaceWorkspaceState(data.state);
        setActiveSignoffId(null);
        const unlocked = data.unlockedBlockers?.length
          ? ` Unlocked downstream: ${data.unlockedBlockers.join(', ')}.`
          : '';
        setBanner({
          kind: 'ok',
          text: `Codex 5 signed clearance (${data.signature?.signatureHash ?? 'verified'}).${unlocked}`,
        });
      }
    } catch {
      setBanner({ kind: 'error', text: 'Network error recording Codex 5 sign-off.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevoke(targetType: 'review' | 'operatorGate', id: string) {
    setBusyId(`revoke:${id}`);
    setBanner(null);
    try {
      const res = await station2Fetch('/api/clearances/revoke', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ targetType, id }),
      });
      const data = (await res.json().catch(() => ({}))) as { state?: WorkspaceState; error?: string };
      if (!res.ok) {
        setBanner({ kind: 'error', text: data.error ?? 'Revocation failed.' });
      } else {
        if (data.state && onReplaceWorkspaceState) onReplaceWorkspaceState(data.state);
        setBanner({ kind: 'ok', text: `Revoked ${targetType === 'review' ? 'Codex 5 clearance signature' : 'operator approval'} immediately.` });
      }
    } catch {
      setBanner({ kind: 'error', text: 'Could not reach Station 2 backend for revocation.' });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* P0 Clearance Integrity Banner */}
      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-emerald-200">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-white">
              Evidence-Derived Security Clearance Guard Active (Rule 001 • $0 Spend)
            </div>
            <p className="text-[#B8D8C8] mt-0.5">
              Clearance status is computed strictly from completed mandatory checks plus a valid independent Codex 5 signature matching the current build artifact hash. Support agents prepare audits in priority order (GrayWolf → Rev75 → Compiler/Writer) without bypassing Codex 5 sign-off.
            </p>
          </div>
        </div>
        <div className="font-mono text-xs text-emerald-300 shrink-0 tabular-nums">
          {genuinelyClearedCount}/{state.codexReviews.length} cleared · {totalChecksDone}/{totalChecks} checks
        </div>
      </div>

      {banner && (
        <div
          role="status"
          className={`rounded-md border px-3.5 py-2.5 text-xs ${
            banner.kind === 'error'
              ? 'border-red-500/40 bg-red-500/10 text-red-200'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Section 1: Codex 5 Independent Security Clearance Queue */}
      <section aria-labelledby="codex5-heading" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 id="codex5-heading" className="text-lg font-semibold text-white">
              Codex 5 Security Clearance Queue (Priority Ordered)
            </h2>
            <p className="text-xs text-[#8C9AB0] mt-1">
              GrayWolf unblocks Ghosts, Rev75 unblocks autonomous AI comms, and CP2/CP3 + Manifest + Writer unblock native BO7 map compilation.
            </p>
          </div>
          <div className="font-mono text-xs text-[#8C9AB0] tabular-nums">
            {genuinelyClearedCount}/{state.codexReviews.length} genuinely cleared
          </div>
        </div>

        <div className="border border-[#222D40] bg-[#111723] rounded-lg divide-y divide-[#222D40]">
          {state.codexReviews.map((review, idx) => {
            const derived = derivedById.get(review.id)!;
            const checksDone = review.independentChecks.filter((c) => c.checked).length;
            const isCleared = derived.status === 'Cleared';
            const signoffOpen = activeSignoffId === review.id;

            return (
              <div key={review.id} className="p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded bg-[#0B0F17] border border-[#222D40] px-1.5 py-0.5 font-mono text-[10px] text-[#93C5FD]">
                        P{idx + 1}
                      </span>
                      <span className="text-sm font-semibold text-white">{review.title}</span>
                      <span aria-hidden="true" className="text-[#4B5B73]">·</span>
                      <span className={`font-medium ${REVIEW_STATUS_COLOR[derived.status]}`}>
                        {derived.status}
                      </span>
                      <span aria-hidden="true" className="text-[#4B5B73]">·</span>
                      <span className="font-mono text-[#8C9AB0] tabular-nums">
                        {checksDone}/{review.independentChecks.length} checks
                      </span>
                      {derived.readyForCodex5Notification && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                          <Bell className="w-3 h-3" />
                          Codex 5 Notified — Ready for Sign-Off
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#9AA8BE]">
                      Unlocks: <span className="text-[#E6ECF5]">{review.unlocks}</span>
                      {review.buildArtifactHash && (
                        <span className="ml-2 font-mono text-[11px] text-[#6E7E96]">
                          Build: {review.buildArtifactHash}
                        </span>
                      )}
                    </p>
                    {derived.blockingReasons.length > 0 && (
                      <p className="text-[11px] text-[#FBBF24] flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        {derived.blockingReasons.join(' ')}
                      </p>
                    )}
                    {isCleared && review.codex5Signature && (
                      <p className="text-[11px] font-mono text-[#4ADE80]">
                        Signed by Codex 5 ({review.codex5Signature.signatureHash}) at {review.codex5Signature.signedAt}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor={`support-${review.id}`} className="sr-only">
                      Support agent for {review.title}
                    </label>
                    <select
                      id={`support-${review.id}`}
                      value={review.supportAgent}
                      onChange={(e) => onAssignSupportAgent(review.id, e.target.value)}
                      className="h-9 px-2.5 text-xs bg-[#0B0F17] border border-[#222D40] rounded-md text-[#E6ECF5] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
                    >
                      {SUPPORT_AGENTS.map((ag) => (
                        <option key={ag} value={ag}>
                          {ag}
                        </option>
                      ))}
                    </select>

                    {!isCleared ? (
                      <button
                        type="button"
                        disabled={!derived.nonCodexChecksPassed || busyId !== null}
                        onClick={() => setActiveSignoffId(signoffOpen ? null : review.id)}
                        title={
                          derived.nonCodexChecksPassed
                            ? 'Record independent Codex 5 cryptographic sign-off'
                            : 'Complete all mandatory pre-audit verification checks first'
                        }
                        className="h-9 px-3.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors bg-[#DC2626] hover:bg-[#B91C1C] text-white disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1.5"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        {signoffOpen ? 'Close Sign-Off' : 'Codex 5 Sign-Off'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => void handleRevoke('review', review.id)}
                        className="h-9 px-3.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 bg-red-500/15 border border-red-500/40 text-red-300 hover:bg-red-500/25 inline-flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Revoke Clearance
                      </button>
                    )}

                    {!isCleared && derived.status !== 'Hold' && (
                      <button
                        type="button"
                        onClick={() => onUpdateReviewStatus(review.id, 'Hold')}
                        className="h-9 px-3 text-xs font-medium bg-[#1A2232] hover:bg-[#243044] text-[#C7D1E0] rounded-md whitespace-nowrap shrink-0 transition-colors"
                      >
                        Hold
                      </button>
                    )}
                  </div>
                </div>

                {/* Independent Codex 5 Signature Drawer */}
                {signoffOpen && !isCleared && (
                  <div className="rounded-md border border-amber-500/40 bg-[#0B0F17] p-3.5 space-y-2.5">
                    <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Independent Codex 5 Clearance Signature (Cannot be bypassed by support agents)
                    </div>
                    <input
                      type="text"
                      value={signoffNotes[review.id] ?? ''}
                      onChange={(e) =>
                        setSignoffNotes((prev) => ({ ...prev, [review.id]: e.target.value }))
                      }
                      placeholder="Enter Codex 5 audit verification note (min 10 chars, e.g. Diff audited, Rule 001 & bounds verified)"
                      aria-label={`Codex 5 verification note for ${review.title}`}
                      className="w-full rounded border border-[#222D40] bg-[#111723] px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void handleCodex5SignOff(review.id)}
                      className="rounded-md bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      Sign &amp; Clear Review (Unlock Downstream)
                    </button>
                  </div>
                )}

                {/* Independent security checks */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                  {review.independentChecks.map((chk) => {
                    const isCodexCheck = /codex 5/i.test(chk.label);
                    const draftKey = `${review.id}:${chk.id}`;
                    return (
                      <div
                        key={chk.id}
                        className="rounded-md border border-[#1E283A] bg-[#0B0F17] p-2.5 space-y-2"
                      >
                        <button
                          type="button"
                          disabled={isCodexCheck || busyId !== null}
                          onClick={() =>
                            void handlePrepareCheck(review.id, chk.id, !chk.checked, review.supportAgent)
                          }
                          className="w-full flex items-start gap-2 text-left text-xs text-[#9AA8BE] hover:text-[#E6ECF5] disabled:cursor-not-allowed disabled:opacity-75"
                        >
                          <span
                            aria-hidden="true"
                            className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                              chk.checked
                                ? 'bg-[#16A34A] border-[#16A34A] text-white'
                                : 'border-[#33435E] bg-[#111723]'
                            }`}
                          >
                            {chk.checked && <Check className="w-3 h-3" />}
                          </span>
                          <span className={chk.checked ? 'text-[#C7D1E0]' : ''}>
                            {chk.label}
                            {isCodexCheck && (
                              <span className="block text-[10px] font-mono text-amber-400 mt-0.5">
                                Locked to Codex 5 Sign-Off button
                              </span>
                            )}
                          </span>
                        </button>
                        {!isCodexCheck && !chk.checked && (
                          <input
                            type="text"
                            value={evidenceDrafts[draftKey] ?? ''}
                            onChange={(e) =>
                              setEvidenceDrafts((prev) => ({ ...prev, [draftKey]: e.target.value }))
                            }
                            placeholder="Optional evidence ref before checking..."
                            aria-label={`Evidence reference for ${chk.label}`}
                            className="w-full rounded border border-[#222D40] bg-[#111723] px-2 py-1 text-[11px] text-[#C7D1E0]"
                          />
                        )}
                        {chk.evidenceRef && (
                          <div className="text-[10px] font-mono text-emerald-400 truncate">
                            Evidence: {chk.evidenceRef}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Personal Operator Actions (Preserved Genuine Approvals with Scope/Expiry/Hash) */}
      <section aria-labelledby="operator-gates-heading" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 id="operator-gates-heading" className="text-lg font-semibold text-white">
              Personal Operator Approvals (Scope &amp; Build-Hash Bound)
            </h2>
            <p className="text-xs text-[#8C9AB0] mt-1">
              Genuine existing approvals are preserved and reused automatically within valid scope &amp; unchanged build hash—never prompting twice for identical authorized actions, while blocking stale or revoked builds.
            </p>
          </div>
          <div className="font-mono text-xs text-[#8C9AB0] tabular-nums">
            {authorizedCount}/4 authorized
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {state.operatorGates.map((gate) => {
            const currentHash = gate.approvedBuildHash ?? DEFAULT_BUILD_ARTIFACT_HASH;
            const scopeCheck = validateOperatorGatePermission(gate, currentHash);
            return (
              <div
                key={gate.id}
                className="border border-[#222D40] bg-[#111723] rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-[#8C9AB0] tabular-nums">
                      Action 0{gate.order} of 04
                    </span>
                    <span
                      className={`font-medium flex items-center gap-1 ${
                        scopeCheck.allowed ? 'text-[#4ADE80]' : 'text-[#FBBF24]'
                      }`}
                    >
                      {scopeCheck.allowed ? (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Authorized (Reusable)
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          {gate.revokedAt ? 'Revoked' : 'Awaiting Operator'}
                        </>
                      )}
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold text-white leading-snug">
                    {gate.title}
                  </h3>
                  <p className="text-xs text-[#9AA8BE] leading-relaxed">
                    {gate.description}
                  </p>

                  <div className="rounded bg-[#0B0F17] border border-[#1E283A] p-2.5 space-y-1 font-mono text-[10px] text-[#9AA8BE]">
                    <div>Scope: <span className="text-[#93C5FD]">{gate.scope ?? `operator:${gate.id}`}</span></div>
                    <div>Nexus Permission: <span className="text-[#E6ECF5]">{gate.nexusPermission ?? 'OPERATOR_GATE'}</span></div>
                    {gate.approvedBuildHash && (
                      <div>Bound Build Hash: <span className="text-[#4ADE80]">{gate.approvedBuildHash}</span></div>
                    )}
                    {gate.expiresAt && (
                      <div>Expires: <span>{gate.expiresAt.slice(0, 10)}</span></div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#1E283A] flex items-center justify-between gap-3">
                  <span className="font-mono text-[11px] text-[#738299] tabular-nums">
                    {gate.authorized && gate.authorizedAt
                      ? `Signed ${gate.authorizedAt}`
                      : gate.revokedAt
                        ? `Revoked ${gate.revokedAt.slice(0, 10)}`
                        : 'Not yet signed'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      gate.authorized
                        ? void handleRevoke('operatorGate', gate.id)
                        : onToggleOperatorGate(gate.id)
                    }
                    className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626] ${
                      gate.authorized
                        ? 'bg-[#1A2232] hover:bg-[#243044] text-[#C7D1E0]'
                        : 'bg-[#16A34A] hover:bg-[#15803D] text-white'
                    }`}
                  >
                    {gate.authorized ? 'Revoke Authorization' : 'Authorize Gate'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
