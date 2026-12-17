import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createCommandCenterApp } from '../server.ts';

async function startTempServer() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-auto-ops-'));
  const app = createCommandCenterApp(process.cwd(), tempDir);
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return { server, baseUrl: `http://127.0.0.1:${port}`, tempDir };
}

test('Autonomous Operations & 7-Day Owner Approval Center Full Lifecycle', async (t) => {
  const { server, baseUrl, tempDir } = await startTempServer();
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  // ── 0. Survival Reconciled Baseline ────────────────────────────────────────
  const engRes = await fetch(`${baseUrl}/api/engineering/overview`);
  assert.equal(engRes.status, 200);
  const eng = (await engRes.json()) as {
    ok: boolean;
    survival: {
      gscCompilationStatus: string;
      statusBannerLabel: string;
      gsccArtifactVerified: boolean;
      playtestReadiness: string;
    };
  };
  assert.equal(eng.survival.gscCompilationStatus, 'source_compiled_verification_pending');
  assert.equal(eng.survival.statusBannerLabel, 'SOURCE COMPILED — ARTIFACT AND LIVE VERIFICATION PENDING');
  assert.equal(eng.survival.gsccArtifactVerified, false);
  assert.equal(eng.survival.playtestReadiness, 'not_ready');

  // ── 1. Owner Approval Center: 7-Day Lease, Scopes, PC Auth Gate Sync & Revocation ──
  const renewRes = await fetch(`${baseUrl}/api/command-center/approvals/lease/renew`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      allowedMapIds: ['bw_survival_original'],
      allowedAgentIds: ['bw-gamedev', 'local-ollama'], // Ollama must be stripped
      allowedOfflineScopes: ['offline_validation', 'offline_compiler_diagnostics', 'offline_build_prep'],
      maxTasksPerLease: 150,
    }),
  });
  assert.equal(renewRes.status, 200);
  const renewed = (await renewRes.json()) as {
    ok: boolean;
    scopedAutoApproval: {
      enabled: boolean;
      durationDays: number;
      allowedMapIds: string[];
      allowedAgentIds: string[];
      renewalCount: number;
      pcAuthGateSync: { syncVersion: number; leaseHash: string; syncedToPcBridge: boolean };
    };
    leaseCountdown: { active: boolean; remainingDays: number };
    securityReviewPolicy: { independentSecurityReviewRequired: boolean; ollamaExcluded: boolean };
  };
  assert.equal(renewed.scopedAutoApproval.enabled, true);
  assert.equal(renewed.scopedAutoApproval.durationDays, 7);
  assert.equal(renewed.scopedAutoApproval.renewalCount, 1);
  assert.equal(renewed.leaseCountdown.active, true);
  assert.ok(renewed.leaseCountdown.remainingDays >= 6.9);
  assert.equal(renewed.securityReviewPolicy.independentSecurityReviewRequired, true);
  assert.equal(renewed.securityReviewPolicy.ollamaExcluded, true);
  assert.ok(!renewed.scopedAutoApproval.allowedAgentIds.includes('local-ollama'), 'Ollama must be stripped from approved agents');

  // In-scope offline task auto-approves
  const inScopeRes = await fetch(`${baseUrl}/api/command-center/approvals`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Run offline GSCC validation on Survival',
      category: 'offline_task',
      requestedBy: 'bw-gamedev',
      summary: 'Validate compiled GSC scripts offline for Blackwing Survival.',
      offlineScopeTag: 'offline_validation',
      mapId: 'bw_survival_original',
    }),
  });
  assert.equal(inScopeRes.status, 201);
  const inScope = (await inScopeRes.json()) as { approval: { status: string } };
  assert.equal(inScope.approval.status, 'auto_approved_scoped');

  // Out-of-scope map stays pending
  const outMapRes = await fetch(`${baseUrl}/api/command-center/approvals`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Validate unapproved map Mustafar',
      category: 'offline_task',
      requestedBy: 'bw-gamedev',
      summary: 'Offline check outside approved map list.',
      offlineScopeTag: 'offline_validation',
      mapId: 'mustafar',
    }),
  });
  const outMap = (await outMapRes.json()) as { approval: { status: string } };
  assert.equal(outMap.approval.status, 'pending');

  // Ollama requester NEVER auto-approves
  const ollamaRes = await fetch(`${baseUrl}/api/command-center/approvals`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Ollama offline task attempt',
      category: 'offline_task',
      requestedBy: 'local-ollama',
      summary: 'Should remain pending because Ollama is excluded.',
      offlineScopeTag: 'offline_validation',
      mapId: 'bw_survival_original',
    }),
  });
  const ollamaTask = (await ollamaRes.json()) as { approval: { status: string } };
  assert.equal(ollamaTask.approval.status, 'pending');

  // Security clearance, installation, live_launch, destructive_operation NEVER auto-approve
  for (const sensitiveCat of ['security_clearance', 'installation', 'live_launch', 'destructive_operation'] as const) {
    const sensRes = await fetch(`${baseUrl}/api/command-center/approvals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `Sensitive gate test ${sensitiveCat}`,
        category: sensitiveCat,
        requestedBy: 'bw-gamedev',
        summary: `Must require explicit Owner approval for ${sensitiveCat}.`,
        offlineScopeTag: 'offline_validation',
        mapId: 'bw_survival_original',
      }),
    });
    const sens = (await sensRes.json()) as { approval: { status: string; requiresExplicitOwnerApproval: boolean } };
    assert.equal(sens.approval.status, 'pending', `${sensitiveCat} must NEVER auto-approve`);
    assert.equal(sens.approval.requiresExplicitOwnerApproval, true);
  }

  // PC Authorization Gate fetch & ACK
  const gateRes = await fetch(`${baseUrl}/api/command-center/pc/auth-gate`);
  assert.equal(gateRes.status, 200);
  const gate = (await gateRes.json()) as {
    pcAuthGateManifest: { syncVersion: number; leaseHash: string };
  };
  const ackRes = await fetch(`${baseUrl}/api/command-center/pc/auth-gate/ack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      bridgeHost: 'MATTHEW-RTX3060-PC',
      leaseHash: gate.pcAuthGateManifest.leaseHash,
      syncVersion: gate.pcAuthGateManifest.syncVersion,
    }),
  });
  assert.equal(ackRes.status, 200);
  const acked = (await ackRes.json()) as {
    matched: boolean;
    scopedAutoApproval: { pcAuthGateSync: { syncedToPcBridge: boolean; lastPcHost: string } };
  };
  assert.equal(acked.matched, true);
  assert.equal(acked.scopedAutoApproval.pcAuthGateSync.syncedToPcBridge, true);
  assert.equal(acked.scopedAutoApproval.pcAuthGateSync.lastPcHost, 'MATTHEW-RTX3060-PC');

  // Immediate revocation increments syncVersion and clears active lease
  const revokeRes = await fetch(`${baseUrl}/api/command-center/approvals/lease/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: 'Lifecycle test revocation' }),
  });
  assert.equal(revokeRes.status, 200);
  const revoked = (await revokeRes.json()) as {
    scopedAutoApproval: { enabled: boolean; pcAuthGateSync: { syncVersion: number; syncedToPcBridge: boolean } };
    leaseCountdown: { active: boolean };
  };
  assert.equal(revoked.scopedAutoApproval.enabled, false);
  assert.equal(revoked.leaseCountdown.active, false);
  assert.ok(revoked.scopedAutoApproval.pcAuthGateSync.syncVersion > gate.pcAuthGateManifest.syncVersion);
  assert.equal(revoked.scopedAutoApproval.pcAuthGateSync.syncedToPcBridge, false);

  // ── 2. §1 Automatic Progress Reconciliation & Independent Conflict Review ──
  // Reject evidence-less report
  const noEvRes = await fetch(`${baseUrl}/api/autonomous-ops/reconcile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourceAgentId: 'bw-codex-1',
      reportType: 'map_readiness',
      targetId: 'zm_test_alpha',
      claimedStatus: 'OFFLINE_READY',
      evidenceSummary: 'short',
    }),
  });
  assert.equal(noEvRes.status, 400);

  // Accept verified report A
  const repARes = await fetch(`${baseUrl}/api/autonomous-ops/reconcile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourceAgentId: 'bw-codex-1',
      reportType: 'map_readiness',
      targetId: 'zm_test_alpha',
      claimedStatus: 'OFFLINE_GEOMETRY_PASSED',
      evidenceSummary: 'Offline brush & clip validator exited 0 with SHA-256 geometry checksum verified.',
    }),
  });
  assert.equal(repARes.status, 201);

  // Conflicting report B from different agent creates conflict_pending_review
  const repBRes = await fetch(`${baseUrl}/api/autonomous-ops/reconcile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourceAgentId: 'bw-codex-2',
      reportType: 'map_readiness',
      targetId: 'zm_test_alpha',
      claimedStatus: 'BLOCKED_CLIP_LEAK',
      evidenceSummary: 'Independent clip leak scan detected open portal seam on north corridor.',
    }),
  });
  assert.equal(repBRes.status, 202);
  const repB = (await repBRes.json()) as { conflict: { id: string } };
  assert.ok(repB.conflict?.id);

  // Self-resolution MUST fail with 403
  const selfResolveRes = await fetch(`${baseUrl}/api/autonomous-ops/reconcile/resolve-conflict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      conflictId: repB.conflict.id,
      reviewerAgentId: 'bw-codex-2',
      chosenStatus: 'BLOCKED_CLIP_LEAK',
      resolutionEvidence: 'Attempting to self-resolve my own conflicting report.',
    }),
  });
  assert.equal(selfResolveRes.status, 403);

  // Independent third-party reviewer (bw-muse) succeeds
  const indepResolveRes = await fetch(`${baseUrl}/api/autonomous-ops/reconcile/resolve-conflict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      conflictId: repB.conflict.id,
      reviewerAgentId: 'bw-muse',
      chosenStatus: 'BLOCKED_CLIP_LEAK',
      resolutionEvidence: 'Verified portal seam coordinates in offline geometry dump; holding map until patched.',
    }),
  });
  assert.equal(indepResolveRes.status, 200);

  // ── 3. §3 Intelligent Task Scheduling ──────────────────────────────────────
  const schedRes = await fetch(`${baseUrl}/api/autonomous-ops/schedule/run`, { method: 'POST' });
  assert.equal(schedRes.status, 200);
  const sched = (await schedRes.json()) as {
    ok: boolean;
    workforceMetrics: { actualCompletionsCount: number; messagesSentCount: number; failoverChain: string[] };
  };
  assert.equal(sched.ok, true);
  assert.equal(sched.workforceMetrics.failoverChain.length, 3);

  // ── 4. §4 Grouped Developer Errors + Regression Test Gate ──────────────────
  const err1Res = await fetch(`${baseUrl}/api/autonomous-ops/diagnostics/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      logText: 'scripts/survival/bw_survival_waves.gsc:42 error: Usage of thread modifier on a builtin call',
      compilerVersion: 'gscc-1.4.2',
    }),
  });
  assert.equal(err1Res.status, 201);
  const err1 = (await err1Res.json()) as { groupedError: { id: string; occurrences: number }; associatedKnownFix: string | null };
  assert.equal(err1.groupedError.occurrences, 1);
  assert.ok(err1.associatedKnownFix);

  // Second occurrence at different line groups together!
  const err2Res = await fetch(`${baseUrl}/api/autonomous-ops/diagnostics/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      logText: 'scripts/survival/bw_survival_waves.gsc:99 error: Usage of thread modifier on a builtin call',
      compilerVersion: 'gscc-1.4.3',
    }),
  });
  const err2 = (await err2Res.json()) as { groupedError: { id: string; occurrences: number }; isRecurring: boolean };
  assert.equal(err2.isRecurring, true);
  assert.equal(err2.groupedError.id, err1.groupedError.id);
  assert.equal(err2.groupedError.occurrences, 2);

  // Cannot close without passing regression test (400)
  const badCloseRes = await fetch(`${baseUrl}/api/autonomous-ops/diagnostics/${err1.groupedError.id}/close`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ regressionTestPassed: false, regressionEvidence: 'skipped' }),
  });
  assert.equal(badCloseRes.status, 400);

  // Passing regression test with evidence closes cleanly
  const goodCloseRes = await fetch(`${baseUrl}/api/autonomous-ops/diagnostics/${err1.groupedError.id}/close`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      regressionTestPassed: true,
      regressionEvidence: 'gscc regression test passed 0 errors across all 10 survival scripts.',
    }),
  });
  assert.equal(goodCloseRes.status, 200);

  // ── 5. §5 Automated Build Preparation & SHA-256 Artifact Verification ──────
  const prepRes = await fetch(`${baseUrl}/api/autonomous-ops/build-prep`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mapId: 'bw_survival_original' }),
  });
  assert.equal(prepRes.status, 201);
  const prep = (await prepRes.json()) as { item: { id: string; status: string; blockingReasons: string[] } };
  assert.equal(prep.item.status, 'blocked_prereqs', 'Should honestly block when PC offline & lease revoked');
  assert.ok(prep.item.blockingReasons.length >= 1);

  const verifyArtRes = await fetch(`${baseUrl}/api/autonomous-ops/build-prep/${prep.item.id}/verify-artifact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ artifactHash: 'a1b2c3d4e5f60718293a4b5c6d7e8f90' }),
  });
  assert.equal(verifyArtRes.status, 200);
  const verifiedArt = (await verifyArtRes.json()) as {
    item: { status: string; installPackageReady: boolean; ownerNotifiedReady: boolean };
  };
  assert.equal(verifiedArt.item.status, 'ready_for_owner_install');
  assert.equal(verifiedArt.item.installPackageReady, true);
  assert.equal(verifiedArt.item.ownerNotifiedReady, true);

  // ── 6. §6 Kronos Compatibility Tracker & §7 Ready to Play ──────────────────
  const kronosRes = await fetch(`${baseUrl}/api/autonomous-ops/kronos/telemetry`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ installedVersion: 'Kronos-BO7-0.9.4-alpha' }),
  });
  assert.equal(kronosRes.status, 200);
  const kronos = (await kronosRes.json()) as {
    kronos: {
      installedKronosVersion: string;
      editorCapabilities: Array<{ scope: string }>;
      inGameRuntimeCapabilities: Array<{ scope: string }>;
    };
  };
  assert.equal(kronos.kronos.installedKronosVersion, 'Kronos-BO7-0.9.4-alpha');
  assert.ok(kronos.kronos.editorCapabilities.every((c) => c.scope === 'editor_world_builder'));
  assert.ok(kronos.kronos.inGameRuntimeCapabilities.every((c) => c.scope === 'ingame_runtime'));

  const rtpRes = await fetch(`${baseUrl}/api/autonomous-ops/ready-to-play`);
  assert.equal(rtpRes.status, 200);
  const rtp = (await rtpRes.json()) as {
    summary: {
      liveCertifiedCount: number;
      explicitLiveLaunchApprovalRequired: boolean;
      hubDevelopmentPaused: boolean;
      survivalArtifactVerified: boolean;
    };
    todaysPriorities: Array<{ rank: number; title: string }>;
    homeTestingGuide: string[];
    candidates: Array<{ id: string; readinessBadge: string }>;
  };
  assert.equal(rtp.summary.liveCertifiedCount, 0);
  assert.equal(rtp.summary.explicitLiveLaunchApprovalRequired, true);
  assert.equal(rtp.summary.hubDevelopmentPaused, true);
  assert.equal(rtp.summary.survivalArtifactVerified, false);
  assert.equal(rtp.todaysPriorities.length, 2);
  assert.ok(rtp.todaysPriorities[0].title.includes('Extinction-Style Survival'));
  assert.ok(rtp.todaysPriorities[1].title.includes('Main Menu'));
  assert.ok(rtp.homeTestingGuide.length >= 5);
  assert.equal(rtp.candidates[0].id, 'bw_survival_original');
  assert.equal(rtp.candidates[0].readinessBadge, 'SOURCE COMPILED — ARTIFACT AND LIVE VERIFICATION PENDING');

  // Reconcile Survival compiled artifact SHA-256 (rejects invalid hash, accepts valid SHA-256, keeps liveCertified = false)
  const badArtRes = await fetch(`${baseUrl}/api/engineering/survival/reconcile-artifact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ artifactHash: 'not-a-valid-hash' }),
  });
  assert.equal(badArtRes.status, 400);

  const validHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const goodArtRes = await fetch(`${baseUrl}/api/engineering/survival/reconcile-artifact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      artifactHash: validHash,
      artifactPath: 'compiled_survival_mod.gsc.bin',
      compilerVersion: 'gscc-1.4.3',
    }),
  });
  assert.equal(goodArtRes.status, 200);
  const goodArt = (await goodArtRes.json()) as {
    survival: { gsccArtifactVerified: boolean; latestBuildHash: string; playtestReadiness: string; statusBannerLabel: string };
  };
  assert.equal(goodArt.survival.gsccArtifactVerified, true);
  assert.equal(goodArt.survival.latestBuildHash, validHash);
  assert.equal(goodArt.survival.playtestReadiness, 'not_ready');
  assert.equal(goodArt.survival.statusBannerLabel, 'ARTIFACT COMPILED & SHA-256 VERIFIED — LIVE BO7 PLAYTEST PENDING');

  const rtpAfterRes = await fetch(`${baseUrl}/api/autonomous-ops/ready-to-play`);
  const rtpAfter = (await rtpAfterRes.json()) as {
    summary: { liveCertifiedCount: number; survivalArtifactVerified: boolean; survivalLatestBuildHash: string };
  };
  assert.equal(rtpAfter.summary.liveCertifiedCount, 0);
  assert.equal(rtpAfter.summary.survivalArtifactVerified, true);
  assert.equal(rtpAfter.summary.survivalLatestBuildHash, validHash);

  // ── 7. §9 SHA-256 Backups, Dry-Run Verify, Tamper Detection & Restart ──────
  const bkpRes = await fetch(`${baseUrl}/api/autonomous-ops/backups/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: 'Automated lifecycle backup test' }),
  });
  assert.equal(bkpRes.status, 201);
  const bkp = (await bkpRes.json()) as {
    backup: { id: string; bundleSha256: string; snapshotDir: string; preservesFirestoreAndAuth: boolean; includedFiles: Array<{ fileName: string }> };
  };
  assert.equal(bkp.backup.preservesFirestoreAndAuth, true);
  assert.ok(bkp.backup.includedFiles.length >= 1);

  // Dry-run verification passes
  const dryRunRes = await fetch(`${baseUrl}/api/autonomous-ops/backups/${bkp.backup.id}/recover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dryRun: true }),
  });
  assert.equal(dryRunRes.status, 200);

  // Tampering a snapshot file causes 409 integrity failure (never restores corrupt state)
  const targetSnapFile = path.join(bkp.backup.snapshotDir, bkp.backup.includedFiles[0].fileName);
  fs.appendFileSync(targetSnapFile, '\n// tampered', 'utf8');
  const tamperRes = await fetch(`${baseUrl}/api/autonomous-ops/backups/${bkp.backup.id}/recover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dryRun: false }),
  });
  assert.equal(tamperRes.status, 409);

  // Restart recovery persistence check
  const restartedApp = createCommandCenterApp(process.cwd(), tempDir);
  const restartedServer = await new Promise<import('node:http').Server>((resolve) => {
    const s = restartedApp.listen(0, '127.0.0.1', () => resolve(s));
  });
  const rAddr = restartedServer.address();
  const rPort = typeof rAddr === 'object' && rAddr ? rAddr.port : 0;
  try {
    const ovRes = await fetch(`http://127.0.0.1:${rPort}/api/autonomous-ops/overview`);
    assert.equal(ovRes.status, 200);
    const ov = (await ovRes.json()) as {
      kronos: { installedKronosVersion: string };
      backups: { records: Array<{ id: string }> };
    };
    assert.equal(ov.kronos.installedKronosVersion, 'Kronos-BO7-0.9.4-alpha');
    assert.ok(ov.backups.records.some((r) => r.id === bkp.backup.id));
  } finally {
    await new Promise<void>((resolve) => restartedServer.close(() => resolve()));
  }

  // ── 8. Auth Enforcement Negative Test on New Protected Routes ──────────────
  for (const route of [
    '/api/command-center/approvals/lease/renew',
    '/api/command-center/approvals/lease/revoke',
    '/api/autonomous-ops/reconcile',
    '/api/autonomous-ops/backups/create',
    '/api/engineering/survival/reconcile-artifact',
  ]) {
    const unauth = await fetch(`${baseUrl}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.42' },
      body: JSON.stringify({}),
    });
    assert.equal(unauth.status, 401, `${route} must reject unauthenticated external callers with 401`);
  }
});
