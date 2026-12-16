import type {
  AgentRosterEntry,
  BlockerItem,
  CodexReviewItem,
  MapAssetGate,
  OperatorGateItem,
  OptimizationLever,
  Station2Capability,
  TeamAssignment,
  WorkspaceState,
} from '../types/blackwing.ts';

export const COMPILER_REPORT_STATS = {
  stockRoundtrips: 147878,
  assetTypesCovered: 143,
  mapAssetTypesCovered: 14,
  mapAssetTypesPassingNewMapGate: 5,
  unresolvedFormatContracts: 18,
  frameworkVersion: '0.3.3',
  passingTests: 172,
  krakenCompression: 'Operational',
  fastfileManifest: 'Developed (awaiting codec review)',
};

export const FPS_BASELINE = {
  avgFps: 46.5,
  onePercentLowFps: 26.6,
  customMapTriangles: 1800000,
  surfaces: 3248,
  residentZones: 7,
  zoneMemoryGb: 2.7,
  targets: {
    minimum: 60,
    preferredMin: 90,
    preferredMax: 120,
    stretch: 144,
  },
};

export const INITIAL_BLOCKERS: BlockerItem[] = [
  {
    rank: 1,
    id: 'blk-01-native-world',
    title: 'Native BO7 world serialization',
    heldUp: 'Independent maps without Ashes underneath',
    priority: 'Critical',
    status: 'In Progress',
    ownerTeam: 'Compiler team',
    unlocksIds: ['blk-03-compiler-integration', 'blk-05-havok-physics', 'blk-06-navmesh', 'blk-10-materials'],
    summary:
      'Reading and reconstructing existing BO7 stock assets (147,878 roundtrips across 143 asset types) is solved, but creating standalone native BO7 worlds requires clearing 18 unresolved format-contract blockers across the 9 remaining map asset types.',
    diskPaths: [
      'C:\\BO7 Kronos\\cod25\\kronos\\mods\\blackwing_station\\lua\\zm_blackwing_station_post.lua',
      'C:\\BO7 Kronos\\cod25\\techsets_zm_sat_firefly.ff',
    ],
    subtasks: [
      { id: 's1-1', label: 'Close remaining 18 native format-contract mismatches from Muse report', done: false },
      { id: 's1-2', label: 'Promote 9 remaining map asset types through strict new-map gate', done: false },
      { id: 's1-3', label: 'Validate standalone zone boot without zm_sat_firefly host fallback', done: false },
    ],
    notes: '5 of 14 map asset types currently pass the stricter new-map gate. Framework 0.3.3 has 172 passing tests.',
  },
  {
    rank: 2,
    id: 'blk-02-codex5-clearance',
    title: 'Codex 5 security clearance',
    heldUp: 'Ghosts Point of Contact (6/8 gate) and external tool integration',
    priority: 'Critical',
    status: 'In Review',
    ownerTeam: 'Codex 5',
    unlocksIds: ['blk-03-compiler-integration', 'blk-04-nexus-auth', 'blk-07-live-gameplay'],
    summary:
      'Ghosts Point of Contact sits at 6/8 clearance gate; five staged changes (GrayWolf, Rev75, Compiler CP2/CP3, Manifest codec, Writer fixes) remain queued behind Codex 5 independent security verification.',
    diskPaths: [
      'C:\\BO7 Kronos\\cod25\\kronos\\settings.json',
      'C:\\BO7 Kronos\\cod25\\poi_reg.log',
    ],
    subtasks: [
      { id: 's2-1', label: 'Assign verified review-support agents for pre-audit diffs (no bypass)', done: false },
      { id: 's2-2', label: 'Clear GrayWolf (PoC 6/8 gate) + Rev75 gateway security reviews first', done: false },
      { id: 's2-3', label: 'Sign off Compiler CP2/CP3, Manifest codec, and Writer packaging fixes', done: false },
    ],
    notes: 'Point of Contact is at 6/8 clearance gate. Support agents prepare verification artifacts; Codex 5 retains independent sign-off.',
  },
  {
    rank: 3,
    id: 'blk-03-compiler-integration',
    title: 'Compiler integration and canonical version',
    heldUp: 'Automatic map conversion',
    priority: 'Critical',
    status: 'Blocked',
    ownerTeam: 'Integration team',
    unlocksIds: ['blk-07-live-gameplay', 'blk-09-mustafar-crash'],
    summary:
      'Staged compiler improvements (CP2/CP3), changed asset-list manifest codec, and packaging writer fixes need to merge into a single canonical release branch.',
    diskPaths: [
      'C:\\BO7 Kronos\\cod25\\kronos\\tools\\acts.exe',
      'C:\\BO7 Kronos\\cod25\\kronos\\mods\\blackwing_menu\\scripts\\zm_blackwing_menu.gsc',
    ],
    subtasks: [
      { id: 's3-1', label: 'Lock canonical compiler release tag after CP2/CP3 & Writer clearance', done: false },
      { id: 's3-2', label: 'Wire Kraken compression + Fastfile manifest builder into single CLI run', done: false },
      { id: 's3-3', label: 'Ensure scripts\\compiled\\ stays empty so Kronos hashes .gscc natively', done: true },
    ],
    notes: 'Wait on Codex 5 CP2/CP3, Manifest codec, and Writer reviews before tagging canonical candidate.',
  },
  {
    rank: 4,
    id: 'blk-04-nexus-auth',
    title: 'Nexus authentication',
    heldUp: 'Direct AI collaboration and remote control',
    priority: 'Critical',
    status: 'Blocked',
    ownerTeam: 'Station 2 team',
    unlocksIds: ['blk-11-agent-provisioning', 'blk-12-google-ai-bridge'],
    summary:
      'Muse cannot independently verify identities or send assignments directly across Nexus for the 38 rostered agents (including Gemini), forcing manual copy-paste dispatch.',
    diskPaths: ['C:\\BO7 Kronos\\KronosLauncher.exe'],
    subtasks: [
      { id: 's4-1', label: 'Renew expired agent auth tokens and issue missing identities (Operator)', done: false },
      { id: 's4-2', label: 'Approve Rev75 security-reviewed ChatGPT & Muse live gateway', done: false },
      { id: 's4-3', label: 'Verify end-to-end authenticated ping and session recovery in Station 2', done: false },
    ],
    notes: 'Biggest automation blocker. Fixing Nexus unlocks autonomous redistribution across existing 37 agents.',
  },
  {
    rank: 5,
    id: 'blk-05-havok-physics',
    title: 'Havok physics and collision',
    heldUp: 'Accurate floors, walls, stairs and physics',
    priority: 'Critical',
    status: 'In Progress',
    ownerTeam: 'Muse',
    unlocksIds: ['blk-06-navmesh', 'blk-07-live-gameplay'],
    summary:
      'Missing or malformed collision tiles cause hard 0xc0000005 engine crashes (confirmed on zm_sat_scarab: "collision: 4 tiles were missing from built worlds").',
    diskPaths: [
      'C:\\BO7 Kronos\\cod25\\poi_reg.log',
      'C:\\BO7 Kronos\\cod25\\techsets_zm_sat_scarab.ff',
    ],
    subtasks: [
      { id: 's5-1', label: 'Verify Havok static collision tile serialization against zm_sat_firefly', done: false },
      { id: 's5-2', label: 'Eliminate missing collision tile null dereference (0xc0000005)', done: false },
      { id: 's5-3', label: 'Validate walkable stairs, walls, and clip brushes in custom build', done: false },
    ],
    notes: 'zm_sat_firefly boots cleanly; zm_sat_scarab in zm_guided confirmed exact missing-tile failure signature.',
  },
  {
    rank: 6,
    id: 'blk-06-navmesh',
    title: 'Navigation mesh conversion',
    heldUp: 'Zombies moving correctly throughout maps',
    priority: 'High',
    status: 'In Progress',
    ownerTeam: 'Muse',
    unlocksIds: ['blk-07-live-gameplay'],
    summary:
      'Binary navmesh dump (scr_parts, 1,443,280 bytes, 4 tile buffers, 55 e2 clusters, 54 e4 records, 501 e5 entries) must serialize cleanly from converted map geometry.',
    diskPaths: ['public\\assets\\aistudio\\scr_parts_cc1ee857.txt'],
    subtasks: [
      { id: 's6-1', label: 'Map 4 primary navmesh tile buffers (547KB / 542KB / 101KB / 161KB)', done: true },
      { id: 's6-2', label: 'Decode f38748a0_e2/e4/e5 adjacency & traversal link arrays', done: false },
      { id: 's6-3', label: 'Verify zombie pathfinding and 18-bot navigation across doorways', done: false },
    ],
    notes: 'Attached scr_parts binary dump provides exact offsets and array counts for BO7 navmesh validation.',
  },
  {
    rank: 7,
    id: 'blk-07-live-gameplay',
    title: 'Live gameplay verification',
    heldUp: 'Confirming staged maps actually work',
    priority: 'High',
    status: 'Blocked',
    ownerTeam: 'Integration team',
    unlocksIds: [],
    summary:
      'Staged mods (F7 Blackwing Menu, F5 Rules rows merge, Outbreak/Mustafar/Harvest Feast Survival tiles) need verified candidate installation and live playtest in BO7 Kronos.',
    diskPaths: [
      'C:\\BO7 Kronos\\cod25\\kronos\\mods\\blackwing_menu\\lua\\blackwing_menu_post.lua',
      'C:\\BO7 Kronos\\cod25\\kronos\\mods\\blackwing_station\\lua\\zm_blackwing_station_post.lua',
    ],
    subtasks: [
      { id: 's7-1', label: 'Merge 7 Blackwing RULES rows (bw_rule_*) into F7 menu cleanly', done: false },
      { id: 's7-2', label: 'Authorize candidate install and launch Blackwing Station: Outbreak', done: false },
      { id: 's7-3', label: 'Inspect C:\\BO7 Kronos\\cod25\\poi_reg.log for zero linker/script errors', done: false },
    ],
    notes: 'Requires personal operator authorization for candidate installation and live gameplay test.',
  },
  {
    rank: 8,
    id: 'blk-08-fps-perf',
    title: 'Performance optimization',
    heldUp: 'Achieving consistent 60+ FPS',
    priority: 'High',
    status: 'In Progress',
    ownerTeam: 'Performance team',
    unlocksIds: ['blk-07-live-gameplay'],
    summary:
      'Stock host baseline measured 46.5 avg FPS and 26.6 1% low FPS under ~1.8M custom triangles, 3,248 surfaces, 7 resident zones, and ~2.7 GB zone memory.',
    diskPaths: ['C:\\BO7 Kronos\\cod25\\poi_reg.log'],
    subtasks: [
      { id: 's8-1', label: 'Build reusable LOD generation pipeline to cut active triangle count', done: false },
      { id: 's8-2', label: 'Reduce 3,248 draw surfaces via material deduplication and batching', done: false },
      { id: 's8-3', label: 'Enable zone asset streaming and trim zombie AI tick overhead', done: false },
    ],
    notes: 'Targets: 60+ FPS minimum, 90–120 FPS preferred, 144 FPS stretch.',
  },
  {
    rank: 9,
    id: 'blk-09-mustafar-crash',
    title: 'Mustafar BO3 loading crash',
    heldUp: 'Community-requested map repair',
    priority: 'High',
    status: 'In Progress',
    ownerTeam: 'Kilo',
    unlocksIds: ['blk-07-live-gameplay'],
    summary:
      'Community-requested zm_battlefront_mustafar build hits a loading crash; isolate BO3 linker/zone overflow and validate BO7 Mustafar Survival playlist rows (1000000304..307, 322..323).',
    diskPaths: [
      'D:\\SteamLibrary\\steamapps\\common\\Call of Duty Black Ops III 455130\\usermaps\\zm_battlefront_mustafar',
      'C:\\BO7 Kronos\\cod25\\kronos\\mods\\mustafar_survival\\lua\\zm_mustafar_survival_post.lua',
    ],
    subtasks: [
      { id: 's9-1', label: 'Capture Mustafar load-stage crash dump and missing asset reference', done: false },
      { id: 's9-2', label: 'Verify Mustafar Survival rows 1000000304..307 & 322..323 in Kronos', done: false },
      { id: 's9-3', label: 'Pair with Ghosts Point of Contact extraction once GrayWolf clears', done: false },
    ],
    notes: 'Assigned to Kilo alongside Ghosts Point of Contact gameplay lane.',
  },
  {
    rank: 10,
    id: 'blk-10-materials',
    title: 'Material and lighting conversion',
    heldUp: 'Original map appearance and visual quality',
    priority: 'High',
    status: 'Blocked',
    ownerTeam: 'Muse',
    unlocksIds: ['blk-08-fps-perf'],
    summary:
      'Translate BO3/T7 shaders, lightmaps, and surface materials cleanly to cod25 IW9/T11 techset pairs (techsets_ingame_zm.ff / techsets_zm_sat_*.ff) while deduplicating redundant slots.',
    diskPaths: [
      'C:\\BO7 Kronos\\cod25\\techsets_ingame_zm.ff',
      'C:\\BO7 Kronos\\cod25\\techsets_zm_sat_firefly.ff',
    ],
    subtasks: [
      { id: 's10-1', label: 'Map BO3 techset shaders to valid cod25 techsets_ingame_zm bindings', done: false },
      { id: 's10-2', label: 'Deduplicate materials across 3,248 surfaces to lower draw calls', done: false },
      { id: 's10-3', label: 'Preserve skybox and probe lighting parity on Mustafar & Outbreak', done: false },
    ],
    notes: 'Attached techsets manifest enumerates every valid cod25 .ff/.fp shader pair.',
  },
  {
    rank: 11,
    id: 'blk-11-agent-provisioning',
    title: 'Agent provisioning',
    heldUp: 'Verifying all 30 Codex agents can communicate',
    priority: 'High',
    status: 'Blocked',
    ownerTeam: 'Anti',
    unlocksIds: ['blk-12-google-ai-bridge'],
    summary:
      '38 total rostered agents reported (7 Core/Specialists + 30 Codex workers + Gemini Permanent Dev Agent), but active authenticated Nexus count remains unverified from Muse.',
    diskPaths: ['C:\\Users\\Matth\\.gemini\\antigravity\\brain\\0b6d6563-9517-462a-8704-c848eb566c2b'],
    subtasks: [
      { id: 's11-1', label: 'Audit live heartbeat and identity signature for all 30 Codex agents + Gemini', done: false },
      { id: 's11-2', label: 'Remove dead/stale worker handles from automatic redistribution pool', done: false },
      { id: 's11-3', label: 'Confirm shared file read/write scope across verified workers', done: false },
    ],
    notes: 'Concentrate existing 38 agents on clearing top blockers rather than expanding the 20,000-hour backlog.',
  },
  {
    rank: 12,
    id: 'blk-12-google-ai-bridge',
    title: 'Google AI and universal file bridge',
    heldUp: 'Additional free development capacity',
    priority: 'Medium',
    status: 'In Progress',
    ownerTeam: 'Station 2 team',
    unlocksIds: [],
    summary:
      'Gemini permanent dev adapter, smart $0 free-tier model switcher, and 1-click Code Patcher are staged; awaiting Anti confirmation of Station 2 Tool Bridge routes and multi-drive roots.',
    diskPaths: ['C:\\BO7 Kronos\\integrations\\blackwing-blocker-command-center\\'],
    subtasks: [
      { id: 's12-1', label: 'Confirm C:/D:/E:/F:/Google Drive approved roots in gemini_agent.policy.json', done: false },
      { id: 's12-2', label: 'Wire Gemini worker adapter into Station 2 task redistribution queue', done: false },
      { id: 's12-3', label: 'Enable mobile 1-click file upload & unified diff patcher ($0 spend)', done: true },
    ],
    notes: 'Smart free-tier rotation (Gemini + Gemma, paid fallback disabled) ready for $0 continuous patching.',
  },
];

export const INITIAL_CODEX_REVIEWS: CodexReviewItem[] = [
  {
    id: 'rev-graywolf',
    title: 'GrayWolf clearance',
    unlocks: 'Ghosts Point of Contact extraction',
    linkedBlockerId: 'blk-02-codex5-clearance',
    status: 'Pending Review',
    supportAgent: 'Unassigned',
    independentChecks: [
      { id: 'gw-1', label: 'Verify extracted binary boundary & read-only filesystem scope', checked: false },
      { id: 'gw-2', label: 'Confirm zero unapproved network or process injection hooks', checked: false },
      { id: 'gw-3', label: 'Codex 5 independent clearance signature recorded', checked: false },
    ],
  },
  {
    id: 'rev-rev75',
    title: 'Rev75 security review',
    unlocks: 'Live ChatGPT and Muse gateway',
    linkedBlockerId: 'blk-04-nexus-auth',
    status: 'Pending Review',
    supportAgent: 'Unassigned',
    independentChecks: [
      { id: 'r75-1', label: 'Audit gateway auth token validation and session expiry enforcement', checked: false },
      { id: 'r75-2', label: 'Confirm allowlisted tool endpoints & prompt-injection guardrails', checked: false },
      { id: 'r75-3', label: 'Codex 5 independent clearance signature recorded', checked: false },
    ],
  },
  {
    id: 'rev-cp2-cp3',
    title: 'Compiler CP2/CP3 reviews',
    unlocks: 'Integration of staged compiler improvements',
    linkedBlockerId: 'blk-03-compiler-integration',
    status: 'Pending Review',
    supportAgent: 'Unassigned',
    independentChecks: [
      { id: 'cp-1', label: 'Confirm all 172 Blackwing 0.3.3 unit/roundtrip tests remain green', checked: true },
      { id: 'cp-2', label: 'Audit CP2/CP3 serializer memory safety & deterministic outputs', checked: false },
      { id: 'cp-3', label: 'Codex 5 independent clearance signature recorded', checked: false },
    ],
  },
  {
    id: 'rev-manifest-codec',
    title: 'Manifest codec review',
    unlocks: 'Approved use of changed asset-list construction',
    linkedBlockerId: 'blk-01-native-world',
    status: 'Pending Review',
    supportAgent: 'Unassigned',
    independentChecks: [
      { id: 'mc-1', label: 'Validate Fastfile asset-list ordering against cod25 stock manifests', checked: false },
      { id: 'mc-2', label: 'Verify Kraken stream header & checksum integrity on roundtrip', checked: true },
      { id: 'mc-3', label: 'Codex 5 independent clearance signature recorded', checked: false },
    ],
  },
  {
    id: 'rev-writer',
    title: 'Writer review',
    unlocks: 'Deployment of staged packaging fixes',
    linkedBlockerId: 'blk-03-compiler-integration',
    status: 'Pending Review',
    supportAgent: 'Unassigned',
    independentChecks: [
      { id: 'wr-1', label: 'Confirm atomic output writes with zero partial .ff corruption', checked: false },
      { id: 'wr-2', label: 'Verify packaging path isolation (never modifies stock Kronos core)', checked: false },
      { id: 'wr-3', label: 'Codex 5 independent clearance signature recorded', checked: false },
    ],
  },
];

export const INITIAL_OPERATOR_GATES: OperatorGateItem[] = [
  {
    id: 'op-1-auth',
    order: 1,
    title: 'Renew expired agent authentication and provision missing identities',
    description:
      'Refresh expired credentials and register missing identity keys so Muse and Anti can authenticate all 37 rostered agents over Nexus.',
    linkedBlockerIds: ['blk-04-nexus-auth', 'blk-11-agent-provisioning'],
    preFlightItems: [
      'Confirm list of expired vs unprovisioned Codex agent identities',
      'Issue fresh Nexus credentials with least-privilege workspace scope',
    ],
    authorized: false,
    authorizedAt: null,
  },
  {
    id: 'op-2-gateway',
    order: 2,
    title: 'Approve security-reviewed gateway changes',
    description:
      'Grant final operator approval to deploy Rev75 live ChatGPT and Muse gateway once Codex 5 clears its independent security review.',
    linkedBlockerIds: ['blk-02-codex5-clearance', 'blk-04-nexus-auth'],
    preFlightItems: [
      'Confirm Rev75 security review status is Cleared by Codex 5',
      'Verify rollback switch and session recovery behavior',
    ],
    authorized: false,
    authorizedAt: null,
  },
  {
    id: 'op-3-install',
    order: 3,
    title: 'Authorize verified candidate installations',
    description:
      'Approve staging of cleared compiler candidates, Mustafar fixes, and merged F7 Blackwing Menu builds into C:\\BO7 Kronos\\cod25\\kronos\\mods\\.',
    linkedBlockerIds: ['blk-03-compiler-integration', 'blk-07-live-gameplay'],
    preFlightItems: [
      'Confirm Compiler CP2/CP3 and Writer reviews are Cleared',
      'Verify scripts\\compiled\\ is clean before Kronos launch',
    ],
    authorized: false,
    authorizedAt: null,
  },
  {
    id: 'op-4-playtest',
    order: 4,
    title: 'Perform or authorize live gameplay tests',
    description:
      'Launch Blackwing Station: Outbreak, Mustafar Survival, and F7 Menu in BO7 Kronos to verify collision, navmesh pathing, FPS target, and poi_reg.log cleanliness.',
    linkedBlockerIds: ['blk-07-live-gameplay', 'blk-08-fps-perf', 'blk-09-mustafar-crash'],
    preFlightItems: [
      'Confirm candidate build deployed and Randgrid service ready',
      'Check poi_reg.log and record average + 1% low FPS after match',
    ],
    authorized: false,
    authorizedAt: null,
  },
];

export const INITIAL_MAP_ASSET_GATES: MapAssetGate[] = [
  { id: 'ma-01', assetType: 'fastfile_manifest', structuralCoverage: true, newMapGatePassed: true, unresolvedContracts: 0, notes: 'Asset-list construction developed; pending Manifest codec review.' },
  { id: 'ma-02', assetType: 'kraken_stream_chunk', structuralCoverage: true, newMapGatePassed: true, unresolvedContracts: 0, notes: 'Kraken compression working and roundtrip verified.' },
  { id: 'ma-03', assetType: 'xmodel_static', structuralCoverage: true, newMapGatePassed: true, unresolvedContracts: 0, notes: 'Passes new-map gate; LOD pipeline needed for 60+ FPS.' },
  { id: 'ma-04', assetType: 'gsc_script_bundle', structuralCoverage: true, newMapGatePassed: true, unresolvedContracts: 0, notes: 'Native Kronos compilation on launch via acts.exe.' },
  { id: 'ma-05', assetType: 'lui_menu_table', structuralCoverage: true, newMapGatePassed: true, unresolvedContracts: 0, notes: 'Playlist rows 1000000300..343 verified in Zombies > Survival.' },
  { id: 'ma-06', assetType: 'gfx_world_bsp', structuralCoverage: true, newMapGatePassed: false, unresolvedContracts: 4, notes: 'Primary blocker for standalone world without Ashes underneath.' },
  { id: 'ma-07', assetType: 'havok_collision_tile', structuralCoverage: true, newMapGatePassed: false, unresolvedContracts: 3, notes: 'Missing tiles trigger 0xc0000005 crash (zm_sat_scarab pattern).' },
  { id: 'ma-08', assetType: 'navmesh', structuralCoverage: true, newMapGatePassed: false, unresolvedContracts: 3, notes: 'scr_parts 192B header roundtripped bit-for-bit; Giant v7 (9 pts) & Kino (11 pts) unreachable repair staged.' },
  { id: 'ma-09', assetType: 'material_techset_binding', structuralCoverage: true, newMapGatePassed: false, unresolvedContracts: 2, notes: 'Bind BO3 shaders cleanly to cod25 techsets_ingame_zm.ff.' },
  { id: 'ma-10', assetType: 'lightgrid_and_probes', structuralCoverage: true, newMapGatePassed: false, unresolvedContracts: 2, notes: 'Original map lighting fidelity and skybox transitions.' },
  { id: 'ma-11', assetType: 'map_ents_spawners', structuralCoverage: true, newMapGatePassed: false, unresolvedContracts: 1, notes: 'Zombie spawners, perk machines, and 18-bot nodes.' },
  { id: 'ma-12', assetType: 'zone_streaming_table', structuralCoverage: true, newMapGatePassed: false, unresolvedContracts: 1, notes: 'Required to drop resident zones from 7 and memory below 2.7 GB.' },
  { id: 'ma-13', assetType: 'fx_and_audio_zone', structuralCoverage: true, newMapGatePassed: false, unresolvedContracts: 1, notes: 'Ambient cues and weapon/perk sound aliases.' },
  { id: 'ma-14', assetType: 'clipmap_phys_world', structuralCoverage: true, newMapGatePassed: false, unresolvedContracts: 1, notes: 'Player clip volumes, mantles, and stair step heights.' },
];

export const INITIAL_OPTIMIZATION_LEVERS: OptimizationLever[] = [
  {
    id: 'opt-lod',
    name: 'Reusable LOD generation',
    category: 'Geometry',
    enabled: false,
    intensity: 80,
    description: 'Generate distance-based LOD0–LOD3 chains for custom world props and ported geometry to cut active triangle throughput from ~1.8M.',
    maxFpsGain: 28,
    maxLowFpsGain: 18,
    triangleReductionPct: 52,
    surfaceReductionPct: 12,
    zoneReduction: 0,
    memoryReductionGb: 0.25,
  },
  {
    id: 'opt-drawcalls',
    name: 'Draw call batching & surface merge',
    category: 'Draw Calls',
    enabled: false,
    intensity: 80,
    description: 'Consolidate static meshes sharing techsets to slash 3,248 draw surfaces and relieve main render-thread submission stalls.',
    maxFpsGain: 24,
    maxLowFpsGain: 20,
    triangleReductionPct: 8,
    surfaceReductionPct: 48,
    zoneReduction: 0,
    memoryReductionGb: 0.15,
  },
  {
    id: 'opt-streaming',
    name: 'Zone asset streaming',
    category: 'Memory',
    enabled: false,
    intensity: 80,
    description: 'Stream inactive map sectors dynamically instead of holding all 7 zones (~2.7 GB) resident simultaneously.',
    maxFpsGain: 18,
    maxLowFpsGain: 19,
    triangleReductionPct: 18,
    surfaceReductionPct: 18,
    zoneReduction: 4,
    memoryReductionGb: 1.15,
  },
  {
    id: 'opt-mat-dedup',
    name: 'Material deduplication',
    category: 'Draw Calls',
    enabled: false,
    intensity: 80,
    description: 'Deduplicate redundant converted materials and texture bindings against cod25 techsets_ingame_zm.ff.',
    maxFpsGain: 15,
    maxLowFpsGain: 12,
    triangleReductionPct: 0,
    surfaceReductionPct: 24,
    zoneReduction: 1,
    memoryReductionGb: 0.5,
  },
  {
    id: 'opt-zombie-ai',
    name: 'Zombie AI & GSC tick optimization',
    category: 'Simulation',
    enabled: false,
    intensity: 80,
    description: 'Stagger zombie pathing updates and move heavy loop state off high-frequency waits to lift 1% low frametimes.',
    maxFpsGain: 17,
    maxLowFpsGain: 24,
    triangleReductionPct: 0,
    surfaceReductionPct: 0,
    zoneReduction: 0,
    memoryReductionGb: 0.05,
  },
];

export const TEAM_ASSIGNMENTS: TeamAssignment[] = [
  {
    id: 'team-anti',
    team: 'Anti',
    lead: 'Anti (Coordinator)',
    assignment: 'Remove coordination and integration bottlenecks',
    blockerIds: ['blk-11-agent-provisioning', 'blk-03-compiler-integration'],
    readyToDispatch: true,
  },
  {
    id: 'team-codex5',
    team: 'Codex 5',
    lead: 'Codex 5 (Security)',
    assignment: 'Complete outstanding clearance reviews',
    blockerIds: ['blk-02-codex5-clearance'],
    readyToDispatch: true,
  },
  {
    id: 'team-muse',
    team: 'Muse',
    lead: 'Muse (Formats & Assets)',
    assignment: 'Native format contracts and asset conversion',
    blockerIds: ['blk-05-havok-physics', 'blk-06-navmesh', 'blk-10-materials'],
    readyToDispatch: true,
  },
  {
    id: 'team-compiler',
    team: 'Compiler team',
    lead: 'Compiler Lead',
    assignment: 'Independent native world construction',
    blockerIds: ['blk-01-native-world'],
    readyToDispatch: true,
  },
  {
    id: 'team-kilo',
    team: 'Kilo',
    lead: 'Kilo (Gameplay)',
    assignment: 'Ghosts and Mustafar gameplay',
    blockerIds: ['blk-09-mustafar-crash'],
    readyToDispatch: true,
  },
  {
    id: 'team-perf',
    team: 'Performance team',
    lead: 'Perf Lead',
    assignment: 'FPS and resource optimization',
    blockerIds: ['blk-08-fps-perf'],
    readyToDispatch: true,
  },
  {
    id: 'team-integration',
    team: 'Integration team',
    lead: 'Integration Lead',
    assignment: 'Turn staged work into testable candidates',
    blockerIds: ['blk-03-compiler-integration', 'blk-07-live-gameplay'],
    readyToDispatch: true,
  },
  {
    id: 'team-station2',
    team: 'Station 2 team',
    lead: 'Station 2 Lead',
    assignment: 'Authentication, file bridge and Gemini integration',
    blockerIds: ['blk-04-nexus-auth', 'blk-12-google-ai-bridge'],
    readyToDispatch: true,
  },
];

function buildInitialAgents(): AgentRosterEntry[] {
  const core: AgentRosterEntry[] = [
    { id: 'ag-anti', name: 'Anti', group: 'Core Lead', team: 'Anti', authState: 'Verified', nexusVerified: true, lastHeartbeat: 'Reported via handoff' },
    { id: 'ag-muse', name: 'Muse', group: 'Core Lead', team: 'Muse', authState: 'Verified', nexusVerified: true, lastHeartbeat: 'Reported via format audit' },
    { id: 'ag-codex5', name: 'Codex 5', group: 'Core Lead', team: 'Codex 5', authState: 'Verified', nexusVerified: true, lastHeartbeat: 'Review queue active' },
    { id: 'ag-kilo', name: 'Kilo', group: 'Core Lead', team: 'Kilo', authState: 'Auth Expired', nexusVerified: false, lastHeartbeat: 'Needs Nexus re-auth' },
    { id: 'ag-compiler-lead', name: 'Compiler Lead', group: 'Specialist', team: 'Compiler team', authState: 'Verified', nexusVerified: false, lastHeartbeat: 'Unverified on Nexus' },
    { id: 'ag-perf-lead', name: 'Performance Lead', group: 'Specialist', team: 'Performance team', authState: 'Auth Expired', nexusVerified: false, lastHeartbeat: 'Needs token renewal' },
    { id: 'ag-station2-lead', name: 'Station 2 Lead', group: 'Specialist', team: 'Station 2 team', authState: 'Verified', nexusVerified: false, lastHeartbeat: 'Awaiting Rev75 gateway' },
    { id: 'ag-gemini', name: 'Gemini (Blocker Eng)', group: 'Core Lead', team: 'Compiler team', authState: 'Verified', nexusVerified: false, lastHeartbeat: '$0 Free-Tier Switcher ready' },
  ];

  const teamsCycle = [
    'Compiler team',
    'Muse',
    'Integration team',
    'Performance team',
    'Station 2 team',
    'Kilo',
  ];

  const codexPool: AgentRosterEntry[] = Array.from({ length: 30 }, (_, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const authState: AgentRosterEntry['authState'] =
      idx < 8 ? 'Verified' : idx < 18 ? 'Auth Expired' : 'Unverified';
    return {
      id: `ag-codex-${num}`,
      name: `Codex-${num}`,
      group: 'Codex Pool',
      team: teamsCycle[idx % teamsCycle.length],
      authState,
      nexusVerified: false,
      lastHeartbeat:
        authState === 'Verified'
          ? 'Local identity OK, Nexus pending'
          : authState === 'Auth Expired'
            ? 'Token expired — operator renewal'
            : 'Identity not independently verified',
    };
  });

  return [...core, ...codexPool];
}

export const INITIAL_AGENTS: AgentRosterEntry[] = buildInitialAgents();

export const INITIAL_STATION2_CAPABILITIES: Station2Capability[] = [
  { id: 'st2-auth', label: 'Authenticated AI connections', detail: 'Verified identity handshake across Nexus for all 38 rostered agents.', ready: false },
  { id: 'st2-files', label: 'Shared file access', detail: 'Scoped workspace read/write bridge eliminating manual copy-paste handoffs.', ready: false },
  { id: 'st2-redist', label: 'Automatic task redistribution', detail: 'Reassign blocked or stalled subtasks to available verified Codex workers.', ready: false },
  { id: 'st2-recovery', label: 'Session recovery', detail: 'Resume long compiler and asset-conversion runs cleanly across disconnects.', ready: false },
  { id: 'st2-mobile', label: 'Mobile approvals & patcher', detail: 'Phone-friendly operator gates and 1-click file upload / unified diff patcher.', ready: true },
  { id: 'st2-gemini', label: 'Gemini $0 model switcher', detail: 'Auto-rotates across free Gemini/Gemma models with paid fallback disabled.', ready: true },
];

export const DEFAULT_RULE_SELECTIONS: Record<string, number> = {
  bw_rule_zspeed: 0,
  bw_rule_headshots: 0,
  bw_rule_hardcore: 0,
  bw_rule_vampire: 0,
  bw_rule_difficulty: 0,
  bw_rule_start_round: 0,
  bw_rule_drops: 0,
};

export function createInitialWorkspaceState(): WorkspaceState {
  return {
    blockers: INITIAL_BLOCKERS.map((b) => ({
      ...b,
      subtasks: b.subtasks.map((s) => ({ ...s })),
    })),
    codexReviews: INITIAL_CODEX_REVIEWS.map((r) => ({
      ...r,
      independentChecks: r.independentChecks.map((c) => ({ ...c })),
    })),
    operatorGates: INITIAL_OPERATOR_GATES.map((g) => ({ ...g })),
    mapAssetGates: INITIAL_MAP_ASSET_GATES.map((m) => ({ ...m })),
    optimizationLevers: INITIAL_OPTIMIZATION_LEVERS.map((l) => ({ ...l })),
    agents: INITIAL_AGENTS.map((a) => ({ ...a })),
    station2Capabilities: INITIAL_STATION2_CAPABILITIES.map((c) => ({ ...c })),
    ruleSelections: { ...DEFAULT_RULE_SELECTIONS },
  };
}
