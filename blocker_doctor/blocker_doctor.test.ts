import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  diagnoseCrashLogText,
  runBlockerDoctor,
  stageLatchedDvarRepairPatch,
} from './blockerDoctor.ts';
import {
  analyzeUploadedBundle,
  splitUploadedBundle,
} from './uploadPatcher.ts';
import { BlackwingToolBridgeClient, DirectoryAccessPolicy } from '../gemini_agent/toolBridgeClient.ts';

const ATTACHED_SCR_PARTS = path.resolve(
  process.cwd(),
  'public/assets/aistudio/scr_parts_cc1ee857.txt'
);
const ATTACHED_TECHSETS = path.resolve(
  process.cwd(),
  'public/assets/aistudio/cod26-season1_0_1-steam_ship_steam_techsets_manifest_16bf735a.csv'
);

test('Blocker Doctor diagnoses real BO7/BO3 crash signatures and runs full workspace verification', () => {
  const crashFindings = diagnoseCrashLogText(
    'poi_reg.log',
    [
      'Unhandled exception 0xc0000005: collision: 4 tiles were missing from built worlds',
      'gsc: link scripts/compiled/bad.gscc failed (-2) name=0x0000000000000000',
    ].join('\n')
  );
  assert.equal(crashFindings.length, 2);
  assert.ok(crashFindings.some((f) => f.id === 'CRASH-BO7-COLLISION-TILES'));
  assert.ok(crashFindings.some((f) => f.id === 'CRASH-KRONOS-GSCC-HASH'));

  const report = runBlockerDoctor({
    scrPartsDumpText: fs.existsSync(ATTACHED_SCR_PARTS)
      ? fs.readFileSync(ATTACHED_SCR_PARTS, 'utf8')
      : undefined,
    techsetsManifestCsv: fs.existsSync(ATTACHED_TECHSETS)
      ? fs.readFileSync(ATTACHED_TECHSETS, 'utf8')
      : undefined,
    kronosModFiles: [
      {
        relativePath: 'lua/test_menu_post.lua',
        content: 'Dvar.SetDvarString("party_maxplayers", "18")',
      },
    ],
    mustafarZone: {
      zoneContent: 'material,mustafar_lava_glow\nmaterial,mustafar_lava_glow\n',
      crashLogText: 'G_Spawn: no free entities',
    },
  });

  assert.ok(report.findings.some((f) => f.id === 'KRONOS-LUA-002'));
  assert.ok(report.findings.some((f) => f.id === 'MUSTAFAR-ZONE-DUPLICATES'));
  assert.ok(report.findings.some((f) => f.id === 'MUSTAFAR-CRASH-SIG'));
  assert.deepEqual(report.agentBroadcastPacket.recipients, ['Muse', 'Anti', 'Codex 5', 'Kilo']);
  if (fs.existsSync(ATTACHED_SCR_PARTS)) {
    assert.ok(report.verifiedChecksPassed.some((c) => c.includes('1443280')));
  }
});

test('Blocker Doctor stages non-destructive Lua repair patch via Tool Bridge without touching source file', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-doctor-'));
  try {
    const modDir = path.join(tmpDir, 'mod');
    const stagingDir = path.join(tmpDir, 'staged');
    const ckptDir = path.join(tmpDir, 'ckpt');
    fs.mkdirSync(modDir, { recursive: true });
    const luaFile = path.join(modDir, 'menu_post.lua');
    const badLua = 'Dvar.SetDvarString("party_maxplayers", "18")\n';
    fs.writeFileSync(luaFile, badLua, 'utf8');

    const bridge = new BlackwingToolBridgeClient({
      policy: new DirectoryAccessPolicy([
        {
          id: 'tmp-mod',
          label: 'Temp Mod',
          drive: 'LOCAL_POSIX',
          rootPath: modDir,
          access: 'read-and-stage-patches',
          enabled: true,
        },
      ]),
      stagingDir,
      checkpointDir: ckptDir,
    });

    const staged = stageLatchedDvarRepairPatch({
      bridgeClient: bridge,
      targetLuaFile: luaFile,
      originalContent: badLua,
    });
    assert.ok(staged);
    // Original file stays untouched!
    assert.equal(fs.readFileSync(luaFile, 'utf8'), badLua);
    const diffText = fs.readFileSync(staged.patchFilePath, 'utf8');
    assert.match(diffText, /\+Engine\.ExecNow\("set party_maxplayers 18", 0\)/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Upload Patcher splits combined multi-file handoff bundles and generates deterministic unified diffs', () => {
  const combinedBundle = [
    '=== FILE: bw_poc_extraction_gate.py ===',
    'import subprocess',
    'def run_gate(cmd):',
    '    return subprocess.run(cmd, shell=True)',
    '',
    '=== FILE: lua/kronos_lobby.lua ===',
    'local function init()',
    '  Dvar.SetDvarString("party_maxplayers", "18")',
    'end',
    '',
    '=== FILE: zm_mustafar.zone ===',
    'material,mustafar_lava_glow',
    'material,mustafar_lava_glow',
    'xmodel,mustafar_bridge_01',
  ].join('\n');

  const split = splitUploadedBundle('ALL_8_GEMINI_FILES_COMBINED.txt', combinedBundle);
  assert.equal(split.wasMultiFileBundle, true);
  assert.equal(split.files.length, 3);
  assert.deepEqual(
    split.files.map((f) => f.filename),
    ['bw_poc_extraction_gate.py', 'lua/kronos_lobby.lua', 'zm_mustafar.zone'],
  );

  const analysis = analyzeUploadedBundle({
    filename: 'ALL_8_GEMINI_FILES_COMBINED.txt',
    content: combinedBundle,
  });
  assert.equal(analysis.filePatches.length, 3);
  assert.match(analysis.combinedUnifiedDiff, /--- a\/bw_poc_extraction_gate\.py/);
  assert.match(analysis.combinedUnifiedDiff, /\+    return subprocess\.run\(cmd, shell=False\)/);
  assert.match(analysis.combinedUnifiedDiff, /\+  Engine\.ExecNow\("set party_maxplayers 18", 0\)/);
  assert.match(analysis.combinedUnifiedDiff, /--- a\/zm_mustafar\.zone/);
  assert.ok(analysis.recommendedReviewers.includes('Codex 5'));
  assert.ok(analysis.recommendedReviewers.includes('Muse'));
});

test('Upload Patcher classifies JSON knowledge index properly and patches BO7 manifest/writer/CAST bugs cleanly', () => {
  const bundle = [
    '================================================================================',
    'FILE: engineering_knowledge_index_1214.json',
    '================================================================================',
    '{"finding": "blackops3.exe 0xc0000005 at 0x0"}',
    '',
    '================================================================================',
    'FILE: bo7_ff_writer.py',
    '================================================================================',
    'def write(raw, name, header0xe0, tafa_ents, signature, blob, fs_template):',
    '    if blob_size(tafa_ents) != len(blob):',
    '        raise BadZone("blob %d bytes, TAFA says %d" % (len(blob), blob_size(tafa_ents)))',
    '    tafa_ents = with_manifest_entry(tafa_ents, blob)     # 422: size + XXH3_64 checksum, stock form (needs xxhash when blob)',
    '',
    '================================================================================',
    'FILE: bw_cast_contract_validator.py',
    '================================================================================',
    'def check_tol(manifest):',
    '    tol = manifest.get("bounds_tolerance", 0.0)',
    '    if not isinstance(tol, (int, float)) or isinstance(tol, bool) or float(tol) < 0:',
    '        errors.append("bounds_tolerance must be a non-negative number")',
    '        tol = 0.0',
    '',
  ].join('\n');

  const analysis = analyzeUploadedBundle({
    filename: 'ALL_8_GEMINI_FILES_COMBINED.txt',
    content: bundle,
  });

  const jsonMeta = analysis.files.find((f) => f.filename === 'engineering_knowledge_index_1214.json');
  assert.equal(jsonMeta?.detectedDomain, 'contract-doc-or-json');
  assert.ok(analysis.allFindings.some((f) => f.id === 'BO7-FF-MANIFEST-REBUILD-BLOCKED'));
  assert.ok(analysis.allFindings.some((f) => f.id === 'CAST-V2-NAN-TOLERANCE-BYPASS'));
  assert.equal(analysis.filePatches.length, 2);
  assert.match(analysis.combinedUnifiedDiff, /\+    has_tafa_blob = any\(e == TAFA_BLOB for e, _d in tafa_ents\)/);
  assert.match(analysis.combinedUnifiedDiff, /math\.isfinite\(float\(tol\)\)/);
});

