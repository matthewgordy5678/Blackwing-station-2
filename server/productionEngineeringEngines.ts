import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { PcCommandLifecycleState, QueuedPcCommand } from './commandCenterEngines';

// ============================================================================
// 1. COMPLETE 16 IN-GAME CONTROLS MATRIX (P0)
// ============================================================================

export type InGameControlId =
  | 'launch_kronus_mod'
  | 'prepare_private_session'
  | 'select_map'
  | 'game_settings'
  | 'match_init'
  | 'match_restart'
  | 'return_to_menu'
  | 'map_switching'
  | 'mods_toggle'
  | 'character_selection'
  | 'weapon_loadouts'
  | 'progression_settings'
  | 'survival_rules'
  | 'enemy_difficulty'
  | 'check_kronus_status'
  | 'fps_monitoring';

export type ControlMatrixLifecycleState =
  | PcCommandLifecycleState
  | 'ready'
  | 'disabled_unsupported';

export interface InGameControlSpec {
  id: InGameControlId;
  label: string;
  category: 'session' | 'match' | 'gameplay' | 'mods' | 'diagnostics';
  supported: boolean;
  requiresOwnerApproval: boolean;
  pcCommandKey: string | null;
  blockerId: string | null;
  disabledReason: string | null;
  verifiedInterface: string | null;
}

export interface InGameControlStatus extends InGameControlSpec {
  lifecycleState: ControlMatrixLifecycleState;
  lastCommandId: string | null;
  lastCommandAt: string | null;
  lastError: string | null;
  lastOutput: string | null;
  pendingApprovalId: string | null;
}

export const IN_GAME_CONTROL_SPECS: readonly InGameControlSpec[] = [
  {
    id: 'launch_kronus_mod',
    label: 'Launch Game (Kronus)',
    category: 'session',
    supported: true,
    requiresOwnerApproval: true,
    pcCommandKey: 'launch_kronus_mod',
    blockerId: null,
    disabledReason: null,
    verifiedInterface: 'Kronus Launcher isolated process startup (Rule 001 safe; zero stock edits)',
  },
  {
    id: 'prepare_private_session',
    label: 'Prepare Private Session',
    category: 'session',
    supported: false,
    requiresOwnerApproval: true,
    pcCommandKey: null,
    blockerId: 'blocker-7',
    disabledReason: 'Blocked (Blocker #7): No verified BO7 private-lobby RPC interface exists; refuses invented console commands.',
    verifiedInterface: null,
  },
  {
    id: 'select_map',
    label: 'Select Custom Map',
    category: 'session',
    supported: false,
    requiresOwnerApproval: true,
    pcCommandKey: null,
    blockerId: 'blocker-1',
    disabledReason: 'Blocked (Blocker #1): Independent native map loading without stock host maps is unresolved.',
    verifiedInterface: null,
  },
  {
    id: 'game_settings',
    label: 'Game Settings',
    category: 'match',
    supported: false,
    requiresOwnerApproval: true,
    pcCommandKey: null,
    blockerId: 'blocker-7',
    disabledReason: 'Blocked (Blocker #7): No verified BO7 runtime settings hook is available.',
    verifiedInterface: null,
  },
  {
    id: 'match_init',
    label: 'Match Initialization',
    category: 'match',
    supported: false,
    requiresOwnerApproval: true,
    pcCommandKey: null,
    blockerId: 'blocker-7',
    disabledReason: 'Blocked (Blocker #7): Gameplay integration match-init contract not yet verified in live BO7.',
    verifiedInterface: null,
  },
  {
    id: 'match_restart',
    label: 'Restart Match',
    category: 'match',
    supported: false,
    requiresOwnerApproval: true,
    pcCommandKey: null,
    blockerId: 'blocker-6',
    disabledReason: 'Blocked (Blocker #6): No verified BO7 runtime restart hook exists (fast_restart not verified).',
    verifiedInterface: null,
  },
  {
    id: 'return_to_menu',
    label: 'Return to Main Menu',
    category: 'match',
    supported: false,
    requiresOwnerApproval: true,
    pcCommandKey: null,
    blockerId: 'blocker-6',
    disabledReason: 'Blocked (Blocker #6): No verified BO7 menu-return runtime hook exists.',
    verifiedInterface: null,
  },
  {
    id: 'map_switching',
    label: 'In-Game Map Switching',
    category: 'session',
    supported: false,
    requiresOwnerApproval: true,
    pcCommandKey: null,
    blockerId: 'blocker-6',
    disabledReason: 'Blocked (Blocker #6): Only Python lifecycle prototype exists; live BO7 in-game switching is unverified.',
    verifiedInterface: null,
  },
  {
    id: 'mods_toggle',
    label: 'Toggle Blackwing Mods',
    category: 'mods',
    supported: true,
    requiresOwnerApproval: true,
    pcCommandKey: 'mods_toggle',
    blockerId: null,
    disabledReason: null,
    verifiedInterface: 'Isolated Kronus mod manifest toggle (Rule 001 safe; zero stock BO7 edits)',
  },
  {
    id: 'character_selection',
    label: 'Character Selection',
    category: 'gameplay',
    supported: false,
    requiresOwnerApproval: true,
    pcCommandKey: null,
    blockerId: 'blocker-7',
    disabledReason: 'Blocked (Blocker #7): No verified BO7 live character swap runtime hook.',
    verifiedInterface: null,
  },
  {
    id: 'weapon_loadouts',
    label: 'Weapon Loadouts',
    category: 'gameplay',
    supported: false,
    requiresOwnerApproval: true,
    pcCommandKey: null,
    blockerId: 'blocker-7',
    disabledReason: 'Blocked (Blocker #7): No verified BO7 live weapon loadout runtime RPC.',
    verifiedInterface: null,
  },
  {
    id: 'progression_settings',
    label: 'Progression Settings',
    category: 'gameplay',
    supported: false,
    requiresOwnerApproval: true,
    pcCommandKey: null,
    blockerId: 'blocker-7',
    disabledReason: 'Blocked (Blocker #7): Live BO7 progression/currency runtime override interface not verified.',
    verifiedInterface: null,
  },
  {
    id: 'survival_rules',
    label: 'Survival Rules',
    category: 'gameplay',
    supported: false,
    requiresOwnerApproval: true,
    pcCommandKey: null,
    blockerId: 'blocker-7',
    disabledReason: 'Blocked (Survival GSC): Blocked until "Usage of thread modifier on a builtin call" compilation error is fixed and verified.',
    verifiedInterface: null,
  },
  {
    id: 'enemy_difficulty',
    label: 'Enemy Difficulty',
    category: 'gameplay',
    supported: false,
    requiresOwnerApproval: true,
    pcCommandKey: null,
    blockerId: 'blocker-7',
    disabledReason: 'Blocked (Blocker #7): No verified BO7 live AI difficulty runtime hook.',
    verifiedInterface: null,
  },
  {
    id: 'check_kronus_status',
    label: 'Check Kronus & BO7 Status',
    category: 'diagnostics',
    supported: true,
    requiresOwnerApproval: false,
    pcCommandKey: 'check_kronus_status',
    blockerId: null,
    disabledReason: null,
    verifiedInterface: 'Read-only Windows PC Bridge process & Kronus probe',
  },
  {
    id: 'fps_monitoring',
    label: 'FPS & RTX 3060 Telemetry',
    category: 'diagnostics',
    supported: true,
    requiresOwnerApproval: false,
    pcCommandKey: 'fps_monitoring',
    blockerId: null,
    disabledReason: null,
    verifiedInterface: 'Read-only Windows PC Bridge GPU/VRAM/FPS probe',
  },
] as const;

export function getInGameControlSpec(controlId: string): InGameControlSpec | null {
  return IN_GAME_CONTROL_SPECS.find((c) => c.id === controlId) ?? null;
}

export function buildInGameControlsMatrix(
  commandQueue: QueuedPcCommand[],
  pendingApprovals: Array<{ id: string; status: string; metadata?: Record<string, unknown> }>,
): InGameControlStatus[] {
  return IN_GAME_CONTROL_SPECS.map((spec) => {
    if (!spec.supported) {
      return {
        ...spec,
        lifecycleState: 'disabled_unsupported',
        lastCommandId: null,
        lastCommandAt: null,
        lastError: spec.disabledReason,
        lastOutput: null,
        pendingApprovalId: null,
      };
    }

    const pendingApproval = pendingApprovals.find(
      (a) =>
        a.status === 'pending' &&
        (a.metadata?.pcCommandKey === spec.pcCommandKey || a.metadata?.controlId === spec.id),
    );
    const matchingCmd = commandQueue.find((c) => c.commandKey === spec.pcCommandKey);

    let lifecycleState: ControlMatrixLifecycleState = 'ready';
    if (pendingApproval) {
      lifecycleState = 'pending_approval';
    } else if (matchingCmd) {
      lifecycleState = matchingCmd.lifecycleState;
    }

    return {
      ...spec,
      lifecycleState,
      lastCommandId: matchingCmd?.id ?? null,
      lastCommandAt: matchingCmd?.completedAt ?? matchingCmd?.startedAt ?? matchingCmd?.createdAt ?? null,
      lastError: matchingCmd?.error ?? null,
      lastOutput: matchingCmd?.output ?? null,
      pendingApprovalId: pendingApproval?.id ?? null,
    };
  });
}

// ============================================================================
// 2. NATIVE COMPILER & INDEPENDENT WORLD ENGINEERING (P0)
// ============================================================================

export type CompilerSectionId =
  | 'world_registration'
  | 'geometry'
  | 'physics'
  | 'collision'
  | 'navigation'
  | 'world_streaming'
  | 'lighting'
  | 'materials'
  | 'asset_dependency'
  | 'script_compilation'
  | 'world_initialization'
  | 'resource_unloading';

export interface CompilerFixEntry {
  id: string;
  sectionId: CompilerSectionId;
  summary: string;
  sourceFile: string | null;
  sourceLine: number | null;
  proposedBy: string;
  proposedAt: string;
  status: 'proposed' | 'verified';
  verifiedBy: string | null;
  verifiedAt: string | null;
  verificationEvidence: string | null;
}

export interface CompilerSectionState {
  id: CompilerSectionId;
  label: string;
  status: 'blocked' | 'in_progress' | 'prototype_offline' | 'live_verified';
  ownerAgentId: string;
  blockerRank: number | null;
  latestBuildHash: string | null;
  knownErrors: string[];
  notes: string;
}

export interface HighlightedLogLine {
  lineNumber: number;
  text: string;
  severity: 'error' | 'warn';
  sourceFile: string | null;
  sourceLine: number | null;
}

export interface CompilerBuildRecord {
  id: string;
  mapId: string;
  buildHash: string;
  outcome: 'succeeded' | 'failed';
  recordedAt: string;
  firstFailingSectionId: CompilerSectionId | null;
  firstFailingSectionLabel: string | null;
  highlightedErrors: HighlightedLogLine[];
  sourceReferences: Array<{ file: string; line: number; excerpt: string }>;
  detectedSurvivalThreadBuiltinBug: boolean;
  rawLogExcerpt: string;
  submittedBy: string;
}

export type FirstMapMilestoneStageId =
  | 'source'
  | 'geometry'
  | 'materials'
  | 'collision'
  | 'navigation'
  | 'compilation'
  | 'registration'
  | 'gameplay'
  | 'performance';

export type MilestoneEvidenceType =
  | 'source_files'
  | 'offline_test'
  | 'manifest_only'
  | 'compiler_artifact'
  | 'live_bo7_runtime';

export interface FirstMapMilestoneStage {
  id: FirstMapMilestoneStageId;
  order: number;
  label: string;
  requiresLiveBo7Runtime: boolean;
  status: 'not_started' | 'in_progress' | 'offline_only' | 'complete_verified';
  evidenceType: MilestoneEvidenceType | null;
  evidenceSummary: string | null;
  verifiedAt: string | null;
  verifiedBy: string | null;
}

// ============================================================================
// 3. BLACKWING SURVIVAL: ORIGINAL DEVELOPMENT CENTER (P1)
// ============================================================================

export type SurvivalSystemId =
  | 'wave_spawning'
  | 'objectives_combat'
  | 'classes_abilities'
  | 'upgrade_currency'
  | 'difficulty_modifiers'
  | 'weapons_equipment'
  | 'boss_encounters'
  | 'solo_coop_progression'
  | 'reviving'
  | 'victory_failure_restart';

export interface SurvivalSystemEntry {
  id: SurvivalSystemId;
  label: string;
  status: 'blocked_compiler' | 'in_development' | 'offline_tested' | 'live_verified';
  assignedAgentId: string;
  gscScriptPath: string;
  lastRegressionResult: 'not_run' | 'failed' | 'passed_offline' | 'passed_live';
  notes: string;
}

export interface SurvivalCompilerIncident {
  id: string;
  recordedAt: string;
  signature: string;
  sourceFile: string | null;
  sourceLine: number | null;
  buildHash: string | null;
  excerpt: string;
  status: 'open' | 'fix_proposed' | 'verified_fixed';
  reportedBy: string;
}

export interface SurvivalDevelopmentState {
  projectName: 'Blackwing Survival: Original';
  gscCompilationStatus:
    | 'failing'
    | 'source_compiled_verification_pending'
    | 'compiled_offline'
    | 'live_verified';
  statusBannerLabel: string;
  gsccArtifactVerified: boolean;
  currentCompilerError: string | null;
  lastReconciledAt: string;
  reconciliationSource: string;
  menuRoutingStatus: 'not_verified' | 'isolated_prototype' | 'live_verified';
  gameplayInitialization: 'blocked' | 'offline_only' | 'live_verified';
  hostMapDependency: 'stock_host_required_currently' | 'independent_verified';
  latestBuildHash: string | null;
  playtestReadiness: 'not_ready' | 'offline_script_ready' | 'ready_for_playtest';
  assignedTeam: string[];
  systems: SurvivalSystemEntry[];
  incidents: SurvivalCompilerIncident[];
  functionRegressions: Array<{
    fnName: string;
    file: string;
    status: 'failing' | 'source_compiled_pending_verification' | 'passing_offline' | 'passing_live';
    lastError: string | null;
    updatedAt: string;
  }>;
}

// ============================================================================
// 4. ADVANCED STORAGE, MAP SWITCHING, RTX 3060, WEAPONS, SPEC OPS, MENU, QA, RELEASE (P1/P2)
// ============================================================================

export interface StorageManagementState {
  previousBuildPeaksGb: Array<{ buildId: string; mapId: string; peakGb: number; recordedAt: string }>;
  tempDirUsageGb: number | null;
  duplicateArtifactsCount: number;
  reclaimableIntermediatesGb: number | null;
  incrementalCacheHitRatePct: number | null;
  toolchainVersions: Record<string, string>;
  cacheInvalidationLog: Array<{ id: string; at: string; reason: string; actor: string }>;
  packageOfRecordProtected: boolean;
  packageOfRecordHash: string | null;
  lastSafePreviewAt: string | null;
  rollbackManifests: Array<{ id: string; createdAt: string; targetDrive: string; preservedBytes: number }>;
}

export interface MapSwitchSubsystem {
  id: string;
  label: string;
  pythonPrototypeReady: boolean;
  liveInGameVerified: boolean;
  notes: string;
}

export interface MapSwitchCycleRecord {
  id: string;
  cycleNumber: number;
  fromMap: string;
  toMap: string;
  mode: 'python_prototype' | 'live_ingame_bo7';
  passed: boolean;
  memoryDeltaMb: number | null;
  loadTimeMs: number | null;
  recordedAt: string;
  recordedBy: string;
  note: string;
}

export interface BlockerHistoryRecord {
  rank: number;
  id: string;
  title: string;
  firstDiscoveryDate: string;
  status: 'unresolved' | 'hold' | 'prototype_only' | 'in_development' | 'verified';
  failedApproaches: string[];
  successfulPartialFixes: string[];
  alreadyCompletedResearch: string[];
  nextEvidenceNeeded: string;
}

export interface QaCategoryRecord {
  id: string;
  label: string;
  status: 'not_run' | 'failing' | 'offline_passed' | 'live_verified';
  independentReviewer: string | null;
  lastRunAt: string | null;
  notes: string;
}

export interface ReleaseCandidateRecord {
  id: string;
  name: string;
  category: 'survival_original' | 'custom_map' | 'spec_ops' | 'tool_package';
  buildHash: string | null;
  compilerPassed: boolean;
  independentReviewPassed: boolean;
  liveBo7PlaytestPassed: boolean;
  readyForMeToPlay: boolean;
  blockingReasons: string[];
}

export interface PersistedProductionEngineeringState {
  version: 1;
  compilerSections: CompilerSectionState[];
  compilerBuilds: CompilerBuildRecord[];
  compilerFixes: CompilerFixEntry[];
  firstMapMilestone: FirstMapMilestoneStage[];
  survival: SurvivalDevelopmentState;
  storage: StorageManagementState;
  mapSwitching: {
    subsystems: MapSwitchSubsystem[];
    targetCycles: 20;
    cycles: MapSwitchCycleRecord[];
  };
  rtx3060Performance: {
    targetGpu: 'NVIDIA GeForce RTX 3060 (12 GB VRAM)';
    targetFpsRange: '60-120 FPS';
    activePreset: 'Original' | 'Balanced' | 'Performance';
    presets: Array<{ id: 'Original' | 'Balanced' | 'Performance'; description: string; liveVerified: boolean }>;
    optimizationTrackers: Array<{ id: string; label: string; status: 'pending' | 'prototype' | 'live_verified' }>;
  };
  weaponAndCharacter: {
    trackedAspects: Array<{ id: string; label: string; status: 'pending' | 'reference_only' | 'authorized_ready' | 'live_verified' }>;
    referenceMaterial: Array<{ id: string; title: string; source: string; note: string }>;
    authorizedIntegrationAssets: Array<{ id: string; title: string; licenseClearance: string; verifiedHash: string | null }>;
  };
  specialOps: {
    trackedAspects: Array<{ id: string; label: string; status: 'pending' | 'template_validated' | 'live_verified' }>;
    missions: Array<{
      id: string;
      name: string;
      templateValidated: boolean;
      scriptsCompiled: boolean;
      liveVerified: boolean;
      playable: boolean;
      blockingReason: string;
    }>;
  };
  menuDesign: {
    screens: Array<{
      id: string;
      screenName: string;
      sourcePath: string;
      keyboardMouseBound: boolean;
      controllerBound: boolean;
      unsupportedButtonsFlagged: string[];
      liveInGameVerified: boolean;
    }>;
  };
  blockerHistory: BlockerHistoryRecord[];
  qaCenter: {
    independentReviewRequired: true;
    categories: QaCategoryRecord[];
  };
  releaseCenter: {
    candidates: ReleaseCandidateRecord[];
  };
}

// ============================================================================
// DEFAULT HONEST BASELINE STATE (NO FAKE PASSES OR INVENTED LIVE VERIFICATIONS)
// ============================================================================

const DEFAULT_COMPILER_SECTIONS: CompilerSectionState[] = [
  { id: 'world_registration', label: 'World Registration', status: 'blocked', ownerAgentId: 'bw-anti-3', blockerRank: 1, latestBuildHash: null, knownErrors: ['Custom maps still depend on stock host map zone loading'], notes: 'Requires genuine BO7 runtime registration evidence.' },
  { id: 'geometry', label: 'Geometry & XModel/BSP', status: 'in_progress', ownerAgentId: 'bw-anti', blockerRank: 2, latestBuildHash: null, knownErrors: ['Large brush/mesh partitions hit intermediate staging limits'], notes: 'Offline mesh packing working; full native BO7 BSP streaming pending.' },
  { id: 'physics', label: 'Physics Volumes', status: 'in_progress', ownerAgentId: 'bw-codex-3', blockerRank: 2, latestBuildHash: null, knownErrors: ['Physics hull validation pending live runtime verification'], notes: 'Offline hull exporter drafted.' },
  { id: 'collision', label: 'Collision Clips & Hulls', status: 'in_progress', ownerAgentId: 'bw-codex-4', blockerRank: 2, latestBuildHash: null, knownErrors: ['Unsealed clip brushes cause fall-through in prototype checks'], notes: 'Offline clip check active.' },
  { id: 'navigation', label: 'Navigation Mesh (NavMesh)', status: 'in_progress', ownerAgentId: 'bw-codex-12', blockerRank: 2, latestBuildHash: null, knownErrors: ['AI pathing nodes not yet verified in live BO7 match'], notes: 'Required for Survival waves & Cryptid AI.' },
  { id: 'world_streaming', label: 'World Streaming & Zones', status: 'blocked', ownerAgentId: 'bw-anti', blockerRank: 2, latestBuildHash: null, knownErrors: ['Zone stream table boundaries unresolved for standalone worlds'], notes: 'Linked to Blocker #2.' },
  { id: 'lighting', label: 'Lighting & Probes', status: 'in_progress', ownerAgentId: 'bw-codex-6', blockerRank: 4, latestBuildHash: null, knownErrors: ['Lightmap probe baking not yet validated on live RTX 3060 runtime'], notes: 'Baseline ambient probe spec drafted.' },
  { id: 'materials', label: 'Materials & Transparency', status: 'prototype_offline', ownerAgentId: 'agent-claude-2', blockerRank: 4, latestBuildHash: null, knownErrors: ['Glass, foliage, water and decal alpha sorting unverified in live BO7'], notes: 'Probe designed; awaits live PC test.' },
  { id: 'asset_dependency', label: 'Asset Dependency Graph', status: 'prototype_offline', ownerAgentId: 'bw-codex-7', blockerRank: 2, latestBuildHash: null, knownErrors: ['Missing cross-zone asset references must fail fast before linking'], notes: 'Static manifest graph checks active.' },
  { id: 'script_compilation', label: 'GSC/GSCC Script Compilation', status: 'prototype_offline', ownerAgentId: 'bw-gamedev', blockerRank: 7, latestBuildHash: null, knownErrors: ['Source compiled cleanly per latest agent report — GSCC artifact SHA-256 & live BO7 execution still pending'], notes: 'Reconciled: Blackwing Survival source compiled; artifact & live verification pending.' },
  { id: 'world_initialization', label: 'World Initialization', status: 'blocked', ownerAgentId: 'bw-anti-3', blockerRank: 1, latestBuildHash: null, knownErrors: ['Standalone init sequence not verified without host map'], notes: 'Cannot mark complete from manifest alone.' },
  { id: 'resource_unloading', label: 'Resource Unloading & Cleanup', status: 'prototype_offline', ownerAgentId: 'bw-anti-3', blockerRank: 6, latestBuildHash: null, knownErrors: ['20-cycle live BO7 unload leak test has not been executed'], notes: 'Python lifecycle prototype only.' },
];

const DEFAULT_FIRST_MAP_MILESTONE: FirstMapMilestoneStage[] = [
  { id: 'source', order: 1, label: 'Source', requiresLiveBo7Runtime: false, status: 'in_progress', evidenceType: 'source_files', evidenceSummary: 'Initial map layout & Survival source workspace tracked.', verifiedAt: null, verifiedBy: null },
  { id: 'geometry', order: 2, label: 'Geometry', requiresLiveBo7Runtime: false, status: 'in_progress', evidenceType: null, evidenceSummary: null, verifiedAt: null, verifiedBy: null },
  { id: 'materials', order: 3, label: 'Materials', requiresLiveBo7Runtime: false, status: 'not_started', evidenceType: null, evidenceSummary: null, verifiedAt: null, verifiedBy: null },
  { id: 'collision', order: 4, label: 'Collision', requiresLiveBo7Runtime: false, status: 'not_started', evidenceType: null, evidenceSummary: null, verifiedAt: null, verifiedBy: null },
  { id: 'navigation', order: 5, label: 'Navigation', requiresLiveBo7Runtime: false, status: 'not_started', evidenceType: null, evidenceSummary: null, verifiedAt: null, verifiedBy: null },
  { id: 'compilation', order: 6, label: 'Compilation', requiresLiveBo7Runtime: false, status: 'not_started', evidenceType: null, evidenceSummary: null, verifiedAt: null, verifiedBy: null },
  { id: 'registration', order: 7, label: 'Registration', requiresLiveBo7Runtime: true, status: 'not_started', evidenceType: null, evidenceSummary: null, verifiedAt: null, verifiedBy: null },
  { id: 'gameplay', order: 8, label: 'Gameplay', requiresLiveBo7Runtime: true, status: 'not_started', evidenceType: null, evidenceSummary: null, verifiedAt: null, verifiedBy: null },
  { id: 'performance', order: 9, label: 'Performance', requiresLiveBo7Runtime: true, status: 'not_started', evidenceType: null, evidenceSummary: null, verifiedAt: null, verifiedBy: null },
];

const DEFAULT_SURVIVAL_STATE: SurvivalDevelopmentState = {
  projectName: 'Blackwing Survival: Original',
  gscCompilationStatus: 'source_compiled_verification_pending',
  statusBannerLabel: 'SOURCE COMPILED — ARTIFACT AND LIVE VERIFICATION PENDING',
  gsccArtifactVerified: false,
  currentCompilerError: null,
  lastReconciledAt: '2026-12-17T09:21:53.000Z',
  reconciliationSource: 'Reconciled with latest Nexus agent report: GSC source compiles cleanly; GSCC artifact hash verification and live BO7 runtime test remain pending.',
  menuRoutingStatus: 'not_verified',
  gameplayInitialization: 'offline_only',
  hostMapDependency: 'stock_host_required_currently',
  latestBuildHash: null,
  playtestReadiness: 'not_ready',
  assignedTeam: ['bw-gamedev', 'bw-iceman', 'agent-claude-3', 'bw-codex-11', 'bw-muse'],
  systems: [
    { id: 'wave_spawning', label: 'Wave Spawning & Escalation', status: 'offline_tested', assignedAgentId: 'bw-gamedev', gscScriptPath: 'scripts/survival/bw_survival_waves.gsc', lastRegressionResult: 'passed_offline', notes: 'Source compiled (thread-builtin call wrapped); GSCC artifact hash & live BO7 wave test pending.' },
    { id: 'objectives_combat', label: 'Objectives & Combat Encounters', status: 'in_development', assignedAgentId: 'bw-iceman', gscScriptPath: 'scripts/survival/bw_survival_objectives.gsc', lastRegressionResult: 'not_run', notes: 'Source compiled; artifact & live verification pending.' },
    { id: 'classes_abilities', label: 'Classes & Tactical Abilities', status: 'in_development', assignedAgentId: 'agent-claude-3', gscScriptPath: 'scripts/survival/bw_survival_classes.gsc', lastRegressionResult: 'not_run', notes: 'Original class definitions compiled in source; live test pending.' },
    { id: 'upgrade_currency', label: 'Upgrade Stations & Currency', status: 'in_development', assignedAgentId: 'bw-codex-11', gscScriptPath: 'scripts/survival/bw_survival_economy.gsc', lastRegressionResult: 'not_run', notes: 'Economy tuning awaiting live loop.' },
    { id: 'difficulty_modifiers', label: 'Difficulty Modifiers', status: 'in_development', assignedAgentId: 'bw-iceman', gscScriptPath: 'scripts/survival/bw_survival_difficulty.gsc', lastRegressionResult: 'not_run', notes: 'Scaling table compiled; live verification pending.' },
    { id: 'weapons_equipment', label: 'Weapons & Equipment Loadouts', status: 'in_development', assignedAgentId: 'bw-codex-14', gscScriptPath: 'scripts/survival/bw_survival_weapons.gsc', lastRegressionResult: 'not_run', notes: 'Uses authorized BO7/original asset references only.' },
    { id: 'boss_encounters', label: 'Boss Encounters', status: 'in_development', assignedAgentId: 'bw-iceman', gscScriptPath: 'scripts/survival/bw_survival_bosses.gsc', lastRegressionResult: 'not_run', notes: 'Pending navmesh & live AI path verification.' },
    { id: 'solo_coop_progression', label: 'Solo & Co-op Progression', status: 'in_development', assignedAgentId: 'bw-gamedev', gscScriptPath: 'scripts/survival/bw_survival_progression.gsc', lastRegressionResult: 'not_run', notes: 'Co-op scaling untested in live BO7.' },
    { id: 'reviving', label: 'Downed State & Reviving', status: 'in_development', assignedAgentId: 'bw-codex-15', gscScriptPath: 'scripts/survival/bw_survival_revive.gsc', lastRegressionResult: 'not_run', notes: 'Downed timer & self-revive script compiled in source.' },
    { id: 'victory_failure_restart', label: 'Victory, Failure & Match Restart', status: 'in_development', assignedAgentId: 'bw-gamedev', gscScriptPath: 'scripts/survival/bw_survival_lifecycle.gsc', lastRegressionResult: 'not_run', notes: 'Source compiled; depends on Blocker #6 lifecycle & live BO7 test.' },
  ],
  incidents: [
    {
      id: 'surv-inc-thread-builtin',
      recordedAt: '2026-12-16T00:00:00.000Z',
      signature: 'Usage of thread modifier on a builtin call',
      sourceFile: 'scripts/survival/bw_survival_waves.gsc',
      sourceLine: null,
      buildHash: null,
      excerpt: 'Reconciled per latest Nexus report: source fix applied & compiles cleanly; GSCC artifact verification & live BO7 runtime check still pending.',
      status: 'fix_proposed',
      reportedBy: 'nexus-agent-reconciliation',
    },
  ],
  functionRegressions: [
    {
      fnName: 'bw_survival_spawn_wave_loop',
      file: 'scripts/survival/bw_survival_waves.gsc',
      status: 'source_compiled_pending_verification',
      lastError: null,
      updatedAt: '2026-12-17T09:21:53.000Z',
    },
  ],
};

const DEFAULT_MAP_SWITCHING_SUBSYSTEMS: MapSwitchSubsystem[] = [
  { id: 'ms-zone-unload', label: 'Previous Zone Unload', pythonPrototypeReady: true, liveInGameVerified: false, notes: 'Python state-machine prototype only.' },
  { id: 'ms-script-teardown', label: 'GSC Script Teardown', pythonPrototypeReady: true, liveInGameVerified: false, notes: 'Unverified in live BO7.' },
  { id: 'ms-entity-cleanup', label: 'Entity Pool Cleanup', pythonPrototypeReady: true, liveInGameVerified: false, notes: 'Unverified in live BO7.' },
  { id: 'ms-vram-release', label: 'RTX 3060 VRAM Release', pythonPrototypeReady: false, liveInGameVerified: false, notes: 'Requires live PC GPU telemetry across transitions.' },
  { id: 'ms-audio-bank-swap', label: 'Audio Bank Unload/Load', pythonPrototypeReady: false, liveInGameVerified: false, notes: 'Pending live sound bank test.' },
  { id: 'ms-navmesh-swap', label: 'NavMesh Swap', pythonPrototypeReady: false, liveInGameVerified: false, notes: 'Pending native map compilation.' },
  { id: 'ms-hud-reset', label: 'HUD & UI State Reset', pythonPrototypeReady: true, liveInGameVerified: false, notes: 'UI hook unverified in live BO7.' },
  { id: 'ms-player-preserve', label: 'Player/Session State Handoff', pythonPrototypeReady: true, liveInGameVerified: false, notes: 'Python prototype only.' },
  { id: 'ms-loading-screen', label: 'Loading Screen & Progress', pythonPrototypeReady: false, liveInGameVerified: false, notes: 'Not yet verified in BO7.' },
  { id: 'ms-failure-rollback', label: 'Failed Load Recovery & Fallback', pythonPrototypeReady: true, liveInGameVerified: false, notes: 'Requires live BO7 failure injection test.' },
  { id: 'ms-fastfile-mount', label: 'Target FastFile Mount', pythonPrototypeReady: false, liveInGameVerified: false, notes: 'Depends on Blocker #1.' },
  { id: 'ms-coop-sync', label: 'Co-op Client Sync', pythonPrototypeReady: false, liveInGameVerified: false, notes: 'Not tested.' },
  { id: 'ms-20-cycle-soak', label: '20-Cycle Soak Stability', pythonPrototypeReady: false, liveInGameVerified: false, notes: '0/20 live BO7 cycles verified.' },
];

const DEFAULT_BLOCKER_HISTORY: BlockerHistoryRecord[] = [
  { rank: 1, id: 'blocker-1', title: 'Independent native map loading', firstDiscoveryDate: '2026-11-18', status: 'unresolved', failedApproaches: ['Manifest-only registration claims without BO7 runtime proof', 'Stock host-map overwriting (rejected under Rule 001)'], successfulPartialFixes: ['Isolated Kronus mod directory layout preserved'], alreadyCompletedResearch: ['Stock BO7 zone manifest inventory', 'Rule 001 isolation boundaries'], nextEvidenceNeeded: 'Live BO7 runtime log showing standalone custom map load without stock host map.' },
  { rank: 2, id: 'blocker-2', title: 'Native world compiler', firstDiscoveryDate: '2026-11-18', status: 'unresolved', failedApproaches: ['Single-pass unvalidated binary dump without collision/navmesh verification'], successfulPartialFixes: ['12-section compiler pipeline breakdown & log first-failure parser'], alreadyCompletedResearch: ['BO7 FastFile section layout survey'], nextEvidenceNeeded: 'Verified compiled artifact passing geometry, collision, navmesh and streaming checks.' },
  { rank: 3, id: 'blocker-3', title: 'Ghosts conversion clearance', firstDiscoveryDate: '2026-11-22', status: 'hold', failedApproaches: ['Skipping security & compatibility sign-off'], successfulPartialFixes: ['Separated reference material from authorized integration assets'], alreadyCompletedResearch: ['IW6 asset dependency inventory'], nextEvidenceNeeded: 'Independent security reviewer sign-off (non-self-reviewed).' },
  { rank: 4, id: 'blocker-4', title: 'Transparent materials', firstDiscoveryDate: '2026-11-25', status: 'prototype_only', failedApproaches: ['Forcing opaque fallback shaders on glass/foliage/water'], successfulPartialFixes: ['Material transparency probe designed'], alreadyCompletedResearch: ['Alpha-blend flag matrix'], nextEvidenceNeeded: 'Live BO7 screenshot & frame capture confirming glass, foliage, water, and decals.' },
  { rank: 5, id: 'blocker-5', title: 'Compiler storage', firstDiscoveryDate: '2026-11-28', status: 'prototype_only', failedApproaches: ['Auto-deleting archive files during active builds (removed as unsafe)'], successfulPartialFixes: ['Multi-drive monitoring (C:–G:), read-only cleanup preview, linker-lock guard'], alreadyCompletedResearch: ['Build staging disk peak profile'], nextEvidenceNeeded: 'Full build peak run monitored on live Windows PC without exhausting disk.' },
  { rank: 6, id: 'blocker-6', title: 'Map switching', firstDiscoveryDate: '2026-12-01', status: 'prototype_only', failedApproaches: ['Unverified console map-switch strings (removed)'], successfulPartialFixes: ['Python transition lifecycle prototype & 20-cycle test harness'], alreadyCompletedResearch: ['Zone teardown sequence draft'], nextEvidenceNeeded: '20 consecutive live BO7 in-game map transitions without leak or crash.' },
  { rank: 7, id: 'blocker-7', title: 'Gameplay integration', firstDiscoveryDate: '2026-12-02', status: 'in_development', failedApproaches: ['Calling thread modifier directly on GSC builtins'], successfulPartialFixes: ['10-system Blackwing Survival: Original tracker & error auto-ingestion'], alreadyCompletedResearch: ['GSCC builtin thread restriction audit'], nextEvidenceNeeded: 'Clean GSCC build + live BO7 Survival wave & revive test.' },
  { rank: 8, id: 'blocker-8', title: 'FPS optimization (RTX 3060)', firstDiscoveryDate: '2026-12-04', status: 'prototype_only', failedApproaches: ['Estimating FPS without live GPU telemetry'], successfulPartialFixes: ['Read-only RTX 3060 telemetry probe & Original/Balanced/Performance presets'], alreadyCompletedResearch: ['12 GB VRAM budget targets'], nextEvidenceNeeded: 'Measured 60–120 FPS capture on Owner RTX 3060.' },
  { rank: 9, id: 'blocker-9', title: 'Live gameplay verification', firstDiscoveryDate: '2026-12-05', status: 'unresolved', failedApproaches: ['Treating offline Python unit tests as playable certification'], successfulPartialFixes: ['Strict release gate requiring compiler + independent review + live playtest'], alreadyCompletedResearch: ['Playtest verification checklist'], nextEvidenceNeeded: 'Owner or verified PC Bridge live BO7 gameplay session log.' },
  { rank: 10, id: 'blocker-10', title: 'AI workforce connectivity', firstDiscoveryDate: '2026-12-06', status: 'in_development', failedApproaches: ['Counting registered agents as online without authenticated heartbeats'], successfulPartialFixes: ['Codex 1–30 registration vs live heartbeat separation, auto-queue, Coordinator Failover'], alreadyCompletedResearch: ['Nexus heartbeat & ACK protocol'], nextEvidenceNeeded: 'Authenticated Codex workers heartbeating via live PC Bridge.' },
  { rank: 11, id: 'blocker-11', title: 'Hub connectivity', firstDiscoveryDate: '2026-12-07', status: 'in_development', failedApproaches: ['Hardcoding port 8778 or requiring admin rights unconditionally'], successfulPartialFixes: ['v2.6.0 Windows PC Bridge EXE wizard with 15-point audit, PS 5.1, Startup fallback'], alreadyCompletedResearch: ['Cloud Run outbound HTTPS bridge pattern'], nextEvidenceNeeded: 'Live Windows PC running BlackwingPCBridge.exe reporting authenticated heartbeat.' },
  { rank: 12, id: 'blocker-12', title: 'Independent security & honesty enforcement', firstDiscoveryDate: '2026-12-08', status: 'in_development', failedApproaches: ['Allowing implementers to self-approve security reviews'], successfulPartialFixes: ['Non-self-review enforcement, Rule 001 checks, zero fake buttons'], alreadyCompletedResearch: ['Owner-approval matrix for high-risk actions'], nextEvidenceNeeded: 'End-to-end live audit sign-off across PC Bridge + first playable map.' },
];

const DEFAULT_QA_CATEGORIES: QaCategoryRecord[] = [
  { id: 'qa-pc-bridge', label: 'PC Bridge Auth & Recovery', status: 'offline_passed', independentReviewer: null, lastRunAt: null, notes: 'Automated contract tests passing; live Windows EXE test pending.' },
  { id: 'qa-ingame-controls', label: 'In-Game Controls & Approvals', status: 'offline_passed', independentReviewer: null, lastRunAt: null, notes: '16-control matrix verified offline; live Kronus test pending.' },
  { id: 'qa-compiler', label: 'Native Compiler Diagnostics', status: 'offline_passed', independentReviewer: null, lastRunAt: null, notes: 'Log parser & milestone guards verified offline.' },
  { id: 'qa-survival-gsc', label: 'Blackwing Survival GSC Compile', status: 'failing', independentReviewer: null, lastRunAt: null, notes: 'Blocked by Usage of thread modifier on a builtin call.' },
  { id: 'qa-storage-safety', label: 'Storage Safety & Rollback', status: 'offline_passed', independentReviewer: null, lastRunAt: null, notes: 'Linker-lock cleanup block verified offline.' },
  { id: 'qa-map-switching', label: '20-Cycle Map Switching Soak', status: 'not_run', independentReviewer: null, lastRunAt: null, notes: '0/20 live BO7 cycles executed.' },
  { id: 'qa-materials', label: 'Transparent Materials & Lighting', status: 'not_run', independentReviewer: null, lastRunAt: null, notes: 'Awaiting live RTX 3060 frame validation.' },
  { id: 'qa-rtx3060-fps', label: 'RTX 3060 60-120 FPS Stability', status: 'not_run', independentReviewer: null, lastRunAt: null, notes: 'Awaiting live Windows benchmark.' },
  { id: 'qa-workforce', label: 'AI Workforce Auth & Failover', status: 'offline_passed', independentReviewer: null, lastRunAt: null, notes: 'Failover & non-self-review tested offline.' },
  { id: 'qa-spec-ops', label: 'Special Operations Missions', status: 'not_run', independentReviewer: null, lastRunAt: null, notes: 'No mission verified playable yet.' },
  { id: 'qa-rule001-security', label: 'Rule 001 & Security Sign-Off', status: 'offline_passed', independentReviewer: null, lastRunAt: null, notes: 'Zero stock edits enforced across bridge & wizard.' },
];

function createDefaultState(): PersistedProductionEngineeringState {
  return {
    version: 1,
    compilerSections: DEFAULT_COMPILER_SECTIONS.map((s) => ({ ...s, knownErrors: [...s.knownErrors] })),
    compilerBuilds: [],
    compilerFixes: [],
    firstMapMilestone: DEFAULT_FIRST_MAP_MILESTONE.map((m) => ({ ...m })),
    survival: {
      ...DEFAULT_SURVIVAL_STATE,
      assignedTeam: [...DEFAULT_SURVIVAL_STATE.assignedTeam],
      systems: DEFAULT_SURVIVAL_STATE.systems.map((s) => ({ ...s })),
      incidents: DEFAULT_SURVIVAL_STATE.incidents.map((i) => ({ ...i })),
      functionRegressions: DEFAULT_SURVIVAL_STATE.functionRegressions.map((r) => ({ ...r })),
    },
    storage: {
      previousBuildPeaksGb: [],
      tempDirUsageGb: null,
      duplicateArtifactsCount: 0,
      reclaimableIntermediatesGb: null,
      incrementalCacheHitRatePct: null,
      toolchainVersions: {
        pcBridgeWizard: '2.6.0',
        station2CompilerDiagnostics: '2.6.0',
        nodeRuntime: process.version,
      },
      cacheInvalidationLog: [],
      packageOfRecordProtected: true,
      packageOfRecordHash: null,
      lastSafePreviewAt: null,
      rollbackManifests: [],
    },
    mapSwitching: {
      subsystems: DEFAULT_MAP_SWITCHING_SUBSYSTEMS.map((s) => ({ ...s })),
      targetCycles: 20,
      cycles: [],
    },
    rtx3060Performance: {
      targetGpu: 'NVIDIA GeForce RTX 3060 (12 GB VRAM)',
      targetFpsRange: '60-120 FPS',
      activePreset: 'Balanced',
      presets: [
        { id: 'Original', description: 'Native texture pools & full dynamic lighting (baseline quality)', liveVerified: false },
        { id: 'Balanced', description: 'Tuned shadow cascades & streaming budget for 60-90 FPS on RTX 3060', liveVerified: false },
        { id: 'Performance', description: 'Reduced volumetric/transparent overdraw targeting 90-120 FPS on RTX 3060', liveVerified: false },
      ],
      optimizationTrackers: [
        { id: 'opt-drawcalls', label: 'Draw-Call Batching', status: 'pending' },
        { id: 'opt-vram-budget', label: '12 GB VRAM Streaming Budget', status: 'prototype' },
        { id: 'opt-alpha-overdraw', label: 'Transparent Overdraw Reduction', status: 'prototype' },
        { id: 'opt-shadow-cascades', label: 'Shadow Cascade Tuning', status: 'pending' },
        { id: 'opt-lod-chains', label: 'XModel LOD Chains', status: 'pending' },
        { id: 'opt-occluders', label: 'Portal & Occluder Culling', status: 'pending' },
        { id: 'opt-ai-tick', label: 'AI Wave Tick Budgeting', status: 'pending' },
        { id: 'opt-particles', label: 'FX / Particle Budget Cap', status: 'pending' },
        { id: 'opt-frametime-p99', label: '1% Low Frametime Stability', status: 'pending' },
        { id: 'opt-shader-warmup', label: 'Shader Warmup Pre-Cache', status: 'pending' },
        { id: 'opt-unload-leaks', label: 'Multi-Match VRAM Leak Check', status: 'pending' },
      ],
    },
    weaponAndCharacter: {
      trackedAspects: [
        { id: 'wc-rig-skeleton', label: 'Character Rig & Skeleton Binding', status: 'reference_only' },
        { id: 'wc-viewmodel', label: 'First-Person Viewmodels', status: 'reference_only' },
        { id: 'wc-worldmodel', label: 'Third-Person Worldmodels', status: 'reference_only' },
        { id: 'wc-ballistics', label: 'Weapon Ballistics & Recoil Tables', status: 'pending' },
        { id: 'wc-reload-anim', label: 'Reload & ADS Animation Graphs', status: 'reference_only' },
        { id: 'wc-attachments', label: 'Attachment Mounting Points', status: 'pending' },
        { id: 'wc-pap-upgrades', label: 'Upgrade Tier Scaling', status: 'pending' },
        { id: 'wc-hitboxes', label: 'Character Hitbox Alignment', status: 'pending' },
        { id: 'wc-audio-foley', label: 'Weapon Fire & Foley Audio', status: 'reference_only' },
        { id: 'wc-muzzle-fx', label: 'Muzzle Flash & Tracer FX', status: 'pending' },
        { id: 'wc-materials', label: 'PBR Albedo/Roughness/Normal Maps', status: 'reference_only' },
        { id: 'wc-hud-icons', label: 'HUD Killfeed & Loadout Icons', status: 'pending' },
        { id: 'wc-coop-sync', label: 'Co-op Replication & Cosmetics', status: 'pending' },
        { id: 'wc-clearance', label: 'Security & Asset Clearance Audit', status: 'pending' },
      ],
      referenceMaterial: [
        { id: 'ref-iw6-archive', title: 'IW6 / Ghosts Reference Specifications', source: 'Research Archive (Reference Only)', note: 'Held under Blocker #3 until clearance audit completes.' },
      ],
      authorizedIntegrationAssets: [
        { id: 'auth-bw-original-hud', title: 'Blackwing Survival: Original HUD & Class Icons', licenseClearance: 'Original Blackwing Studio Asset', verifiedHash: null },
      ],
    },
    specialOps: {
      trackedAspects: [
        { id: 'so-mission-schema', label: 'Mission JSON Template Schema', status: 'template_validated' },
        { id: 'so-objectives', label: 'Objective State Machine', status: 'pending' },
        { id: 'so-briefing-ui', label: 'Mission Briefing & Loadout UI', status: 'pending' },
        { id: 'so-timer-scoring', label: 'Star Rating & Timer Rules', status: 'pending' },
        { id: 'so-stealth-alert', label: 'Stealth / Alert Escalation', status: 'pending' },
        { id: 'so-extraction', label: 'Extraction Trigger & Exfil', status: 'pending' },
        { id: 'so-enemy-squads', label: 'Enemy Squad Spawners', status: 'pending' },
        { id: 'so-coop-revive', label: '2-4 Player Co-op Revive', status: 'pending' },
        { id: 'so-intel-pickups', label: 'Intel & Optional Side Goals', status: 'pending' },
        { id: 'so-checkpoints', label: 'Checkpoint & Retry Recovery', status: 'pending' },
        { id: 'so-navmesh', label: 'Mission NavMesh Coverage', status: 'pending' },
        { id: 'so-voice-cues', label: 'Tactical Radio Cues', status: 'pending' },
        { id: 'so-live-playtest', label: 'Live BO7 Certification', status: 'pending' },
      ],
      missions: [
        {
          id: 'specops-blackwing-01',
          name: 'Operation Iron Signal (Original Spec Ops Template)',
          templateValidated: true,
          scriptsCompiled: false,
          liveVerified: false,
          playable: false,
          blockingReason: 'Scripts not compiled and live BO7 execution unverified — never marked playable prematurely.',
        },
      ],
    },
    menuDesign: {
      screens: [
        { id: 'menu-hub-home', screenName: 'Station 2 Operations Hub', sourcePath: 'src/App.tsx', keyboardMouseBound: true, controllerBound: false, unsupportedButtonsFlagged: [], liveInGameVerified: false },
        { id: 'menu-ingame-controls', screenName: 'In-Game Control Center (16 Controls)', sourcePath: 'src/components/RemotePcCommandCenterPanel.tsx', keyboardMouseBound: true, controllerBound: false, unsupportedButtonsFlagged: ['prepare_private_session', 'select_map', 'game_settings', 'match_init', 'match_restart', 'return_to_menu', 'map_switching', 'character_selection', 'weapon_loadouts', 'progression_settings', 'survival_rules', 'enemy_difficulty'], liveInGameVerified: false },
        { id: 'menu-survival-lobby', screenName: 'Blackwing Survival: Original Lobby Menu', sourcePath: 'scripts/survival/bw_survival_menu.gsc', keyboardMouseBound: false, controllerBound: false, unsupportedButtonsFlagged: ['Start Live Survival Match (blocked by GSCC compile error)'], liveInGameVerified: false },
      ],
    },
    blockerHistory: DEFAULT_BLOCKER_HISTORY.map((b) => ({
      ...b,
      failedApproaches: [...b.failedApproaches],
      successfulPartialFixes: [...b.successfulPartialFixes],
      alreadyCompletedResearch: [...b.alreadyCompletedResearch],
    })),
    qaCenter: {
      independentReviewRequired: true,
      categories: DEFAULT_QA_CATEGORIES.map((c) => ({ ...c })),
    },
    releaseCenter: {
      candidates: [
        {
          id: 'rel-survival-original',
          name: 'Blackwing Survival: Original (v0.1)',
          category: 'survival_original',
          buildHash: null,
          compilerPassed: true,
          independentReviewPassed: false,
          liveBo7PlaytestPassed: false,
          readyForMeToPlay: false,
          blockingReasons: [
            'SOURCE COMPILED — ARTIFACT AND LIVE VERIFICATION PENDING (GSCC hash & live BO7 playtest not yet certified)',
            'Independent native map registration not live-verified',
          ],
        },
        {
          id: 'rel-first-original-map',
          name: 'First Independent Original Map',
          category: 'custom_map',
          buildHash: null,
          compilerPassed: false,
          independentReviewPassed: false,
          liveBo7PlaytestPassed: false,
          readyForMeToPlay: false,
          blockingReasons: [
            '9-stage milestone incomplete (Registration, Gameplay, Performance require live BO7 proof)',
          ],
        },
        {
          id: 'rel-pc-bridge-exe',
          name: 'Windows PC Bridge EXE Wizard (v2.6.0)',
          category: 'tool_package',
          buildHash: null,
          compilerPassed: true,
          independentReviewPassed: true,
          liveBo7PlaytestPassed: false,
          readyForMeToPlay: false,
          blockingReasons: [
            '15/15 automated P0 checks passed; awaiting live Windows PC installation & heartbeat verification',
          ],
        },
      ],
    },
  };
}

// ============================================================================
// COMPILER LOG ANALYSIS PATTERNS (12 SECTIONS + SURVIVAL THREAD BUILTIN BUG)
// ============================================================================

const SECTION_PATTERNS: Array<{ sectionId: CompilerSectionId; label: string; regex: RegExp }> = [
  { sectionId: 'script_compilation', label: 'GSC/GSCC Script Compilation', regex: /thread modifier on a builtin call|gscc|gsc\s+compile|syntax error.*\.gsc|undefined function/i },
  { sectionId: 'world_registration', label: 'World Registration', regex: /fastfile.*register|zone.*not found|host map|world_registration|unknown map/i },
  { sectionId: 'materials', label: 'Materials & Transparency', regex: /material|shader|alpha|transparen|decal|foliage|glass|water/i },
  { sectionId: 'navigation', label: 'Navigation Mesh (NavMesh)', regex: /navmesh|pathnode|navigation|ai path/i },
  { sectionId: 'collision', label: 'Collision Clips & Hulls', regex: /collision|clip brush|hull|col_map/i },
  { sectionId: 'physics', label: 'Physics Volumes', regex: /physics|physpreset|rigidbody/i },
  { sectionId: 'geometry', label: 'Geometry & XModel/BSP', regex: /xmodel|bsp|vertex|triangle|mesh|geometry/i },
  { sectionId: 'world_streaming', label: 'World Streaming & Zones', regex: /stream|zone.*limit|chunk|xasset pool/i },
  { sectionId: 'lighting', label: 'Lighting & Probes', regex: /lightmap|lightgrid|probe|radiosity/i },
  { sectionId: 'asset_dependency', label: 'Asset Dependency Graph', regex: /missing asset|dependency|unresolved reference|could not find file/i },
  { sectionId: 'world_initialization', label: 'World Initialization', regex: /world_init|level_init|spawn.*fail|init.*abort/i },
  { sectionId: 'resource_unloading', label: 'Resource Unloading & Cleanup', regex: /unload|memory leak|vram leak|teardown/i },
];

const SOURCE_REF_REGEX = /([A-Za-z0-9_./\\-]+\.(?:gsc|gsh|csc|cs|py|cpp|hpp|h|c|json|csv|zone|map))(?::(\d+)|\((\d+)\)|\s+line\s+(\d+))/i;
const THREAD_BUILTIN_REGEX = /usage of thread modifier on a builtin call/i;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

export class ProductionEngineeringEngine {
  private readonly storePath: string;
  private state: PersistedProductionEngineeringState;

  constructor(dataDir: string) {
    this.storePath = path.resolve(dataDir, 'production-engineering-state.json');
    this.state = this.loadState();
  }

  private loadState(): PersistedProductionEngineeringState {
    const baseline = createDefaultState();
    if (!fs.existsSync(this.storePath)) {
      return baseline;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.storePath, 'utf8')) as Partial<PersistedProductionEngineeringState>;
      return {
        ...baseline,
        ...parsed,
        compilerSections: Array.isArray(parsed.compilerSections) && parsed.compilerSections.length === 12
          ? parsed.compilerSections
          : baseline.compilerSections,
        compilerBuilds: Array.isArray(parsed.compilerBuilds) ? parsed.compilerBuilds.slice(-60) : [],
        compilerFixes: Array.isArray(parsed.compilerFixes) ? parsed.compilerFixes.slice(-120) : [],
        firstMapMilestone: Array.isArray(parsed.firstMapMilestone) && parsed.firstMapMilestone.length === 9
          ? parsed.firstMapMilestone
          : baseline.firstMapMilestone,
        survival: parsed.survival && Array.isArray(parsed.survival.systems) && parsed.survival.systems.length === 10
          ? { ...baseline.survival, ...parsed.survival }
          : baseline.survival,
        storage: parsed.storage ? { ...baseline.storage, ...parsed.storage } : baseline.storage,
        mapSwitching: parsed.mapSwitching && Array.isArray(parsed.mapSwitching.subsystems)
          ? { ...baseline.mapSwitching, ...parsed.mapSwitching }
          : baseline.mapSwitching,
        blockerHistory: Array.isArray(parsed.blockerHistory) && parsed.blockerHistory.length === 12
          ? parsed.blockerHistory
          : baseline.blockerHistory,
        qaCenter: parsed.qaCenter && Array.isArray(parsed.qaCenter.categories)
          ? { ...baseline.qaCenter, ...parsed.qaCenter }
          : baseline.qaCenter,
        releaseCenter: parsed.releaseCenter && Array.isArray(parsed.releaseCenter.candidates)
          ? parsed.releaseCenter
          : baseline.releaseCenter,
      };
    } catch {
      return baseline;
    }
  }

  private saveState(): void {
    try {
      const dir = path.dirname(this.storePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmp = `${this.storePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmp, this.storePath);
    } catch {
      // Non-fatal in read-only test harnesses
    }
  }

  public getOverview() {
    const now = Date.now();
    const blockerHistoryWithDays = this.state.blockerHistory.map((b) => {
      const firstMs = Date.parse(b.firstDiscoveryDate);
      const daysUnresolved = Number.isFinite(firstMs)
        ? Math.max(0, Math.floor((now - firstMs) / 86_400_000))
        : 0;
      return { ...b, daysUnresolved };
    });

    const pythonCycles = this.state.mapSwitching.cycles.filter((c) => c.mode === 'python_prototype');
    const liveCycles = this.state.mapSwitching.cycles.filter((c) => c.mode === 'live_ingame_bo7');

    return {
      compiler: {
        sections: this.state.compilerSections,
        builds: this.state.compilerBuilds.slice(0, 20),
        proposedFixes: this.state.compilerFixes.filter((f) => f.status === 'proposed'),
        verifiedFixes: this.state.compilerFixes.filter((f) => f.status === 'verified'),
      },
      firstMapMilestone: {
        stages: this.state.firstMapMilestone,
        completedCount: this.state.firstMapMilestone.filter((s) => s.status === 'complete_verified').length,
        totalStages: this.state.firstMapMilestone.length,
        honestyGuardActive: true,
      },
      survival: this.state.survival,
      storage: this.state.storage,
      mapSwitching: {
        subsystems: this.state.mapSwitching.subsystems,
        targetCycles: this.state.mapSwitching.targetCycles,
        cycles: this.state.mapSwitching.cycles,
        pythonPrototypePassedCount: pythonCycles.filter((c) => c.passed).length,
        liveInGamePassedCount: liveCycles.filter((c) => c.passed).length,
        liveInGameVerified: liveCycles.filter((c) => c.passed).length >= this.state.mapSwitching.targetCycles,
      },
      rtx3060Performance: this.state.rtx3060Performance,
      weaponAndCharacter: this.state.weaponAndCharacter,
      specialOps: this.state.specialOps,
      menuDesign: this.state.menuDesign,
      blockerHistory: blockerHistoryWithDays,
      qaCenter: this.state.qaCenter,
      releaseCenter: this.state.releaseCenter,
    };
  }

  // ── Compiler Log Analysis & Build Comparison ──────────────────────────────

  public analyzeCompilerLog(input: {
    logText: string;
    mapId?: string;
    buildHash?: string;
    outcome?: 'succeeded' | 'failed';
    submittedBy: string;
  }): CompilerBuildRecord {
    const raw = String(input.logText ?? '').slice(0, 60_000);
    const lines = raw.split(/\r?\n/);
    const highlightedErrors: HighlightedLogLine[] = [];
    const sourceReferences: Array<{ file: string; line: number; excerpt: string }> = [];
    let firstFailingSectionId: CompilerSectionId | null = null;
    let firstFailingSectionLabel: string | null = null;
    let detectedSurvivalThreadBuiltinBug = false;

    for (let i = 0; i < lines.length; i += 1) {
      const lineText = lines[i];
      const isError = /\b(error|fatal|exception|failed|unresolved|usage of thread modifier on a builtin call)\b/i.test(lineText);
      const isWarn = !isError && /\b(warn|warning)\b/i.test(lineText);
      if (!isError && !isWarn) continue;

      const refMatch = lineText.match(SOURCE_REF_REGEX);
      const sourceFile = refMatch ? refMatch[1] : null;
      const sourceLine = refMatch ? Number(refMatch[2] || refMatch[3] || refMatch[4] || 0) || null : null;

      if (highlightedErrors.length < 40) {
        highlightedErrors.push({
          lineNumber: i + 1,
          text: lineText.slice(0, 320),
          severity: isError ? 'error' : 'warn',
          sourceFile,
          sourceLine,
        });
      }

      if (sourceFile && sourceLine && sourceReferences.length < 25) {
        sourceReferences.push({ file: sourceFile, line: sourceLine, excerpt: lineText.slice(0, 200) });
      }

      if (THREAD_BUILTIN_REGEX.test(lineText)) {
        detectedSurvivalThreadBuiltinBug = true;
      }

      if (isError && !firstFailingSectionId) {
        for (const pat of SECTION_PATTERNS) {
          if (pat.regex.test(lineText)) {
            firstFailingSectionId = pat.sectionId;
            firstFailingSectionLabel = pat.label;
            break;
          }
        }
      }
    }

    const hasErrorLines = highlightedErrors.some((h) => h.severity === 'error');
    const inferredOutcome: 'succeeded' | 'failed' =
      input.outcome ?? (hasErrorLines ? 'failed' : 'succeeded');

    if (inferredOutcome === 'failed' && !firstFailingSectionId) {
      firstFailingSectionId = 'asset_dependency';
      firstFailingSectionLabel = 'Asset Dependency Graph';
    }

    const buildHash = (input.buildHash?.trim() || crypto.createHash('sha256').update(raw).digest('hex').slice(0, 12));
    const record: CompilerBuildRecord = {
      id: makeId('build'),
      mapId: (input.mapId?.trim() || 'blackwing-original-01').slice(0, 80),
      buildHash,
      outcome: inferredOutcome,
      recordedAt: new Date().toISOString(),
      firstFailingSectionId: inferredOutcome === 'failed' ? firstFailingSectionId : null,
      firstFailingSectionLabel: inferredOutcome === 'failed' ? firstFailingSectionLabel : null,
      highlightedErrors,
      sourceReferences,
      detectedSurvivalThreadBuiltinBug,
      rawLogExcerpt: raw.slice(0, 1500),
      submittedBy: input.submittedBy,
    };

    this.state.compilerBuilds.unshift(record);
    this.state.compilerBuilds = this.state.compilerBuilds.slice(0, 60);

    if (record.firstFailingSectionId) {
      const sec = this.state.compilerSections.find((s) => s.id === record.firstFailingSectionId);
      if (sec) {
        sec.latestBuildHash = buildHash;
        sec.status = 'blocked';
        const firstErr = highlightedErrors.find((h) => h.severity === 'error')?.text;
        if (firstErr && !sec.knownErrors.includes(firstErr)) {
          sec.knownErrors = [firstErr, ...sec.knownErrors].slice(0, 12);
        }
      }
    }

    // Automatically ingest Survival "Usage of thread modifier on a builtin call" report
    if (detectedSurvivalThreadBuiltinBug) {
      const ref = sourceReferences[0];
      this.ingestSurvivalCompilerReport({
        logText: raw,
        buildHash,
        sourceFile: ref?.file ?? null,
        sourceLine: ref?.line ?? null,
        reportedBy: input.submittedBy,
      });
    }

    this.saveState();
    return record;
  }

  public compareBuilds(successBuildId?: string, failedBuildId?: string) {
    const successBuild = successBuildId
      ? this.state.compilerBuilds.find((b) => b.id === successBuildId) ?? null
      : this.state.compilerBuilds.find((b) => b.outcome === 'succeeded') ?? null;
    const failedBuild = failedBuildId
      ? this.state.compilerBuilds.find((b) => b.id === failedBuildId) ?? null
      : this.state.compilerBuilds.find((b) => b.outcome === 'failed') ?? null;

    if (!successBuild || !failedBuild) {
      return {
        comparable: false,
        reason: 'Requires at least one recorded succeeded build and one recorded failed build to compare.',
        successBuild,
        failedBuild,
        newErrorsInFailedBuild: [] as string[],
      };
    }

    const successErrorSet = new Set(successBuild.highlightedErrors.map((e) => e.text));
    const newErrorsInFailedBuild = failedBuild.highlightedErrors
      .filter((e) => e.severity === 'error' && !successErrorSet.has(e.text))
      .map((e) => e.text);

    return {
      comparable: true,
      successBuild,
      failedBuild,
      firstFailingSection: failedBuild.firstFailingSectionLabel,
      newErrorsInFailedBuild,
      sourceFilesDiffering: Array.from(new Set(failedBuild.sourceReferences.map((r) => `${r.file}:${r.line}`))),
    };
  }

  public recordProposedFix(input: {
    sectionId: CompilerSectionId;
    summary: string;
    sourceFile?: string | null;
    sourceLine?: number | null;
    proposedBy: string;
  }): { ok: true; fix: CompilerFixEntry } | { ok: false; error: string } {
    const sec = this.state.compilerSections.find((s) => s.id === input.sectionId);
    if (!sec) {
      return { ok: false, error: `Unknown compiler section: ${input.sectionId}` };
    }
    const summary = input.summary.trim();
    if (!summary) {
      return { ok: false, error: 'Proposed fix summary is required.' };
    }
    const entry: CompilerFixEntry = {
      id: makeId('fix'),
      sectionId: input.sectionId,
      summary: summary.slice(0, 500),
      sourceFile: input.sourceFile?.trim() || null,
      sourceLine: typeof input.sourceLine === 'number' && input.sourceLine > 0 ? input.sourceLine : null,
      proposedBy: input.proposedBy,
      proposedAt: new Date().toISOString(),
      status: 'proposed',
      verifiedBy: null,
      verifiedAt: null,
      verificationEvidence: null,
    };
    this.state.compilerFixes.unshift(entry);
    this.state.compilerFixes = this.state.compilerFixes.slice(0, 120);
    this.saveState();
    return { ok: true, fix: entry };
  }

  public verifyFixWithEvidence(input: {
    fixId: string;
    verifiedBy: string;
    verificationEvidence: string;
  }): { ok: true; fix: CompilerFixEntry } | { ok: false; error: string; statusCode: number } {
    const entry = this.state.compilerFixes.find((f) => f.id === input.fixId);
    if (!entry) {
      return { ok: false, error: 'Compiler fix not found.', statusCode: 404 };
    }
    if (entry.proposedBy.toLowerCase() === input.verifiedBy.trim().toLowerCase()) {
      return {
        ok: false,
        error: 'Independent verification required: the author who proposed a fix cannot self-verify it.',
        statusCode: 403,
      };
    }
    const evidence = input.verificationEvidence.trim();
    if (evidence.length < 10) {
      return {
        ok: false,
        error: 'Verification requires concrete compiler/runtime evidence (minimum 10 characters).',
        statusCode: 400,
      };
    }
    entry.status = 'verified';
    entry.verifiedBy = input.verifiedBy;
    entry.verifiedAt = new Date().toISOString();
    entry.verificationEvidence = evidence.slice(0, 800);
    this.saveState();
    return { ok: true, fix: entry };
  }

  // ── 9-Stage First Independent Original Map Milestone (Strict Honesty Guard) ─

  public submitMilestoneEvidence(input: {
    stageId: FirstMapMilestoneStageId;
    evidenceType: MilestoneEvidenceType;
    summary: string;
    verifiedBy: string;
  }): { ok: true; stage: FirstMapMilestoneStage } | { ok: false; error: string; statusCode: number } {
    const stage = this.state.firstMapMilestone.find((s) => s.id === input.stageId);
    if (!stage) {
      return { ok: false, error: `Unknown milestone stage: ${input.stageId}`, statusCode: 404 };
    }
    const summary = input.summary.trim();
    if (!summary) {
      return { ok: false, error: 'Evidence summary is required.', statusCode: 400 };
    }

    // NON-NEGOTIABLE HONESTY GUARD: Never mark Registration, Gameplay, or Performance complete from manifest or offline test!
    if (
      stage.requiresLiveBo7Runtime &&
      input.evidenceType !== 'live_bo7_runtime'
    ) {
      return {
        ok: false,
        error: `Honesty Guard Blocked: Stage "${stage.label}" requires genuine live BO7 runtime evidence ("live_bo7_runtime"). Cannot mark native registration, gameplay, or performance complete from "${input.evidenceType}".`,
        statusCode: 400,
      };
    }

    stage.evidenceType = input.evidenceType;
    stage.evidenceSummary = summary.slice(0, 600);
    stage.verifiedAt = new Date().toISOString();
    stage.verifiedBy = input.verifiedBy;
    stage.status =
      input.evidenceType === 'manifest_only' || input.evidenceType === 'offline_test'
        ? 'offline_only'
        : 'complete_verified';

    this.saveState();
    return { ok: true, stage };
  }

  // ── Blackwing Survival: Original Report Ingestion ─────────────────────────

  public ingestSurvivalCompilerReport(input: {
    logText: string;
    buildHash?: string | null;
    sourceFile?: string | null;
    sourceLine?: number | null;
    reportedBy: string;
  }) {
    const text = String(input.logText ?? '').slice(0, 20_000);
    const hasThreadBuiltin = THREAD_BUILTIN_REGEX.test(text);
    const refMatch = text.match(SOURCE_REF_REGEX);
    const detectedFile = input.sourceFile || (refMatch ? refMatch[1] : null);
    const detectedLine = input.sourceLine || (refMatch ? Number(refMatch[2] || refMatch[3] || refMatch[4] || 0) || null : null);
    const signature = hasThreadBuiltin
      ? 'Usage of thread modifier on a builtin call'
      : text.split(/\r?\n/).find((l) => /error|fatal|gscc/i.test(l))?.trim().slice(0, 240) || 'GSCC compilation report';

    const isSuccess = /\b(0 errors|compiled successfully|gscc ok)\b/i.test(text) && !hasThreadBuiltin && !/\berror\b/i.test(text);

    if (input.buildHash) {
      this.state.survival.latestBuildHash = input.buildHash.trim().slice(0, 64);
    }

    if (isSuccess) {
      this.state.survival.gscCompilationStatus = 'source_compiled_verification_pending';
      this.state.survival.statusBannerLabel = 'SOURCE COMPILED — ARTIFACT AND LIVE VERIFICATION PENDING';
      this.state.survival.gsccArtifactVerified = false;
      this.state.survival.currentCompilerError = null;
      this.state.survival.lastReconciledAt = new Date().toISOString();
      this.state.survival.reconciliationSource = `Compiled cleanly via ${input.reportedBy}; artifact hash & live BO7 runtime test pending.`;
      this.state.survival.playtestReadiness = 'not_ready';
      for (const inc of this.state.survival.incidents) {
        if (inc.status === 'open') inc.status = 'fix_proposed';
      }
      for (const sys of this.state.survival.systems) {
        if (sys.status === 'blocked_compiler') {
          sys.status = 'offline_tested';
          sys.lastRegressionResult = 'passed_offline';
        }
      }
    } else {
      this.state.survival.gscCompilationStatus = 'failing';
      this.state.survival.statusBannerLabel = 'GSCC COMPILATION FAILING — ACTION REQUIRED';
      this.state.survival.gsccArtifactVerified = false;
      this.state.survival.currentCompilerError = signature;
      this.state.survival.lastReconciledAt = new Date().toISOString();
      this.state.survival.reconciliationSource = `Failure reported by ${input.reportedBy}`;
      this.state.survival.playtestReadiness = 'not_ready';

      const incident: SurvivalCompilerIncident = {
        id: makeId('surv-inc'),
        recordedAt: new Date().toISOString(),
        signature,
        sourceFile: detectedFile,
        sourceLine: detectedLine,
        buildHash: input.buildHash?.trim() || null,
        excerpt: text.slice(0, 600),
        status: 'open',
        reportedBy: input.reportedBy,
      };
      this.state.survival.incidents.unshift(incident);
      this.state.survival.incidents = this.state.survival.incidents.slice(0, 40);

      if (detectedFile) {
        const matchedSys = this.state.survival.systems.find(
          (s) => s.gscScriptPath.toLowerCase().endsWith(path.basename(detectedFile).toLowerCase()),
        );
        if (matchedSys) {
          matchedSys.status = 'blocked_compiler';
          matchedSys.lastRegressionResult = 'failed';
          matchedSys.notes = `GSCC Error${detectedLine ? ` (line ${detectedLine})` : ''}: ${signature}`;
        }
      }
    }

    this.saveState();
    return {
      survival: this.state.survival,
      detectedThreadBuiltinBug: hasThreadBuiltin,
      detectedFile,
      detectedLine,
      isSuccess,
    };
  }

  public reconcileSurvivalCompiledArtifact(input: {
    artifactHash: string;
    artifactPath?: string | null;
    compilerVersion?: string | null;
    reportedBy: string;
  }):
    | { ok: true; survival: SurvivalDevelopmentState }
    | { ok: false; statusCode: number; error: string } {
    const cleanHash = String(input.artifactHash ?? '').trim().toLowerCase();
    if (!/^[a-f0-9]{16,64}$/.test(cleanHash)) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Valid SHA-256 hex artifactHash (16–64 hex characters) is required to reconcile Survival compiled artifact.',
      };
    }

    const now = new Date().toISOString();
    const artifactLabel = input.artifactPath?.trim() || 'compiled_survival_mod.gsc.bin';
    const compilerVer = input.compilerVersion?.trim() || 'gscc-local';

    this.state.survival.gscCompilationStatus = 'compiled_offline';
    this.state.survival.statusBannerLabel = 'ARTIFACT COMPILED & SHA-256 VERIFIED — LIVE BO7 PLAYTEST PENDING';
    this.state.survival.gsccArtifactVerified = true;
    this.state.survival.currentCompilerError = null;
    this.state.survival.latestBuildHash = cleanHash;
    this.state.survival.lastReconciledAt = now;
    this.state.survival.reconciliationSource = `Verified compiled artifact ${artifactLabel} (${compilerVer}, SHA-256 ${cleanHash.slice(0, 16)}…) via ${input.reportedBy}. Live BO7 playtest still required.`;
    // Honesty guard: artifact verification NEVER marks live playtest ready on its own
    this.state.survival.playtestReadiness = 'not_ready';

    for (const sys of this.state.survival.systems) {
      if (sys.status === 'blocked_compiler' || sys.status === 'in_development') {
        sys.status = 'offline_tested';
        sys.lastRegressionResult = 'passed_offline';
      }
    }

    const relCand = this.state.releaseCenter.candidates.find((r) => r.id === 'rel-survival-original');
    if (relCand) {
      relCand.buildHash = cleanHash;
      relCand.compilerPassed = true;
      relCand.liveBo7PlaytestPassed = false;
      relCand.readyForMeToPlay = false;
      relCand.blockingReasons = [
        'GSCC artifact SHA-256 verified offline — live BO7 launch, functional in-game main menu check, and RTX 3060 gameplay verification still required.',
      ];
    }

    const scriptSec = this.state.compilerSections.find((s) => s.id === 'script_compilation');
    if (scriptSec) {
      scriptSec.status = 'prototype_offline';
      scriptSec.latestBuildHash = cleanHash;
      scriptSec.notes = `Survival GSCC artifact SHA-256 verified (${cleanHash.slice(0, 16)}…). Awaiting live BO7 playtest.`;
    }

    this.saveState();
    return { ok: true, survival: this.state.survival };
  }

  // ── Advanced Storage Management + "Can This Build Run?" ───────────────────

  public evaluateCanThisBuildRun(input: {
    pcConnected: boolean;
    hardware: {
      ramUsedGb: number;
      ramTotalGb: number;
      gpuName: string | null;
      gpuPercent: number | null;
      vramUsedGb: number | null;
      vramTotalGb: number | null;
      disks: Array<{ mount: string; usedGb: number; totalGb: number; freeGb: number }>;
    } | null;
    linkerLocked: boolean;
    linkerLockOwner: string | null;
    estimatedBuildGb?: number;
  }) {
    const requiredGb = Math.max(5, Math.min(500, Number(input.estimatedBuildGb ?? 25) || 25));
    const reasons: string[] = [];

    if (!input.pcConnected || !input.hardware) {
      return {
        verdict: 'UNKNOWN_PC_OFFLINE' as const,
        canRun: false,
        requiredBuildGb: requiredGb,
        bestDrive: null,
        ramFreeGb: null,
        gpuPercent: null,
        linkerAvailable: !input.linkerLocked,
        reasons: [
          'Windows PC Bridge is not currently connected — cannot verify measured disk space, RAM, or GPU load.',
          ...(input.linkerLocked ? [`Linker lock held by ${input.linkerLockOwner ?? 'active build'}.`] : []),
        ],
      };
    }

    const sortedDrives = [...(input.hardware.disks ?? [])].sort((a, b) => b.freeGb - a.freeGb);
    const bestDrive = sortedDrives[0] ?? null;
    const ramFreeGb = Math.max(0, Number((input.hardware.ramTotalGb - input.hardware.ramUsedGb).toFixed(2)));
    const gpuPct = input.hardware.gpuPercent;

    if (!bestDrive) {
      reasons.push('No measured drive telemetry reported by PC Bridge.');
    } else if (bestDrive.freeGb < requiredGb) {
      reasons.push(`Insufficient free storage: highest free drive (${bestDrive.mount}) has ${bestDrive.freeGb.toFixed(1)} GB free, need at least ${requiredGb} GB.`);
    }

    if (ramFreeGb < 4) {
      reasons.push(`Low available RAM: only ${ramFreeGb.toFixed(1)} GB free (minimum 4.0 GB recommended for linker).`);
    }

    if (typeof gpuPct === 'number' && gpuPct >= 95) {
      reasons.push(`GPU heavily saturated (${gpuPct}%). Pause active GPU workloads before compiling lightmaps/materials.`);
    }

    if (input.linkerLocked) {
      reasons.push(`Linker is currently locked by "${input.linkerLockOwner ?? 'active build'}". Wait for active build to finish.`);
    }

    const canRun = reasons.length === 0;
    return {
      verdict: canRun ? ('CAN_RUN' as const) : ('BLOCKED' as const),
      canRun,
      requiredBuildGb: requiredGb,
      bestDrive,
      allDrives: sortedDrives,
      ramFreeGb,
      gpuPercent: gpuPct,
      linkerAvailable: !input.linkerLocked,
      reasons: canRun
        ? [`Verified ready: ${bestDrive!.mount} has ${bestDrive!.freeGb.toFixed(1)} GB free, ${ramFreeGb.toFixed(1)} GB RAM available, linker free.`]
        : reasons,
    };
  }

  public previewSafeStorageCleanup(input: {
    activeBuildRunning: boolean;
    linkerLocked: boolean;
    linkerLockOwner: string | null;
    targetDrive: string;
    actor: string;
  }) {
    if (input.activeBuildRunning || input.linkerLocked) {
      return {
        ok: false as const,
        statusCode: 409,
        error: `Cleanup blocked while build/linker is active (${input.linkerLockOwner ?? 'active build'}). Wait until compilation completes to protect intermediate caches and package-of-record.`,
      };
    }

    const safeDrive = input.targetDrive.trim().slice(0, 16) || 'C:';
    this.state.storage.lastSafePreviewAt = new Date().toISOString();
    this.state.storage.cacheInvalidationLog.unshift({
      id: makeId('cache-prev'),
      at: this.state.storage.lastSafePreviewAt,
      reason: `Read-only cleanup preview requested on ${safeDrive} (zero files deleted; package-of-record protected).`,
      actor: input.actor,
    });
    this.state.storage.cacheInvalidationLog = this.state.storage.cacheInvalidationLog.slice(0, 30);
    this.saveState();

    return {
      ok: true as const,
      readOnlyPreview: true,
      targetDrive: safeDrive,
      packageOfRecordProtected: this.state.storage.packageOfRecordProtected,
      filesDeleted: 0,
      note: 'Read-only preview complete. No archives or intermediates were modified or deleted.',
    };
  }

  // ── Map Switching 20-Cycle Tracker ────────────────────────────────────────

  public recordMapSwitchCycle(input: {
    fromMap: string;
    toMap: string;
    mode: 'python_prototype' | 'live_ingame_bo7';
    passed: boolean;
    memoryDeltaMb?: number | null;
    loadTimeMs?: number | null;
    note?: string;
    recordedBy: string;
  }): MapSwitchCycleRecord {
    const modeCount = this.state.mapSwitching.cycles.filter((c) => c.mode === input.mode).length;
    const rec: MapSwitchCycleRecord = {
      id: makeId('ms-cyc'),
      cycleNumber: modeCount + 1,
      fromMap: input.fromMap.trim().slice(0, 80) || 'zm_blackwing_a',
      toMap: input.toMap.trim().slice(0, 80) || 'zm_blackwing_b',
      mode: input.mode,
      passed: Boolean(input.passed),
      memoryDeltaMb: typeof input.memoryDeltaMb === 'number' ? input.memoryDeltaMb : null,
      loadTimeMs: typeof input.loadTimeMs === 'number' ? input.loadTimeMs : null,
      recordedAt: new Date().toISOString(),
      recordedBy: input.recordedBy,
      note: (input.note ?? '').trim().slice(0, 300),
    };
    this.state.mapSwitching.cycles.unshift(rec);
    this.state.mapSwitching.cycles = this.state.mapSwitching.cycles.slice(0, 80);

    const livePassed = this.state.mapSwitching.cycles.filter(
      (c) => c.mode === 'live_ingame_bo7' && c.passed,
    ).length;
    if (livePassed >= this.state.mapSwitching.targetCycles) {
      const soak = this.state.mapSwitching.subsystems.find((s) => s.id === 'ms-20-cycle-soak');
      if (soak) {
        soak.liveInGameVerified = true;
        soak.notes = `${livePassed}/20 live BO7 cycles verified.`;
      }
    }

    this.saveState();
    return rec;
  }

  // ── Blocker Research Duplication Guard ────────────────────────────────────

  public checkResearchDuplication(blockerId: string, proposedTopic: string) {
    const blocker = this.state.blockerHistory.find((b) => b.id === blockerId);
    if (!blocker) {
      return { found: false, duplicateWarning: false, blocker: null, matchedCompletedResearch: [] as string[], failedApproachesToAvoid: [] as string[] };
    }
    const tokens = proposedTopic
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4);

    const matchedCompletedResearch = blocker.alreadyCompletedResearch.filter((item) => {
      const low = item.toLowerCase();
      return tokens.some((t) => low.includes(t));
    });
    const failedApproachesToAvoid = blocker.failedApproaches.filter((item) => {
      const low = item.toLowerCase();
      return tokens.some((t) => low.includes(t));
    });

    return {
      found: true,
      blocker: { id: blocker.id, rank: blocker.rank, title: blocker.title },
      duplicateWarning: matchedCompletedResearch.length > 0 || failedApproachesToAvoid.length > 0,
      matchedCompletedResearch,
      failedApproachesToAvoid,
      nextEvidenceNeeded: blocker.nextEvidenceNeeded,
    };
  }

  // ── Consolidated Morning Report (P2) ──────────────────────────────────────

  public generateMorningReport(deps: {
    pcConnected: boolean;
    pcBridgeHost: string | null;
    pcHardware: {
      ramUsedGb: number;
      ramTotalGb: number;
      gpuName: string | null;
      gpuPercent: number | null;
      vramUsedGb: number | null;
      vramTotalGb: number | null;
      disks: Array<{ mount: string; usedGb: number; totalGb: number; freeGb: number }>;
    } | null;
    linkerLocked: boolean;
    linkerLockOwner: string | null;
    workforceSummary: {
      totalRegistered: number;
      genuinelyOnlineCount: number;
      activeCoordinatorId: string;
      stalledTasksCount: number;
      expiredCredentialsCount: number;
      idleAvailableWorkersCount: number;
    };
    pendingApprovalsCount: number;
  }) {
    const canRun = this.evaluateCanThisBuildRun({
      pcConnected: deps.pcConnected,
      hardware: deps.pcHardware,
      linkerLocked: deps.linkerLocked,
      linkerLockOwner: deps.linkerLockOwner,
    });
    const overview = this.getOverview();
    const readyToPlay = overview.releaseCenter.candidates.filter((c) => c.readyForMeToPlay);

    return {
      generatedAt: new Date().toISOString(),
      headline: deps.pcConnected
        ? `PC Bridge online (${deps.pcBridgeHost ?? 'Windows PC'}) · ${deps.workforceSummary.genuinelyOnlineCount}/${deps.workforceSummary.totalRegistered} AI workers live · ${readyToPlay.length} builds Ready to Play`
        : `PC Bridge offline (awaiting BlackwingPCBridge.exe on Windows) · ${deps.workforceSummary.genuinelyOnlineCount}/${deps.workforceSummary.totalRegistered} AI workers live · ${readyToPlay.length} builds Ready to Play`,
      pcBridge: {
        connected: deps.pcConnected,
        host: deps.pcBridgeHost,
        canBuildRunVerdict: canRun.verdict,
        canBuildRunReasons: canRun.reasons,
      },
      workforce: deps.workforceSummary,
      survivalOriginal: {
        gscCompilationStatus: overview.survival.gscCompilationStatus,
        currentCompilerError: overview.survival.currentCompilerError,
        playtestReadiness: overview.survival.playtestReadiness,
        openIncidents: overview.survival.incidents.filter((i) => i.status === 'open').length,
      },
      firstOriginalMap: {
        completedStages: overview.firstMapMilestone.completedCount,
        totalStages: overview.firstMapMilestone.totalStages,
      },
      mapSwitching: {
        pythonPrototypePassed: overview.mapSwitching.pythonPrototypePassedCount,
        liveInGamePassed: overview.mapSwitching.liveInGamePassedCount,
        targetCycles: overview.mapSwitching.targetCycles,
      },
      pendingOwnerApprovals: deps.pendingApprovalsCount,
      readyForMeToPlay: readyToPlay,
      topPriorities: [
        !deps.pcConnected
          ? 'Run BlackwingPCBridge_Install.cmd on your Windows PC to establish live authenticated telemetry.'
          : 'PC Bridge connected — capture live RTX 3060 FPS & multi-drive build peak telemetry.',
        overview.survival.currentCompilerError
          ? `Fix Blackwing Survival GSCC error: "${overview.survival.currentCompilerError}"`
          : 'Run live BO7 playtest for Blackwing Survival: Original.',
        'Collect genuine live BO7 runtime evidence for First Independent Original Map registration (Blocker #1).',
      ],
    };
  }
}
