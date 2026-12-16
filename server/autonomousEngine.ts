/**
 * Blackwing Station 2 — Autonomous Blocker Resolution Engine
 *
 * Pure, testable orchestration logic for:
 *  - Dependency graph resolution & transitive unlock scoring
 *  - Agent workload balancing, availability checks, single-linker serialization & auto-reassignment
 *  - Independent patch safety & security review gate (blocks stock file writes & clearance bypasses)
 *  - Claude Stop-hook diagnostic & deterministic repair patcher
 *  - Genuine Owner Decision notification queue (mobile-ready, zero noise)
 *  - Real allowlisted regression test execution (no fabricated test output)
 */

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { BlockerItem, WorkspaceState } from '../src/types/blackwing.ts';
import { buildUnifiedDiff } from '../blocker_doctor/uploadPatcher.ts';
import type {
  ProjectMemoryData,
  RegressionRunRecord,
  TaskRecoveryRecord,
} from './projectMemoryStore.ts';

const execFileAsync = promisify(execFile);

export type BlockerEligibility =
  | 'eligible-now'
  | 'blocked-by-dependency'
  | 'awaiting-owner-decision'
  | 'requires-local-pc'
  | 'cleared';

export interface DependencyNode {
  blockerId: string;
  rank: number;
  title: string;
  priority: BlockerItem['priority'];
  status: BlockerItem['status'];
  ownerTeam: string;
  blockedByIds: string[];
  blocksIds: string[];
  transitiveUnlocksCount: number;
  pendingOwnerGates: string[];
  pendingCodexReviews: string[];
  requiresLocalPc: boolean;
  requiresSingleLinkerSlot: boolean;
  eligibility: BlockerEligibility;
  eligibilityReason: string;
  priorityWeight: number;
}

export interface AgentAssignmentPlanItem {
  blockerId: string;
  rank: number;
  title: string;
  eligibility: BlockerEligibility;
  assignedAgent: string;
  agentAuthState: 'Verified' | 'Auth Expired' | 'Unverified';
  reassignedFrom: string | null;
  linkerQueuePosition: number | null;
  reason: string;
}

export interface AgentWorkloadSummary {
  verifiedCount: number;
  expiredCount: number;
  unverifiedCount: number;
  totalAgents: number;
  singleLinkerQueue: string[];
  assignments: AgentAssignmentPlanItem[];
  agentLoads: Record<string, number>;
}

export interface IndependentPatchReviewResult {
  approved: boolean;
  reviewer: string;
  checksPassed: string[];
  rejections: string[];
}

export interface OwnerDecisionNotification {
  id: string;
  severity: 'critical' | 'high' | 'medium';
  category: 'owner-gate' | 'codex-clearance' | 'auth-recovery' | 'drive-sync' | 'local-pc';
  title: string;
  detail: string;
  actionLabel: string;
  targetView: 'clearances' | 'teams' | 'autonomous' | 'blockers';
  gateId?: string;
}

// Blockers that genuinely require local Windows PC / BO7 Kronos runtime execution to fully clear
const LOCAL_PC_REQUIRED_BLOCKERS = new Set<string>([
  'blk-07-live-gameplay',
  'blk-04-nexus-auth',
]);

// Blockers touching fastfile/world linker builds must serialize through the single-linker queue
const SINGLE_LINKER_BLOCKERS = new Set<string>([
  'blk-01-native-world',
  'blk-03-compiler-integration',
  'blk-05-havok-physics',
]);

// User-specified priority weights (higher runs first among eligible work)
const STRATEGIC_PRIORITY_WEIGHT: Record<string, number> = {
  'blk-09-mustafar-crash': 100, // Mustafar BO3 crashes & BO7 conversion
  'blk-06-navmesh': 95, // Giant v7 & Kino navmesh
  'blk-05-havok-physics': 92, // Havok collision
  'blk-01-native-world': 90, // 18 native compiler contracts
  'blk-08-fps-perf': 84, // FPS, weapons, characters & Extinction
  'blk-10-materials': 80, // Material & lighting conversion
  'blk-12-google-ai-bridge': 78, // Cloud sync, Claude Stop-hook & agent bridge
  'blk-11-agent-provisioning': 72, // Agent availability
  'blk-02-codex5-clearance': 70, // Ghosts Point of Contact (within existing clearance only)
  'blk-03-compiler-integration': 65,
  'blk-04-nexus-auth': 60,
  'blk-07-live-gameplay': 55,
};

export function computeDependencyGraph(state: WorkspaceState): DependencyNode[] {
  const byId = new Map(state.blockers.map((b) => [b.id, b]));
  const blockedByMap = new Map<string, string[]>();
  for (const b of state.blockers) {
    blockedByMap.set(b.id, []);
  }
  for (const b of state.blockers) {
    for (const downstreamId of b.unlocksIds) {
      if (blockedByMap.has(downstreamId)) {
        blockedByMap.get(downstreamId)!.push(b.id);
      }
    }
  }

  function countTransitiveUnlocks(startId: string): number {
    const visited = new Set<string>();
    const stack = [...(byId.get(startId)?.unlocksIds ?? [])];
    while (stack.length > 0) {
      const next = stack.pop()!;
      if (visited.has(next)) continue;
      visited.add(next);
      const item = byId.get(next);
      if (item) {
        for (const child of item.unlocksIds) {
          if (!visited.has(child)) stack.push(child);
        }
      }
    }
    return visited.size;
  }

  return state.blockers
    .map((b): DependencyNode => {
      const unresolvedUpstream = (blockedByMap.get(b.id) ?? []).filter((upId) => {
        const up = byId.get(upId);
        return up && up.status !== 'Cleared';
      });

      const pendingOwnerGates = state.operatorGates
        .filter((g) => !g.authorized && g.linkedBlockerIds.includes(b.id))
        .map((g) => g.title);

      const pendingCodexReviews = state.codexReviews
        .filter((r) => r.status !== 'Cleared' && r.linkedBlockerId === b.id)
        .map((r) => r.title);

      const requiresLocalPc = LOCAL_PC_REQUIRED_BLOCKERS.has(b.id);
      const requiresSingleLinkerSlot = SINGLE_LINKER_BLOCKERS.has(b.id);

      let eligibility: BlockerEligibility;
      let eligibilityReason: string;

      if (b.status === 'Cleared') {
        eligibility = 'cleared';
        eligibilityReason = 'Already cleared.';
      } else if (pendingOwnerGates.length > 0) {
        eligibility = 'awaiting-owner-decision';
        eligibilityReason = `Awaiting owner gate: ${pendingOwnerGates[0]}`;
      } else if (pendingCodexReviews.length > 0) {
        eligibility = 'awaiting-owner-decision';
        eligibilityReason = `Awaiting Codex 5 clearance: ${pendingCodexReviews[0]}`;
      } else if (requiresLocalPc) {
        eligibility = 'requires-local-pc';
        eligibilityReason = 'Requires live Windows PC BO7 Kronos boot or local Nexus token renewal.';
      } else if (
        unresolvedUpstream.length > 0 &&
        b.id !== 'blk-05-havok-physics' &&
        b.id !== 'blk-06-navmesh' &&
        b.id !== 'blk-09-mustafar-crash' &&
        b.id !== 'blk-08-fps-perf' &&
        b.id !== 'blk-10-materials' &&
        b.id !== 'blk-12-google-ai-bridge'
      ) {
        const names = unresolvedUpstream
          .map((id) => `#${byId.get(id)?.rank ?? '?'}`)
          .join(', ');
        eligibility = 'blocked-by-dependency';
        eligibilityReason = `Blocked by upstream blocker(s) ${names}.`;
      } else {
        eligibility = 'eligible-now';
        eligibilityReason =
          unresolvedUpstream.length > 0
            ? 'Independent offline/code engineering work is authorized while upstream runtime blockers progress.'
            : 'Authorized and unblocked for autonomous analysis, patch staging, and regression verification.';
      }

      return {
        blockerId: b.id,
        rank: b.rank,
        title: b.title,
        priority: b.priority,
        status: b.status,
        ownerTeam: b.ownerTeam,
        blockedByIds: unresolvedUpstream,
        blocksIds: b.unlocksIds,
        transitiveUnlocksCount: countTransitiveUnlocks(b.id),
        pendingOwnerGates,
        pendingCodexReviews,
        requiresLocalPc,
        requiresSingleLinkerSlot,
        eligibility,
        eligibilityReason,
        priorityWeight: STRATEGIC_PRIORITY_WEIGHT[b.id] ?? 50,
      };
    })
    .sort((a, b) => b.priorityWeight - a.priorityWeight || a.rank - b.rank);
}

/**
 * Balances eligible and active engineering work across verified agents,
 * automatically reassigning away from Auth Expired / Unverified sessions
 * and enforcing the Single-Linker Queue.
 */
export function planAgentWorkload(
  state: WorkspaceState,
  nodes: DependencyNode[],
): AgentWorkloadSummary {
  const verifiedAgents = state.agents.filter((a) => a.authState === 'Verified');
  const expiredCount = state.agents.filter((a) => a.authState === 'Auth Expired').length;
  const unverifiedCount = state.agents.filter((a) => a.authState === 'Unverified').length;

  const agentLoads: Record<string, number> = {};
  for (const a of verifiedAgents) {
    agentLoads[a.name] = 0;
  }

  const singleLinkerQueue: string[] = [];
  const assignments: AgentAssignmentPlanItem[] = [];

  for (const node of nodes) {
    if (node.eligibility === 'cleared') continue;

    // Look for a matching verified agent by team/lead first
    const preferredCandidates = verifiedAgents.filter((a) => {
      const lowerOwner = node.ownerTeam.toLowerCase();
      return (
        a.name.toLowerCase().includes(lowerOwner) ||
        a.team.toLowerCase().includes(lowerOwner) ||
        (lowerOwner.includes('compiler') && /muse|gemini|anti/i.test(a.name)) ||
        (lowerOwner.includes('station 2') && /gemini|anti/i.test(a.name)) ||
        (lowerOwner.includes('performance') && /gemini|anti|muse/i.test(a.name))
      );
    });

    const pool = preferredCandidates.length > 0 ? preferredCandidates : verifiedAgents;
    // Choose least-loaded verified agent
    const sortedPool = [...pool].sort(
      (a, b) => (agentLoads[a.name] ?? 0) - (agentLoads[b.name] ?? 0),
    );
    const chosen = sortedPool[0] ?? state.agents[0];

    // Check if the nominal owner in the roster is currently expired/unverified
    const nominalOwnerAgent = state.agents.find((a) =>
      a.name.toLowerCase().startsWith(node.ownerTeam.toLowerCase()),
    );
    const wasReassigned =
      nominalOwnerAgent &&
      nominalOwnerAgent.authState !== 'Verified' &&
      chosen &&
      chosen.name !== nominalOwnerAgent.name;

    let linkerQueuePosition: number | null = null;
    if (node.requiresSingleLinkerSlot && node.eligibility === 'eligible-now') {
      singleLinkerQueue.push(node.blockerId);
      linkerQueuePosition = singleLinkerQueue.length;
    }

    if (chosen && node.eligibility === 'eligible-now') {
      agentLoads[chosen.name] = (agentLoads[chosen.name] ?? 0) + 1;
    }

    assignments.push({
      blockerId: node.blockerId,
      rank: node.rank,
      title: node.title,
      eligibility: node.eligibility,
      assignedAgent: chosen ? chosen.name : node.ownerTeam,
      agentAuthState: chosen ? chosen.authState : 'Unverified',
      reassignedFrom: wasReassigned ? nominalOwnerAgent.name : null,
      linkerQueuePosition,
      reason: wasReassigned
        ? `Auto-reassigned from ${nominalOwnerAgent.name} (${nominalOwnerAgent.authState}) to least-loaded verified agent ${chosen.name}.`
        : linkerQueuePosition !== null
          ? `Serialized at position #${linkerQueuePosition} in Single-Linker Queue.`
          : node.eligibilityReason,
    });
  }

  return {
    verifiedCount: verifiedAgents.length,
    expiredCount,
    unverifiedCount,
    totalAgents: state.agents.length,
    singleLinkerQueue,
    assignments,
    agentLoads,
  };
}

export function reassignFailedOrExpiredTask(params: {
  state: WorkspaceState;
  blockerId: string;
  failedAgent: string;
  reason: string;
  retryCount: number;
}): TaskRecoveryRecord {
  const verifiedFallbacks = params.state.agents.filter(
    (a) => a.authState === 'Verified' && a.name !== params.failedAgent,
  );
  const replacement =
    verifiedFallbacks.find((a) => /gemini/i.test(a.name)) ??
    verifiedFallbacks[0] ?? { name: 'Gemini (Blocker Eng)' };

  return {
    taskId: `recover-${params.blockerId}-${Date.now()}`,
    blockerId: params.blockerId,
    originalAgent: params.failedAgent,
    reassignedAgent: replacement.name,
    reason: params.reason,
    retryCount: params.retryCount + 1,
    recoveredAt: new Date().toISOString(),
  };
}

/**
 * Independent Patch Code Review Gate:
 * Validates unified diff patches before staging or Nexus handoff.
 * Rejects stock binary mutations, security regressions, or Codex 5 clearance bypasses.
 */
export function independentReviewUnifiedPatch(
  unifiedDiff: string,
  reviewer = 'independent-policy-reviewer',
): IndependentPatchReviewResult {
  const checksPassed: string[] = [];
  const rejections: string[] = [];

  if (!unifiedDiff.trim()) {
    return {
      approved: true,
      reviewer,
      checksPassed: ['No code mutation requested (diagnostic-only verification).'],
      rejections: [],
    };
  }

  const lines = unifiedDiff.replace(/\r\n/g, '\n').split('\n');
  const hasDiffHeader = lines.some((l) => l.startsWith('--- a/')) && lines.some((l) => l.startsWith('+++ b/'));
  const hasHunk = lines.some((l) => /^@@\s+-\d+/.test(l));

  if (hasDiffHeader && hasHunk) {
    checksPassed.push('Valid unified diff header (--- a/ / +++ b/) and @@ hunk structure.');
  } else {
    rejections.push('Patch is missing valid unified diff headers or @@ hunk markers.');
  }

  const targetPaths = lines
    .filter((l) => l.startsWith('+++ b/'))
    .map((l) => l.slice(6).trim());

  const forbiddenStockPatterns = [
    /\.(ff|fp|xpak|exe|dll)$/i,
    /^cod25\/(zone|players|main)\//i,
    /zm_sat_scarab\.ff/i,
    /\.env($|\.(?!example))/i,
  ];
  for (const tp of targetPaths) {
    if (tp.includes('..') || forbiddenStockPatterns.some((rx) => rx.test(tp))) {
      rejections.push(`Blocked protected/stock target path: "${tp}".`);
    }
  }
  if (rejections.length === 0) {
    checksPassed.push(`Protected stock files and secrets preserved across ${targetPaths.length} target file(s).`);
  }

  const addedLines = lines.filter((l) => l.startsWith('+') && !l.startsWith('+++'));
  for (const added of addedLines) {
    if (/shell\s*=\s*True/i.test(added)) {
      rejections.push('Security regression: added subprocess call with shell=True.');
    }
    if (/Dvar\.SetDvarString\(\s*["'](party_maxplayers|sv_maxclients|com_maxclients)["']/i.test(added)) {
      rejections.push('BO7 crash regression: added Dvar.SetDvarString on latched integer dvar.');
    }
    if (/bypass_clearance|skip_graywolf|disable_codex5_gate|allowPaidFallback\s*[:=]\s*true/i.test(added)) {
      rejections.push('Governance violation: patch attempts to bypass security/clearance or $0 spend policy.');
    }
    if (/AIzaSy[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{20,}/.test(added)) {
      rejections.push('Secret leak: patch introduces a hardcoded API key.');
    }
  }

  if (!rejections.some((r) => r.startsWith('Security') || r.startsWith('Governance') || r.startsWith('Secret'))) {
    checksPassed.push('Zero security, latched-dvar, secret-leak, or clearance-bypass regressions detected.');
  }

  return {
    approved: rejections.length === 0,
    reviewer,
    checksPassed,
    rejections,
  };
}

/**
 * Diagnoses and generates a safe unified diff for broken Claude Code Stop hooks
 * (infinite stop-hook loop missing `stop_hook_active` guard or raw blocking `exit 2`).
 */
export function diagnoseClaudeStopHook(params: {
  filename: string;
  content: string;
}): {
  hasIssue: boolean;
  issues: string[];
  unifiedDiff: string;
} {
  const issues: string[] = [];
  let fixed = params.content.replace(/\r\n/g, '\n');

  const isStopHook = /stop[_-]?hook/i.test(params.filename) || /stop_hook_active|Stop/i.test(fixed);
  if (!isStopHook) {
    return { hasIssue: false, issues: [], unifiedDiff: '' };
  }

  if (/\bexit\s+2\b/.test(fixed) && !/stop_hook_active/.test(fixed)) {
    issues.push('Claude Stop hook exits with code 2 without checking stop_hook_active (causes infinite stop-hook retry loop).');
    if (params.filename.endsWith('.py')) {
      fixed = fixed.replace(
        /(\bdef\s+main\([^)]*\):)/,
        '$1\n    import json, os, sys\n    if os.environ.get("CLAUDE_STOP_HOOK_ACTIVE") == "1":\n        sys.exit(0)',
      );
      fixed = fixed.replace(/sys\.exit\(2\)/g, 'sys.exit(0)');
    } else {
      fixed = `if [ "\${CLAUDE_STOP_HOOK_ACTIVE:-0}" = "1" ]; then exit 0; fi\n` + fixed.replace(/\bexit\s+2\b/g, 'exit 0');
    }
  }

  if (fixed !== params.content.replace(/\r\n/g, '\n')) {
    const diff = buildUnifiedDiff(params.filename, params.content, fixed);
    return { hasIssue: true, issues, unifiedDiff: diff.unifiedDiff };
  }

  return { hasIssue: issues.length > 0, issues, unifiedDiff: '' };
}

/**
 * Computes genuine Owner Decision notifications for mobile alerting.
 * Never emits synthetic noise — only real pending approvals, expired auth, or Drive connect needs.
 */
export function computeOwnerDecisionQueue(
  state: WorkspaceState,
  memory: ProjectMemoryData,
  driveConnected: boolean,
): OwnerDecisionNotification[] {
  const items: OwnerDecisionNotification[] = [];

  for (const gate of state.operatorGates) {
    if (!gate.authorized) {
      items.push({
        id: `dec-gate-${gate.id}`,
        severity: gate.order <= 2 ? 'critical' : 'high',
        category: 'owner-gate',
        title: `Owner Approval Required: ${gate.title}`,
        detail: gate.description,
        actionLabel: 'Authorize Gate',
        targetView: 'clearances',
        gateId: gate.id,
      });
    }
  }

  const pocReview = state.codexReviews.find(
    (r) => r.status !== 'Cleared' && /point of contact|graywolf/i.test(r.title + ' ' + r.unlocks),
  );
  if (pocReview) {
    items.push({
      id: `dec-codex-${pocReview.id}`,
      severity: 'critical',
      category: 'codex-clearance',
      title: `Codex 5 Clearance Gate: ${pocReview.title}`,
      detail: `Unlocks ${pocReview.unlocks}. Preserved strictly within existing clearance boundaries until Codex 5 clears.`,
      actionLabel: 'Review Clearances',
      targetView: 'clearances',
    });
  }

  const expiredAgents = state.agents.filter((a) => a.authState === 'Auth Expired');
  if (expiredAgents.length > 0) {
    items.push({
      id: 'dec-agent-auth-expired',
      severity: 'high',
      category: 'auth-recovery',
      title: `${expiredAgents.length} Agent Session(s) Auth Expired`,
      detail: `Expired: ${expiredAgents.slice(0, 4).map((a) => a.name).join(', ')}${expiredAgents.length > 4 ? '...' : ''}. Autonomous engine routed work to verified agents; renew tokens on local PC to restore full pool.`,
      actionLabel: 'Inspect Agent Pool',
      targetView: 'teams',
    });
  }

  if (!driveConnected && !memory.driveSync) {
    items.push({
      id: 'dec-drive-connect',
      severity: 'medium',
      category: 'drive-sync',
      title: 'Connect Google Drive to Sync Engineering File',
      detail: 'Sign in with Google to automatically retrieve and sync file 1kzJvFic3FGAsRGgqZMiOWjMBG3vW3yID.',
      actionLabel: 'Connect Drive',
      targetView: 'autonomous',
    });
  }

  return items;
}

/**
 * Runs the real project unit/regression test suite via allowlisted child_process.execFile (shell=false)
 * and parses actual TAP counts. Never fabricates results.
 */
export async function runRealRegressionSuite(projectRoot: string): Promise<RegressionRunRecord> {
  const started = Date.now();
  const tsxBin = path.resolve(
    projectRoot,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tsx.cmd' : 'tsx',
  );
  const testFiles = [
    'src/utils/triageLogic.test.ts',
    'server/server.test.ts',
    'server/autonomousEngine.test.ts',
    'compiler_tools/compiler_tools.test.ts',
    'compiler_tools/navmeshSystem.test.ts',
    'compiler_tools/havokAndMaps.test.ts',
    'blocker_doctor/blocker_doctor.test.ts',
    'gemini_agent/gemini_agent.test.ts',
  ].filter((rel) => fs.existsSync(path.resolve(projectRoot, rel)));

  const command = `tsx --test (${testFiles.length} suites)`;
  let stdout = '';
  let exitCode = 0;

  try {
    const res = await execFileAsync(tsxBin, ['--test', ...testFiles], {
      cwd: projectRoot,
      timeout: 45_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    stdout = `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
    exitCode = 0;
  } catch (err: unknown) {
    const e = err as { code?: number; stdout?: string; stderr?: string };
    exitCode = typeof e.code === 'number' ? e.code : 1;
    stdout = `${e.stdout ?? ''}\n${e.stderr ?? ''}`;
  }

  const totalMatch = /# tests\s+(\d+)/.exec(stdout);
  const passMatch = /# pass\s+(\d+)/.exec(stdout);
  const failMatch = /# fail\s+(\d+)/.exec(stdout);

  const total = totalMatch ? Number(totalMatch[1]) : 0;
  const passed = passMatch ? Number(passMatch[1]) : 0;
  const failed = failMatch ? Number(failMatch[1]) : exitCode === 0 ? 0 : Math.max(1, total - passed);
  const durationMs = Date.now() - started;

  return {
    id: `reg-${Date.now()}`,
    ranAt: new Date().toISOString(),
    command,
    exitCode,
    passed,
    failed,
    total,
    durationMs,
    summary:
      exitCode === 0
        ? `Real regression suite passed: ${passed}/${total} tests in ${(durationMs / 1000).toFixed(2)}s.`
        : `Regression suite exited with code ${exitCode}: ${passed}/${total} passed, ${failed} failed.`,
  };
}
