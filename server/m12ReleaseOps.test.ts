import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createCommandCenterApp } from '../server.ts';
import { MUSE_M12_VERIFIED_SHA256, STATION2_DEPLOYED_REVISION } from './m12ReleaseOpsEngine.ts';

async function withServer<T>(fn: (baseUrl: string) => Promise<T>): Promise<T> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-m12-ops-'));
  const app = createCommandCenterApp(process.cwd(), tempDir);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const port = (server.address() as AddressInfo).port;
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

test('M12/M13 Release Ops overview, Signal Breach, 10 Alien Survival systems, 14 Asset categories & Final Audit', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/m12-ops/overview`);
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      ok: boolean;
      deployedRevision: string;
      milestone12And13: {
        verifiedM12Sha256: string;
        rollbackVersionsPreserved: string[];
        regressionChecksImported: { total: number; passed: number; failed: number };
        godotEnginesTrackedSeparately: Array<{ version: string }>;
        standaloneMaps4: Array<{ id: string }>;
      };
      signalBreachCenter: { mapId: string; layoutNodes: unknown[]; componentTracking: unknown[] };
      alienSurvivalCenter: { systems10: Array<{ liveInGameVerified: boolean }> };
      bo7SurvivalReconciliation: {
        artifacts: Array<{ sizeBytes: number; status: string }>;
        fixesVerifiedOffline: { compiledScriptNameIdentityCorrected: boolean; spawnCounterRaceRegressionTracked: boolean };
        gscModules7: unknown[];
      };
      unifiedAssetLibrary: { categoriesCount: number; zeroFileDuplicationPolicy: boolean; assets: unknown[] };
      graphicsOptimizationCenter: { codex22Findings: { reportedDuplicateCandidates: number } };
      rtx3060PerformanceCenter: { softwareRendererRejected: boolean; stockHostBaseline465Fps: { reportedFps: number; originalMeasurementEvidenceAttached: boolean } };
      singleMapCollaborationBoard: { lanes: unknown[] };
      readyToPlay4Tracks: Array<{ id: string; upstreamVerifiedSha256: string }>;
      finalFunctionalAudit: Array<{ classification: string }>;
    };

    assert.equal(json.ok, true);
    assert.equal(json.deployedRevision, STATION2_DEPLOYED_REVISION);
    assert.equal(json.milestone12And13.verifiedM12Sha256, MUSE_M12_VERIFIED_SHA256);
    assert.deepEqual(json.milestone12And13.rollbackVersionsPreserved, ['M11', 'M9']);
    assert.equal(json.milestone12And13.regressionChecksImported.total, 901);
    assert.equal(json.milestone12And13.regressionChecksImported.passed, 901);
    assert.equal(json.milestone12And13.godotEnginesTrackedSeparately.length, 2);
    assert.equal(json.milestone12And13.standaloneMaps4.length, 4);

    assert.equal(json.signalBreachCenter.mapId, 'bw_original_signal_breach');
    assert.ok(json.signalBreachCenter.layoutNodes.length >= 10);
    assert.equal(json.signalBreachCenter.componentTracking.length, 7);

    assert.equal(json.alienSurvivalCenter.systems10.length, 10);
    assert.ok(json.alienSurvivalCenter.systems10.every((s) => s.liveInGameVerified === false));

    assert.equal(json.bo7SurvivalReconciliation.fixesVerifiedOffline.compiledScriptNameIdentityCorrected, true);
    assert.equal(json.bo7SurvivalReconciliation.fixesVerifiedOffline.spawnCounterRaceRegressionTracked, true);
    assert.equal(json.bo7SurvivalReconciliation.gscModules7.length, 7);

    assert.equal(json.unifiedAssetLibrary.categoriesCount, 14);
    assert.equal(json.unifiedAssetLibrary.zeroFileDuplicationPolicy, true);
    assert.equal(json.unifiedAssetLibrary.assets.length, 14);

    assert.equal(json.graphicsOptimizationCenter.codex22Findings.reportedDuplicateCandidates, 1419);
    assert.equal(json.rtx3060PerformanceCenter.softwareRendererRejected, true);
    assert.equal(json.rtx3060PerformanceCenter.stockHostBaseline465Fps.reportedFps, 46.5);
    assert.equal(json.rtx3060PerformanceCenter.stockHostBaseline465Fps.originalMeasurementEvidenceAttached, false);

    assert.equal(json.singleMapCollaborationBoard.lanes.length, 12);
    assert.equal(json.readyToPlay4Tracks.length, 4);
    assert.ok(json.finalFunctionalAudit.some((r) => r.classification === 'BLOCKED'));
  });
});

test('All 5 M12/M11/Survival/Extinction/Signal Breach ZIP downloads return valid PK archives with matching SHA-256', async () => {
  await withServer(async (baseUrl) => {
    const tracks = [
      'muse_m12_standalone',
      'muse_m11_rollback',
      'bo7_survival_reconciled',
      'extinction_prototype',
      'signal_breach_m13',
    ];
    for (const trackId of tracks) {
      const res = await fetch(`${baseUrl}/api/m12-ops/releases/${trackId}/download`);
      assert.equal(res.status, 200, `Expected 200 for ${trackId}`);
      assert.equal(res.headers.get('content-type'), 'application/zip');
      const headerSha = res.headers.get('x-content-sha256');
      assert.ok(headerSha && /^[a-f0-9]{64}$/.test(headerSha), `Expected valid SHA-256 header for ${trackId}`);
      const buf = Buffer.from(await res.arrayBuffer());
      assert.equal(buf[0], 0x50, `Expected PK magic byte 0 for ${trackId}`);
      assert.equal(buf[1], 0x4b, `Expected PK magic byte 1 for ${trackId}`);
      const computedSha = crypto.createHash('sha256').update(buf).digest('hex');
      assert.equal(computedSha, headerSha, `Computed SHA-256 mismatch for ${trackId}`);
      if (trackId === 'muse_m12_standalone') {
        assert.ok(
          buf.toString('latin1').includes('m12_standalone/UPSTREAM_M12_SHA256.txt'),
          'M12 ZIP must include m12_standalone/UPSTREAM_M12_SHA256.txt',
        );
      }
    }
  });
});

test('Codex 22 dedup preview, Nexus grant renewal, RTX 3060 software-renderer rejection, lane handoff, daily summary & 16-tool registry', async () => {
  await withServer(async (baseUrl) => {
    // External unauthenticated POST must be blocked with 401
    const unauthRes = await fetch(`${baseUrl}/api/m12-ops/graphics/dedup-preview`, {
      method: 'POST',
      headers: { 'X-Forwarded-For': '203.0.113.55' },
    });
    assert.equal(unauthRes.status, 401);

    // 1. Codex 22 read-only deduplication preview
    const dedupRes = await fetch(`${baseUrl}/api/m12-ops/graphics/dedup-preview`, { method: 'POST' });
    assert.equal(dedupRes.status, 200);
    const dedupJson = (await dedupRes.json()) as { ok: boolean; plan: { duplicateCandidatesTotal: number; brokenReferencesDetected: number; readOnlyPreview: boolean } };
    assert.equal(dedupJson.ok, true);
    assert.equal(dedupJson.plan.duplicateCandidatesTotal, 1419);
    assert.equal(dedupJson.plan.brokenReferencesDetected, 0);
    assert.equal(dedupJson.plan.readOnlyPreview, true);

    // 2. Nexus grant renewal
    const nexusRes = await fetch(`${baseUrl}/api/m12-ops/workforce/renew-nexus-grant`, { method: 'POST' });
    assert.equal(nexusRes.status, 200);
    const nexusJson = (await nexusRes.json()) as { ok: boolean; expired: boolean };
    assert.equal(nexusJson.ok, true);
    assert.equal(nexusJson.expired, false);

    // 3. RTX 3060 software renderer strictly rejected (422)
    const swRes = await fetch(`${baseUrl}/api/m12-ops/performance/rtx3060-capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        renderer: 'godot_software',
        avgFps: 12,
        onePercentLowFps: 7,
        frameTimeMs: 83,
        gpuUtilPct: 0,
        vramGb: 0.4,
        cpuUtilPct: 95,
        ramGb: 8,
        triangles: 200000,
        drawCalls: 500,
        enemyCount: 5,
      }),
    });
    assert.equal(swRes.status, 422);

    // 4. Real RTX 3060 Vulkan capture accepted (201)
    const rtxRes = await fetch(`${baseUrl}/api/m12-ops/performance/rtx3060-capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        renderer: 'rtx_3060_vulkan',
        avgFps: 78.4,
        onePercentLowFps: 63.1,
        frameTimeMs: 12.75,
        gpuUtilPct: 84,
        vramGb: 6.4,
        cpuUtilPct: 48,
        ramGb: 12.2,
        triangles: 910000,
        drawCalls: 1120,
        enemyCount: 24,
      }),
    });
    assert.equal(rtxRes.status, 201);
    const rtxJson = (await rtxRes.json()) as { ok: boolean; capture: { avgFps: number; regressionAlert: boolean } };
    assert.equal(rtxJson.ok, true);
    assert.equal(rtxJson.capture.avgFps, 78.4);
    assert.equal(rtxJson.capture.regressionAlert, false);

    // 5. Collaboration lane handoff & daily summary
    const handoffRes = await fetch(`${baseUrl}/api/m12-ops/collaboration/handoff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ laneId: 'lane-codex-14-18', handoffTarget: 'Muse', note: 'Signal Breach drills verified' }),
    });
    assert.equal(handoffRes.status, 200);

    const dailyRes = await fetch(`${baseUrl}/api/m12-ops/evidence/daily-summary`, { method: 'POST' });
    assert.equal(dailyRes.status, 201);

    // 6. Expanded 16-tool Universal Tool Registry executes new tools cleanly
    const regRes = await fetch(`${baseUrl}/api/tool-registry/overview`);
    assert.equal(regRes.status, 200);
    const regJson = (await regRes.json()) as { ok: boolean; version: string; summary: { totalRegisteredTools: number } };
    assert.equal(regJson.ok, true);
    assert.equal(regJson.version, STATION2_DEPLOYED_REVISION);
    assert.ok(regJson.summary.totalRegisteredTools >= 16);

    for (const [toolId, actionId] of [
      ['tool-codex22-dedup', 'run_codex22_dedup_audit'],
      ['tool-lod-anim-validator', 'run_lod_dependency_check'],
      ['tool-memory-drawcall-profiler', 'audit_rtx3060_budgets'],
    ]) {
      const execRes = await fetch(`${baseUrl}/api/tool-registry/tools/${toolId}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actionId }),
      });
      assert.equal(execRes.status, 200, `Expected 200 executing ${toolId}`);
      const execJson = (await execRes.json()) as { ok: boolean; artifact?: { sha256: string } };
      assert.equal(execJson.ok, true);
      assert.ok(execJson.artifact?.sha256 && /^[a-f0-9]{64}$/.test(execJson.artifact.sha256));
    }
  });
});
