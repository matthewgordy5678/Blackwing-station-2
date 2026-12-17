import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface ZombiesMapBuildRecord {
  version: string;
  buildType: 'native' | 'temporary_hybrid';
  builtAt: string;
  sha256: string | null;
  status: 'offline_compiled' | 'blocked' | 'verified_ingame';
  notes: string;
  rollbackAvailable: boolean;
}

export interface ZombiesMapEvidenceItem {
  id: string;
  kind: 'screenshot' | 'gameplay_log' | 'video_clip';
  label: string;
  capturedAt: string;
  verifiedInGame: boolean;
  ref: string;
}

export interface NativeZombiesMapProfile {
  mapId: string;
  name: string;
  sourceGame: string;
  primaryGoal: 'native_independent';
  currentPlayableVersion: string;
  nativeVersion: {
    version: string;
    status: 'not_compiled' | 'offline_compiled_unverified' | 'blocked' | 'live_verified';
    loadsIndependentlyWithoutStockHost: boolean;
    note: string;
  };
  hybridVersion: {
    version: string | null;
    isTemporaryWorkaround: true;
    status: 'none' | 'temporary_staged' | 'deprecated';
    note: string;
  };
  geometryConversionPct: number;
  textureConversionPct: number;
  missingTextures: string[];
  transparencyAndMaterialProblems: string[];
  collisionProgressPct: number;
  navigationAndZombiePathingPct: number;
  doorsPerksPowerPap: {
    doors: 'not_started' | 'staged_offline' | 'verified_ingame';
    perks: 'not_started' | 'staged_offline' | 'verified_ingame';
    power: 'not_started' | 'staged_offline' | 'verified_ingame';
    packAPunch: 'not_started' | 'staged_offline' | 'verified_ingame';
    notes: string;
  };
  easterEggAndGameplayScripting: {
    progressPct: number;
    status: 'not_started' | 'in_progress' | 'staged_offline' | 'verified_ingame';
    notes: string;
  };
  weaponsAndCharacterSupport: {
    weaponsMapped: string[];
    charactersMapped: string[];
    status: 'partial' | 'staged_offline' | 'verified_ingame';
  };
  telemetry: {
    measuredFpsAvg: number | null;
    measuredFps1PctLow: number | null;
    measuredVramGb: number | null;
    measuredRamGb: number | null;
    telemetrySource: 'awaiting_live_bo7_capture' | 'live_pc_telemetry';
  };
  compilerBlockers: string[];
  assignedDevelopers: string[];
  screenshotsAndGameplayEvidence: ZombiesMapEvidenceItem[];
  buildHistory: ZombiesMapBuildRecord[];
  verifiedPackageDownload: {
    available: boolean;
    fileName: string | null;
    sha256: string | null;
    note: string;
  };
  installationReadiness: 'ready_to_play' | 'ready_to_install' | 'blocked_offline_only';
  rollbackOptions: Array<{
    snapshotId: string;
    label: string;
    createdAt: string;
    rule001Safe: true;
  }>;
  updatedAt: string;
}

export type ExtinctionStageKey =
  | 'extraction'
  | 'conversion'
  | 'compilation'
  | 'materials'
  | 'collision'
  | 'navigation'
  | 'gameplay'
  | 'testing';

export interface ExtinctionMapStageState {
  status: 'blocked' | 'not_started' | 'in_progress' | 'offline_validated' | 'live_verified';
  progressPct: number;
  note: string;
}

export interface ExtinctionMapProfile {
  mapId: string;
  name: string;
  episode: string;
  isCustomMap: boolean;
  stages: Record<ExtinctionStageKey, ExtinctionMapStageState>;
  assignedDevelopers: string[];
  blockers: string[];
  liveGameplayVerified: false | true;
  updatedAt: string;
}

export interface ExtinctionSystemTracker {
  id: string;
  name: string;
  category:
    | 'progression'
    | 'classes'
    | 'arsenal'
    | 'encounter'
    | 'modes'
    | 'coop_social';
  status: 'not_started' | 'schema_staged' | 'in_progress' | 'offline_validated' | 'live_verified';
  progressPct: number;
  assignedAgent: string;
  notes: string;
  updatedAt: string;
}

export interface PointOfContactBetaCheck {
  id: string;
  label: string;
  passed: boolean;
  blocking: boolean;
  blockingCondition: string;
  ownerRequired: boolean;
}

interface ZombiesExtinctionDiskState {
  version: number;
  zombiesMaps: NativeZombiesMapProfile[];
  extinctionMaps: ExtinctionMapProfile[];
  extinctionSystems: ExtinctionSystemTracker[];
  pointOfContactBetaChecklist: PointOfContactBetaCheck[];
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

export class ZombiesExtinctionEngine {
  private readonly dataDir: string;
  private readonly statePath: string;
  private state: ZombiesExtinctionDiskState;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.statePath = path.join(this.dataDir, 'zombies-extinction-centers.json');
    this.state = this.loadOrInit();
  }

  private createDefaultZombiesMaps(): NativeZombiesMapProfile[] {
    const now = nowIso();
    return [
      {
        mapId: 'nacht',
        name: 'Nacht der Untoten',
        sourceGame: 'BO3 / WaW',
        primaryGoal: 'native_independent',
        currentPlayableVersion: 'v0.4.2-native-offline (awaiting in-game install & verification)',
        nativeVersion: {
          version: 'v0.4.2-native',
          status: 'offline_compiled_unverified',
          loadsIndependentlyWithoutStockHost: false,
          note: 'Compiled package staged offline; requires Priority 4 native custom map loader and live BO7 install test.',
        },
        hybridVersion: {
          version: 'v0.3.0-hybrid-temp',
          isTemporaryWorkaround: true,
          status: 'temporary_staged',
          note: 'Temporary host-map fallback only; native standalone load remains the primary target.',
        },
        geometryConversionPct: 92,
        textureConversionPct: 86,
        missingTextures: ['zm_nacht_barricade_decal_nml (normal verify pending)'],
        transparencyAndMaterialProblems: ['Window glass alpha-blend state requires BO7 in-game check'],
        collisionProgressPct: 88,
        navigationAndZombiePathingPct: 82,
        doorsPerksPowerPap: {
          doors: 'staged_offline',
          perks: 'staged_offline',
          power: 'staged_offline',
          packAPunch: 'not_started',
          notes: 'Help-room debris, stairs, Mystery Box, and Wunderfizz hook staged offline; awaiting BO7 runtime check.',
        },
        easterEggAndGameplayScripting: {
          progressPct: 74,
          status: 'staged_offline',
          notes: 'Round loop, barricade repair, and classic radio triggers staged offline.',
        },
        weaponsAndCharacterSupport: {
          weaponsMapped: ['BO7 Base Arsenal', 'Ray Gun (staged)', 'Thundergun (staged)'],
          charactersMapped: ['Primis / BO7 Operators'],
          status: 'staged_offline',
        },
        telemetry: {
          measuredFpsAvg: null,
          measuredFps1PctLow: null,
          measuredVramGb: null,
          measuredRamGb: null,
          telemetrySource: 'awaiting_live_bo7_capture',
        },
        compilerBlockers: [
          'Priority 4: Native custom map loading without stock host map',
          'Waiting for live gameplay testing: install and test compiled package in BO7',
        ],
        assignedDevelopers: ['Codex 1', 'Kilo', 'Big Pickle'],
        screenshotsAndGameplayEvidence: [],
        buildHistory: [
          {
            version: 'v0.4.2-native',
            buildType: 'native',
            builtAt: now,
            sha256: null,
            status: 'offline_compiled',
            notes: 'Offline package staged; awaiting live PC verification & hash capture.',
            rollbackAvailable: true,
          },
        ],
        verifiedPackageDownload: {
          available: false,
          fileName: null,
          sha256: null,
          note: 'Will unlock once installed and verified in live BO7 gameplay.',
        },
        installationReadiness: 'ready_to_install',
        rollbackOptions: [
          {
            snapshotId: 'rb-nacht-v042',
            label: 'Pre-install clean Kronus container backup',
            createdAt: now,
            rule001Safe: true,
          },
        ],
        updatedAt: now,
      },
      {
        mapId: 'giant',
        name: 'The Giant (Der Riese)',
        sourceGame: 'BO3',
        primaryGoal: 'native_independent',
        currentPlayableVersion: 'Blocked on BO7 material compiler repair (no live build verified)',
        nativeVersion: {
          version: 'v0.3.8-native-wip',
          status: 'blocked',
          loadsIndependentlyWithoutStockHost: false,
          note: 'Primary native target blocked on transparent material & normal map compiler fixes.',
        },
        hybridVersion: {
          version: 'v0.2.5-hybrid-temp',
          isTemporaryWorkaround: true,
          status: 'temporary_staged',
          note: 'Temporary hybrid test harness only; deprecated once Priority 4 native loader lands.',
        },
        geometryConversionPct: 88,
        textureConversionPct: 72,
        missingTextures: ['zm_factory_catwalk_grate_c', 'zm_factory_teleporter_emissive_c', 'zm_factory_brick_nml'],
        transparencyAndMaterialProblems: [
          'Catwalk metal grating transparent alpha cutout renders opaque/black',
          'Missing BC5 normal maps on mainframe walls',
        ],
        collisionProgressPct: 80,
        navigationAndZombiePathingPct: 76,
        doorsPerksPowerPap: {
          doors: 'staged_offline',
          perks: 'staged_offline',
          power: 'staged_offline',
          packAPunch: 'staged_offline',
          notes: 'Teleporter link sequence and mainframe Pack-a-Punch gate scripted offline; unverified in BO7.',
        },
        easterEggAndGameplayScripting: {
          progressPct: 60,
          status: 'in_progress',
          notes: 'Fly Trap & Annihilator side quest triggers staged.',
        },
        weaponsAndCharacterSupport: {
          weaponsMapped: ['BO7 Base Arsenal', 'Wunderwaffe DG-2 (staged)', 'Ray Gun (staged)'],
          charactersMapped: ['Primis Crew (retargeting in progress)'],
          status: 'partial',
        },
        telemetry: {
          measuredFpsAvg: null,
          measuredFps1PctLow: null,
          measuredVramGb: null,
          measuredRamGb: null,
          telemetrySource: 'awaiting_live_bo7_capture',
        },
        compilerBlockers: [
          'Priority 3: BO7 material compiler — transparent materials, missing textures, normal maps',
          'Priority 4: Native custom map loading',
          'Gameplay verification pending material repair',
        ],
        assignedDevelopers: ['Kilo', 'Claude Code 2', 'Codex 2'],
        screenshotsAndGameplayEvidence: [],
        buildHistory: [
          {
            version: 'v0.3.8-native-wip',
            buildType: 'native',
            builtAt: now,
            sha256: null,
            status: 'blocked',
            notes: 'Blocked by transparent grate shader & missing normal maps.',
            rollbackAvailable: true,
          },
        ],
        verifiedPackageDownload: {
          available: false,
          fileName: null,
          sha256: null,
          note: 'Blocked until BO7 material compiler repair & gameplay verification pass.',
        },
        installationReadiness: 'blocked_offline_only',
        rollbackOptions: [
          {
            snapshotId: 'rb-giant-v038',
            label: 'Pre-material-patch baseline snapshot',
            createdAt: now,
            rule001Safe: true,
          },
        ],
        updatedAt: now,
      },
      {
        mapId: 'kino',
        name: 'Kino der Toten',
        sourceGame: 'BO3 / BO1',
        primaryGoal: 'native_independent',
        currentPlayableVersion: 'Waiting for missing texture repairs and retest',
        nativeVersion: {
          version: 'v0.3.4-native-wip',
          status: 'blocked',
          loadsIndependentlyWithoutStockHost: false,
          note: 'Native build requires missing albedo/normal texture resolution & native map loader.',
        },
        hybridVersion: {
          version: 'v0.2.1-hybrid-temp',
          isTemporaryWorkaround: true,
          status: 'temporary_staged',
          note: 'Temporary hybrid test build only; not a release candidate.',
        },
        geometryConversionPct: 84,
        textureConversionPct: 64,
        missingTextures: ['zm_theater_curtain_velvet_c', 'zm_theater_lobby_marble_nml', 'zm_theater_alley_brick_c'],
        transparencyAndMaterialProblems: [
          'Stage spotlight volumetric alpha cards missing transparent blend flag',
          'Broken normal map channel packing on lobby pillars',
        ],
        collisionProgressPct: 78,
        navigationAndZombiePathingPct: 74,
        doorsPerksPowerPap: {
          doors: 'staged_offline',
          perks: 'staged_offline',
          power: 'staged_offline',
          packAPunch: 'staged_offline',
          notes: 'Stage power switch, teleporter to projection room, and Pack-a-Punch timer staged offline.',
        },
        easterEggAndGameplayScripting: {
          progressPct: 52,
          status: 'in_progress',
          notes: '115 Meteor song triggers & film reel pickup hooks drafted.',
        },
        weaponsAndCharacterSupport: {
          weaponsMapped: ['BO7 Base Arsenal', 'Thundergun (staged)', 'Ray Gun (staged)'],
          charactersMapped: ['Ultimis / Primis'],
          status: 'partial',
        },
        telemetry: {
          measuredFpsAvg: null,
          measuredFps1PctLow: null,
          measuredVramGb: null,
          measuredRamGb: null,
          telemetrySource: 'awaiting_live_bo7_capture',
        },
        compilerBlockers: [
          'Priority 3: BO7 material compiler — missing textures & transparent stage overlays',
          'Priority 4: Native custom map loading',
        ],
        assignedDevelopers: ['Codex 3', 'Kilo'],
        screenshotsAndGameplayEvidence: [],
        buildHistory: [
          {
            version: 'v0.3.4-native-wip',
            buildType: 'native',
            builtAt: now,
            sha256: null,
            status: 'blocked',
            notes: 'Missing theater textures require material compiler patch before retest.',
            rollbackAvailable: true,
          },
        ],
        verifiedPackageDownload: {
          available: false,
          fileName: null,
          sha256: null,
          note: 'Pending missing texture repairs and live BO7 retest.',
        },
        installationReadiness: 'blocked_offline_only',
        rollbackOptions: [
          {
            snapshotId: 'rb-kino-v034',
            label: 'Kino pre-texture-repair snapshot',
            createdAt: now,
            rule001Safe: true,
          },
        ],
        updatedAt: now,
      },
      {
        mapId: 'origins',
        name: 'Origins',
        sourceGame: 'BO3 / BO2',
        primaryGoal: 'native_independent',
        currentPlayableVersion: 'Compilation and integration pending',
        nativeVersion: {
          version: 'v0.1.9-native-wip',
          status: 'not_compiled',
          loadsIndependentlyWithoutStockHost: false,
          note: 'Large multi-zone trench & giant robot layout requires LOD optimization and native compilation.',
        },
        hybridVersion: {
          version: null,
          isTemporaryWorkaround: true,
          status: 'none',
          note: 'Targeting native-first compilation directly without temporary hybrid hacks.',
        },
        geometryConversionPct: 52,
        textureConversionPct: 44,
        missingTextures: ['zm_tomb_mud_blend_c', 'zm_tomb_excavation_stone_nml', 'zm_tomb_robot_foot_m'],
        transparencyAndMaterialProblems: ['Mud decal blending & weather particle alpha materials pending BO7 material compiler fix'],
        collisionProgressPct: 45,
        navigationAndZombiePathingPct: 38,
        doorsPerksPowerPap: {
          doors: 'staged_offline',
          perks: 'not_started',
          power: 'not_started',
          packAPunch: 'not_started',
          notes: '6-Generator power system, Wunderfizz, and Excavation Site Pack-a-Punch pending script pass.',
        },
        easterEggAndGameplayScripting: {
          progressPct: 18,
          status: 'in_progress',
          notes: 'Elemental Staffs, Giant Robots, Panzer Soldat, and Crazy Place scripts queued.',
        },
        weaponsAndCharacterSupport: {
          weaponsMapped: ['BO7 Base Arsenal', 'Elemental Staffs (planned)'],
          charactersMapped: ['Primis Crew', 'Panzer Soldat (rig pending)'],
          status: 'partial',
        },
        telemetry: {
          measuredFpsAvg: null,
          measuredFps1PctLow: null,
          measuredVramGb: null,
          measuredRamGb: null,
          telemetrySource: 'awaiting_live_bo7_capture',
        },
        compilerBlockers: [
          'Priority 3: BO7 material compiler',
          'Priority 4: Native custom map loading',
          'Major blocker: FPS LOD generation & draw-call reduction for large open trenches',
        ],
        assignedDevelopers: ['Codex 4', 'Antigravity 3'],
        screenshotsAndGameplayEvidence: [],
        buildHistory: [],
        verifiedPackageDownload: {
          available: false,
          fileName: null,
          sha256: null,
          note: 'Not yet compiled; requires compilation and integration.',
        },
        installationReadiness: 'blocked_offline_only',
        rollbackOptions: [],
        updatedAt: now,
      },
      {
        mapId: 'mustafar',
        name: 'Mustafar (Custom Zombies)',
        sourceGame: 'BO3 Custom / Star Wars',
        primaryGoal: 'native_independent',
        currentPlayableVersion: 'Verify geometry and starting-room functionality pending',
        nativeVersion: {
          version: 'v0.2.7-native-wip',
          status: 'offline_compiled_unverified',
          loadsIndependentlyWithoutStockHost: false,
          note: 'Starting room geometry staged; requires geometry audit, lava shader pass, and live starting-room test.',
        },
        hybridVersion: {
          version: 'v0.1.8-hybrid-temp',
          isTemporaryWorkaround: true,
          status: 'temporary_staged',
          note: 'Temporary hybrid test harness only.',
        },
        geometryConversionPct: 76,
        textureConversionPct: 68,
        missingTextures: ['sw_mustafar_lava_flow_c', 'sw_mustafar_platform_grate_nml'],
        transparencyAndMaterialProblems: ['Emissive lava glow & transparent bridge railings pending BO7 shader fix'],
        collisionProgressPct: 70,
        navigationAndZombiePathingPct: 62,
        doorsPerksPowerPap: {
          doors: 'staged_offline',
          perks: 'staged_offline',
          power: 'not_started',
          packAPunch: 'not_started',
          notes: 'Starting-room barrier spawns & initial door triggers staged; awaiting live starting-room test.',
        },
        easterEggAndGameplayScripting: {
          progressPct: 28,
          status: 'in_progress',
          notes: 'Custom Star Wars round audio and starting-room trigger hooks in progress.',
        },
        weaponsAndCharacterSupport: {
          weaponsMapped: ['BO7 Base Arsenal', 'Custom Blaster Pack (planned)'],
          charactersMapped: ['Custom Operators'],
          status: 'partial',
        },
        telemetry: {
          measuredFpsAvg: null,
          measuredFps1PctLow: null,
          measuredVramGb: null,
          measuredRamGb: null,
          telemetrySource: 'awaiting_live_bo7_capture',
        },
        compilerBlockers: [
          'Priority 3: BO7 material compiler (lava emissive & railing alpha)',
          'Waiting for gameplay testing: verify geometry and starting-room functionality',
        ],
        assignedDevelopers: ['Big Pickle', 'Codex 5'],
        screenshotsAndGameplayEvidence: [],
        buildHistory: [
          {
            version: 'v0.2.7-native-wip',
            buildType: 'native',
            builtAt: now,
            sha256: null,
            status: 'offline_compiled',
            notes: 'Starting room geometry pass staged; needs live verification.',
            rollbackAvailable: true,
          },
        ],
        verifiedPackageDownload: {
          available: false,
          fileName: null,
          sha256: null,
          note: 'Pending starting-room gameplay verification.',
        },
        installationReadiness: 'blocked_offline_only',
        rollbackOptions: [
          {
            snapshotId: 'rb-mustafar-v027',
            label: 'Mustafar geometry baseline backup',
            createdAt: now,
            rule001Safe: true,
          },
        ],
        updatedAt: now,
      },
      {
        mapId: 'der-eisendrache',
        name: 'Der Eisendrache',
        sourceGame: 'BO3',
        primaryGoal: 'native_independent',
        currentPlayableVersion: 'Queued behind Nacht / Giant / Kino / Origins',
        nativeVersion: {
          version: 'v0.1.0-native-planned',
          status: 'not_compiled',
          loadsIndependentlyWithoutStockHost: false,
          note: 'Awaiting native loader & material compiler stabilization.',
        },
        hybridVersion: {
          version: null,
          isTemporaryWorkaround: true,
          status: 'none',
          note: 'Native-only roadmap target.',
        },
        geometryConversionPct: 30,
        textureConversionPct: 24,
        missingTextures: ['zm_castle_snow_blend_c', 'zm_castle_stone_nml'],
        transparencyAndMaterialProblems: ['Castle stained glass & snow transparency queued behind Priority 3'],
        collisionProgressPct: 22,
        navigationAndZombiePathingPct: 18,
        doorsPerksPowerPap: {
          doors: 'not_started',
          perks: 'not_started',
          power: 'not_started',
          packAPunch: 'not_started',
          notes: 'Dragon heads, Wundersphere, and Elemental Bows queued.',
        },
        easterEggAndGameplayScripting: {
          progressPct: 10,
          status: 'not_started',
          notes: 'Scheduled after core native map loader verification.',
        },
        weaponsAndCharacterSupport: {
          weaponsMapped: ['BO7 Base Arsenal'],
          charactersMapped: ['Primis Crew'],
          status: 'partial',
        },
        telemetry: {
          measuredFpsAvg: null,
          measuredFps1PctLow: null,
          measuredVramGb: null,
          measuredRamGb: null,
          telemetrySource: 'awaiting_live_bo7_capture',
        },
        compilerBlockers: ['Priority 3: BO7 material compiler', 'Priority 4: Native custom map loading'],
        assignedDevelopers: ['Codex 6'],
        screenshotsAndGameplayEvidence: [],
        buildHistory: [],
        verifiedPackageDownload: {
          available: false,
          fileName: null,
          sha256: null,
          note: 'Not compiled yet.',
        },
        installationReadiness: 'blocked_offline_only',
        rollbackOptions: [],
        updatedAt: now,
      },
      {
        mapId: 'shadows-of-evil',
        name: 'Shadows of Evil',
        sourceGame: 'BO3',
        primaryGoal: 'native_independent',
        currentPlayableVersion: 'Queued behind core native pipeline',
        nativeVersion: {
          version: 'v0.0.9-native-planned',
          status: 'not_compiled',
          loadsIndependentlyWithoutStockHost: false,
          note: 'High-density Morg City geometry requires meshoptimizer LOD pipeline first.',
        },
        hybridVersion: {
          version: null,
          isTemporaryWorkaround: true,
          status: 'none',
          note: 'Native-only roadmap target.',
        },
        geometryConversionPct: 24,
        textureConversionPct: 20,
        missingTextures: ['zm_zod_neon_sign_emissive_c', 'zm_zod_wet_asphalt_nml'],
        transparencyAndMaterialProblems: ['Wet reflection shaders & Beast Mode FX pending material compiler'],
        collisionProgressPct: 18,
        navigationAndZombiePathingPct: 14,
        doorsPerksPowerPap: {
          doors: 'not_started',
          perks: 'not_started',
          power: 'not_started',
          packAPunch: 'not_started',
          notes: 'Beast Mode power switches, Tram, and Rituals queued.',
        },
        easterEggAndGameplayScripting: {
          progressPct: 8,
          status: 'not_started',
          notes: 'Queued after core Zombies maps reach verified native playability.',
        },
        weaponsAndCharacterSupport: {
          weaponsMapped: ['BO7 Base Arsenal'],
          charactersMapped: ['Morg City Crew (pending)'],
          status: 'partial',
        },
        telemetry: {
          measuredFpsAvg: null,
          measuredFps1PctLow: null,
          measuredVramGb: null,
          measuredRamGb: null,
          telemetrySource: 'awaiting_live_bo7_capture',
        },
        compilerBlockers: ['Priority 3: BO7 material compiler', 'Priority 4: Native custom map loading', 'FPS LOD optimization'],
        assignedDevelopers: ['Codex 7'],
        screenshotsAndGameplayEvidence: [],
        buildHistory: [],
        verifiedPackageDownload: {
          available: false,
          fileName: null,
          sha256: null,
          note: 'Not compiled yet.',
        },
        installationReadiness: 'blocked_offline_only',
        rollbackOptions: [],
        updatedAt: now,
      },
    ];
  }

  private createDefaultExtinctionMaps(): ExtinctionMapProfile[] {
    const now = nowIso();
    const makeStages = (overrides: Partial<Record<ExtinctionStageKey, ExtinctionMapStageState>>): Record<ExtinctionStageKey, ExtinctionMapStageState> => ({
      extraction: { status: 'blocked', progressPct: 0, note: 'Blocked on Priority 1 Ghosts extraction clearance & Priority 2 IW6 fastfile extractor.' },
      conversion: { status: 'not_started', progressPct: 0, note: 'Waiting on IW6 extracted assets.' },
      compilation: { status: 'not_started', progressPct: 0, note: 'Waiting on BO7 native compiler & loader.' },
      materials: { status: 'blocked', progressPct: 0, note: 'Waiting on BO7 material compiler repair (transparency & normal maps).' },
      collision: { status: 'not_started', progressPct: 0, note: 'Awaiting extracted geometry.' },
      navigation: { status: 'not_started', progressPct: 0, note: 'Cryptid wall/ceiling/ground navmesh pending extraction.' },
      gameplay: { status: 'in_progress', progressPct: 22, note: 'Offline Extinction schema (drills, hives, Teeth, classes, relics) staged.' },
      testing: { status: 'not_started', progressPct: 0, note: 'Live BO7 gameplay testing unverified.' },
      ...overrides,
    });

    return [
      {
        mapId: 'point-of-contact',
        name: 'Point of Contact',
        episode: 'Episode 0 (Primary Beta Target)',
        isCustomMap: false,
        stages: makeStages({
          extraction: {
            status: 'blocked',
            progressPct: 15,
            note: 'Priority 1 replacement reviewer clearance pending; Priority 2 IW6 fastfile extraction queued.',
          },
          gameplay: {
            status: 'in_progress',
            progressPct: 38,
            note: 'Motel -> Town -> Cabin drill sequence, Barrier Hives, Chopper escape & Teeth schema drafted offline.',
          },
        }),
        assignedDevelopers: ['Iceman', 'Antigravity 2', 'Claude Code 3', 'Muse'],
        blockers: [
          'Priority 1: Ghosts extraction clearance — replacement reviewers have not yet confirmed acceptance',
          'Priority 2: Ghosts IW6 fastfile extraction — Point of Contact geometry and assets not yet extracted',
          'Priority 3: BO7 material compiler repair',
          'Priority 4: Native custom map loading',
        ],
        liveGameplayVerified: false,
        updatedAt: now,
      },
      {
        mapId: 'nightfall',
        name: 'Nightfall',
        episode: 'Episode 1 (Alaskan Facility)',
        isCustomMap: false,
        stages: makeStages({
          gameplay: { status: 'in_progress', progressPct: 18, note: 'Breeder boss & Venom-X prototype script outline staged offline.' },
        }),
        assignedDevelopers: ['Iceman', 'Codex 11'],
        blockers: ['Blocked behind Point of Contact IW6 extraction & core Extinction runtime'],
        liveGameplayVerified: false,
        updatedAt: now,
      },
      {
        mapId: 'mayday',
        name: 'Mayday',
        episode: 'Episode 2 (Cargo Ship)',
        isCustomMap: false,
        stages: makeStages({
          gameplay: { status: 'in_progress', progressPct: 15, note: 'Kraken boss encounter & ship deck schematic crafting planned.' },
        }),
        assignedDevelopers: ['Iceman', 'Codex 12'],
        blockers: ['Blocked behind Point of Contact IW6 extraction & crafting framework'],
        liveGameplayVerified: false,
        updatedAt: now,
      },
      {
        mapId: 'awakening',
        name: 'Awakening',
        episode: 'Episode 3 (Underground Ark)',
        isCustomMap: false,
        stages: makeStages({
          gameplay: { status: 'not_started', progressPct: 10, note: 'Gargoyle & Obelisk Vanguard escort mechanics queued.' },
        }),
        assignedDevelopers: ['Codex 13'],
        blockers: ['Blocked behind IW6 extraction & flight-navmesh Cryptid AI'],
        liveGameplayVerified: false,
        updatedAt: now,
      },
      {
        mapId: 'exodus',
        name: 'Exodus',
        episode: 'Episode 4 (Final Evacuation)',
        isCustomMap: false,
        stages: makeStages({
          gameplay: { status: 'not_started', progressPct: 10, note: 'Ancestor boss & open-zone generator defense queued.' },
        }),
        assignedDevelopers: ['Codex 14'],
        blockers: ['Blocked behind IW6 extraction & Ancestor psy-attack scripting'],
        liveGameplayVerified: false,
        updatedAt: now,
      },
    ];
  }

  private createDefaultExtinctionSystems(): ExtinctionSystemTracker[] {
    const now = nowIso();
    const rows: Array<[string, string, ExtinctionSystemTracker['category'], ExtinctionSystemTracker['status'], number, string, string]> = [
      ['teeth_upgrades', 'Teeth Upgrades', 'progression', 'schema_staged', 35, 'Iceman', 'Armory Teeth persistence table & Double Class / Cryptid Slayer hooks drafted offline.'],
      ['four_original_classes', 'All Four Original Classes (Weapon Specialist, Tank, Engineer, Medic)', 'classes', 'schema_staged', 40, 'Iceman', 'Class selection menu schema and stat modifiers staged offline.'],
      ['class_abilities', 'Class Abilities & Upgrade Tiers', 'classes', 'in_progress', 30, 'Claude Code 3', '5-tier skill upgrade curves per class drafted; awaiting BO7 runtime script hooks.'],
      ['relics', 'Relics (All 10 Challenge Modifiers)', 'modes', 'schema_staged', 45, 'Iceman', 'Relic rule flags & score multipliers wired to Station 2 config; awaiting BO7 runtime.'],
      ['prestige', 'Prestige System', 'progression', 'schema_staged', 25, 'Codex 15', 'Prestige rank thresholds and emblem metadata defined offline.'],
      ['skill_points', 'Skill Points Allocation', 'progression', 'in_progress', 30, 'Claude Code 3', 'In-match hive/challenge skill point grant & HUD spend logic drafted.'],
      ['weapon_loadouts', 'Weapon Loadouts (Pistols, Ammo, Strike Packages, Equalizers)', 'arsenal', 'schema_staged', 30, 'Codex 16', 'Pre-match Extinction loadout slots defined offline.'],
      ['original_weapons', 'Original Ghosts Extinction Weapons (Venom-X, NX-1, etc.)', 'arsenal', 'not_started', 12, 'Codex 4', 'Blocked on Priority 2 IW6 asset extraction & Cast rig retargeting.'],
      ['bo7_weapon_integration', 'BO7 Weapon Integration', 'arsenal', 'in_progress', 35, 'Big Pickle', 'Mapping BO7 wallbuys & Locker weapons to Extinction ammo & damage multipliers.'],
      ['cash_economy', 'Cash & Economy (Wallbuys, Traps, Team Sharing)', 'progression', 'in_progress', 35, 'Claude Code 3', 'Kill payout, trap cost, and cash-drop sharing rules drafted offline.'],
      ['hive_drilling', 'Hive Drilling (Drill Placement, Health, Repair, Wave Pacing)', 'encounter', 'in_progress', 42, 'Iceman', 'Core Point of Contact hive-drill state machine drafted offline.'],
      ['challenges', 'Bonus Hive Challenges', 'encounter', 'schema_staged', 30, 'Codex 17', 'Per-hive challenge table & skill-point reward triggers defined.'],
      ['cryptids', 'Cryptids (Scout, Hunter, Scorpion, Seeker, Rhino, Phantom)', 'encounter', 'in_progress', 20, 'Iceman', 'AI behavior tables drafted; models/rigs blocked on IW6 extraction.'],
      ['boss_encounters', 'Boss Encounters (Breeder, Kraken, Mammoth, Gargoyle, Ancestor)', 'encounter', 'not_started', 10, 'Iceman', 'Multi-phase boss state machines queued after core Cryptids & Point of Contact.'],
      ['crafting', 'Schematic Crafting (Hypno Knife, Pipe Bomb, Venom-X Upgrades)', 'arsenal', 'not_started', 15, 'Codex 18', 'Recipe table defined; pickup spawns pending map conversion.'],
      ['escape_sequences', 'Escape Sequences (Nuke Arming & Extraction Run)', 'encounter', 'in_progress', 32, 'Claude Code 3', 'Countdown timer, spawn surge & helicopter extraction zone scripted offline.'],
      ['hardcore_mode', 'Hardcore Mode', 'modes', 'schema_staged', 25, 'Iceman', 'Damage/health scaling & no-auto-heal rules configured offline.'],
      ['chaos_mode', 'Chaos Mode', 'modes', 'not_started', 10, 'Codex 19', 'High-tempo wave multiplier mode queued behind standard Point of Contact loop.'],
      ['solo_and_4p_coop', 'Solo & Four-Player Co-Op Scaling', 'coop_social', 'in_progress', 28, 'Claude Code 3', 'Player-count scaling for hive health, Cryptid caps, and solo self-revive drafted.'],
      ['revives', 'Revives & Downed State (Medic Aura / Self-Revive)', 'coop_social', 'in_progress', 30, 'Iceman', 'Bleedout timer, Medic boost, and solo revive charges drafted offline.'],
      ['persistent_progression', 'Persistent Progression (Rank, Teeth, Unlocks)', 'progression', 'schema_staged', 28, 'Codex 20', 'Local/cloud isolated save schema designed (Rule 001 compliant).'],
      ['leaderboards', 'Leaderboards (Completion Time, Score, Relics)', 'coop_social', 'not_started', 10, 'Codex 21', 'Schema queued after first verified Point of Contact completion run.'],
      ['custom_difficulty', 'Custom Difficulty Controls', 'modes', 'schema_staged', 35, 'Iceman', 'Health, speed, spawn-rate, and ammo-drop modifiers aligned with Blackwing Rules.'],
      ['endless_survival', 'Endless Survival Mode', 'modes', 'not_started', 12, 'Big Pickle', 'Post-escape infinite Cryptid escalation wave loop planned after beta.'],
    ];

    return rows.map(([id, name, category, status, progressPct, assignedAgent, notes]) => ({
      id,
      name,
      category,
      status,
      progressPct,
      assignedAgent,
      notes,
      updatedAt: now,
    }));
  }

  private createPointOfContactChecklist(): PointOfContactBetaCheck[] {
    return [
      {
        id: 'poc-chk-clearance',
        label: 'Priority 1: Ghosts Extraction Security Clearance Confirmed',
        passed: false,
        blocking: true,
        blockingCondition: 'Replacement reviewers have not yet confirmed acceptance of the Ghosts extraction security checks.',
        ownerRequired: true,
      },
      {
        id: 'poc-chk-iw6-extract',
        label: 'Priority 2: Point of Contact IW6 FastFile Geometry & Assets Extracted',
        passed: false,
        blocking: true,
        blockingCondition: 'IW6 Point of Contact geometry, textures, and Cryptid models have not been extracted yet.',
        ownerRequired: false,
      },
      {
        id: 'poc-chk-materials',
        label: 'Priority 3: BO7 Material Compiler (Transparency, Missing Textures, Normal Maps)',
        passed: false,
        blocking: true,
        blockingCondition: 'BO7 material compiler repairs are still unresolved across transparent surfaces and normal maps.',
        ownerRequired: false,
      },
      {
        id: 'poc-chk-native-loader',
        label: 'Priority 4: Independent Native Custom Map Loading (No Stock Host Map)',
        passed: false,
        blocking: true,
        blockingCondition: 'Independent native map mounting without overwriting or hijacking stock retail maps is not yet verified.',
        ownerRequired: false,
      },
      {
        id: 'poc-chk-core-loop',
        label: 'Core Extinction Loop (Hive Drilling, 4 Classes, Cryptids, Escape Sequence)',
        passed: false,
        blocking: true,
        blockingCondition: 'Offline scripts staged only; not yet integrated or executed inside live BO7.',
        ownerRequired: false,
      },
      {
        id: 'poc-chk-live-test',
        label: 'Live In-Game BO7 Verification (60+ FPS Target & Rule 001 Integrity Check)',
        passed: false,
        blocking: true,
        blockingCondition: 'No live in-game BO7 Point of Contact test session has been executed or recorded yet.',
        ownerRequired: true,
      },
    ];
  }

  private createDefaultState(): ZombiesExtinctionDiskState {
    return {
      version: 1,
      zombiesMaps: this.createDefaultZombiesMaps(),
      extinctionMaps: this.createDefaultExtinctionMaps(),
      extinctionSystems: this.createDefaultExtinctionSystems(),
      pointOfContactBetaChecklist: this.createPointOfContactChecklist(),
    };
  }

  private loadOrInit(): ZombiesExtinctionDiskState {
    try {
      if (fs.existsSync(this.statePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf8')) as Partial<ZombiesExtinctionDiskState>;
        if (
          parsed &&
          Array.isArray(parsed.zombiesMaps) &&
          Array.isArray(parsed.extinctionMaps) &&
          Array.isArray(parsed.extinctionSystems)
        ) {
          const base = this.createDefaultState();
          return {
            ...base,
            ...parsed,
            pointOfContactBetaChecklist:
              Array.isArray(parsed.pointOfContactBetaChecklist) && parsed.pointOfContactBetaChecklist.length > 0
                ? parsed.pointOfContactBetaChecklist
                : base.pointOfContactBetaChecklist,
          };
        }
      }
    } catch {
      // fall through to seed
    }
    const fresh = this.createDefaultState();
    this.persist(fresh);
    return fresh;
  }

  private persist(next: ZombiesExtinctionDiskState): void {
    this.state = next;
    fs.writeFileSync(this.statePath, JSON.stringify(next, null, 2), 'utf8');
  }

  public getZombiesDevelopmentCenter() {
    const maps = this.state.zombiesMaps;
    return {
      ok: true,
      generatedAt: nowIso(),
      primaryGoalPolicy:
        'Fully native independent BO7 maps are the primary development goal. Temporary hybrid builds are clearly marked and never promoted as native releases.',
      summary: {
        totalMaps: maps.length,
        nativeVerifiedCount: maps.filter((m) => m.nativeVersion.status === 'live_verified').length,
        readyToPlayCount: maps.filter((m) => m.installationReadiness === 'ready_to_play').length,
        readyToInstallCount: maps.filter((m) => m.installationReadiness === 'ready_to_install').length,
        blockedOfflineCount: maps.filter((m) => m.installationReadiness === 'blocked_offline_only').length,
        temporaryHybridCount: maps.filter((m) => m.hybridVersion.status === 'temporary_staged').length,
      },
      maps,
    };
  }

  public getZombiesMapById(mapId: string): NativeZombiesMapProfile | null {
    return this.state.zombiesMaps.find((m) => m.mapId.toLowerCase() === mapId.trim().toLowerCase()) ?? null;
  }

  public registerZombiesMap(
    input: { mapId: string; name: string; sourceGame: string; assignedDevelopers?: string[] },
    actor: string,
  ): { ok: true; map: NativeZombiesMapProfile } | { ok: false; status: number; error: string } {
    const slug = input.mapId.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
    const name = input.name.trim();
    if (!slug || name.length < 2) {
      return { ok: false, status: 400, error: 'Provide a valid mapId and map name.' };
    }
    if (this.state.zombiesMaps.some((m) => m.mapId === slug)) {
      return { ok: false, status: 409, error: `Zombies map "${slug}" is already registered.` };
    }
    const now = nowIso();
    const created: NativeZombiesMapProfile = {
      mapId: slug,
      name: name.slice(0, 80),
      sourceGame: (input.sourceGame.trim() || 'Custom').slice(0, 60),
      primaryGoal: 'native_independent',
      currentPlayableVersion: 'Registered — native conversion not yet compiled',
      nativeVersion: {
        version: 'v0.0.1-native-planned',
        status: 'not_compiled',
        loadsIndependentlyWithoutStockHost: false,
        note: `Registered by ${actor} for native BO7 compilation.`,
      },
      hybridVersion: {
        version: null,
        isTemporaryWorkaround: true,
        status: 'none',
        note: 'Targeting native build directly.',
      },
      geometryConversionPct: 0,
      textureConversionPct: 0,
      missingTextures: [],
      transparencyAndMaterialProblems: [],
      collisionProgressPct: 0,
      navigationAndZombiePathingPct: 0,
      doorsPerksPowerPap: {
        doors: 'not_started',
        perks: 'not_started',
        power: 'not_started',
        packAPunch: 'not_started',
        notes: 'Awaiting initial conversion.',
      },
      easterEggAndGameplayScripting: {
        progressPct: 0,
        status: 'not_started',
        notes: 'Not started.',
      },
      weaponsAndCharacterSupport: {
        weaponsMapped: ['BO7 Base Arsenal'],
        charactersMapped: ['BO7 Operators'],
        status: 'partial',
      },
      telemetry: {
        measuredFpsAvg: null,
        measuredFps1PctLow: null,
        measuredVramGb: null,
        measuredRamGb: null,
        telemetrySource: 'awaiting_live_bo7_capture',
      },
      compilerBlockers: ['Priority 3: BO7 material compiler', 'Priority 4: Native custom map loading'],
      assignedDevelopers: (input.assignedDevelopers ?? []).filter(Boolean),
      screenshotsAndGameplayEvidence: [],
      buildHistory: [],
      verifiedPackageDownload: {
        available: false,
        fileName: null,
        sha256: null,
        note: 'No compiled package yet.',
      },
      installationReadiness: 'blocked_offline_only',
      rollbackOptions: [],
      updatedAt: now,
    };
    this.persist({ ...this.state, zombiesMaps: [...this.state.zombiesMaps, created] });
    return { ok: true, map: created };
  }

  public getExtinctionCommandCenter() {
    const maps = this.state.extinctionMaps;
    const systems = this.state.extinctionSystems;
    const checklist = this.state.pointOfContactBetaChecklist;
    const blockingRemaining = checklist.filter((c) => c.blocking && !c.passed).length;

    return {
      ok: true,
      generatedAt: nowIso(),
      summary: {
        totalMaps: maps.length,
        customMapsCount: maps.filter((m) => m.isCustomMap).length,
        totalTrackedSystems: systems.length,
        systemsLiveVerified: systems.filter((s) => s.status === 'live_verified').length,
        systemsStagedOrInProgress: systems.filter((s) => s.status !== 'not_started' && s.status !== 'live_verified').length,
        pointOfContactBetaReady: blockingRemaining === 0,
        pointOfContactBlockingCount: blockingRemaining,
      },
      maps,
      systems,
      pointOfContactBetaChecklist: checklist,
    };
  }

  public registerCustomExtinctionMap(
    input: { mapId: string; name: string; episode?: string; assignedDevelopers?: string[] },
    actor: string,
  ): { ok: true; map: ExtinctionMapProfile } | { ok: false; status: number; error: string } {
    const slug = input.mapId.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
    const name = input.name.trim();
    if (!slug || name.length < 2) {
      return { ok: false, status: 400, error: 'Provide a valid mapId and Extinction map name.' };
    }
    if (this.state.extinctionMaps.some((m) => m.mapId === slug)) {
      return { ok: false, status: 409, error: `Extinction map "${slug}" already exists.` };
    }
    const now = nowIso();
    const created: ExtinctionMapProfile = {
      mapId: slug,
      name: name.slice(0, 80),
      episode: (input.episode?.trim() || 'Custom Extinction Map').slice(0, 60),
      isCustomMap: true,
      stages: {
        extraction: { status: 'not_started', progressPct: 0, note: `Registered by ${actor}.` },
        conversion: { status: 'not_started', progressPct: 0, note: 'Not started.' },
        compilation: { status: 'not_started', progressPct: 0, note: 'Not started.' },
        materials: { status: 'not_started', progressPct: 0, note: 'Not started.' },
        collision: { status: 'not_started', progressPct: 0, note: 'Not started.' },
        navigation: { status: 'not_started', progressPct: 0, note: 'Not started.' },
        gameplay: { status: 'not_started', progressPct: 0, note: 'Not started.' },
        testing: { status: 'not_started', progressPct: 0, note: 'Not tested.' },
      },
      assignedDevelopers: (input.assignedDevelopers ?? ['Iceman']).filter(Boolean),
      blockers: ['Depends on core Extinction runtime & native BO7 map loader'],
      liveGameplayVerified: false,
      updatedAt: now,
    };
    this.persist({ ...this.state, extinctionMaps: [...this.state.extinctionMaps, created] });
    return { ok: true, map: created };
  }

  public updateExtinctionSystem(
    systemId: string,
    patch: Partial<{ status: ExtinctionSystemTracker['status']; progressPct: number; assignedAgent: string; notes: string }>,
  ): { ok: true; system: ExtinctionSystemTracker } | { ok: false; status: number; error: string } {
    const idx = this.state.extinctionSystems.findIndex((s) => s.id === systemId);
    if (idx === -1) {
      return { ok: false, status: 404, error: `Unknown Extinction system "${systemId}".` };
    }
    const cur = this.state.extinctionSystems[idx];
    const updated: ExtinctionSystemTracker = {
      ...cur,
      status: patch.status ?? cur.status,
      progressPct:
        typeof patch.progressPct === 'number' && Number.isFinite(patch.progressPct)
          ? Math.min(100, Math.max(0, Math.round(patch.progressPct)))
          : cur.progressPct,
      assignedAgent: typeof patch.assignedAgent === 'string' && patch.assignedAgent.trim() ? patch.assignedAgent.trim() : cur.assignedAgent,
      notes: typeof patch.notes === 'string' ? patch.notes.trim().slice(0, 320) : cur.notes,
      updatedAt: nowIso(),
    };
    const nextSystems = this.state.extinctionSystems.map((s, i) => (i === idx ? updated : s));
    this.persist({ ...this.state, extinctionSystems: nextSystems });
    return { ok: true, system: updated };
  }
}
