import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createCommandCenterApp } from '../server.ts';

async function startTempServer() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-blocker-suite-'));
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

test('Blocker Suite (#2, #4, #5, #7/#9, #10, #11/#12) & Safe C++20 BlackwingOriginalWorldSDK.dll end-to-end verification', async () => {
  const srv = await startTempServer();
  try {
    // 1. Overview exposes all 6 tracks + strict security boundary on World SDK DLL
    const ovRes = await fetch(`${srv.baseUrl}/api/blockers-suite/overview`);
    assert.equal(ovRes.status, 200);
    const ov = await ovRes.json();
    assert.equal(ov.ok, true);
    assert.equal(ov.worldSdkDll.libraryName, 'BlackwingOriginalWorldSDK.dll');
    assert.equal(ov.worldSdkDll.securityBoundaryEnforced, true);
    assert.equal(ov.worldSdkDll.zeroInjectionZeroBypass, true);
    assert.equal(ov.worldSdkDll.nativeBo7DirectHookIncluded, false);
    assert.equal(ov.survivalLiveTestPreflight.liveBo7Verified, false);
    assert.equal(ov.codexRealActivity.ollamaExcluded, true);
    assert.equal(ov.codexRealActivity.zeroSimulatedActivityEnforced, true);

    // 2. Blocker #2: Original World Compiler Pipeline
    const compRes = await fetch(`${srv.baseUrl}/api/blockers-suite/world-compiler/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mapId: 'bw_outpost_extinction' }),
    });
    assert.equal(compRes.status, 200);
    const compJson = await compRes.json();
    assert.equal(compJson.ok, true);
    assert.equal(compJson.run.passed, true);
    assert.equal(compJson.run.verifiedAgainstLiveBo7, false);
    assert.equal(compJson.run.stages.length, 5);
    assert.match(compJson.run.artifactSha256, /^[a-f0-9]{64}$/);

    // 3. Blocker #4: Material & Transparency Testing (passes default matrix, rejects glass depthWrite=true with 422)
    const matOkRes = await fetch(`${srv.baseUrl}/api/blockers-suite/materials/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mapId: 'bw_outpost_extinction' }),
    });
    assert.equal(matOkRes.status, 200);
    const matOk = await matOkRes.json();
    assert.equal(matOk.run.allPassed, true);
    assert.equal(matOk.run.cases.length, 4);

    const matBadRes = await fetch(`${srv.baseUrl}/api/blockers-suite/materials/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mapId: 'bw_outpost_extinction',
        cases: [
          {
            surface: 'glass',
            materialName: 'broken_glass',
            blendMode: 'alpha_blend',
            depthWrite: true,
            twoSided: false,
            alphaCutoff: null,
            normalPacking: 'BC7_RGBA',
          },
        ],
      }),
    });
    assert.equal(matBadRes.status, 422);

    // 4. Blocker #5: Iceman's Compiler Storage Safeguard (read-only preview + threshold warning)
    const lowDiskRes = await fetch(`${srv.baseUrl}/api/blockers-suite/storage/safeguard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ diskFreeGb: 11.5, minRequiredFreeGb: 25, applyArchivePlan: false }),
    });
    assert.equal(lowDiskRes.status, 200);
    const lowDisk = await lowDiskRes.json();
    assert.equal(lowDisk.plan.ownerAgent, 'bw-iceman');
    assert.equal(lowDisk.plan.mode, 'read_only_preview');
    assert.equal(lowDisk.plan.meetsThreshold, false);
    assert.equal(lowDisk.plan.zeroForceOverwriteEnforced, true);
    assert.match(lowDisk.plan.rollbackManifestSha256, /^[a-f0-9]{64}$/);

    // 5. Blocker #10 & #11/#12 verification endpoints
    const codexRes = await fetch(`${srv.baseUrl}/api/blockers-suite/codex/verify-activity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(codexRes.status, 200);
    const codexJson = await codexRes.json();
    assert.ok(codexJson.audit.registeredCodexCount >= 30);

    const syncRes = await fetch(`${srv.baseUrl}/api/blockers-suite/hub-sync/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(syncRes.status, 200);
    const syncJson = await syncRes.json();
    assert.equal(syncJson.audit.worldSdkDllReady, true);
    assert.equal(syncJson.audit.kronosRequestZipReady, true);

    // 6. Safe C++20 BlackwingOriginalWorldSDK.dll ZIP download & SHA-256 verification
    const dllZipRes = await fetch(`${srv.baseUrl}/api/blockers-suite/world-sdk-dll/download`);
    assert.equal(dllZipRes.status, 200);
    assert.equal(dllZipRes.headers.get('content-type'), 'application/zip');
    const hdrSha = dllZipRes.headers.get('x-content-sha256');
    assert.ok(hdrSha && /^[a-f0-9]{64}$/.test(hdrSha));
    const dllBuf = Buffer.from(await dllZipRes.arrayBuffer());
    assert.equal(crypto.createHash('sha256').update(dllBuf).digest('hex'), hdrSha);
    const dllText = dllBuf.toString('latin1');
    assert.ok(dllText.includes('blackwing_world_sdk.h'));
    assert.ok(dllText.includes('blackwing_world_sdk.cpp'));
    assert.ok(dllText.includes('CMakeLists.txt'));
    assert.ok(dllText.includes('MUSE_SDK_COMPATIBILITY_COMPARISON.md'));
    assert.ok(dllText.includes('BINARY_STATUS_TRUTH_REPORT.json'));
    assert.ok(dllText.includes('cpp20_build_and_test.log'));
    assert.ok(dllText.includes('libBlackwingOriginalWorldSDK.so'));

    // 6b. Artifacts manifest & all 4 working download endpoints
    const manifestRes = await fetch(`${srv.baseUrl}/api/blockers-suite/artifacts-manifest`);
    assert.equal(manifestRes.status, 200);
    const manifest = await manifestRes.json();
    assert.equal(manifest.deployedRevision, 'station2-2.8.0-m10');
    assert.equal(manifest.independentNativeBo7Demonstrated, false);
    assert.equal(manifest.binaryTruth.windowsPeDllExists, false);
    assert.equal(manifest.binaryTruth.linuxElfSharedObjectExists, true);
    assert.equal(manifest.binaryTruth.cpp20BuildLogIncluded, true);
    assert.equal(manifest.binaryTruth.regressionLogIncluded, true);
    assert.equal(manifest.binaryTruth.museCompatibilityComparisonIncluded, true);
    assert.equal(manifest.downloads.length, 4);
    for (const d of manifest.downloads) {
      const r = await fetch(`${srv.baseUrl}${d.url}`);
      assert.equal(r.status, 200, `Expected 200 for download ${d.url}`);
      const b = Buffer.from(await r.arrayBuffer());
      assert.equal(b[0], 0x50);
      assert.equal(b[1], 0x4b);
      const actualSha = crypto.createHash('sha256').update(b).digest('hex');
      const hdr = r.headers.get('x-content-sha256');
      if (hdr) {
        assert.equal(actualSha, hdr, `X-Content-SHA256 mismatch for ${d.url}`);
      }
    }

    // 7. External write auth boundary check (401 without token)
    for (const ep of [
      '/api/blockers-suite/world-compiler/run',
      '/api/blockers-suite/materials/test',
      '/api/blockers-suite/storage/safeguard',
      '/api/blockers-suite/codex/verify-activity',
      '/api/blockers-suite/hub-sync/verify',
    ]) {
      const unauth = await fetch(`${srv.baseUrl}${ep}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.88' },
        body: JSON.stringify({}),
      });
      assert.equal(unauth.status, 401, `Expected 401 for external POST ${ep}, got ${unauth.status}`);
    }
  } finally {
    await srv.close();
    fs.rmSync(srv.tempDir, { recursive: true, force: true });
  }
});
