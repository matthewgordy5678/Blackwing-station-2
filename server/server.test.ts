import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createInitialWorkspaceState } from '../src/data/blackwingData.ts';
import { ConfinedStateStore, validateWorkspaceState } from './stateStore.ts';
import { BlackwingStationAdapter } from './blackwingAdapter.ts';
import { collectIntegrationPackageFiles, createZipArchive } from './zipBuilder.ts';
import { createCommandCenterApp } from '../server.ts';

test('ConfinedStateStore persists validated state atomically and blocks path escape', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-state-'));
  try {
    const store = new ConfinedStateStore(tmpDir, 'state.json');
    const initial = store.read();
    assert.equal(initial.source, 'local-store');
    assert.equal(initial.state.blockers.length, 12);

    const updated = createInitialWorkspaceState();
    updated.blockers[0] = { ...updated.blockers[0], status: 'In Progress' };
    const saved = store.write(updated, 'local-store');
    assert.equal(saved.state.blockers[0].status, 'In Progress');

    const loaded = store.read();
    assert.equal(loaded.state.blockers[0].status, 'In Progress');

    assert.throws(() => new ConfinedStateStore(tmpDir, '../escape.json'), /escape/i);
    const bad = validateWorkspaceState({ blockers: [{ id: 'x', title: 'Bad', priority: 'Nope', status: 'Blocked', subtasks: [] }] });
    assert.equal(bad.ok, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('BlackwingStationAdapter falls back gracefully when BLACKWING_API_BASE_URL is unset', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-adapter-'));
  try {
    const adapter = new BlackwingStationAdapter(tmpDir, {});
    const status = await adapter.checkStatus();
    assert.equal(status.connected, false);
    assert.equal(status.mode, 'standalone-local');

    const sync = await adapter.syncFromUpstream(createInitialWorkspaceState());
    assert.equal(sync.synced, false);
    assert.equal(sync.source, 'local-store');

    const approval = await adapter.forwardOwnerApproval('gate-codex5', true);
    assert.equal(approval.forwarded, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ZIP builder produces valid DEFLATE ZIP archive and excludes secrets/runtime dirs', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-zip-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'compiler_tools'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'gemini_agent'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'data'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'README.md'), '# Blackwing Package\n', 'utf8');
    fs.writeFileSync(path.join(tmpDir, '.env.example'), 'GEMINI_API_KEY=\n', 'utf8');
    fs.writeFileSync(path.join(tmpDir, '.env'), 'GEMINI_API_KEY=SECRET_MUST_NOT_PACK\n', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'src', 'index.ts'), 'export const ok = true;\n', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'compiler_tools', 'tool.ts'), 'export const x = 1;\n', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'gemini_agent', 'agent.ts'), 'export const y = 2;\n', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'data', 'command-center-state.json'), '{}', 'utf8');

    const files = collectIntegrationPackageFiles(tmpDir, 'blackwing-pkg');
    const names = files.map((f) => f.archivePath);
    assert.ok(names.includes('blackwing-pkg/README.md'));
    assert.ok(names.includes('blackwing-pkg/.env.example'));
    assert.ok(names.includes('blackwing-pkg/src/index.ts'));
    assert.ok(names.includes('blackwing-pkg/compiler_tools/tool.ts'));
    assert.ok(names.includes('blackwing-pkg/gemini_agent/agent.ts'));
    assert.ok(!names.some((n) => n.endsWith('/.env')));
    assert.ok(!names.some((n) => n.includes('/data/')));

    const zipBuf = createZipArchive(files);
    // Local file header signature PK\x03\x04
    assert.equal(zipBuf.readUInt32LE(0), 0x04034b50);
    // End of central directory signature PK\x05\x06
    const eocdOffset = zipBuf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    assert.ok(eocdOffset > 0);
    const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
    assert.equal(totalEntries, files.length);

    // Decompress first entry payload to confirm valid RFC-1951 DEFLATE stream
    const nameLen = zipBuf.readUInt16LE(26);
    const extraLen = zipBuf.readUInt16LE(28);
    const compSize = zipBuf.readUInt32LE(18);
    const compMethod = zipBuf.readUInt16LE(8);
    const dataStart = 30 + nameLen + extraLen;
    const rawPayload = zipBuf.subarray(dataStart, dataStart + compSize);
    const inflated = compMethod === 8 ? zlib.inflateRawSync(rawPayload) : rawPayload;
    assert.ok(inflated.length > 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('POST /api/drive/upload-package enforces Bearer token and explicit confirmedByUser flag', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-drive-guard-'));
  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const noAuth = await fetch(`${baseUrl}/api/drive/upload-package`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'bundle-all', confirmedByUser: true }),
    });
    assert.equal(noAuth.status, 401);

    const noConfirm = await fetch(`${baseUrl}/api/drive/upload-package`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-token-never-sent-to-google',
      },
      body: JSON.stringify({ kind: 'bundle-all', confirmedByUser: false }),
    });
    assert.equal(noConfirm.status, 400);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Nexus bridge routes enforce evidence deduplication, DeepSeek hunk reconciliation, Muse audit, and safe URL bounds', async () => {
  const { parseSafeNexusBaseUrl } = await import('./nexusBridge.ts');
  assert.equal(parseSafeNexusBaseUrl('http://169.254.169.254/latest/meta-data'), null);
  assert.equal(parseSafeNexusBaseUrl('http://metadata.google.internal/computeMetadata/v1'), null);
  assert.equal(parseSafeNexusBaseUrl('javascript:alert(1)'), null);
  assert.ok(parseSafeNexusBaseUrl('https://nexus.blackwing.local/api'));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-nexus-api-'));
  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // 1. Initial bridge state has all 7 Blackwing agent lanes and 6 UNVERIFIED_CONTRACT entries
    const initRes = await fetch(`${baseUrl}/api/nexus/bridge`);
    assert.equal(initRes.status, 200);
    const initJson = (await initRes.json()) as { bridge: { tasks: unknown[]; contracts: Array<{ status: string }> } };
    assert.equal(initJson.bridge.tasks.length, 7);
    assert.equal(initJson.bridge.contracts.length, 6);
    assert.ok(initJson.bridge.contracts.every((c) => c.status === 'UNVERIFIED_CONTRACT'));

    // 2. Sync falls back cleanly to Drive exchange mode when NEXUS_API_BASE_URL is unset
    const syncRes = await fetch(`${baseUrl}/api/nexus/sync`, { method: 'POST' });
    assert.equal(syncRes.status, 200);
    const syncJson = (await syncRes.json()) as { transportMode: string };
    assert.equal(syncJson.transportMode, 'drive-fallback');

    // 3. Approved evidence with measured provenance promotes xmodel_header and deduplicates on second submit
    const evBody = {
      contractId: 'xmodel_header',
      sourceRef: 'anti:test_xmodel',
      payload: {
        approved_stock_evidence: true,
        source_sha256: 'a'.repeat(64),
        reproducible_decoder: 'bo7_xmodel_header_decoder_v1',
        measured_offsets: { type_hash: 0, num_lods: 16, bounds_min: 64 },
        type_hash: '0x35c1c6ba',
        num_lods: 2,
        num_bones: 8,
        num_surfs: 3,
        lod_distances: [250, 900],
        bounds_min: [-32, -32, 0],
        bounds_max: [32, 32, 64],
      },
    };
    const ev1 = await fetch(`${baseUrl}/api/nexus/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(evBody),
    });
    assert.equal(ev1.status, 200);
    const ev1Json = (await ev1.json()) as { verifiedCount: number; duplicatesSkipped: unknown[] };
    assert.equal(ev1Json.verifiedCount, 1);
    assert.equal(ev1Json.duplicatesSkipped.length, 0);

    const ev2 = await fetch(`${baseUrl}/api/nexus/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(evBody),
    });
    const ev2Json = (await ev2.json()) as { duplicatesSkipped: unknown[] };
    assert.equal(ev2Json.duplicatesSkipped.length, 1);

    // 3b. Fabricated placeholder hash (0x2e4a7c91) or inferred evidence must NEVER promote
    const fabRes = await fetch(`${baseUrl}/api/nexus/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contractId: 'clipmap_havok_hknpshape',
        sourceRef: 'bad:fabricated',
        payload: {
          approved_stock_evidence: true,
          source_sha256: 'b'.repeat(64),
          reproducible_decoder: 'fake',
          measured_offsets: { tag0_offset: 0 },
          type_hash: '0x2e4a7c91',
          havok_sdk_version: 'hk_2024.1.0-r1',
          tile_count: 10,
          f3_flag: 1,
          tagfile_base64: Buffer.from('\x00\x00TAG0\x00\x00SDKVhk_2024.1.0-r1').toString('base64'),
        },
      }),
    });
    assert.equal(fabRes.status, 200);
    const fabJson = (await fabRes.json()) as { verifiedCount: number };
    assert.equal(fabJson.verifiedCount, 1, 'Fabricated 0x2e4a7c91 clipmap payload must NOT increment verifiedCount');

    // 4. DeepSeek overlap reconciliation catches conflict on bo7_ff_writer.py line 150
    const recRes = await fetch(`${baseUrl}/api/nexus/reconcile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        diffText: '--- a/bo7_ff_writer.py\n+++ b/bo7_ff_writer.py\n@@ -150,4 +150,6 @@\n+# overlap\n',
      }),
    });
    assert.equal(recRes.status, 200);
    const recJson = (await recRes.json()) as { reconciliation: { ok: boolean; conflictCount: number } };
    assert.equal(recJson.reconciliation.ok, false);
    assert.equal(recJson.reconciliation.conflictCount, 1);

    // 5. Muse independent audit passes
    const museRes = await fetch(`${baseUrl}/api/nexus/muse-audit`, { method: 'POST' });
    assert.equal(museRes.status, 200);
    const museJson = (await museRes.json()) as { audit: { ok: boolean } };
    assert.equal(museJson.audit.ok, true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Station 2 unified API routes enforce honesty guards, secret redaction, and BW-IAF/1 converter planning', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-station2-api-'));
  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // 1. Overview returns 13 departments, 5 Extinction maps, and 3 Drive app targets
    const ovRes = await fetch(`${baseUrl}/api/station2/overview`);
    assert.equal(ovRes.status, 200);
    const ov = (await ovRes.json()) as {
      summary: { departmentsCount: number };
      extinctionMaps: unknown[];
      driveAppTargets: unknown[];
    };
    assert.equal(ov.summary.departmentsCount, 13);
    assert.equal(ov.extinctionMaps.length, 5);
    assert.equal(ov.driveAppTargets.length, 3);

    // 2. Universal COD Converter builds 14-stage BW-IAF/1 plan with honest UNVERIFIED_CONTRACT gate
    const convRes = await fetch(`${baseUrl}/api/converter/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId: 'ghosts', mapId: 'mp_alien_town', mode: 'Extinction', fpsPreset: 'preferred_90_120' }),
    });
    assert.equal(convRes.status, 200);
    const convJson = (await convRes.json()) as { plan: { schemaVersion: string; stages: unknown[]; nativeEmissionReady: boolean } };
    assert.equal(convJson.plan.schemaVersion, 'BW-IAF/1');
    assert.equal(convJson.plan.stages.length, 14);
    assert.equal(convJson.plan.nativeEmissionReady, false);

    // 3. Playtest Center honesty guard blocks offline GREEN without owner confirmation & live evidence
    const badVerify = await fetch(`${baseUrl}/api/playtest/verify-item`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: 'ig-01-launch', status: 'GREEN', ownerConfirmed: false, runtimeEvidenceNote: 'offline' }),
    });
    assert.equal(badVerify.status, 400);

    // 4. Tool Doctor repair promotes RED -> YELLOW (never fabricated GREEN)
    const repRes = await fetch(`${baseUrl}/api/tool-doctor/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolId: 'td-s1-legacy-scarab-patcher', action: 'repair' }),
    });
    assert.equal(repRes.status, 200);
    const repJson = (await repRes.json()) as { tools: Array<{ id: string; status: string }> };
    const repaired = repJson.tools.find((t) => t.id === 'td-s1-legacy-scarab-patcher');
    assert.equal(repaired?.status, 'YELLOW');

    // 5. Infrastructure connectivity endpoint keeps secrets redacted & $0 spend locked
    const infraRes = await fetch(`${baseUrl}/api/infrastructure/verify`, { method: 'POST' });
    assert.equal(infraRes.status, 200);
    const infraJson = (await infraRes.json()) as {
      secretsRedacted: boolean;
      singleSharedBackend: boolean;
      safetyLocks: { paidFallbackDisabled: boolean; rule001StockEditsBlocked: boolean };
    };
    assert.equal(infraJson.secretsRedacted, true);
    assert.equal(infraJson.singleSharedBackend, true);
    assert.equal(infraJson.safetyLocks.paidFallbackDisabled, true);
    assert.equal(infraJson.safetyLocks.rule001StockEditsBlocked, true);

    // 6. P0 Local Integration status, allowlisted script download & self-service evidence validation
    const p0Res = await fetch(`${baseUrl}/api/p0-integration/status`);
    assert.equal(p0Res.status, 200);
    const p0Json = (await p0Res.json()) as {
      steps: unknown[];
      priorityCandidates: Array<{ id: string }>;
      contractsTotal: number;
    };
    assert.equal(p0Json.steps.length, 13);
    assert.equal(p0Json.contractsTotal, 6);
    assert.deepEqual(p0Json.priorityCandidates.map((c) => c.id), ['giant', 'kino', 'mustafar']);

    const dlRes = await fetch(`${baseUrl}/api/p0-integration/download-script?file=run_p0_local_integration.bat`);
    assert.equal(dlRes.status, 200);
    const dlText = await dlRes.text();
    assert.ok(dlText.includes('bw_p0_local_integration_orchestrator.py'));

    const badTraversal = await fetch(`${baseUrl}/api/p0-integration/download-script?file=../../package.json`);
    assert.equal(badTraversal.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ZIP builder preserves authentic src/data/*.ts files & lockfile, and P0 repair APIs enforce AST Rule 001, IW6 read-only, and live tools', async () => {
  // 1. Verify authentic src/data/blackwingData.ts & src/data/kronosArtifacts.ts are NEVER stripped from ZIP exports
  const pkgFiles = collectIntegrationPackageFiles(process.cwd());
  const archivePaths = new Set(pkgFiles.map((f) => f.archivePath));
  assert.ok(archivePaths.has('blackwing-blocker-command-center/src/data/blackwingData.ts'), 'ZIP must include authentic src/data/blackwingData.ts');
  assert.ok(archivePaths.has('blackwing-blocker-command-center/src/data/kronosArtifacts.ts'), 'ZIP must include authentic src/data/kronosArtifacts.ts');
  assert.ok(archivePaths.has('blackwing-blocker-command-center/public/icon.svg'), 'ZIP must include public/icon.svg');
  assert.ok(
    archivePaths.has('blackwing-blocker-command-center/package-lock.json') || archivePaths.has('blackwing-blocker-command-center/bun.lock'),
    'ZIP must include reproducible dependency lockfile',
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-p0-repairs-'));
  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // 2. Retail BO7 field decoder research baseline (79,610 / 133 / 300 / 5 tools / 0/6 honest)
    const resResearch = await fetch(`${baseUrl}/api/compiler/retail-research`);
    assert.equal(resResearch.status, 200);
    const research = (await resResearch.json()) as {
      retailBaseline: { manifestRecordsCollected: number; observedAssetTypes: number; sampledXModelSurfsPayloads: number };
      fiveLocalObservationTools: unknown[];
      hardcodedHashesRemoved: boolean;
    };
    assert.equal(research.hardcodedHashesRemoved, true);
    assert.equal(research.retailBaseline.manifestRecordsCollected, 79610);
    assert.equal(research.retailBaseline.observedAssetTypes, 133);
    assert.equal(research.retailBaseline.sampledXModelSurfsPayloads, 300);
    assert.equal(research.fiveLocalObservationTools.length, 5);

    // 3. Tool Doctor AST Rule 001 scanner catches indirect variable write & never confuses clean with verified
    const astBad = await fetch(`${baseUrl}/api/tool-doctor/ast-scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: 'py',
        sourceCode: "import os\nd = 'cod25'\np = os.path.join(d, 'zm_sat_firefly.ff')\nw = open\nw(p, 'wb').write(b'x')\n",
      }),
    });
    assert.equal(astBad.status, 200);
    const astBadJson = (await astBad.json()) as { static_rule001_clean: boolean; functional_runtime_verified: boolean; findings: unknown[] };
    assert.equal(astBadJson.static_rule001_clean, false);
    assert.equal(astBadJson.functional_runtime_verified, false);
    assert.ok(astBadJson.findings.length >= 1);

    const astClean = await fetch(`${baseUrl}/api/tool-doctor/ast-scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: 'py',
        sourceCode: "def read_hdr(p):\n    with open(p, 'rb') as f:\n        return f.read(16)\n",
      }),
    });
    assert.equal(astClean.status, 200);
    const astCleanJson = (await astClean.json()) as { static_rule001_clean: boolean; functional_runtime_verified: boolean; findings: unknown[] };
    assert.equal(astCleanJson.static_rule001_clean, true);
    assert.equal(astCleanJson.functional_runtime_verified, false);
    assert.equal(astCleanJson.findings.length, 0);

    // 4. Ghosts IW6 FastFile read-only validator checks all 5 Extinction containers
    const iw6Res = await fetch(`${baseUrl}/api/ghosts/validate-iw6`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ghostsDir: tmpDir }),
    });
    assert.equal(iw6Res.status, 200);
    const iw6Json = (await iw6Res.json()) as {
      report: { rule_001_read_only: boolean; total_extinction_maps: number; validated_count: number; asset_conversion_unlocked: boolean };
    };
    assert.equal(iw6Json.report.rule_001_read_only, true);
    assert.equal(iw6Json.report.total_extinction_maps, 5);
    assert.equal(iw6Json.report.validated_count, 0);
    assert.equal(iw6Json.report.asset_conversion_unlocked, false);

    // 5. Combined Live In-Game Tools, 31-game compatibility matrix & real engine adapters
    const catRes = await fetch(`${baseUrl}/api/live-tools/catalog`);
    assert.equal(catRes.status, 200);
    const catJson = (await catRes.json()) as {
      primaryPriorityLane: string;
      modules: unknown[];
      compatibilityMatrix: Array<{
        gameId: string;
        developmentLane: string;
        overallTier: string;
        sharedDvarConflictFree: boolean;
      }>;
      totals: { allGames: number; codGames: number; haloGames: number };
    };
    assert.equal(catJson.primaryPriorityLane, 'BO7_ZOMBIES_PRIMARY');
    assert.equal(catJson.modules.length, 6);
    assert.equal(catJson.totals.allGames, 31);
    assert.equal(catJson.totals.codGames, 22);
    assert.equal(catJson.totals.haloGames, 2);
    assert.equal(catJson.compatibilityMatrix.length, 31);
    const cod3Entry = catJson.compatibilityMatrix.find((m) => m.gameId === 'cod3');
    assert.equal(cod3Entry?.overallTier, 'UNSUPPORTED');
    const bo7Entry = catJson.compatibilityMatrix.find((m) => m.gameId === 'bo7');
    assert.equal(bo7Entry?.developmentLane, 'BO7_ZOMBIES_PRIMARY');
    assert.equal(bo7Entry?.overallTier, 'OFFLINE_TESTED');

    // Halo MCC generates real official Blam! HaloScript (.hsc) — NOT config-only JSON
    const genHaloRes = await fetch(`${baseUrl}/api/live-tools/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId: 'halo_mcc' }),
    });
    assert.equal(genHaloRes.status, 200);
    const genHaloJson = (await genHaloRes.json()) as {
      bundle: {
        gameId: string;
        rule001Safe: boolean;
        primaryScriptLanguage: string;
        primaryScriptFilename: string;
        primaryScriptContent: string;
        compatibilityTier: string;
      };
    };
    assert.equal(genHaloJson.bundle.gameId, 'halo_mcc');
    assert.equal(genHaloJson.bundle.rule001Safe, true);
    assert.equal(genHaloJson.bundle.primaryScriptLanguage, 'HaloScript');
    assert.equal(genHaloJson.bundle.primaryScriptFilename, 'bw_halo_mcc_tools.hsc');
    assert.ok(genHaloJson.bundle.primaryScriptContent.includes('object_create_anew'));
    assert.equal(genHaloJson.bundle.compatibilityTier, 'OFFLINE_TESTED');

    // BO3 GSC uses isolated per-player self state (zero shared bw_live_toggle Dvar conflict)
    const genBo3Res = await fetch(`${baseUrl}/api/live-tools/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId: 'bo3' }),
    });
    assert.equal(genBo3Res.status, 200);
    const genBo3Json = (await genBo3Res.json()) as {
      bundle: { primaryScriptContent: string; compatibilityTier: string };
    };
    assert.equal(genBo3Json.bundle.compatibilityTier, 'OFFLINE_TESTED');
    assert.ok(!genBo3Json.bundle.primaryScriptContent.includes('bw_live_toggle'));
    assert.ok(genBo3Json.bundle.primaryScriptContent.includes('bulletTrace'));

    // Auto-detect installed games & Station 2 diagnostics route
    const detRes = await fetch(`${baseUrl}/api/live-tools/detect-installed`);
    assert.equal(detRes.status, 200);
    const detJson = (await detRes.json()) as { rule001ReadOnly: boolean; totalCatalog: number };
    assert.equal(detJson.rule001ReadOnly, true);
    assert.equal(detJson.totalCatalog, 31);

    const diagRes = await fetch(`${baseUrl}/api/live-tools/diagnostics`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId: 'bo7', module: 'collision_inspector', message: 'Missing floor tile at zm_factory' }),
    });
    assert.equal(diagRes.status, 201);

    // 6. Permanent Station 2 incremental upgrade, test gate & rollback
    const upgFailRes = await fetch(`${baseUrl}/api/station2/upgrades/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contributor: 'Codex',
        title: 'Untested patch',
        summary: 'Should reject when testsPassed is false',
        incrementalModules: ['cross-game-engine-adapters'],
        testsPassed: false,
        rule001Verified: true,
      }),
    });
    assert.equal(upgFailRes.status, 400);

    const upgOkRes = await fetch(`${baseUrl}/api/station2/upgrades/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contributor: 'Game Dev',
        title: 'Cross-game engine adapters v2.4.1',
        summary: 'Verified offline engine compatibility tests across 31 games',
        incrementalModules: ['cross-game-engine-adapters'],
        testsPassed: true,
        rule001Verified: true,
      }),
    });
    assert.equal(upgOkRes.status, 201);
    const upgOkJson = (await upgOkRes.json()) as { state: { currentVersion: string } };
    assert.equal(upgOkJson.state.currentVersion, '2.5.1');

    const rbRes = await fetch(`${baseUrl}/api/station2/upgrades/rollback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetVersion: '2.5.0', reason: 'Regression test rollback verification' }),
    });
    assert.equal(rbRes.status, 200);
    const rbJson = (await rbRes.json()) as { state: { currentVersion: string; upgradeHistory: unknown[] } };
    assert.equal(rbJson.state.currentVersion, '2.5.0');
    assert.equal(rbJson.state.upgradeHistory.length, 4);

    // 7. Infrastructure connectivity includes 8-var env checklist & Rev 75 security gate
    const connRes = await fetch(`${baseUrl}/api/infrastructure/connectivity`);
    assert.equal(connRes.status, 200);
    const connJson = (await connRes.json()) as {
      requiredEnvChecklist: { totalRequired: number; variables: unknown[] };
      rev75SecurityGate: { clearanceRequired: boolean; rev75Cleared: boolean };
    };
    assert.equal(connJson.requiredEnvChecklist.totalRequired, 8);
    assert.equal(connJson.requiredEnvChecklist.variables.length, 8);
    assert.equal(connJson.rev75SecurityGate.clearanceRequired, true);
    assert.equal(connJson.rev75SecurityGate.rev75Cleared, false);

    // 8. Unified Nexus & Mobile App sync packet enforces BO7 primary priority, permanent version, Rev 75 funnel gate & owner-notification policy
    const mobRes = await fetch(`${baseUrl}/api/nexus/mobile-sync`);
    assert.equal(mobRes.status, 200);
    const mobJson = (await mobRes.json()) as {
      permanentPrimaryApp: boolean;
      station2Version: string;
      primaryPriority: string;
      rule001Active: boolean;
      additionalSpendUsd: number;
      allowPaidFallback: boolean;
      localBridgeTopology: {
        nexusBridgeUrl: string;
        blackwingApiUrl: string;
        toolBridgeUrl: string;
        scopedTokensTotal: number;
        tokenIssuerTool: string;
      };
      rev75FunnelGate: { allowed: boolean; port: number; requiredApprovals: string[] };
      agentLanes: unknown[];
      ownerNotification: { notifyOwnerNow: boolean };
    };
    assert.equal(mobJson.permanentPrimaryApp, true);
    assert.equal(mobJson.station2Version, '2.5.0');
    assert.equal(mobJson.primaryPriority, 'BO7_ZOMBIES');
    assert.equal(mobJson.rule001Active, true);
    assert.equal(mobJson.additionalSpendUsd, 0);
    assert.equal(mobJson.allowPaidFallback, false);
    assert.equal(mobJson.localBridgeTopology.nexusBridgeUrl, 'http://127.0.0.1:8790');
    assert.equal(mobJson.localBridgeTopology.blackwingApiUrl, 'http://127.0.0.1:8770');
    assert.equal(mobJson.localBridgeTopology.toolBridgeUrl, 'http://127.0.0.1:8791');
    assert.equal(mobJson.localBridgeTopology.scopedTokensTotal, 4);
    assert.equal(mobJson.localBridgeTopology.tokenIssuerTool, 'tools/bw_nexus_admin.py');
    assert.equal(mobJson.rev75FunnelGate.allowed, false);
    assert.equal(mobJson.rev75FunnelGate.port, 8791);
    assert.equal(mobJson.agentLanes.length, 7);
    assert.equal(mobJson.ownerNotification.notifyOwnerNow, false);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Hardened auth enforces 401/403 on write & Drive routes, blocks X-Forwarded-For bypass, and verifies Firebase RS256 owner sessions', async () => {
  const crypto = await import('node:crypto');
  const { Station2SessionManager } = await import('./firebaseAuthVerifier.ts');

  // 1. Cryptographic RS256 Firebase ID token verification tests (valid owner, unverified email, non-owner)
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const projectId = 'gen-lang-client-0881592012';
  const b64u = (input: Buffer | string) =>
    Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const signJwt = (payload: Record<string, unknown>) => {
    const header = b64u(JSON.stringify({ alg: 'RS256', kid: 'test-kid-1' }));
    const body = b64u(JSON.stringify(payload));
    const sig = b64u(crypto.sign('RSA-SHA256', Buffer.from(`${header}.${body}`, 'utf8'), privateKey));
    return `${header}.${body}.${sig}`;
  };
  const nowSec = Math.floor(Date.now() / 1000);
  const manager = new Station2SessionManager(process.cwd(), {
    STATION2_OWNER_EMAIL: 'matthewgordy5678@gmail.com',
    SESSION_SECRET: 'a'.repeat(40),
  });

  const validOwnerJwt = signJwt({
    iss: `https://securetoken.google.com/${projectId}`,
    aud: projectId,
    sub: 'owner-uid-001',
    email: 'matthewgordy5678@gmail.com',
    email_verified: true,
    iat: nowSec - 10,
    exp: nowSec + 3600,
  });
  const okSession = await manager.verifyFirebaseTokenAndCreateSession(validOwnerJwt, { 'test-kid-1': pubPem });
  assert.equal(okSession.ok, true);
  if (okSession.ok) {
    const verifiedSession = manager.verifySessionToken(okSession.sessionToken);
    assert.equal(verifiedSession.ok, true);
  }

  const unverifiedJwt = signJwt({
    iss: `https://securetoken.google.com/${projectId}`,
    aud: projectId,
    sub: 'spoof-uid',
    email: 'matthewgordy5678@gmail.com',
    email_verified: false,
    iat: nowSec - 10,
    exp: nowSec + 3600,
  });
  const badUnverified = await manager.verifyFirebaseTokenAndCreateSession(unverifiedJwt, { 'test-kid-1': pubPem });
  assert.equal(badUnverified.ok, false);

  const nonOwnerJwt = signJwt({
    iss: `https://securetoken.google.com/${projectId}`,
    aud: projectId,
    sub: 'other-uid',
    email: 'stranger@example.com',
    email_verified: true,
    iat: nowSec - 10,
    exp: nowSec + 3600,
  });
  const badNonOwner = await manager.verifyFirebaseTokenAndCreateSession(nonOwnerJwt, { 'test-kid-1': pubPem });
  assert.equal(badNonOwner.ok, false);

  // 2. End-to-end HTTP tests with COMMAND_CENTER_WRITE_TOKEN enabled
  const prevToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.COMMAND_CENTER_WRITE_TOKEN = 'test-strict-write-token-32bytes!!';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-auth-hardened-'));
  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // Test Case 1: Missing auth on protected write route -> 401
    const noAuthWrite = await fetch(`${baseUrl}/api/deploy/backup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'unauthorized test' }),
    });
    assert.equal(noAuthWrite.status, 401);

    // Test Case 2: Tampered wrong-token write -> 403
    const wrongTokenWrite = await fetch(`${baseUrl}/api/deploy/backup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer wrong-token-value',
      },
      body: JSON.stringify({ reason: 'wrong token test' }),
    });
    assert.equal(wrongTokenWrite.status, 403);

    // Test Case 3: Drive write route MUST NOT exempt writes when write protection is active (even with Google Bearer)
    const driveWithoutStationAuth = await fetch(`${baseUrl}/api/drive/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer google-oauth-token-only',
      },
      body: JSON.stringify({ filename: 'test.patch', content: 'diff', confirmedByUser: true }),
    });
    assert.equal(driveWithoutStationAuth.status, 401);

    // Test Case 4: Drive write with valid X-Blackwing-Write-Token passes Station 2 guard and reaches confirmedByUser validation
    const driveWithStationAuth = await fetch(`${baseUrl}/api/drive/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer google-oauth-token-only',
        'X-Blackwing-Write-Token': 'test-strict-write-token-32bytes!!',
      },
      body: JSON.stringify({ filename: 'test.patch', content: 'diff', confirmedByUser: false }),
    });
    assert.equal(driveWithStationAuth.status, 400);

    // Test Case 5: Authorized deployment preflight, full backup export, rollback ZIP, and 82+ API route verification
    const exportRes = await fetch(`${baseUrl}/api/deploy/backup/export`);
    assert.equal(exportRes.status, 200);
    const exportJson = (await exportRes.json()) as {
      secretsRedacted: boolean;
      checksumSha256: string;
      workspaceState: { blockers: unknown[] };
    };
    assert.equal(exportJson.secretsRedacted, true);
    assert.equal(exportJson.checksumSha256.length, 64);
    assert.ok(exportJson.workspaceState.blockers.length >= 12);

    const preflightRes = await fetch(`${baseUrl}/api/deploy/preflight`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-strict-write-token-32bytes!!',
      },
      body: JSON.stringify({}),
    });
    assert.equal(preflightRes.status, 200);
    const preflightJson = (await preflightRes.json()) as {
      ok: boolean;
      readyForOwnerApproval: boolean;
      autoPublished: boolean;
      backup: { backupId: string };
      downloadRollbackZipUrl: string;
    };
    assert.equal(preflightJson.ok, true);
    assert.equal(preflightJson.readyForOwnerApproval, true);
    assert.equal(preflightJson.autoPublished, false);

    const rbZipRes = await fetch(`${baseUrl}${preflightJson.downloadRollbackZipUrl}`);
    assert.equal(rbZipRes.status, 200);
    const rbZipBuf = Buffer.from(await rbZipRes.arrayBuffer());
    assert.equal(rbZipBuf.readUInt32LE(0), 0x04034b50);

    const routeAuditRes = await fetch(`${baseUrl}/api/deploy/verify-routes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-strict-write-token-32bytes!!',
      },
      body: JSON.stringify({}),
    });
    assert.equal(routeAuditRes.status, 200);
    const routeAuditJson = (await routeAuditRes.json()) as {
      ok: boolean;
      audit: { totalRoutes: number; driveWriteGuardVerified: boolean; protectedMutatingRoutes: number };
    };
    assert.equal(routeAuditJson.ok, true);
    assert.ok(routeAuditJson.audit.totalRoutes >= 82, `Expected >=82 routes, got ${routeAuditJson.audit.totalRoutes}`);
    assert.equal(routeAuditJson.audit.driveWriteGuardVerified, true);
    assert.ok(routeAuditJson.audit.protectedMutatingRoutes >= 30);

    // Test Case 6: Spoofed X-Forwarded-For bypass blocked even when write token is unset
    delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    const localApp = createCommandCenterApp(process.cwd(), tmpDir);
    const localServer = await new Promise<import('node:http').Server>((resolve) => {
      const s = localApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const lAddr = localServer.address();
      assert.ok(lAddr && typeof lAddr === 'object');
      const proxiedAttempt = await fetch(`http://127.0.0.1:${lAddr.port}/api/drive/upload`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '203.0.113.50',
          Authorization: 'Bearer google-oauth-token-only',
        },
        body: JSON.stringify({ filename: 'x.patch', content: 'diff', confirmedByUser: true }),
      });
      assert.equal(proxiedAttempt.status, 401);
    } finally {
      await new Promise<void>((resolve) => localServer.close(() => resolve()));
    }
  } finally {
    if (prevToken === undefined) {
      delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    } else {
      process.env.COMMAND_CENTER_WRITE_TOKEN = prevToken;
    }
    if (prevNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = prevNodeEnv;
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Owner-controlled collaborator RBAC enforces editor edits, blocks viewer writes, locks owner-only actions, and supports backup restore', async () => {
  const { Station2SessionManager } = await import('./firebaseAuthVerifier.ts');
  const { Station2CollaboratorStore } = await import('./collaboratorStore.ts');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-collab-rbac-'));
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevSessionSecret = process.env.SESSION_SECRET;
  const ownerWriteToken = 'owner-secret-token-for-rbac-test';
  const sessionSecret = 'rbac-test-session-secret-32-chars-minimum-123456';

  process.env.COMMAND_CENTER_WRITE_TOKEN = ownerWriteToken;
  process.env.NODE_ENV = 'production';
  process.env.SESSION_SECRET = sessionSecret;

  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = app.listen(0);
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Owner adds an Editor and a Viewer
    const addEditorRes = await fetch(`${baseUrl}/api/collaborators`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerWriteToken}`,
      },
      body: JSON.stringify({
        email: 'trusted.editor@example.com',
        displayName: 'Trusted Editor',
        role: 'editor',
        active: true,
        note: 'BO7 Map Team',
      }),
    });
    assert.equal(addEditorRes.status, 201);

    const addViewerRes = await fetch(`${baseUrl}/api/collaborators`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerWriteToken}`,
      },
      body: JSON.stringify({
        email: 'readonly.viewer@example.com',
        displayName: 'Readonly Viewer',
        role: 'viewer',
        active: true,
      }),
    });
    assert.equal(addViewerRes.status, 201);

    // Mint signed Station 2 sessions using the same SESSION_SECRET + collaborator store
    const collabStore = new Station2CollaboratorStore(tmpDir);
    const sessionMgr = new Station2SessionManager(process.cwd(), process.env, (email) =>
      collabStore.resolveRoleForEmail(email),
    );
    const nowSec = Math.floor(Date.now() / 1000);
    const editorSession = sessionMgr.issueSessionToken({
      uid: 'uid-editor-1',
      email: 'trusted.editor@example.com',
      emailVerified: true,
      isOwner: false,
      role: 'editor',
      issuedAt: nowSec,
      expiresAt: nowSec + 3600,
    });
    const viewerSession = sessionMgr.issueSessionToken({
      uid: 'uid-viewer-1',
      email: 'readonly.viewer@example.com',
      emailVerified: true,
      isOwner: false,
      role: 'viewer',
      issuedAt: nowSec,
      expiresAt: nowSec + 3600,
    });

    // 2. Editor sees ONLY their own collaborator grant (no cross-user email leakage)
    const editorSelfRes = await fetch(`${baseUrl}/api/collaborators`, {
      headers: { 'X-Station2-Session': editorSession.token },
    });
    assert.equal(editorSelfRes.status, 200);
    const editorSelfJson = (await editorSelfRes.json()) as {
      selfOnly: boolean;
      collaborators: Array<{ email: string }>;
    };
    assert.equal(editorSelfJson.selfOnly, true);
    assert.equal(editorSelfJson.collaborators.length, 1);
    assert.equal(editorSelfJson.collaborators[0].email, 'trusted.editor@example.com');

    // 3. Editor CAN update workspace blockers & post activity, but CANNOT flip owner security gates via PUT /api/state
    const initialStateRes = await fetch(`${baseUrl}/api/state`);
    const initialData = (await initialStateRes.json()) as { state: any };
    const editedState = structuredClone(initialData.state);
    editedState.blockers[0].notes = 'Updated by allowed collaborator editor';
    editedState.operatorGates[0].authorized = !initialData.state.operatorGates[0].authorized;

    const editorPutRes = await fetch(`${baseUrl}/api/state`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Station2-Session': editorSession.token,
      },
      body: JSON.stringify({ state: editedState }),
    });
    assert.equal(editorPutRes.status, 200);
    const savedByEditor = (await editorPutRes.json()) as { state: any };
    assert.equal(savedByEditor.state.blockers[0].notes, 'Updated by allowed collaborator editor');
    // Owner gate MUST remain unchanged when submitted by non-owner editor
    assert.equal(
      savedByEditor.state.operatorGates[0].authorized,
      initialData.state.operatorGates[0].authorized,
    );

    const editorActRes = await fetch(`${baseUrl}/api/activity`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Station2-Session': editorSession.token,
      },
      body: JSON.stringify({ summary: 'Editor updated Giant blocker triage notes' }),
    });
    assert.equal(editorActRes.status, 201);

    // 4. Editor is blocked (403) from Owner-only administrative/security routes
    const editorAddCollab = await fetch(`${baseUrl}/api/collaborators`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Station2-Session': editorSession.token,
      },
      body: JSON.stringify({ email: 'rogue@example.com', role: 'editor' }),
    });
    assert.equal(editorAddCollab.status, 403);

    const editorGateToggle = await fetch(`${baseUrl}/api/blackwing/approvals/gate-launch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Station2-Session': editorSession.token,
      },
      body: JSON.stringify({ authorized: true }),
    });
    assert.equal(editorGateToggle.status, 403);

    // 5. Viewer is strictly read-only (403 on PUT /api/state and POST /api/activity)
    const viewerPut = await fetch(`${baseUrl}/api/state`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Station2-Session': viewerSession.token,
      },
      body: JSON.stringify({ state: editedState }),
    });
    assert.equal(viewerPut.status, 403);

    const viewerAct = await fetch(`${baseUrl}/api/activity`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Station2-Session': viewerSession.token,
      },
      body: JSON.stringify({ summary: 'Viewer attempt' }),
    });
    assert.equal(viewerAct.status, 403);

    // 6. Owner revokes Editor -> existing session token is IMMEDIATELY invalidated (403)
    const revokeRes = await fetch(
      `${baseUrl}/api/collaborators/${encodeURIComponent('trusted.editor@example.com')}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerWriteToken}` },
      },
    );
    assert.equal(revokeRes.status, 200);

    const revokedAttempt = await fetch(`${baseUrl}/api/activity`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Station2-Session': editorSession.token,
      },
      body: JSON.stringify({ summary: 'Should be blocked after revoke' }),
    });
    assert.equal(revokedAttempt.status, 403);

    // 7. Owner full backup export -> restore roundtrip works cleanly with automatic safety snapshot
    const exportRes = await fetch(`${baseUrl}/api/deploy/backup/export`);
    assert.equal(exportRes.status, 200);
    const exportedBackup = (await exportRes.json()) as { workspaceState: any };
    exportedBackup.workspaceState.blockers[0].notes = 'Restored from verified Station 2 backup JSON';

    const restoreRes = await fetch(`${baseUrl}/api/deploy/backup/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerWriteToken}`,
      },
      body: JSON.stringify(exportedBackup),
    });
    assert.equal(restoreRes.status, 200);
    const restoredJson = (await restoreRes.json()) as {
      ok: boolean;
      restored: boolean;
      safetySnapshotId: string;
      state: any;
    };
    assert.equal(restoredJson.ok, true);
    assert.equal(restoredJson.restored, true);
    assert.ok(restoredJson.safetySnapshotId.startsWith('snap-'));
    assert.equal(restoredJson.state.blockers[0].notes, 'Restored from verified Station 2 backup JSON');
  } finally {
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevSessionSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSessionSecret;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Universal AI Mesh v2: Autopilot, PC Auto-Discovery, Real Verification, Parallel Locks, Emergency Stop & Rollback', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'blackwing-ai-mesh-'));
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  const ownerWriteToken = 'mesh-owner-secret-token-2026';
  process.env.COMMAND_CENTER_WRITE_TOKEN = ownerWriteToken;
  process.env.NODE_ENV = 'production';

  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${ownerWriteToken}`,
  };

  try {
    // 1. Snapshot lists 40+ local/cloud/coding/collective AIs
    const snapRes = await fetch(`${baseUrl}/api/ai-mesh/snapshot`);
    assert.equal(snapRes.status, 200);
    const snap = (await snapRes.json()) as any;
    assert.ok(snap.summary.totalAgents >= 40);
    assert.equal(snap.emergencyStopped, false);

    // 2. Rejects raw API keys and SSRF private IPs on custom AI registration
    const rawKeyRes = await fetch(`${baseUrl}/api/ai-mesh/agents`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Leaky AI',
        protocol: 'openai-compatible',
        apiBaseUrl: 'https://api.example.com/v1',
        apiKey: 'sk-forbidden-secret',
      }),
    });
    assert.equal(rawKeyRes.status, 400);

    const ssrfRes = await fetch(`${baseUrl}/api/ai-mesh/agents`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Metadata Probe',
        protocol: 'openai-compatible',
        apiBaseUrl: 'https://169.254.169.254/latest',
      }),
    });
    assert.equal(ssrfRes.status, 400);

    // 3. PC Bridge heartbeat auto-detects Ollama + CLI agent (port: 0) & auto-enrolls into Autopilot
    const hbRes = await fetch(`${baseUrl}/api/ai-mesh/heartbeat`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        hostname: 'BLACKWING-DEV-PC',
        engines: [
          {
            agentId: 'local-ollama',
            name: 'Ollama (Local PC)',
            protocol: 'ollama',
            port: 11434,
            online: true,
            models: ['qwen2.5-coder:14b'],
            defaultModel: 'qwen2.5-coder:14b',
          },
          {
            agentId: 'agent-claude-code',
            name: 'Claude Code CLI (PC Detected)',
            protocol: 'cli-detected',
            port: 0,
            online: true,
            models: ['claude'],
            defaultModel: 'claude',
          },
        ],
      }),
    });
    assert.equal(hbRes.status, 200);
    const hbJson = (await hbRes.json()) as any;
    assert.equal(hbJson.snapshot.bridgeOnline, true);
    assert.ok(hbJson.snapshot.autopilot.participantIds.includes('agent-claude-code'));

    // 4. Real verification honestly verifies PC-bridge agent & refuses to fake unconfigured cloud provider
    const verifyOllama = await fetch(`${baseUrl}/api/ai-mesh/agents/local-ollama/verify`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(verifyOllama.status, 200);
    const verifyOllamaJson = (await verifyOllama.json()) as any;
    assert.equal(verifyOllamaJson.ok, true);
    assert.equal(verifyOllamaJson.record.verified, true);
    assert.equal(verifyOllamaJson.record.method, 'pc_bridge_heartbeat');

    const verifyUnconfigured = await fetch(`${baseUrl}/api/ai-mesh/agents/cloud-xai/verify`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(verifyUnconfigured.status, 200);
    const verifyUnconfiguredJson = (await verifyUnconfigured.json()) as any;
    assert.equal(verifyUnconfiguredJson.ok, false);
    assert.equal(verifyUnconfiguredJson.record.verified, false);

    // 5. Parallel capability task assignment enforces File Locks & Single-Linker Lock cleanly
    const t1Res = await fetch(`${baseUrl}/api/ai-mesh/tasks`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: 'Verify BO7 Giant FastFile writer',
        requiredCapability: 'fastfile_binary',
        targetFiles: ['compiler_tools/ff_writer.py'],
        touchesLinker: true,
        linkedBlockerId: 'blk-01-native-world',
      }),
    });
    assert.equal(t1Res.status, 201);
    const t1Json = (await t1Res.json()) as any;
    assert.equal(t1Json.task.status, 'in_progress');
    assert.equal(t1Json.snapshot.summary.linkerLocked, true);
    assert.equal(t1Json.snapshot.summary.activeFileLocksCount, 1);

    // Second task touching same file/linker is safely queued without conflict
    const t2Res = await fetch(`${baseUrl}/api/ai-mesh/tasks`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: 'Second concurrent linker pass',
        requiredCapability: 'fastfile_binary',
        targetFiles: ['compiler_tools/ff_writer.py'],
        touchesLinker: true,
      }),
    });
    assert.equal(t2Res.status, 201);
    const t2Json = (await t2Res.json()) as any;
    assert.equal(t2Json.task.status, 'queued');
    assert.match(String(t2Json.task.conflictReason || ''), /lock/i);

    // Completing task 1 releases locks and automatically appends a note to blk-01-native-world
    const compRes = await fetch(`${baseUrl}/api/ai-mesh/tasks/${encodeURIComponent(t1Json.task.id)}/complete`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ summary: 'FastFile manifest contract verified.' }),
    });
    assert.equal(compRes.status, 200);
    const compJson = (await compRes.json()) as any;
    assert.equal(compJson.snapshot.summary.linkerLocked, false);
    assert.equal(compJson.snapshot.summary.activeFileLocksCount, 0);

    const stateRes = await fetch(`${baseUrl}/api/state`);
    const stateJson = (await stateRes.json()) as any;
    const blk01 = stateJson.state.blockers.find((b: any) => b.id === 'blk-01-native-world');
    assert.ok(String(blk01?.notes || '').includes('Verify BO7 Giant FastFile writer'));

    // 6. Autopilot start -> pause -> stop + individual agent pause + snapshot/rollback
    const snapCreateRes = await fetch(`${baseUrl}/api/ai-mesh/snapshots`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ reason: 'Pre-autopilot checkpoint' }),
    });
    assert.equal(snapCreateRes.status, 201);
    const snapCreateJson = (await snapCreateRes.json()) as any;
    const savedSnapId = snapCreateJson.snapshotRecord.id;

    const apStart = await fetch(`${baseUrl}/api/ai-mesh/autopilot/start`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        goal: 'Keep ChatGPT, Muse, Claude, Codex, and Ollama iterating on BO7 Giant',
        participantIds: ['local-ollama', 'bw-muse'],
        runFirstStepImmediately: true,
      }),
    });
    assert.equal(apStart.status, 200);
    const apStartJson = (await apStart.json()) as any;
    assert.ok(['running', 'waiting_for_pc'].includes(apStartJson.autopilot.status));

    const apPause = await fetch(`${baseUrl}/api/ai-mesh/autopilot/pause`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(apPause.status, 200);

    const apStop = await fetch(`${baseUrl}/api/ai-mesh/autopilot/stop`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(apStop.status, 200);

    // 7. Global Emergency Stop halts everything & blocks new tasks until cleared
    const estopOn = await fetch(`${baseUrl}/api/ai-mesh/emergency-stop`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ active: true, reason: 'Owner drill test' }),
    });
    assert.equal(estopOn.status, 200);
    const estopOnJson = (await estopOn.json()) as any;
    assert.equal(estopOnJson.snapshot.emergencyStopped, true);
    assert.ok(estopOnJson.snapshot.summary.unackedAlertsCount >= 1);

    const blockedTask = await fetch(`${baseUrl}/api/ai-mesh/tasks`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ title: 'Should be blocked during estop', requiredCapability: 'verification' }),
    });
    assert.equal(blockedTask.status, 400);

    const estopOff = await fetch(`${baseUrl}/api/ai-mesh/emergency-stop`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ active: false }),
    });
    assert.equal(estopOff.status, 200);

    // 8. Rollback to checkpoint succeeds and downloadable PC bridge script serves Python source
    const rbRes = await fetch(`${baseUrl}/api/ai-mesh/rollback/${encodeURIComponent(savedSnapId)}`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(rbRes.status, 200);

    const scriptRes = await fetch(`${baseUrl}/api/ai-mesh/bridge-script`);
    assert.equal(scriptRes.status, 200);
    const scriptText = await scriptRes.text();
    assert.ok(scriptText.includes('probe_local_cli_agents'));
    assert.ok(scriptText.includes('x-blackwing-write-token'));
  } finally {
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('53. Optional external API keys, Nexus/local-first statuses, $0 lock & raw-key rejection in Owner Provider Settings', async () => {
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevOpenAi = process.env.OPENAI_API_KEY;
  process.env.COMMAND_CENTER_WRITE_TOKEN = 'test-owner-provider-token';
  process.env.NODE_ENV = 'production';
  delete process.env.OPENAI_API_KEY;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-s2-optkeys-'));
  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;
  const ownerHeaders = {
    'Content-Type': 'application/json',
    'x-blackwing-write-token': 'test-owner-provider-token',
  };

  try {
    // 1. Station 2 runs with zero external API keys and exposes honest policy & provider rows
    const provRes = await fetch(`${baseUrl}/api/ai-mesh/owner-provider-settings`);
    assert.equal(provRes.status, 200);
    const provJson = (await provRes.json()) as any;
    assert.equal(provJson.allExternalApiKeysOptional, true);
    assert.equal(provJson.paidFallbackDisabled, true);
    assert.equal(provJson.autoBillingDisabled, true);
    assert.equal(provJson.additionalSpendUsd, 0);
    assert.equal(provJson.nexusAndLocalPriorityFirst, true);

    const openAiRow = provJson.providers.find((p: any) => p.agentId === 'cloud-openai');
    assert.ok(openAiRow);
    assert.equal(openAiRow.billingTier, 'cloud_paid_optional');
    assert.equal(openAiRow.connectionStatus, 'awaiting_credentials');
    assert.equal(openAiRow.enabled, false);

    const museRow = provJson.providers.find((p: any) => p.agentId === 'bw-muse');
    assert.ok(museRow);
    assert.equal(museRow.billingTier, 'bridge_local_free');
    assert.equal(museRow.requiresApiKey, false);
    assert.ok(['connected', 'disconnected'].includes(museRow.connectionStatus));

    // 2. Snapshot summary exposes honest connected / disconnected / awaitingCredentials counts
    const snapRes = await fetch(`${baseUrl}/api/ai-mesh/snapshot`);
    assert.equal(snapRes.status, 200);
    const snapJson = (await snapRes.json()) as any;
    assert.equal(snapJson.policy.allExternalApiKeysOptional, true);
    assert.equal(
      snapJson.summary.connectedCount +
        snapJson.summary.disconnectedCount +
        snapJson.summary.awaitingCredentialsCount,
      snapJson.summary.totalAgents,
    );
    // Default autopilot loop starts with Nexus & local workers (bw-codex, bw-muse, agent-claude-code, bw-anti, agent-kilo, local-ollama)
    assert.equal(snapJson.autopilot.participantIds[0], 'bw-codex');
    assert.ok(snapJson.autopilot.participantIds.includes('bw-muse'));
    assert.ok(snapJson.autopilot.participantIds.includes('local-ollama'));

    // 3. Unauthenticated PATCH to owner-provider-settings is rejected (401/403)
    const unauthPatch = await fetch(`${baseUrl}/api/ai-mesh/owner-provider-settings/cloud-groq`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    });
    assert.ok(unauthPatch.status === 401 || unauthPatch.status === 403);

    // 4. Raw browser API keys are strictly rejected with HTTP 400 (keys stay server-side only)
    const rawKeyPatch = await fetch(`${baseUrl}/api/ai-mesh/owner-provider-settings/cloud-groq`, {
      method: 'PATCH',
      headers: ownerHeaders,
      body: JSON.stringify({ enabled: true, apiKey: 'sk-should-never-be-accepted' }),
    });
    assert.equal(rawKeyPatch.status, 400);

    // 5. Valid Owner non-secret policy toggle succeeds
    const validPatch = await fetch(`${baseUrl}/api/ai-mesh/owner-provider-settings/cloud-groq`, {
      method: 'PATCH',
      headers: ownerHeaders,
      body: JSON.stringify({ enabled: false, freeTierOnly: true }),
    });
    assert.equal(validPatch.status, 200);
    const validPatchJson = (await validPatch.json()) as any;
    assert.equal(validPatchJson.ok, true);
    const groqRow = validPatchJson.settings.providers.find((p: any) => p.agentId === 'cloud-groq');
    assert.equal(groqRow.enabled, false);
  } finally {
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevOpenAi === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevOpenAi;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('54. Station 2 Safe Auto-Upgrades create pre-upgrade backup, enforce preflight, never auto-publish, and auto-rollback on failure', async () => {
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.COMMAND_CENTER_WRITE_TOKEN = 'test-auto-upgrade-token';
  process.env.NODE_ENV = 'production';

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-s2-autoupgrade-'));
  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;
  const ownerHeaders = {
    'Content-Type': 'application/json',
    'x-blackwing-write-token': 'test-auto-upgrade-token',
  };

  try {
    // 1. Check initial auto-upgrade policy exposed in /api/deploy/status
    const statusRes = await fetch(`${baseUrl}/api/deploy/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as any;
    assert.equal(statusJson.autoUpgradePolicy.enabled, true);
    assert.equal(statusJson.autoUpgradePolicy.autoBackupBeforeUpgrade, true);
    assert.equal(statusJson.autoUpgradePolicy.autoRollbackOnFailure, true);
    assert.equal(statusJson.autoUpgradePolicy.requireOwnerApprovalForHostedDeploy, true);
    const initialVersion = statusJson.localVersion;

    // 2. Update auto-upgrade policy requires Owner auth
    const unauthPol = await fetch(`${baseUrl}/api/station2/upgrades/auto-policy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checkIntervalMinutes: 30 }),
    });
    assert.ok(unauthPol.status === 401 || unauthPol.status === 403);

    const polRes = await fetch(`${baseUrl}/api/station2/upgrades/auto-policy`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ enabled: true, checkIntervalMinutes: 30 }),
    });
    assert.equal(polRes.status, 200);
    const polJson = (await polRes.json()) as any;
    assert.equal(polJson.upgrades.autoUpgradePolicy.checkIntervalMinutes, 30);

    // 3. Queue an upgrade module and simulate preflight failure -> must block & NOT bump version
    const q1Res = await fetch(`${baseUrl}/api/station2/upgrades/queue`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'Mustafar lighting shader preset',
        contributor: 'Codex',
        summary: 'Validated lighting JSON preset for Mustafar arena.',
        incrementalModules: ['maps/mustafar_lighting.json'],
      }),
    });
    assert.equal(q1Res.status, 201);

    const failRunRes = await fetch(`${baseUrl}/api/station2/upgrades/auto-run`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ simulatePreflightFailure: true }),
    });
    assert.equal(failRunRes.status, 409);
    const failRunJson = (await failRunRes.json()) as any;
    assert.equal(failRunJson.ok, false);
    assert.equal(failRunJson.rolledBack, true);
    assert.equal(failRunJson.state.currentVersion, initialVersion);
    assert.equal(failRunJson.autoPublishedToHosted, false);

    // 4. Run clean safe auto-upgrade cycle -> creates backup, bumps local version, keeps hosted deploy owner-gated
    const okRunRes = await fetch(`${baseUrl}/api/station2/upgrades/auto-run`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(okRunRes.status, 200);
    const okRunJson = (await okRunRes.json()) as any;
    assert.equal(okRunJson.ok, true);
    assert.ok(okRunJson.backup?.backupId);
    assert.notEqual(okRunJson.state.currentVersion, initialVersion);
    assert.equal(okRunJson.state.autoUpgradePolicy.pendingUpgrades.length, 0);
    assert.equal(okRunJson.autoPublishedToHosted, false);
  } finally {
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('55. Acceptance: Event-driven Autopilot, challenge-response verification, task checkpoint/handoff/recovery, and unified command dispatch', async () => {
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-accept-55-'));
  process.env.COMMAND_CENTER_WRITE_TOKEN = 'accept-55-secret';
  process.env.NODE_ENV = 'test';

  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;
  const ownerHeaders = {
    'Content-Type': 'application/json',
    'x-blackwing-write-token': 'accept-55-secret',
  };

  try {
    // 1. Unauthenticated write is strictly rejected (permission enforcement)
    const unauthCmd = await fetch(`${baseUrl}/api/ai-mesh/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'Audit Nacht navmesh', targetScope: 'all_authorized' }),
    });
    assert.equal(unauthCmd.status, 401);

    // 2. Real authenticated challenge-response verification never fakes a disconnected cloud agent
    const verifyRes = await fetch(`${baseUrl}/api/ai-mesh/agents/cloud-openai/verify`, {
      method: 'POST',
      headers: ownerHeaders,
    });
    assert.equal(verifyRes.status, 200);
    const verifyJson = (await verifyRes.json()) as any;
    assert.equal(verifyJson.ok, false);
    assert.equal(verifyJson.record.verified, false);
    assert.ok(verifyJson.record.challengeNonce?.startsWith('BW-CHALLENGE-'));
    assert.equal(verifyJson.snapshot.spendingProtection.additionalAiSpendUsd, 0);
    assert.equal(verifyJson.snapshot.spendingProtection.paidFallbackDisabled, true);

    // 3. Unified Command Box dispatches authenticated command and queues for bridge agents
    const cmdRes = await fetch(`${baseUrl}/api/ai-mesh/command`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        command: 'Audit Nacht der Untoten BO7 navmesh blockers and prepare compact handoff.',
        targetScope: 'nexus_local',
      }),
    });
    assert.equal(cmdRes.status, 200);
    const cmdJson = (await cmdRes.json()) as any;
    assert.equal(cmdJson.ok, true);
    assert.ok(cmdJson.commandMessage?.id);
    assert.ok(cmdJson.replies.length + cmdJson.queuedAgentIds.length > 0);

    // 4. Auto-prioritize blockers -> assign -> checkpoint -> pause assigned agent -> automatic recovery handoff -> complete
    const prioRes = await fetch(`${baseUrl}/api/ai-mesh/tasks/prioritize-blockers`, {
      method: 'POST',
      headers: ownerHeaders,
    });
    assert.equal(prioRes.status, 200);
    const prioJson = (await prioRes.json()) as any;
    assert.equal(prioJson.ok, true);
    assert.ok(prioJson.created.length >= 1);

    const activeTask = prioJson.created.find((t: any) => t.status === 'in_progress') ?? prioJson.created[0];
    const originalAgentId = activeTask.assignedAgentId;
    assert.ok(originalAgentId);

    // Checkpoint unfinished work & track task budget
    const cpRes = await fetch(`${baseUrl}/api/ai-mesh/tasks/${encodeURIComponent(activeTask.id)}/checkpoint`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        progressNote: 'Parsed 82% of Nacht BSP brush faces offline.',
        nextStep: 'Validate BO7 navmesh traversal links.',
      }),
    });
    assert.equal(cpRes.status, 200);
    const cpJson = (await cpRes.json()) as any;
    assert.equal(cpJson.ok, true);
    assert.ok(cpJson.task.checkpoint?.savedAt);
    assert.ok(cpJson.task.budget?.messagesUsed >= 1);

    // Pause assigned agent to simulate interruption/limit, then trigger automatic recovery
    const pauseRes = await fetch(`${baseUrl}/api/ai-mesh/agents/${encodeURIComponent(originalAgentId)}/pause`, {
      method: 'PATCH',
      headers: ownerHeaders,
      body: JSON.stringify({ paused: true }),
    });
    assert.equal(pauseRes.status, 200);

    const recRes = await fetch(`${baseUrl}/api/ai-mesh/tasks/recover`, {
      method: 'POST',
      headers: ownerHeaders,
    });
    assert.equal(recRes.status, 200);
    const recJson = (await recRes.json()) as any;
    assert.equal(recJson.ok, true);
    assert.ok(recJson.recoveredCount >= 1);
    const recoveredTask = recJson.recovered.find((t: any) => t.id === activeTask.id);
    assert.ok(recoveredTask);
    assert.notEqual(recoveredTask.assignedAgentId, originalAgentId);
    assert.ok(recoveredTask.handoffCount >= 1);

    // Complete task and verify auto-advance / clean persistence
    const doneRes = await fetch(`${baseUrl}/api/ai-mesh/tasks/${encodeURIComponent(activeTask.id)}/complete`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ summary: 'Offline validation pass completed.' }),
    });
    assert.equal(doneRes.status, 200);
    const doneJson = (await doneRes.json()) as any;
    assert.equal(doneJson.ok, true);
    assert.equal(doneJson.task.status, 'completed');
  } finally {
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('56. Acceptance: Shared AI Knowledge Base, Compact Handoffs, Remote PC Bridge Allowlist, and Auto-Repair Rollback', async () => {
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-accept-56-'));
  process.env.COMMAND_CENTER_WRITE_TOKEN = 'accept-56-secret';
  process.env.NODE_ENV = 'test';

  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;
  const ownerHeaders = {
    'Content-Type': 'application/json',
    'x-blackwing-write-token': 'accept-56-secret',
  };

  try {
    // 1. Import authorized development report with verified finding + failed hypothesis
    const impRes = await fetch(`${baseUrl}/api/command-center/knowledge/import`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'BO7 Nacht Navmesh & Linker Audit',
        format: 'report',
        content: [
          'Verified: Nacht static clip brushes passed offline bounds verification.',
          'Failed Hypothesis: Copying raw WaW pathnodes directly crashes native navmesh loader.',
          'Compiler Contract: Rule 001 strictly forbids modifying stock retail FastFiles.',
        ].join('\n'),
        linkedMapIds: ['nacht'],
      }),
    });
    assert.equal(impRes.status, 201);
    const impJson = (await impRes.json()) as any;
    assert.equal(impJson.ok, true);
    assert.ok(impJson.importedEntries.length >= 2);

    // 2. Generate compact token-saving handoff
    const hoRes = await fetch(`${baseUrl}/api/command-center/knowledge/handoff`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        taskTitle: 'Rebuild Nacht navmesh traversal serializer',
        targetAgentId: 'codex',
        mapId: 'nacht',
      }),
    });
    assert.equal(hoRes.status, 201);
    const hoJson = (await hoRes.json()) as any;
    assert.equal(hoJson.ok, true);
    assert.ok(hoJson.brief.compactPromptText.includes('DO_NOT_REPEAT'));
    assert.ok(hoJson.brief.estimatedTokens > 0);

    // 3. Remote PC Command Center: honest awaiting state -> real outbound telemetry -> strict allowlist enforcement
    const pcInitRes = await fetch(`${baseUrl}/api/command-center/pc`);
    const pcInitJson = (await pcInitRes.json()) as any;
    assert.equal(pcInitJson.pc.connected, false);
    assert.equal(pcInitJson.pc.hardware, null);

    const pcPushRes = await fetch(`${baseUrl}/api/command-center/pc/telemetry`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        bridgeHost: 'MATTHEW-RTX3060-PC',
        bridgeVersion: '2.4.0-pc-bridge',
        platform: 'Windows-11',
        hardware: {
          cpuPercent: 34,
          ramUsedGb: 18.2,
          ramTotalGb: 48,
          gpuName: 'NVIDIA GeForce RTX 3060',
          gpuPercent: 22,
          vramUsedGb: 3.1,
          vramTotalGb: 12,
          cpuTempC: 58,
          gpuTempC: 54,
          disks: [{ mount: 'C:\\', usedGb: 410, totalGb: 1000, freeGb: 590 }],
        },
        activeDevTasks: [{ id: 'pc-task-1', title: 'BO7 Compiler Tests', agentId: 'codex', status: 'running' }],
      }),
    });
    assert.equal(pcPushRes.status, 200);
    const pcPushJson = (await pcPushRes.json()) as any;
    assert.equal(pcPushJson.pc.connected, true);
    assert.equal(pcPushJson.pc.hardware.gpuName, 'NVIDIA GeForce RTX 3060');

    // Arbitrary shell command MUST be rejected
    const badCmdRes = await fetch(`${baseUrl}/api/command-center/pc/commands`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ commandKey: 'rm -rf /' }),
    });
    assert.equal(badCmdRes.status, 400);

    // Allowlisted command succeeds and is polled by outbound PC bridge
    const goodCmdRes = await fetch(`${baseUrl}/api/command-center/pc/commands`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ commandKey: 'git_status' }),
    });
    assert.equal(goodCmdRes.status, 201);
    const pendingRes = await fetch(`${baseUrl}/api/command-center/pc/commands/pending`, { headers: ownerHeaders });
    const pendingJson = (await pendingRes.json()) as any;
    assert.equal(pendingJson.commands.length, 1);
    assert.equal(pendingJson.commands[0].commandKey, 'git_status');

    // Downloadable Python bridge uses shell=False
    const scriptRes = await fetch(`${baseUrl}/api/command-center/pc/bridge-script`);
    assert.equal(scriptRes.status, 200);
    const scriptText = await scriptRes.text();
    assert.ok(scriptText.includes('shell=False'));

    // 4. Auto Build Repair: detect -> reject validation-weakening patch -> enforce independent reviewer -> auto-rollback on failed regression
    const detRes = await fetch(`${baseUrl}/api/command-center/repair/detect`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'TypeScript build error in navmesh parser',
        source: 'typescript',
        errorLog: 'compiler_tools/navmeshScrPartsParser.ts(42,10): error TS2345: Argument of type string is not assignable.',
      }),
    });
    assert.equal(detRes.status, 201);
    const detJson = (await detRes.json()) as any;
    const repairId = detJson.job.id;
    assert.ok(detJson.job.backupSnapshotId);

    // Reject weakening validation
    const weakRes = await fetch(`${baseUrl}/api/command-center/repair/${encodeURIComponent(repairId)}/propose`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        agentId: 'muse',
        proposedFixSummary: 'Add test.skip to bypass failing navmesh test',
      }),
    });
    assert.equal(weakRes.status, 400);

    // Submit valid repair proposal
    const propRes = await fetch(`${baseUrl}/api/command-center/repair/${encodeURIComponent(repairId)}/propose`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        agentId: 'muse',
        proposedFixSummary: 'Narrow parsed token type before passing to navmesh serializer.',
      }),
    });
    assert.equal(propRes.status, 200);

    // Self-review must be rejected
    const selfRevRes = await fetch(`${baseUrl}/api/command-center/repair/${encodeURIComponent(repairId)}/review`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        reviewerAgentId: 'muse',
        approved: true,
        reviewNotes: 'LGTM',
        regressionPassed: true,
      }),
    });
    assert.equal(selfRevRes.status, 400);

    // Independent peer review with failed regression triggers automatic rollback!
    const rbRes = await fetch(`${baseUrl}/api/command-center/repair/${encodeURIComponent(repairId)}/review`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        reviewerAgentId: 'claude',
        approved: true,
        reviewNotes: 'Code looks clean, running regression suite.',
        regressionPassed: false,
        regressionOutput: '1 regression test failed in test_bo7_compiler.py',
      }),
    });
    assert.equal(rbRes.status, 200);
    const rbJson = (await rbRes.json()) as any;
    assert.equal(rbJson.job.status, 'rolled_back');
    assert.equal(rbJson.job.rollbackTriggered, true);
  } finally {
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('57. Acceptance: 12-Map Readiness (7 Zombies + 5 Extinction), Scoped Approvals + Emergency Stop, Hub Sync, and Completion Forecasting', async () => {
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-accept-57-'));
  process.env.COMMAND_CENTER_WRITE_TOKEN = 'accept-57-secret';
  process.env.NODE_ENV = 'test';

  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;
  const ownerHeaders = {
    'Content-Type': 'application/json',
    'x-blackwing-write-token': 'accept-57-secret',
  };

  try {
    // 1. Verify all 12 maps (7 Zombies + 5 Ghosts Extinction) and 8 subsystems each
    const mapsRes = await fetch(`${baseUrl}/api/command-center/maps`);
    assert.equal(mapsRes.status, 200);
    const mapsJson = (await mapsRes.json()) as any;
    assert.equal(mapsJson.totalMaps, 12);
    assert.equal(mapsJson.zombiesCount, 7);
    assert.equal(mapsJson.extinctionCount, 5);
    const expectedIds = [
      'nacht', 'giant', 'kino', 'origins', 'mustafar', 'asylum', 'temple',
      'point_of_contact', 'nightfall', 'mayday', 'awakening', 'exodus',
    ];
    for (const id of expectedIds) {
      const m = mapsJson.maps.find((x: any) => x.id === id);
      assert.ok(m, `Missing map ${id}`);
      assert.equal(Object.keys(m.subsystems).length, 8);
      assert.equal(m.liveGameplayStatus, 'unverified_offline_only');
    }

    // Offline update cannot fake liveGameplayVerified=true without explicitOwnerLiveTest
    const fakeLiveRes = await fetch(`${baseUrl}/api/command-center/maps/nacht/subsystems/geometry`, {
      method: 'PATCH',
      headers: ownerHeaders,
      body: JSON.stringify({ offlineStatus: 'offline_validated', offlineProgress: 100, liveGameplayVerified: true }),
    });
    assert.equal(fakeLiveRes.status, 400);

    // 2. Hub Sync updates offline map readiness + knowledge base cleanly while preserving liveGameplayStatus
    const syncRes = await fetch(`${baseUrl}/api/command-center/hub-sync/report`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'Nacht Geometry Offline Pass',
        sourceAgent: 'codex',
        summary: 'Validated 100% of Nacht BSP faces offline.',
        testEvidence: 'python3 -m unittest test_bo7_compiler.py -> OK',
        mapUpdates: [
          {
            mapId: 'nacht',
            subsystem: 'geometry',
            offlineStatus: 'offline_validated',
            offlineProgress: 100,
            evidenceNote: 'Offline BSP geometry CRC check passed.',
          },
        ],
      }),
    });
    assert.equal(syncRes.status, 201);
    const syncJson = (await syncRes.json()) as any;
    assert.equal(syncJson.mapsUpdated, 1);
    assert.equal(syncJson.hubSync.isDashboardStale, false);

    const nachtRes = await fetch(`${baseUrl}/api/command-center/maps/nacht`);
    const nachtJson = (await nachtRes.json()) as any;
    assert.equal(nachtJson.map.subsystems.geometry.offlineProgress, 100);
    assert.equal(nachtJson.map.subsystems.geometry.liveGameplayVerified, false);

    // 3. Owner Approval Center: time-limited offline scoped auto-approval NEVER auto-approves public deployment / installs / live launches
    const leaseRes = await fetch(`${baseUrl}/api/command-center/approvals/scoped-lease`, {
      method: 'PATCH',
      headers: ownerHeaders,
      body: JSON.stringify({
        enabled: true,
        durationMinutes: 60,
        allowedOfflineScopes: ['offline_validation'],
        maxTasksPerLease: 5,
      }),
    });
    assert.equal(leaseRes.status, 200);

    const offlineApprRes = await fetch(`${baseUrl}/api/command-center/approvals`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'Run offline navmesh checksum check',
        category: 'offline_task',
        summary: 'Read-only offline validation of Nacht navmesh export.',
        permits: ['Run offline Python validator'],
        offlineScopeTag: 'offline_validation',
      }),
    });
    assert.equal(offlineApprRes.status, 201);
    const offlineApprJson = (await offlineApprRes.json()) as any;
    assert.equal(offlineApprJson.approval.status, 'auto_approved_scoped');

    const deployApprRes = await fetch(`${baseUrl}/api/command-center/approvals`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'Deploy Station 2 publicly',
        category: 'public_deployment',
        summary: 'Publish hosted build to public production URL.',
        permits: ['Publish build artifacts'],
        offlineScopeTag: 'offline_validation',
      }),
    });
    assert.equal(deployApprRes.status, 201);
    const deployApprJson = (await deployApprRes.json()) as any;
    assert.equal(deployApprJson.approval.requiresExplicitOwnerApproval, true);
    assert.equal(deployApprJson.approval.status, 'pending');

    // 4. Emergency Stop immediately revokes pending approvals & disables scoped auto-approval, then Clear restores operations
    const estopRes = await fetch(`${baseUrl}/api/ai-mesh/emergency-stop`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ active: true, reason: 'Acceptance test emergency halt' }),
    });
    assert.equal(estopRes.status, 200);
    const estopJson = (await estopRes.json()) as any;
    assert.equal(estopJson.emergencyStopped, true);
    assert.equal(estopJson.approvals.scopedAutoApproval.enabled, false);
    assert.equal(estopJson.approvals.pendingCount, 0);

    const clearRes = await fetch(`${baseUrl}/api/ai-mesh/emergency-stop`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ active: false }),
    });
    assert.equal(clearRes.status, 200);
    const clearJson = (await clearRes.json()) as any;
    assert.equal(clearJson.emergencyStopped, false);

    // 5. Completion Forecasting returns measured metrics and explicit UNCERTAIN RESEARCH ESTIMATE labels
    const fcRes = await fetch(`${baseUrl}/api/command-center/forecast`);
    assert.equal(fcRes.status, 200);
    const fcJson = (await fcRes.json()) as any;
    assert.equal(fcJson.ok, true);
    assert.equal(fcJson.forecast.totalMapsCount, 12);
    assert.equal(fcJson.forecast.liveVerifiedMapsCount, 0);
    assert.ok(fcJson.forecast.milestones.some((m: any) => m.basis === 'uncertain_research_estimate'));
    assert.ok(fcJson.forecast.milestones.some((m: any) => m.basis === 'measured_progress'));
  } finally {
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('58. Production Acceptance: ChatGPT External Integration (OpenAPI 3.1, Scoped Bearer Tokens, Nonce Receipts, Privilege Rejection & Revocation)', async () => {
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-prod-58-'));
  process.env.COMMAND_CENTER_WRITE_TOKEN = 'prod-58-owner-secret';
  process.env.NODE_ENV = 'test';

  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;
  const ownerHeaders = {
    'Content-Type': 'application/json',
    'x-blackwing-write-token': 'prod-58-owner-secret',
  };

  try {
    // 1. Live OpenAPI 3.1 schema exposes all ChatGPT external integration endpoints
    const schemaRes = await fetch(`${baseUrl}/api/external/chatgpt/openapi.json`);
    assert.equal(schemaRes.status, 200);
    const schema = (await schemaRes.json()) as any;
    assert.equal(schema.openapi, '3.1.0');
    assert.ok(schema.paths['/api/external/chatgpt/progress']);
    assert.ok(schema.paths['/api/external/chatgpt/messages']);
    assert.ok(schema.paths['/api/external/chatgpt/tasks']);

    // 2. Unauthenticated call to external ChatGPT endpoints is rejected (401)
    const unauthProg = await fetch(`${baseUrl}/api/external/chatgpt/progress`);
    assert.equal(unauthProg.status, 401);

    // 3. Owner generates a scoped ChatGPT Bearer token; raw token is NEVER persisted on disk
    const tokRes = await fetch(`${baseUrl}/api/production/integrations/tokens`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        label: 'ChatGPT Prod Test',
        provider: 'chatgpt',
        scopes: ['read:progress', 'write:messages', 'submit:tasks'],
      }),
    });
    assert.equal(tokRes.status, 201);
    const tokJson = (await tokRes.json()) as any;
    assert.ok(tokJson.plainTokenOnce.startsWith('bw_ext_'));
    const rawToken: string = tokJson.plainTokenOnce;
    const tokenId: string = tokJson.token.id;

    // Verify raw token does NOT exist in production-integration-state.json (SHA-256 hash only)
    const diskText = fs.readFileSync(path.join(tmpDir, 'production-integration-state.json'), 'utf8');
    assert.equal(diskText.includes(rawToken), false);

    const cgHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${rawToken}`,
    };

    // 4. ChatGPT reads real progress snapshot with $0 spending policy
    const progRes = await fetch(`${baseUrl}/api/external/chatgpt/progress`, { headers: cgHeaders });
    assert.equal(progRes.status, 200);
    const progJson = (await progRes.json()) as any;
    assert.equal(progJson.ok, true);
    assert.equal(progJson.spendingProtection.additionalAiSpendUsd, 0);
    assert.equal(progJson.spendingProtection.paidFallbackDisabled, true);
    assert.equal(progJson.mapsSummary.length, 12);

    // 5. ChatGPT sends authenticated message with challenge nonce and receives persisted messageId
    const nonce = 'CGPT-PROD-58-NONCE';
    const msgRes = await fetch(`${baseUrl}/api/external/chatgpt/messages`, {
      method: 'POST',
      headers: cgHeaders,
      body: JSON.stringify({
        roomId: 'general-collective',
        toAgentIds: ['bw-codex', 'bw-muse'],
        content: 'ChatGPT production integration check: verify BO7 offline navmesh tests.',
        challengeNonce: nonce,
      }),
    });
    assert.equal(msgRes.status, 201);
    const msgJson = (await msgRes.json()) as any;
    assert.ok(typeof msgJson.messageId === 'string' && msgJson.messageId.startsWith('mesh-'));
    assert.equal(msgJson.challengeNonceEcho, nonce);

    // 6. ChatGPT submits authorized offline engineering task; privileged deploy/install task is blocked (403)
    const taskRes = await fetch(`${baseUrl}/api/external/chatgpt/tasks`, {
      method: 'POST',
      headers: cgHeaders,
      body: JSON.stringify({
        title: 'Audit Nacht offline texture manifest hashes',
        description: 'Verify offline CRC entries against BW-IAF/1 contract.',
        requiredCapability: 'verification',
      }),
    });
    assert.equal(taskRes.status, 201);
    const taskJson = (await taskRes.json()) as any;
    assert.ok(taskJson.taskId);

    const blockedTaskRes = await fetch(`${baseUrl}/api/external/chatgpt/tasks`, {
      method: 'POST',
      headers: cgHeaders,
      body: JSON.stringify({
        title: 'Deploy public release and install driver on PC',
        description: 'Should be blocked for external tokens.',
      }),
    });
    assert.equal(blockedTaskRes.status, 403);

    // 7. Scoped ChatGPT token is STRICTLY REJECTED on Owner-only routes (401/403)
    const ownerRouteTry = await fetch(`${baseUrl}/api/command-center/approvals/scoped-lease`, {
      method: 'PATCH',
      headers: cgHeaders,
      body: JSON.stringify({ enabled: true, durationMinutes: 60 }),
    });
    assert.ok(ownerRouteTry.status === 401 || ownerRouteTry.status === 403);

    // 8. Revoking token immediately blocks further ChatGPT calls (401)
    const revRes = await fetch(`${baseUrl}/api/production/integrations/tokens/${tokenId}`, {
      method: 'DELETE',
      headers: ownerHeaders,
    });
    assert.equal(revRes.status, 200);

    const afterRevoke = await fetch(`${baseUrl}/api/external/chatgpt/progress`, { headers: cgHeaders });
    assert.equal(afterRevoke.status, 401);
  } finally {
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('59. Production Acceptance: PC/Nexus Auto-Restart Sync Scripts, Deduplicated Report/Blocker Bundle Import & Full Server Restart Recovery', async () => {
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-prod-59-'));
  process.env.COMMAND_CENTER_WRITE_TOKEN = 'prod-59-owner-secret';
  process.env.NODE_ENV = 'test';

  const ownerHeaders = {
    'Content-Type': 'application/json',
    'x-blackwing-write-token': 'prod-59-owner-secret',
  };

  let app1 = createCommandCenterApp(process.cwd(), tmpDir);
  let server1 = app1.listen(0);
  await new Promise<void>((resolve) => server1.once('listening', resolve));
  const port1 = (server1.address() as { port: number }).port;
  const baseUrl1 = `http://127.0.0.1:${port1}`;

  let server2: ReturnType<typeof app1.listen> | null = null;
  try {
    // 1. Verify downloadable outbound PC + Nexus sync daemon & Windows ONLOGON auto-start installer
    const pyRes = await fetch(`${baseUrl1}/api/production/pc-nexus-agent.py`);
    assert.equal(pyRes.status, 200);
    const pyScript = await pyRes.text();
    assert.ok(pyScript.includes('shell=False'));
    assert.ok(pyScript.includes('flush_offline_spool'));
    assert.ok(pyScript.includes('enqueue_offline'));
    assert.ok(pyScript.includes('BLACKWING_WRITE_TOKEN'));

    const batRes = await fetch(`${baseUrl1}/api/production/install-pc-agent.bat`);
    assert.equal(batRes.status, 200);
    const batScript = await batRes.text();
    assert.ok(batScript.includes('schtasks'));
    assert.ok(batScript.includes('ONLOGON'));

    // 2. Import latest development reports, tasks & map offline updates with SHA-256 deduplication
    const bundlePayload = {
      sourceHost: 'MATTHEW-RTX3060-PC',
      reports: [
        {
          title: 'BO7 Native Navmesh Offline Verification',
          sourceAgent: 'bw-codex',
          summary: 'Verified offline navmesh polygon bounds for Nacht and Giant.',
          testEvidence: 'python3 -m unittest test_bo7_compiler.py -> 36 OK',
        },
      ],
      tasks: [
        {
          title: 'Cross-check Origins offline script hooks',
          description: 'Offline static check only.',
          requiredCapability: 'verification',
        },
      ],
      mapUpdates: [
        {
          mapId: 'giant',
          subsystem: 'navigation',
          offlineStatus: 'offline_validated',
          offlineProgress: 90,
          evidenceNote: 'Offline navmesh polygon integrity verified from PC sync.',
        },
      ],
    };

    const imp1 = await fetch(`${baseUrl1}/api/production/sync/import-bundle`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify(bundlePayload),
    });
    assert.equal(imp1.status, 201);
    const imp1Json = (await imp1.json()) as any;
    assert.equal(imp1Json.alreadyImported, false);
    assert.equal(imp1Json.receipt.reportsImported, 1);
    assert.equal(imp1Json.receipt.tasksImported, 1);
    assert.equal(imp1Json.receipt.mapsUpdated, 1);

    // Repeating identical bundle MUST deduplicate cleanly without duplicating records
    const imp2 = await fetch(`${baseUrl1}/api/production/sync/import-bundle`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify(bundlePayload),
    });
    assert.equal(imp2.status, 200);
    const imp2Json = (await imp2.json()) as any;
    assert.equal(imp2Json.alreadyImported, true);
    assert.equal(imp2Json.receipt.deduplicated, true);

    // 3. Simulate full server/PC restart: close server1 and start brand-new instance against same tmpDir
    await new Promise<void>((resolve) => server1.close(() => resolve()));

    const app2 = createCommandCenterApp(process.cwd(), tmpDir);
    server2 = app2.listen(0);
    await new Promise<void>((resolve) => server2!.once('listening', resolve));
    const port2 = (server2.address() as { port: number }).port;
    const baseUrl2 = `http://127.0.0.1:${port2}`;

    // Verify synced bundle receipt, map progress, and knowledge persisted across restart!
    const diagAfterRestart = await fetch(`${baseUrl2}/api/production/diagnostics`);
    assert.equal(diagAfterRestart.status, 200);
    const diagJson = (await diagAfterRestart.json()) as any;
    assert.equal(diagJson.importedBundles.length, 1);
    assert.equal(diagJson.importedBundles[0].sourceHost, 'MATTHEW-RTX3060-PC');

    const giantAfterRestart = await fetch(`${baseUrl2}/api/command-center/maps/giant`);
    const giantJson = (await giantAfterRestart.json()) as any;
    assert.equal(giantJson.map.subsystems.navigation.offlineProgress, 90);
    assert.equal(giantJson.map.subsystems.navigation.liveGameplayVerified, false);
  } finally {
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (server2) {
      await new Promise<void>((resolve) => server2!.close(() => resolve()));
    } else {
      await new Promise<void>((resolve) => server1.close(() => resolve()));
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('60. Production Acceptance: Live Diagnostics Sweep (Honest Non-Simulated Evidence), $0 Spend Audit, Phone-Independent Autopilot & Quota Handoff', async () => {
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-prod-60-'));
  process.env.COMMAND_CENTER_WRITE_TOKEN = 'prod-60-owner-secret';
  process.env.NODE_ENV = 'test';

  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;
  const ownerHeaders = {
    'Content-Type': 'application/json',
    'x-blackwing-write-token': 'prod-60-owner-secret',
  };

  try {
    // 1. Run live diagnostics sweep BEFORE any PC connects — must report honest awaiting_pc (zero simulated connections)
    const sweep1 = await fetch(`${baseUrl}/api/production/diagnostics/run`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ probeCloudProviders: false }),
    });
    assert.equal(sweep1.status, 200);
    const sweep1Json = (await sweep1.json()) as any;
    assert.equal(sweep1Json.ok, true);
    assert.ok(sweep1Json.report.runId.startsWith('diag-'));
    assert.ok(sweep1Json.report.ranAt);
    assert.equal(sweep1Json.report.spendingAudit.additionalAiSpendUsd, 0);
    assert.equal(sweep1Json.report.spendingAudit.paidFallbackDisabled, true);
    assert.equal(sweep1Json.report.spendingAudit.policyCompliant, true);

    const pcCheckBefore = sweep1Json.report.checks.find((c: any) => c.category === 'pc_nexus_bridge');
    assert.equal(pcCheckBefore.status, 'awaiting_pc');

    // 2. Now send a real authenticated PC bridge heartbeat & verify diagnostics transitions honestly to VERIFIED with nonce
    const hbRes = await fetch(`${baseUrl}/api/ai-mesh/heartbeat`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        hostname: 'MATTHEW-MAIN-PC',
        engines: [
          {
            agentId: 'bw-codex',
            name: 'Codex (Blackwing Nexus)',
            protocol: 'bridge-poller',
            port: 8787,
            online: true,
            models: ['nexus-bridge-live'],
          },
          {
            agentId: 'bw-muse',
            name: 'Muse (Blackwing Nexus)',
            protocol: 'bridge-poller',
            port: 8787,
            online: true,
            models: ['nexus-bridge-live'],
          },
        ],
      }),
    });
    assert.equal(hbRes.status, 200);

    const sweep2 = await fetch(`${baseUrl}/api/production/diagnostics/run`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ probeCloudProviders: false }),
    });
    assert.equal(sweep2.status, 200);
    const sweep2Json = (await sweep2.json()) as any;
    const pcCheckAfter = sweep2Json.report.checks.find((c: any) => c.category === 'pc_nexus_bridge');
    const aiCheckAfter = sweep2Json.report.checks.find((c: any) => c.category === 'ai_exchange');
    assert.equal(pcCheckAfter.status, 'verified');
    assert.equal(aiCheckAfter.status, 'verified');
    assert.ok(aiCheckAfter.challengeNonce && aiCheckAfter.challengeNonce.startsWith('BW-CHALLENGE-'));

    // 3. Verify server-side Autopilot + automatic handoff when primary agent hits usage limit / pause
    const assignRes = await fetch(`${baseUrl}/api/ai-mesh/tasks`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'Offline P0 symbol table checksum',
        requiredCapability: 'verification',
      }),
    });
    assert.equal(assignRes.status, 201);
    const assignJson = (await assignRes.json()) as any;
    const taskId: string = assignJson.task.id;
    const originalAgent: string = assignJson.task.assignedAgentId;

    const handoffRes = await fetch(`${baseUrl}/api/ai-mesh/tasks/${taskId}/handoff`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        reason: 'usage_limit_reached',
      }),
    });
    assert.equal(handoffRes.status, 200);
    const handoffJson = (await handoffRes.json()) as any;
    assert.equal(handoffJson.ok, true);
    assert.ok(handoffJson.task.assignedAgentId && handoffJson.task.assignedAgentId !== originalAgent);
    assert.equal(handoffJson.task.handoffCount, 1);
  } finally {
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});


