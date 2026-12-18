import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createCommandCenterApp } from '../server.ts';
import { buildMuseOriginalMapCatalog } from './blocker1ResolutionEngine.ts';

async function startTempServer(existingDir?: string) {
  const tempDir = existingDir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'bw-blocker1-sprint-'));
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

test('Blocker #1 Sprint: overview separates 3 compatibility lanes, audits undocumented memory probe as unsupported, and hard-disables native BO7 loading', async () => {
  const srv = await startTempServer();
  try {
    const res = await fetch(`${srv.baseUrl}/api/blocker1/overview`);
    assert.equal(res.status, 200);
    const data = await res.json();

    assert.equal(data.ok, true);
    assert.equal(data.nativeBo7IntegrationDisabled, true);
    assert.equal(data.experimentalMemoryProbeTreatedAsLoader, false);

    // 1. Audit classifies memory-signature probe as dependent_on_undocumented_engine_api & NOT supported
    const probeAudit = data.implementationAudit.find((a: { id: string }) => a.id === 'audit-cpp-aob-probe');
    assert.ok(probeAudit);
    assert.equal(probeAudit.classification, 'dependent_on_undocumented_engine_api');
    assert.equal(probeAudit.supportedAsProductionLoader, false);
    assert.equal(probeAudit.nativeBo7Disabled, true);

    // 2. Compatibility Testing Center strictly separates 3 lanes
    const lanes = data.compatibilityTestingCenter.lanes;
    assert.equal(lanes.length, 3);
    assert.equal(lanes[0].id, 'standalone_verification');
    assert.equal(lanes[0].enabled, true);
    assert.equal(lanes[1].id, 'hosted_bo7_loading');
    assert.equal(lanes[1].enabled, true);
    assert.equal(lanes[2].id, 'independent_native_bo7');
    assert.equal(lanes[2].enabled, false);

    // 3. Attempting native BO7 load is hard-blocked (409) until Kronos confirms documented SDK
    const nativeAttempt = await fetch(`${srv.baseUrl}/api/blocker1/native-bo7/attempt-load`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mapId: 'bw_minimal_original_test_01' }),
    });
    assert.equal(nativeAttempt.status, 409);
    const nativeJson = await nativeAttempt.json();
    assert.equal(nativeJson.nativeBo7Disabled, true);
    assert.match(nativeJson.error, /NATIVE_BO7_INTERFACE_UNCONFIRMED/);

    // 4. Evidence ledger refuses marking independent_native_bo7 as verified while disabled
    const badEv = await fetch(`${srv.baseUrl}/api/blocker1/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lane: 'independent_native_bo7',
        kind: 'measured_runtime',
        mapId: 'bw_minimal_original_test_01',
        source: 'fake-probe',
        artifactSha256: 'a'.repeat(64),
        summary: 'Attempt to mark disabled native BO7 verified',
        logExcerpt: 'should be blocked',
        verified: true,
      }),
    });
    assert.equal(badEv.status, 409);
  } finally {
    await srv.close();
    fs.rmSync(srv.tempDir, { recursive: true, force: true });
  }
});

test('Blocker #1 Sprint: 5-domain package validator catches bad geometry/collision/host-map & passes valid independent packages', async () => {
  const srv = await startTempServer();
  try {
    const validPkg = buildMuseOriginalMapCatalog()[0];

    // Valid package passes all 5 domains
    const passRes = await fetch(`${srv.baseUrl}/api/blocker1/validate-package`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mapPackage: validPkg, registerInStandalone: true }),
    });
    assert.equal(passRes.status, 200);
    const passJson = await passRes.json();
    assert.equal(passJson.ok, true);
    assert.equal(passJson.registered, true);
    assert.equal(passJson.report.domains.length, 5);
    assert.equal(passJson.report.domains.every((d: { passed: boolean }) => d.passed), true);

    // Invalid package (only 2 collision tiles + stock host map dependency + modifiesStockBo7Files = true) is rejected (422)
    const badPkg = structuredClone(validPkg);
    badPkg.collision.tiles = badPkg.collision.tiles.slice(0, 2);
    badPkg.dependencies.hostMapDependency = 'zm_factory';
    badPkg.dependencies.modifiesStockBo7Files = true;
    badPkg.navigation.orphanSpawnIslands = 2;

    const failRes = await fetch(`${srv.baseUrl}/api/blocker1/validate-package`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mapPackage: badPkg, registerInStandalone: true }),
    });
    assert.equal(failRes.status, 422);
    const failJson = await failRes.json();
    assert.equal(failJson.ok, false);
    assert.equal(failJson.registered, false);
    const failedDomains = failJson.report.domains
      .filter((d: { passed: boolean }) => !d.passed)
      .map((d: { domain: string }) => d.domain);
    assert.ok(failedDomains.includes('collision'));
    assert.ok(failedDomains.includes('navigation'));
    assert.ok(failedDomains.includes('dependencies'));
  } finally {
    await srv.close();
    fs.rmSync(srv.tempDir, { recursive: true, force: true });
  }
});

test('Blocker #1 Sprint: 100-transition standalone verification proves rollback, player state, zero leaks, persists evidence & delivers SHA-256 Kronos Request ZIP', async () => {
  const srv = await startTempServer();
  const tempDir = srv.tempDir;
  try {
    // 1. Run real 100-transition verification
    const runRes = await fetch(`${srv.baseUrl}/api/blocker1/standalone/verify-100`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transitionsCount: 100 }),
    });
    assert.equal(runRes.status, 200);
    const runJson = await runRes.json();
    assert.equal(runJson.ok, true);
    const v = runJson.verification;
    assert.equal(v.completionCriteriaMetForStandalone, true);
    assert.equal(v.nativeBo7Verified, false);
    assert.equal(v.transitionsAttempted, 100);
    assert.equal(v.transitionsSucceeded, 100);
    assert.ok(v.rollbackFaultsInjected >= 4);
    assert.equal(v.rollbacksRecoveredCleanly, v.rollbackFaultsInjected);
    assert.equal(v.persistentPlayerStateVerified, true);
    assert.equal(v.finalPlayerState.transitionsSurvived, 100);
    assert.equal(v.resourceLeaksDetected, 0);
    assert.equal(v.finalActiveHandlesAfterCleanup, 0);
    assert.match(v.evidenceSha256, /^[a-f0-9]{64}$/);

    // 2. Download Kronos Developer Request ZIP & verify SHA-256 header + contents
    const zipRes = await fetch(`${srv.baseUrl}/api/blocker1/kronos-request/download`);
    assert.equal(zipRes.status, 200);
    assert.equal(zipRes.headers.get('content-type'), 'application/zip');
    const hdrSha = zipRes.headers.get('x-content-sha256');
    assert.ok(hdrSha && /^[a-f0-9]{64}$/.test(hdrSha));
    const zipBuf = Buffer.from(await zipRes.arrayBuffer());
    assert.equal(crypto.createHash('sha256').update(zipBuf).digest('hex'), hdrSha);
    const zipText = zipBuf.toString('latin1');
    assert.ok(zipText.includes('kronos_map_registry_v1.h'));
    assert.ok(zipText.includes('bw_minimal_original_test_01.package.json'));
    assert.ok(zipText.includes('KRONOS_DEVELOPER_REQUEST.md'));

    // 3. External write auth check (401 without token)
    for (const ep of [
      '/api/blocker1/validate-package',
      '/api/blocker1/standalone/verify-100',
      '/api/blocker1/native-bo7/attempt-load',
      '/api/blocker1/evidence',
    ]) {
      const unauth = await fetch(`${srv.baseUrl}${ep}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.55' },
        body: JSON.stringify({}),
      });
      assert.equal(unauth.status, 401, `Expected 401 on external POST ${ep}, got ${unauth.status}`);
    }
  } finally {
    await srv.close();
  }

  // 4. Verify measured 100-transition evidence persists across restart
  const srv2 = await startTempServer(tempDir);
  try {
    const ov = await (await fetch(`${srv2.baseUrl}/api/blocker1/overview`)).json();
    assert.equal(ov.completionCriteria.standaloneLaneMet, true);
    assert.equal(ov.completionCriteria.independentNativeBo7LaneMet, false);
    assert.equal(ov.standalone100TransitionVerification.transitionsSucceeded, 100);
    assert.ok(ov.evidenceLedger.length >= 1);
  } finally {
    await srv2.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
