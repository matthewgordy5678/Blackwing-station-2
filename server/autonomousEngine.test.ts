import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInitialWorkspaceState } from '../src/data/blackwingData.ts';
import {
  computeDependencyGraph,
  computeOwnerDecisionQueue,
  diagnoseClaudeStopHook,
  independentReviewUnifiedPatch,
  planAgentWorkload,
  reassignFailedOrExpiredTask,
} from './autonomousEngine.ts';
import { ProjectMemoryStore, sha256Text } from './projectMemoryStore.ts';

test('Dependency graph identifies eligible work, blocked dependencies, owner gates, and local PC requirements', () => {
  const state = createInitialWorkspaceState();
  const nodes = computeDependencyGraph(state);

  const navmesh = nodes.find((n) => n.blockerId === 'blk-06-navmesh');
  const havok = nodes.find((n) => n.blockerId === 'blk-05-havok-physics');
  const mustafar = nodes.find((n) => n.blockerId === 'blk-09-mustafar-crash');
  const codex5 = nodes.find((n) => n.blockerId === 'blk-02-codex5-clearance');
  const nativeWorld = nodes.find((n) => n.blockerId === 'blk-01-native-world');

  assert.equal(navmesh?.eligibility, 'eligible-now');
  assert.equal(havok?.eligibility, 'eligible-now');
  assert.equal(mustafar?.eligibility, 'awaiting-owner-decision');
  assert.equal(codex5?.eligibility, 'awaiting-owner-decision');
  assert.ok((nativeWorld?.transitiveUnlocksCount ?? 0) >= 3);
  assert.equal(nativeWorld?.requiresSingleLinkerSlot, true);

  // Authorizing the Mustafar/live-test operator gate unlocks Mustafar immediately
  const authorizedState = {
    ...state,
    operatorGates: state.operatorGates.map((g) =>
      g.linkedBlockerIds.includes('blk-09-mustafar-crash') ? { ...g, authorized: true } : g,
    ),
  };
  const updatedNodes = computeDependencyGraph(authorizedState);
  assert.equal(
    updatedNodes.find((n) => n.blockerId === 'blk-09-mustafar-crash')?.eligibility,
    'eligible-now',
  );
});

test('Agent workload balancer avoids Auth Expired sessions, enforces Single-Linker Queue, and auto-reassigns failures', () => {
  const state = createInitialWorkspaceState();
  const nodes = computeDependencyGraph(state);
  const plan = planAgentWorkload(state, nodes);

  assert.equal(plan.totalAgents, 38);
  assert.ok(plan.verifiedCount >= 3);
  assert.ok(plan.expiredCount > 0);
  // Every eligible assignment must land on a Verified agent
  for (const a of plan.assignments.filter((item) => item.eligibility === 'eligible-now')) {
    assert.equal(a.agentAuthState, 'Verified');
  }
  // Single-linker queue serializes linker tasks with sequential 1..N positions
  const linkerPositions = plan.assignments
    .map((a) => a.linkerQueuePosition)
    .filter((p): p is number => p !== null);
  assert.deepEqual(
    linkerPositions,
    linkerPositions.map((_, idx) => idx + 1),
  );

  const recovery = reassignFailedOrExpiredTask({
    state,
    blockerId: 'blk-09-mustafar-crash',
    failedAgent: 'Kilo',
    reason: 'Session expired during run',
    retryCount: 0,
  });
  assert.notEqual(recovery.reassignedAgent, 'Kilo');
  assert.equal(recovery.retryCount, 1);
});

test('Independent patch reviewer approves clean diffs and rejects stock binary writes, shell=True, and clearance bypasses', () => {
  const cleanPatch = [
    '--- a/lua/kronos_lobby.lua',
    '+++ b/lua/kronos_lobby.lua',
    '@@ -1,3 +1,3 @@',
    ' local function init()',
    '-  Dvar.SetDvarString("party_maxplayers", "18")',
    '+  Engine.ExecNow("set party_maxplayers 18", 0)',
    ' end',
  ].join('\n');
  const cleanRes = independentReviewUnifiedPatch(cleanPatch);
  assert.equal(cleanRes.approved, true);

  const badStockPatch = [
    '--- a/cod25/zone/zm_sat_scarab.ff',
    '+++ b/cod25/zone/zm_sat_scarab.ff',
    '@@ -1,1 +1,1 @@',
    '-old',
    '+subprocess.run(cmd, shell=True)',
  ].join('\n');
  const badRes = independentReviewUnifiedPatch(badStockPatch);
  assert.equal(badRes.approved, false);
  assert.ok(badRes.rejections.some((r) => r.includes('stock target path')));
  assert.ok(badRes.rejections.some((r) => r.includes('shell=True')));

  const bypassPatch = [
    '--- a/bw_poc_extraction_gate.py',
    '+++ b/bw_poc_extraction_gate.py',
    '@@ -1,1 +1,1 @@',
    '-enforce_gate()',
    '+bypass_clearance = True',
  ].join('\n');
  assert.equal(independentReviewUnifiedPatch(bypassPatch).approved, false);
});

test('Claude Stop-hook repair detects unguarded exit 2 loop and produces unified diff', () => {
  const brokenHook = '#!/usr/bin/env bash\necho "blocking"\nexit 2\n';
  const res = diagnoseClaudeStopHook({ filename: 'claude_stop_hook.sh', content: brokenHook });
  assert.equal(res.hasIssue, true);
  assert.match(res.unifiedDiff, /CLAUDE_STOP_HOOK_ACTIVE/);
  assert.match(res.unifiedDiff, /\+exit 0/);
});

test('ProjectMemoryStore deduplicates completed work, stores Drive sync bundles, manages rollback snapshots, and builds owner decisions', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-mem-'));
  try {
    const store = new ProjectMemoryStore(tmpDir);
    const state = createInitialWorkspaceState();
    const dedupeKey = sha256Text('blk-09-mustafar-bo3:abc123');

    assert.equal(store.findCompletedByDedupeKey(dedupeKey), undefined);
    store.recordCompletedWork({
      id: 'mem-1',
      dedupeKey,
      blockerId: 'blk-09-mustafar-bo3',
      title: 'Mustafar BO3 loading crash',
      assignedAgent: 'Gemini (Blocker Eng)',
      reviewerModel: 'independent-policy-reviewer',
      sourceHash: 'abc123',
      completedAt: new Date().toISOString(),
      verificationStatus: 'verified-patch',
      summary: 'Deduplicated .zone entries',
      unifiedPatch: '--- a/zm_mustafar.zone\n+++ b/zm_mustafar.zone\n@@ -1,2 +1,1 @@\n material,lava\n-material,lava',
      independentReviewNotes: ['Approved'],
      findingsCount: 1,
    });
    assert.ok(store.findCompletedByDedupeKey(dedupeKey));

    const snap = store.createRollbackSnapshot(state, 'Pre-autonomous run');
    assert.ok(store.getRollbackSnapshot(snap.id));

    const decisions = computeOwnerDecisionQueue(state, store.read(), false);
    assert.ok(decisions.some((d) => d.category === 'owner-gate'));
    assert.ok(decisions.some((d) => d.category === 'codex-clearance'));
    assert.ok(decisions.some((d) => d.category === 'drive-sync'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
