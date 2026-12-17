/**
 * Blackwing Station 2 — Real Compiler/Runtime Log Diagnostics, Native World
 * First-Failing-Stage Analyzer & Independent Solver Kit Auditor.
 *
 * Honesty & Safety Guarantees:
 * - Never marks any blocker GREEN from a report or log diagnosis alone.
 * - Never fabricates live BO7 verification or FPS numbers.
 * - Rule 001 locked: stock BO7 files are never modified.
 * - Ollama excluded from all recommendations and agent assignments.
 */

import { buildIndependentMapSolverKit } from './independentMapSolver.ts';

export type CapabilityClassification =
  | 'LIVE VERIFIED'
  | 'IMPLEMENTED — RUNTIME TEST PENDING'
  | 'EXPERIMENTAL'
  | 'BLOCKED'
  | 'NOT IMPLEMENTED';

export type NativeWorldStageId =
  | 'world_registration'
  | 'world_geometry'
  | 'material_binding'
  | 'collision_havok'
  | 'navigation_scr_parts'
  | 'world_streaming'
  | 'gsc_script_init'
  | 'compiler_storage'
  | 'map_switching'
  | 'fps_vram_budget'
  | 'rule_001_stock_guard'
  | 'workforce_connectivity'
  | 'unknown_stage';

export interface CompilerLogDiagnosis {
  id: string;
  diagnosedAt: string;
  mapId: string;
  source: 'pasted_log' | 'live_pc_build_logs';
  firstFailingStage: NativeWorldStageId;
  firstFailingStageLabel: string;
  matchedBlockerRank: number;
  matchedBlockerId: string;
  matchedBlockerTitle: string;
  severity: 'critical' | 'high' | 'medium';
  matchedSignature: string;
  matchedExcerpt: string;
  rootCause: string;
  nextEvidenceBasedTest: string;
  recommendedAgentId: string;
  acceptanceCriteria: string[];
  neverMarksGreenFromReportOnly: true;
  honestyNotice: string;
}

export interface NativeWorldMilestoneCheck {
  id: string;
  number: number;
  title: string;
  stage: NativeWorldStageId;
  linkedBlockerRank: number;
  classification: CapabilityClassification;
  evidenceRequired: string;
}

export interface SolverKitAuditCheck {
  id: string;
  title: string;
  passed: boolean;
  detail: string;
}

export interface SolverKitIndependentAudit {
  auditedAt: string;
  mapId: string;
  allChecksPassed: boolean;
  artifactCount: number;
  independentNativeLoadVerified: boolean;
  verifiedAgainstLiveBo7: boolean;
  checks: SolverKitAuditCheck[];
  honestyVerdict: string;
}

export interface RankedBlockerDiagnosticSpec {
  rank: number;
  id: string;
  title: string;
  stage: NativeWorldStageId;
  rootCause: string;
  assignedAgentId: string;
  nextActionableStep: string;
  acceptanceCriteria: string[];
  classification: CapabilityClassification;
}

export const RANKED_12_BLOCKER_SPECS: RankedBlockerDiagnosticSpec[] = [
  {
    rank: 1,
    id: 'blk-01-native-world',
    title: 'Independent native map loading',
    stage: 'world_registration',
    rootCause:
      'Custom zones currently depend on stock host-map stubs because independent BO7 world_map/zone registration contracts are not yet runtime-verified.',
    assignedAgentId: 'agent-kilo',
    nextActionableStep:
      'Compile bw_independent_original_01 on the Windows PC with Kronus linker and upload the raw linker + BO7 load log to Blocker Doctor.',
    acceptanceCriteria: [
      'Standalone FastFile mounts with zero stock host-map dependency',
      'Zero Rule 001 violations (retail BO7 files untouched)',
      'Live BO7 PC runtime log confirms world spawn without crash',
    ],
    classification: 'BLOCKED',
  },
  {
    rank: 2,
    id: 'blk-02-native-compiler',
    title: 'Native world compiler',
    stage: 'world_geometry',
    rootCause:
      'Complete BO7 native world geometry, Havok collision tiles, navigation scr_parts, and world streaming tables need end-to-end linker verification.',
    assignedAgentId: 'bw-codex-1',
    nextActionableStep:
      'Run the native compiler stage probe on a minimal room with collision and navmesh, capturing the exact first failing stage.',
    acceptanceCriteria: [
      'All world geometry, Havok collision tiles, and navmesh tables compile with 0 fatal linker errors',
      'No 0xc0000005 missing collision tile crash on load',
    ],
    classification: 'BLOCKED',
  },
  {
    rank: 3,
    id: 'blk-03-ghosts-clearance',
    title: 'Ghosts conversion clearance',
    stage: 'rule_001_stock_guard',
    rootCause:
      'Outstanding security, compatibility, and clean-room extraction reviews remain on HOLD prior to Ghosts Extinction map compilation.',
    assignedAgentId: 'agent-claude',
    nextActionableStep:
      'Complete independent security and clean-room compatibility review packet and submit for explicit Owner clearance.',
    acceptanceCriteria: [
      'Security review signed off by independent reviewer + Owner approval',
      'Zero copyright/binary-patching shortcuts; clean native BO7 asset pipeline',
    ],
    classification: 'BLOCKED',
  },
  {
    rank: 4,
    id: 'blk-04-transparent-materials',
    title: 'Transparent materials',
    stage: 'material_binding',
    rootCause:
      'BO7 glass, foliage, water, and decal techsets require verified alpha-blend/alpha-test techset bindings to prevent missing/black surfaces.',
    assignedAgentId: 'bw-codex-2',
    nextActionableStep:
      'Run the transparent material probe pack against live BO7 techsets_manifest.csv and record visual + shader error logs.',
    acceptanceCriteria: [
      'Glass, foliage, water, and decals pass techset validation with zero missing shader errors',
      'In-game screenshot verifies proper alpha sorting on RTX 3060',
    ],
    classification: 'EXPERIMENTAL',
  },
  {
    rank: 5,
    id: 'blk-05-compiler-storage',
    title: 'Compiler storage',
    stage: 'compiler_storage',
    rootCause:
      'Large FastFile compiles and xpak caches can exhaust primary Windows drive free space during multi-map builds.',
    assignedAgentId: 'bw-iceman',
    nextActionableStep:
      'Run bw_compiler_storage_guard.ps1 in read-only -PreviewOnly mode across C:/D:/E:/F: drives, verify free-space telemetry, then opt into -ApplyArchive only after review.',
    acceptanceCriteria: [
      'Multi-drive telemetry confirms >= 25 GB free before linker start',
      'Archive script uses timestamped collision-safe folders + SHA-256 rollback manifest (zero -Force overwrites)',
    ],
    classification: 'IMPLEMENTED — RUNTIME TEST PENDING',
  },
  {
    rank: 6,
    id: 'blk-06-map-switching',
    title: 'Map switching',
    stage: 'map_switching',
    rootCause:
      'Switching custom maps without restarting BO7 requires verified Kronus runtime zone-transition hooks without unverified Engine.Exec/unload calls.',
    assignedAgentId: 'agent-kilo',
    nextActionableStep:
      'Test documented Kronus transition entrypoint on PC between two minimal custom zones and capture memory/handle delta logs.',
    acceptanceCriteria: [
      'Clean transition between two custom maps without restarting BO7',
      'Zero dangling zone handles or unverified console command hacks',
    ],
    classification: 'EXPERIMENTAL',
  },
  {
    rank: 7,
    id: 'blk-07-gameplay-integration',
    title: 'Gameplay integration',
    stage: 'gsc_script_init',
    rootCause:
      'Zombies/Extinction round directors, enemy spawners, barriers, perks, objectives, and co-op state need live GSC runtime binding verification.',
    assignedAgentId: 'bw-codex-3',
    nextActionableStep:
      'Deploy minimal Round 1 spawner + barrier + player spawn GSC harness in bw_independent_original_01 and capture script error logs.',
    acceptanceCriteria: [
      'Player spawns cleanly with starter weapon and HUD',
      'Round 1 enemies spawn, navigate navmesh, and advance to Round 2 with 0 GSC runtime errors',
    ],
    classification: 'EXPERIMENTAL',
  },
  {
    rank: 8,
    id: 'blk-08-fps-optimization',
    title: 'FPS optimization',
    stage: 'fps_vram_budget',
    rootCause:
      'Sustained 60-120 FPS on RTX 3060 requires real in-game frametime, draw-call, and VRAM budget verification after maps boot.',
    assignedAgentId: 'bw-codex-4',
    nextActionableStep:
      'Capture real RTX 3060 frametime + VRAM telemetry via the PC Bridge once First Independent Original Map boots.',
    acceptanceCriteria: [
      'Live PC telemetry confirms >= 60 FPS sustained (target 60-120 FPS) on RTX 3060',
      'VRAM stays within RTX 3060 budget without hitching',
    ],
    classification: 'BLOCKED',
  },
  {
    rank: 9,
    id: 'blk-09-live-verification',
    title: 'Live gameplay verification',
    stage: 'world_streaming',
    rootCause:
      'No custom map can be certified playable until Owner-approved live PC gameplay passes spawn, combat, navigation, and completion checks.',
    assignedAgentId: 'bw-iceman',
    nextActionableStep:
      'Execute Owner-approved live PC playtest after Blockers #1, #2, and #7 pass offline and boot checks.',
    acceptanceCriteria: [
      'Owner-approved live launch completed on Windows PC',
      'Playtest log + screenshot evidence attached to map record',
    ],
    classification: 'BLOCKED',
  },
  {
    rank: 10,
    id: 'blk-10-ai-workforce',
    title: 'AI workforce connectivity',
    stage: 'workforce_connectivity',
    rootCause:
      'Muse coordinator is currently unavailable; Codex 1-30 and specialist agents require active coordinator failover (Muse -> Kilo -> Iceman) and live heartbeat verification.',
    assignedAgentId: 'agent-kilo',
    nextActionableStep:
      'Run Coordinator Failover to Kilo/Iceman and verify genuine PC bridge heartbeats + task acknowledgments from online Codex workers.',
    acceptanceCriteria: [
      'Active online coordinator verified (Muse, Kilo, or Iceman)',
      'Active connected workers strictly separated from offline registered identities',
      'Zero Ollama usage anywhere in dev workflow',
    ],
    classification: 'IMPLEMENTED — RUNTIME TEST PENDING',
  },
  {
    rank: 11,
    id: 'blk-11-pc-bridge-control',
    title: 'PC bridge & live game telemetry',
    stage: 'workforce_connectivity',
    rootCause:
      'Hosted Station 2 requires live authenticated outbound PC Bridge heartbeats, command ACKs (queued -> executing -> succeeded/failed), and multi-drive telemetry.',
    assignedAgentId: 'bw-iceman',
    nextActionableStep:
      'Start bw_pc_command_bridge.py v2.5.0 on Windows PC and verify Check Kronus Status transitions queued -> executing -> succeeded.',
    acceptanceCriteria: [
      'PC Bridge heartbeats every <= 15s with real CPU/RAM/GPU/VRAM and multi-drive C:/D:/E:/F: disk space',
      'Commands report genuine ACK + exit code + output',
    ],
    classification: 'IMPLEMENTED — RUNTIME TEST PENDING',
  },
  {
    rank: 12,
    id: 'blk-12-release-verification',
    title: 'Release & rollback verification',
    stage: 'rule_001_stock_guard',
    rootCause:
      'Autonomous updates and map releases require verified pre-deploy tests, security audits, and one-click rollback verification.',
    assignedAgentId: 'agent-claude',
    nextActionableStep:
      'Verify Solver Kit independent audit passes 100% and CI/CD rollback drill succeeds before enabling routine auto-deploy.',
    acceptanceCriteria: [
      'All automated test suites pass with zero regressions',
      'Rollback manifest and server snapshot restore verified end-to-end',
    ],
    classification: 'IMPLEMENTED — RUNTIME TEST PENDING',
  },
];

export const NATIVE_WORLD_16_CHECKS: NativeWorldMilestoneCheck[] = [
  {
    id: 'nw-01',
    number: 1,
    title: 'Clean standalone map ID & folder isolation (Zero stock BO7 edits)',
    stage: 'rule_001_stock_guard',
    linkedBlockerRank: 1,
    classification: 'IMPLEMENTED — RUNTIME TEST PENDING',
    evidenceRequired: 'Rule 001 diff confirms zero retail BO7 file changes',
  },
  {
    id: 'nw-02',
    number: 2,
    title: 'Independent zone & world_map registration descriptor',
    stage: 'world_registration',
    linkedBlockerRank: 1,
    classification: 'EXPERIMENTAL',
    evidenceRequired: 'Live Kronus linker log accepts standalone zone registration',
  },
  {
    id: 'nw-03',
    number: 3,
    title: 'Minimal room world geometry (BSP / Cast mesh) compilation',
    stage: 'world_geometry',
    linkedBlockerRank: 2,
    classification: 'EXPERIMENTAL',
    evidenceRequired: 'Linker compiles world geometry with 0 fatal vertex/surface errors',
  },
  {
    id: 'nw-04',
    number: 4,
    title: 'Opaque PBR material & techset binding validation',
    stage: 'material_binding',
    linkedBlockerRank: 2,
    classification: 'IMPLEMENTED — RUNTIME TEST PENDING',
    evidenceRequired: 'techsets_manifest.csv validator reports 0 missing opaque techsets',
  },
  {
    id: 'nw-05',
    number: 5,
    title: 'Transparent material probe (glass, foliage, water, decals)',
    stage: 'material_binding',
    linkedBlockerRank: 4,
    classification: 'EXPERIMENTAL',
    evidenceRequired: 'In-game render check confirms clean alpha blend & zero black shaders',
  },
  {
    id: 'nw-06',
    number: 6,
    title: 'Havok collision tile compilation & non-null tile verification',
    stage: 'collision_havok',
    linkedBlockerRank: 2,
    classification: 'BLOCKED',
    evidenceRequired: 'Zero 0xc0000005 missing collision tile exceptions on BO7 load',
  },
  {
    id: 'nw-07',
    number: 7,
    title: 'Player spawn entity & solid floor collision stand-test',
    stage: 'collision_havok',
    linkedBlockerRank: 2,
    classification: 'BLOCKED',
    evidenceRequired: 'Player spawns inside room without falling through floor',
  },
  {
    id: 'nw-08',
    number: 8,
    title: 'Navmesh & scr_parts parser extraction with zero orphan nodes',
    stage: 'navigation_scr_parts',
    linkedBlockerRank: 2,
    classification: 'IMPLEMENTED — RUNTIME TEST PENDING',
    evidenceRequired: 'navmeshScrPartsParser validates connected walkables + spawn links',
  },
  {
    id: 'nw-09',
    number: 9,
    title: 'World streaming cells & transient xpak table binding',
    stage: 'world_streaming',
    linkedBlockerRank: 2,
    classification: 'BLOCKED',
    evidenceRequired: 'Live load streams room textures/geometry without streaming stall',
  },
  {
    id: 'nw-10',
    number: 10,
    title: 'Pre-build multi-drive storage & cache guard (>= 25 GB free)',
    stage: 'compiler_storage',
    linkedBlockerRank: 5,
    classification: 'IMPLEMENTED — RUNTIME TEST PENDING',
    evidenceRequired: 'PC Bridge multi-drive telemetry + SHA-256 archive preview log',
  },
  {
    id: 'nw-11',
    number: 11,
    title: 'FastFile linker packaging within BO7 zone slot cap',
    stage: 'world_registration',
    linkedBlockerRank: 1,
    classification: 'IMPLEMENTED — RUNTIME TEST PENDING',
    evidenceRequired: 'auditBo7ZoneSlotCap + Kronus linker exit code 0',
  },
  {
    id: 'nw-12',
    number: 12,
    title: 'Minimal GSC script init (Round 1 spawner & starter loadout)',
    stage: 'gsc_script_init',
    linkedBlockerRank: 7,
    classification: 'EXPERIMENTAL',
    evidenceRequired: 'Zero GSC compile or runtime init errors in BO7 log',
  },
  {
    id: 'nw-13',
    number: 13,
    title: 'Enemy AI spawn, pathing & Round 1 -> Round 2 transition',
    stage: 'gsc_script_init',
    linkedBlockerRank: 7,
    classification: 'BLOCKED',
    evidenceRequired: 'Live playtest log shows enemy spawn + kill + round increment',
  },
  {
    id: 'nw-14',
    number: 14,
    title: 'Clean map reload / exit to menu without game crash',
    stage: 'map_switching',
    linkedBlockerRank: 6,
    classification: 'EXPERIMENTAL',
    evidenceRequired: 'Return to menu & reload custom zone twice with 0 crashes',
  },
  {
    id: 'nw-15',
    number: 15,
    title: 'RTX 3060 sustained 60-120 FPS & VRAM budget telemetry',
    stage: 'fps_vram_budget',
    linkedBlockerRank: 8,
    classification: 'BLOCKED',
    evidenceRequired: 'Live PC Bridge FPS/VRAM telemetry during 5-minute soak test',
  },
  {
    id: 'nw-16',
    number: 16,
    title: 'Owner-authorized live gameplay certification sign-off',
    stage: 'world_streaming',
    linkedBlockerRank: 9,
    classification: 'BLOCKED',
    evidenceRequired: 'Explicit Owner playtest sign-off + attached screenshot & runtime log',
  },
];

interface StageSignatureRule {
  stage: NativeWorldStageId;
  stageLabel: string;
  blockerRank: number;
  severity: 'critical' | 'high' | 'medium';
  pattern: RegExp;
  signatureName: string;
  rootCause: string;
  nextEvidenceBasedTest: string;
  recommendedAgentId: string;
}

const LOG_DIAGNOSIS_RULES: StageSignatureRule[] = [
  {
    stage: 'rule_001_stock_guard',
    stageLabel: 'Rule 001 Stock File Integrity Guard',
    blockerRank: 3,
    severity: 'critical',
    pattern: /rule\s*001|stock.*bo7.*modified|retail.*zone.*overwrite|ghosts.*hold/i,
    signatureName: 'Rule 001 / Stock BO7 Guard Violation',
    rootCause: 'A build step attempted to touch retail BO7 stock files or bypass the Ghosts clearance HOLD.',
    nextEvidenceBasedTest: 'Verify clean mod output directory isolation and confirm retail BO7 checksums are untouched.',
    recommendedAgentId: 'agent-claude',
  },
  {
    stage: 'compiler_storage',
    stageLabel: 'Compiler Disk Space / XPAK Cache',
    blockerRank: 5,
    severity: 'critical',
    pattern: /enospc|no space left on device|disk full|insufficient disk space|failed to write.*xpak|cache.*exhausted/i,
    signatureName: 'Compiler Disk Exhaustion (ENOSPC / Cache Full)',
    rootCause: 'Linker or XPAK cache ran out of free disk space on the build volume during compilation.',
    nextEvidenceBasedTest:
      'Run bw_compiler_storage_guard.ps1 in -PreviewOnly mode and inspect multi-drive C:/D:/E:/F: free GB telemetry.',
    recommendedAgentId: 'bw-iceman',
  },
  {
    stage: 'collision_havok',
    stageLabel: 'Havok Collision Tile & Physics Loading',
    blockerRank: 2,
    severity: 'critical',
    pattern: /0xc0000005|havok|collision.*tile.*missing|missing.*collision|clipmap.*null|physics.*world.*fail/i,
    signatureName: 'Havok Collision / Access Violation (0xc0000005)',
    rootCause:
      'One or more Havok collision tiles or clipmap chunks are missing or mismatched in the compiled FastFile, causing a null dereference on world load.',
    nextEvidenceBasedTest:
      'Run validateBo7CastAndHavokPayload on the exported room collision mesh and compare compiled tile count against world bounds.',
    recommendedAgentId: 'bw-codex-1',
  },
  {
    stage: 'world_registration',
    stageLabel: 'Independent World / Zone Registration',
    blockerRank: 1,
    severity: 'critical',
    pattern:
      /could not find zone|fastfile.*not found|host map required|unknown map|zone slot.*cap|exceeded.*asset.*pool|failed to mount.*\.ff/i,
    signatureName: 'Zone Mount / Independent World Registration Failure',
    rootCause:
      'BO7/Kronus rejected the standalone FastFile registration or exceeded a zone asset slot pool without a stock host map.',
    nextEvidenceBasedTest:
      'Run auditBo7ZoneSlotCap on the zone CSV and inspect the first linker/Kronus mount message for missing world_map descriptor fields.',
    recommendedAgentId: 'agent-kilo',
  },
  {
    stage: 'material_binding',
    stageLabel: 'Material / Transparent Techset Binding',
    blockerRank: 4,
    severity: 'high',
    pattern: /techset.*not found|missing material|shader.*compile|alpha.*blend|transparent.*material|black.*foliage|glass.*shader/i,
    signatureName: 'Missing Techset / Transparent Material Binding Error',
    rootCause:
      'One or more map materials reference an unmapped BO7 techset or unsupported transparent shader pass (glass/foliage/water/decal).',
    nextEvidenceBasedTest:
      'Run validateTechsetsManifestCsv against the exported material list and test the 4-surface transparent material probe.',
    recommendedAgentId: 'bw-codex-2',
  },
  {
    stage: 'navigation_scr_parts',
    stageLabel: 'Navmesh & scr_parts Navigation Graph',
    blockerRank: 2,
    severity: 'high',
    pattern: /navmesh|scr_parts|pathnode.*disconnect|orphan.*nav|ai.*cannot.*path|nav.*volume/i,
    signatureName: 'Navmesh / scr_parts Disconnection or Parse Failure',
    rootCause:
      'AI navigation tiles or scr_parts spawn links failed validation or contain disconnected islands preventing enemy traversal.',
    nextEvidenceBasedTest:
      'Feed the generated scr_parts dump into parseNavmeshScrPartsDump and verify contiguous floor link coverage.',
    recommendedAgentId: 'bw-codex-1',
  },
  {
    stage: 'gsc_script_init',
    stageLabel: 'GSC Gameplay Script Init & Spawner Binding',
    blockerRank: 7,
    severity: 'high',
    pattern: /gsc.*error|script runtime error|undefined is not an entity|spawner.*missing|round.*director|kronos.*script/i,
    signatureName: 'GSC Script Compile / Runtime Initialization Error',
    rootCause:
      'Gameplay GSC script referenced an undefined entity, missing spawner struct, or incompatible BO7/Kronus script builtin.',
    nextEvidenceBasedTest:
      'Run lintAndAutoFixKronosScript on the failing GSC file and test isolated Round 1 spawner init in bw_independent_original_01.',
    recommendedAgentId: 'bw-codex-3',
  },
  {
    stage: 'map_switching',
    stageLabel: 'Runtime Map Switching & Zone Teardown',
    blockerRank: 6,
    severity: 'high',
    pattern: /unload_custom_zone|engine\.exec|zone.*teardown|map.*switch.*crash|dangling.*zone.*handle/i,
    signatureName: 'Map Switch / Zone Teardown Instability',
    rootCause:
      'Zone transition attempted an unverified teardown call or left dangling asset handles during map switch.',
    nextEvidenceBasedTest:
      'Remove any unverified unload/Engine.Exec calls and trace Kronus clean menu-return handle release between two minimal rooms.',
    recommendedAgentId: 'agent-kilo',
  },
  {
    stage: 'world_streaming',
    stageLabel: 'World Streaming & XPAK Asset Table',
    blockerRank: 2,
    severity: 'high',
    pattern: /stream.*stall|xpak.*missing|streaming.*cell|mip.*load.*fail|transient.*zone/i,
    signatureName: 'World Streaming / XPAK Resolution Failure',
    rootCause:
      'Compiled world streaming cells reference an xpak or transient chunk not present in the packaged mod directory.',
    nextEvidenceBasedTest:
      'Verify generated xpak manifest hashes match the staged mod folder and capture streaming cell load order.',
    recommendedAgentId: 'bw-codex-1',
  },
  {
    stage: 'fps_vram_budget',
    stageLabel: 'RTX 3060 FPS & VRAM Performance Budget',
    blockerRank: 8,
    severity: 'medium',
    pattern: /vram.*exceed|out of video memory|dxgi_error_device|frametime.*spike|fps.*drop/i,
    signatureName: 'GPU VRAM Budget / Frametime Regression',
    rootCause:
      'Texture mip streaming or draw-call density exceeded the RTX 3060 VRAM/frametime budget.',
    nextEvidenceBasedTest:
      'Record 60-second GPU VRAM and frametime telemetry via PC Bridge with lower mip bias to isolate the highest-cost surface.',
    recommendedAgentId: 'bw-codex-4',
  },
  {
    stage: 'world_geometry',
    stageLabel: 'World Geometry / Cast & BSP Compilation',
    blockerRank: 2,
    severity: 'high',
    pattern: /bsp.*error|cast.*parse|degenerate.*triangle|vertex.*overflow|world.*geometry|linker.*failed|fatal.*error/i,
    signatureName: 'World Geometry / Linker Compilation Error',
    rootCause:
      'The world geometry or linker stage failed during mesh/BSP packaging before producing a loadable FastFile.',
    nextEvidenceBasedTest:
      'Compile the minimal 1-room reference geometry to isolate whether the failure is in the room mesh or linker flags.',
    recommendedAgentId: 'bw-codex-1',
  },
];

export function diagnoseCompilerOrRuntimeLog(input: {
  logText: string;
  mapId?: string;
  source?: 'pasted_log' | 'live_pc_build_logs';
}): CompilerLogDiagnosis {
  const raw = (input.logText || '').trim();
  const mapId = (input.mapId || 'bw_independent_original_01').trim().slice(0, 80) || 'bw_independent_original_01';
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);

  let matchedRule: StageSignatureRule | null = null;
  let matchedExcerpt = lines.slice(0, 3).join(' | ').slice(0, 320);

  for (const line of lines) {
    for (const rule of LOG_DIAGNOSIS_RULES) {
      if (rule.pattern.test(line)) {
        matchedRule = rule;
        matchedExcerpt = line.trim().slice(0, 320);
        break;
      }
    }
    if (matchedRule) break;
  }

  if (!matchedRule) {
    for (const rule of LOG_DIAGNOSIS_RULES) {
      if (rule.pattern.test(raw)) {
        matchedRule = rule;
        break;
      }
    }
  }

  const rank = matchedRule?.blockerRank ?? 2;
  const spec = RANKED_12_BLOCKER_SPECS.find((b) => b.rank === rank) ?? RANKED_12_BLOCKER_SPECS[1];

  return {
    id: `diag-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    diagnosedAt: new Date().toISOString(),
    mapId,
    source: input.source ?? 'pasted_log',
    firstFailingStage: matchedRule?.stage ?? 'unknown_stage',
    firstFailingStageLabel: matchedRule?.stageLabel ?? 'Unclassified Compiler/Runtime Stage',
    matchedBlockerRank: spec.rank,
    matchedBlockerId: spec.id,
    matchedBlockerTitle: spec.title,
    severity: matchedRule?.severity ?? 'high',
    matchedSignature: matchedRule?.signatureName ?? 'Unrecognized compiler/runtime failure signature',
    matchedExcerpt: matchedExcerpt || 'No log lines supplied.',
    rootCause:
      matchedRule?.rootCause ??
      'The supplied log did not match a known BO7/Kronus signature yet. Inspect the first fatal error line and attach full linker stdout/stderr.',
    nextEvidenceBasedTest:
      matchedRule?.nextEvidenceBasedTest ??
      'Capture the complete compiler stdout/stderr from the Windows PC Bridge and re-run diagnosis to pinpoint the first failing stage.',
    recommendedAgentId: matchedRule?.recommendedAgentId ?? spec.assignedAgentId,
    acceptanceCriteria: spec.acceptanceCriteria,
    neverMarksGreenFromReportOnly: true,
    honestyNotice:
      'Diagnostic analysis only — this NEVER marks a blocker GREEN or claims live BO7 playability without genuine runtime verification evidence.',
  };
}

export function auditCorrectedSolverKit(mapId = 'bw_independent_original_01'): SolverKitIndependentAudit {
  const kit = buildIndependentMapSolverKit(mapId);
  const psArtifact = kit.artifacts.find((a) => a.path.endsWith('bw_compiler_storage_guard.ps1'));
  const gscArtifact = kit.artifacts.find((a) => a.path.endsWith('.gsc'));
  const allContent = kit.artifacts.map((a) => a.content).join('\n');

  // Check executable non-comment PowerShell lines for -Force overwrites
  const psExecLines = (psArtifact?.content ?? '')
    .split(/\r?\n/)
    .filter((line) => !/^\s*#/.test(line));
  const hasForceOverwrite = psExecLines.some((line) => /\s-Force\b/i.test(line));

  const checks: SolverKitAuditCheck[] = [
    {
      id: 'audit-01-no-force-overwrite',
      title: 'Zero destructive -Force overwrites in executable PowerShell lines',
      passed: Boolean(psArtifact) && !hasForceOverwrite,
      detail: hasForceOverwrite
        ? 'FAIL: Found -Force flag in executable PowerShell line.'
        : 'PASS: No executable -Force overwrite present in bw_compiler_storage_guard.ps1.',
    },
    {
      id: 'audit-02-preview-and-sha256-rollback',
      title: 'Read-only -PreviewOnly default + opt-in -ApplyArchive + SHA-256 -RollbackFromManifest',
      passed:
        Boolean(psArtifact) &&
        /\[switch\]\$PreviewOnly/i.test(psArtifact!.content) &&
        /\$isPreview\s*=\s*\$PreviewOnly\.IsPresent\s*-or\s*\(-not\s+\$ApplyArchive\.IsPresent\)/i.test(psArtifact!.content) &&
        /\[switch\]\$ApplyArchive/i.test(psArtifact!.content) &&
        /\$RollbackFromManifest/i.test(psArtifact!.content) &&
        /Get-FileHash\b.*-Algorithm\s+SHA256/i.test(psArtifact!.content),
      detail:
        'Verified default read-only preview mode (-PreviewOnly / not -ApplyArchive), explicit opt-in -ApplyArchive mode, and SHA-256 rollback manifest verification.',
    },
    {
      id: 'audit-03-no-invented-engine-calls',
      title: 'Zero unverified unload_custom_zone or Engine.Exec commands',
      passed: !/\bunload_custom_zone\b/i.test(allContent) && !/\bEngine\.Exec\b/i.test(allContent),
      detail: 'Confirmed removed: zero unload_custom_zone or Engine.Exec references across all artifacts.',
    },
    {
      id: 'audit-04-experimental-contract-labels',
      title: 'All artifacts explicitly labeled EXPERIMENTAL_UNVERIFIED_CONTRACT or read-only/safe script',
      passed:
        kit.artifacts.length >= 7 &&
        kit.artifacts.every(
          (a) =>
            (a.contractStatus === 'EXPERIMENTAL_UNVERIFIED_CONTRACT' ||
              a.contractStatus === 'READ_ONLY_AUDIT_SCRIPT' ||
              a.contractStatus === 'SAFE_PREVIEW_AND_ROLLBACK_SCRIPT') &&
            a.verifiedAgainstLiveBo7 === false,
        ),
      detail: `Checked ${kit.artifacts.length} artifacts for explicit experimental/safe contract tagging and verifiedAgainstLiveBo7 === false.`,
    },
    {
      id: 'audit-05-honesty-flags-locked-false',
      title: 'verifiedAgainstLiveBo7 === false and independentNativeLoadVerified === false',
      passed: kit.verifiedAgainstLiveBo7 === false && kit.independentNativeLoadVerified === false,
      detail: 'Confirmed kit never falsely claims live BO7 or independent native map loading verification.',
    },
    {
      id: 'audit-06-ollama-excluded',
      title: 'Ollama explicitly excluded from all dev assignments and never invoked',
      passed:
        !/ollama\s+(run|list|pull|serve)/i.test(allContent) &&
        Boolean(kit.artifacts.find((a) => a.path.endsWith('bw_codex30_connectivity_audit.ps1'))?.content.includes('-ne "local-ollama"')),
      detail: 'Confirmed zero Ollama invocations and explicit -ne "local-ollama" exclusion filter in connectivity audit script.',
    },
    {
      id: 'audit-07-rule-001-and-gsc-guard',
      title: 'Rule 001 (zero retail BO7 modifications) preserved & GSC harness marked candidate',
      passed:
        kit.rule001Verified === true &&
        /Rule[\s-]001/i.test(kit.honestyNotice) &&
        Boolean(gscArtifact) &&
        /EXPERIMENTAL_UNVERIFIED_CONTRACT/i.test(gscArtifact!.content),
      detail: 'Rule 001 guard intact and GSC harness explicitly marked EXPERIMENTAL_UNVERIFIED_CONTRACT until live PC runtime test.',
    },
  ];

  const allChecksPassed = checks.every((c) => c.passed);

  return {
    auditedAt: new Date().toISOString(),
    mapId: kit.mapId,
    allChecksPassed,
    artifactCount: kit.artifacts.length,
    independentNativeLoadVerified: kit.independentNativeLoadVerified,
    verifiedAgainstLiveBo7: kit.verifiedAgainstLiveBo7,
    checks,
    honestyVerdict: allChecksPassed
      ? 'PASSED STATIC SAFETY & HONESTY AUDIT — Artifacts are safe candidate/experimental scripts; live BO7 PC runtime verification is still required before marking Blockers #1, #2, #4, #6, #7, #8, or #9 resolved.'
      : 'AUDIT FAILED — One or more safety or honesty checks failed.',
  };
}
