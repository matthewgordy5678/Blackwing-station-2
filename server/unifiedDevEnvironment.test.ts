import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createCommandCenterApp } from '../server.ts';

async function startTempServer() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-unified-dev-test-'));
  const app = createCommandCenterApp(process.cwd(), tempDir);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    tempDir,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tempDir, { recursive: true, force: true });
    },
  };
}

test('Universal Tool Registry: covers all 12 departments, enforces genuine execution evidence, rejects non-allowlisted actions & unsafe config paths', async () => {
  const srv = await startTempServer();
  try {
    const ovRes = await fetch(`${srv.baseUrl}/api/tool-registry/overview`);
    assert.equal(ovRes.status, 200);
    const ov = await ovRes.json();
    assert.equal(ov.ok, true);
    assert.equal(ov.architecture.noUnrestrictedRemoteExecution, true);
    assert.equal(ov.architecture.genuineEvidenceRequiredForFunctionalBadge, true);
    assert.equal(ov.summary.departmentsCovered, 12);
    assert.ok(ov.tools.length >= 12);

    // Every registered tool must have all required fields and start unverified until genuine execution
    for (const tool of ov.tools) {
      assert.ok(tool.name && tool.description);
      assert.ok(Array.isArray(tool.supportedActions) && tool.supportedActions.length >= 1);
      assert.ok(Array.isArray(tool.requiredPermissions));
      assert.ok(Array.isArray(tool.dependencies));
      assert.ok(typeof tool.connectionStatus === 'string');
      assert.ok(Array.isArray(tool.configFields));
      assert.ok(tool.executionProgress && typeof tool.executionProgress.status === 'string');
      assert.ok(Array.isArray(tool.logs));
      assert.ok(Array.isArray(tool.artifacts));
      assert.ok(tool.updateInfo && typeof tool.updateInfo.rollbackPlan === 'string');
      assert.equal(tool.functionalVerified, false);
    }

    // Reject arbitrary non-allowlisted action (no unrestricted remote command execution)
    const badActRes = await fetch(`${srv.baseUrl}/api/tool-registry/tools/tool-godot/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actionId: 'cmd.exe /c del *.*' }),
    });
    assert.equal(badActRes.status, 400);

    // Reject path traversal & shell injection in config update
    const badCfgRes = await fetch(`${srv.baseUrl}/api/tool-registry/tools/tool-godot/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates: { projectPath: 'C:\\Windows\\System32; whoami' } }),
    });
    assert.equal(badCfgRes.status, 400);

    // Accept valid safe config update inside approved Blackwing directory
    const okCfgRes = await fetch(`${srv.baseUrl}/api/tool-registry/tools/tool-godot/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates: { projectPath: 'D:\\Blackwing\\Godot\\OutpostBuild', rendererProfile: 'vulkan_validation' } }),
    });
    assert.equal(okCfgRes.status, 200);

    // Execute genuine browser-native action -> earns functionalVerified + SHA-256 artifact + real log
    const execRes = await fetch(`${srv.baseUrl}/api/tool-registry/tools/tool-world-builder/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actionId: 'validate_map_manifest' }),
    });
    assert.equal(execRes.status, 200);
    const execData = await execRes.json();
    assert.equal(execData.ok, true);
    assert.equal(execData.tool.functionalVerified, true);
    assert.ok(execData.artifact.sha256.length === 64);
    assert.ok(execData.tool.logs.length >= 1);

    // Desktop Godot launch routes to Owner Approval Center (not arbitrary shell execution)
    const launchRes = await fetch(`${srv.baseUrl}/api/tool-registry/tools/tool-godot/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actionId: 'launch_godot_editor' }),
    });
    assert.equal(launchRes.status, 201);
    const launchData = await launchRes.json();
    assert.equal(launchData.requiresApproval, true);
    assert.ok(launchData.approval.id);

    // PC Bridge execution receipt honestly marks Godot functional only with genuine path & log
    const receiptRes = await fetch(`${srv.baseUrl}/api/tool-registry/tools/tool-godot/bridge-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        detectedInstallPath: 'C:\\Program Files\\Godot\\Godot_v4.3.exe',
        detectedVersion: '4.3-stable',
        passed: true,
        logOutput: 'Godot 4.3-stable opened D:\\Blackwing\\Godot\\OutpostBuild cleanly (exit 0).',
        artifactFileName: 'godot_launch_receipt.log',
        artifactSha256: 'a'.repeat(64),
        artifactSizeBytes: 512,
      }),
    });
    assert.equal(receiptRes.status, 201);
    const receiptData = await receiptRes.json();
    assert.equal(receiptData.tool.functionalVerified, true);
    assert.equal(receiptData.tool.connectionStatus, 'connected_verified');
  } finally {
    await srv.close();
  }
});

test('Read-Only Discovery, Browser-Native Editors & Unified 8-Stage Map Pipeline work end-to-end with strict safety checks', async () => {
  const srv = await startTempServer();
  try {
    // 1. Read-only discovery scans local sandbox + filters Windows paths strictly
    const scanRes = await fetch(`${srv.baseUrl}/api/tool-registry/discovery/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pcBridgeReportedEntries: [
          {
            toolId: 'tool-blender',
            name: 'Blender 4.2 LTS',
            department: 'map_creation',
            detectedPath: 'C:\\Program Files\\Blender Foundation\\Blender 4.2\\blender.exe',
            detectedVersion: '4.2.3-LTS',
          },
          {
            toolId: 'evil-tool',
            name: 'Blocked Outside Path',
            department: 'development',
            detectedPath: 'C:\\Windows\\System32\\cmd.exe',
            detectedVersion: '10.0',
          },
          {
            toolId: 'trav-tool',
            name: 'Blocked Traversal',
            department: 'development',
            detectedPath: 'C:\\Blackwing\\..\\Windows\\cmd.exe',
            detectedVersion: '1.0',
          },
        ],
      }),
    });
    assert.equal(scanRes.status, 200);
    const scanData = await scanRes.json();
    assert.equal(scanData.ok, true);
    assert.ok(scanData.candidates.some((c: { toolId: string }) => c.toolId === 'tool-blender'));
    assert.ok(scanData.candidates.some((c: { toolId: string }) => c.toolId === 'tool-blackwing-sdk'));
    assert.equal(scanData.rejectedPaths.length, 2);

    // Link discovered Blender without duplicate installation
    const regRes = await fetch(`${srv.baseUrl}/api/tool-registry/discovery/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidateId: 'disc-pc-tool-blender' }),
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.equal(regData.linkedExisting, true);
    assert.equal(regData.tool.detectedVersion, '4.2.3-LTS');
    assert.equal(regData.tool.functionalVerified, false); // still requires genuine execution receipt

    // 2. Browser-native editor enforces Rule 001 & JSON schema, saves SHA-256 revision, and rolls back
    const badRule001 = await fetch(`${srv.baseUrl}/api/tool-registry/editors/survival_gsc_config/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: JSON.stringify({ modules: ['bw_survival_main.gsc'], stockFilesModified: true }),
      }),
    });
    assert.equal(badRule001.status, 422);

    const ovBefore = await (await fetch(`${srv.baseUrl}/api/tool-registry/overview`)).json();
    const mapDoc = ovBefore.browserEditors.find((d: { assetId: string }) => d.assetId === 'map_manifest');
    const baselineRevId = mapDoc.revisions[0].revisionId;
    const parsedMap = JSON.parse(mapDoc.currentContent);
    parsedMap.version = '0.9.5-edited-in-hub';

    const saveRes = await fetch(`${srv.baseUrl}/api/tool-registry/editors/map_manifest/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: JSON.stringify(parsedMap), note: 'Bumped map version in browser' }),
    });
    assert.equal(saveRes.status, 200);
    const saveData = await saveRes.json();
    assert.equal(saveData.document.revisions.length, 2);
    assert.ok(saveData.document.currentContent.includes('0.9.5-edited-in-hub'));

    const rbRes = await fetch(`${srv.baseUrl}/api/tool-registry/editors/map_manifest/rollback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revisionId: baselineRevId }),
    });
    assert.equal(rbRes.status, 200);
    const rbData = await rbRes.json();
    assert.ok(rbData.document.currentContent.includes('0.9.4-integration'));

    // 3. Unified 8-Stage Map-Development Pipeline
    const pipeRes = await fetch(`${srv.baseUrl}/api/tool-registry/pipeline/run`, { method: 'POST' });
    assert.equal(pipeRes.status, 200);
    const pipeData = await pipeRes.json();
    assert.equal(pipeData.allOfflineStagesPassed, true);
    assert.equal(pipeData.stages.length, 8);
    assert.equal(pipeData.stages[0].status, 'verified_offline');
    assert.equal(pipeData.stages[7].status, 'pending_live_pc'); // honest: Windows PC playtest pending
  } finally {
    await srv.close();
  }
});

test('Major Integration Sprint APIs: Single-Map guard, 2,839B Survival Beta ZIP, T1-T4 Compiler, Portal, RTX 3060, 12 Blockers & Auth 401 enforcement', async () => {
  const srv = await startTempServer();
  try {
    const ovRes = await fetch(`${srv.baseUrl}/api/integration/overview`);
    assert.equal(ovRes.status, 200);
    const ov = await ovRes.json();
    assert.equal(ov.ok, true);
    assert.equal(ov.revisionLabel, 'station2-2.9.0-integration');
    assert.equal(ov.singleMapCenter.autoCreateCompetingProjectsDisabled, true);
    assert.equal(ov.survivalBetaCenter.reconciliation.codexArtifact.sizeBytes, 3433);
    assert.equal(ov.survivalBetaCenter.reconciliation.gameDevArtifact.sizeBytes, 2839);
    assert.equal(ov.survivalBetaCenter.modules7.length, 7);
    assert.equal(ov.survivalBetaCenter.classes6.length, 6);
    assert.equal(ov.inGameMainMenuCenter.sections10.length, 10);
    assert.equal(ov.blockerDoctor12.length, 12);

    // Universal Tool Center in Milestone 10 now exposes >= 14 approved tools
    const m10Res = await fetch(`${srv.baseUrl}/api/milestone10/overview`);
    const m10 = await m10Res.json();
    assert.ok(m10.toolCenter.tools.length >= 14);

    // Single-Map duplicate assignment guard returns 409 unless forceReassign: true, and blocks Ollama
    const dupRes = await fetch(`${srv.baseUrl}/api/integration/single-map/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ component: 'textures', agentId: 'bw-codex-2' }),
    });
    assert.equal(dupRes.status, 409);

    const ollamaRes = await fetch(`${srv.baseUrl}/api/integration/single-map/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ component: 'geometry', agentId: 'local-ollama', forceReassign: true }),
    });
    assert.equal(ollamaRes.status, 400);

    // Survival Beta ZIP download returns genuine PK archive with matching X-Content-SHA256
    const zipRes = await fetch(`${srv.baseUrl}/api/integration/survival/beta/download`);
    assert.equal(zipRes.status, 200);
    const headerSha = zipRes.headers.get('x-content-sha256');
    const zipBuf = Buffer.from(await zipRes.arrayBuffer());
    assert.equal(zipBuf.subarray(0, 2).toString('utf8'), 'PK');
    assert.equal(crypto.createHash('sha256').update(zipBuf).digest('hex'), headerSha);
    assert.ok(zipBuf.includes(Buffer.from('INSTALL_PREVIEW_AND_ROLLBACK.txt')));

    // World Compiler T1-T4 suite + concurrent conflict 409
    const compRes = await fetch(`${srv.baseUrl}/api/integration/compiler/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ incremental: true }),
    });
    assert.equal(compRes.status, 200);
    const compData = await compRes.json();
    assert.equal(compData.build.passed, true);
    assert.equal(compData.build.t1ToT4Results.length, 4);
    assert.ok(compData.build.t1ToT4Results.every((t: { passed: boolean }) => t.passed));

    const lockRes = await fetch(`${srv.baseUrl}/api/integration/compiler/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ simulateConcurrentConflict: true }),
    });
    assert.equal(lockRes.status, 409);

    // Portal config, RTX 3060 preset, Playtest evidence
    const portalRes = await fetch(`${srv.baseUrl}/api/integration/portal/configure`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destinationMapId: 'bw_crimson_citadel', interactionCostPoints: 2000 }),
    });
    assert.equal(portalRes.status, 200);

    const presetRes = await fetch(`${srv.baseUrl}/api/integration/performance/preset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preset: 'Performance' }),
    });
    assert.equal(presetRes.status, 200);

    const ptRes = await fetch(`${srv.baseUrl}/api/integration/playtest/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        buildId: 'bw_survival_2839b_beta',
        mapId: 'bw_outpost_extinction',
        mode: 'Alien Survival Solo',
        measuredAvgFps: 98,
        measuredOnePercentLowFps: 76,
        screenshotRef: 'outpost_rtx3060_01.png',
        logSummary: 'PresentMon verified 98 avg FPS on RTX 3060.',
        verdict: 'playable',
      }),
    });
    assert.equal(ptRes.status, 201);

    // External unauthenticated POSTs must return 401
    for (const ep of [
      '/api/tool-registry/pipeline/run',
      '/api/tool-registry/discovery/scan',
      '/api/tool-registry/tools/tool-world-builder/execute',
      '/api/tool-registry/editors/map_manifest/save',
      '/api/integration/compiler/build',
      '/api/integration/playtest/record',
    ]) {
      const unauth = await fetch(`${srv.baseUrl}${ep}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.55' },
        body: JSON.stringify({}),
      });
      assert.equal(unauth.status, 401, `Expected 401 for unauthenticated external POST to ${ep}`);
    }
  } finally {
    await srv.close();
  }
});
