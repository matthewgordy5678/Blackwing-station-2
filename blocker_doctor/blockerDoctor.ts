/**
 * Operation Blocker Breakthrough — Phase 5: Automatic Blocker Doctor
 *
 * Reusable diagnostic engine designed to integrate directly into Blackwing Station 2:
 *  - Analyzes BO7 Kronos & BO3 crash logs for exact known failure signatures
 *  - Validates navmesh scr_parts headers/streams, techsets .ff/.fp manifests,
 *    Havok collision tiles, Kronos .lua/.gsc mods, and Mustafar .zone manifests
 *  - Generates staged unified-diff repair patches via BlackwingToolBridgeClient
 *    (never overwrites stock or core files directly)
 *  - Formats verified diagnostic packets for sharing across Muse, Anti, Codex 5, and Kilo
 */

import { lintKronosModFiles, type ModFileInput } from '../compiler_tools/kronosPreflightLinter.ts';
import { verifyHeaderAgainstStream } from '../compiler_tools/navmeshSystem.ts';
import { validateTechsetsManifestCsv } from '../compiler_tools/techsetsManifestValidator.ts';
import {
  analyzeBo3MustafarZoneAndLog,
  type MustafarCrashAudit,
} from '../compiler_tools/mapGateAndGameplayTools.ts';
import {
  analyzeAndOptimizeCollisionMesh,
  type CollisionTriangle,
} from '../compiler_tools/havokCollisionPipeline.ts';
import type { BlackwingToolBridgeClient, StagedPatchArtifact } from '../gemini_agent/toolBridgeClient.ts';

export type DiagnosticSeverity = 'critical' | 'high' | 'medium' | 'info';

export interface DoctorFinding {
  id: string;
  blockerRank: number;
  category: 'crash-log' | 'navmesh' | 'collision' | 'techsets' | 'kronos-script' | 'mustafar-bo3';
  severity: DiagnosticSeverity;
  title: string;
  evidence: string;
  recommendedFix: string;
  autoStageable: boolean;
}

export interface BlockerDoctorInput {
  crashLogs?: Array<{ source: string; content: string }>;
  scrPartsDumpText?: string;
  techsetsManifestCsv?: string;
  kronosModFiles?: ModFileInput[];
  collisionCheck?: { triangles: CollisionTriangle[]; expectedTileIds: string[] };
  mustafarZone?: { zoneContent: string; crashLogText?: string };
}

export interface BlockerDoctorReport {
  generatedAt: string;
  totalFindings: number;
  bySeverity: Record<DiagnosticSeverity, number>;
  findings: DoctorFinding[];
  verifiedChecksPassed: string[];
  mustafarAudit: MustafarCrashAudit | null;
  agentBroadcastPacket: {
    fromAgent: 'gemini-blocker-doctor';
    recipients: string[];
    summary: string;
    criticalCount: number;
    highCount: number;
  };
}

const KNOWN_CRASH_PATTERNS: Array<{
  id: string;
  blockerRank: number;
  severity: DiagnosticSeverity;
  regex: RegExp;
  title: string;
  recommendedFix: string;
}> = [
  {
    id: 'CRASH-BO7-COLLISION-TILES',
    blockerRank: 5,
    severity: 'critical',
    regex: /0xc0000005[\s\S]{0,240}collision:\s*(\d+)\s+tiles were missing|collision:\s*(\d+)\s+tiles were missing from built worlds/i,
    title: 'BO7 0xc0000005 crash caused by missing Havok collision tiles',
    recommendedFix:
      'Ensure all world collision tiles are serialized and present before booting Guided/Directed modes; avoid zm_sat_scarab host fallback until collision tiles are built.',
  },
  {
    id: 'CRASH-BO7-LATCHED-DVAR',
    blockerRank: 7,
    severity: 'critical',
    regex: /cod25-cod\.exe\+a914414|SetDvarString.*(party_maxplayers|sv_maxclients|com_maxclients)/i,
    title: 'BO7 startup crash from early Dvar.SetDvarString on latched integer dvar',
    recommendedFix:
      'Replace early Dvar.SetDvarString on native integer dvars with Engine.ExecNow("set <dvar> <val>", 0) triggered after init.',
  },
  {
    id: 'CRASH-KRONOS-GSCC-HASH',
    blockerRank: 7,
    severity: 'high',
    regex: /gsc:\s*link\b[\s\S]{0,120}failed\s*\(-2\)|0x0000000000000000/i,
    title: 'Kronos GSC linker failure (-2) from manually compiled .gscc missing --name hash',
    recommendedFix:
      'Delete manually generated scripts/compiled/*.gscc files and let Kronos invoke acts.exe automatically on launch.',
  },
  {
    id: 'CRASH-BO3-NO-FREE-ENTITIES',
    blockerRank: 9,
    severity: 'high',
    regex: /G_Spawn:\s*no free entities/i,
    title: 'BO3 2048 entity limit overflow (G_Spawn: no free entities)',
    recommendedFix:
      'Convert static script_model props to misc_models and explicitly delete temporary script_structs and expired entities.',
  },
  {
    id: 'CRASH-BO3-POOL-OVERFLOW',
    blockerRank: 9,
    severity: 'high',
    regex: /Exceeded limit of \d+ ['"]?[a-z0-9_]+['"]? assets/i,
    title: 'BO3 T7 zone asset pool overflow during map load',
    recommendedFix:
      'Deduplicate .zone and APE/GDT references and remove unused xmodel/material/fx/sound assets from the map zone.',
  },
];

export function diagnoseCrashLogText(source: string, content: string): DoctorFinding[] {
  const findings: DoctorFinding[] = [];
  for (const rule of KNOWN_CRASH_PATTERNS) {
    const m = rule.regex.exec(content);
    if (m) {
      findings.push({
        id: rule.id,
        blockerRank: rule.blockerRank,
        category: 'crash-log',
        severity: rule.severity,
        title: rule.title,
        evidence: `${source}: matched "${m[0].slice(0, 140).replace(/\s+/g, ' ')}"`,
        recommendedFix: rule.recommendedFix,
        autoStageable: rule.id === 'CRASH-BO7-LATCHED-DVAR',
      });
    }
  }
  return findings;
}

export function runBlockerDoctor(input: BlockerDoctorInput): BlockerDoctorReport {
  const findings: DoctorFinding[] = [];
  const verifiedChecksPassed: string[] = [];

  // 1. Crash log diagnostics
  for (const log of input.crashLogs ?? []) {
    findings.push(...diagnoseCrashLogText(log.source, log.content));
  }

  // 2. Navmesh scr_parts header + stream contract verification
  if (input.scrPartsDumpText) {
    const nav = verifyHeaderAgainstStream(input.scrPartsDumpText);
    if (nav.verification.headerMatchesStreamCounts && nav.report.discontinuities.length === 0) {
      verifiedChecksPassed.push(
        `Navmesh scr_parts verified: 192B header counts match stream byte-for-byte (${nav.report.totalAccountedBytes} B, 0 discontinuities).`
      );
    } else {
      findings.push({
        id: 'NAV-CONTRACT-MISMATCH',
        blockerRank: 6,
        category: 'navmesh',
        severity: 'critical',
        title: 'BO7 navmesh header-to-stream count or offset discontinuity detected',
        evidence: `discontinuities=${nav.report.discontinuities.length}, headerMatch=${nav.verification.headerMatchesStreamCounts}`,
        recommendedFix:
          'Rebuild root header counts (0x0c/0x18/0x40/0x50/0xa8) and align stream offsets sequentially without gaps.',
        autoStageable: false,
      });
    }
  }

  // 3. Techsets manifest audit
  if (input.techsetsManifestCsv) {
    const tech = validateTechsetsManifestCsv(input.techsetsManifestCsv);
    if (tech.hasCoreIngameZm) {
      verifiedChecksPassed.push(
        `Techsets manifest verified: core techsets_ingame_zm.ff/.fp present across ${tech.zombiesMaps.length} Zombies maps.`
      );
    } else {
      findings.push({
        id: 'TECHSETS-MISSING-CORE-ZM',
        blockerRank: 10,
        category: 'techsets',
        severity: 'critical',
        title: 'Missing cod25\\techsets_ingame_zm.ff/.fp pair',
        evidence: 'Core Zombies techset pair missing from manifest CSV.',
        recommendedFix: 'Verify Steam Zombies depot installation and include techsets_ingame_zm.ff/.fp.',
        autoStageable: false,
      });
    }
    const scarab = tech.zombiesMaps.find((z) => z.mapName === 'zm_sat_scarab');
    if (scarab?.knownHostRisk) {
      findings.push({
        id: 'TECHSETS-SCARAB-HOST-RISK',
        blockerRank: 5,
        category: 'collision',
        severity: 'medium',
        title: 'zm_sat_scarab Guided-mode missing collision tile hazard',
        evidence: scarab.knownHostRisk,
        recommendedFix: 'Use zm_sat_firefly for Survival host testing until native Havok collision tiles are generated.',
        autoStageable: false,
      });
    }
  }

  // 4. Collision tile & geometry audit
  if (input.collisionCheck) {
    const col = analyzeAndOptimizeCollisionMesh(input.collisionCheck);
    if (col.collisionTileContractPassed) {
      verifiedChecksPassed.push(
        `Collision mesh verified: ${col.outputTriangleCount} valid triangles across all expected tiles (${col.complexityReductionPct}% complexity reduction).`
      );
    } else {
      if (col.missingExpectedTiles.length > 0) {
        findings.push({
          id: 'COLLISION-MISSING-TILES',
          blockerRank: 5,
          category: 'collision',
          severity: 'critical',
          title: `Missing ${col.missingExpectedTiles.length} required world collision tile(s)`,
          evidence: `Missing tiles: ${col.missingExpectedTiles.join(', ')}`,
          recommendedFix: 'Generate Havok static compound geometry for all missing tiles before fastfile linking.',
          autoStageable: false,
        });
      }
      if (col.invertedFloorWarnings > 0 || col.nanVertexWarnings > 0) {
        findings.push({
          id: 'COLLISION-GEOMETRY-DEFECT',
          blockerRank: 5,
          category: 'collision',
          severity: 'high',
          title: 'Malformed collision geometry (inverted floors or non-finite vertices)',
          evidence: `invertedFloors=${col.invertedFloorWarnings}, nanVertices=${col.nanVertexWarnings}`,
          recommendedFix: 'Run analyzeAndOptimizeCollisionMesh() to prune degenerate/NaN faces and flip inverted floor winding.',
          autoStageable: false,
        });
      }
    }
  }

  // 5. Kronos Lua/GSC preflight linter
  if (input.kronosModFiles && input.kronosModFiles.length > 0) {
    const lintFindings = lintKronosModFiles(input.kronosModFiles);
    if (lintFindings.length === 0) {
      verifiedChecksPassed.push(`Kronos preflight linter passed with 0 hazards across ${input.kronosModFiles.length} file(s).`);
    } else {
      for (const lf of lintFindings) {
        findings.push({
          id: lf.ruleId,
          blockerRank: 7,
          category: 'kronos-script',
          severity: lf.severity === 'error' ? 'high' : 'medium',
          title: `${lf.ruleId}: ${lf.file}`,
          evidence: lf.message,
          recommendedFix: lf.remediation,
          autoStageable: lf.ruleId === 'KRONOS-LUA-002',
        });
      }
    }
  }

  // 6. Mustafar BO3 .zone & crash audit
  let mustafarAudit: MustafarCrashAudit | null = null;
  if (input.mustafarZone) {
    mustafarAudit = analyzeBo3MustafarZoneAndLog(input.mustafarZone);
    if (mustafarAudit.duplicateZoneEntries.length > 0) {
      findings.push({
        id: 'MUSTAFAR-ZONE-DUPLICATES',
        blockerRank: 9,
        category: 'mustafar-bo3',
        severity: 'medium',
        title: `Mustafar .zone contains ${mustafarAudit.duplicateZoneEntries.length} duplicate asset declaration(s)`,
        evidence: mustafarAudit.duplicateZoneEntries.slice(0, 5).join(', '),
        recommendedFix: 'Deduplicate .zone declarations to reclaim BO3 linker asset pool headroom.',
        autoStageable: true,
      });
    }
    for (const sig of mustafarAudit.crashSignaturesDetected) {
      findings.push({
        id: 'MUSTAFAR-CRASH-SIG',
        blockerRank: 9,
        category: 'mustafar-bo3',
        severity: 'critical',
        title: 'Mustafar BO3 crash signature identified',
        evidence: sig,
        recommendedFix: 'Apply BO3 pool/entity cleanup and re-link via Mod Tools before converting to BO7.',
        autoStageable: false,
      });
    }
  }

  const bySeverity: Record<DiagnosticSeverity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    info: 0,
  };
  for (const f of findings) {
    bySeverity[f.severity] += 1;
  }

  return {
    generatedAt: new Date().toISOString(),
    totalFindings: findings.length,
    bySeverity,
    findings,
    verifiedChecksPassed,
    mustafarAudit,
    agentBroadcastPacket: {
      fromAgent: 'gemini-blocker-doctor',
      recipients: ['Muse', 'Anti', 'Codex 5', 'Kilo'],
      summary: `Blocker Doctor completed: ${findings.length} finding(s) (${bySeverity.critical} critical, ${bySeverity.high} high) and ${verifiedChecksPassed.length} verified check(s) passed.`,
      criticalCount: bySeverity.critical,
      highCount: bySeverity.high,
    },
  };
}

/**
 * Generates a safe staged unified-diff patch repairing early `Dvar.SetDvarString` calls on
 * latched integer dvars (`party_maxplayers`, `sv_maxclients`, `com_maxclients`) without
 * overwriting the live file directly.
 */
export function stageLatchedDvarRepairPatch(params: {
  bridgeClient: BlackwingToolBridgeClient;
  targetLuaFile: string;
  originalContent: string;
}): StagedPatchArtifact | null {
  const patched = params.originalContent.replace(
    /Dvar\.SetDvarString\(\s*["'](party_maxplayers|sv_maxclients|com_maxclients)["']\s*,\s*["'](\d+)["']\s*\)/g,
    'Engine.ExecNow("set $1 $2", 0)'
  );
  if (patched === params.originalContent) {
    return null;
  }
  return params.bridgeClient.stagePatch({
    targetFile: params.targetLuaFile,
    proposedContent: patched,
    summary:
      'Replace crash-prone Dvar.SetDvarString on native integer dvars with Engine.ExecNow("set ...") per BO7 Kronos handoff rule.',
    requiresReviewBy: ['Anti', 'Muse'],
  });
}
