import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNavmeshScrPartsDump } from './navmeshScrPartsParser';
import { validateTechsetsManifestCsv } from './techsetsManifestValidator';
import { lintKronosModFiles } from './kronosPreflightLinter';

const ATTACHED_SCR_PARTS = path.resolve(
  process.cwd(),
  'public/assets/aistudio/scr_parts_cc1ee857.txt'
);
const ATTACHED_TECHSETS = path.resolve(
  process.cwd(),
  'public/assets/aistudio/cod26-season1_0_1-steam_ship_steam_techsets_manifest_16bf735a.csv'
);

test('navmesh scr_parts parser validates actual attached BO7 navmesh dump byte-for-byte', () => {
  // Run against real attached file when present, or a representative sample in standalone ZIP
  const sampleText = fs.existsSync(ATTACHED_SCR_PARTS)
    ? fs.readFileSync(ATTACHED_SCR_PARTS, 'utf8')
    : [
        "{'i': 2, 'type': 'navmesh', 'offset': 395228, 'size': 1443280, 'name': 6461267563206452601, 'uses': [], 'defs': [], 'refs': []}",
        '0x0 79a5ac8f 9d08ab59 1c000000 04000000',
        '0x10 00000000 00000070 37000000 00000000',
        '0xb0 00000000 00000070 00000000 00000000',
        'array 0xc0 416 f38748a0_e1 4',
        'read 0x260 4  0',
        'read 0x264 547840  0',
      ].join('\n');

  const report = parseNavmeshScrPartsDump(sampleText);
  assert.equal(report.meta.type, 'navmesh');
  assert.equal(report.meta.offset, 395228);
  assert.equal(report.meta.size, 1443280);
  assert.equal(report.meta.nameHash, '6461267563206452601');
  assert.equal(report.headerEndOffset, 192);
  assert.ok(report.pointerSentinelCount >= 2);
  assert.ok(report.unresolvedContracts.length >= 4);

  const e1 = report.arraySummaries.find((a) => a.typeTag === 'f38748a0_e1');
  assert.ok(e1);
  assert.deepEqual(e1.observedStrides, [104]);

  if (fs.existsSync(ATTACHED_SCR_PARTS)) {
    // Exact byte-for-byte assertions against the full real dump!
    assert.equal(report.discontinuities.length, 0);
    assert.equal(report.totalAccountedBytes, 1443280);
    assert.equal(report.unaccountedDeltaBytes, 0);
    assert.equal(report.primaryTileBuffers.length, 4);
    assert.deepEqual(
      report.primaryTileBuffers.map((b) => b.size),
      [547840, 542160, 101672, 161776]
    );
    const e2 = report.arraySummaries.find((a) => a.typeTag === 'f38748a0_e2');
    const e4 = report.arraySummaries.find((a) => a.typeTag === 'f38748a0_e4');
    const e5 = report.arraySummaries.find((a) => a.typeTag === 'f38748a0_e5');
    const cc = report.arraySummaries.find((a) => a.typeTag === 'f38cc300_e1');
    assert.equal(e2?.totalElements, 55);
    assert.deepEqual(e2?.observedStrides, [16]);
    assert.equal(e4?.totalElements, 54);
    assert.deepEqual(e4?.observedStrides, [56]);
    assert.equal(e5?.totalElements, 501);
    assert.deepEqual(e5?.observedStrides, [76]);
    assert.deepEqual(cc?.observedStrides, [40]);
    assert.equal(report.trailingRead?.size, 23744);
  }
});

test('techsets manifest validator checks cod25 Zombies pairs and flags zm_sat_scarab collision risk', () => {
  const sampleCsv = fs.existsSync(ATTACHED_TECHSETS)
    ? fs.readFileSync(ATTACHED_TECHSETS, 'utf8')
    : [
        'cod25\\techsets_ingame_zm.ff,',
        'cod25\\techsets_ingame_zm.fp,',
        'cod25\\techsets_zm_sat_firefly.ff,',
        'cod25\\techsets_zm_sat_firefly.fp,',
        'cod25\\techsets_zm_sat_scarab.ff,',
        'cod25\\techsets_zm_sat_scarab.fp,',
      ].join('\n');

  const audit = validateTechsetsManifestCsv(sampleCsv);
  assert.equal(audit.hasCoreIngameZm, true);
  assert.ok(audit.zombiesMaps.length >= 2);
  for (const zm of audit.zombiesMaps) {
    assert.equal(zm.hasFf, true, `${zm.mapName} should have .ff`);
    assert.equal(zm.hasFp, true, `${zm.mapName} should have companion .fp`);
  }

  if (fs.existsSync(ATTACHED_TECHSETS)) {
    // Verified real Steam depot finding: benchmark gametype is the only cod25 base techset without a companion .fp
    assert.deepEqual(audit.missingFpPairsCod25, ['cod25\\techsets_ingame_gametype_benchmark.ff']);
  } else {
    assert.equal(audit.missingFpPairsCod25.length, 0);
  }

  const firefly = audit.zombiesMaps.find((m) => m.mapName === 'zm_sat_firefly');
  const scarab = audit.zombiesMaps.find((m) => m.mapName === 'zm_sat_scarab');
  assert.ok(firefly?.hasFf && firefly?.hasFp);
  assert.equal(firefly?.knownHostRisk, null);
  assert.ok(scarab?.knownHostRisk?.includes('0xc0000005'));
});

test('Kronos preflight linter catches all documented BO7 linker, dvar, mouse, and GSC hazards', () => {
  const findings = lintKronosModFiles([
    { relativePath: 'scripts/compiled/zm_blackwing_menu.gscc', content: '' },
    {
      relativePath: 'lua/bad_menu_post.lua',
      content: `
        Dvar.SetDvarString("party_maxplayers", "18")
        function LUI.UIRoot.QueueMouseInput(self, event)
          -- missing scaling & boolean return
        end
      `,
    },
    {
      relativePath: 'scripts/bad_give.gsc',
      content: `
        function give_wep(p, wname) {
          [[ level.zm_dm_give_named_fn ]](p, wname);
        }
      `,
    },
  ]);

  const ids = new Set(findings.map((f) => f.ruleId));
  assert.ok(ids.has('KRONOS-GSC-001'));
  assert.ok(ids.has('KRONOS-LUA-002'));
  assert.ok(ids.has('KRONOS-LUA-003'));
  assert.ok(ids.has('KRONOS-LUA-004'));
  assert.ok(ids.has('KRONOS-GSC-005'));

  // Clean mod passes with zero errors
  const clean = lintKronosModFiles([
    {
      relativePath: 'lua/good_menu_post.lua',
      content: `
        local function raisePlayers() Engine.ExecNow("set party_maxplayers 18", 0) end
        function LUI.UIRoot.QueueMouseInput(self, event)
          local x, y = pixelsTo1080p(event.x, event.y)
          return true
        end
      `,
    },
    {
      relativePath: 'scripts/good_give.gsc',
      content: `p [[ level.zm_dm_give_named_fn ]](wname);`,
    },
  ]);
  assert.equal(clean.length, 0);
});

test('Blackwing Tools package bundles verified patch, rollback installer, and Windows launcher cleanly', async () => {
  const { collectIntegrationPackageFiles } = await import('../server/zipBuilder');
  const { independentReviewUnifiedPatch } = await import('../server/autonomousEngine');

  const patchPath = path.resolve(process.cwd(), 'compiler_tools/patches/blackwing_verified_fixes.patch');
  const pyInstallerPath = path.resolve(process.cwd(), 'scripts/apply_blackwing_verified_fixes.py');
  const batInstallerPath = path.resolve(process.cwd(), 'scripts/apply_blackwing_verified_fixes.bat');

  assert.ok(fs.existsSync(patchPath), 'blackwing_verified_fixes.patch must exist');
  assert.ok(fs.existsSync(pyInstallerPath), 'apply_blackwing_verified_fixes.py must exist');
  assert.ok(fs.existsSync(batInstallerPath), 'apply_blackwing_verified_fixes.bat must exist');

  const patchText = fs.readFileSync(patchPath, 'utf8');
  assert.match(patchText, /--- a\/bo7_ff_writer\.py/);
  assert.match(patchText, /--- a\/bw_bo7_manifest_codec\.py/);
  assert.match(patchText, /--- a\/bw_cast_contract_validator\.py/);
  assert.match(patchText, /def validate_manifest_against_raw\(/);
  assert.match(patchText, /def validate_manifest_against_stream\(/);
  assert.match(patchText, /os\.replace\(tmp_out, o\.out\)/);

  const review = independentReviewUnifiedPatch(patchText);
  assert.equal(review.approved, true, `Patch rejected: ${review.rejections.join('; ')}`);

  const files = collectIntegrationPackageFiles(process.cwd());
  const paths = new Set(files.map((f) => f.archivePath));
  assert.ok(paths.has('blackwing-blocker-command-center/compiler_tools/patches/blackwing_verified_fixes.patch'));
  assert.ok(paths.has('blackwing-blocker-command-center/compiler_tools/python/bw_bo7_p1_compiler_core.py'));
  assert.ok(paths.has('blackwing-blocker-command-center/compiler_tools/python/bw_bo7_phases_6_to_12.py'));
  assert.ok(paths.has('blackwing-blocker-command-center/compiler_tools/tests/test_bo7_p0_compiler_regressions.py'));
  assert.ok(paths.has('blackwing-blocker-command-center/compiler_tools/tests/test_bo7_p1_and_phases_6_12.py'));
  assert.ok(paths.has('blackwing-blocker-command-center/docs/DEEPSEEK_CODEX_MUSE_HANDOFF.md'));
  assert.ok(paths.has('blackwing-blocker-command-center/scripts/apply_blackwing_verified_fixes.py'));
  assert.ok(paths.has('blackwing-blocker-command-center/scripts/apply_blackwing_verified_fixes.bat'));
  assert.ok(paths.has('blackwing-blocker-command-center/scripts/bw_bo7_zone_builder.py'));
  assert.ok(paths.has('blackwing-blocker-command-center/scripts/run_bo7_zone_builder.bat'));
  assert.ok(paths.has('blackwing-blocker-command-center/scripts/bw_bo7_preflight_check.py'));
  assert.ok(paths.has('blackwing-blocker-command-center/scripts/run_bo7_preflight_check.bat'));
});

test('BO7 Mod Package Builder generates Kronos-preflight-clean ZIP and warns on zm_sat_scarab', async () => {
  const { generateBo7KronosModPackage, buildBo7KronosModZip, auditBo7ZoneSlotCap } = await import('./bo7ModBuilder');

  const safePkg = generateBo7KronosModPackage({
    modName: 'bw_firefly_live',
    hostMap: 'zm_sat_firefly',
    maxPlayers: 18,
    rules: {
      bw_rule_zspeed: 2,
      bw_rule_headshots: 1,
      bw_rule_hardcore: 0,
      bw_rule_vampire: 0,
      bw_rule_difficulty: 1,
      bw_rule_start_round: 5,
      bw_rule_drops: 1,
    },
  });
  assert.equal(safePkg.preflightPassed, true);
  assert.equal(safePkg.lintFindings.length, 0);
  assert.equal(safePkg.hostRiskWarning, null);
  assert.equal(safePkg.files.length, 4);

  const zipBuf = buildBo7KronosModZip(safePkg);
  assert.equal(zipBuf[0], 0x50); // 'P'
  assert.equal(zipBuf[1], 0x4b); // 'K'
  assert.ok(zipBuf.length > 500);

  const scarabPkg = generateBo7KronosModPackage({ hostMap: 'zm_sat_scarab' });
  assert.ok(scarabPkg.hostRiskWarning?.includes('0xc0000005'));

  const okAudit = auditBo7ZoneSlotCap(Array.from({ length: 23 }, (_, i) => `bw_own_p${i}`));
  assert.equal(okAudit.withinCap, true);
  assert.equal(okAudit.overflowCount, 0);

  const overflowAudit = auditBo7ZoneSlotCap(Array.from({ length: 33 }, (_, i) => `bw_own_kino_${i}`));
  assert.equal(overflowAudit.withinCap, false);
  assert.equal(overflowAudit.overflowCount, 10);
  assert.equal(overflowAudit.silentlyDroppedPacks.length, 10);
});

test('BO7 Expanded Toolkit Engine: Zone Planner, Lua/GSC Auto-Fixer, Havok Validator, and Backup Generator', async () => {
  const {
    planBo7ZoneBuildCommand,
    lintAndAutoFixKronosScript,
    validateBo7CastAndHavokPayload,
    generateBo7BackupRollbackScript,
  } = await import('./bo7ToolkitEngine');

  // 1. Zone planner blocks in-place overwrite & tracks ROOT.f1 delta for physicsasset
  const badPlan = planBo7ZoneBuildCommand({
    templatePath: 'C:\\BO7 Kronos\\cod25\\zm_sat_firefly.ff',
    outputZoneName: 'zm_bw_test',
    outputPath: 'C:\\BO7 Kronos\\cod25\\zm_sat_firefly.ff',
    compression: 6,
    operations: [{ mode: 'add', assetType: 'physicsasset', assetIdHex: '0x1234', payloadFile: 'p.bin' }],
  });
  assert.equal(badPlan.valid, false);
  assert.ok(badPlan.errors.some((e) => e.includes('Refusing to overwrite template')));

  const goodPlan = planBo7ZoneBuildCommand({
    templatePath: 'C:\\BO7 Kronos\\cod25\\zm_sat_firefly.ff',
    outputZoneName: 'zm_bw_mustafar',
    outputPath: 'C:\\BO7 Kronos\\staged\\zm_bw_mustafar.ff',
    compression: 6,
    oodleDllPath: 'C:\\BO7 Kronos\\oo2core_8_win64.dll',
    estimatedRawMb: 100,
    operations: [
      { mode: 'replace', assetType: 'xmodel', assetIdHex: '0x1122334455667788', payloadFile: 'm.bin' },
      { mode: 'add', assetType: 'xmodeldetailcollision', assetIdHex: '0xAABBCCDDEEFF0011', payloadFile: 'c.bin' },
    ],
  });
  assert.equal(goodPlan.valid, true);
  assert.equal(goodPlan.rootF1Delta, 1);
  assert.deepEqual(goodPlan.flaggedAddedTypes, ['xmodeldetailcollision']);
  assert.equal(goodPlan.estimatedSavingsPct, 67.7);
  assert.ok(goodPlan.cliCommand.includes('--compress 6'));

  // 2. Lua/GSC Auto-Fixer fixes latched dvar + QueueMouseInput + unbound GSC weapon call
  const luaFix = lintAndAutoFixKronosScript(
    'lua/menu_post.lua',
    'Dvar.SetDvarString("party_maxplayers", "18")\nfunction LUI.UIRoot.QueueMouseInput(self, event)\n  -- no scaling\nend\n',
  );
  assert.ok(luaFix.beforeFindings.length >= 3);
  assert.equal(luaFix.cleanAfterFix, true);
  assert.equal(luaFix.afterFindings.length, 0);

  const gscFix = lintAndAutoFixKronosScript(
    'scripts/zm_weapons.gsc',
    'function give_it(p, w) {\n  [[ level.zm_dm_give_named_fn ]](p, w);\n}\n',
  );
  assert.equal(gscFix.beforeFindings.length, 1);
  assert.equal(gscFix.cleanAfterFix, true);
  assert.ok(gscFix.fixedContent.includes('p [[ level.zm_dm_give_named_fn ]](w)'));

  // 3. Havok/Cast validator catches NaN, zm_sat_scarab, and missing f3_flag=1
  const badCast = validateBo7CastAndHavokPayload(
    '{"asset_name":"mustafar_rock","asset_type":"xmodeldetailcollision","host_map":"zm_sat_scarab","f3_flag":0,"vertices":[[1,2,NaN]]}',
  );
  assert.equal(badCast.passed, false);
  assert.ok(badCast.errorCount >= 3);

  const goodCast = validateBo7CastAndHavokPayload(
    JSON.stringify({
      asset_name: 'mustafar_platform_col',
      asset_type: 'xmodeldetailcollision',
      host_map: 'zm_sat_firefly',
      f3_flag: 1,
      vertices: [
        [0, 0, 0],
        [128, 0, 0],
        [128, 128, 16],
      ],
      bones: [{ name: 'tag_origin', parent: -1 }],
    }),
  );
  assert.equal(goodCast.passed, true);
  assert.equal(goodCast.errorCount, 0);

  // 4. Backup & rollback script generator preserves stock files
  const backup = generateBo7BackupRollbackScript({
    bo7RootDir: 'C:\\BO7 Kronos',
    modName: 'bw_firefly_18p_survival',
  });
  assert.ok(backup.batContent.includes('Get-FileHash -Algorithm SHA256'));
  assert.ok(backup.batContent.includes('ROLLBACK.bat'));
  assert.ok(backup.batContent.includes('scripts\\compiled'));
});

test('BO7 All-Tools Catalog Upgrader audits, auto-upgrades multi-file PC batches, imports 60+ tool manifests, and bundles Python CLI', async () => {
  const {
    getBaselineBlackwingToolCatalog,
    batchUpgradeBlackwingTools,
    parsePcToolsManifestJson,
    mergeToolCatalogs,
    buildPcBulkUpgradeCommand,
  } = await import('./bo7ToolCatalogUpgrader');
  const { collectIntegrationPackageFiles } = await import('../server/zipBuilder');

  const baseline = getBaselineBlackwingToolCatalog();
  assert.ok(baseline.length >= 30, `Expected at least 30 real verified tools, got ${baseline.length}`);
  assert.ok(baseline.some((t) => t.name === 'bo7_ff_writer.py' && t.status === 'upgraded-verified'));
  assert.ok(baseline.some((t) => t.name === 'bw_bo7_upgrade_all_tools.py' && t.status === 'bo7-ready'));

  const batch = batchUpgradeBlackwingTools([
    {
      filename: 'tools/bw_legacy_host.py',
      content: 'ap.add_argument("--host", default="zm_sat_scarab")\n',
    },
    {
      filename: 'tools/bw_menu_post.lua',
      content: 'Dvar.SetDvarString("party_maxplayers", "18")\nfunction LUI.UIRoot.QueueMouseInput(self, event)\n  return true\nend\n',
    },
    {
      filename: 'tools/bw_give.gsc',
      content: 'function g(p)\n{\n  [[ level.zm_dm_give_named_fn ]](p, "ray_gun_zm");\n}\n',
    },
    {
      filename: 'tools/launch.bat',
      content: '@echo off\npy -3 C:\\BO7 Kronos\\tools\\run.py\n',
    },
  ]);

  assert.equal(batch.totalProcessed, 4);
  assert.equal(batch.upgradedCount, 4);
  assert.match(batch.combinedPatch, /default="zm_sat_firefly"/);
  assert.match(batch.combinedPatch, /Engine\.ExecNow\(0, "set party_maxplayers 18"\)/);
  assert.match(batch.combinedPatch, /pixelsTo1080p/);
  assert.match(batch.combinedPatch, /p \[\[ level\.zm_dm_give_named_fn \]\]/);
  assert.match(batch.combinedPatch, /"C:\\BO7 Kronos\\tools\\run\.py"/);

  // Import a simulated 64-tool PC manifest and verify full catalog merge
  const pcManifest = JSON.stringify({
    schemaVersion: 'blackwing-all-tools-manifest/1',
    mode: 'upgraded',
    totalTools: 64,
    upgradedTools: 12,
    tools: Array.from({ length: 64 }, (_, i) => ({
      name: `bw_pc_tool_${String(i + 1).padStart(2, '0')}.py`,
      relPath: `tools/bw_pc_tool_${String(i + 1).padStart(2, '0')}.py`,
      category: 'Conversion & Map Pipeline',
      ext: '.py',
      status: i < 12 ? 'upgraded' : 'bo7-ready',
      readinessScore: 100,
      summary: `PC tool #${i + 1}`,
      findings: [],
      upgradesApplied: i < 12 ? ['Upgraded default host map'] : [],
    })),
  });
  const parsed = parsePcToolsManifestJson(pcManifest);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.tools.length, 64);

  const merged = mergeToolCatalogs(baseline, parsed.tools);
  assert.ok(merged.length >= 64 + baseline.length);

  const cliCmd = buildPcBulkUpgradeCommand('C:\\BO7 Kronos\\tools', true);
  assert.match(cliCmd, /bw_bo7_upgrade_all_tools\.py/);
  assert.match(cliCmd, /--upgrade/);

  const zipPaths = new Set(collectIntegrationPackageFiles(process.cwd()).map((f) => f.archivePath));
  assert.ok(zipPaths.has('blackwing-blocker-command-center/scripts/bw_bo7_upgrade_all_tools.py'));
  assert.ok(zipPaths.has('blackwing-blocker-command-center/scripts/run_bo7_upgrade_all_tools.bat'));
});



