export type Priority = 'Critical' | 'High' | 'Medium';

export type BlockerStatus = 'Blocked' | 'In Progress' | 'In Review' | 'Cleared';

export type ReviewStatus = 'Pending Review' | 'Support Assigned' | 'Cleared' | 'Hold';

export type AgentAuthState = 'Verified' | 'Auth Expired' | 'Unverified';

export type WorkspaceView =
  | 'autonomous'
  | 'blockers'
  | 'patcher'
  | 'clearances'
  | 'compiler'
  | 'performance'
  | 'teams'
  | 'kronos';

export type DepartmentId =
  | 'feed'
  | 'chats'
  | 'agents'
  | 'games'
  | 'profile'
  | 'home'
  | 'milestone10'
  | 'ready_to_play'
  | 'playtest'
  | 'maps'
  | 'weapons'
  | 'characters'
  | 'extinction'
  | 'operations'
  | 'compiler'
  | 'performance'
  | 'ai'
  | 'research'
  | 'doctor'
  | 'remote'
  | 'downloads'
  | 'settings';

export interface BlockerSubtask {
  id: string;
  label: string;
  done: boolean;
}

export interface BlockerItem {
  rank: number;
  id: string;
  title: string;
  heldUp: string;
  priority: Priority;
  status: BlockerStatus;
  ownerTeam: string;
  unlocksIds: string[];
  summary: string;
  diskPaths: string[];
  subtasks: BlockerSubtask[];
  notes: string;
}

export interface CodexReviewCheck {
  id: string;
  label: string;
  checked: boolean;
  preparedBy?: string;
  evidenceRef?: string;
  verifiedAt?: string | null;
}

export interface Codex5SignatureRecord {
  signer: 'Codex 5';
  signatureHash: string;
  signedBuildHash: string;
  signedAt: string;
  revokedAt?: string | null;
}

export interface CodexReviewItem {
  id: string;
  title: string;
  unlocks: string;
  linkedBlockerId: string;
  priorityOrder?: number;
  status: ReviewStatus;
  supportAgent: string;
  buildArtifactHash?: string;
  codex5NotificationPending?: boolean;
  codex5Signature?: Codex5SignatureRecord | null;
  independentChecks: CodexReviewCheck[];
}

export interface OperatorGateItem {
  id: string;
  order: number;
  title: string;
  description: string;
  linkedBlockerIds: string[];
  preFlightItems: string[];
  authorized: boolean;
  authorizedAt: string | null;
  scope?: string;
  nexusPermission?: string;
  approvedBuildHash?: string | null;
  expiresAt?: string | null;
  revokedAt?: string | null;
}

export interface MapAssetGate {
  id: string;
  assetType: string;
  structuralCoverage: boolean;
  newMapGatePassed: boolean;
  unresolvedContracts: number;
  notes: string;
}

export interface NavmeshSection {
  id: string;
  label: string;
  offsetHex: string;
  bytes: number;
  entryCount: string;
  description: string;
}

export interface TechsetEntry {
  game: 'cod25' | 'cod26' | 'sp26';
  mode: 'Zombies' | 'Multiplayer' | 'Global / Core' | 'Campaign';
  file: string;
  hasFpPair: boolean;
  hasEntities: boolean;
  note?: string;
}

export interface OptimizationLever {
  id: string;
  name: string;
  category: 'Geometry' | 'Draw Calls' | 'Memory' | 'Simulation';
  enabled: boolean;
  intensity: number; // 0..100 when enabled
  description: string;
  maxFpsGain: number;
  maxLowFpsGain: number;
  triangleReductionPct: number;
  surfaceReductionPct: number;
  zoneReduction: number;
  memoryReductionGb: number;
}

export interface TeamAssignment {
  id: string;
  team: string;
  assignment: string;
  blockerIds: string[];
  lead: string;
  readyToDispatch: boolean;
}

export interface AgentRosterEntry {
  id: string;
  name: string;
  group: 'Core Lead' | 'Codex Pool' | 'Specialist';
  team: string;
  authState: AgentAuthState;
  nexusVerified: boolean;
  lastHeartbeat: string;
}

export interface Station2Capability {
  id: string;
  label: string;
  detail: string;
  ready: boolean;
}

export interface RuleOption {
  label: string;
  value: number;
}

export interface BlackwingRuleRow {
  label: string;
  dvar: string;
  desc: string;
  whenItCounts: string;
  opts: RuleOption[];
}

export interface KronosGotcha {
  id: string;
  title: string;
  symptom: string;
  fix: string;
  sourceDoc: string;
}

export interface DepotManifestEntry {
  pack: 'Zombies' | 'Multiplayer' | 'Campaign' | 'Warzone';
  depotId: string;
  manifestId: string;
  installedLocally: boolean;
}

export interface WorkspaceState {
  blockers: BlockerItem[];
  codexReviews: CodexReviewItem[];
  operatorGates: OperatorGateItem[];
  mapAssetGates: MapAssetGate[];
  optimizationLevers: OptimizationLever[];
  agents: AgentRosterEntry[];
  station2Capabilities: Station2Capability[];
  ruleSelections: Record<string, number>;
}
