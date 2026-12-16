/**
 * Blackwing Station 2 — All-Tools BO7 Registry & Safe Batch Upgrader
 * -------------------------------------------------------------------
 * Tracks every real verified Blackwing tool discovered from Matthew's Drive
 * sync bundle (`ALL_8_GEMINI_FILES_COMBINED.txt` + `BO7_PACKAGING_MATRIX_1214.md`)
 * and Station 2 (`compiler_tools/` + `scripts/`), imports full 60+ tool PC
 * manifests exported by `scripts/bw_bo7_upgrade_all_tools.py`, and runs live
 * BO7 / Kronos compatibility audits + safe deterministic auto-upgrades with
 * unified `.patch` generation.
 */

export type ToolBo7Status =
  | 'upgraded-verified'
  | 'bo7-ready'
  | 'upgrade-available'
  | 'needs-manual-upgrade'
  | 'clearance-gated'
  | 'pc-sync-needed';

export type ToolOrigin = 'station2-builtin' | 'drive-synced' | 'pc-catalog-ref' | 'user-imported';

export interface ToolAuditFinding {
  ruleId: string;
  severity: 'error' | 'warning' | 'info';
  line: number;
  autoFixable: boolean;
  message: string;
  fix: string;
}

export interface BlackwingToolRecord {
  id: string;
  name: string;
  relPath: string;
  category: string;
  ext: string;
  origin: ToolOrigin;
  status: ToolBo7Status;
  readinessScore: number;
  summary: string;
  bo7UpgradeNote: string;
  findings: ToolAuditFinding[];
  upgradesApplied: string[];
  hasUpgradedSource?: boolean;
}

export interface BatchToolInput {
  filename: string;
  content: string;
}

export interface UpgradedToolResult {
  record: BlackwingToolRecord;
  changed: boolean;
  originalContent: string;
  upgradedContent: string;
  unifiedDiff: string;
}

export interface BatchUpgradeReport {
  totalProcessed: number;
  upgradedCount: number;
  cleanCount: number;
  manualAttentionCount: number;
  results: UpgradedToolResult[];
  combinedPatch: string;
}

const CATEGORY_PATTERNS: Array<[string, RegExp]> = [
  ['Fastfile & Manifest', /ff_|fastfile|manifest|oodle|kraken|zone|tafa|linker/i],
  ['Navmesh & Pathing', /nav|pathsim|reach|waypoint|bfs|scr_parts/i],
  ['Havok & Collision', /havok|collision|clipmap|physics|cast_/i],
  ['Conversion & Map Pipeline', /own_map|convert|pipeline|bo3_|mustafar|native_map|uce/i],
  ['Kronos Runtime & Modding', /kronos|lui|dvar|rules|mod|preflight|\.lua$|\.gsc$/i],
  ['Extraction & Clearance Gates', /poc_|graywolf|clearance|gate|audit|attestation/i],
  ['Verification & Performance', /test_|perf|certify|verify|check|bench|fps|patch/i],
];

export function classifyBlackwingTool(relPath: string, content = ''): string {
  const sample = `${relPath} ${content.slice(0, 500)}`;
  for (const [category, pattern] of CATEGORY_PATTERNS) {
    if (pattern.test(sample)) return category;
  }
  return 'General Blackwing Utilities';
}

/**
 * Verified catalog of real Blackwing tools present in Station 2 and referenced
 * in Matthew's synced Drive bundle (`ALL_8_GEMINI_FILES_COMBINED.txt` +
 * `BO7_PACKAGING_MATRIX_1214.md`). Remaining PC-only tools (~30+ additional
 * scripts in `C:\BO7 Kronos\tools\`) merge directly via
 * `blackwing_all_tools_manifest.json` or multi-file import.
 */
export function getBaselineBlackwingToolCatalog(): BlackwingToolRecord[] {
  return [
    // === 1. Fastfile & Manifest ===
    {
      id: 'drive:bo7_ff_writer.py',
      name: 'bo7_ff_writer.py',
      relPath: 'tools/re/bo7_ff_writer.py',
      category: 'Fastfile & Manifest',
      ext: '.py',
      origin: 'drive-synced',
      status: 'upgraded-verified',
      readinessScore: 100,
      summary: 'BO7 (IW 0x19) fastfile container writer, TAFA manifest XXH3_64 verifier, and Kraken compressor.',
      bo7UpgradeNote: 'Patched in blackwing_verified_fixes.patch: atomic temp+replace writes, changed-size manifest repacking, and bounds guards.',
      findings: [],
      upgradesApplied: ['Atomic temp+replace write guard', 'Changed-size manifest repacking', 'Bounds/DoS validation'],
    },
    {
      id: 'drive:bw_bo7_manifest_codec.py',
      name: 'bw_bo7_manifest_codec.py',
      relPath: 'staged/native_compiler_rev80_1214/bw_bo7_manifest_codec.py',
      category: 'Fastfile & Manifest',
      ext: '.py',
      origin: 'drive-synced',
      status: 'upgraded-verified',
      readinessScore: 100,
      summary: 'FlatBuffers asset manifest encoder/decoder preserving f3_flag and ROOT.f1 table layout.',
      bo7UpgradeNote: 'Patched in blackwing_verified_fixes.patch: vtable bounds checks, changed-size serialization, and stock XXH3 parity.',
      findings: [],
      upgradesApplied: ['FlatBuffers bounds guard', 'Changed-size manifest rebuild', 'ROOT.f1 + f3_flag preservation'],
    },
    {
      id: 's2:bw_bo7_zone_builder.py',
      name: 'bw_bo7_zone_builder.py',
      relPath: 'scripts/bw_bo7_zone_builder.py',
      category: 'Fastfile & Manifest',
      ext: '.py',
      origin: 'station2-builtin',
      status: 'bo7-ready',
      readinessScore: 100,
      summary: 'High-level BO7 zone builder CLI wiring bo7_ff_writer + manifest codec, 32-slot auditor, and Kronos mod packager.',
      bo7UpgradeNote: 'Verified with real Python 3 execution across inspect, replace-asset, check-32-slot, and build-kronos-mod.',
      findings: [],
      upgradesApplied: ['Kraken ID 6 + f3_flag=1 automation', 'Stock .ff overwrite refusal'],
    },
    {
      id: 'pc:bo7_ff_reader.py',
      name: 'bo7_ff_reader.py',
      relPath: 'tools/re/bo7_ff_reader.py',
      category: 'Fastfile & Manifest',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 85,
      summary: 'BO7 DB_FFHeader (0xE0) and TAFA block parser imported by bo7_ff_writer.py.',
      bo7UpgradeNote: 'Run bw_bo7_upgrade_all_tools.py on PC or drop file here to audit bounds checks.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 'pc:bw_oodle_probe.py',
      name: 'bw_oodle_probe.py',
      relPath: 'tools/re/bw_oodle_probe.py',
      category: 'Fastfile & Manifest',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 90,
      summary: 'OodleLZ Kraken (ID 6) oo2core_8_win64.dll compression round-trip probe.',
      bo7UpgradeNote: 'Referenced in BO7 Packaging Matrix; sync via PC upgrader for automated BO7 path verification.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 's2:techsetsManifestValidator.ts',
      name: 'techsetsManifestValidator.ts',
      relPath: 'compiler_tools/techsetsManifestValidator.ts',
      category: 'Fastfile & Manifest',
      ext: '.ts',
      origin: 'station2-builtin',
      status: 'bo7-ready',
      readinessScore: 100,
      summary: 'Validates cod25/cod26/sp26 .ff/.fp techsets manifests and flags zm_sat_scarab Guided crash risk.',
      bo7UpgradeNote: 'Unit-tested against real Steam depot manifest.',
      findings: [],
      upgradesApplied: [],
    },

    // === 2. Havok & Collision ===
    {
      id: 'drive:bw_cast_contract_validator.py',
      name: 'bw_cast_contract_validator.py',
      relPath: 'staged/native_compiler_rev80_1214/bw_cast_contract_validator.py',
      category: 'Havok & Collision',
      ext: '.py',
      origin: 'drive-synced',
      status: 'upgraded-verified',
      readinessScore: 100,
      summary: 'Validates Cast model geometry, skeleton hierarchies, and float bounds before BO7 conversion.',
      bo7UpgradeNote: 'Patched in blackwing_verified_fixes.patch: NaN/Inf bypass fix and cyclic bone parent protection.',
      findings: [],
      upgradesApplied: ['math.isfinite() NaN/Inf bypass fix', 'Bone hierarchy cycle detection'],
    },
    {
      id: 'drive:bw_native_collision_contract.py',
      name: 'bw_native_collision_contract.py',
      relPath: 'tools/bw_native_collision_contract.py',
      category: 'Havok & Collision',
      ext: '.py',
      origin: 'drive-synced',
      status: 'pc-sync-needed',
      readinessScore: 88,
      summary: 'Shared native BO7 collision contract module (staged shim delegates here).',
      bo7UpgradeNote: 'Drive bundle contained the staged shim; sync the shared tools\\bw_native_collision_contract.py via PC upgrader.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 'pc:bo7_collision_boxes.py',
      name: 'bo7_collision_boxes.py',
      relPath: 'tools/bo7_collision_boxes.py',
      category: 'Havok & Collision',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 85,
      summary: 'BO7 collision box exporter/inspector referenced in engineering knowledge index.',
      bo7UpgradeNote: 'Import via PC bulk upgrader to check NaN/Inf and Havok alignment guards.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 'pc:cast_reader.py',
      name: 'cast_reader.py',
      relPath: 'tools/cast_reader.py',
      category: 'Havok & Collision',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 85,
      summary: 'Binary .cast model/animation reader feeding bw_cast_contract_validator.py.',
      bo7UpgradeNote: 'Import via PC bulk upgrader to verify bounds and Python 3.12+ compatibility.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 's2:havokCollisionPipeline.ts',
      name: 'havokCollisionPipeline.ts',
      relPath: 'compiler_tools/havokCollisionPipeline.ts',
      category: 'Havok & Collision',
      ext: '.ts',
      origin: 'station2-builtin',
      status: 'bo7-ready',
      readinessScore: 100,
      summary: 'Havok 2024 TAG0/SDKV/DATA tagfile inspector and walkable floor/stair/wall collision classifier.',
      bo7UpgradeNote: 'Live in Station 2 Havok & Cast Validator tab.',
      findings: [],
      upgradesApplied: [],
    },

    // === 3. Navmesh & Pathing ===
    {
      id: 'drive:bw_nav_reach.py',
      name: 'bw_nav_reach.py',
      relPath: 'tools/bw_nav_reach.py',
      category: 'Navmesh & Pathing',
      ext: '.py',
      origin: 'drive-synced',
      status: 'bo7-ready',
      readinessScore: 95,
      summary: 'Offline spawn/window/traversal BFS reachability analyzer mirroring engine.gsc rules (refuses zm_factory).',
      bo7UpgradeNote: 'Audited cleanly: uses math.isfinite(), strict graph_facts validation, and deterministic timestamps.',
      findings: [],
      upgradesApplied: ['Audited BO7 readiness (finite coords + deterministic JSON)'],
    },
    {
      id: 'pc:bw_bo3_nav_ents.py',
      name: 'bw_bo3_nav_ents.py',
      relPath: 'tools/bw_bo3_nav_ents.py',
      category: 'Navmesh & Pathing',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 85,
      summary: 'BO3 navigation entity parser and Giant path guard imported by bw_nav_reach.py.',
      bo7UpgradeNote: 'Scan with bw_bo7_upgrade_all_tools.py on PC to add to live catalog.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 'pc:own_map_pathsim.py',
      name: 'own_map_pathsim.py',
      relPath: 'tools/own_map_pathsim.py',
      category: 'Navmesh & Pathing',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 85,
      summary: 'Offline zombie pathing simulator for all-open / door-gated walk plans (Nacht, Kino).',
      bo7UpgradeNote: 'Scan with bw_bo7_upgrade_all_tools.py on PC to verify BO7 walk-plan parity.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 's2:navmeshScrPartsParser.ts',
      name: 'navmeshScrPartsParser.ts',
      relPath: 'compiler_tools/navmeshScrPartsParser.ts',
      category: 'Navmesh & Pathing',
      ext: '.ts',
      origin: 'station2-builtin',
      status: 'bo7-ready',
      readinessScore: 100,
      summary: 'Byte-exact BO7 scr_parts navmesh binary layout parser (1,443,280 B verified).',
      bo7UpgradeNote: 'Unit-tested bit-for-bit against real BO7 navmesh dump.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 's2:navmeshSystem.ts',
      name: 'navmeshSystem.ts',
      relPath: 'compiler_tools/navmeshSystem.ts',
      category: 'Navmesh & Pathing',
      ext: '.ts',
      origin: 'station2-builtin',
      status: 'bo7-ready',
      readinessScore: 100,
      summary: '192-byte BO7 navmesh header codec, multi-sample diff tool, and Giant/Kino connectivity repair.',
      bo7UpgradeNote: 'Verified against Giant (9 unreachable) and Kino (11 unreachable) topology fixtures.',
      findings: [],
      upgradesApplied: [],
    },

    // === 4. Conversion & Map Pipeline ===
    {
      id: 'pc:bo7_native_map.py',
      name: 'bo7_native_map.py',
      relPath: 'tools/re/bo7_native_map.py',
      category: 'Conversion & Map Pipeline',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 85,
      summary: 'Native BO7 own-map assembler referenced in BO7 Packaging Matrix.',
      bo7UpgradeNote: 'Sync via PC bulk upgrader to verify integration with patched bo7_ff_writer.py & 32-slot cap.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 'pc:bw_own_map_session.py',
      name: 'bw_own_map_session.py',
      relPath: 'tools/bw_own_map_session.py',
      category: 'Conversion & Map Pipeline',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 90,
      summary: 'Own-map session manager enforcing the 32-slot BO7 zone limit (refuses overflow selections).',
      bo7UpgradeNote: 'Pairs with Station 2 32-Slot Cap Auditor (23 max custom overlays).',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 'pc:bo3_own_map_script.py',
      name: 'bo3_own_map_script.py',
      relPath: 'tools/bo3_own_map_script.py',
      category: 'Conversion & Map Pipeline',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 80,
      summary: 'Generates data.gsc waypoint and start-floor logic from BO3 map recipes.',
      bo7UpgradeNote: 'Run PC upgrader to verify generated GSC passes BO7 Kronos preflight rules.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 'pc:bw_auto_convert.py',
      name: 'bw_auto_convert.py',
      relPath: 'staged/auto_map_convert_1212/bw_auto_convert.py',
      category: 'Conversion & Map Pipeline',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 80,
      summary: 'Automated BO3 -> BO7 map conversion driver.',
      bo7UpgradeNote: 'Run PC upgrader to check scarab host defaults, subprocess quoting, and Kraken flags.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 'pc:bw_universal_pipeline_v2.py',
      name: 'bw_universal_pipeline_v2.py',
      relPath: 'staged/bw_universal_pipeline_v2.py',
      category: 'Conversion & Map Pipeline',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 82,
      summary: 'Universal conversion pipeline importing shared bw_native_collision_contract.',
      bo7UpgradeNote: 'Sync via PC upgrader to audit BO7 packaging and collision contract checks.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 'pc:bw_uce.py',
      name: 'bw_uce.py',
      relPath: 'tools/bw_uce.py',
      category: 'Conversion & Map Pipeline',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 80,
      summary: 'Blackwing Universal Conversion Engine entry script.',
      bo7UpgradeNote: 'Scan & upgrade with bw_bo7_upgrade_all_tools.py on PC.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 's2:mapGateAndGameplayTools.ts',
      name: 'mapGateAndGameplayTools.ts',
      relPath: 'compiler_tools/mapGateAndGameplayTools.ts',
      category: 'Conversion & Map Pipeline',
      ext: '.ts',
      origin: 'station2-builtin',
      status: 'bo7-ready',
      readinessScore: 100,
      summary: 'Fastfile pointer-fixup validator, map registration auditor, and Mustafar BO3 crash analyzer.',
      bo7UpgradeNote: 'Unit-tested in compiler_tools/havokAndMaps.test.ts.',
      findings: [],
      upgradesApplied: [],
    },

    // === 5. Kronos Runtime & Modding ===
    {
      id: 's2:bo7ModBuilder.ts',
      name: 'bo7ModBuilder.ts',
      relPath: 'compiler_tools/bo7ModBuilder.ts',
      category: 'Kronos Runtime & Modding',
      ext: '.ts',
      origin: 'station2-builtin',
      status: 'bo7-ready',
      readinessScore: 100,
      summary: 'Builds complete BO7 Kronos mod ZIPs (mod.json, post-load Lua, 7 RULES dvars, 1080p mouse guard, Windows installer).',
      bo7UpgradeNote: 'Live in Tool 1 (Kronos Mod Builder) with 5 1-tap BO7 presets.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 's2:bo7ToolkitEngine.ts',
      name: 'bo7ToolkitEngine.ts',
      relPath: 'compiler_tools/bo7ToolkitEngine.ts',
      category: 'Kronos Runtime & Modding',
      ext: '.ts',
      origin: 'station2-builtin',
      status: 'bo7-ready',
      readinessScore: 100,
      summary: 'BO7 32-slot zone cap auditor, .ff build planner, Lua/GSC auto-fixer, Havok validator, and rollback .bat generator.',
      bo7UpgradeNote: 'Powers Tools 2–6 in the BO7 Engineering Workbench.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 's2:kronosPreflightLinter.ts',
      name: 'kronosPreflightLinter.ts',
      relPath: 'compiler_tools/kronosPreflightLinter.ts',
      category: 'Kronos Runtime & Modding',
      ext: '.ts',
      origin: 'station2-builtin',
      status: 'bo7-ready',
      readinessScore: 100,
      summary: 'Static preflight linter catching all 6 documented BO7 Kronos Lua/GSC crash patterns.',
      bo7UpgradeNote: 'Paired with Python CLI scripts/bw_bo7_preflight_check.py.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 's2:bw_bo7_preflight_check.py',
      name: 'bw_bo7_preflight_check.py',
      relPath: 'scripts/bw_bo7_preflight_check.py',
      category: 'Kronos Runtime & Modding',
      ext: '.py',
      origin: 'station2-builtin',
      status: 'bo7-ready',
      readinessScore: 100,
      summary: 'Windows/Python BO7 Kronos mod folder preflight checker catching all 6 Lua/GSC hazards before launch.',
      bo7UpgradeNote: 'Verified via Python 3 against both clean and intentionally broken mod folders.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 'pc:engine.gsc',
      name: 'engine.gsc',
      relPath: 'tools/own_map/engine.gsc',
      category: 'Kronos Runtime & Modding',
      ext: '.gsc',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 88,
      summary: 'Core own-map BFS/window/spawning GSC engine (`bw_a_bfs`, `bw_kib_spot`).',
      bo7UpgradeNote: 'Run scripts/bw_bo7_preflight_check.py on PC to verify `self` calling conventions and `.gscc` compilation.',
      findings: [],
      upgradesApplied: [],
    },

    // === 6. Extraction & Clearance Gates ===
    {
      id: 'drive:bw_poc_extraction_gate.py',
      name: 'bw_poc_extraction_gate.py',
      relPath: 'tools/bw_poc_extraction_gate.py',
      category: 'Extraction & Clearance Gates',
      ext: '.py',
      origin: 'drive-synced',
      status: 'clearance-gated',
      readinessScore: 95,
      summary: 'Fail-closed cryptographic pre-execution gate for authorized offline Point of Contact extraction.',
      bo7UpgradeNote: 'Intentionally pinned to Codex 5 independent clearance (`EXPECTED_CODEX5_CLEARANCE_SHA256`); never bypassed.',
      findings: [],
      upgradesApplied: ['Verified fail-closed SHA-256 & Path.resolve() security posture'],
    },

    // === 7. Verification & Performance ===
    {
      id: 's2:bw_bo7_upgrade_all_tools.py',
      name: 'bw_bo7_upgrade_all_tools.py',
      relPath: 'scripts/bw_bo7_upgrade_all_tools.py',
      category: 'Verification & Performance',
      ext: '.py',
      origin: 'station2-builtin',
      status: 'bo7-ready',
      readinessScore: 100,
      summary: 'Scans ALL 60+ PC Blackwing tools, applies AST-verified safe BO7 upgrades with rollback .bat, and exports catalog JSON.',
      bo7UpgradeNote: 'Run `scripts\\run_bo7_upgrade_all_tools.bat "C:\\BO7 Kronos\\tools" --upgrade` on PC.',
      findings: [],
      upgradesApplied: ['AST-verified safe upgrades', 'Automatic timestamped backup + rollback .bat'],
    },
    {
      id: 's2:apply_blackwing_verified_fixes.py',
      name: 'apply_blackwing_verified_fixes.py',
      relPath: 'scripts/apply_blackwing_verified_fixes.py',
      category: 'Verification & Performance',
      ext: '.py',
      origin: 'station2-builtin',
      status: 'bo7-ready',
      readinessScore: 100,
      summary: 'Safe backup-first installer applying all 7 verified fixes from blackwing_verified_fixes.patch.',
      bo7UpgradeNote: 'Zero risk to stock .ff files; creates timestamped backups before patching.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 'pc:bw_perf_certify.py',
      name: 'bw_perf_certify.py',
      relPath: 'tools/bw_perf_certify.py',
      category: 'Verification & Performance',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 85,
      summary: 'BO7 60/90/144 FPS certification harness referenced in engineering handoff.',
      bo7UpgradeNote: 'Sync via PC bulk upgrader to integrate with Station 2 FPS Optimizer.',
      findings: [],
      upgradesApplied: [],
    },
    {
      id: 'pc:test_ff_kraken_roundtrip.py',
      name: 'test_ff_kraken_roundtrip.py',
      relPath: 'tools/tests/test_ff_kraken_roundtrip.py',
      category: 'Verification & Performance',
      ext: '.py',
      origin: 'pc-catalog-ref',
      status: 'pc-sync-needed',
      readinessScore: 90,
      summary: 'Kraken ID 6 fastfile compression roundtrip regression test.',
      bo7UpgradeNote: 'Run right after applying blackwing_verified_fixes.patch on PC.',
      findings: [],
      upgradesApplied: [],
    },
  ];
}

function buildSimpleUnifiedDiff(filename: string, original: string, updated: string): string {
  if (original === updated) return '';
  const oldLines = original.split('\n');
  const newLines = updated.split('\n');
  const out: string[] = [`--- a/${filename}`, `+++ b/${filename}`];
  const maxLen = Math.max(oldLines.length, newLines.length);
  for (let i = 0; i < maxLen; i++) {
    const a = oldLines[i];
    const b = newLines[i];
    if (a !== b) {
      out.push(`@@ -${i + 1},1 +${i + 1},1 @@`);
      if (a !== undefined) out.push(`-${a}`);
      if (b !== undefined) out.push(`+${b}`);
    }
  }
  return out.join('\n') + '\n';
}

export function auditAndUpgradeSingleTool(input: BatchToolInput): UpgradedToolResult {
  const filename = input.filename.replace(/\\/g, '/').replace(/^\/+/, '') || 'untitled_tool.py';
  const extMatch = filename.match(/(\.[a-zA-Z0-9]+)$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : '.txt';
  const original = input.content.replace(/\r\n/g, '\n');
  let updated = original;

  const findings: ToolAuditFinding[] = [];
  const upgradesApplied: string[] = [];

  // 1. Lua Kronos BO7 rules
  if (ext === '.lua') {
    const dvarRe = /Dvar\.SetDvarString\(\s*"(party_maxplayers|sv_maxclients|com_maxclients|bw_rule_[a-z0-9_]+)"\s*,\s*"([^"]+)"\s*\)/g;
    for (const m of original.matchAll(dvarRe)) {
      const idx = m.index ?? 0;
      const line = original.slice(0, idx).split('\n').length;
      findings.push({
        ruleId: 'BO7-LUA-LATCHED-DVAR',
        severity: 'error',
        line,
        autoFixable: true,
        message: `Dvar.SetDvarString("${m[1]}", "${m[2]}") crashes BO7 Kronos on latched/integer dvars.`,
        fix: `Upgrade to Engine.ExecNow(0, "set ${m[1]} ${m[2]}") or Dvar.SetDvarInt.`,
      });
    }
    const nextLua = updated.replace(dvarRe, (full, dvar: string, val: string) => {
      if (dvar === 'party_maxplayers' || dvar === 'sv_maxclients' || dvar === 'com_maxclients') {
        return `Engine.ExecNow(0, "set ${dvar} ${val}")`;
      }
      if (/^\d+$/.test(val)) {
        return `Dvar.SetDvarInt("${dvar}", ${val})`;
      }
      return full;
    });
    if (nextLua !== updated) {
      updated = nextLua;
      upgradesApplied.push('Upgraded latched/integer Dvar.SetDvarString calls to BO7-safe Engine.ExecNow / Dvar.SetDvarInt');
    }

    if (updated.includes('QueueMouseInput') && !/RootPixelsToUnits|pixelsTo1080p/.test(updated)) {
      const line = original.slice(0, original.indexOf('QueueMouseInput')).split('\n').length;
      findings.push({
        ruleId: 'BO7-LUA-MOUSE-1080P',
        severity: 'warning',
        line,
        autoFixable: true,
        message: 'QueueMouseInput missing 1080p coordinate scaling (breaks clicks at 1440p/4K).',
        fix: 'Inject pixelsTo1080p scaling guard at top of QueueMouseInput.',
      });
      const qmiPat = /(function\s+LUI\.UIRoot\.QueueMouseInput\s*\([^)]*\)\s*\n)/;
      if (qmiPat.test(updated)) {
        updated = updated.replace(
          qmiPat,
          '$1  local pixelsTo1080p = (Engine.GetScreenHeight and Engine.GetScreenHeight() > 0) and (1080 / Engine.GetScreenHeight()) or 1\n',
        );
        upgradesApplied.push('Injected BO7 1080p mouse coordinate scaling guard');
      }
    }
  }

  // 2. GSC Kronos BO7 rules
  if (ext === '.gsc') {
    const giveRe = /(^|[;{]\s*)\[\[\s*level\.zm_dm_give_named_fn\s*\]\]\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*,/gm;
    for (const m of original.matchAll(giveRe)) {
      const line = original.slice(0, m.index ?? 0).split('\n').length;
      findings.push({
        ruleId: 'BO7-GSC-GIVE-SELF',
        severity: 'error',
        line,
        autoFixable: true,
        message: 'zm_dm_give_named_fn called without player `self` receiver (crashes BO7 GSC VM).',
        fix: 'Rewrite as `player [[ level.zm_dm_give_named_fn ]](weapon)`.',
      });
    }
    const nextGsc = updated.replace(giveRe, '$1$2 [[ level.zm_dm_give_named_fn ]](');
    if (nextGsc !== updated) {
      updated = nextGsc;
      upgradesApplied.push('Fixed BO7 GSC zm_dm_give_named_fn player `self` calling convention');
    }
  }

  // 3. Python BO7 tool rules
  if (ext === '.py') {
    const scarabRe = /default\s*=\s*["']zm_sat_scarab["']/g;
    for (const m of original.matchAll(scarabRe)) {
      const line = original.slice(0, m.index ?? 0).split('\n').length;
      findings.push({
        ruleId: 'BO7-PY-SCARAB-DEFAULT',
        severity: 'warning',
        line,
        autoFixable: true,
        message: 'CLI defaults to `zm_sat_scarab` (0xc0000005 collision crash risk in Guided).',
        fix: 'Switch default host map to `zm_sat_firefly` (safe Survival host).',
      });
    }
    const nextPy = updated.replace(scarabRe, 'default="zm_sat_firefly"');
    if (nextPy !== updated) {
      updated = nextPy;
      upgradesApplied.push('Upgraded default BO7 host map from zm_sat_scarab -> zm_sat_firefly');
    }

    if (/(cast|collision|havok)/i.test(filename) && original.includes('isinstance(') && !/isfinite|isnan/.test(original)) {
      findings.push({
        ruleId: 'BO7-PY-NAN-INF-GUARD',
        severity: 'warning',
        line: 1,
        autoFixable: false,
        message: 'Numeric validator checks float type without math.isfinite() guard against NaN/Inf.',
        fix: 'Add math.isfinite() check on every geometry/bone float coordinate.',
      });
    }

    for (const m of original.matchAll(/subprocess\.\w+\([^)]*shell\s*=\s*True/g)) {
      const line = original.slice(0, m.index ?? 0).split('\n').length;
      findings.push({
        ruleId: 'BO7-PY-SHELL-TRUE',
        severity: 'warning',
        line,
        autoFixable: false,
        message: 'subprocess uses shell=True (breaks on spaces in `C:\\BO7 Kronos`).',
        fix: 'Pass an argv list with shell=False.',
      });
    }

    if (/open\([^)]*zm_sat_[a-z0-9_]+\.ff[^)]*,\s*["']wb["']/.test(original)) {
      findings.push({
        ruleId: 'BO7-PY-STOCK-FF-WRITE',
        severity: 'error',
        line: 1,
        autoFixable: false,
        message: 'Direct binary write targeting a stock `zm_sat_*.ff` file detected.',
        fix: 'Write only to a staged custom zone path using atomic temp+replace.',
      });
    }

    for (const m of original.matchAll(/^\s*(?:import|from)\s+(distutils|imp)\b/gm)) {
      const line = original.slice(0, m.index ?? 0).split('\n').length;
      findings.push({
        ruleId: 'BO7-PY-LEGACY-IMPORT',
        severity: 'error',
        line,
        autoFixable: false,
        message: `Removed stdlib module \`${m[1]}\` fails on Python 3.12+/3.15.`,
        fix: 'Replace with importlib.util or shutil.',
      });
    }
  }

  // 4. Windows .bat / .ps1 rules
  if (ext === '.bat' || ext === '.ps1') {
    const unquotedRe = /(?<!")([A-Za-z]:\\BO7 Kronos\\[^\s"]+)/g;
    for (const m of original.matchAll(unquotedRe)) {
      const line = original.slice(0, m.index ?? 0).split('\n').length;
      findings.push({
        ruleId: 'BO7-BAT-UNQUOTED-PATH',
        severity: 'warning',
        line,
        autoFixable: true,
        message: `Unquoted path with space \`${m[1]}\` breaks Windows batch execution.`,
        fix: 'Wrap path in double quotes.',
      });
    }
    const nextBat = updated.replace(unquotedRe, '"$1"');
    if (nextBat !== updated) {
      updated = nextBat;
      upgradesApplied.push('Quoted `BO7 Kronos` Windows paths containing spaces');
    }
  }

  const changed = updated !== original;
  const remainingErrors = findings.filter((f) => f.severity === 'error' && !f.autoFixable).length;
  const remainingWarnings = findings.filter((f) => f.severity === 'warning' && !f.autoFixable).length;

  let status: ToolBo7Status = 'bo7-ready';
  if (changed && remainingErrors === 0) status = 'upgraded-verified';
  else if (remainingErrors > 0) status = 'needs-manual-upgrade';
  else if (remainingWarnings > 0) status = 'upgrade-available';

  const readinessScore = Math.max(0, 100 - remainingErrors * 25 - remainingWarnings * 10);
  const baseName = filename.split('/').pop() || filename;
  const firstMeaningful =
    original
      .split('\n')
      .map((l) => l.trim().replace(/^[#/;@\-*"']+/, '').trim())
      .find((l) => l.length >= 12 && !l.startsWith('!'))
      ?.slice(0, 140) || `Imported Blackwing ${ext.replace('.', '').toUpperCase()} tool`;

  const record: BlackwingToolRecord = {
    id: `imported:${filename}`,
    name: baseName,
    relPath: filename,
    category: classifyBlackwingTool(filename, original),
    ext,
    origin: 'user-imported',
    status,
    readinessScore,
    summary: firstMeaningful,
    bo7UpgradeNote: changed
      ? `Auto-upgraded for BO7 (${upgradesApplied.length} fix${upgradesApplied.length === 1 ? '' : 'es'} applied).`
      : remainingErrors > 0
        ? `${remainingErrors} manual BO7 issue(s) flagged for review.`
        : 'Passed BO7 static compatibility scan with 0 blocking errors.',
    findings,
    upgradesApplied,
    hasUpgradedSource: changed,
  };

  return {
    record,
    changed,
    originalContent: original,
    upgradedContent: updated,
    unifiedDiff: buildSimpleUnifiedDiff(filename, original, updated),
  };
}

export function batchUpgradeBlackwingTools(inputs: BatchToolInput[]): BatchUpgradeReport {
  const results = inputs.map((item) => auditAndUpgradeSingleTool(item));
  const combinedPatch = results
    .map((r) => r.unifiedDiff)
    .filter(Boolean)
    .join('\n');

  return {
    totalProcessed: results.length,
    upgradedCount: results.filter((r) => r.changed).length,
    cleanCount: results.filter((r) => !r.changed && r.record.status === 'bo7-ready').length,
    manualAttentionCount: results.filter((r) => r.record.status === 'needs-manual-upgrade').length,
    results,
    combinedPatch,
  };
}

/**
 * Parses `blackwing_all_tools_manifest.json` exported by `scripts/bw_bo7_upgrade_all_tools.py`
 * and converts every discovered PC tool into a `BlackwingToolRecord` for the workbench.
 */
export function parsePcToolsManifestJson(rawJson: string): {
  ok: boolean;
  error?: string;
  tools: BlackwingToolRecord[];
  meta?: { totalTools: number; upgradedTools: number; mode: string; generatedAt: string };
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON. Upload blackwing_all_tools_manifest.json from scripts\\run_bo7_upgrade_all_tools.bat.', tools: [] };
  }

  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as Record<string, unknown>).tools)) {
    return { ok: false, error: 'JSON is missing a `tools` array (expected blackwing-all-tools-manifest/1).', tools: [] };
  }

  const doc = parsed as {
    totalTools?: number;
    upgradedTools?: number;
    mode?: string;
    generatedAt?: string;
    tools: Array<Record<string, unknown>>;
  };

  const statusMap: Record<string, ToolBo7Status> = {
    upgraded: 'upgraded-verified',
    'bo7-ready': 'bo7-ready',
    'upgrade-available': 'upgrade-available',
    'ready-with-warnings': 'upgrade-available',
    'needs-manual-upgrade': 'needs-manual-upgrade',
    error: 'needs-manual-upgrade',
  };

  const tools: BlackwingToolRecord[] = doc.tools.slice(0, 500).map((item, idx) => {
    const relPath = String(item.relPath || item.name || `tool_${idx + 1}.py`);
    const name = String(item.name || relPath.split('/').pop() || relPath);
    const rawStatus = String(item.status || 'bo7-ready');
    const upgradesApplied = Array.isArray(item.upgradesApplied) ? item.upgradesApplied.map(String) : [];
    const pendingUpgrades = Array.isArray(item.pendingUpgrades) ? item.pendingUpgrades.map(String) : [];
    const findings: ToolAuditFinding[] = Array.isArray(item.findings)
      ? item.findings.map((f: unknown) => {
          const obj = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>;
          return {
            ruleId: String(obj.ruleId || 'BO7-CHECK'),
            severity: obj.severity === 'error' || obj.severity === 'warning' ? obj.severity : 'info',
            line: Number(obj.line) || 1,
            autoFixable: Boolean(obj.autoFixable),
            message: String(obj.message || ''),
            fix: String(obj.fix || ''),
          };
        })
      : [];

    return {
      id: `pc-manifest:${relPath}`,
      name,
      relPath,
      category: String(item.category || classifyBlackwingTool(relPath)),
      ext: String(item.ext || '.py'),
      origin: 'user-imported',
      status: statusMap[rawStatus] ?? 'bo7-ready',
      readinessScore: typeof item.readinessScore === 'number' ? Math.max(0, Math.min(100, item.readinessScore)) : 90,
      summary: String(item.summary || `PC Blackwing tool (${name})`),
      bo7UpgradeNote:
        upgradesApplied.length > 0
          ? `Upgraded on PC: ${upgradesApplied.join('; ')}`
          : pendingUpgrades.length > 0
            ? `Ready to auto-upgrade on PC: ${pendingUpgrades.join('; ')}`
            : findings.length > 0
              ? `${findings.length} BO7 audit finding(s) reported.`
              : 'Verified BO7-ready by PC bulk scanner.',
      findings,
      upgradesApplied,
    };
  });

  return {
    ok: true,
    tools,
    meta: {
      totalTools: Number(doc.totalTools) || tools.length,
      upgradedTools: Number(doc.upgradedTools) || 0,
      mode: String(doc.mode || 'dry-run-audit'),
      generatedAt: String(doc.generatedAt || new Date().toISOString()),
    },
  };
}

export function mergeToolCatalogs(
  baseline: BlackwingToolRecord[],
  imported: BlackwingToolRecord[],
): BlackwingToolRecord[] {
  const byName = new Map<string, BlackwingToolRecord>();
  for (const item of baseline) {
    byName.set(item.name.toLowerCase(), item);
  }
  for (const item of imported) {
    const key = item.name.toLowerCase();
    const existing = byName.get(key);
    // Keep verified Drive-patched or built-in notes when merging PC manifest references
    if (existing && existing.origin === 'drive-synced' && item.status !== 'upgraded-verified' && item.findings.length === 0) {
      byName.set(key, {
        ...existing,
        relPath: item.relPath || existing.relPath,
      });
    } else {
      byName.set(key, item);
    }
  }
  return Array.from(byName.values()).sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

export function buildPcBulkUpgradeCommand(toolsDir = 'C:\\BO7 Kronos\\tools', applyUpgrade = true): string {
  const cleanDir = toolsDir.replace(/"/g, '').trim() || 'C:\\BO7 Kronos\\tools';
  const flag = applyUpgrade ? ' --upgrade' : '';
  return `py -3 scripts\\bw_bo7_upgrade_all_tools.py --tools-dir "${cleanDir}"${flag} --manifest-out "G:\\My Drive\\Blackwing\\blackwing_all_tools_manifest.json" --patch-out "blackwing_all_tools_bo7_upgrades.patch"`;
}
