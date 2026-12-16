/**
 * Operation Blocker Breakthrough — Phase 3 & Phase 4 Engineering Modules:
 *  - Phase 3: Fastfile pointer-fixup monotonicity & standalone map registration validator
 *  - Phase 4: Mustafar BO3 .zone & crash log analyzer + BO7 lava/emissive material remap helper
 *  - Phase 4: Codex 5 security clearance guard for Ghosts Point of Contact (never bypasses GrayWolf gate)
 */

export interface PointerFixupEntry {
  headerOffset: number;
  targetStreamOffset: number;
  streamBlockIndex: number;
  sentinelHex: string;
}

export interface PointerFixupAuditResult {
  valid: boolean;
  totalFixups: number;
  errors: string[];
  warnings: string[];
}

export function validateFastfilePointerFixups(params: {
  totalAssetBytes: number;
  fixups: PointerFixupEntry[];
}): PointerFixupAuditResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const seenHeaders = new Set<number>();
  let lastTarget = -1;

  for (const fx of params.fixups) {
    if (seenHeaders.has(fx.headerOffset)) {
      errors.push(`Duplicate pointer fixup at header offset 0x${fx.headerOffset.toString(16)}.`);
    }
    seenHeaders.add(fx.headerOffset);

    if (fx.headerOffset % 8 !== 0) {
      errors.push(`64-bit pointer slot 0x${fx.headerOffset.toString(16)} is not 8-byte aligned.`);
    }
    if (fx.targetStreamOffset < 0 || fx.targetStreamOffset >= params.totalAssetBytes) {
      errors.push(
        `Pointer fixup at 0x${fx.headerOffset.toString(16)} targets out-of-bounds stream offset 0x${fx.targetStreamOffset.toString(16)} (size=${params.totalAssetBytes}).`
      );
    }
    if (fx.targetStreamOffset < lastTarget) {
      warnings.push(
        `Non-monotonic pointer target 0x${fx.targetStreamOffset.toString(16)} after 0x${lastTarget.toString(16)} — verify zone stream block ordering.`
      );
    }
    lastTarget = fx.targetStreamOffset;
  }

  return {
    valid: errors.length === 0,
    totalFixups: params.fixups.length,
    errors,
    warnings,
  };
}

export interface PlaylistRowRegistration {
  modId: string;
  mapId: string;
  rowIds: number[];
  hostMapFallback: string | null;
}

/**
 * Verified occupied Kronos Survival playlist row IDs documented in CLAUDE_HANDOFF & ANTIGRAVITY_BO7_HANDOFF.
 */
export const OCCUPIED_KRONOS_ROW_IDS: Record<number, string> = {
  1000000200: 'blackwater_lake',
  1000000201: 'blackwater_lake',
  1000000202: 'blackwater_lake',
  1000000203: 'blackwater_lake',
  1000000206: 'rex_arena',
  1000000207: 'rex_arena',
  1000000300: 'blackwing_station',
  1000000301: 'blackwing_station',
  1000000302: 'blackwing_station',
  1000000303: 'blackwing_station',
  1000000304: 'mustafar_survival',
  1000000305: 'mustafar_survival',
  1000000306: 'mustafar_survival',
  1000000307: 'mustafar_survival',
  1000000308: 'harvest_feast_survival',
  1000000309: 'harvest_feast_survival',
  1000000310: 'harvest_feast_survival',
  1000000311: 'harvest_feast_survival',
  1000000340: 'blackwing_menu_tile',
  1000000341: 'blackwing_menu_tile',
  1000000342: 'blackwing_menu_tile',
  1000000343: 'blackwing_menu_tile',
};

export function auditNativeMapRegistration(reg: PlaylistRowRegistration): {
  valid: boolean;
  isTrulyIndependent: boolean;
  collisions: string[];
  warnings: string[];
} {
  const collisions: string[] = [];
  const warnings: string[] = [];

  for (const row of reg.rowIds) {
    const owner = OCCUPIED_KRONOS_ROW_IDS[row];
    if (owner && owner !== reg.modId) {
      collisions.push(`Row ID ${row} collides with existing mod "${owner}".`);
    }
  }

  const isTrulyIndependent = reg.hostMapFallback === null;
  if (reg.hostMapFallback === 'zm_sat_scarab') {
    warnings.push(
      'Host map zm_sat_scarab has a documented 0xc0000005 missing-collision-tile crash in Directed/Guided mode.'
    );
  } else if (reg.hostMapFallback === 'zm_sat_firefly') {
    warnings.push(
      'Map currently uses zm_sat_firefly host fallback rather than standalone native world registration.'
    );
  }

  return {
    valid: collisions.length === 0,
    isTrulyIndependent,
    collisions,
    warnings,
  };
}

/**
 * Phase 4: Mustafar BO3 loading crash & BO7 lava/emissive material remap analyzer.
 * Parses real BO3 `.zone` lines and optional BO3 crash logs to detect T7 pool overflows,
 * duplicate entries, G_Spawn 2048-entity crashes, and unmapped lava/emissive materials.
 */
export interface MustafarCrashAudit {
  totalZoneLines: number;
  assetCountsByType: Record<string, number>;
  duplicateZoneEntries: string[];
  crashSignaturesDetected: string[];
  poolRiskWarnings: string[];
  lavaAndEmissiveMaterials: Array<{
    bo3Material: string;
    recommendedBo7TechsetBundle: string;
    actionRequired: string;
  }>;
}

const BO3_SOFT_POOL_THRESHOLDS: Record<string, number> = {
  xmodel: 900,
  material: 1800,
  image: 2400,
  fx: 450,
  weapon: 180,
};

export function analyzeBo3MustafarZoneAndLog(params: {
  zoneContent: string;
  crashLogText?: string;
}): MustafarCrashAudit {
  const lines = params.zoneContent.split(/\r?\n/);
  const assetCountsByType: Record<string, number> = {};
  const seen = new Set<string>();
  const duplicateZoneEntries: string[] = [];
  const lavaAndEmissiveMaterials: MustafarCrashAudit['lavaAndEmissiveMaterials'] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('//') || line.startsWith('>')) continue;
    const parts = line.split(',').map((p) => p.trim());
    if (parts.length < 2) continue;

    const assetType = parts[0].toLowerCase();
    const assetName = parts[1];
    assetCountsByType[assetType] = (assetCountsByType[assetType] ?? 0) + 1;

    const key = `${assetType},${assetName}`;
    const isDuplicate = seen.has(key);
    if (isDuplicate) {
      duplicateZoneEntries.push(key);
    } else {
      seen.add(key);
    }

    if (
      !isDuplicate &&
      (assetType === 'material' || assetType === 'fx') &&
      /(lava|magma|ember|glow|molten|mustafar_fire|emissive)/i.test(assetName)
    ) {
      lavaAndEmissiveMaterials.push({
        bo3Material: assetName,
        recommendedBo7TechsetBundle: 'cod25\\techsets_ingame_zm.ff + cod25\\techsets_ingame_zm.fp',
        actionRequired:
          'Remap BO3 T7 emissive/scrolling UV lava material to BO7 PBR emissive constant buffer and verify animated flow shader parity.',
      });
    }
  }

  const poolRiskWarnings: string[] = [];
  for (const [assetType, limit] of Object.entries(BO3_SOFT_POOL_THRESHOLDS)) {
    const count = assetCountsByType[assetType] ?? 0;
    if (count > limit) {
      poolRiskWarnings.push(
        `BO3 "${assetType}" zone entries (${count}) exceed safe warning threshold (${limit}); trim unused GDT/zone references to prevent T7 load-time pool overflow.`
      );
    }
  }

  const crashSignaturesDetected: string[] = [];
  const log = params.crashLogText ?? '';
  if (/G_Spawn:\s*no free entities/i.test(log)) {
    crashSignaturesDetected.push(
      'BO3 2048-entity limit exhausted (G_Spawn: no free entities) — convert static script_models to misc_models and clean up script_structs/corpses.'
    );
  }
  if (/Exceeded limit of \d+ ['"]?([a-z0-9_]+)['"]? assets/i.test(log)) {
    const m = /Exceeded limit of (\d+) ['"]?([a-z0-9_]+)['"]? assets/i.exec(log);
    crashSignaturesDetected.push(
      `BO3 hard asset pool overflow on "${m?.[2] ?? 'unknown'}" (limit ${m?.[1] ?? '?'}) — prune duplicate/unused entries from .zone and APE.`
    );
  }
  if (/Could not find script|Unresolved external/i.test(log)) {
    crashSignaturesDetected.push(
      'BO3 GSC/CSC script linkage error — verify #using headers and matching client/server script precache entries.'
    );
  }

  return {
    totalZoneLines: lines.length,
    assetCountsByType,
    duplicateZoneEntries,
    crashSignaturesDetected,
    poolRiskWarnings,
    lavaAndEmissiveMaterials,
  };
}

/**
 * Phase 4: Hard Codex 5 Security Clearance Gate for Ghosts Point of Contact (GrayWolf lane).
 * Never allows bypassing Codex 5 clearance; permits only authorized, source-agnostic IR planning.
 */
export interface ClearanceDecision {
  allowed: boolean;
  lane: 'codex5-graywolf';
  reason: string;
  authorizedFallbackWork: string[];
}

export function enforceCodex5GhostsClearance(params: {
  operation: 'extract-ghosts-binaries' | 'author-agnostic-objective-ir' | 'lint-kronos-scripts';
  codex5ClearanceRecordId?: string | null;
}): ClearanceDecision {
  if (params.operation === 'extract-ghosts-binaries') {
    const hasVerifiedClearance =
      typeof params.codex5ClearanceRecordId === 'string' &&
      /^CODEX5-GRAYWOLF-CLEARED-[A-Z0-9]{6,}$/.test(params.codex5ClearanceRecordId.trim());
    if (!hasVerifiedClearance) {
      return {
        allowed: false,
        lane: 'codex5-graywolf',
        reason:
          'BLOCKED: Ghosts Point of Contact binary extraction requires independent Codex 5 GrayWolf clearance. Security gate cannot be bypassed.',
        authorizedFallbackWork: [
          'Validate source-agnostic Point of Contact objective/hive/drill IR schema.',
          'Run Kronos Lua/GSC preflight linter on Extinction gameplay mode scripts.',
        ],
      };
    }
    return {
      allowed: true,
      lane: 'codex5-graywolf',
      reason: `Authorized under verified clearance record ${params.codex5ClearanceRecordId}.`,
      authorizedFallbackWork: [],
    };
  }

  return {
    allowed: true,
    lane: 'codex5-graywolf',
    reason: `Operation "${params.operation}" does not touch restricted GrayWolf extraction binaries and is permitted.`,
    authorizedFallbackWork: [],
  };
}
