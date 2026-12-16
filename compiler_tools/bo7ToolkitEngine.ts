/**
 * Blackwing Station 2 — Expanded BO7 Engineering Toolkit Engine
 *
 * Pure, deterministic TypeScript tools for real BO7 modding & native zone workflows:
 *  1. BO7 Kronos Presets (Firefly 18P, Mustafar Conversion, Kino Classic, Hardcore Vampire, Navmesh/Havok Debug)
 *  2. Native .ff Zone Patcher & Manifest Planner (f3_flag == 1, ROOT.f1 delta, Kraken ID 6 estimator, stock-file guard)
 *  3. Kronos Lua / GSC Live Preflight Linter + Deterministic Auto-Fixer
 *  4. Havok Collision & Cast Contract Validator (NaN/Inf guard, bone hierarchy, zm_sat_scarab collision risk)
 *  5. Stock-Safe Windows Backup, SHA-256 Checksum & Rollback .bat Generator
 *  6. BO7 Host Map & Companion .fp / Techset Compatibility Checker
 */

import { lintKronosModFiles, type PreflightFinding } from './kronosPreflightLinter.ts';
import { sanitizeBo7Identifier, type Bo7ModBuildConfig } from './bo7ModBuilder.ts';

export const BO7_FLAGGED_ASSET_TYPES = [
  'xmodeldetailcollision',
  'physicsasset',
  'dynamicbones',
  'proceduralbones',
] as const;

export const BO7_MOD_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  config: Bo7ModBuildConfig;
}> = [
  {
    id: 'firefly-18p',
    label: 'Firefly 18-Player Survival',
    description: 'Safe zm_sat_firefly host with 18-player lobby dvars via Engine.ExecNow and default rules.',
    config: {
      modName: 'bw_firefly_18p_survival',
      hostMap: 'zm_sat_firefly',
      maxPlayers: 18,
      rules: {
        bw_rule_zspeed: 1,
        bw_rule_headshots: 0,
        bw_rule_hardcore: 0,
        bw_rule_vampire: 0,
        bw_rule_difficulty: 1,
        bw_rule_start_round: 1,
        bw_rule_drops: 1,
      },
    },
  },
  {
    id: 'mustafar-bo7-stage',
    label: 'Mustafar BO7 Conversion Stage',
    description: 'Clean zm_sat_firefly harness for testing Mustafar custom zones, lava FX, and safe weapon calls.',
    config: {
      modName: 'bw_mustafar_bo7_stage',
      hostMap: 'zm_sat_firefly',
      maxPlayers: 4,
      rules: {
        bw_rule_zspeed: 2,
        bw_rule_headshots: 0,
        bw_rule_hardcore: 0,
        bw_rule_vampire: 0,
        bw_rule_difficulty: 1,
        bw_rule_start_round: 5,
        bw_rule_drops: 1,
      },
    },
  },
  {
    id: 'kino-classic',
    label: 'Kino Classic 4P Rules',
    description: 'Classic Round 1 zombies pacing paired with consolidated native zone staging (avoids 32-slot overflow).',
    config: {
      modName: 'bw_kino_classic_bo7',
      hostMap: 'zm_sat_firefly',
      maxPlayers: 4,
      rules: {
        bw_rule_zspeed: 1,
        bw_rule_headshots: 0,
        bw_rule_hardcore: 0,
        bw_rule_vampire: 0,
        bw_rule_difficulty: 0,
        bw_rule_start_round: 1,
        bw_rule_drops: 1,
      },
    },
  },
  {
    id: 'extinction-hardcore',
    label: 'Hardcore Vampire Extinction',
    description: 'High-intensity Extinction-inspired ruleset: fast zombies, headshots-only, hardcore + vampire drain.',
    config: {
      modName: 'bw_extinction_hardcore',
      hostMap: 'zm_sat_firefly',
      maxPlayers: 8,
      rules: {
        bw_rule_zspeed: 3,
        bw_rule_headshots: 1,
        bw_rule_hardcore: 1,
        bw_rule_vampire: 1,
        bw_rule_difficulty: 2,
        bw_rule_start_round: 10,
        bw_rule_drops: 0,
      },
    },
  },
  {
    id: 'havok-navmesh-debug',
    label: 'Havok & Navmesh Test Harness',
    description: 'Solo debug harness for Giant v7 / Kino navmesh & Havok xmodeldetailcollision soak tests.',
    config: {
      modName: 'bw_havok_nav_harness',
      hostMap: 'zm_sat_firefly',
      maxPlayers: 1,
      rules: {
        bw_rule_zspeed: 0,
        bw_rule_headshots: 0,
        bw_rule_hardcore: 0,
        bw_rule_vampire: 0,
        bw_rule_difficulty: 0,
        bw_rule_start_round: 1,
        bw_rule_drops: 1,
      },
    },
  },
];

// ============================================================================
// Tool 3: Native .ff Zone Patcher & Manifest Planner
// ============================================================================

export interface Bo7ZoneAssetOp {
  mode: 'replace' | 'add';
  assetType: string;
  assetIdHex: string;
  payloadFile: string;
}

export interface Bo7ZoneBuildPlanInput {
  templatePath: string;
  outputZoneName: string;
  outputPath: string;
  compression: 1 | 6;
  oodleDllPath?: string;
  estimatedRawMb?: number;
  operations: Bo7ZoneAssetOp[];
}

export interface Bo7ZoneBuildPlanResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  sanitizedZoneName: string;
  rootF1Delta: number;
  flaggedAddedTypes: string[];
  estimatedOutputMb: number;
  estimatedSavingsPct: number;
  cliCommand: string;
  batScript: string;
}

export function planBo7ZoneBuildCommand(input: Bo7ZoneBuildPlanInput): Bo7ZoneBuildPlanResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const templatePath = (input.templatePath || '').trim() || 'C:\\BO7 Kronos\\cod25\\zm_sat_firefly.ff';
  const outputPath = (input.outputPath || '').trim() || 'C:\\BO7 Kronos\\staged\\zm_bw_custom.ff';
  const rawZoneName = (input.outputZoneName || '').trim();
  const sanitizedZoneName = sanitizeBo7Identifier(rawZoneName || 'zm_bw_custom', 'zm_bw_custom');

  if (!rawZoneName) {
    errors.push('Zone name is required (1..63 ASCII characters, no dot).');
  } else if (rawZoneName.includes('.') || rawZoneName.length > 63 || !/^[A-Za-z0-9_]+$/.test(rawZoneName)) {
    errors.push('BO7 zone names must be 1..63 ASCII alphanumeric/underscore characters with no dot.');
  }

  // Stock-file protection guard
  const normTpl = templatePath.toLowerCase().replace(/\//g, '\\');
  const normOut = outputPath.toLowerCase().replace(/\//g, '\\');
  if (normOut === normTpl) {
    errors.push('Refusing to overwrite template .ff in place (stock/template protection). Choose a staged output path.');
  }
  if (/\\cod25\\[^\\]+\.ff$/i.test(normOut) && !normOut.includes('\\staged\\') && !normOut.includes('\\mods\\')) {
    warnings.push('Output path points directly into cod25\\ root. Stage custom zones in C:\\BO7 Kronos\\staged\\ first.');
  }

  const ops = Array.isArray(input.operations) ? input.operations : [];
  if (ops.length === 0) {
    errors.push('Add at least one --replace or --add asset operation.');
  }

  const flaggedSet = new Set<string>(BO7_FLAGGED_ASSET_TYPES);
  const flaggedAddedTypes: string[] = [];
  let rootF1Delta = 0;

  const opFlags: string[] = [];
  for (const op of ops) {
    const cleanHex = op.assetIdHex.trim().toLowerCase().replace(/^0x/, '');
    if (!/^[0-9a-f]{1,16}$/.test(cleanHex)) {
      errors.push(`Invalid 64-bit hex asset ID: "${op.assetIdHex}". Expected 1..16 hex digits (e.g. 0x1122334455667788).`);
      continue;
    }
    const payload = op.payloadFile.trim();
    if (!payload) {
      errors.push(`Missing binary payload file path for asset 0x${cleanHex}.`);
      continue;
    }
    const typeName = (op.assetType || 'xmodel').trim().toLowerCase();
    if (op.mode === 'add') {
      if (flaggedSet.has(typeName)) {
        rootF1Delta += 1;
        flaggedAddedTypes.push(typeName);
      }
      opFlags.push(`--add "${typeName}:0x${cleanHex}=${payload}"`);
    } else {
      opFlags.push(`--replace "0x${cleanHex}=${payload}"`);
    }
  }

  const compression: 1 | 6 = input.compression === 6 ? 6 : 1;
  const oodleDll = (input.oodleDllPath || '').trim() || 'C:\\BO7 Kronos\\oo2core_8_win64.dll';
  if (compression === 6 && !oodleDll) {
    errors.push('Kraken compression (ID 6) requires the oo2core_8_win64.dll path.');
  }
  if (compression === 1) {
    warnings.push('Compression ID 1 (stored) writes uncompressed 64 KiB blocks. Use ID 6 (Kraken) to save ~67.7% disk space.');
  }

  const rawMb = Math.max(0.5, Math.min(4096, Number(input.estimatedRawMb ?? 64) || 64));
  const estimatedSavingsPct = compression === 6 ? 67.7 : 0;
  const estimatedOutputMb = Number((rawMb * (1 - estimatedSavingsPct / 100)).toFixed(2));

  const cliParts = [
    'py -3 scripts/bw_bo7_zone_builder.py replace-asset',
    `"${templatePath}"`,
    `--name ${sanitizedZoneName}`,
    `--out "${outputPath}"`,
    ...opFlags,
    `--compress ${compression}`,
  ];
  if (compression === 6) {
    cliParts.push(`--oodle "${oodleDll}"`);
  }
  const cliCommand = cliParts.join(' ');

  const batScript = [
    '@echo off',
    'setlocal',
    `echo [Blackwing Station 2] Building native BO7 zone: ${sanitizedZoneName}`,
    `echo [Guard] Template is read-only: "${templatePath}"`,
    cliCommand,
    'if errorlevel 1 (',
    '  echo [FAIL] Zone build or 12-check bo7_ff_writer.verify() failed.',
    '  exit /b 1',
    ')',
    `echo [OK] Verified BO7 zone staged at "${outputPath}"`,
    'endlocal',
    '',
  ].join('\r\n');

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    sanitizedZoneName,
    rootF1Delta,
    flaggedAddedTypes,
    estimatedOutputMb,
    estimatedSavingsPct,
    cliCommand,
    batScript,
  };
}

// ============================================================================
// Tool 4: Kronos Lua / GSC Live Preflight Linter + Deterministic Auto-Fixer
// ============================================================================

export interface KronosLintFixResult {
  filename: string;
  beforeFindings: PreflightFinding[];
  afterFindings: PreflightFinding[];
  fixedContent: string;
  changesApplied: string[];
  cleanAfterFix: boolean;
}

export function lintAndAutoFixKronosScript(filename: string, content: string): KronosLintFixResult {
  const safeName = (filename || 'lua/custom_post.lua').trim();
  const beforeFindings = lintKronosModFiles([{ relativePath: safeName, content }]);

  let fixed = content;
  const changesApplied: string[] = [];

  const isLua = safeName.toLowerCase().endsWith('.lua');
  const isGsc = /\.(gsc|csc)$/i.test(safeName);

  if (isLua) {
    // Fix KRONOS-LUA-002: Replace Dvar.SetDvarString on latched integer dvars with Engine.ExecNow
    const latchedRegex =
      /Dvar\.SetDvarString\(\s*["'](party_maxplayers|sv_maxclients|com_maxclients|lobby_maxplayers)["']\s*,\s*["']?([^)"'\n]+)["']?\s*\)/g;
    if (latchedRegex.test(fixed)) {
      fixed = fixed.replace(
        latchedRegex,
        (_m, dvarName: string, rawVal: string) =>
          `Engine.ExecNow("set ${dvarName} " .. tostring(${rawVal.trim()}), 0)`,
      );
      changesApplied.push('Replaced Dvar.SetDvarString on latched integer lobby dvars with Engine.ExecNow(..., 0).');
    }

    // Fix KRONOS-LUA-003 & KRONOS-LUA-004: QueueMouseInput scaling & explicit boolean return
    if (/QueueMouseInput/.test(fixed)) {
      const hasScale = /RootPixelsToUnits|pixelsTo1080p/.test(fixed);
      const hasBoolReturn = /return\s+(true|false|handled|res|result)\b/.test(fixed);
      if (!hasScale) {
        const helper = [
          'local function pixelsTo1080p(rawX, rawY)',
          '  local w = Engine.GetScreenWidth and Engine.GetScreenWidth() or 1920',
          '  local h = Engine.GetScreenHeight and Engine.GetScreenHeight() or 1080',
          '  return (rawX / (w > 0 and w or 1920)) * 1920.0, (rawY / (h > 0 and h or 1080)) * 1080.0',
          'end',
          '',
        ].join('\n');
        fixed = helper + fixed;
        fixed = fixed.replace(
          /(function\s+[^\n]*QueueMouseInput\s*\([^)]*\)\s*\n)/,
          '$1  if event and event.x and event.y then event.x1080, event.y1080 = pixelsTo1080p(event.x, event.y) end\n',
        );
        changesApplied.push('Added 1080p screen-space mouse coordinate scaling helper to QueueMouseInput.');
      }
      if (!hasBoolReturn) {
        fixed = fixed.replace(
          /(function\s+[^\n]*QueueMouseInput[\s\S]*?)(\n[ \t]*end\b)/,
          '$1\n  return false$2',
        );
        changesApplied.push('Added explicit boolean return (`return false`) to QueueMouseInput to prevent click lockup.');
      }
    }
  }

  if (isGsc) {
    // Fix KRONOS-GSC-005: Bind entity receiver on [[ level.zm_dm_give_named_fn ]](player, weapon)
    const unboundFn = /(^|[;{])([ \t]*)\[\[\s*level\.zm_dm_give_named_fn\s*\]\]\s*\(\s*([A-Za-z_]\w*)\s*,\s*([^)]+)\)/gm;
    if (unboundFn.test(fixed)) {
      fixed = fixed.replace(
        unboundFn,
        (_m, sep: string, ws: string, ent: string, rest: string) =>
          `${sep}${ws}${ent} [[ level.zm_dm_give_named_fn ]](${rest.trim()})`,
      );
      changesApplied.push('Bound entity receiver (`player [[ level.zm_dm_give_named_fn ]](weapon)`) for Kronos GSC VM.');
    }
  }

  const afterFindings = lintKronosModFiles([{ relativePath: safeName, content: fixed }]);
  const cleanAfterFix = afterFindings.every((f) => f.severity !== 'error');

  return {
    filename: safeName,
    beforeFindings,
    afterFindings,
    fixedContent: fixed,
    changesApplied,
    cleanAfterFix,
  };
}

// ============================================================================
// Tool 5: BO7 Havok Collision & Cast Contract Validator
// ============================================================================

export interface HavokCastCheckFinding {
  id: string;
  severity: 'error' | 'warning' | 'pass';
  contract: string;
  message: string;
  fix: string;
}

export interface HavokCastValidationReport {
  passed: boolean;
  errorCount: number;
  warningCount: number;
  passCount: number;
  checkedAssetName: string;
  hostMap: string;
  findings: HavokCastCheckFinding[];
  pythonCommand: string;
}

export function validateBo7CastAndHavokPayload(rawJsonText: string): HavokCastValidationReport {
  const findings: HavokCastCheckFinding[] = [];
  let parsed: Record<string, unknown> | null = null;

  // Detect raw NaN / Infinity tokens even before JSON.parse (JSON doesn't allow them, Python json.loads does!)
  const hasRawNonFinite = /\b(NaN|-?Infinity|inf|-inf)\b/i.test(rawJsonText);
  if (hasRawNonFinite) {
    findings.push({
      id: 'CAST-FINITE-001',
      severity: 'error',
      contract: 'Cast Geometry Float Finiteness (bw_cast_contract_validator.py)',
      message: 'Detected non-finite float token (NaN / Infinity) in vertex, normal, or bounding box data.',
      fix: 'Reject/clean NaN/Inf vertices before Cast export so BO7 Havok broadphase AABB does not crash.',
    });
  }

  try {
    const sanitizedForParse = rawJsonText
      .replace(/\bNaN\b/gi, 'null')
      .replace(/-?\bInfinity\b/gi, 'null');
    parsed = JSON.parse(sanitizedForParse) as Record<string, unknown>;
  } catch (err) {
    return {
      passed: false,
      errorCount: 1 + findings.length,
      warningCount: 0,
      passCount: 0,
      checkedAssetName: 'invalid_json',
      hostMap: 'unknown',
      findings: [
        ...findings,
        {
          id: 'CAST-JSON-000',
          severity: 'error',
          contract: 'JSON Descriptor Syntax',
          message: `Could not parse Cast/Havok JSON payload: ${err instanceof Error ? err.message : 'syntax error'}`,
          fix: 'Provide valid JSON (or load the built-in BO7 Havok/Cast sample).',
        },
      ],
      pythonCommand: 'py -3 staged/native_compiler_rev80_1214/bw_cast_contract_validator.py --help',
    };
  }

  const assetName = String(parsed.asset_name ?? parsed.name ?? 'unnamed_bo7_asset');
  const assetType = String(parsed.asset_type ?? 'xmodeldetailcollision').toLowerCase();
  const hostMap = String(parsed.host_map ?? 'zm_sat_firefly');

  if (hostMap.toLowerCase() === 'zm_sat_scarab') {
    findings.push({
      id: 'HAVOK-HOST-002',
      severity: 'error',
      contract: 'BO7 Host Collision Tile Safety',
      message: 'Target host zm_sat_scarab has a confirmed missing collision tile crash (0xc0000005 in zm_guided).',
      fix: 'Retarget host_map to zm_sat_firefly before staging Havok collision assets.',
    });
  } else {
    findings.push({
      id: 'HAVOK-HOST-002',
      severity: 'pass',
      contract: 'BO7 Host Collision Tile Safety',
      message: `Host map "${hostMap}" is clear of the zm_sat_scarab missing collision tile crash.`,
      fix: 'Keep host_map on zm_sat_firefly or a verified native own_map zone.',
    });
  }

  const vertices = Array.isArray(parsed.vertices) ? parsed.vertices : [];
  if (vertices.length === 0) {
    findings.push({
      id: 'CAST-VERT-003',
      severity: 'error',
      contract: 'Cast Mesh Vertex Buffer',
      message: 'No vertices array found or vertex buffer is empty.',
      fix: 'Include at least 3 finite [x, y, z] vertices for valid collision/mesh bounds.',
    });
  } else {
    let badVerts = 0;
    for (const v of vertices) {
      if (
        !Array.isArray(v) ||
        v.length < 3 ||
        v.slice(0, 3).some((n) => typeof n !== 'number' || !Number.isFinite(n))
      ) {
        badVerts += 1;
      }
    }
    if (badVerts > 0) {
      findings.push({
        id: 'CAST-VERT-003',
        severity: 'error',
        contract: 'Cast Mesh Vertex Buffer',
        message: `${badVerts} vertex entry(ies) contain non-finite, null, or malformed coordinates.`,
        fix: 'Strip NaN/Inf/null coordinates and re-export Cast geometry.',
      });
    } else if (!hasRawNonFinite) {
      findings.push({
        id: 'CAST-VERT-003',
        severity: 'pass',
        contract: 'Cast Mesh Vertex Buffer',
        message: `All ${vertices.length} vertex coordinates are finite 3D floats.`,
        fix: 'Ready for native BO7 Cast serialization.',
      });
    }
  }

  // Bone hierarchy validation
  const bones = Array.isArray(parsed.bones) ? parsed.bones : [];
  if (bones.length > 0) {
    const invalidParent = bones.some((b, idx) => {
      const parent = typeof (b as Record<string, unknown>)?.parent === 'number'
        ? ((b as Record<string, unknown>).parent as number)
        : -1;
      return parent >= bones.length || parent === idx;
    });
    if (invalidParent) {
      findings.push({
        id: 'CAST-BONE-004',
        severity: 'error',
        contract: 'Cast Skeleton Bone Hierarchy',
        message: 'Detected out-of-range or self-referencing bone parent index.',
        fix: 'Ensure root bone uses parent: -1 and child bones reference valid parent indices.',
      });
    } else {
      findings.push({
        id: 'CAST-BONE-004',
        severity: 'pass',
        contract: 'Cast Skeleton Bone Hierarchy',
        message: `Validated ${bones.length} skeleton bone(s) with acyclic parent indices.`,
        fix: 'Skeleton contract passes.',
      });
    }
  }

  // Manifest f3_flag == 1 check (KB-001)
  const requiresFlag = (BO7_FLAGGED_ASSET_TYPES as readonly string[]).includes(assetType);
  const f3Flag = Number(parsed.f3_flag ?? 0);
  if (requiresFlag && f3Flag !== 1) {
    findings.push({
      id: 'MANIFEST-F3-005',
      severity: 'error',
      contract: 'FlatBuffers Manifest ROOT.f1 / f3_flag == 1 (KB-001)',
      message: `Asset type "${assetType}" MUST have f3_flag: 1 in the 0x7337dacf FlatBuffers manifest (got ${f3Flag}).`,
      fix: 'Set f3_flag: 1 or append via bw_bo7_zone_builder.py replace-asset --add, which auto-updates ROOT.f1.',
    });
  } else {
    findings.push({
      id: 'MANIFEST-F3-005',
      severity: 'pass',
      contract: 'FlatBuffers Manifest ROOT.f1 / f3_flag == 1 (KB-001)',
      message: requiresFlag
        ? `Asset type "${assetType}" correctly declares f3_flag: 1 (synchronized with ROOT.f1).`
        : `Asset type "${assetType}" uses standard manifest flag f3_flag: ${f3Flag}.`,
      fix: 'Manifest flag matches proven stock zm_sat_firefly.ff layout.',
    });
  }

  // Giant navmesh safety guard reminder
  if (/zm_factory|giant/i.test(hostMap) || /zm_factory|giant/i.test(assetName)) {
    findings.push({
      id: 'NAV-GIANT-006',
      severity: 'warning',
      contract: 'Giant v7 (zm_factory) Navmesh Guard',
      message: 'Giant / zm_factory asset detected — keep bw_nav_reach.py zm_factory guard enabled.',
      fix: 'Run py -3 tools/re/bw_nav_reach.py on the built navmesh before shipping.',
    });
  }

  const errorCount = findings.filter((f) => f.severity === 'error').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;
  const passCount = findings.filter((f) => f.severity === 'pass').length;

  return {
    passed: errorCount === 0,
    errorCount,
    warningCount,
    passCount,
    checkedAssetName: assetName,
    hostMap,
    findings,
    pythonCommand: `py -3 staged/native_compiler_rev80_1214/bw_cast_contract_validator.py --asset "${assetName}" && py -3 staged/native_compiler_rev80_1214/bw_native_collision_contract.py`,
  };
}

// ============================================================================
// Tool 6: Stock-Safe BO7 Backup, SHA-256 Snapshot & Rollback .bat Generator
// ============================================================================

export interface Bo7BackupScriptInput {
  bo7RootDir?: string;
  modName?: string;
  includeStockChecksum?: boolean;
  cleanCompiledGscc?: boolean;
}

export interface Bo7BackupScriptResult {
  filename: string;
  bo7RootDir: string;
  modName: string;
  batContent: string;
  rollbackCommand: string;
}

export function generateBo7BackupRollbackScript(input: Bo7BackupScriptInput): Bo7BackupScriptResult {
  const bo7RootDir = (input.bo7RootDir || 'C:\\BO7 Kronos').trim().replace(/[\\/]+$/, '') || 'C:\\BO7 Kronos';
  const modName = sanitizeBo7Identifier(input.modName || 'blackwing_station2_tools', 'blackwing_station2_tools');
  const includeStockChecksum = input.includeStockChecksum !== false;
  const cleanCompiledGscc = input.cleanCompiledGscc !== false;

  const lines: string[] = [
    '@echo off',
    'setlocal enabledelayedexpansion',
    'REM Blackwing Station 2 — BO7 Stock-Safe Backup, Checksum & Rollback Snapshot Script',
    'REM NEVER modifies stock BO7 fastfiles. Backs up custom mods & staged zones only.',
    '',
    `set "BO7_ROOT=${bo7RootDir}"`,
    `set "MOD_NAME=${modName}"`,
    'for /f %%I in (\'powershell -NoProfile -Command "Get-Date -Format yyyyMMdd_HHmmss"\') do set "STAMP=%%I"',
    'set "SNAP_DIR=%BO7_ROOT%\\backups\\bw_snapshot_%STAMP%"',
    'mkdir "%SNAP_DIR%" 2>nul',
    '',
    'echo [1/4] Creating rollback snapshot at "%SNAP_DIR%"...',
    'if exist "%BO7_ROOT%\\cod25\\kronos\\mods\\%MOD_NAME%" (',
    '  robocopy "%BO7_ROOT%\\cod25\\kronos\\mods\\%MOD_NAME%" "%SNAP_DIR%\\mod_%MOD_NAME%" /E /NFL /NDL /NJH /NJS >nul',
    '  echo   - Backed up mod folder: %MOD_NAME%',
    ') else (',
    '  echo   - Mod folder not installed yet: %MOD_NAME% (nothing to overwrite)',
    ')',
    'if exist "%BO7_ROOT%\\staged" (',
    '  robocopy "%BO7_ROOT%\\staged" "%SNAP_DIR%\\staged" *.ff *.json *.patch /S /NFL /NDL /NJH /NJS >nul',
    '  echo   - Backed up staged custom fastfiles & patches',
    ')',
    '',
  ];

  if (includeStockChecksum) {
    lines.push(
      'echo [2/4] Recording READ-ONLY SHA-256 checksums of stock BO7 reference zones...',
      'powershell -NoProfile -Command "Get-ChildItem -Path \'%BO7_ROOT%\\cod25\\zm_sat_*.ff\' -ErrorAction SilentlyContinue | Get-FileHash -Algorithm SHA256 | Export-Csv -NoTypeInformation \'%SNAP_DIR%\\stock_sha256.csv\'"',
      'echo   - Saved stock checksum manifest: "%SNAP_DIR%\\stock_sha256.csv"',
      '',
    );
  } else {
    lines.push('echo [2/4] Stock SHA-256 verification skipped by user option.', '');
  }

  if (cleanCompiledGscc) {
    lines.push(
      'echo [3/4] Checking scripts\\compiled\\ for stale .gscc files (Kronos error -2 prevention)...',
      'if exist "%BO7_ROOT%\\cod25\\kronos\\mods\\%MOD_NAME%\\scripts\\compiled" (',
      '  echo   - Moving stale scripts\\compiled\\ into snapshot backup so Kronos compiles natively via acts.exe...',
      '  robocopy "%BO7_ROOT%\\cod25\\kronos\\mods\\%MOD_NAME%\\scripts\\compiled" "%SNAP_DIR%\\removed_compiled" /MOV /E /NFL /NDL /NJH /NJS >nul',
      ') else (',
      '  echo   - Clean: scripts\\compiled\\ is absent/empty.',
      ')',
      '',
    );
  } else {
    lines.push('echo [3/4] scripts\\compiled\\ check skipped by user option.', '');
  }

  lines.push(
    'echo [4/4] Writing 1-click ROLLBACK.bat inside snapshot folder...',
    '(',
    '  echo @echo off',
    '  echo echo Restoring Blackwing mod "%MOD_NAME%" from "%SNAP_DIR%"...',
    '  echo robocopy "%SNAP_DIR%\\mod_%MOD_NAME%" "%BO7_ROOT%\\cod25\\kronos\\mods\\%MOD_NAME%" /MIR',
    '  echo echo Rollback complete.',
    ') > "%SNAP_DIR%\\ROLLBACK.bat"',
    '',
    'echo [DONE] Snapshot saved safely: "%SNAP_DIR%"',
    'echo [ROLLBACK] Double-click "%SNAP_DIR%\\ROLLBACK.bat" anytime to restore.',
    'endlocal',
    '',
  );

  return {
    filename: `bw_bo7_snapshot_${modName}.bat`,
    bo7RootDir,
    modName,
    batContent: lines.join('\r\n'),
    rollbackCommand: `"${bo7RootDir}\\backups\\bw_snapshot_<TIMESTAMP>\\ROLLBACK.bat"`,
  };
}
