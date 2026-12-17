import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCommandCenterApp } from '../server.ts';

test('Extended Production Engineering: 16 In-Game Controls, Workforce Recovery Auto-Queue, Native Compiler 12 Sections, Survival Thread-Builtin Ingestion, Storage Guard, 20-Cycle Map Switching & Restart Persistence', async () => {
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-ext-prod-'));
  const secretToken = 'extended-prod-owner-secret';
  process.env.COMMAND_CENTER_WRITE_TOKEN = secretToken;
  process.env.NODE_ENV = 'test';

  const authHeaders = {
    'Content-Type': 'application/json',
    'x-blackwing-write-token': secretToken,
  };

  let app = createCommandCenterApp(process.cwd(), tmpDir);
  let server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  let { port } = server.address() as { port: number };
  let baseUrl = `http://127.0.0.1:${port}`;

  try {
    // ── 1. Negative Auth Checks (401 on protected routes) ───────────────────
    const unauthCompiler = await fetch(`${baseUrl}/api/engineering/compiler/analyze-log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ logText: 'error: test' }),
    });
    assert.equal(unauthCompiler.status, 401);

    const unauthAutoQueue = await fetch(`${baseUrl}/api/ai-mesh/workforce-recovery/auto-queue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauthAutoQueue.status, 401);

    // ── 2. Complete 16 In-Game Controls Matrix & Unsupported 409 Guard ──────
    const matrixRes = await fetch(`${baseUrl}/api/command-center/pc/game-controls/matrix`);
    assert.equal(matrixRes.status, 200);
    const matrixJson = (await matrixRes.json()) as {
      ok: boolean;
      totalControls: number;
      supportedCount: number;
      unsupportedCount: number;
      controls: Array<{ id: string; supported: boolean; blockerId: string | null; lifecycleState: string }>;
    };
    assert.equal(matrixJson.ok, true);
    assert.equal(matrixJson.totalControls, 16);
    assert.equal(matrixJson.supportedCount, 4);
    assert.equal(matrixJson.unsupportedCount, 12);

    // Attempting an unsupported control MUST be rejected with 409 and specific blockerId (zero invented engine commands)
    const unsupportedRes = await fetch(`${baseUrl}/api/command-center/pc/game-control`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ action: 'map_switching' }),
    });
    assert.equal(unsupportedRes.status, 409);
    const unsupportedJson = (await unsupportedRes.json()) as { supported: boolean; blockerId: string; lifecycleState: string };
    assert.equal(unsupportedJson.supported, false);
    assert.equal(unsupportedJson.blockerId, 'blocker-6');
    assert.equal(unsupportedJson.lifecycleState, 'disabled_unsupported');

    // Connect PC Bridge telemetry so supported controls & "Can This Build Run?" become live-measurable
    const telRes = await fetch(`${baseUrl}/api/command-center/pc/telemetry`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        bridgeHost: 'MATTHEW-RTX3060-PC',
        bridgeVersion: '2.6.0-exe',
        platform: 'Windows-11',
        hardware: {
          cpuPercent: 18,
          ramUsedGb: 14,
          ramTotalGb: 48,
          gpuName: 'NVIDIA GeForce RTX 3060',
          gpuPercent: 20,
          vramUsedGb: 2.1,
          vramTotalGb: 12,
          cpuTempC: 48,
          gpuTempC: 44,
          disks: [
            { mount: 'C:\\', usedGb: 350, totalGb: 500, freeGb: 150 },
            { mount: 'D:\\', usedGb: 400, totalGb: 1000, freeGb: 600 },
          ],
        },
      }),
    });
    assert.equal(telRes.status, 200);

    // Supported read-only fps_monitoring queues directly -> queued
    const fpsRes = await fetch(`${baseUrl}/api/command-center/pc/game-control`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ action: 'fps_monitoring' }),
    });
    assert.equal(fpsRes.status, 201);
    const fpsJson = (await fpsRes.json()) as { lifecycleState: string; command: { id: string } };
    assert.equal(fpsJson.lifecycleState, 'queued');

    // Supported owner-gated mods_toggle creates pending_approval -> approving auto-dispatches to PC Bridge
    const modsRes = await fetch(`${baseUrl}/api/command-center/pc/game-control`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ action: 'mods_toggle' }),
    });
    assert.equal(modsRes.status, 201);
    const modsJson = (await modsRes.json()) as { lifecycleState: string; approval: { id: string } };
    assert.equal(modsJson.lifecycleState, 'pending_approval');

    const approveRes = await fetch(`${baseUrl}/api/command-center/approvals/${modsJson.approval.id}/decide`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ decision: 'approved', note: 'Owner approved isolated Kronus mod manifest toggle' }),
    });
    assert.equal(approveRes.status, 200);
    const approveJson = (await approveRes.json()) as { queuedPcCommand: { commandKey: string; lifecycleState: string } | null };
    assert.equal(approveJson.queuedPcCommand?.commandKey, 'mods_toggle');
    assert.equal(approveJson.queuedPcCommand?.lifecycleState, 'queued');

    // ── 3. Workforce Recovery: Expired Creds, Auto-Queue, No Self-Review, Failover Without Impersonation ─
    // Queue a task first while Codex workers are offline so it enters the queue waiting for an online idle worker
    const taskRes = await fetch(`${baseUrl}/api/ai-mesh/tasks`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: 'Fix GSCC builtin thread modifier in bw_survival_waves.gsc',
        description: 'Wrap builtin call inside user-defined helper function',
        requiredCapability: 'code-improvement',
        targetFiles: ['scripts/survival/bw_survival_waves.gsc'],
      }),
    });
    assert.equal(taskRes.status, 201);

    // Now bring bw-codex-1 genuinely online via authenticated PC Bridge heartbeat, and mark bw-codex-2 with expired creds
    const hbRes = await fetch(`${baseUrl}/api/ai-mesh/heartbeat`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        hostname: 'MATTHEW-RTX3060-PC',
        engines: [
          {
            agentId: 'bw-codex-1',
            name: 'Codex 1',
            protocol: 'bridge-poller',
            port: 0,
            online: true,
            models: ['codex-1-nexus'],
          },
        ],
      }),
    });
    assert.equal(hbRes.status, 200);

    await fetch(`${baseUrl}/api/ai-mesh/workforce-recovery/ack`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        agentId: 'bw-codex-1',
        note: 'Online and ready for tasks',
        credentialExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      }),
    });
    await fetch(`${baseUrl}/api/ai-mesh/workforce-recovery/ack`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        agentId: 'bw-codex-2',
        note: 'Session expired check',
        credentialExpiresAt: '2025-01-01T00:00:00.000Z',
      }),
    });

    // Run Auto-Queue Eligible Work -> should assign bw-codex-1 (NOT expired bw-codex-2, NOT Ollama), with independent reviewer
    const autoQRes = await fetch(`${baseUrl}/api/ai-mesh/workforce-recovery/auto-queue`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(autoQRes.status, 200);
    const autoQJson = (await autoQRes.json()) as {
      ok: boolean;
      assignedCount: number;
      assignments: Array<{ agentId: string; reviewerAgentId: string }>;
      snapshot: {
        expiredCredentialsAgents: Array<{ agentId: string }>;
        fileOwnershipLocks: Array<{ filePath: string }>;
        reviewerAuthorityPolicy: { selfReviewBlocked: boolean; impersonationBlocked: boolean };
      };
    };
    assert.equal(autoQJson.ok, true);
    assert.equal(autoQJson.assignedCount, 1);
    assert.equal(autoQJson.assignments[0].agentId, 'bw-codex-1');
    assert.notEqual(autoQJson.assignments[0].reviewerAgentId, 'bw-codex-1');
    assert.ok(autoQJson.snapshot.expiredCredentialsAgents.some((a) => a.agentId === 'bw-codex-2'));
    assert.ok(autoQJson.snapshot.fileOwnershipLocks.some((l) => l.filePath === 'scripts/survival/bw_survival_waves.gsc'));
    assert.equal(autoQJson.snapshot.reviewerAuthorityPolicy.selfReviewBlocked, true);
    assert.equal(autoQJson.snapshot.reviewerAuthorityPolicy.impersonationBlocked, true);

    // Coordinator failover explicitly guarantees zero impersonation & zero credential grants
    const failoverRes = await fetch(`${baseUrl}/api/ai-mesh/workforce-recovery/failover`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ preferredCoordinatorId: 'agent-kilo' }),
    });
    assert.equal(failoverRes.status, 200);
    const failoverJson = (await failoverRes.json()) as { impersonationBlocked: boolean; newCredentialsGranted: boolean };
    assert.equal(failoverJson.impersonationBlocked, true);
    assert.equal(failoverJson.newCredentialsGranted, false);

    // ── 4. Native Compiler 12 Sections, Source Highlight, Survival Auto-Ingestion, Build Compare & Fix Verification ─
    // Record a clean build first, then a failing build with the exact Survival thread-builtin error
    const okBuildRes = await fetch(`${baseUrl}/api/engineering/compiler/analyze-log`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        mapId: 'bw_independent_original_01',
        buildHash: 'clean-001',
        outcome: 'succeeded',
        logText: 'INFO: Compiled geometry and asset manifest cleanly.',
      }),
    });
    assert.equal(okBuildRes.status, 201);

    const failBuildRes = await fetch(`${baseUrl}/api/engineering/compiler/analyze-log`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        mapId: 'bw_independent_original_01',
        buildHash: 'fail-002',
        logText: 'scripts/survival/bw_survival_waves.gsc:42 error: Usage of thread modifier on a builtin call',
      }),
    });
    assert.equal(failBuildRes.status, 201);
    const failBuildJson = (await failBuildRes.json()) as {
      build: {
        firstFailingSectionId: string;
        detectedSurvivalThreadBuiltinBug: boolean;
        sourceReferences: Array<{ file: string; line: number }>;
      };
      overview: {
        compiler: { sections: Array<{ id: string }> };
        survival: { systems: Array<{ id: string }>; currentCompilerError: string; incidents: Array<{ sourceLine: number | null }> };
      };
    };
    assert.equal(failBuildJson.build.firstFailingSectionId, 'script_compilation');
    assert.equal(failBuildJson.build.detectedSurvivalThreadBuiltinBug, true);
    assert.equal(failBuildJson.build.sourceReferences[0]?.file, 'scripts/survival/bw_survival_waves.gsc');
    assert.equal(failBuildJson.build.sourceReferences[0]?.line, 42);
    assert.equal(failBuildJson.overview.compiler.sections.length, 12);
    assert.equal(failBuildJson.overview.survival.systems.length, 10);
    assert.equal(failBuildJson.overview.survival.currentCompilerError, 'Usage of thread modifier on a builtin call');
    assert.equal(failBuildJson.overview.survival.incidents[0]?.sourceLine, 42);

    // Compare succeeded vs failed build
    const cmpRes = await fetch(`${baseUrl}/api/engineering/compiler/compare`);
    assert.equal(cmpRes.status, 200);
    const cmpJson = (await cmpRes.json()) as { comparison: { comparable: boolean; newErrorsInFailedBuild: string[] } };
    assert.equal(cmpJson.comparison.comparable, true);
    assert.ok(cmpJson.comparison.newErrorsInFailedBuild.length >= 1);

    // Proposed vs Verified fix separation + anti-self-verification guard (403)
    const propRes = await fetch(`${baseUrl}/api/engineering/compiler/fixes`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        mode: 'propose',
        sectionId: 'script_compilation',
        summary: 'Wrap builtin call inside helper function bw_wait_and_spawn()',
        sourceFile: 'scripts/survival/bw_survival_waves.gsc',
        sourceLine: 42,
        proposedBy: 'bw-codex-1',
      }),
    });
    assert.equal(propRes.status, 201);
    const propJson = (await propRes.json()) as { fix: { id: string; status: string } };
    assert.equal(propJson.fix.status, 'proposed');

    const selfVerifyRes = await fetch(`${baseUrl}/api/engineering/compiler/fixes`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        mode: 'verify',
        fixId: propJson.fix.id,
        verifiedBy: 'bw-codex-1',
        verificationEvidence: 'Self-approved without independent reviewer',
      }),
    });
    assert.equal(selfVerifyRes.status, 403);

    const indieVerifyRes = await fetch(`${baseUrl}/api/engineering/compiler/fixes`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        mode: 'verify',
        fixId: propJson.fix.id,
        verifiedBy: 'bw-muse',
        verificationEvidence: 'GSCC compiled bw_survival_waves.gsc with 0 errors and verified artifact hash.',
      }),
    });
    assert.equal(indieVerifyRes.status, 200);
    const indieVerifyJson = (await indieVerifyRes.json()) as { fix: { status: string; verifiedBy: string } };
    assert.equal(indieVerifyJson.fix.status, 'verified');
    assert.equal(indieVerifyJson.fix.verifiedBy, 'bw-muse');

    // ── 5. 9-Stage First Original Map Milestone Honesty Guard ───────────────
    // Attempting to mark Registration complete from manifest_only MUST be rejected (400)
    const fakeRegRes = await fetch(`${baseUrl}/api/engineering/milestone/evidence`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        stageId: 'registration',
        evidenceType: 'manifest_only',
        summary: 'Manifest file generated offline',
      }),
    });
    assert.equal(fakeRegRes.status, 400);

    // Offline artifact for Compilation succeeds cleanly
    const compStageRes = await fetch(`${baseUrl}/api/engineering/milestone/evidence`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        stageId: 'compilation',
        evidenceType: 'compiler_artifact',
        summary: 'Compiled custom map FastFile artifact verified via SHA-256.',
      }),
    });
    assert.equal(compStageRes.status, 200);

    // ── 6. Storage "Can This Build Run?" + Cleanup Blocked During Active Build ─
    const canRunRes = await fetch(`${baseUrl}/api/engineering/storage/can-build-run?estimatedBuildGb=40`);
    assert.equal(canRunRes.status, 200);
    const canRunJson = (await canRunRes.json()) as { verdict: string; canRun: boolean; bestDrive: { mount: string } };
    assert.equal(canRunJson.verdict, 'CAN_RUN');
    assert.equal(canRunJson.canRun, true);
    assert.equal(canRunJson.bestDrive.mount, 'D:\\');

    // Cleanup MUST be blocked (409) during active build
    const blockedCleanupRes = await fetch(`${baseUrl}/api/engineering/storage/preview-cleanup`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ activeBuildRunning: true, targetDrive: 'D:\\' }),
    });
    assert.equal(blockedCleanupRes.status, 409);

    // When idle, read-only preview returns 0 deleted files
    const safeCleanupRes = await fetch(`${baseUrl}/api/engineering/storage/preview-cleanup`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ activeBuildRunning: false, targetDrive: 'D:\\' }),
    });
    assert.equal(safeCleanupRes.status, 200);
    const safeCleanupJson = (await safeCleanupRes.json()) as { readOnlyPreview: boolean; filesDeleted: number };
    assert.equal(safeCleanupJson.readOnlyPreview, true);
    assert.equal(safeCleanupJson.filesDeleted, 0);

    // ── 7. Map Switching 20-Cycle Tracker (Python Prototype != Live BO7) ────
    const pyCycleRes = await fetch(`${baseUrl}/api/engineering/map-switching/cycle`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        fromMap: 'zm_blackwing_a',
        toMap: 'zm_blackwing_b',
        mode: 'python_prototype',
        passed: true,
        note: 'Offline Python transition state check',
      }),
    });
    assert.equal(pyCycleRes.status, 201);
    const pyCycleJson = (await pyCycleRes.json()) as {
      mapSwitching: { pythonPrototypePassedCount: number; liveInGamePassedCount: number; liveInGameVerified: boolean };
    };
    assert.equal(pyCycleJson.mapSwitching.pythonPrototypePassedCount, 1);
    assert.equal(pyCycleJson.mapSwitching.liveInGamePassedCount, 0);
    assert.equal(pyCycleJson.mapSwitching.liveInGameVerified, false);

    // ── 8. Blocker Research Duplicate Guard & Consolidated Morning Report ───
    const dupRes = await fetch(`${baseUrl}/api/engineering/blockers/check-research`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ blockerId: 'blocker-1', proposedTopic: 'Stock BO7 zone manifest inventory' }),
    });
    assert.equal(dupRes.status, 200);
    const dupJson = (await dupRes.json()) as { duplicateWarning: boolean; matchedCompletedResearch: string[] };
    assert.equal(dupJson.duplicateWarning, true);
    assert.ok(dupJson.matchedCompletedResearch.length >= 1);

    const mrRes = await fetch(`${baseUrl}/api/engineering/morning-report`);
    assert.equal(mrRes.status, 200);
    const mrJson = (await mrRes.json()) as {
      ok: boolean;
      report: { pcBridge: { connected: boolean }; survivalOriginal: { currentCompilerError: string }; readyForMeToPlay: unknown[] };
    };
    assert.equal(mrJson.ok, true);
    assert.equal(mrJson.report.pcBridge.connected, true);
    assert.equal(mrJson.report.survivalOriginal.currentCompilerError, 'Usage of thread modifier on a builtin call');
    assert.equal(mrJson.report.readyForMeToPlay.length, 0);

    // ── 9. Restart Persistence Verification ─────────────────────────────────
    await new Promise<void>((resolve) => server.close(() => resolve()));
    app = createCommandCenterApp(process.cwd(), tmpDir);
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    port = (server.address() as { port: number }).port;
    baseUrl = `http://127.0.0.1:${port}`;

    const afterRestartRes = await fetch(`${baseUrl}/api/engineering/overview`);
    assert.equal(afterRestartRes.status, 200);
    const afterRestartJson = (await afterRestartRes.json()) as {
      compiler: { verifiedFixes: Array<{ id: string }> };
      mapSwitching: { pythonPrototypePassedCount: number };
      firstMapMilestone: { stages: Array<{ id: string; status: string }> };
    };
    assert.ok(afterRestartJson.compiler.verifiedFixes.some((f) => f.id === propJson.fix.id));
    assert.equal(afterRestartJson.mapSwitching.pythonPrototypePassedCount, 1);
    assert.equal(
      afterRestartJson.firstMapMilestone.stages.find((s) => s.id === 'compilation')?.status,
      'complete_verified',
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  }
});
