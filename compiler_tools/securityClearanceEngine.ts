import crypto from 'node:crypto';
import type {
  Codex5SignatureRecord,
  CodexReviewItem,
  OperatorGateItem,
  ReviewStatus,
  WorkspaceState,
} from '../src/types/blackwing.ts';

// ============================================================================
// P0 — Codex 5 Security Clearance & Operator Approval Verification Engine
// Strictly derives clearance status from actual mandatory checks + independent
// Codex 5 signature + artifact hash match. Zero simulated/hardcoded clearances.
// ============================================================================

export const DEFAULT_BUILD_ARTIFACT_HASH = 'bw-s2-canonical-2026-12-15-r1';

export const PRIORITY_SUPPORT_ASSIGNMENTS: Record<
  string,
  { priorityOrder: number; defaultSupport: string; artifactHash: string }
> = {
  'rev-graywolf': {
    priorityOrder: 1,
    defaultSupport: 'Muse (Format verification)',
    artifactHash: 'graywolf-poc-r1',
  },
  'rev-rev75': {
    priorityOrder: 2,
    defaultSupport: 'Anti (Pre-audit diff)',
    artifactHash: 'rev75-gateway-r1',
  },
  'rev-cp2-cp3': {
    priorityOrder: 3,
    defaultSupport: 'Codex-01 (Verified support)',
    artifactHash: 'compiler-cp2-cp3-r1',
  },
  'rev-manifest-codec': {
    priorityOrder: 4,
    defaultSupport: 'Codex-02 (Verified support)',
    artifactHash: 'manifest-codec-r1',
  },
  'rev-writer': {
    priorityOrder: 5,
    defaultSupport: 'Codex-03 (Verified support)',
    artifactHash: 'writer-atomic-r1',
  },
};

export const OPERATOR_GATE_METADATA: Record<
  string,
  { scope: string; nexusPermission: string; buildHash: string }
> = {
  'op-1-auth': {
    scope: 'nexus:agent-identities:renew',
    nexusPermission: 'NEXUS_IDENTITY_PROVISION',
    buildHash: DEFAULT_BUILD_ARTIFACT_HASH,
  },
  'op-2-gateway': {
    scope: 'nexus:gateway:rev75:deploy',
    nexusPermission: 'NEXUS_GATEWAY_ENABLE',
    buildHash: 'rev75-gateway-r1',
  },
  'op-3-install': {
    scope: 'kronos:mods:stage-verified-candidates',
    nexusPermission: 'KRONOS_STAGED_MOD_INSTALL',
    buildHash: DEFAULT_BUILD_ARTIFACT_HASH,
  },
  'op-4-playtest': {
    scope: 'kronos:private-match:authorized-playtest',
    nexusPermission: 'KRONOS_AUTHORIZED_PLAYTEST',
    buildHash: DEFAULT_BUILD_ARTIFACT_HASH,
  },
};

export function isCodex5SignatureValid(
  review: CodexReviewItem,
  currentBuildHash?: string,
): boolean {
  const sig = review.codex5Signature;
  if (!sig) return false;
  if (sig.signer !== 'Codex 5') return false;
  if (!sig.signatureHash || sig.signatureHash.trim().length < 12) return false;
  if (sig.revokedAt) return false;
  const expectedHash = currentBuildHash ?? review.buildArtifactHash ?? DEFAULT_BUILD_ARTIFACT_HASH;
  if (sig.signedBuildHash !== expectedHash) return false;
  return true;
}

export function deriveCodexReviewStatus(
  review: CodexReviewItem,
  options?: { preserveHold?: boolean },
): {
  status: ReviewStatus;
  allChecksPassed: boolean;
  nonCodexChecksPassed: boolean;
  codex5Signed: boolean;
  readyForCodex5Notification: boolean;
  blockingReasons: string[];
} {
  const blockingReasons: string[] = [];
  const checks = review.independentChecks ?? [];
  const codexCheck = checks.find((c) => /codex 5/i.test(c.label));
  const prepChecks = checks.filter((c) => c !== codexCheck);

  const prepChecksPassed = prepChecks.length > 0 && prepChecks.every((c) => c.checked);
  const allChecksPassed = checks.length > 0 && checks.every((c) => c.checked);
  const codex5Signed = isCodex5SignatureValid(review);

  if (!prepChecksPassed) {
    const missing = prepChecks.filter((c) => !c.checked).length;
    blockingReasons.push(`${missing} mandatory verification check(s) incomplete.`);
  }
  if (!codex5Signed) {
    if (review.codex5Signature?.revokedAt) {
      blockingReasons.push('Codex 5 signature was revoked.');
    } else if (
      review.codex5Signature &&
      review.buildArtifactHash &&
      review.codex5Signature.signedBuildHash !== review.buildArtifactHash
    ) {
      blockingReasons.push('Build artifact changed since Codex 5 sign-off (stale signature rejected).');
    } else {
      blockingReasons.push('Independent Codex 5 security signature required.');
    }
  }
  if (codexCheck && !codexCheck.checked) {
    blockingReasons.push('Codex 5 final clearance check not recorded.');
  }

  // Genuine Cleared status requires BOTH all checks checked AND a valid independent Codex 5 signature!
  if (allChecksPassed && codex5Signed) {
    return {
      status: 'Cleared',
      allChecksPassed: true,
      nonCodexChecksPassed: true,
      codex5Signed: true,
      readyForCodex5Notification: false,
      blockingReasons: [],
    };
  }

  if (options?.preserveHold && review.status === 'Hold') {
    return {
      status: 'Hold',
      allChecksPassed,
      nonCodexChecksPassed: prepChecksPassed,
      codex5Signed,
      readyForCodex5Notification: false,
      blockingReasons,
    };
  }

  const hasSupport = Boolean(review.supportAgent && review.supportAgent !== 'Unassigned');
  return {
    status: hasSupport ? 'Support Assigned' : 'Pending Review',
    allChecksPassed,
    nonCodexChecksPassed: prepChecksPassed,
    codex5Signed,
    readyForCodex5Notification: prepChecksPassed && !codex5Signed,
    blockingReasons,
  };
}

export function createCodex5Signature(params: {
  reviewId: string;
  buildArtifactHash: string;
  codex5TokenOrNote: string;
  nowIso?: string;
}): Codex5SignatureRecord {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const digest = crypto
    .createHash('sha256')
    .update(`CODEX5:${params.reviewId}:${params.buildArtifactHash}:${params.codex5TokenOrNote}:${nowIso}`)
    .digest('hex')
    .slice(0, 24);
  return {
    signer: 'Codex 5',
    signatureHash: `c5sig_${digest}`,
    signedBuildHash: params.buildArtifactHash,
    signedAt: nowIso,
    revokedAt: null,
  };
}

export function attemptCodex5SignOff(params: {
  review: CodexReviewItem;
  codex5VerificationNote: string;
  actorRole: 'Codex 5' | 'Support Agent';
  nowIso?: string;
}): { ok: boolean; error?: string; updated: CodexReviewItem } {
  if (params.actorRole !== 'Codex 5') {
    return {
      ok: false,
      error: 'Security Enforcement: Support agents can prepare evidence only and can NEVER bypass Codex 5 independent sign-off.',
      updated: params.review,
    };
  }
  const prepChecks = params.review.independentChecks.filter((c) => !/codex 5/i.test(c.label));
  if (!prepChecks.every((c) => c.checked)) {
    return {
      ok: false,
      error: 'Cannot sign off clearance: all mandatory pre-audit verification checks must pass with evidence first.',
      updated: params.review,
    };
  }
  if (params.codex5VerificationNote.trim().length < 10) {
    return {
      ok: false,
      error: 'Provide an explicit Codex 5 audit verification note (>= 10 chars) to generate an independent signature.',
      updated: params.review,
    };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  const artifactHash = params.review.buildArtifactHash ?? DEFAULT_BUILD_ARTIFACT_HASH;
  const sig = createCodex5Signature({
    reviewId: params.review.id,
    buildArtifactHash: artifactHash,
    codex5TokenOrNote: params.codex5VerificationNote.trim(),
    nowIso,
  });

  const updatedChecks = params.review.independentChecks.map((c) =>
    /codex 5/i.test(c.label)
      ? {
          ...c,
          checked: true,
          preparedBy: 'Codex 5',
          evidenceRef: params.codex5VerificationNote.trim().slice(0, 160),
          verifiedAt: nowIso,
        }
      : c,
  );

  const updated: CodexReviewItem = {
    ...params.review,
    buildArtifactHash: artifactHash,
    codex5Signature: sig,
    codex5NotificationPending: false,
    independentChecks: updatedChecks,
    status: 'Cleared',
  };
  return { ok: true, updated };
}

export function validateOperatorGatePermission(
  gate: OperatorGateItem,
  currentBuildHash: string,
  nowIso: string = new Date().toISOString(),
): {
  allowed: boolean;
  reusableWithoutReprompt: boolean;
  reason: string;
} {
  if (gate.revokedAt) {
    return { allowed: false, reusableWithoutReprompt: false, reason: `Revoked at ${gate.revokedAt}` };
  }
  if (!gate.authorized || !gate.authorizedAt) {
    return { allowed: false, reusableWithoutReprompt: false, reason: 'Awaiting operator authorization' };
  }
  if (gate.expiresAt && new Date(nowIso).getTime() > new Date(gate.expiresAt).getTime()) {
    return { allowed: false, reusableWithoutReprompt: false, reason: `Approval expired at ${gate.expiresAt}` };
  }
  if (gate.approvedBuildHash && gate.approvedBuildHash !== currentBuildHash) {
    return {
      allowed: false,
      reusableWithoutReprompt: false,
      reason: `Stale approval: authorized build ${gate.approvedBuildHash} differs from current build ${currentBuildHash}`,
    };
  }
  return {
    allowed: true,
    reusableWithoutReprompt: true,
    reason: `Valid within scope (${gate.scope ?? 'operator-gate'}) — no repeat prompt needed for unchanged build.`,
  };
}

export function sanitizeWorkspaceClearances(
  state: WorkspaceState,
  nowIso: string = new Date().toISOString(),
): {
  state: WorkspaceState;
  correctedFalseClearances: string[];
  autoAssignedSupport: string[];
  codex5ReadyNotifications: string[];
  unlockedBlockers: string[];
} {
  const correctedFalseClearances: string[] = [];
  const autoAssignedSupport: string[] = [];
  const codex5ReadyNotifications: string[] = [];

  const sanitizedReviews = state.codexReviews
    .map((rev) => {
      const meta = PRIORITY_SUPPORT_ASSIGNMENTS[rev.id];
      const artifactHash = rev.buildArtifactHash ?? meta?.artifactHash ?? DEFAULT_BUILD_ARTIFACT_HASH;
      let supportAgent = rev.supportAgent;
      if (!supportAgent || supportAgent === 'Unassigned') {
        if (meta?.defaultSupport) {
          supportAgent = meta.defaultSupport;
          autoAssignedSupport.push(`${rev.title} -> ${supportAgent}`);
        }
      }

      // If a Codex 5 check box was somehow checked without an actual Codex 5 signature, uncheck it honestly
      const hasValidSig = isCodex5SignatureValid({ ...rev, buildArtifactHash: artifactHash }, artifactHash);
      const cleanedChecks = rev.independentChecks.map((chk) => {
        if (/codex 5/i.test(chk.label) && chk.checked && !hasValidSig) {
          return { ...chk, checked: false };
        }
        return chk;
      });

      const candidate: CodexReviewItem = {
        ...rev,
        priorityOrder: rev.priorityOrder ?? meta?.priorityOrder ?? 99,
        buildArtifactHash: artifactHash,
        supportAgent,
        independentChecks: cleanedChecks,
      };

      const derived = deriveCodexReviewStatus(candidate, { preserveHold: true });
      if (rev.status === 'Cleared' && derived.status !== 'Cleared') {
        correctedFalseClearances.push(rev.title);
      }
      if (derived.readyForCodex5Notification) {
        codex5ReadyNotifications.push(rev.title);
      }

      return {
        ...candidate,
        status: derived.status,
        codex5NotificationPending: derived.readyForCodex5Notification,
      };
    })
    .sort((a, b) => (a.priorityOrder ?? 99) - (b.priorityOrder ?? 99));

  // Preserve genuine existing operator approvals with valid scope + 30d expiry + build hash
  const defaultExpiry = new Date(new Date(nowIso).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const sanitizedGates = state.operatorGates.map((gate) => {
    const meta = OPERATOR_GATE_METADATA[gate.id];
    const isGenuine = Boolean(gate.authorized && !gate.revokedAt);
    return {
      ...gate,
      scope: gate.scope ?? meta?.scope ?? `operator:${gate.id}`,
      nexusPermission: gate.nexusPermission ?? meta?.nexusPermission ?? 'OPERATOR_GATE',
      approvedBuildHash: isGenuine
        ? gate.approvedBuildHash ?? meta?.buildHash ?? DEFAULT_BUILD_ARTIFACT_HASH
        : gate.approvedBuildHash ?? null,
      expiresAt: isGenuine ? gate.expiresAt ?? defaultExpiry : gate.expiresAt ?? null,
      revokedAt: gate.revokedAt ?? null,
    };
  });

  // Sync blocker clearance honestly: blk-02 cannot be 'Cleared' unless all 5 reviews are genuinely Cleared
  const clearedCount = sanitizedReviews.filter((r) => r.status === 'Cleared').length;
  const allCleared = clearedCount === sanitizedReviews.length && sanitizedReviews.length > 0;
  const unlockedBlockers: string[] = [];

  const sanitizedBlockers = state.blockers.map((b) => {
    if (b.id === 'blk-02-codex5-clearance') {
      if (b.status === 'Cleared' && !allCleared) {
        return { ...b, status: 'In Review' as const };
      }
      if (allCleared && b.status !== 'Cleared') {
        unlockedBlockers.push(b.id);
        return { ...b, status: 'Cleared' as const };
      }
    }
    // Automatically unlock downstream blockers once their specific Codex 5 review genuinely clears
    const linkedReviews = sanitizedReviews.filter((r) => r.linkedBlockerId === b.id);
    if (linkedReviews.length > 0 && linkedReviews.every((r) => r.status === 'Cleared') && b.status === 'Blocked') {
      unlockedBlockers.push(b.id);
      return { ...b, status: 'In Progress' as const };
    }
    return b;
  });

  return {
    state: {
      ...state,
      blockers: sanitizedBlockers,
      codexReviews: sanitizedReviews,
      operatorGates: sanitizedGates,
    },
    correctedFalseClearances,
    autoAssignedSupport,
    codex5ReadyNotifications,
    unlockedBlockers,
  };
}
