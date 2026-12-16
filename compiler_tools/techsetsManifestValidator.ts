/**
 * Validator for cod25 / cod26 / sp26 techsets manifest CSV files.
 * Verified directly against attached `cod26-season1_0_1-steam_ship_steam_techsets_manifest_16bf735a.csv`.
 */

export interface TechsetsAuditReport {
  totalLines: number;
  byGame: Record<'cod25' | 'cod26' | 'sp26' | 'other', { ffCount: number; fpCount: number }>;
  zombiesMaps: Array<{
    mapName: string;
    hasFf: boolean;
    hasFp: boolean;
    knownHostRisk: string | null;
  }>;
  missingFpPairsCod25: string[];
  hasCoreIngameZm: boolean;
  warnings: string[];
}

export function validateTechsetsManifestCsv(csvContent: string): TechsetsAuditReport {
  const tokens = csvContent
    .split(/[\r\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const byGame: TechsetsAuditReport['byGame'] = {
    cod25: { ffCount: 0, fpCount: 0 },
    cod26: { ffCount: 0, fpCount: 0 },
    sp26: { ffCount: 0, fpCount: 0 },
    other: { ffCount: 0, fpCount: 0 },
  };

  const ffSet = new Set<string>();
  const fpSet = new Set<string>();

  for (const raw of tokens) {
    const norm = raw.replace(/\//g, '\\');
    const gamePrefix = norm.startsWith('cod25\\')
      ? 'cod25'
      : norm.startsWith('cod26\\')
        ? 'cod26'
        : norm.startsWith('sp26\\')
          ? 'sp26'
          : 'other';

    if (norm.endsWith('.ff')) {
      byGame[gamePrefix].ffCount += 1;
      ffSet.add(norm);
    } else if (norm.endsWith('.fp')) {
      byGame[gamePrefix].fpCount += 1;
      fpSet.add(norm);
    }
  }

  // Check cod25 non-entity .ff entries for companion .fp files
  const missingFpPairsCod25: string[] = [];
  for (const ff of ffSet) {
    if (!ff.startsWith('cod25\\')) continue;
    if (ff.endsWith('_entities.ff') || ff.endsWith('_subset_ai.ff')) continue;
    const expectedFp = `${ff.slice(0, -3)}.fp`;
    if (!fpSet.has(expectedFp)) {
      missingFpPairsCod25.push(ff);
    }
  }

  // Extract all cod25 Zombies map techsets (techsets_zm_sat_*)
  const zmNames = new Set<string>();
  for (const ff of ffSet) {
    const m = /^cod25\\techsets_(zm_sat_[a-z0-9_]+)\.ff$/i.exec(ff);
    if (m) zmNames.add(m[1]);
  }

  const zombiesMaps = Array.from(zmNames)
    .sort()
    .map((mapName) => {
      const ff = `cod25\\techsets_${mapName}.ff`;
      const fp = `cod25\\techsets_${mapName}.fp`;
      let knownHostRisk: string | null = null;
      if (mapName === 'zm_sat_scarab') {
        knownHostRisk =
          'Documented in CLAUDE_HANDOFF: gt=zm_guided hit 0xc0000005 ("collision: 4 tiles were missing from built worlds").';
      } else if (mapName === 'zm_sat_firefly') {
        knownHostRisk = null; // Verified booting cleanly in CLAUDE_HANDOFF
      }
      return {
        mapName,
        hasFf: ffSet.has(ff),
        hasFp: fpSet.has(fp),
        knownHostRisk,
      };
    });

  const hasCoreIngameZm =
    ffSet.has('cod25\\techsets_ingame_zm.ff') && fpSet.has('cod25\\techsets_ingame_zm.fp');

  const warnings: string[] = [];
  if (!hasCoreIngameZm) {
    warnings.push('Missing core cod25\\techsets_ingame_zm.ff/.fp pair required for Zombies material conversion.');
  }
  if (missingFpPairsCod25.length > 0) {
    warnings.push(
      `${missingFpPairsCod25.length} cod25 base techset .ff file(s) missing companion .fp fastfile pair.`
    );
  }

  return {
    totalLines: tokens.length,
    byGame,
    zombiesMaps,
    missingFpPairsCod25,
    hasCoreIngameZm,
    warnings,
  };
}
