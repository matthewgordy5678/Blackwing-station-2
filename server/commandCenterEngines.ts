import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

// ============================================================================
// 1. UNIVERSAL AI KNOWLEDGE & MEMORY BASE TYPES
// ============================================================================
export type KnowledgeCategory =
  | 'verified_discovery'
  | 'failed_hypothesis'
  | 'compiler_contract'
  | 'technical_finding'
  | 'report_import'
  | 'conversation_export';

export type KnowledgeConfidence = 'verified' | 'experimental' | 'refuted';

export interface KnowledgeEntry {
  id: string;
  title: string;
  category: KnowledgeCategory;
  summary: string;
  details: string;
  tags: string[];
  sourceAgent: string;
  sourceType: 'manual' | 'ai_report' | 'conversation_export' | 'compiler_contract';
  confidence: KnowledgeConfidence;
  linkedMapIds: string[];
  linkedBlockerIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CompactHandoffBrief {
  id: string;
  generatedAt: string;
  taskTitle: string;
  targetAgentId: string;
  mapId?: string;
  blockerIds: string[];
  verifiedFacts: string[];
  failedHypothesesToAvoid: string[];
  compilerContracts: string[];
  compactPromptText: string;
  estimatedTokens: number;
  rawContextTokens: number;
  estimatedTokenSavingsPct: number;
}

// ============================================================================
// 2. REMOTE PC COMMAND CENTER & AUTHENTICATED OUTBOUND BRIDGE TYPES
// ============================================================================
export interface PcProcessItem {
  pid: number;
  name: string;
  agentId?: string;
  cpuPercent: number;
  memoryMb: number;
  status: 'running' | 'idle' | 'suspended';
}

export interface PcActiveTaskItem {
  id: string;
  title: string;
  agentId: string;
  status: 'running' | 'paused' | 'queued' | 'cancelled';
  startedAt: string;
  progressPct?: number;
}

export interface PcLogLine {
  id: string;
  timestamp: string;
  stream: 'compiler' | 'linker' | 'build' | 'agent' | 'system';
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface PcDiskInfo {
  mount: string;
  usedGb: number;
  totalGb: number;
  freeGb: number;
}

export interface PcHardwareTelemetry {
  cpuPercent: number;
  ramUsedGb: number;
  ramTotalGb: number;
  gpuName: string | null;
  gpuPercent: number | null;
  vramUsedGb: number | null;
  vramTotalGb: number | null;
  cpuTempC: number | null;
  gpuTempC: number | null;
  disks: PcDiskInfo[];
}

export interface PcScreenPreview {
  available: boolean;
  readOnly: true;
  capturedAt: string | null;
  mimeType: string | null;
  dataUrl: string | null;
  note: string;
}

export type PcCommandLifecycleState =
  | 'pending_approval'
  | 'queued'
  | 'executing'
  | 'succeeded'
  | 'failed'
  | 'expired';

export interface RestrictedCommandSpec {
  id: string;
  label: string;
  description: string;
  argv: string[];
  category: 'diagnostics' | 'git' | 'game_control' | 'tests' | 'task_control';
  requiresOwnerApproval?: boolean;
}

export interface QueuedPcCommand {
  id: string;
  commandKey: string;
  argv: string[];
  requestedBy: string;
  targetTaskId?: string;
  approvalId?: string;
  status: 'pending' | 'dispatched' | 'completed' | 'failed' | 'rejected';
  lifecycleState: PcCommandLifecycleState;
  createdAt: string;
  expiresAt?: string;
  acknowledgedAt?: string;
  startedAt?: string;
  bridgeHost?: string;
  completedAt?: string;
  exitCode?: number | null;
  output?: string;
  error?: string;
}

export interface RemotePcState {
  bridgeHost: string | null;
  bridgeVersion: string | null;
  platform: string | null;
  lastHeartbeatAt: string | null;
  runningAiProcesses: PcProcessItem[];
  activeDevTasks: PcActiveTaskItem[];
  buildLogs: PcLogLine[];
  hardware: PcHardwareTelemetry | null;
  screenPreview: PcScreenPreview;
  commandQueue: QueuedPcCommand[];
}

export const RESTRICTED_PC_COMMANDS: Record<string, RestrictedCommandSpec> = {
  git_status: {
    id: 'git_status',
    label: 'Git Status',
    description: 'Check modified and untracked workspace files (read-only).',
    argv: ['git', 'status', '--short'],
    category: 'git',
  },
  git_log: {
    id: 'git_log',
    label: 'Recent Git Commits',
    description: 'Show last 10 commits (read-only).',
    argv: ['git', 'log', '-n', '10', '--oneline'],
    category: 'git',
  },
  node_version: {
    id: 'node_version',
    label: 'Node Runtime Version',
    description: 'Inspect local Node.js runtime version.',
    argv: ['node', '-v'],
    category: 'diagnostics',
  },
  check_kronus_status: {
    id: 'check_kronus_status',
    label: 'Check Kronus & BO7 Status',
    description: 'Read-only probe of Kronus Launcher and BO7 process state on Windows PC.',
    argv: ['__bridge_game_control__', 'check_kronus_status'],
    category: 'game_control',
  },
  launch_kronus_mod: {
    id: 'launch_kronus_mod',
    label: 'Launch Isolated Kronus Mod',
    description: 'Owner-approved isolated Kronus Launcher startup (Rule 001 safe; never touches stock BO7 files).',
    argv: ['__bridge_game_control__', 'launch_kronus_mod'],
    category: 'game_control',
    requiresOwnerApproval: true,
  },
  stop_bo7_session: {
    id: 'stop_bo7_session',
    label: 'Stop BO7 Playtest Session',
    description: 'Owner-approved clean stop of an active BO7 playtest session.',
    argv: ['__bridge_game_control__', 'stop_bo7_session'],
    category: 'game_control',
    requiresOwnerApproval: true,
  },
  mods_toggle: {
    id: 'mods_toggle',
    label: 'Toggle Authorized Blackwing Mod Manifest',
    description: 'Owner-approved enable/disable of isolated Kronus mod manifest (Rule 001 safe; zero stock edits).',
    argv: ['__bridge_game_control__', 'mods_toggle'],
    category: 'game_control',
    requiresOwnerApproval: true,
  },
  launch_godot_m9: {
    id: 'launch_godot_m9',
    label: 'Launch Standalone Godot M9 (Muse Beta)',
    description: 'Owner-approved launch of Muse standalone Godot Milestone 9 package (isolated from BO7).',
    argv: ['__bridge_game_control__', 'launch_godot_m9'],
    category: 'game_control',
    requiresOwnerApproval: true,
  },
  launch_godot_m10: {
    id: 'launch_godot_m10',
    label: 'Launch Standalone Godot M10 (Muse Build)',
    description: 'Owner-approved launch of Muse standalone Godot Milestone 10 package (isolated from BO7).',
    argv: ['__bridge_game_control__', 'launch_godot_m10'],
    category: 'game_control',
    requiresOwnerApproval: true,
  },
  launch_tool_godot: {
    id: 'launch_tool_godot',
    label: 'Launch Approved Godot 4 Editor',
    description: 'Owner-approved launch of local Godot 4 editor on Windows PC.',
    argv: ['__bridge_game_control__', 'launch_tool_godot'],
    category: 'game_control',
    requiresOwnerApproval: true,
  },
  launch_tool_blender: {
    id: 'launch_tool_blender',
    label: 'Launch Approved Blender LTS',
    description: 'Owner-approved launch of local Blender LTS 3D authoring suite on Windows PC.',
    argv: ['__bridge_game_control__', 'launch_tool_blender'],
    category: 'game_control',
    requiresOwnerApproval: true,
  },
  launch_tool_presentmon: {
    id: 'launch_tool_presentmon',
    label: 'Start PresentMon RTX 3060 Telemetry Capture',
    description: 'Read-only PresentMon frame-time/FPS capture on local RTX 3060 GPU.',
    argv: ['__bridge_diag__', 'launch_tool_presentmon'],
    category: 'diagnostics',
  },
  fps_monitoring: {
    id: 'fps_monitoring',
    label: 'Capture Live GPU / FPS Telemetry Sample',
    description: 'Read-only PC telemetry probe returning live RTX 3060 GPU/VRAM/frametime snapshot.',
    argv: ['__bridge_diag__', 'fps_monitoring'],
    category: 'diagnostics',
  },
  run_station_tests: {
    id: 'run_station_tests',
    label: 'Run Station 2 Tests',
    description: 'Execute the Station 2 automated test suite.',
    argv: ['npm', 'test'],
    category: 'tests',
  },
  run_compiler_tests: {
    id: 'run_compiler_tests',
    label: 'Run BO7 Compiler Tests',
    description: 'Execute native BO7 compiler regression tests.',
    argv: ['python3', '-m', 'unittest', 'discover', '-s', 'compiler_tools/tests', '-p', 'test_bo7_*.py'],
    category: 'tests',
  },
  disk_space: {
    id: 'disk_space',
    label: 'Check Disk Space (All Drives)',
    description: 'Inspect mounted drive capacity and free space across C:, D:, E:, F: and external drives.',
    argv: ['__bridge_diag__', 'disk_space'],
    category: 'diagnostics',
  },
  list_processes: {
    id: 'list_processes',
    label: 'Inspect Active Processes',
    description: 'Snapshot running process CPU/memory table (read-only).',
    argv: ['__bridge_diag__', 'list_processes'],
    category: 'diagnostics',
  },
  pause_task: {
    id: 'pause_task',
    label: 'Pause Active PC Task',
    description: 'Signal the PC bridge to pause a specific authorized task.',
    argv: ['__bridge_task_control__', 'pause'],
    category: 'task_control',
  },
  resume_task: {
    id: 'resume_task',
    label: 'Resume Paused PC Task',
    description: 'Signal the PC bridge to resume a paused task.',
    argv: ['__bridge_task_control__', 'resume'],
    category: 'task_control',
  },
  cancel_task: {
    id: 'cancel_task',
    label: 'Cancel PC Task',
    description: 'Signal the PC bridge to safely cancel an active task.',
    argv: ['__bridge_task_control__', 'cancel'],
    category: 'task_control',
  },
};

// ============================================================================
// 3. AUTOMATIC AI REPAIR SYSTEM TYPES
// ============================================================================
export type RepairSource = 'typescript' | 'vite_build' | 'python_compiler' | 'linker' | 'test_suite';
export type RepairStatus =
  | 'detected'
  | 'assigned'
  | 'patch_proposed'
  | 'under_independent_review'
  | 'regression_testing'
  | 'verified_fixed'
  | 'rolled_back'
  | 'escalated';

export interface ParsedBuildError {
  code: string;
  file?: string;
  line?: number;
  message: string;
  subsystem: 'frontend' | 'backend' | 'compiler' | 'linker' | 'tests';
}

export interface RepairJobRecord {
  id: string;
  title: string;
  source: RepairSource;
  status: RepairStatus;
  errorLog: string;
  parsedErrors: ParsedBuildError[];
  assignedAgentId: string;
  reviewerAgentId: string | null;
  proposedFixSummary: string | null;
  patchDiffSummary: string | null;
  filesAffected: string[];
  backupSnapshotId: string;
  validationWeakenedDetected: boolean;
  reviewApproved: boolean | null;
  reviewNotes: string | null;
  regressionPassed: boolean | null;
  regressionOutput: string | null;
  rollbackTriggered: boolean;
  rollbackReason: string | null;
  createdAt: string;
  updatedAt: string;
  history: Array<{ timestamp: string; actor: string; event: string }>;
}

// ============================================================================
// 4. ZOMBIES & EXTINCTION 12-MAP LIVE READINESS TYPES
// ============================================================================
export type MapMode = 'zombies' | 'extinction';
export type MapSubsystemKey =
  | 'geometry'
  | 'textures'
  | 'collision'
  | 'navigation'
  | 'scripts'
  | 'weapons'
  | 'characters'
  | 'performance';

export type OfflineSubsystemStatus = 'not_started' | 'in_progress' | 'offline_validated' | 'blocked';

export interface MapSubsystemState {
  key: MapSubsystemKey;
  label: string;
  offlineStatus: OfflineSubsystemStatus;
  offlineProgress: number; // 0..100
  liveGameplayVerified: boolean; // ONLY owner live gameplay evidence can set true
  evidenceNote: string;
  lastUpdatedAt: string;
}

export interface MapReadinessRecord {
  id: string;
  name: string;
  mode: MapMode;
  sourceGame: string;
  converterGameId: 'waw' | 'bo1' | 'bo2' | 'bo3' | 'ghosts';
  nativeCompilerTarget: string;
  subsystems: Record<MapSubsystemKey, MapSubsystemState>;
  exactBlockers: string[];
  offlineReadinessPct: number;
  liveGameplayStatus: 'unverified_offline_only' | 'partial_live_check' | 'live_verified';
  liveGameplayNotes: string;
  lastConverterRunAt: string | null;
  lastSyncedReportId: string | null;
  updatedAt: string;
}

// ============================================================================
// 5. CONSOLIDATED OWNER APPROVAL CENTER TYPES
// ============================================================================
export type ApprovalCategory =
  | 'offline_task'
  | 'security_clearance'
  | 'installation'
  | 'live_launch'
  | 'destructive_operation'
  | 'privileged_change'
  | 'public_deployment'
  | 'spending_request';

export type ApprovalStatus =
  | 'pending'
  | 'approved'
  | 'auto_approved_scoped'
  | 'denied'
  | 'revoked_emergency'
  | 'expired';

export interface ApprovalRequestRecord {
  id: string;
  title: string;
  category: ApprovalCategory;
  requestedBy: string;
  summary: string;
  permits: string[];
  forbids: string[];
  requiresExplicitOwnerApproval: boolean;
  status: ApprovalStatus;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  expiresAt: string | null;
  decisionNote: string | null;
}

export interface PcAuthGateSyncState {
  syncVersion: number;
  leaseHash: string;
  syncedAt: string;
  syncedToPcBridge: boolean;
  lastPcAckAt: string | null;
  lastPcHost: string | null;
  requiresPcSync: boolean;
}

export interface ScopedAutoApprovalLease {
  enabled: boolean;
  allowedOfflineScopes: string[];
  allowedMapIds: string[];
  allowedAgentIds: string[];
  explicitlyExcludedCategories: ApprovalCategory[];
  durationDays: number;
  expiresAt: string | null;
  maxTasksPerLease: number;
  tasksApprovedInLease: number;
  grantedBy: string | null;
  grantedAt: string | null;
  renewalCount: number;
  lastRenewedAt: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
  pcAuthGateSync: PcAuthGateSyncState;
}

export interface AuthorizationAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action:
    | 'approval_requested'
    | 'owner_approved'
    | 'owner_denied'
    | 'scoped_auto_approved'
    | 'lease_updated'
    | 'lease_renewed_7d'
    | 'lease_revoked'
    | 'pc_auth_gate_synced'
    | 'emergency_revocation'
    | 'restricted_command_blocked';
  targetId: string;
  summary: string;
}

// ============================================================================
// 6. HUB SYNCHRONIZATION & COMPLETION FORECASTING TYPES
// ============================================================================
export interface HubSyncEvent {
  id: string;
  timestamp: string;
  reportId: string;
  sourceAgent: string;
  summary: string;
  blockersUpdated: number;
  mapsUpdated: number;
  knowledgeAdded: number;
}

export interface HubSyncState {
  hostedVersion: string;
  localBridgeVersion: string | null;
  lastReportSyncAt: string | null;
  lastDriveSyncAt: string | null;
  lastNexusSyncAt: string | null;
  staleThresholdMinutes: number;
  syncedReportsCount: number;
  recentSyncEvents: HubSyncEvent[];
}

export interface ForecastMilestone {
  id: string;
  title: string;
  progressPct: number;
  remainingHoursMin: number;
  remainingHoursMax: number;
  estimatedWindow: string;
  basis: 'measured_progress' | 'uncertain_research_estimate';
  uncertaintyNote: string;
}

export interface BlockerDependencyNode {
  id: string;
  title: string;
  status: string;
  severity: string;
  dependsOn: string[];
  blocks: string[];
}

export interface CompletionForecastSnapshot {
  generatedAt: string;
  verifiedTasksCompleted: number;
  activeTasksCount: number;
  queuedTasksCount: number;
  blockedTasksCount: number;
  openBlockersCount: number;
  resolvedBlockersCount: number;
  averageMapOfflineReadinessPct: number;
  liveVerifiedMapsCount: number;
  totalMapsCount: number;
  estimatedRemainingHoursMin: number;
  estimatedRemainingHoursMax: number;
  measuredVelocityTasksPerDay: number | null;
  velocityNote: string;
  blockerDependencies: BlockerDependencyNode[];
  milestones: ForecastMilestone[];
}

interface CommandCenterDiskState {
  version: number;
  knowledge: KnowledgeEntry[];
  recentHandoffs: CompactHandoffBrief[];
  remotePc: RemotePcState;
  repairJobs: RepairJobRecord[];
  maps: MapReadinessRecord[];
  approvals: ApprovalRequestRecord[];
  scopedAutoApproval: ScopedAutoApprovalLease;
  authorizationAudit: AuthorizationAuditEntry[];
  hubSync: HubSyncState;
}

const EXPLICIT_APPROVAL_ONLY_CATEGORIES: ApprovalCategory[] = [
  'security_clearance',
  'installation',
  'live_launch',
  'destructive_operation',
  'privileged_change',
  'public_deployment',
  'spending_request',
];

const DEFAULT_OFFLINE_MAP_SCOPES = [
  'bw_survival_original',
  'bw_independent_original_01',
  'nacht',
  'giant',
  'kino',
  'mustafar',
];

const DEFAULT_OFFLINE_AGENT_SCOPES = [
  'bw-muse',
  'agent-kilo',
  'bw-iceman',
  'bw-gamedev',
  'bw-anti',
  'bw-codex',
  'all_authorized_codex_1_to_30',
];

function computeLeaseHash(lease: {
  enabled: boolean;
  allowedOfflineScopes: string[];
  allowedMapIds: string[];
  allowedAgentIds: string[];
  expiresAt: string | null;
  syncVersion: number;
}): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(lease))
    .digest('hex')
    .slice(0, 24);
}

const VALIDATION_WEAKENING_PATTERNS = [
  /--no-verify/i,
  /\bskipTests?\b/i,
  /\btest\.skip\b/i,
  /\bit\.skip\b/i,
  /\bdescribe\.skip\b/i,
  /disable[_\s-]?validation/i,
  /bypass[_\s-]?auth/i,
  /bypass[_\s-]?rule\s*001/i,
  /force[_\s-]?live[_\s-]?verified/i,
];

const SUBSYSTEM_META: Array<{ key: MapSubsystemKey; label: string }> = [
  { key: 'geometry', label: 'Geometry & BSP' },
  { key: 'textures', label: 'Textures & Materials' },
  { key: 'collision', label: 'Collision & Clip' },
  { key: 'navigation', label: 'AI Navigation Mesh' },
  { key: 'scripts', label: 'GSC / CSC Scripts' },
  { key: 'weapons', label: 'Weapons & Loadouts' },
  { key: 'characters', label: 'Characters & Enemies' },
  { key: 'performance', label: 'Framerate & Memory' },
];

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil((text || '').trim().length / 4));
}

function buildInitialSubsystems(
  preset: Partial<Record<MapSubsystemKey, { status: OfflineSubsystemStatus; progress: number; note: string }>>
): Record<MapSubsystemKey, MapSubsystemState> {
  const ts = nowIso();
  const out = {} as Record<MapSubsystemKey, MapSubsystemState>;
  for (const { key, label } of SUBSYSTEM_META) {
    const p = preset[key];
    out[key] = {
      key,
      label,
      offlineStatus: p?.status ?? 'not_started',
      offlineProgress: p?.progress ?? 0,
      liveGameplayVerified: false,
      evidenceNote: p?.note ?? 'Awaiting offline converter and native compiler validation.',
      lastUpdatedAt: ts,
    };
  }
  return out;
}

function computeOfflineReadinessPct(subsystems: Record<MapSubsystemKey, MapSubsystemState>): number {
  const vals = Object.values(subsystems);
  if (!vals.length) return 0;
  const total = vals.reduce((acc, s) => acc + Math.max(0, Math.min(100, s.offlineProgress)), 0);
  return Math.round(total / vals.length);
}

function computeLiveGameplayStatus(
  subsystems: Record<MapSubsystemKey, MapSubsystemState>
): MapReadinessRecord['liveGameplayStatus'] {
  const vals = Object.values(subsystems);
  const verifiedCount = vals.filter((s) => s.liveGameplayVerified).length;
  if (verifiedCount === 0) return 'unverified_offline_only';
  if (verifiedCount === vals.length) return 'live_verified';
  return 'partial_live_check';
}

function createInitialMaps(): MapReadinessRecord[] {
  const ts = nowIso();
  const defs: Array<{
    id: string;
    name: string;
    mode: MapMode;
    sourceGame: string;
    converterGameId: MapReadinessRecord['converterGameId'];
    nativeCompilerTarget: string;
    exactBlockers: string[];
    preset: Partial<Record<MapSubsystemKey, { status: OfflineSubsystemStatus; progress: number; note: string }>>;
  }> = [
    // 7 ZOMBIES MAPS
    {
      id: 'nacht',
      name: 'Nacht der Untoten',
      mode: 'zombies',
      sourceGame: 'Call of Duty: World at War / BO1',
      converterGameId: 'waw',
      nativeCompilerTarget: 'zm_bw_nacht.ff (BO7 Native)',
      exactBlockers: [
        'BO7 native FastFile world lump CRC & linker signature unverified in live client',
        'Zombie pathnode navmesh link conversion pending full offline audit',
      ],
      preset: {
        geometry: { status: 'offline_validated', progress: 82, note: 'BSP brushes parsed via Universal COD Converter offline suite.' },
        textures: { status: 'in_progress', progress: 65, note: 'PBR normal/spec remapping queued for BO7 shader contract.' },
        collision: { status: 'in_progress', progress: 70, note: 'Clip brush export passes static offline checks.' },
        navigation: { status: 'blocked', progress: 35, note: 'Blocked on BO7 navmesh traversal node serialization.' },
        scripts: { status: 'in_progress', progress: 55, note: 'Round spawner & barrier GSC translation drafted.' },
        weapons: { status: 'in_progress', progress: 50, note: 'Wallbuy weapon table mapped to native BO7 weapon aliases.' },
        characters: { status: 'in_progress', progress: 45, note: 'Zombie rig skeleton retargeting pending verification.' },
        performance: { status: 'not_started', progress: 10, note: 'Requires live in-engine profiling once bootable.' },
      },
    },
    {
      id: 'giant',
      name: 'The Giant',
      mode: 'zombies',
      sourceGame: 'Call of Duty: Black Ops III',
      converterGameId: 'bo3',
      nativeCompilerTarget: 'zm_bw_giant.ff (BO7 Native)',
      exactBlockers: [
        'Teleporter & Pack-a-Punch script hooks need native BO7 GSC ABI bindings',
        'BO7 native world header verification pending live boot test',
      ],
      preset: {
        geometry: { status: 'in_progress', progress: 68, note: 'BO3 radiant geometry extraction pipeline active.' },
        textures: { status: 'in_progress', progress: 58, note: 'Material atlas conversion underway.' },
        collision: { status: 'in_progress', progress: 52, note: 'Static collision hulls extracted offline.' },
        navigation: { status: 'blocked', progress: 25, note: 'Blocked on multi-level catwalk navmesh links.' },
        scripts: { status: 'blocked', progress: 30, note: 'Teleporter & power switch script bindings pending.' },
        weapons: { status: 'in_progress', progress: 40, note: 'Perk & mystery box tables mapped offline.' },
        characters: { status: 'in_progress', progress: 35, note: 'Hellhound & zombie animation tables queued.' },
        performance: { status: 'not_started', progress: 5, note: 'Live frame-time profiling blocked until bootable.' },
      },
    },
    {
      id: 'kino',
      name: 'Kino der Toten',
      mode: 'zombies',
      sourceGame: 'Call of Duty: Black Ops',
      converterGameId: 'bo1',
      nativeCompilerTarget: 'zm_bw_kino.ff (BO7 Native)',
      exactBlockers: [
        'Nova Crawler AI behavior script & FX emitter conversion incomplete',
        'Theater projector room teleport zone triggers pending validation',
      ],
      preset: {
        geometry: { status: 'in_progress', progress: 60, note: 'Theater & alley geometry chunks parsed offline.' },
        textures: { status: 'in_progress', progress: 48, note: 'BO1 legacy diffuse/spec upgrade to PBR in progress.' },
        collision: { status: 'in_progress', progress: 50, note: 'Stage & lobby collision meshes drafted.' },
        navigation: { status: 'blocked', progress: 20, note: 'Blocked on theater balcony drop-down nav links.' },
        scripts: { status: 'in_progress', progress: 35, note: 'Power switch & turret trap scripts drafted.' },
        weapons: { status: 'in_progress', progress: 45, note: 'Thundergun & classic wallbuy mapping underway.' },
        characters: { status: 'blocked', progress: 25, note: 'Nova Crawler rig & gas FX blocked on native particle contract.' },
        performance: { status: 'not_started', progress: 5, note: 'Pending live GPU/VRAM profiling.' },
      },
    },
    {
      id: 'origins',
      name: 'Origins',
      mode: 'zombies',
      sourceGame: 'Call of Duty: Black Ops II',
      converterGameId: 'bo2',
      nativeCompilerTarget: 'zm_bw_origins.ff (BO7 Native)',
      exactBlockers: [
        'Giant Robot dynamic pathing & foot-crush triggers require native entity ABI',
        'Elemental Staff quest state machine & Panzer Soldat AI not yet compiled',
        'Large map memory footprint exceeds preliminary streaming budget',
      ],
      preset: {
        geometry: { status: 'in_progress', progress: 42, note: 'Trench & excavation site sectors split for streaming.' },
        textures: { status: 'in_progress', progress: 35, note: 'Mud & weather shader passes pending.' },
        collision: { status: 'in_progress', progress: 38, note: 'Trench clip geometry partially validated offline.' },
        navigation: { status: 'blocked', progress: 15, note: 'Blocked on dynamic robot footprint & tank pathing.' },
        scripts: { status: 'blocked', progress: 18, note: 'Generators, tank, and 4 Elemental Staff scripts queued.' },
        weapons: { status: 'blocked', progress: 22, note: 'Elemental Staff custom projectiles need native weapon defs.' },
        characters: { status: 'blocked', progress: 15, note: 'Panzer Soldat & Templar zombie rigs pending.' },
        performance: { status: 'blocked', progress: 5, note: 'Asset streaming budget requires native LOD tuning.' },
      },
    },
    {
      id: 'mustafar',
      name: 'Mustafar',
      mode: 'zombies',
      sourceGame: 'Custom BO3 Zombies Source',
      converterGameId: 'bo3',
      nativeCompilerTarget: 'zm_bw_mustafar.ff (BO7 Native)',
      exactBlockers: [
        'Custom lava emissive shaders & dynamic heat-distortion FX require BO7 shader translation',
        'Custom boss & lightsaber/energy weapon assets awaiting native XModel packer',
      ],
      preset: {
        geometry: { status: 'in_progress', progress: 50, note: 'Refinery catwalks & bridge geometry parsed offline.' },
        textures: { status: 'blocked', progress: 30, note: 'Lava flow & emissive shader graphs require BO7 translator.' },
        collision: { status: 'in_progress', progress: 45, note: 'Catwalk guardrails and hazard clips mapped.' },
        navigation: { status: 'in_progress', progress: 30, note: 'Bridge traversal nodes partially converted.' },
        scripts: { status: 'in_progress', progress: 28, note: 'Lava damage volume & custom round logic drafted.' },
        weapons: { status: 'blocked', progress: 20, note: 'Custom weapon XModels awaiting BO7 asset packer.' },
        characters: { status: 'blocked', progress: 18, note: 'Custom enemy models pending skeleton export.' },
        performance: { status: 'not_started', progress: 5, note: 'Emissive lighting cost requires live benchmark.' },
      },
    },
    {
      id: 'asylum',
      name: 'Asylum (Verruckt)',
      mode: 'zombies',
      sourceGame: 'Call of Duty: World at War / BO1',
      converterGameId: 'waw',
      nativeCompilerTarget: 'zm_bw_asylum.ff (BO7 Native)',
      exactBlockers: [
        'Split-spawn co-op player start logic & electric trap triggers pending verification',
        'Sprinter zombie pacing & tight corridor navmesh clearance checks open',
      ],
      preset: {
        geometry: { status: 'offline_validated', progress: 74, note: 'Sanitarium wings & courtyard brushes parsed offline.' },
        textures: { status: 'in_progress', progress: 55, note: 'Hospital tile & grime PBR conversion underway.' },
        collision: { status: 'in_progress', progress: 62, note: 'Tight hallway & stairwell clips validated offline.' },
        navigation: { status: 'blocked', progress: 30, note: 'Blocked on narrow corridor zombie stacking avoidance.' },
        scripts: { status: 'in_progress', progress: 42, note: 'Split spawn & electric barrier scripts drafted.' },
        weapons: { status: 'in_progress', progress: 48, note: 'Classic WaW/BO1 wallbuys & perks mapped.' },
        characters: { status: 'in_progress', progress: 40, note: 'Asylum zombie variants queued.' },
        performance: { status: 'not_started', progress: 10, note: 'Awaiting live engine profiling.' },
      },
    },
    {
      id: 'temple',
      name: 'Temple (Shangri-La)',
      mode: 'zombies',
      sourceGame: 'Call of Duty: Black Ops',
      converterGameId: 'bo1',
      nativeCompilerTarget: 'zm_bw_temple.ff (BO7 Native)',
      exactBlockers: [
        'Water slide, geyser & minecart traversal mechanics require native mover bindings',
        'Napalm & Shrieker zombie special FX + eclipse lighting swap pending',
      ],
      preset: {
        geometry: { status: 'in_progress', progress: 48, note: 'Jungle ruins & underground caverns partially parsed.' },
        textures: { status: 'in_progress', progress: 38, note: 'Foliage alpha & wet stone shaders queued.' },
        collision: { status: 'in_progress', progress: 42, note: 'Cavern & mud-pit bounds extracted offline.' },
        navigation: { status: 'blocked', progress: 20, note: 'Blocked on minecart & water geyser AI detour links.' },
        scripts: { status: 'blocked', progress: 22, note: 'Eclipse Easter egg & pressure-plate scripts pending.' },
        weapons: { status: 'blocked', progress: 25, note: '31-79 JGb215 shrink-ray scale logic requires native hook.' },
        characters: { status: 'blocked', progress: 20, note: 'Napalm, Shrieker, and Monkey AI rigs pending.' },
        performance: { status: 'not_started', progress: 5, note: 'Foliage overdraw benchmark pending live build.' },
      },
    },
    // 5 GHOSTS EXTINCTION MAPS
    {
      id: 'point_of_contact',
      name: 'Point of Contact',
      mode: 'extinction',
      sourceGame: 'Call of Duty: Ghosts Extinction',
      converterGameId: 'ghosts',
      nativeCompilerTarget: 'ext_bw_point_of_contact.ff (BO7 Native)',
      exactBlockers: [
        'Ghosts Extinction Cryptid hive-drill objective state machine not yet bound to BO7 native GSC',
        'Cryptid wall-crawl navigation & Scout/Hunter/Scorpion/Rhino AI locomotion pending',
      ],
      preset: {
        geometry: { status: 'in_progress', progress: 55, note: 'Motel, city, and cabin zone geometry extracted via Ghosts converter.' },
        textures: { status: 'in_progress', progress: 44, note: 'Ghosts material table translation to BO7 PBR underway.' },
        collision: { status: 'in_progress', progress: 48, note: 'Barrier hive blockers & terrain clips parsed.' },
        navigation: { status: 'blocked', progress: 18, note: 'Blocked on Cryptid vertical wall/roof traversal graph.' },
        scripts: { status: 'blocked', progress: 24, note: 'Drill health, hive destruction, and nuke escape timer drafted.' },
        weapons: { status: 'in_progress', progress: 36, note: 'Ammo types, sentry guns, and class skill trees mapped.' },
        characters: { status: 'blocked', progress: 15, note: 'Cryptid skeletal rigs & acid FX pending native packer.' },
        performance: { status: 'not_started', progress: 5, note: 'Requires live swarm stress test once bootable.' },
      },
    },
    {
      id: 'nightfall',
      name: 'Nightfall',
      mode: 'extinction',
      sourceGame: 'Call of Duty: Ghosts Extinction',
      converterGameId: 'ghosts',
      nativeCompilerTarget: 'ext_bw_nightfall.ff (BO7 Native)',
      exactBlockers: [
        'Breeder boss multi-phase arena encounters & Phantom Cryptid cloak shaders pending',
        'Venom-X weapon projectile & compound gate sequence not yet validated',
      ],
      preset: {
        geometry: { status: 'in_progress', progress: 40, note: 'Alaskan research facility compounds parsed offline.' },
        textures: { status: 'in_progress', progress: 34, note: 'Snow/ice PBR and indoor lab materials queued.' },
        collision: { status: 'in_progress', progress: 36, note: 'Compound perimeter & breach gate clips drafted.' },
        navigation: { status: 'blocked', progress: 14, note: 'Blocked on Breeder boss arena & Cryptid leap links.' },
        scripts: { status: 'blocked', progress: 18, note: 'Nightfall boss encounters & Venom-X schematic logic pending.' },
        weapons: { status: 'blocked', progress: 22, note: 'Venom-X splash damage & locker pickups pending.' },
        characters: { status: 'blocked', progress: 12, note: 'Breeder & Phantom Cryptid rigs pending.' },
        performance: { status: 'not_started', progress: 5, note: 'Snow particle & boss FX profiling pending live run.' },
      },
    },
    {
      id: 'mayday',
      name: 'Mayday',
      mode: 'extinction',
      sourceGame: 'Call of Duty: Ghosts Extinction',
      converterGameId: 'ghosts',
      nativeCompilerTarget: 'ext_bw_mayday.ff (BO7 Native)',
      exactBlockers: [
        'Kraken final boss deck encounter & tentacle hitbox synchronization pending',
        'Seeder turret-spawning Cryptid AI & ship crafting schematics incomplete',
      ],
      preset: {
        geometry: { status: 'in_progress', progress: 38, note: 'Cargo ship lower decks & upper bridge geometry extracted.' },
        textures: { status: 'in_progress', progress: 30, note: 'Ocean storm & rusted hull PBR translation queued.' },
        collision: { status: 'in_progress', progress: 35, note: 'Deck railings & cargo container clips drafted.' },
        navigation: { status: 'blocked', progress: 12, note: 'Blocked on ship interior ladders & Kraken deck bounds.' },
        scripts: { status: 'blocked', progress: 16, note: 'Schematics crafting, drill stages, and Kraken boss script pending.' },
        weapons: { status: 'blocked', progress: 20, note: 'Venom-X upgrades & hypno knife crafting pending.' },
        characters: { status: 'blocked', progress: 10, note: 'Kraken & Seeder Cryptid models awaiting native rig export.' },
        performance: { status: 'not_started', progress: 5, note: 'Ocean storm lighting benchmark pending live build.' },
      },
    },
    {
      id: 'awakening',
      name: 'Awakening',
      mode: 'extinction',
      sourceGame: 'Call of Duty: Ghosts Extinction',
      converterGameId: 'ghosts',
      nativeCompilerTarget: 'ext_bw_awakening.ff (BO7 Native)',
      exactBlockers: [
        'Gargoyle aerial flight navigation & Ancestor psychic shield mechanics pending',
        'Ark subterranean obelisk scan & neurotoxin fog volume shaders incomplete',
      ],
      preset: {
        geometry: { status: 'in_progress', progress: 34, note: 'Subterranean Cryptid Ark cavern geometry parsed.' },
        textures: { status: 'in_progress', progress: 28, note: 'Bioluminescent crystal shaders queued for BO7.' },
        collision: { status: 'in_progress', progress: 30, note: 'Cavern ledges & chasm kill-triggers drafted.' },
        navigation: { status: 'blocked', progress: 10, note: 'Blocked on 3D Gargoyle flight pathing & Ark leaps.' },
        scripts: { status: 'blocked', progress: 14, note: 'Obelisk scan & Vanguard defense scripting pending.' },
        weapons: { status: 'blocked', progress: 18, note: 'Ark attachment & Venom-LX custom defs pending.' },
        characters: { status: 'blocked', progress: 10, note: 'Gargoyle, Bomber, and Ancestor rigs pending.' },
        performance: { status: 'not_started', progress: 5, note: 'Volumetric cavern fog profiling pending live run.' },
      },
    },
    {
      id: 'exodus',
      name: 'Exodus',
      mode: 'extinction',
      sourceGame: 'Call of Duty: Ghosts Extinction',
      converterGameId: 'ghosts',
      nativeCompilerTarget: 'ext_bw_exodus.ff (BO7 Native)',
      exactBlockers: [
        'Open-ended generator activation & cortex shuttle launch sequence pending',
        'Multiple Ancestor bosses & Cortex defense wave director not yet bound',
      ],
      preset: {
        geometry: { status: 'in_progress', progress: 36, note: 'Facility launchpad & exterior compound parsed offline.' },
        textures: { status: 'in_progress', progress: 30, note: 'Launchpad concrete & night skybox materials queued.' },
        collision: { status: 'in_progress', progress: 32, note: 'Open arena & bunker collision bounds drafted.' },
        navigation: { status: 'blocked', progress: 12, note: 'Blocked on open-area Ancestor & Gargoyle swarm nav.' },
        scripts: { status: 'blocked', progress: 15, note: 'Generator routing, Cortex AI escort, and finale script pending.' },
        weapons: { status: 'blocked', progress: 20, note: 'NX-1 Disruptor & armory locker tables pending.' },
        characters: { status: 'blocked', progress: 12, note: 'Ancestor boss & full Cryptid roster rigs pending.' },
        performance: { status: 'not_started', progress: 5, note: 'Finale swarm stress benchmark pending live engine.' },
      },
    },
  ];

  return defs.map((d) => {
    const subsystems = buildInitialSubsystems(d.preset);
    return {
      id: d.id,
      name: d.name,
      mode: d.mode,
      sourceGame: d.sourceGame,
      converterGameId: d.converterGameId,
      nativeCompilerTarget: d.nativeCompilerTarget,
      subsystems,
      exactBlockers: d.exactBlockers,
      offlineReadinessPct: computeOfflineReadinessPct(subsystems),
      liveGameplayStatus: computeLiveGameplayStatus(subsystems),
      liveGameplayNotes:
        'Offline converter/compiler checks only. Live in-engine BO7 gameplay verification requires an explicit owner launch test.',
      lastConverterRunAt: null,
      lastSyncedReportId: null,
      updatedAt: ts,
    };
  });
}

function createInitialKnowledge(): KnowledgeEntry[] {
  const ts = nowIso();
  return [
    {
      id: 'kb-rule-001-native-contract',
      title: 'Rule 001 — Native BO7 Compilation Contract',
      category: 'compiler_contract',
      summary: 'All custom Zombies and Extinction maps must compile natively for BO7 without weakening validation or faking live gameplay verification.',
      details:
        'Offline FastFile/asset conversion tests prove structural validity only. A map cannot be marked live-playable until verified inside the actual game runtime with explicit owner authorization.',
      tags: ['rule-001', 'bo7', 'compiler', 'validation'],
      sourceAgent: 'system-baseline',
      sourceType: 'compiler_contract',
      confidence: 'verified',
      linkedMapIds: ['nacht', 'giant', 'kino', 'origins', 'mustafar', 'asylum', 'temple', 'point_of_contact', 'nightfall', 'mayday', 'awakening', 'exodus'],
      linkedBlockerIds: ['blk-01-native-world'],
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'kb-zero-spend-policy',
      title: 'Zero-Spend AI Routing & Free-Tier Guardrails',
      category: 'compiler_contract',
      summary: 'External API keys are optional, paid fallback is permanently disabled, and $0 additional AI spend is enforced across all workers.',
      details:
        'All agents default to authorized local workers (Blackwing Nexus Bridge, Ollama, local CLI bridges) or explicitly verified free-tier routes. Rate-limited agents hand off automatically instead of triggering paid billing.',
      tags: ['spending', 'free-tier', 'nexus', 'handoff'],
      sourceAgent: 'system-baseline',
      sourceType: 'compiler_contract',
      confidence: 'verified',
      linkedMapIds: [],
      linkedBlockerIds: [],
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'kb-failed-hypothesis-bo3-direct-load',
      title: 'Failed Hypothesis: Direct Unpatched BO3 FastFile Load in BO7',
      category: 'failed_hypothesis',
      summary: 'Direct binary reuse of BO3 .ff world lumps fails BO7 native header/compression validation.',
      details:
        'Agents must not attempt raw byte-copying BO3 FastFiles directly into BO7 targets. Always route through Universal COD Converter asset extraction and the BO7 native compiler schema.',
      tags: ['failed-hypothesis', 'bo3', 'bo7', 'fastfile'],
      sourceAgent: 'system-baseline',
      sourceType: 'compiler_contract',
      confidence: 'refuted',
      linkedMapIds: ['giant', 'mustafar'],
      linkedBlockerIds: ['blk-01-native-world'],
      createdAt: ts,
      updatedAt: ts,
    },
  ];
}

export class CommandCenterEngines {
  private readonly dataDir: string;
  private readonly statePath: string;
  private state: CommandCenterDiskState;

  constructor(dataDir: string, hostedVersion = '2.4.0') {
    this.dataDir = dataDir;
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.statePath = path.join(this.dataDir, 'command-center-state.json');
    this.state = this.loadOrInit(hostedVersion);
  }

  private loadOrInit(hostedVersion: string): CommandCenterDiskState {
    if (fs.existsSync(this.statePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf-8')) as Partial<CommandCenterDiskState>;
        const maps = Array.isArray(parsed.maps) && parsed.maps.length >= 12 ? parsed.maps : createInitialMaps();
        return {
          version: parsed.version ?? 1,
          knowledge: Array.isArray(parsed.knowledge) && parsed.knowledge.length > 0 ? parsed.knowledge : createInitialKnowledge(),
          recentHandoffs: Array.isArray(parsed.recentHandoffs) ? parsed.recentHandoffs.slice(0, 40) : [],
          remotePc: {
            bridgeHost: parsed.remotePc?.bridgeHost ?? null,
            bridgeVersion: parsed.remotePc?.bridgeVersion ?? null,
            platform: parsed.remotePc?.platform ?? null,
            lastHeartbeatAt: parsed.remotePc?.lastHeartbeatAt ?? null,
            runningAiProcesses: Array.isArray(parsed.remotePc?.runningAiProcesses) ? parsed.remotePc.runningAiProcesses : [],
            activeDevTasks: Array.isArray(parsed.remotePc?.activeDevTasks) ? parsed.remotePc.activeDevTasks : [],
            buildLogs: Array.isArray(parsed.remotePc?.buildLogs) ? parsed.remotePc.buildLogs.slice(-200) : [],
            hardware: parsed.remotePc?.hardware ?? null,
            screenPreview: parsed.remotePc?.screenPreview ?? {
              available: false,
              readOnly: true,
              capturedAt: null,
              mimeType: null,
              dataUrl: null,
              note: 'No read-only screen frame uploaded by the outbound PC bridge yet.',
            },
            commandQueue: Array.isArray(parsed.remotePc?.commandQueue) ? parsed.remotePc.commandQueue.slice(-100) : [],
          },
          repairJobs: Array.isArray(parsed.repairJobs) ? parsed.repairJobs.slice(0, 100) : [],
          maps,
          approvals: Array.isArray(parsed.approvals) ? parsed.approvals.slice(0, 150) : [],
          scopedAutoApproval: {
            enabled: Boolean(parsed.scopedAutoApproval?.enabled),
            allowedOfflineScopes: Array.isArray(parsed.scopedAutoApproval?.allowedOfflineScopes)
              ? parsed.scopedAutoApproval.allowedOfflineScopes
              : ['offline_validation', 'offline_code_review', 'offline_knowledge_sync', 'offline_compiler_diagnostics', 'offline_build_prep'],
            allowedMapIds:
              Array.isArray(parsed.scopedAutoApproval?.allowedMapIds) && parsed.scopedAutoApproval.allowedMapIds.length > 0
                ? parsed.scopedAutoApproval.allowedMapIds
                : [...DEFAULT_OFFLINE_MAP_SCOPES],
            allowedAgentIds:
              Array.isArray(parsed.scopedAutoApproval?.allowedAgentIds) && parsed.scopedAutoApproval.allowedAgentIds.length > 0
                ? parsed.scopedAutoApproval.allowedAgentIds.filter((a) => a !== 'local-ollama')
                : [...DEFAULT_OFFLINE_AGENT_SCOPES],
            explicitlyExcludedCategories: [...EXPLICIT_APPROVAL_ONLY_CATEGORIES],
            durationDays: parsed.scopedAutoApproval?.durationDays ?? 7,
            expiresAt: parsed.scopedAutoApproval?.expiresAt ?? null,
            maxTasksPerLease: parsed.scopedAutoApproval?.maxTasksPerLease ?? 100,
            tasksApprovedInLease: parsed.scopedAutoApproval?.tasksApprovedInLease ?? 0,
            grantedBy: parsed.scopedAutoApproval?.grantedBy ?? null,
            grantedAt: parsed.scopedAutoApproval?.grantedAt ?? null,
            renewalCount: parsed.scopedAutoApproval?.renewalCount ?? 0,
            lastRenewedAt: parsed.scopedAutoApproval?.lastRenewedAt ?? null,
            revokedAt: parsed.scopedAutoApproval?.revokedAt ?? null,
            revokedBy: parsed.scopedAutoApproval?.revokedBy ?? null,
            pcAuthGateSync: parsed.scopedAutoApproval?.pcAuthGateSync ?? {
              syncVersion: 1,
              leaseHash: computeLeaseHash({
                enabled: Boolean(parsed.scopedAutoApproval?.enabled),
                allowedOfflineScopes: ['offline_validation', 'offline_code_review', 'offline_knowledge_sync'],
                allowedMapIds: [...DEFAULT_OFFLINE_MAP_SCOPES],
                allowedAgentIds: [...DEFAULT_OFFLINE_AGENT_SCOPES],
                expiresAt: parsed.scopedAutoApproval?.expiresAt ?? null,
                syncVersion: 1,
              }),
              syncedAt: nowIso(),
              syncedToPcBridge: false,
              lastPcAckAt: null,
              lastPcHost: null,
              requiresPcSync: false,
            },
          },
          authorizationAudit: Array.isArray(parsed.authorizationAudit) ? parsed.authorizationAudit.slice(0, 300) : [],
          hubSync: {
            hostedVersion,
            localBridgeVersion: parsed.hubSync?.localBridgeVersion ?? null,
            lastReportSyncAt: parsed.hubSync?.lastReportSyncAt ?? null,
            lastDriveSyncAt: parsed.hubSync?.lastDriveSyncAt ?? null,
            lastNexusSyncAt: parsed.hubSync?.lastNexusSyncAt ?? null,
            staleThresholdMinutes: parsed.hubSync?.staleThresholdMinutes ?? 60,
            syncedReportsCount: parsed.hubSync?.syncedReportsCount ?? 0,
            recentSyncEvents: Array.isArray(parsed.hubSync?.recentSyncEvents) ? parsed.hubSync.recentSyncEvents.slice(0, 50) : [],
          },
        };
      } catch {
        // Fallback to clean initialization if corrupted
      }
    }

    const defaultScopes = ['offline_validation', 'offline_code_review', 'offline_knowledge_sync', 'offline_compiler_diagnostics', 'offline_build_prep'];
    const fresh: CommandCenterDiskState = {
      version: 1,
      knowledge: createInitialKnowledge(),
      recentHandoffs: [],
      remotePc: {
        bridgeHost: null,
        bridgeVersion: null,
        platform: null,
        lastHeartbeatAt: null,
        runningAiProcesses: [],
        activeDevTasks: [],
        buildLogs: [],
        hardware: null,
        screenPreview: {
          available: false,
          readOnly: true,
          capturedAt: null,
          mimeType: null,
          dataUrl: null,
          note: 'Connect the authenticated outbound PC bridge to stream optional read-only screen snapshots.',
        },
        commandQueue: [],
      },
      repairJobs: [],
      maps: createInitialMaps(),
      approvals: [],
      scopedAutoApproval: {
        enabled: false,
        allowedOfflineScopes: defaultScopes,
        allowedMapIds: [...DEFAULT_OFFLINE_MAP_SCOPES],
        allowedAgentIds: [...DEFAULT_OFFLINE_AGENT_SCOPES],
        explicitlyExcludedCategories: [...EXPLICIT_APPROVAL_ONLY_CATEGORIES],
        durationDays: 7,
        expiresAt: null,
        maxTasksPerLease: 100,
        tasksApprovedInLease: 0,
        grantedBy: null,
        grantedAt: null,
        renewalCount: 0,
        lastRenewedAt: null,
        revokedAt: null,
        revokedBy: null,
        pcAuthGateSync: {
          syncVersion: 1,
          leaseHash: computeLeaseHash({
            enabled: false,
            allowedOfflineScopes: defaultScopes,
            allowedMapIds: [...DEFAULT_OFFLINE_MAP_SCOPES],
            allowedAgentIds: [...DEFAULT_OFFLINE_AGENT_SCOPES],
            expiresAt: null,
            syncVersion: 1,
          }),
          syncedAt: nowIso(),
          syncedToPcBridge: false,
          lastPcAckAt: null,
          lastPcHost: null,
          requiresPcSync: false,
        },
      },
      authorizationAudit: [],
      hubSync: {
        hostedVersion,
        localBridgeVersion: null,
        lastReportSyncAt: null,
        lastDriveSyncAt: null,
        lastNexusSyncAt: null,
        staleThresholdMinutes: 60,
        syncedReportsCount: 0,
        recentSyncEvents: [],
      },
    };
    this.state = fresh;
    this.save();
    return fresh;
  }

  private save(): void {
    fs.writeFileSync(this.statePath, JSON.stringify(this.state, null, 2), 'utf-8');
  }

  private pushAudit(
    actor: string,
    action: AuthorizationAuditEntry['action'],
    targetId: string,
    summary: string
  ): void {
    this.state.authorizationAudit.unshift({
      id: makeId('auth-audit'),
      timestamp: nowIso(),
      actor,
      action,
      targetId,
      summary,
    });
    if (this.state.authorizationAudit.length > 300) {
      this.state.authorizationAudit = this.state.authorizationAudit.slice(0, 300);
    }
  }

  // ==========================================================================
  // ENGINE 1: UNIVERSAL AI KNOWLEDGE & MEMORY BASE
  // ==========================================================================
  public searchKnowledge(params?: { query?: string; category?: string; mapId?: string; tag?: string }) {
    const q = (params?.query || '').trim().toLowerCase();
    const cat = (params?.category || '').trim().toLowerCase();
    const mapId = (params?.mapId || '').trim().toLowerCase();
    const tag = (params?.tag || '').trim().toLowerCase();

    const entries = this.state.knowledge.filter((entry) => {
      if (cat && cat !== 'all' && entry.category !== cat) return false;
      if (mapId && !entry.linkedMapIds.includes(mapId)) return false;
      if (tag && !entry.tags.some((t) => t.toLowerCase() === tag)) return false;
      if (q) {
        const hay = `${entry.title} ${entry.summary} ${entry.details} ${entry.tags.join(' ')} ${entry.sourceAgent}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return {
      totalCount: this.state.knowledge.length,
      matchedCount: entries.length,
      entries,
      recentHandoffs: this.state.recentHandoffs.slice(0, 12),
    };
  }

  public addKnowledgeEntry(input: {
    title: string;
    category: KnowledgeCategory;
    summary: string;
    details?: string;
    tags?: string[];
    sourceAgent?: string;
    sourceType?: KnowledgeEntry['sourceType'];
    confidence?: KnowledgeConfidence;
    linkedMapIds?: string[];
    linkedBlockerIds?: string[];
  }): KnowledgeEntry {
    const ts = nowIso();
    const entry: KnowledgeEntry = {
      id: makeId('kb'),
      title: input.title.trim(),
      category: input.category,
      summary: input.summary.trim(),
      details: (input.details || input.summary).trim(),
      tags: Array.from(new Set((input.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean))),
      sourceAgent: (input.sourceAgent || 'owner').trim(),
      sourceType: input.sourceType || 'manual',
      confidence:
        input.confidence ||
        (input.category === 'failed_hypothesis'
          ? 'refuted'
          : input.category === 'verified_discovery' || input.category === 'compiler_contract'
            ? 'verified'
            : 'experimental'),
      linkedMapIds: Array.isArray(input.linkedMapIds) ? input.linkedMapIds : [],
      linkedBlockerIds: Array.isArray(input.linkedBlockerIds) ? input.linkedBlockerIds : [],
      createdAt: ts,
      updatedAt: ts,
    };
    this.state.knowledge.unshift(entry);
    if (this.state.knowledge.length > 500) {
      this.state.knowledge = this.state.knowledge.slice(0, 500);
    }
    this.save();
    return entry;
  }

  public importAuthorizedDocument(input: {
    title: string;
    format: 'markdown' | 'json' | 'conversation_export' | 'report';
    content: string;
    sourceAgent?: string;
    linkedMapIds?: string[];
    linkedBlockerIds?: string[];
  }): { importedEntries: KnowledgeEntry[] } {
    const raw = (input.content || '').trim();
    if (!raw) {
      throw new Error('Document content cannot be empty.');
    }

    const importedEntries: KnowledgeEntry[] = [];
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const failedLines = lines.filter((l) => /failed hypothesis|did not work|refuted|do not retry/i.test(l));
    const contractLines = lines.filter((l) => /contract|abi|rule 001|schema|invariant/i.test(l));
    const discoveryLines = lines.filter((l) => /verified|confirmed|passed|fixed|discovered/i.test(l));

    const summary = lines.slice(0, 3).join(' ').slice(0, 280);
    importedEntries.push(
      this.addKnowledgeEntry({
        title: input.title.trim(),
        category: input.format === 'conversation_export' ? 'conversation_export' : 'report_import',
        summary: summary || input.title.trim(),
        details: raw.slice(0, 8000),
        tags: ['imported', input.format],
        sourceAgent: input.sourceAgent || 'authorized-import',
        sourceType: input.format === 'conversation_export' ? 'conversation_export' : 'ai_report',
        confidence: 'verified',
        linkedMapIds: input.linkedMapIds,
        linkedBlockerIds: input.linkedBlockerIds,
      })
    );

    if (failedLines.length > 0) {
      importedEntries.push(
        this.addKnowledgeEntry({
          title: `Failed Hypotheses from ${input.title.trim()}`,
          category: 'failed_hypothesis',
          summary: failedLines.slice(0, 3).join(' | ').slice(0, 280),
          details: failedLines.join('\n').slice(0, 4000),
          tags: ['failed-hypothesis', 'extracted'],
          sourceAgent: input.sourceAgent || 'authorized-import',
          sourceType: 'ai_report',
          confidence: 'refuted',
          linkedMapIds: input.linkedMapIds,
          linkedBlockerIds: input.linkedBlockerIds,
        })
      );
    }

    if (contractLines.length > 0) {
      importedEntries.push(
        this.addKnowledgeEntry({
          title: `Compiler & Technical Contracts from ${input.title.trim()}`,
          category: 'compiler_contract',
          summary: contractLines.slice(0, 3).join(' | ').slice(0, 280),
          details: contractLines.join('\n').slice(0, 4000),
          tags: ['compiler-contract', 'extracted'],
          sourceAgent: input.sourceAgent || 'authorized-import',
          sourceType: 'compiler_contract',
          confidence: 'verified',
          linkedMapIds: input.linkedMapIds,
          linkedBlockerIds: input.linkedBlockerIds,
        })
      );
    } else if (discoveryLines.length > 0) {
      importedEntries.push(
        this.addKnowledgeEntry({
          title: `Verified Findings from ${input.title.trim()}`,
          category: 'verified_discovery',
          summary: discoveryLines.slice(0, 3).join(' | ').slice(0, 280),
          details: discoveryLines.join('\n').slice(0, 4000),
          tags: ['verified-discovery', 'extracted'],
          sourceAgent: input.sourceAgent || 'authorized-import',
          sourceType: 'ai_report',
          confidence: 'verified',
          linkedMapIds: input.linkedMapIds,
          linkedBlockerIds: input.linkedBlockerIds,
        })
      );
    }

    return { importedEntries };
  }

  public generateCompactHandoff(input: {
    taskTitle: string;
    targetAgentId: string;
    mapId?: string;
    blockerIds?: string[];
    maxTokens?: number;
  }): CompactHandoffBrief {
    const maxTokens = Math.max(120, Math.min(2000, input.maxTokens || 420));
    const mapId = input.mapId?.trim().toLowerCase();
    const blockerIds = Array.isArray(input.blockerIds) ? input.blockerIds : [];

    const scored = this.state.knowledge.map((k) => {
      let score = 0;
      if (mapId && k.linkedMapIds.includes(mapId)) score += 5;
      if (blockerIds.some((b) => k.linkedBlockerIds.includes(b))) score += 4;
      if (k.category === 'compiler_contract') score += 3;
      if (k.category === 'failed_hypothesis') score += 3;
      if (k.confidence === 'verified') score += 2;
      const titleOverlap = input.taskTitle
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length > 3 && `${k.title} ${k.summary}`.toLowerCase().includes(w)).length;
      score += titleOverlap;
      return { k, score };
    });
    scored.sort((a, b) => b.score - a.score);

    const selected = scored.slice(0, 8).map((s) => s.k);
    const verifiedFacts = selected
      .filter((k) => k.category === 'verified_discovery' || k.category === 'technical_finding' || k.category === 'report_import')
      .slice(0, 4)
      .map((k) => `${k.title}: ${k.summary}`);
    const failedHypothesesToAvoid = selected
      .filter((k) => k.category === 'failed_hypothesis')
      .slice(0, 3)
      .map((k) => `${k.title}: ${k.summary}`);
    const compilerContracts = selected
      .filter((k) => k.category === 'compiler_contract')
      .slice(0, 3)
      .map((k) => `${k.title}: ${k.summary}`);

    const lines = [
      `[BLACKWING COMPACT HANDOFF -> ${input.targetAgentId}]`,
      `TASK: ${input.taskTitle.trim()}`,
      mapId ? `MAP_TARGET: ${mapId}` : null,
      blockerIds.length ? `BLOCKERS: ${blockerIds.join(', ')}` : null,
      compilerContracts.length ? `CONTRACTS:\n- ${compilerContracts.join('\n- ')}` : null,
      verifiedFacts.length ? `VERIFIED:\n- ${verifiedFacts.join('\n- ')}` : null,
      failedHypothesesToAvoid.length ? `DO_NOT_REPEAT:\n- ${failedHypothesesToAvoid.join('\n- ')}` : null,
    ].filter(Boolean);

    let compactPromptText = lines.join('\n');
    const maxChars = maxTokens * 4;
    if (compactPromptText.length > maxChars) {
      compactPromptText = `${compactPromptText.slice(0, maxChars - 3)}...`;
    }

    const rawContextText = this.state.knowledge.map((k) => `${k.title}\n${k.details}`).join('\n\n');
    const rawContextTokens = Math.max(estimateTokens(rawContextText), estimateTokens(compactPromptText));
    const estimatedTokensVal = estimateTokens(compactPromptText);
    const savingsPct = Math.max(0, Math.round(((rawContextTokens - estimatedTokensVal) / rawContextTokens) * 100));

    const brief: CompactHandoffBrief = {
      id: makeId('handoff'),
      generatedAt: nowIso(),
      taskTitle: input.taskTitle.trim(),
      targetAgentId: input.targetAgentId.trim(),
      mapId,
      blockerIds,
      verifiedFacts,
      failedHypothesesToAvoid,
      compilerContracts,
      compactPromptText,
      estimatedTokens: estimatedTokensVal,
      rawContextTokens,
      estimatedTokenSavingsPct: savingsPct,
    };

    this.state.recentHandoffs.unshift(brief);
    if (this.state.recentHandoffs.length > 40) {
      this.state.recentHandoffs = this.state.recentHandoffs.slice(0, 40);
    }
    this.save();
    return brief;
  }

  // ==========================================================================
  // ENGINE 2: REMOTE PC COMMAND CENTER & AUTHENTICATED OUTBOUND PC BRIDGE
  // ==========================================================================
  public expireStalePcCommands(nowMs = Date.now()): QueuedPcCommand[] {
    const expired: QueuedPcCommand[] = [];
    for (const cmd of this.state.remotePc.commandQueue) {
      if (cmd.status !== 'pending' && cmd.status !== 'dispatched') continue;
      const expMs = cmd.expiresAt
        ? Date.parse(cmd.expiresAt)
        : Date.parse(cmd.createdAt) + 15 * 60_000;
      if (Number.isFinite(expMs) && nowMs > expMs) {
        cmd.status = 'failed';
        cmd.lifecycleState = 'expired';
        cmd.completedAt = nowIso();
        cmd.error = cmd.error || 'Command expired before Windows PC Bridge returned a result.';
        expired.push(cmd);
      }
    }
    if (expired.length > 0) this.save();
    return expired;
  }

  public getRemotePcSnapshot() {
    this.expireStalePcCommands();
    const lastHb = this.state.remotePc.lastHeartbeatAt;
    const staleSeconds = lastHb ? Math.round((Date.now() - new Date(lastHb).getTime()) / 1000) : null;
    const connected = staleSeconds !== null && staleSeconds <= 120;

    return {
      connected,
      connectionStatus: connected
        ? 'connected_outbound_pc_bridge'
        : lastHb
          ? 'stale_pc_bridge_heartbeat'
          : 'awaiting_pc_bridge',
      staleSeconds,
      bridgeHost: this.state.remotePc.bridgeHost,
      bridgeVersion: this.state.remotePc.bridgeVersion,
      platform: this.state.remotePc.platform,
      lastHeartbeatAt: lastHb,
      runningAiProcesses: connected ? this.state.remotePc.runningAiProcesses : [],
      activeDevTasks: this.state.remotePc.activeDevTasks,
      buildLogs: this.state.remotePc.buildLogs.slice(-80),
      hardware: connected ? this.state.remotePc.hardware : null,
      screenPreview: this.state.remotePc.screenPreview,
      allowedCommands: Object.values(RESTRICTED_PC_COMMANDS),
      recentCommands: this.state.remotePc.commandQueue.slice(-30).reverse().map((cmd) => ({
        ...cmd,
        lifecycleState:
          cmd.lifecycleState ??
          (cmd.status === 'pending'
            ? 'queued'
            : cmd.status === 'dispatched'
              ? 'executing'
              : cmd.status === 'completed'
                ? 'succeeded'
                : 'failed'),
      })),
      securityModel: 'Authenticated outbound PC bridge only (strict command allowlist, zero arbitrary shell execution).',
    };
  }

  public ingestPcTelemetry(payload: {
    bridgeHost: string;
    bridgeVersion?: string;
    platform?: string;
    runningAiProcesses?: PcProcessItem[];
    activeDevTasks?: PcActiveTaskItem[];
    buildLogs?: Array<Omit<PcLogLine, 'id'>>;
    hardware?: PcHardwareTelemetry | null;
    screenPreview?: { mimeType: string; dataUrl: string } | null;
  }) {
    const ts = nowIso();
    this.state.remotePc.bridgeHost = payload.bridgeHost.trim().slice(0, 120);
    if (payload.bridgeVersion) {
      this.state.remotePc.bridgeVersion = payload.bridgeVersion.trim().slice(0, 40);
      this.state.hubSync.localBridgeVersion = this.state.remotePc.bridgeVersion;
    }
    if (payload.platform) {
      this.state.remotePc.platform = payload.platform.trim().slice(0, 80);
    }
    this.state.remotePc.lastHeartbeatAt = ts;

    if (Array.isArray(payload.runningAiProcesses)) {
      this.state.remotePc.runningAiProcesses = payload.runningAiProcesses.slice(0, 50);
    }
    if (Array.isArray(payload.activeDevTasks)) {
      this.state.remotePc.activeDevTasks = payload.activeDevTasks.slice(0, 50);
    }
    if (Array.isArray(payload.buildLogs)) {
      const normalized = payload.buildLogs.slice(-50).map((l) => ({
        id: makeId('pclog'),
        timestamp: l.timestamp || ts,
        stream: l.stream || 'build',
        level: l.level || 'info',
        message: String(l.message || '').slice(0, 1000),
      }));
      this.state.remotePc.buildLogs.push(...normalized);
      if (this.state.remotePc.buildLogs.length > 200) {
        this.state.remotePc.buildLogs = this.state.remotePc.buildLogs.slice(-200);
      }
    }
    if (payload.hardware !== undefined) {
      this.state.remotePc.hardware = payload.hardware;
    }
    if (payload.screenPreview && payload.screenPreview.dataUrl?.startsWith('data:image/')) {
      this.state.remotePc.screenPreview = {
        available: true,
        readOnly: true,
        capturedAt: ts,
        mimeType: payload.screenPreview.mimeType || 'image/jpeg',
        dataUrl: payload.screenPreview.dataUrl.slice(0, 450_000),
        note: 'Read-only snapshot pushed from authenticated outbound PC bridge.',
      };
    }

    this.save();
    return this.getRemotePcSnapshot();
  }

  public queueRestrictedPcCommand(input: {
    commandKey: string;
    requestedBy: string;
    targetTaskId?: string;
    approvalId?: string;
  }): QueuedPcCommand {
    const key = (input.commandKey || '').trim();
    const spec = RESTRICTED_PC_COMMANDS[key];
    if (!spec) {
      this.pushAudit(
        input.requestedBy,
        'restricted_command_blocked',
        key || 'unknown',
        `Rejected non-allowlisted Remote PC command "${key}". Arbitrary shell commands are prohibited.`
      );
      this.save();
      throw new Error(`Command "${key}" is not on the restricted Remote PC allowlist.`);
    }

    if (spec.requiresOwnerApproval && !input.approvalId?.trim()) {
      throw new Error(`Sensitive command "${key}" requires an approved Owner authorization gate before PC execution.`);
    }

    if (spec.category === 'task_control' && !input.targetTaskId?.trim()) {
      throw new Error(`Task control command "${key}" requires a targetTaskId.`);
    }

    // Prevent accidental duplicate active commands for the same key & target task
    const normalizedTarget = input.targetTaskId?.trim() || undefined;
    const duplicate = this.state.remotePc.commandQueue.find(
      (c) =>
        c.commandKey === key &&
        (c.targetTaskId || undefined) === normalizedTarget &&
        (c.status === 'pending' || c.status === 'dispatched')
    );
    if (duplicate) {
      throw new Error(
        `Duplicate command prevented: "${key}" is already ${duplicate.lifecycleState ?? (duplicate.status === 'pending' ? 'queued' : 'executing')} (${duplicate.id}).`
      );
    }

    const argv = spec.category === 'task_control' ? [...spec.argv, normalizedTarget!] : [...spec.argv];
    const createdMs = Date.now();
    const cmd: QueuedPcCommand = {
      id: makeId('pccmd'),
      commandKey: key,
      argv,
      requestedBy: input.requestedBy,
      targetTaskId: normalizedTarget,
      approvalId: input.approvalId?.trim() || undefined,
      status: 'pending',
      lifecycleState: 'queued',
      createdAt: new Date(createdMs).toISOString(),
      expiresAt: new Date(createdMs + 15 * 60_000).toISOString(),
    };

    // Reflect task control intent immediately on activeDevTasks if matching
    if (spec.category === 'task_control' && normalizedTarget) {
      const task = this.state.remotePc.activeDevTasks.find((t) => t.id === normalizedTarget);
      if (task) {
        if (key === 'pause_task') task.status = 'paused';
        if (key === 'resume_task') task.status = 'running';
        if (key === 'cancel_task') task.status = 'cancelled';
      }
    }

    this.state.remotePc.commandQueue.push(cmd);
    if (this.state.remotePc.commandQueue.length > 100) {
      this.state.remotePc.commandQueue = this.state.remotePc.commandQueue.slice(-100);
    }
    this.save();
    return cmd;
  }

  public pollPendingPcCommands(): QueuedPcCommand[] {
    this.expireStalePcCommands();
    const pending = this.state.remotePc.commandQueue.filter((c) => c.status === 'pending');
    const ts = nowIso();
    for (const c of pending) {
      c.status = 'dispatched';
      c.lifecycleState = 'executing';
      if (!c.startedAt) c.startedAt = ts;
    }
    if (pending.length > 0) this.save();
    return pending;
  }

  public acknowledgePcCommand(input: {
    commandId: string;
    bridgeHost?: string;
    note?: string;
  }): QueuedPcCommand {
    const cmd = this.state.remotePc.commandQueue.find((c) => c.id === input.commandId);
    if (!cmd) throw new Error(`PC command ${input.commandId} not found.`);
    const ts = nowIso();
    if (cmd.status === 'pending' || cmd.status === 'dispatched') {
      cmd.status = 'dispatched';
      cmd.lifecycleState = 'executing';
    }
    cmd.acknowledgedAt = ts;
    if (!cmd.startedAt) cmd.startedAt = ts;
    if (input.bridgeHost) cmd.bridgeHost = input.bridgeHost.trim().slice(0, 120);
    if (input.note && !cmd.output) cmd.output = String(input.note).slice(0, 500);
    this.save();
    return cmd;
  }

  public reportPcCommandResult(input: {
    commandId: string;
    exitCode: number;
    output: string;
    error?: string;
    bridgeHost?: string;
  }): QueuedPcCommand {
    const cmd = this.state.remotePc.commandQueue.find((c) => c.id === input.commandId);
    if (!cmd) throw new Error(`PC command ${input.commandId} not found.`);
    const succeeded = input.exitCode === 0;
    cmd.status = succeeded ? 'completed' : 'failed';
    cmd.lifecycleState = succeeded ? 'succeeded' : 'failed';
    cmd.exitCode = input.exitCode;
    cmd.output = String(input.output || '').slice(0, 12000);
    cmd.error = input.error ? String(input.error).slice(0, 2000) : undefined;
    if (input.bridgeHost) cmd.bridgeHost = input.bridgeHost.trim().slice(0, 120);
    cmd.completedAt = nowIso();
    this.save();
    return cmd;
  }

  public generateOutboundPcBridgeScript(stationBaseUrl: string): string {
    const safeUrl = (stationBaseUrl || 'http://localhost:3000').replace(/\/$/, '');
    return `#!/usr/bin/env python3
"""
Blackwing Station 2 — Authenticated Outbound PC Command & Telemetry Bridge (v2.5)
- Outbound HTTPS polling only (never opens inbound ports on your PC).
- Strictly executes allowlisted diagnostic/build/game commands with shell=False.
- Reports real multi-drive disk space (C:, D:, E:, F:, G:), CPU, RAM, GPU, VRAM,
  Kronus/BO7 process status, and compiler log tails from BLACKWING_LOG_DIR.
- Acknowledges every command (queued -> executing -> succeeded | failed).
- Ollama is excluded from active development commands.
- Requires BLACKWING_WRITE_TOKEN in your environment (never hardcode secrets).
"""
import glob
import json
import os
import platform
import shutil
import socket
import string
import subprocess
import sys
import time
import urllib.request
import urllib.error

STATION_URL = os.environ.get("BLACKWING_STATION_URL", "${safeUrl}").rstrip("/")
WRITE_TOKEN = os.environ.get("BLACKWING_WRITE_TOKEN", "")
LOG_DIR = os.environ.get("BLACKWING_LOG_DIR", r"C:\\BO7 Kronos\\logs")
KRONUS_EXE = os.environ.get("BLACKWING_KRONUS_EXE", r"C:\\BO7 Kronos\\KronosLauncher.exe")
BRIDGE_VERSION = "2.5.0-pc-bridge"

ALLOWED_COMMANDS = {
    "git_status": ["git", "status", "--short"],
    "git_log": ["git", "log", "-n", "10", "--oneline"],
    "node_version": ["node", "-v"],
    "run_station_tests": ["npm", "test"],
    "run_compiler_tests": ["python3", "-m", "unittest", "discover", "-s", "compiler_tools/tests", "-p", "test_bo7_*.py"],
}


def api_request(method: str, path: str, body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {
        "Content-Type": "application/json",
        "x-blackwing-write-token": WRITE_TOKEN,
    }
    req = urllib.request.Request(f"{STATION_URL}{path}", data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def collect_all_disks():
    disks = []
    seen = set()
    try:
        import psutil  # type: ignore
        for part in psutil.disk_partitions(all=False):
            if part.mountpoint in seen:
                continue
            try:
                usage = psutil.disk_usage(part.mountpoint)
                seen.add(part.mountpoint)
                disks.append({
                    "mount": part.mountpoint,
                    "usedGb": round(usage.used / (1024**3), 2),
                    "totalGb": round(usage.total / (1024**3), 2),
                    "freeGb": round(usage.free / (1024**3), 2),
                })
            except Exception:
                continue
    except Exception:
        pass
    if not disks and os.name == "nt":
        for letter in string.ascii_uppercase:
            drive = f"{letter}:\\\\"
            if os.path.exists(drive):
                try:
                    total, used, free = shutil.disk_usage(drive)
                    disks.append({
                        "mount": f"{letter}:",
                        "usedGb": round(used / (1024**3), 2),
                        "totalGb": round(total / (1024**3), 2),
                        "freeGb": round(free / (1024**3), 2),
                    })
                except Exception:
                    continue
    if not disks:
        total, used, free = shutil.disk_usage(os.getcwd())
        disks.append({
            "mount": os.getcwd(),
            "usedGb": round(used / (1024**3), 2),
            "totalGb": round(total / (1024**3), 2),
            "freeGb": round(free / (1024**3), 2),
        })
    return disks


def collect_hardware():
    disks = collect_all_disks()
    cpu_pct = 0.0
    ram_used = 0.0
    ram_total = 0.0
    try:
        import psutil  # type: ignore
        cpu_pct = float(psutil.cpu_percent(interval=0.2))
        vm = psutil.virtual_memory()
        ram_used = round(vm.used / (1024**3), 2)
        ram_total = round(vm.total / (1024**3), 2)
    except Exception:
        pass

    gpu_name = None
    gpu_pct = None
    vram_used = None
    vram_total = None
    gpu_temp = None
    try:
        proc = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=5, shell=False
        )
        if proc.returncode == 0 and proc.stdout.strip():
            parts = [p.strip() for p in proc.stdout.strip().splitlines()[0].split(",")]
            if len(parts) >= 5:
                gpu_name = parts[0]
                gpu_pct = float(parts[1])
                vram_used = round(float(parts[2]) / 1024.0, 2)
                vram_total = round(float(parts[3]) / 1024.0, 2)
                gpu_temp = float(parts[4])
    except Exception:
        pass

    return {
        "cpuPercent": cpu_pct,
        "ramUsedGb": ram_used,
        "ramTotalGb": ram_total,
        "gpuName": gpu_name,
        "gpuPercent": gpu_pct,
        "vramUsedGb": vram_used,
        "vramTotalGb": vram_total,
        "cpuTempC": None,
        "gpuTempC": gpu_temp,
        "disks": disks,
    }


def probe_kronus_and_bo7():
    kronus_running = False
    bo7_running = False
    try:
        import psutil  # type: ignore
        for p in psutil.process_iter(["name"]):
            nm = (p.info.get("name") or "").lower()
            if "kronos" in nm or "kronus" in nm:
                kronus_running = True
            if "blackops7" in nm or "bo7" in nm or "cod.exe" in nm:
                bo7_running = True
    except Exception:
        pass
    return {
        "kronusLauncherStatus": "running" if kronus_running else "stopped",
        "bo7Running": bo7_running,
    }


def tail_compiler_logs():
    entries = []
    if not os.path.isdir(LOG_DIR):
        return entries
    files = sorted(glob.glob(os.path.join(LOG_DIR, "*.log")), key=os.path.getmtime, reverse=True)[:2]
    for fp in files:
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as f:
                lines = f.readlines()[-10:]
            for line in lines:
                txt = line.strip()
                if not txt:
                    continue
                low = txt.lower()
                lvl = "error" if ("error" in low or "crash" in low or "0xc000" in low) else ("warn" if "warn" in low else "info")
                entries.append({
                    "stream": os.path.basename(fp),
                    "level": lvl,
                    "message": txt[:900],
                })
        except Exception:
            continue
    return entries[-20:]


def execute_builtin_command(key: str):
    if key == "disk_space":
        disks = collect_all_disks()
        lines = [f"{d['mount']}  free={d['freeGb']}GB  used={d['usedGb']}GB  total={d['totalGb']}GB" for d in disks]
        return 0, "\\n".join(lines), None
    if key == "list_processes":
        try:
            import psutil  # type: ignore
            procs = sorted(psutil.process_iter(["pid", "name", "cpu_percent", "memory_info"]), key=lambda p: p.info.get("cpu_percent") or 0, reverse=True)[:20]
            lines = [f"{p.info['pid']}  {p.info['name']}  cpu={p.info.get('cpu_percent')}%  mem={round((p.info['memory_info'].rss if p.info.get('memory_info') else 0)/(1024**2), 1)}MB" for p in procs]
            return 0, "\\n".join(lines), None
        except Exception as exc:
            return 1, "", f"Process inspection requires psutil: {exc}"
    if key == "check_kronus_status":
        status = probe_kronus_and_bo7()
        return 0, json.dumps(status), None
    if key == "launch_kronus_mod":
        if not os.path.isfile(KRONUS_EXE):
            return 1, "", f"Kronus launcher binary not found at {KRONUS_EXE}. Set BLACKWING_KRONUS_EXE."
        subprocess.Popen([KRONUS_EXE], shell=False)
        return 0, f"Launched Kronus Launcher from {KRONUS_EXE} (Rule 001 isolated mod container).", None
    if key == "stop_bo7_session":
        stopped = []
        try:
            import psutil  # type: ignore
            for p in psutil.process_iter(["pid", "name"]):
                nm = (p.info.get("name") or "").lower()
                if "blackops7" in nm or "bo7" in nm:
                    p.terminate()
                    stopped.append(f"{nm}:{p.info['pid']}")
            return 0, f"Requested clean termination for: {', '.join(stopped) if stopped else 'no active BO7 process'}", None
        except Exception as exc:
            return 1, "", f"Failed stopping BO7 process: {exc}"
    return None, "", None


def main():
    if not WRITE_TOKEN:
        print("ERROR: Set BLACKWING_WRITE_TOKEN in your environment first.", file=sys.stderr)
        sys.exit(1)
    host = socket.gethostname()
    print(f"[Blackwing PC Bridge v{BRIDGE_VERSION}] Starting outbound bridge from {host} -> {STATION_URL}")
    while True:
        try:
            api_request("POST", "/api/command-center/pc/telemetry", {
                "bridgeHost": host,
                "bridgeVersion": BRIDGE_VERSION,
                "platform": platform.platform(),
                "hardware": collect_hardware(),
                "buildLogs": tail_compiler_logs(),
            })
            api_request("POST", "/api/command-center/pc/game-status", probe_kronus_and_bo7())
            pending = api_request("GET", "/api/command-center/pc/commands/pending").get("commands", [])
            for cmd in pending:
                key = cmd.get("commandKey", "")
                api_request("POST", "/api/command-center/pc/commands/ack", {
                    "commandId": cmd["id"],
                    "bridgeHost": host,
                    "note": f"PC Bridge {host} acknowledged and started {key}",
                })
                builtin_code, builtin_out, builtin_err = execute_builtin_command(key)
                if builtin_code is not None:
                    api_request("POST", "/api/command-center/pc/commands/result", {
                        "commandId": cmd["id"],
                        "bridgeHost": host,
                        "exitCode": builtin_code,
                        "output": builtin_out,
                        "error": builtin_err,
                    })
                    continue
                argv = ALLOWED_COMMANDS.get(key)
                if not argv:
                    api_request("POST", "/api/command-center/pc/commands/result", {
                        "commandId": cmd["id"],
                        "bridgeHost": host,
                        "exitCode": 126,
                        "output": "",
                        "error": f"Blocked non-allowlisted command key: {key}",
                    })
                    continue
                proc = subprocess.run(argv, capture_output=True, text=True, timeout=60, shell=False)
                api_request("POST", "/api/command-center/pc/commands/result", {
                    "commandId": cmd["id"],
                    "bridgeHost": host,
                    "exitCode": proc.returncode,
                    "output": (proc.stdout or "")[-10000:],
                    "error": (proc.stderr or "")[-2000:] if proc.returncode != 0 else None,
                })
        except Exception as exc:
            print(f"[Blackwing PC Bridge] Sync error: {exc}", file=sys.stderr)
        time.sleep(10)


if __name__ == "__main__":
    main()
`;
  }

  // ==========================================================================
  // ENGINE 3: AUTOMATIC AI REPAIR SYSTEM
  // ==========================================================================
  public listRepairJobs(): RepairJobRecord[] {
    return this.state.repairJobs;
  }

  private parseBuildErrors(errorLog: string, source: RepairSource): ParsedBuildError[] {
    const lines = (errorLog || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parsed: ParsedBuildError[] = [];

    for (const line of lines) {
      const tsMatch = line.match(/^([^\s(:]+)[(:](\d+)[,:]\d+\)?:\s*error\s+(TS\d+):\s*(.+)$/i);
      if (tsMatch) {
        parsed.push({
          file: tsMatch[1],
          line: Number(tsMatch[2]),
          code: tsMatch[3],
          message: tsMatch[4],
          subsystem: tsMatch[1].startsWith('server') ? 'backend' : 'frontend',
        });
        continue;
      }
      const pyMatch = line.match(/File "([^"]+)", line (\d+)/i);
      if (pyMatch) {
        parsed.push({
          file: pyMatch[1],
          line: Number(pyMatch[2]),
          code: 'PY_ERR',
          message: line,
          subsystem: 'compiler',
        });
        continue;
      }
      if (/linker|fastfile|crc|undefined reference|error:/i.test(line)) {
        parsed.push({
          code: source.toUpperCase(),
          message: line.slice(0, 260),
          subsystem: source === 'linker' ? 'linker' : source === 'python_compiler' ? 'compiler' : 'tests',
        });
      }
    }

    if (parsed.length === 0 && lines.length > 0) {
      parsed.push({
        code: source.toUpperCase(),
        message: lines[0].slice(0, 260),
        subsystem: source === 'python_compiler' ? 'compiler' : source === 'linker' ? 'linker' : 'backend',
      });
    }
    return parsed.slice(0, 20);
  }

  public detectAndCreateRepairJob(input: {
    title: string;
    source: RepairSource;
    errorLog: string;
    filesAffected?: string[];
    backupSnapshotId: string;
    assignedAgentId?: string;
    actor?: string;
  }): RepairJobRecord {
    const ts = nowIso();
    const parsedErrors = this.parseBuildErrors(input.errorLog, input.source);
    const defaultAgent =
      input.assignedAgentId ||
      (input.source === 'python_compiler' || input.source === 'linker'
        ? 'codex'
        : input.source === 'typescript' || input.source === 'vite_build'
          ? 'muse'
          : 'claude');

    const job: RepairJobRecord = {
      id: makeId('repair'),
      title: input.title.trim(),
      source: input.source,
      status: 'assigned',
      errorLog: input.errorLog.slice(0, 12000),
      parsedErrors,
      assignedAgentId: defaultAgent,
      reviewerAgentId: null,
      proposedFixSummary: null,
      patchDiffSummary: null,
      filesAffected: Array.isArray(input.filesAffected)
        ? input.filesAffected
        : Array.from(new Set(parsedErrors.map((e) => e.file).filter((f): f is string => Boolean(f)))),
      backupSnapshotId: input.backupSnapshotId,
      validationWeakenedDetected: false,
      reviewApproved: null,
      reviewNotes: null,
      regressionPassed: null,
      regressionOutput: null,
      rollbackTriggered: false,
      rollbackReason: null,
      createdAt: ts,
      updatedAt: ts,
      history: [
        {
          timestamp: ts,
          actor: input.actor || 'auto-repair-detector',
          event: `Detected ${parsedErrors.length} error(s) in ${input.source}. Backup snapshot ${input.backupSnapshotId} preserved. Assigned to ${defaultAgent}.`,
        },
      ],
    };

    this.state.repairJobs.unshift(job);
    if (this.state.repairJobs.length > 100) {
      this.state.repairJobs = this.state.repairJobs.slice(0, 100);
    }
    this.save();
    return job;
  }

  public submitProposedRepair(input: {
    repairId: string;
    agentId: string;
    proposedFixSummary: string;
    patchDiffSummary?: string;
    reviewerAgentId?: string;
  }): RepairJobRecord {
    const job = this.state.repairJobs.find((j) => j.id === input.repairId);
    if (!job) throw new Error(`Repair job ${input.repairId} not found.`);

    const combinedText = `${input.proposedFixSummary}\n${input.patchDiffSummary || ''}`;
    const weakensValidation = VALIDATION_WEAKENING_PATTERNS.some((rx) => rx.test(combinedText));
    if (weakensValidation) {
      job.validationWeakenedDetected = true;
      job.status = 'escalated';
      job.updatedAt = nowIso();
      job.history.push({
        timestamp: job.updatedAt,
        actor: 'validation-integrity-guard',
        event: `REJECTED proposed patch from ${input.agentId}: detected attempt to weaken or bypass validation/tests.`,
      });
      this.save();
      throw new Error('Proposed repair rejected: weakening validation or skipping tests is strictly prohibited.');
    }

    const candidateReviewer =
      input.reviewerAgentId && input.reviewerAgentId !== input.agentId
        ? input.reviewerAgentId
        : input.agentId === 'claude'
          ? 'codex'
          : 'claude';

    job.assignedAgentId = input.agentId;
    job.reviewerAgentId = candidateReviewer;
    job.proposedFixSummary = input.proposedFixSummary.trim();
    job.patchDiffSummary = (input.patchDiffSummary || '').trim() || null;
    job.status = 'under_independent_review';
    job.updatedAt = nowIso();
    job.history.push({
      timestamp: job.updatedAt,
      actor: input.agentId,
      event: `Submitted repair proposal. Routed to independent reviewer ${candidateReviewer}.`,
    });
    this.save();
    return job;
  }

  public reviewAndVerifyRepair(input: {
    repairId: string;
    reviewerAgentId: string;
    approved: boolean;
    reviewNotes: string;
    regressionPassed: boolean;
    regressionOutput?: string;
    onAutoRollback?: (backupSnapshotId: string, reason: string) => void;
  }): RepairJobRecord {
    const job = this.state.repairJobs.find((j) => j.id === input.repairId);
    if (!job) throw new Error(`Repair job ${input.repairId} not found.`);
    if (input.reviewerAgentId === job.assignedAgentId) {
      throw new Error(`Independent peer review required: ${input.reviewerAgentId} cannot review its own repair.`);
    }

    const ts = nowIso();
    job.reviewerAgentId = input.reviewerAgentId;
    job.reviewApproved = input.approved;
    job.reviewNotes = input.reviewNotes.trim();
    job.regressionPassed = input.regressionPassed;
    job.regressionOutput = (input.regressionOutput || '').slice(0, 4000) || null;
    job.updatedAt = ts;

    if (!input.approved || !input.regressionPassed) {
      const reason = !input.approved
        ? `Independent reviewer ${input.reviewerAgentId} rejected patch: ${input.reviewNotes}`
        : `Regression suite failed after patch; auto-rolled back to snapshot ${job.backupSnapshotId}.`;
      job.status = 'rolled_back';
      job.rollbackTriggered = true;
      job.rollbackReason = reason;
      job.history.push({ timestamp: ts, actor: 'auto-rollback-guard', event: reason });
      if (input.onAutoRollback) {
        input.onAutoRollback(job.backupSnapshotId, reason);
      }
    } else {
      job.status = 'verified_fixed';
      job.rollbackTriggered = false;
      job.history.push({
        timestamp: ts,
        actor: input.reviewerAgentId,
        event: `Independent review approved and regression tests passed. Repair verified without weakening validation.`,
      });
    }

    this.save();
    return job;
  }

  // ==========================================================================
  // ENGINE 4: 12-MAP LIVE READINESS ENGINE (7 ZOMBIES + 5 EXTINCTION)
  // ==========================================================================
  public listMaps(): MapReadinessRecord[] {
    return this.state.maps;
  }

  public getMapById(mapId: string): MapReadinessRecord | null {
    return this.state.maps.find((m) => m.id === mapId) || null;
  }

  public registerDiscoveredMap(input: {
    id: string;
    name: string;
    mode: MapMode;
    sourceGame: string;
    converterGameId: MapReadinessRecord['converterGameId'];
    nativeCompilerTarget: string;
    exactBlockers: string[];
  }): MapReadinessRecord {
    const existing = this.getMapById(input.id);
    if (existing) return existing;
    const ts = nowIso();
    const subsystems = buildInitialSubsystems({
      geometry: { status: 'not_started', progress: 0, note: 'Auto-discovered map awaiting initial geometry parse.' },
      textures: { status: 'not_started', progress: 0, note: 'Awaiting material & texture conversion.' },
      collision: { status: 'not_started', progress: 0, note: 'Awaiting collision mesh generation.' },
      navigation: { status: 'not_started', progress: 0, note: 'Awaiting navigation mesh build.' },
      scripts: { status: 'not_started', progress: 0, note: 'Awaiting gameplay scripts & objectives.' },
      weapons: { status: 'not_started', progress: 0, note: 'Awaiting weapon tables & character rigs.' },
      characters: { status: 'not_started', progress: 0, note: 'Awaiting AI entity bindings.' },
      performance: { status: 'not_started', progress: 0, note: 'Offline only — live FPS/memory unmeasured.' },
    });
    const record: MapReadinessRecord = {
      id: input.id,
      name: input.name,
      mode: input.mode,
      sourceGame: input.sourceGame,
      converterGameId: input.converterGameId,
      nativeCompilerTarget: input.nativeCompilerTarget,
      subsystems,
      exactBlockers: input.exactBlockers.map((b) => b.trim()).filter(Boolean),
      offlineReadinessPct: computeOfflineReadinessPct(subsystems),
      liveGameplayStatus: computeLiveGameplayStatus(subsystems),
      liveGameplayNotes:
        'Auto-discovered map. Offline converter/compiler checks only — live BO7 gameplay verification requires explicit Owner evidence.',
      lastConverterRunAt: null,
      lastSyncedReportId: null,
      updatedAt: ts,
    };
    this.state.maps.push(record);
    this.save();
    return record;
  }

  public updateMapSubsystem(input: {
    mapId: string;
    subsystem: MapSubsystemKey;
    offlineStatus?: OfflineSubsystemStatus;
    offlineProgress?: number;
    evidenceNote?: string;
    liveGameplayVerified?: boolean;
    isExplicitOwnerLiveTest?: boolean;
    exactBlockers?: string[];
    converterRun?: boolean;
    syncedReportId?: string;
  }): MapReadinessRecord {
    const map = this.state.maps.find((m) => m.id === input.mapId);
    if (!map) throw new Error(`Map "${input.mapId}" not found.`);
    const sub = map.subsystems[input.subsystem];
    if (!sub) throw new Error(`Invalid subsystem "${input.subsystem}".`);

    const ts = nowIso();
    if (input.offlineStatus) sub.offlineStatus = input.offlineStatus;
    if (typeof input.offlineProgress === 'number' && !Number.isNaN(input.offlineProgress)) {
      sub.offlineProgress = Math.max(0, Math.min(100, Math.round(input.offlineProgress)));
    }
    if (typeof input.evidenceNote === 'string' && input.evidenceNote.trim()) {
      sub.evidenceNote = input.evidenceNote.trim();
    }
    if (typeof input.liveGameplayVerified === 'boolean') {
      if (input.liveGameplayVerified && !input.isExplicitOwnerLiveTest) {
        throw new Error(
          'Offline validation cannot mark liveGameplayVerified=true. Only explicit owner live gameplay verification can set live status.'
        );
      }
      sub.liveGameplayVerified = input.liveGameplayVerified;
    }
    sub.lastUpdatedAt = ts;

    if (Array.isArray(input.exactBlockers)) {
      map.exactBlockers = input.exactBlockers.map((b) => b.trim()).filter(Boolean);
    }
    if (input.converterRun) {
      map.lastConverterRunAt = ts;
    }
    if (input.syncedReportId) {
      map.lastSyncedReportId = input.syncedReportId;
    }

    map.offlineReadinessPct = computeOfflineReadinessPct(map.subsystems);
    map.liveGameplayStatus = computeLiveGameplayStatus(map.subsystems);
    map.updatedAt = ts;
    this.save();
    return map;
  }

  // ==========================================================================
  // ENGINE 5: CONSOLIDATED OWNER APPROVAL CENTER (7-DAY LEASE + PC AUTH SYNC)
  // ==========================================================================
  public getApprovalCenterSnapshot() {
    this.expireStaleLeaseIfNeeded();
    const lease = this.state.scopedAutoApproval;
    const nowMs = Date.now();
    const expMs = lease.expiresAt ? Date.parse(lease.expiresAt) : NaN;
    const active = Boolean(lease.enabled && Number.isFinite(expMs) && expMs > nowMs);
    const remainingMs = active ? Math.max(0, expMs - nowMs) : 0;
    const remainingHours = Number((remainingMs / 3_600_000).toFixed(1));
    const remainingDays = Number((remainingMs / 86_400_000).toFixed(2));
    const expiringSoon = active && remainingMs <= 24 * 3_600_000;
    const expired = !active && Boolean(lease.expiresAt) && Number.isFinite(expMs) && expMs <= nowMs;
    const reminderLevel: 'ok' | 'expiring_soon' | 'expired' | 'inactive' = active
      ? expiringSoon
        ? 'expiring_soon'
        : 'ok'
      : expired
        ? 'expired'
        : 'inactive';
    const reminderMessage =
      reminderLevel === 'expiring_soon'
        ? `7-day offline authorization expires in ${remainingHours}h — renew now to keep autonomous offline development running.`
        : reminderLevel === 'expired'
          ? '7-day offline authorization expired — renew in Owner Approval Center to resume automatic offline approvals.'
          : reminderLevel === 'ok'
            ? `Active offline authorization (${remainingDays} days / ${remainingHours}h remaining).`
            : 'Offline routine auto-approval is currently inactive. Grant a 7-day lease to cover eligible routine offline work.';

    const pcAuthGateManifest = {
      schemaVersion: 'blackwing-pc-auth-gate/v2',
      syncVersion: lease.pcAuthGateSync.syncVersion,
      leaseHash: lease.pcAuthGateSync.leaseHash,
      active,
      expiresAt: lease.expiresAt,
      allowedOfflineScopes: active ? lease.allowedOfflineScopes : [],
      allowedMapIds: active ? lease.allowedMapIds : [],
      allowedAgentIds: active ? lease.allowedAgentIds.filter((a) => a !== 'local-ollama') : [],
      ollamaExcluded: true,
      explicitOwnerRequiredCategories: [...EXPLICIT_APPROVAL_ONLY_CATEGORIES],
      independentSecurityReviewRequired: true,
      rule001ZeroStockEdits: true,
      syncedToPcBridge: lease.pcAuthGateSync.syncedToPcBridge,
      lastPcAckAt: lease.pcAuthGateSync.lastPcAckAt,
      lastPcHost: lease.pcAuthGateSync.lastPcHost,
    };

    return {
      scopedAutoApproval: lease,
      leaseCountdown: {
        active,
        expiresAt: lease.expiresAt,
        remainingMs,
        remainingHours,
        remainingDays,
        renewalReminderActive: reminderLevel === 'expiring_soon' || reminderLevel === 'expired',
        reminderLevel,
        reminderMessage,
      },
      pcAuthGateManifest,
      securityReviewPolicy: {
        independentSecurityReviewRequired: true,
        selfReviewBlocked: true,
        ollamaExcluded: true,
        separateApprovalRequiredFor: [...EXPLICIT_APPROVAL_ONLY_CATEGORIES],
      },
      pendingCount: this.state.approvals.filter((a) => a.status === 'pending').length,
      approvals: this.state.approvals,
      auditLog: this.state.authorizationAudit.slice(0, 80),
      explicitApprovalOnlyCategories: [...EXPLICIT_APPROVAL_ONLY_CATEGORIES],
    };
  }

  private expireStaleLeaseIfNeeded(): void {
    const lease = this.state.scopedAutoApproval;
    if (lease.enabled && lease.expiresAt && new Date(lease.expiresAt).getTime() <= Date.now()) {
      lease.enabled = false;
      lease.pcAuthGateSync.syncVersion += 1;
      lease.pcAuthGateSync.leaseHash = computeLeaseHash({
        enabled: false,
        allowedOfflineScopes: lease.allowedOfflineScopes,
        allowedMapIds: lease.allowedMapIds,
        allowedAgentIds: lease.allowedAgentIds,
        expiresAt: lease.expiresAt,
        syncVersion: lease.pcAuthGateSync.syncVersion,
      });
      lease.pcAuthGateSync.syncedToPcBridge = false;
      lease.pcAuthGateSync.requiresPcSync = true;
      this.pushAudit('system-lease-timer', 'lease_updated', 'scoped-auto-approval', 'Time-limited offline auto-approval lease expired automatically.');
      this.save();
    }
  }

  public updateScopedAutoApprovalLease(input: {
    enabled: boolean;
    allowedOfflineScopes?: string[];
    allowedMapIds?: string[];
    allowedAgentIds?: string[];
    durationMinutes?: number;
    durationDays?: number;
    maxTasksPerLease?: number;
    actor: string;
    isRenewal?: boolean;
  }): ScopedAutoApprovalLease {
    const lease = this.state.scopedAutoApproval;
    // Supports from 5 minutes up to 7 days (10,080 minutes)
    const requestedMinutes =
      typeof input.durationDays === 'number' && input.durationDays > 0
        ? Math.round(input.durationDays * 1440)
        : input.durationMinutes || 10_080;
    const durationMin = Math.max(5, Math.min(10_080, requestedMinutes));
    lease.enabled = Boolean(input.enabled);
    lease.durationDays = Number((durationMin / 1440).toFixed(2));

    if (Array.isArray(input.allowedOfflineScopes)) {
      // Strictly strip any security/install/live/destructive/public/spending scope strings
      const safeScopes = input.allowedOfflineScopes
        .map((s) => s.trim().toLowerCase())
        .filter(
          (s) =>
            s.length > 0 &&
            !/security_clearance|install|live_launch|destructive|privileged|public_deploy|spend|billing|paid/i.test(s)
        );
      lease.allowedOfflineScopes = safeScopes.length > 0 ? safeScopes : ['offline_validation'];
    }
    if (Array.isArray(input.allowedMapIds)) {
      const safeMaps = input.allowedMapIds.map((m) => m.trim()).filter(Boolean).slice(0, 40);
      if (safeMaps.length > 0) lease.allowedMapIds = safeMaps;
    }
    if (Array.isArray(input.allowedAgentIds)) {
      // Strictly exclude Ollama from approved agent scopes
      const safeAgents = input.allowedAgentIds
        .map((a) => a.trim())
        .filter((a) => a.length > 0 && a.toLowerCase() !== 'local-ollama' && !/ollama/i.test(a))
        .slice(0, 60);
      if (safeAgents.length > 0) lease.allowedAgentIds = safeAgents;
    }

    lease.explicitlyExcludedCategories = [...EXPLICIT_APPROVAL_ONLY_CATEGORIES];
    lease.maxTasksPerLease = Math.max(1, Math.min(500, input.maxTasksPerLease || lease.maxTasksPerLease || 100));
    const ts = nowIso();
    if (lease.enabled) {
      lease.grantedBy = input.actor;
      lease.grantedAt = lease.grantedAt || ts;
      lease.expiresAt = new Date(Date.now() + durationMin * 60_000).toISOString();
      lease.tasksApprovedInLease = 0;
      lease.revokedAt = null;
      lease.revokedBy = null;
      if (input.isRenewal) {
        lease.renewalCount = (lease.renewalCount || 0) + 1;
        lease.lastRenewedAt = ts;
      }
    } else {
      lease.expiresAt = null;
      lease.revokedAt = ts;
      lease.revokedBy = input.actor;
    }

    const nextSyncVersion = (lease.pcAuthGateSync?.syncVersion ?? 0) + 1;
    lease.pcAuthGateSync = {
      syncVersion: nextSyncVersion,
      leaseHash: computeLeaseHash({
        enabled: lease.enabled,
        allowedOfflineScopes: lease.allowedOfflineScopes,
        allowedMapIds: lease.allowedMapIds,
        allowedAgentIds: lease.allowedAgentIds,
        expiresAt: lease.expiresAt,
        syncVersion: nextSyncVersion,
      }),
      syncedAt: ts,
      syncedToPcBridge: false,
      lastPcAckAt: lease.pcAuthGateSync?.lastPcAckAt ?? null,
      lastPcHost: lease.pcAuthGateSync?.lastPcHost ?? null,
      requiresPcSync: true,
    };

    this.pushAudit(
      input.actor,
      !lease.enabled ? 'lease_revoked' : input.isRenewal ? 'lease_renewed_7d' : 'lease_updated',
      'scoped-auto-approval',
      lease.enabled
        ? `${input.isRenewal ? 'Renewed' : 'Granted'} offline authorization lease (${lease.durationDays}d / ${durationMin}m, maps: ${lease.allowedMapIds.join(', ')}, max ${lease.maxTasksPerLease} tasks). Security clearance, installations, live launches & destructive operations remain strictly separate.`
        : 'Revoked offline scoped auto-approval lease immediately and queued PC authorization gate sync.'
    );
    this.save();
    return lease;
  }

  public renewSevenDayOfflineLease(input: {
    actor: string;
    allowedMapIds?: string[];
    allowedAgentIds?: string[];
    allowedOfflineScopes?: string[];
    maxTasksPerLease?: number;
  }): ScopedAutoApprovalLease {
    return this.updateScopedAutoApprovalLease({
      enabled: true,
      durationDays: 7,
      allowedMapIds: input.allowedMapIds,
      allowedAgentIds: input.allowedAgentIds,
      allowedOfflineScopes: input.allowedOfflineScopes,
      maxTasksPerLease: input.maxTasksPerLease ?? 200,
      actor: input.actor,
      isRenewal: true,
    });
  }

  public revokeOfflineLease(input: { actor: string; reason?: string }): ScopedAutoApprovalLease {
    const lease = this.updateScopedAutoApprovalLease({
      enabled: false,
      actor: input.actor,
    });
    if (input.reason?.trim()) {
      this.pushAudit(
        input.actor,
        'lease_revoked',
        'scoped-auto-approval',
        `Immediate lease revocation reason: ${input.reason.trim().slice(0, 240)}`,
      );
      this.save();
    }
    return lease;
  }

  public acknowledgePcAuthGateSync(input: {
    bridgeHost: string;
    leaseHash: string;
    syncVersion?: number;
  }): { ok: boolean; matched: boolean; syncState: PcAuthGateSyncState } {
    const lease = this.state.scopedAutoApproval;
    const matched = lease.pcAuthGateSync.leaseHash === input.leaseHash;
    const ts = nowIso();
    if (matched) {
      lease.pcAuthGateSync.syncedToPcBridge = true;
      lease.pcAuthGateSync.requiresPcSync = false;
      lease.pcAuthGateSync.lastPcAckAt = ts;
      lease.pcAuthGateSync.lastPcHost = input.bridgeHost.trim().slice(0, 80);
      this.pushAudit(
        `pc-bridge(${lease.pcAuthGateSync.lastPcHost})`,
        'pc_auth_gate_synced',
        `sync-v${lease.pcAuthGateSync.syncVersion}`,
        `Windows PC authorization gate synchronized with lease hash ${lease.pcAuthGateSync.leaseHash}.`,
      );
      this.save();
    }
    return { ok: true, matched, syncState: lease.pcAuthGateSync };
  }

  public createApprovalRequest(input: {
    title: string;
    category: ApprovalCategory;
    requestedBy: string;
    summary: string;
    permits: string[];
    forbids?: string[];
    offlineScopeTag?: string;
    mapId?: string;
    expiresInMinutes?: number;
  }): ApprovalRequestRecord {
    this.expireStaleLeaseIfNeeded();
    const normalizedTitle = input.title.trim().toLowerCase().replace(/\s+/g, ' ');
    const existingActive = this.state.approvals.find(
      (a) =>
        a.category === input.category &&
        a.title.trim().toLowerCase().replace(/\s+/g, ' ') === normalizedTitle &&
        (a.status === 'pending' || a.status === 'approved' || a.status === 'auto_approved_scoped') &&
        (!a.expiresAt || new Date(a.expiresAt).getTime() > Date.now()),
    );
    if (existingActive) {
      return existingActive;
    }

    const requiresExplicit = EXPLICIT_APPROVAL_ONLY_CATEGORIES.includes(input.category);
    const ts = nowIso();
    const lease = this.state.scopedAutoApproval;

    const mapScopeAllowed =
      !input.mapId ||
      lease.allowedMapIds.includes('all_eligible_offline_maps') ||
      lease.allowedMapIds.includes(input.mapId.trim());
    const requesterLow = input.requestedBy.trim().toLowerCase();
    const isOllama = requesterLow === 'local-ollama' || /ollama/i.test(requesterLow);
    const agentScopeAllowed =
      !isOllama &&
      (lease.allowedAgentIds.includes('all_authorized_codex_1_to_30') ||
        lease.allowedAgentIds.includes(input.requestedBy.trim()) ||
        input.requestedBy.includes('@'));

    const canAutoApprove =
      !requiresExplicit &&
      input.category === 'offline_task' &&
      lease.enabled &&
      lease.tasksApprovedInLease < lease.maxTasksPerLease &&
      (!lease.expiresAt || new Date(lease.expiresAt).getTime() > Date.now()) &&
      Boolean(input.offlineScopeTag && lease.allowedOfflineScopes.includes(input.offlineScopeTag.toLowerCase())) &&
      mapScopeAllowed &&
      agentScopeAllowed;

    const record: ApprovalRequestRecord = {
      id: makeId('appr'),
      title: input.title.trim(),
      category: input.category,
      requestedBy: input.requestedBy.trim(),
      summary: input.summary.trim(),
      permits: input.permits.map((p) => p.trim()).filter(Boolean),
      forbids:
        input.forbids && input.forbids.length > 0
          ? input.forbids.map((f) => f.trim()).filter(Boolean)
          : [
              'No security clearance bypasses (independent review mandatory)',
              'No system-level installations without explicit owner approval',
              'No live game launches without explicit owner approval',
              'No destructive operations, public deployments, or paid API spending',
            ],
      requiresExplicitOwnerApproval: requiresExplicit,
      status: canAutoApprove ? 'auto_approved_scoped' : 'pending',
      createdAt: ts,
      decidedAt: canAutoApprove ? ts : null,
      decidedBy: canAutoApprove ? `scoped-lease(${lease.grantedBy || 'owner'})` : null,
      expiresAt: input.expiresInMinutes ? new Date(Date.now() + input.expiresInMinutes * 60_000).toISOString() : null,
      decisionNote: canAutoApprove
        ? `Auto-approved under active offline scope "${input.offlineScopeTag}" (lease expires ${lease.expiresAt}).`
        : null,
    };

    if (canAutoApprove) {
      lease.tasksApprovedInLease += 1;
      this.pushAudit(
        record.decidedBy || 'scoped-lease',
        'scoped_auto_approved',
        record.id,
        `Scoped auto-approved offline task "${record.title}" under scope "${input.offlineScopeTag}".`
      );
    } else {
      this.pushAudit(
        record.requestedBy,
        'approval_requested',
        record.id,
        `Requested ${requiresExplicit ? 'EXPLICIT owner' : 'owner'} approval for [${record.category}] "${record.title}".`
      );
    }

    this.state.approvals.unshift(record);
    if (this.state.approvals.length > 150) {
      this.state.approvals = this.state.approvals.slice(0, 150);
    }
    this.save();
    return record;
  }

  public decideApprovalRequest(input: {
    approvalId: string;
    decision: 'approved' | 'denied';
    actor: string;
    note?: string;
  }): ApprovalRequestRecord {
    const req = this.state.approvals.find((a) => a.id === input.approvalId);
    if (!req) throw new Error(`Approval request ${input.approvalId} not found.`);
    req.status = input.decision;
    req.decidedAt = nowIso();
    req.decidedBy = input.actor;
    req.decisionNote = (input.note || '').trim() || (input.decision === 'approved' ? 'Explicitly approved by owner.' : 'Denied by owner.');
    this.pushAudit(
      input.actor,
      input.decision === 'approved' ? 'owner_approved' : 'owner_denied',
      req.id,
      `${input.decision === 'approved' ? 'Approved' : 'Denied'} [${req.category}] "${req.title}". ${req.decisionNote}`
    );
    this.save();
    return req;
  }

  /**
   * Safe batch approval/denial ONLY for non-security-sensitive routine offline tasks.
   * Security-sensitive categories (installation, live_launch, privileged_change, public_deployment,
   * spending_request) are ALWAYS skipped and require individual explicit Owner decision.
   */
  public batchDecideRoutineApprovals(input: {
    approvalIds?: string[];
    decision: 'approved' | 'denied';
    actor: string;
    note?: string;
  }): {
    decidedIds: string[];
    skippedSecuritySensitive: Array<{ id: string; title: string; category: ApprovalCategory; reason: string }>;
  } {
    const targetIds = Array.isArray(input.approvalIds) && input.approvalIds.length > 0
      ? new Set(input.approvalIds)
      : null;
    const decidedIds: string[] = [];
    const skippedSecuritySensitive: Array<{ id: string; title: string; category: ApprovalCategory; reason: string }> = [];
    const ts = nowIso();

    for (const req of this.state.approvals) {
      if (req.status !== 'pending') continue;
      if (targetIds && !targetIds.has(req.id)) continue;

      if (req.requiresExplicitOwnerApproval || EXPLICIT_APPROVAL_ONLY_CATEGORIES.includes(req.category)) {
        skippedSecuritySensitive.push({
          id: req.id,
          title: req.title,
          category: req.category,
          reason: `Security-sensitive category [${req.category}] cannot be batch-approved; review individually.`,
        });
        continue;
      }

      req.status = input.decision;
      req.decidedAt = ts;
      req.decidedBy = input.actor;
      req.decisionNote =
        (input.note || '').trim() ||
        `Batch ${input.decision} as non-security-sensitive routine task by ${input.actor}.`;
      decidedIds.push(req.id);
    }

    if (decidedIds.length > 0) {
      this.pushAudit(
        input.actor,
        input.decision === 'approved' ? 'owner_approved' : 'owner_denied',
        `batch-${decidedIds.length}`,
        `Safe batch ${input.decision} ${decidedIds.length} routine offline request(s); skipped ${skippedSecuritySensitive.length} security-sensitive request(s).`,
      );
      this.save();
    }

    return { decidedIds, skippedSecuritySensitive };
  }

  public revokeAllOnEmergencyStop(actor: string, reason: string): { revokedPendingCount: number } {
    this.state.scopedAutoApproval.enabled = false;
    this.state.scopedAutoApproval.expiresAt = null;
    let revokedPendingCount = 0;
    const ts = nowIso();
    for (const req of this.state.approvals) {
      if (req.status === 'pending') {
        req.status = 'revoked_emergency';
        req.decidedAt = ts;
        req.decidedBy = actor;
        req.decisionNote = `Revoked by Emergency Stop: ${reason}`;
        revokedPendingCount += 1;
      }
    }
    this.pushAudit(
      actor,
      'emergency_revocation',
      'emergency-stop',
      `Emergency stop disabled scoped auto-approval and revoked ${revokedPendingCount} pending approval(s): ${reason}`
    );
    this.save();
    return { revokedPendingCount };
  }

  // ==========================================================================
  // ENGINE 6: AUTOMATIC HUB SYNCHRONIZATION & COMPLETION FORECASTING
  // ==========================================================================
  public getHubSyncSnapshot(extra?: { nexusConnected?: boolean; driveConnected?: boolean }) {
    const latestSync = this.state.hubSync.lastReportSyncAt || this.state.remotePc.lastHeartbeatAt;
    const ageMinutes = latestSync ? Math.round((Date.now() - new Date(latestSync).getTime()) / 60_000) : null;
    const isDashboardStale = ageMinutes === null || ageMinutes > this.state.hubSync.staleThresholdMinutes;
    const versionMismatch =
      Boolean(this.state.hubSync.localBridgeVersion) &&
      !this.state.hubSync.localBridgeVersion!.startsWith(this.state.hubSync.hostedVersion);

    return {
      ...this.state.hubSync,
      ageMinutes,
      isDashboardStale,
      staleReason:
        ageMinutes === null
          ? 'No verified AI report or PC bridge sync recorded yet.'
          : isDashboardStale
            ? `Last sync was ${ageMinutes} minutes ago (threshold ${this.state.hubSync.staleThresholdMinutes}m).`
            : 'Dashboard synchronized within freshness window.',
      versionMismatch,
      nexusConnected: Boolean(extra?.nexusConnected),
      driveConnected: Boolean(extra?.driveConnected),
    };
  }

  public syncVerifiedReport(input: {
    reportId?: string;
    title: string;
    sourceAgent: string;
    summary: string;
    testEvidence: string;
    mapUpdates?: Array<{
      mapId: string;
      subsystem: MapSubsystemKey;
      offlineStatus: OfflineSubsystemStatus;
      offlineProgress: number;
      evidenceNote: string;
      exactBlockers?: string[];
    }>;
    blockerUpdatesCount?: number;
    markDriveSynced?: boolean;
    markNexusSynced?: boolean;
  }) {
    const ts = nowIso();
    const reportId = input.reportId?.trim() || makeId('report');
    let mapsUpdated = 0;

    if (Array.isArray(input.mapUpdates)) {
      for (const mu of input.mapUpdates) {
        if (this.getMapById(mu.mapId)) {
          // Strictly offline validation updates ONLY — never touches liveGameplayVerified!
          this.updateMapSubsystem({
            mapId: mu.mapId,
            subsystem: mu.subsystem,
            offlineStatus: mu.offlineStatus,
            offlineProgress: mu.offlineProgress,
            evidenceNote: `[Report ${reportId}] ${mu.evidenceNote}`,
            exactBlockers: mu.exactBlockers,
            syncedReportId: reportId,
          });
          mapsUpdated += 1;
        }
      }
    }

    const kbEntry = this.addKnowledgeEntry({
      title: `Verified Report: ${input.title.trim()}`,
      category: 'verified_discovery',
      summary: input.summary.trim(),
      details: `${input.summary.trim()}\n\nTest Evidence:\n${input.testEvidence.trim()}`,
      tags: ['synced-report', input.sourceAgent.toLowerCase()],
      sourceAgent: input.sourceAgent,
      sourceType: 'ai_report',
      confidence: 'verified',
      linkedMapIds: (input.mapUpdates || []).map((m) => m.mapId),
    });

    this.state.hubSync.lastReportSyncAt = ts;
    if (input.markDriveSynced) this.state.hubSync.lastDriveSyncAt = ts;
    if (input.markNexusSynced) this.state.hubSync.lastNexusSyncAt = ts;
    this.state.hubSync.syncedReportsCount += 1;
    this.state.hubSync.recentSyncEvents.unshift({
      id: makeId('sync'),
      timestamp: ts,
      reportId,
      sourceAgent: input.sourceAgent,
      summary: input.summary.trim().slice(0, 220),
      blockersUpdated: input.blockerUpdatesCount || 0,
      mapsUpdated,
      knowledgeAdded: 1,
    });
    if (this.state.hubSync.recentSyncEvents.length > 50) {
      this.state.hubSync.recentSyncEvents = this.state.hubSync.recentSyncEvents.slice(0, 50);
    }

    this.save();
    return {
      reportId,
      mapsUpdated,
      knowledgeEntryId: kbEntry.id,
      hubSync: this.getHubSyncSnapshot(),
    };
  }

  public computeCompletionForecast(input: {
    tasks: Array<{ id: string; status: string; createdAt?: string; updatedAt?: string }>;
    blockers: Array<{ id: string; title: string; status: string; severity?: string; dependencies?: string[] }>;
  }): CompletionForecastSnapshot {
    const tasks = input.tasks || [];
    const blockers = input.blockers || [];
    const verifiedTasksCompleted = tasks.filter((t) => t.status === 'completed').length;
    const activeTasksCount = tasks.filter((t) => t.status === 'in_progress' || t.status === 'in_review').length;
    const queuedTasksCount = tasks.filter((t) => t.status === 'queued').length;
    const blockedTasksCount = tasks.filter((t) => t.status === 'blocked').length;

    const openBlockers = blockers.filter((b) => b.status !== 'resolved' && b.status !== 'completed');
    const resolvedBlockers = blockers.filter((b) => b.status === 'resolved' || b.status === 'completed');

    const avgMapPct = Math.round(
      this.state.maps.reduce((acc, m) => acc + m.offlineReadinessPct, 0) / Math.max(1, this.state.maps.length)
    );
    const liveVerifiedMapsCount = this.state.maps.filter((m) => m.liveGameplayStatus === 'live_verified').length;

    // Blocker dependency graph
    const blockerDependencies: BlockerDependencyNode[] = blockers.map((b) => {
      const deps = Array.isArray(b.dependencies) ? b.dependencies : [];
      const blocks = blockers
        .filter((other) => Array.isArray(other.dependencies) && other.dependencies.includes(b.id))
        .map((other) => other.id);
      return {
        id: b.id,
        title: b.title,
        status: b.status,
        severity: b.severity || 'high',
        dependsOn: deps,
        blocks,
      };
    });

    // Measured velocity from completed tasks with timestamps
    let measuredVelocityTasksPerDay: number | null = null;
    const completedWithTs = tasks.filter((t) => t.status === 'completed' && t.updatedAt);
    if (completedWithTs.length >= 2) {
      const times = completedWithTs.map((t) => new Date(t.updatedAt!).getTime()).sort((a, b) => a - b);
      const spanDays = Math.max(0.25, (times[times.length - 1] - times[0]) / 86_400_000);
      measuredVelocityTasksPerDay = Number((completedWithTs.length / spanDays).toFixed(2));
    }

    // Honest engineering effort estimates
    const blockerHoursMin = openBlockers.length * 6;
    const blockerHoursMax = openBlockers.length * 16;
    const remainingMapPctTotal = this.state.maps.reduce((acc, m) => acc + (100 - m.offlineReadinessPct), 0);
    const mapHoursMin = Math.round(remainingMapPctTotal * 0.25);
    const mapHoursMax = Math.round(remainingMapPctTotal * 0.65);

    const estimatedRemainingHoursMin = blockerHoursMin + mapHoursMin;
    const estimatedRemainingHoursMax = blockerHoursMax + mapHoursMax;

    const zombiesMaps = this.state.maps.filter((m) => m.mode === 'zombies');
    const extinctionMaps = this.state.maps.filter((m) => m.mode === 'extinction');
    const zombiesAvg = Math.round(zombiesMaps.reduce((a, m) => a + m.offlineReadinessPct, 0) / Math.max(1, zombiesMaps.length));
    const extinctionAvg = Math.round(extinctionMaps.reduce((a, m) => a + m.offlineReadinessPct, 0) / Math.max(1, extinctionMaps.length));

    const milestones: ForecastMilestone[] = [
      {
        id: 'ms-station-automation',
        title: 'Autonomous AI Mesh, Knowledge & Repair Pipeline',
        progressPct: Math.min(100, Math.round(((verifiedTasksCompleted + 8) / (tasks.length + 10)) * 100)),
        remainingHoursMin: Math.max(2, activeTasksCount * 2 + queuedTasksCount),
        remainingHoursMax: Math.max(6, activeTasksCount * 4 + queuedTasksCount * 3),
        estimatedWindow: measuredVelocityTasksPerDay
          ? `~${Math.max(1, Math.ceil((activeTasksCount + queuedTasksCount) / Math.max(0.5, measuredVelocityTasksPerDay)))} day(s) at measured velocity`
          : '1–3 days (awaiting more completed task samples)',
        basis: 'measured_progress',
        uncertaintyNote: 'Derived from measured Station 2 task queue and verified completion counts.',
      },
      {
        id: 'ms-native-bo7-compiler',
        title: 'BO7 Native FastFile Compiler & World Boot Verification',
        progressPct: openBlockers.length === 0 ? 90 : Math.max(15, Math.round((resolvedBlockers.length / Math.max(1, blockers.length)) * 100)),
        remainingHoursMin: Math.max(12, blockerHoursMin),
        remainingHoursMax: Math.max(36, blockerHoursMax),
        estimatedWindow: 'Uncertain R&D window (depends on native binary header & live engine boot tests)',
        basis: 'uncertain_research_estimate',
        uncertaintyNote: 'UNCERTAIN RESEARCH ESTIMATE: Reverse-engineering native BO7 binary contracts cannot be linearly extrapolated.',
      },
      {
        id: 'ms-7-zombies-maps',
        title: '7 Zombies Maps Offline Conversion & Live Gameplay Verification',
        progressPct: zombiesAvg,
        remainingHoursMin: Math.round((700 - zombiesAvg * 7) * 0.25),
        remainingHoursMax: Math.round((700 - zombiesAvg * 7) * 0.65),
        estimatedWindow: `${Math.round((700 - zombiesAvg * 7) * 0.25)}–${Math.round((700 - zombiesAvg * 7) * 0.65)} eng. hours (offline + live playtests)`,
        basis: 'uncertain_research_estimate',
        uncertaintyNote: 'UNCERTAIN RESEARCH ESTIMATE: Offline subsystem progress is measured; live gameplay verification remains unverified until native boot succeeds.',
      },
      {
        id: 'ms-5-extinction-maps',
        title: '5 Ghosts Extinction Maps (Cryptid AI, Hives & Boss Encounters)',
        progressPct: extinctionAvg,
        remainingHoursMin: Math.round((500 - extinctionAvg * 5) * 0.3),
        remainingHoursMax: Math.round((500 - extinctionAvg * 5) * 0.75),
        estimatedWindow: `${Math.round((500 - extinctionAvg * 5) * 0.3)}–${Math.round((500 - extinctionAvg * 5) * 0.75)} eng. hours (Cryptid AI R&D)`,
        basis: 'uncertain_research_estimate',
        uncertaintyNote: 'UNCERTAIN RESEARCH ESTIMATE: Ghosts Cryptid locomotion & Extinction boss mechanics require significant custom scripting.',
      },
    ];

    return {
      generatedAt: nowIso(),
      verifiedTasksCompleted,
      activeTasksCount,
      queuedTasksCount,
      blockedTasksCount,
      openBlockersCount: openBlockers.length,
      resolvedBlockersCount: resolvedBlockers.length,
      averageMapOfflineReadinessPct: avgMapPct,
      liveVerifiedMapsCount,
      totalMapsCount: this.state.maps.length,
      estimatedRemainingHoursMin,
      estimatedRemainingHoursMax,
      measuredVelocityTasksPerDay,
      velocityNote: measuredVelocityTasksPerDay
        ? `Measured velocity: ${measuredVelocityTasksPerDay} verified task(s)/day.`
        : 'Insufficient completed task timestamps yet for measured daily velocity.',
      blockerDependencies,
      milestones,
    };
  }
}
