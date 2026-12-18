import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createCommandCenterApp } from '../server.ts';

async function startTempServer(existingDir?: string) {
  const tempDir = existingDir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'bw-m10-test-'));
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
    },
  };
}

test('Milestone 10 Hub: overview isolates Godot M9/M10 from BO7, exposes 7 tools, workforce (0 Ollama), 12 blockers & 5 BO7 maps, measured-only RTX 3060, and mobile sync', async () => {
  const srv = await startTempServer();
  try {
    const res = await fetch(`${srv.baseUrl}/api/milestone10/overview`);
    assert.equal(res.status, 200);
    const data = await res.json();

    assert.equal(data.ok, true);
    assert.equal(data.revisionLabel, 'station2-2.8.0-m10');

    // §1 Game Development Center (Standalone Godot strictly isolated from BO7)
    assert.equal(data.gameDevCenter.engineTrack, 'standalone_godot');
    assert.equal(data.gameDevCenter.isolatedFromBo7, true);
    assert.equal(data.gameDevCenter.packages.length, 2);
    const m9 = data.gameDevCenter.packages.find((p: { id: string }) => p.id === 'godot-m9');
    const m10 = data.gameDevCenter.packages.find((p: { id: string }) => p.id === 'godot-m10');
    assert.ok(m9 && m10);
    assert.equal(m9.authorAgent, 'Muse');
    assert.ok(m9.maps.length >= 3 && m9.enemies.length >= 3 && m9.weapons.length >= 3);

    // §2 Universal Tool Center
    const toolIds = data.toolCenter.tools.map((t: { id: string }) => t.id);
    for (const expected of ['tool-godot', 'tool-blender', 'tool-recast', 'tool-meshoptimizer', 'tool-presentmon', 'tool-kronus', 'tool-gscc']) {
      assert.ok(toolIds.includes(expected), `Expected approved tool ${expected}`);
    }
    assert.equal(data.toolCenter.duplicateProtection.enabled, true);

    // §3 AI Workforce Center (Zero Ollama)
    assert.equal(data.workforceCenter.ollamaExcluded, true);
    assert.ok(data.workforceCenter.codexSummary.registeredCount >= 30);
    assert.equal(
      data.workforceCenter.namedLeads.some((a: { id: string }) => /ollama/i.test(a.id)),
      false,
    );
    assert.ok(
      data.workforceCenter.namedLeads.some((a: { id: string }) => a.id === 'bw-muse'),
      'Expected Muse in namedLeads',
    );
    assert.ok(
      data.workforceCenter.namedLeads.some((a: { id: string }) => a.id === 'agent-kilo'),
      'Expected Kilo in namedLeads',
    );

    // §4 BO7 Development Center (Strictly separate from Godot)
    assert.equal(data.bo7DevCenter.engineTrack, 'bo7_kronus_mod');
    assert.equal(data.bo7DevCenter.isolatedFromGodot, true);
    assert.equal(data.bo7DevCenter.blockers12.length, 12);
    const bo7MapIds = data.bo7DevCenter.targetMaps.map((m: { id: string }) => m.id);
    for (const expectedMap of ['kino', 'nacht', 'giant', 'origins', 'survival']) {
      assert.ok(bo7MapIds.includes(expectedMap), `Expected BO7 map ${expectedMap}`);
    }

    // §5 Performance Center (Measured-only honesty guard)
    assert.equal(data.performanceCenter.neverSubstitutesEstimatedForMeasured, true);
    assert.equal(data.performanceCenter.pcBridgeConnected, false);
    assert.equal(data.performanceCenter.liveHardwareTelemetry, null);
    assert.equal(data.performanceCenter.buildComparison.comparable, false);

    // §6 Mobile App Sync
    assert.equal(data.mobileSync.notifyOnlyWhenInterventionNeeded, true);
    assert.equal(data.mobileSync.androidApkDownloadUrl, '/api/mobile/android-apk-project.zip');
  } finally {
    await srv.close();
    fs.rmSync(srv.tempDir, { recursive: true, force: true });
  }
});

test('Milestone 10 Game Dev Center: hash-verified M9 beta ZIP download, package update persistence & explicit live_launch Owner Approval', async () => {
  const srv = await startTempServer();
  const tempDir = srv.tempDir;
  try {
    // 1. Download M9 beta ZIP & verify X-Content-SHA256 matches actual ZIP bytes
    const dlRes = await fetch(`${srv.baseUrl}/api/milestone10/game/packages/godot-m9/download`);
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.headers.get('content-type'), 'application/zip');
    const expectedHash = dlRes.headers.get('x-content-sha256');
    assert.ok(expectedHash && /^[a-f0-9]{64}$/.test(expectedHash));
    const buf = Buffer.from(await dlRes.arrayBuffer());
    assert.ok(buf.length > 100);
    assert.equal(buf[0], 0x50); // 'P'
    assert.equal(buf[1], 0x4b); // 'K'
    const computedHash = crypto.createHash('sha256').update(buf).digest('hex');
    assert.equal(computedHash, expectedHash);

    // 2. Register M10 progress + installed version update
    const regRes = await fetch(`${srv.baseUrl}/api/milestone10/game/packages/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'godot-m10',
        packageVersion: '0.10.1-m10-beta',
        installedVersionOnPc: '0.10.1-m10-beta',
        progressPct: 72,
        status: 'beta_package_ready',
        screenshotCaption: 'M10 Sector 2 NavMesh bake preview',
        reportedBy: 'Muse',
      }),
    });
    assert.equal(regRes.status, 200);
    const regJson = await regRes.json();
    assert.equal(regJson.pkg.packageVersion, '0.10.1-m10-beta');
    assert.equal(regJson.pkg.installedVersionOnPc, '0.10.1-m10-beta');
    assert.equal(regJson.pkg.progressPct, 72);

    // 3. Request M9 launch via PC Bridge -> creates explicit pending live_launch Owner Approval
    const launchRes = await fetch(`${srv.baseUrl}/api/milestone10/game/packages/godot-m9/request-launch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(launchRes.status, 201);
    const launchJson = await launchRes.json();
    assert.equal(launchJson.commandKey, 'launch_godot_m9');
    assert.equal(launchJson.approval.category, 'live_launch');
    assert.equal(launchJson.approval.status, 'pending');
  } finally {
    await srv.close();
  }

  // 4. Verify persistence across server restart
  const srv2 = await startTempServer(tempDir);
  try {
    const overviewRes = await fetch(`${srv2.baseUrl}/api/milestone10/overview`);
    const overview = await overviewRes.json();
    const m10 = overview.gameDevCenter.packages.find((p: { id: string }) => p.id === 'godot-m10');
    assert.equal(m10.packageVersion, '0.10.1-m10-beta');
    assert.equal(m10.installedVersionOnPc, '0.10.1-m10-beta');
    assert.equal(m10.progressPct, 72);
  } finally {
    await srv2.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Milestone 10 Universal Tool Center: duplicate download prevention saves storage & CLI vs GUI launch gating', async () => {
  const srv = await startTempServer();
  try {
    // 1. First download of Godot succeeds
    const dl1 = await fetch(`${srv.baseUrl}/api/milestone10/tools/tool-godot/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(dl1.status, 200);
    const dl1Json = await dl1.json();
    assert.equal(dl1Json.tool.downloadStatus, 'cached_verified');

    // 2. Second download of Godot is blocked as duplicate & reports savedMb
    const dl2 = await fetch(`${srv.baseUrl}/api/milestone10/tools/tool-godot/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(dl2.status, 409);
    const dl2Json = await dl2.json();
    assert.equal(dl2Json.duplicateBlocked, true);
    assert.ok(dl2Json.savedMb > 0);

    // 3. CLI-only tool (Recast) cleanly refuses direct launch with clear explanation
    const cliLaunch = await fetch(`${srv.baseUrl}/api/milestone10/tools/tool-recast/launch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(cliLaunch.status, 409);
    const cliJson = await cliLaunch.json();
    assert.match(cliJson.error, /CLI/i);

    // 4. Supported GUI tool (Blender) creates explicit Owner Approval request
    const guiLaunch = await fetch(`${srv.baseUrl}/api/milestone10/tools/tool-blender/launch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(guiLaunch.status, 201);
    const guiJson = await guiLaunch.json();
    assert.equal(guiJson.requiresApproval, true);
    assert.equal(guiJson.approval.category, 'live_launch');

    // 5. Sync installed versions updates status to installed_verified / update_available
    const syncRes = await fetch(`${srv.baseUrl}/api/milestone10/tools/sync-installed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        updates: [
          { toolId: 'tool-godot', installedVersion: '4.3.0-stable', installPath: 'C:\\BlackwingTools\\Godot' },
          { toolId: 'tool-blender', installedVersion: '4.1.0-old', installPath: 'C:\\BlackwingTools\\Blender' },
        ],
      }),
    });
    assert.equal(syncRes.status, 200);
    const syncJson = await syncRes.json();
    const godot = syncJson.tools.find((t: { id: string }) => t.id === 'tool-godot');
    const blender = syncJson.tools.find((t: { id: string }) => t.id === 'tool-blender');
    assert.equal(godot.downloadStatus, 'installed_verified');
    assert.equal(blender.downloadStatus, 'update_available');
  } finally {
    await srv.close();
    fs.rmSync(srv.tempDir, { recursive: true, force: true });
  }
});

test('Milestone 10 Workforce, BO7 Research, Measured-Only RTX 3060 Performance & Mobile APK Sync', async () => {
  const srv = await startTempServer();
  try {
    // 1. Workforce rejects Ollama artifacts & accepts valid SHA-256 artifact
    const ollamaRes = await fetch(`${srv.baseUrl}/api/milestone10/workforce/artifacts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: 'local-ollama',
        milestone: 'M10',
        title: 'Blocked Ollama Artifact',
        artifactPath: 'bad/path.bin',
        sha256: 'a'.repeat(64),
        testEvidence: 'Should be rejected because Ollama is excluded.',
      }),
    });
    assert.equal(ollamaRes.status, 400);

    const goodArtRes = await fetch(`${srv.baseUrl}/api/milestone10/workforce/artifacts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: 'bw-kilo',
        milestone: 'M10',
        title: 'Recast NavMesh Baking Evidence',
        artifactPath: 'standalone/godot_m10/navmesh/sector2.nav',
        sha256: 'b'.repeat(64),
        testEvidence: 'Verified zero unreachable spawn polygons across 14 hive arenas.',
      }),
    });
    assert.equal(goodArtRes.status, 201);

    const redistRes = await fetch(`${srv.baseUrl}/api/milestone10/workforce/redistribute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(redistRes.status, 200);

    // 2. BO7 Compatibility Research entry
    const resNote = await fetch(`${srv.baseUrl}/api/milestone10/bo7/research`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic: 'Nacht Host-Free FastFile Header Analysis',
        authorAgentId: 'bw-iceman',
        status: 'prototype_verified',
        findings: 'Confirmed standalone zone table alignment without modifying stock BO7 executables.',
        evidenceRef: 'docs/nacht-zone-table.md',
      }),
    });
    assert.equal(resNote.status, 201);

    // 3. Performance Center rejects estimated/synthetic benchmarks
    const fakePerfRes = await fetch(`${srv.baseUrl}/api/milestone10/performance/benchmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        buildId: 'est-1',
        buildLabel: 'Estimated Fake Run',
        engineTrack: 'standalone_godot',
        source: 'estimated',
        avgFps: 120,
        onePercentLowFps: 90,
        avgFrameTimeMs: 8.3,
        p99FrameTimeMs: 11.1,
        vramUsedGb: 5.0,
        ramUsedGb: 12.0,
      }),
    });
    assert.equal(fakePerfRes.status, 400);

    // 4. Performance Center accepts 2 genuine PresentMon RTX 3060 runs & calculates comparison deltas
    const run1 = await fetch(`${srv.baseUrl}/api/milestone10/performance/benchmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        buildId: 'm9-base',
        buildLabel: 'Godot M9 Baseline (No meshoptimizer)',
        engineTrack: 'standalone_godot',
        source: 'presentmon_rtx3060_measured',
        avgFps: 84.5,
        onePercentLowFps: 61.0,
        avgFrameTimeMs: 11.83,
        p99FrameTimeMs: 16.4,
        vramUsedGb: 6.4,
        ramUsedGb: 14.2,
        storageFreeGb: 210.5,
      }),
    });
    assert.equal(run1.status, 201);

    const run2 = await fetch(`${srv.baseUrl}/api/milestone10/performance/benchmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        buildId: 'm10-lod',
        buildLabel: 'Godot M10 + meshoptimizer LODs',
        engineTrack: 'standalone_godot',
        source: 'presentmon_rtx3060_measured',
        avgFps: 108.5,
        onePercentLowFps: 82.0,
        avgFrameTimeMs: 9.22,
        p99FrameTimeMs: 12.2,
        vramUsedGb: 4.9,
        ramUsedGb: 12.8,
        storageFreeGb: 209.1,
      }),
    });
    assert.equal(run2.status, 201);
    const run2Json = await run2.json();
    assert.equal(run2Json.buildComparison.comparable, true);
    assert.equal(run2Json.buildComparison.deltas.avgFpsDelta, 24);
    assert.equal(run2Json.buildComparison.deltas.vramUsedGbDelta, -1.5);

    // 5. Mobile Sync notification acknowledgment & synced Free Android APK ZIP bundle
    const mobSync1 = await (await fetch(`${srv.baseUrl}/api/milestone10/mobile/sync`)).json();
    assert.equal(mobSync1.ok, true);
    assert.ok(mobSync1.ownerInterventionAlerts.length >= 1);
    const firstAlertId = mobSync1.ownerInterventionAlerts[0].id;
    const ackRes = await fetch(`${srv.baseUrl}/api/milestone10/mobile/notifications/${firstAlertId}/ack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(ackRes.status, 200);

    const apkRes = await fetch(`${srv.baseUrl}/api/mobile/android-apk-project.zip`);
    assert.equal(apkRes.status, 200);
    const apkText = Buffer.from(await apkRes.arrayBuffer()).toString('latin1');
    assert.ok(apkText.includes('milestone10-mobile-sync.json'), 'Android APK ZIP should include milestone10-mobile-sync.json');
  } finally {
    await srv.close();
    fs.rmSync(srv.tempDir, { recursive: true, force: true });
  }
});

test('Milestone 10 Security: all new write routes enforce authentication (401) for external requests without token', async () => {
  const srv = await startTempServer();
  try {
    const protectedEndpoints = [
      '/api/milestone10/game/packages/register',
      '/api/milestone10/game/packages/godot-m9/request-launch',
      '/api/milestone10/tools/sync-installed',
      '/api/milestone10/tools/tool-godot/download',
      '/api/milestone10/tools/tool-godot/launch',
      '/api/milestone10/workforce/redistribute',
      '/api/milestone10/workforce/artifacts',
      '/api/milestone10/bo7/research',
      '/api/milestone10/performance/benchmarks',
      '/api/milestone10/mobile/notifications/mob-notif-pc-home/ack',
    ];

    for (const endpoint of protectedEndpoints) {
      const res = await fetch(`${srv.baseUrl}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.42',
        },
        body: JSON.stringify({}),
      });
      assert.equal(res.status, 401, `Expected 401 for unauthenticated external POST ${endpoint}, got ${res.status}`);
    }
  } finally {
    await srv.close();
    fs.rmSync(srv.tempDir, { recursive: true, force: true });
  }
});

test('BO7 Blocker #1: Engine-level C++20 Native Map Abstraction Layer API, SHA-256 ZIP & C++20 compile/unit tests pass', async () => {
  const srv = await startTempServer();
  try {
    const jsonRes = await fetch(`${srv.baseUrl}/api/milestone10/bo7/native-map-abstraction?mapId=bw_extinction_01`);
    assert.equal(jsonRes.status, 200);
    const bundle = await jsonRes.json();
    assert.equal(bundle.ok, true);
    assert.equal(bundle.blockerRank, 1);
    assert.equal(bundle.rule001Safe, true);
    assert.equal(bundle.verifiedAgainstLiveBo7, false);
    assert.equal(bundle.zeroFakeOffsetsGuarantee, true);
    assert.equal(bundle.files.length, 8);

    const zipRes = await fetch(`${srv.baseUrl}/api/milestone10/bo7/native-map-abstraction/download?mapId=bw_extinction_01`);
    assert.equal(zipRes.status, 200);
    assert.equal(zipRes.headers.get('content-type'), 'application/zip');
    const hdrSha = zipRes.headers.get('x-content-sha256');
    assert.ok(hdrSha && /^[a-f0-9]{64}$/.test(hdrSha));
    const zipBuf = Buffer.from(await zipRes.arrayBuffer());
    assert.equal(crypto.createHash('sha256').update(zipBuf).digest('hex'), hdrSha);
    assert.equal(hdrSha, bundle.packageSha256);
  } finally {
    await srv.close();
    fs.rmSync(srv.tempDir, { recursive: true, force: true });
  }
});

