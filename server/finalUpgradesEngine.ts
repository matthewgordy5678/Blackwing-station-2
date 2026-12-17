import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type ReadinessStageKey =
  | 'development'
  | 'compilation'
  | 'offline_verification'
  | 'installation'
  | 'live_gameplay_verified';

export interface FiveStageReadiness {
  development: { status: 'not_started' | 'in_progress' | 'complete'; progressPct: number; notes: string };
  compilation: { status: 'not_started' | 'in_progress' | 'compiled' | 'failed'; progressPct: number; notes: string };
  offline_verification: { status: 'not_started' | 'in_progress' | 'passed' | 'failed'; progressPct: number; notes: string };
  installation: { status: 'not_installed' | 'staged' | 'installed'; notes: string };
  live_gameplay_verified: {
    verified: boolean;
    verifiedAt: string | null;
    verifiedBy: string | null;
    notes: string;
  };
  /** Hard invariant: NEVER true from offline tests alone; requires explicit live_gameplay_verified.verified === true */
  playableInGame: boolean;
}

export interface SpecOpsMission {
  missionId: string;
  title: string;
  category: 'mission' | 'survival' | 'custom_map';
  sourceInspiration: string;
  mapId: string;
  coopSupport: 'solo_and_2p' | 'solo_and_4p';
  progressionUnlocked: boolean;
  starRatingTarget: number;
  weaponsSupported: string[];
  assignedAgents: string[];
  blockers: string[];
  readiness: FiveStageReadiness;
  updatedAt: string;
}

export interface SpecOpsSystemTracker {
  id: string;
  label: string;
  area: 'missions' | 'survival' | 'coop' | 'progression' | 'weapons' | 'custom_maps';
  status: 'planned' | 'in_progress' | 'offline_verified' | 'blocked';
  progressPct: number;
  notes: string;
  updatedAt: string;
}

export interface MenuDesignSlot {
  slotId: string;
  slotNumber: 1 | 2 | 3 | 4 | 5;
  title: string;
  targetScreen: string;
  description: string;
  driveFileId: string | null;
  driveFileName: string | null;
  driveWebViewLink: string | null;
  localAssetFilename: string | null;
  assetUrl: string | null;
  sha256: string | null;
  mimeType: string | null;
  bytes: number | null;
  importedAt: string | null;
  importedBy: string | null;
  implementationStatus: 'awaiting_reference' | 'reference_imported' | 'in_development' | 'offline_verified' | 'live_verified';
  implementationProgressPct: number;
  assignedAgents: string[];
  checklist: Array<{ id: string; label: string; done: boolean }>;
  designNotes: string;
  updatedAt: string;
}

export interface FutureGameModeTracker {
  modeId: string;
  name: string;
  phase: 'Phase 1 — Foundation' | 'Phase 2 — Core Modes' | 'Phase 3 — Large Scale' | 'Phase 4 — Sandbox';
  status: 'planned' | 'researching' | 'in_progress' | 'offline_verified' | 'blocked';
  progressPct: number;
  engineDependencies: string[];
  assignedAgents: string[];
  blockers: string[];
  notes: string;
  readiness: FiveStageReadiness;
  updatedAt: string;
}

export type OwnerNotificationCategory =
  | 'playable_build_ready'
  | 'critical_blocker'
  | 'approval_needed'
  | 'milestone_completed';

export interface HighSignalOwnerNotification {
  id: string;
  category: OwnerNotificationCategory;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
  source: string;
  createdAt: string;
  acknowledged: boolean;
  acknowledgedAt: string | null;
}

interface FinalUpgradesDiskState {
  schemaVersion: 'blackwing-final-upgrades/1';
  specOpsMissions: SpecOpsMission[];
  specOpsSystems: SpecOpsSystemTracker[];
  menuDesigns: MenuDesignSlot[];
  futureModes: FutureGameModeTracker[];
  ownerNotifications: HighSignalOwnerNotification[];
  suppressedRoutineNotificationCount: number;
  lastRecoveryRunAt: string | null;
  lastRecoverySummary: string | null;
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeDefaultReadiness(devPct: number, compPct: number, offlinePct: number, devNotes: string): FiveStageReadiness {
  return {
    development: {
      status: devPct >= 100 ? 'complete' : devPct > 0 ? 'in_progress' : 'not_started',
      progressPct: devPct,
      notes: devNotes,
    },
    compilation: {
      status: compPct >= 100 ? 'compiled' : compPct > 0 ? 'in_progress' : 'not_started',
      progressPct: compPct,
      notes: compPct > 0 ? 'Offline compiler contract tracked; awaiting full native BO7 link.' : 'Awaiting native BO7 compiler contract.',
    },
    offline_verification: {
      status: offlinePct >= 100 ? 'passed' : offlinePct > 0 ? 'in_progress' : 'not_started',
      progressPct: offlinePct,
      notes: offlinePct > 0 ? 'Offline manifest/schema validation only — NOT live gameplay verified.' : 'Offline verification pending.',
    },
    installation: {
      status: 'not_installed',
      notes: 'Not installed in Kronus/BO7 runtime.',
    },
    live_gameplay_verified: {
      verified: false,
      verifiedAt: null,
      verifiedBy: null,
      notes: 'Awaiting live in-game BO7 verification by Owner.',
    },
    playableInGame: false,
  };
}

function createInitialState(): FinalUpgradesDiskState {
  const ts = nowIso();
  return {
    schemaVersion: 'blackwing-final-upgrades/1',
    specOpsMissions: [
      {
        missionId: 'specops_pit_breach',
        title: 'Blackwing Breach (Timed CQB)',
        category: 'mission',
        sourceInspiration: 'MW2/MW3 Special Ops Timed Assault',
        mapId: 'specops_breach',
        coopSupport: 'solo_and_2p',
        progressionUnlocked: true,
        starRatingTarget: 3,
        weaponsSupported: ['BO7 Core AR/SMG', 'Tactical Flash/Frag'],
        assignedAgents: ['bw-codex-1', 'bw-muse'],
        blockers: ['Native custom map loading', 'BO7 material compiler'],
        readiness: makeDefaultReadiness(42, 15, 20, 'Objective timers, breach triggers, and 3-star scoring scripts drafted offline.'),
        updatedAt: ts,
      },
      {
        missionId: 'specops_survival_dome',
        title: 'Survival — Outpost Perimeter',
        category: 'survival',
        sourceInspiration: 'MW3 Survival Wave Defense',
        mapId: 'specops_outpost_survival',
        coopSupport: 'solo_and_4p',
        progressionUnlocked: true,
        starRatingTarget: 3,
        weaponsSupported: ['Weapon Armory Crate', 'Equipment Crate', 'Air Support Crate'],
        assignedAgents: ['bw-codex-2', 'agent-kilo'],
        blockers: ['Native custom map loading', 'Enemy squad AI navmesh'],
        readiness: makeDefaultReadiness(48, 10, 25, 'Wave escalation, cash economy, armory stations, and Juggernaut/Dog wave definitions structured.'),
        updatedAt: ts,
      },
      {
        missionId: 'specops_stealth_extraction',
        title: 'Night Recon — Intel Extraction',
        category: 'mission',
        sourceInspiration: 'Classic 2-Player Stealth Spec Ops',
        mapId: 'specops_night_recon',
        coopSupport: 'solo_and_2p',
        progressionUnlocked: false,
        starRatingTarget: 3,
        weaponsSupported: ['Suppressed Sniper', 'Suppressed Sidearm', 'Heartbeat Sensor'],
        assignedAgents: ['bw-codex-3'],
        blockers: ['Stealth alert state machine', 'Native custom map loading'],
        readiness: makeDefaultReadiness(28, 0, 10, 'Patrol paths and intel pickup objectives designed; awaiting map compilation.'),
        updatedAt: ts,
      },
      {
        missionId: 'specops_custom_arena',
        title: 'Custom Map Spec Ops Template',
        category: 'custom_map',
        sourceInspiration: 'Blackwing Custom Special Ops SDK',
        mapId: 'specops_template_arena',
        coopSupport: 'solo_and_4p',
        progressionUnlocked: true,
        starRatingTarget: 3,
        weaponsSupported: ['Full BO7 + Custom Blackwing Loadouts'],
        assignedAgents: ['bw-codex-4', 'bw-big-pickle'],
        blockers: ['Native custom map loading'],
        readiness: makeDefaultReadiness(55, 20, 30, 'Reusable GSC mission/wave template ready for custom map authors.'),
        updatedAt: ts,
      },
    ],
    specOpsSystems: [
      { id: 'so_mission_scripting', label: 'Mission Objectives, Timers & 3-Star Rating', area: 'missions', status: 'in_progress', progressPct: 45, notes: 'Core GSC objective & star-tier contract drafted.', updatedAt: ts },
      { id: 'so_survival_waves', label: 'Survival Waves, Enemy Squads & Bosses', area: 'survival', status: 'in_progress', progressPct: 48, notes: 'Wave scaling, ammo/weapon/support armories modeled.', updatedAt: ts },
      { id: 'so_custom_maps', label: 'Custom Special Ops Map Registration & SDK', area: 'custom_maps', status: 'in_progress', progressPct: 50, notes: 'Manifest loader linked to Station 2 readiness pipeline.', updatedAt: ts },
      { id: 'so_coop_sync', label: 'Solo & 2–4 Player Co-Op Revives & Networking', area: 'coop', status: 'in_progress', progressPct: 30, notes: 'Downed/revive & shared objective sync awaiting live BO7 test.', updatedAt: ts },
      { id: 'so_progression', label: 'Persistent Rank, Stars & Armory Unlocks', area: 'progression', status: 'in_progress', progressPct: 40, notes: 'Offline profile schema defined; awaiting BO7 persistence hook.', updatedAt: ts },
      { id: 'so_weapons', label: 'BO7 + Classic Spec Ops Weapon Loadouts', area: 'weapons', status: 'in_progress', progressPct: 38, notes: 'Weapon table & attachment mapping tracked against BO7 assets.', updatedAt: ts },
    ],
    menuDesigns: [
      {
        slotId: 'menu_1_main_title',
        slotNumber: 1,
        title: 'Blackwing Edition — Main Title & Hub Menu',
        targetScreen: 'BO7 Main Menu (6 Approved Slots: Campaign, Multiplayer, Zombies, Endgame, Extinction, Blackwing Custom Maps)',
        description: 'Approved Blackwing Edition main screen layout, typography, background atmosphere, and 6-slot navigation hierarchy.',
        driveFileId: null,
        driveFileName: null,
        driveWebViewLink: null,
        localAssetFilename: null,
        assetUrl: null,
        sha256: null,
        mimeType: null,
        bytes: null,
        importedAt: null,
        importedBy: null,
        implementationStatus: 'awaiting_reference',
        implementationProgressPct: 25,
        assignedAgents: ['bw-muse', 'bw-codex-1'],
        checklist: [
          { id: 'm1_ref', label: 'Reference image imported from Google Drive', done: false },
          { id: 'm1_slots', label: '6 exact main menu slots mapped without overwriting stock retail files', done: true },
          { id: 'm1_style', label: 'Typography, color palette & emblem placement matched to reference', done: false },
          { id: 'm1_live', label: 'Verified in live BO7 main menu launch', done: false },
        ],
        designNotes: 'Import reference image #1 from Google Drive so Muse, Kilo, Codex, and ChatGPT can inspect exact pixel layout.',
        updatedAt: ts,
      },
      {
        slotId: 'menu_2_zombies_custom',
        slotNumber: 2,
        title: 'Zombies & Blackwing Custom Maps Browser',
        targetScreen: 'Custom Zombies Map Selector (Kino, Nacht, Giant, Origins, Mustafar & custom maps)',
        description: 'Map card carousel, native vs hybrid indicator, player count, difficulty, and launch details.',
        driveFileId: null,
        driveFileName: null,
        driveWebViewLink: null,
        localAssetFilename: null,
        assetUrl: null,
        sha256: null,
        mimeType: null,
        bytes: null,
        importedAt: null,
        importedBy: null,
        implementationStatus: 'awaiting_reference',
        implementationProgressPct: 20,
        assignedAgents: ['bw-codex-2', 'agent-kilo'],
        checklist: [
          { id: 'm2_ref', label: 'Reference image imported from Google Drive', done: false },
          { id: 'm2_cards', label: 'Custom map cards & preview thumbnails aligned', done: false },
          { id: 'm2_switch', label: 'Seamless map selection hooked to native loader', done: false },
          { id: 'm2_live', label: 'Verified in live BO7 Zombies menu', done: false },
        ],
        designNotes: 'Import reference image #2 from Google Drive to lock in Zombies & Custom Maps browser parity.',
        updatedAt: ts,
      },
      {
        slotId: 'menu_3_extinction_lobby',
        slotNumber: 3,
        title: 'Ghosts Extinction Lobby, Loadout & Teeth Armory',
        targetScreen: 'Extinction Episode Selector (PoC, Nightfall, Mayday, Awakening, Exodus), Classes, Relics & Teeth',
        description: '4 original classes, Relics selector, Teeth upgrade tree, and co-op lobby readiness UI.',
        driveFileId: null,
        driveFileName: null,
        driveWebViewLink: null,
        localAssetFilename: null,
        assetUrl: null,
        sha256: null,
        mimeType: null,
        bytes: null,
        importedAt: null,
        importedBy: null,
        implementationStatus: 'awaiting_reference',
        implementationProgressPct: 18,
        assignedAgents: ['bw-codex-3', 'bw-muse'],
        checklist: [
          { id: 'm3_ref', label: 'Reference image imported from Google Drive', done: false },
          { id: 'm3_classes', label: '4 Extinction classes, Relics & Teeth UI wired', done: false },
          { id: 'm3_episodes', label: 'All 5 Ghosts Extinction episodes selectable', done: false },
          { id: 'm3_live', label: 'Verified in live BO7 Extinction lobby', done: false },
        ],
        designNotes: 'Import reference image #3 from Google Drive for Extinction UI layout.',
        updatedAt: ts,
      },
      {
        slotId: 'menu_4_specops_modes',
        slotNumber: 4,
        title: 'Special Ops, Survival & Future Modes Hub',
        targetScreen: 'Special Ops Missions, Survival Waves & Blackwing Future Game Modes Menu',
        description: 'Mission star ratings, Survival wave records, and mode switcher for future Blackwing game modes.',
        driveFileId: null,
        driveFileName: null,
        driveWebViewLink: null,
        localAssetFilename: null,
        assetUrl: null,
        sha256: null,
        mimeType: null,
        bytes: null,
        importedAt: null,
        importedBy: null,
        implementationStatus: 'awaiting_reference',
        implementationProgressPct: 15,
        assignedAgents: ['bw-codex-4'],
        checklist: [
          { id: 'm4_ref', label: 'Reference image imported from Google Drive', done: false },
          { id: 'm4_specops', label: 'Special Ops missions & Survival selection grid implemented', done: false },
          { id: 'm4_modes', label: 'Future mode tiles cleanly gated by readiness', done: false },
          { id: 'm4_live', label: 'Verified in live BO7 menu', done: false },
        ],
        designNotes: 'Import reference image #4 from Google Drive for Special Ops & mode hub styling.',
        updatedAt: ts,
      },
      {
        slotId: 'menu_5_pause_rules',
        slotNumber: 5,
        title: 'In-Game Pause, Settings & Blackwing Rules Overlay',
        targetScreen: 'In-Game Pause Menu, Custom Rules DVARs, FPS Presets & Seamless Map Switcher',
        description: 'In-game Blackwing Edition pause overlay with custom rules, Original/Balanced/Performance presets, and map switching.',
        driveFileId: null,
        driveFileName: null,
        driveWebViewLink: null,
        localAssetFilename: null,
        assetUrl: null,
        sha256: null,
        mimeType: null,
        bytes: null,
        importedAt: null,
        importedBy: null,
        implementationStatus: 'awaiting_reference',
        implementationProgressPct: 15,
        assignedAgents: ['bw-muse', 'agent-kilo'],
        checklist: [
          { id: 'm5_ref', label: 'Reference image imported from Google Drive', done: false },
          { id: 'm5_rules', label: 'Blackwing custom rules & FPS presets integrated', done: false },
          { id: 'm5_switch', label: 'Seamless map switching trigger without BO7 restart', done: false },
          { id: 'm5_live', label: 'Verified in live BO7 gameplay session', done: false },
        ],
        designNotes: 'Import reference image #5 from Google Drive for in-game pause/rules overlay.',
        updatedAt: ts,
      },
    ],
    futureModes: [
      { modeId: 'combat_training', name: 'Combat Training', phase: 'Phase 1 — Foundation', status: 'in_progress', progressPct: 22, engineDependencies: ['Native custom map loading', 'Bot navmesh & AI combat profiles'], assignedAgents: ['bw-codex-5'], blockers: ['Native custom map loading'], notes: 'Offline bot progression and MP map bot support.', readiness: makeDefaultReadiness(22, 0, 10, 'Bot difficulty & loadout tables planned.'), updatedAt: ts },
      { modeId: 'safeguard', name: 'Safeguard', phase: 'Phase 2 — Core Modes', status: 'planned', progressPct: 10, engineDependencies: ['Escort robot AI pathing', 'Objective checkpoint HUD'], assignedAgents: ['bw-codex-6'], blockers: ['Navmesh escort pathing'], notes: 'Escort & disable robotic unit across custom/native maps.', readiness: makeDefaultReadiness(10, 0, 0, 'Mode rules specification drafted.'), updatedAt: ts },
      { modeId: 'squads', name: 'Squads', phase: 'Phase 2 — Core Modes', status: 'planned', progressPct: 12, engineDependencies: ['Ghosts Squads AI profiles', 'Persistent squad roster'], assignedAgents: ['bw-codex-7'], blockers: ['Bot squad persistence'], notes: 'Ghosts-style Squad Assault, Wargame, and Safeguard co-op/bot matches.', readiness: makeDefaultReadiness(12, 0, 0, 'Squad roster schema outlined.'), updatedAt: ts },
      { modeId: 'chaos', name: 'Chaos', phase: 'Phase 2 — Core Modes', status: 'in_progress', progressPct: 28, engineDependencies: ['Extinction/Survival combo multiplier', 'Endless wave spawner'], assignedAgents: ['bw-codex-8'], blockers: ['Extinction gameplay integration'], notes: 'High-intensity combo timer and continuous arcade enemy waves.', readiness: makeDefaultReadiness(28, 0, 10, 'Combo multiplier & freeze-timer scripting prototyped offline.'), updatedAt: ts },
      { modeId: 'onslaught', name: 'Onslaught', phase: 'Phase 2 — Core Modes', status: 'planned', progressPct: 15, engineDependencies: ['Dark Aether orb containment ring', 'MP map zombie spawners'], assignedAgents: ['bw-codex-9'], blockers: ['Native custom map loading'], notes: '2-player Zombies orb survival across multiplayer maps.', readiness: makeDefaultReadiness(15, 0, 0, 'Orb zone radius & surge cadence defined.'), updatedAt: ts },
      { modeId: 'outbreak', name: 'Outbreak', phase: 'Phase 3 — Large Scale', status: 'researching', progressPct: 14, engineDependencies: ['Large-region streaming/LOD', 'Vehicle & world-event scripts', 'Seamless region warping'], assignedAgents: ['bw-codex-10', 'bw-muse'], blockers: ['LOD/FPS optimization', 'Seamless map switching'], notes: 'Open-region Zombies objectives with escalating difficulty warps.', readiness: makeDefaultReadiness(14, 0, 0, 'Region streaming budget and objective pool documented.'), updatedAt: ts },
      { modeId: 'dead_ops_arcade', name: 'Dead Ops Arcade', phase: 'Phase 2 — Core Modes', status: 'planned', progressPct: 12, engineDependencies: ['Top-down twin-stick camera override', 'Fate/powerup arena spawner'], assignedAgents: ['bw-codex-11'], blockers: ['Camera override hook'], notes: 'Top-down arcade shooter mode with wild arenas and powerups.', readiness: makeDefaultReadiness(12, 0, 0, 'Camera pitch/offset prototype spec recorded.'), updatedAt: ts },
      { modeId: 'dmz', name: 'DMZ', phase: 'Phase 3 — Large Scale', status: 'researching', progressPct: 8, engineDependencies: ['Extraction helicopter & stash economy', 'AI faction contracts', 'Large map streaming'], assignedAgents: ['bw-codex-12'], blockers: ['Large-scale streaming & LOD', 'Persistent stash backend'], notes: 'PvPvE/PvE tactical extraction contracts, contraband, and exfil.', readiness: makeDefaultReadiness(8, 0, 0, 'Extraction loop & mission contract schema drafted.'), updatedAt: ts },
      { modeId: 'gunfight', name: 'Gunfight', phase: 'Phase 1 — Foundation', status: 'in_progress', progressPct: 30, engineDependencies: ['2v2 mirrored loadout rotation', 'Overtime flag & small arena maps'], assignedAgents: ['bw-codex-13'], blockers: ['Native custom map loading'], notes: 'Fast 2v2 round-based mirrored loadout duels.', readiness: makeDefaultReadiness(30, 0, 15, 'Round rotation & mirrored weapon pool script drafted.'), updatedAt: ts },
      { modeId: 'fireteam', name: 'Fireteam', phase: 'Phase 3 — Large Scale', status: 'planned', progressPct: 8, engineDependencies: ['Multi-squad 4-player teams', 'Large objective maps & vehicles'], assignedAgents: ['bw-codex-14'], blockers: ['Large-scale networking & LOD'], notes: 'Multi-squad objective battles across expanded arenas.', readiness: makeDefaultReadiness(8, 0, 0, 'Squad objective rules queued behind Phase 2.'), updatedAt: ts },
      { modeId: 'battle_royale', name: 'Battle Royale', phase: 'Phase 3 — Large Scale', status: 'researching', progressPct: 6, engineDependencies: ['Closing gas circle', 'Ground loot tables', 'High-player-count LOD/streaming'], assignedAgents: ['bw-codex-15'], blockers: ['FPS/LOD optimization', 'Large-map zone memory'], notes: 'Large-scale last-squad-standing with collapsing circle and loot.', readiness: makeDefaultReadiness(6, 0, 0, 'Zone memory & circle shrink math documented.'), updatedAt: ts },
      { modeId: 'blackwing_sandbox', name: 'Blackwing Sandbox', phase: 'Phase 4 — Sandbox', status: 'in_progress', progressPct: 34, engineDependencies: ['Live DVAR rule engine', 'Custom weapon/enemy spawner', 'Seamless map switching'], assignedAgents: ['bw-big-pickle', 'bw-muse'], blockers: ['Seamless map switching', 'Native custom map loading'], notes: 'Open Blackwing creator sandbox for spawning weapons, Cryptids, Zombies, perks, and custom rules.', readiness: makeDefaultReadiness(34, 10, 20, 'Blackwing rule DVAR matrix & sandbox spawner blueprint ready.'), updatedAt: ts },
    ],
    ownerNotifications: [
      {
        id: 'notif-init-blockers',
        category: 'critical_blocker',
        severity: 'critical',
        title: 'Critical Blockers Active: Ghosts Extraction Clearance, Material Compiler & Native Map Loading',
        detail: 'High-signal filter active: you are notified only for playable builds, critical blockers, required approvals, or major milestones.',
        source: 'station2_guard',
        createdAt: ts,
        acknowledged: false,
        acknowledgedAt: null,
      },
    ],
    suppressedRoutineNotificationCount: 0,
    lastRecoveryRunAt: null,
    lastRecoverySummary: null,
  };
}

export class FinalUpgradesEngine {
  private readonly dataDir: string;
  private readonly statePath: string;
  private readonly menuAssetsDir: string;
  private state: FinalUpgradesDiskState;

  constructor(dataDir: string) {
    this.dataDir = path.resolve(dataDir);
    this.statePath = path.resolve(this.dataDir, 'station2-final-upgrades.json');
    this.menuAssetsDir = path.resolve(this.dataDir, 'menu-references');
    if (!this.statePath.startsWith(this.dataDir + path.sep) || !this.menuAssetsDir.startsWith(this.dataDir + path.sep)) {
      throw new Error('Final upgrades data paths escape confined data directory.');
    }
    this.state = this.loadOrInitialize();
  }

  private loadOrInitialize(): FinalUpgradesDiskState {
    const defaults = createInitialState();
    if (fs.existsSync(this.statePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf8')) as Partial<FinalUpgradesDiskState>;
        if (parsed && parsed.schemaVersion === 'blackwing-final-upgrades/1') {
          return {
            schemaVersion: 'blackwing-final-upgrades/1',
            specOpsMissions: Array.isArray(parsed.specOpsMissions) && parsed.specOpsMissions.length > 0 ? parsed.specOpsMissions : defaults.specOpsMissions,
            specOpsSystems: Array.isArray(parsed.specOpsSystems) && parsed.specOpsSystems.length > 0 ? parsed.specOpsSystems : defaults.specOpsSystems,
            menuDesigns: Array.isArray(parsed.menuDesigns) && parsed.menuDesigns.length === 5 ? parsed.menuDesigns : defaults.menuDesigns,
            futureModes: Array.isArray(parsed.futureModes) && parsed.futureModes.length >= 12 ? parsed.futureModes : defaults.futureModes,
            ownerNotifications: Array.isArray(parsed.ownerNotifications) ? parsed.ownerNotifications.slice(0, 60) : defaults.ownerNotifications,
            suppressedRoutineNotificationCount:
              typeof parsed.suppressedRoutineNotificationCount === 'number' ? parsed.suppressedRoutineNotificationCount : 0,
            lastRecoveryRunAt: parsed.lastRecoveryRunAt ?? null,
            lastRecoverySummary: parsed.lastRecoverySummary ?? null,
          };
        }
      } catch {
        // fallback to defaults
      }
    }
    this.persist(defaults);
    return defaults;
  }

  private persist(next: FinalUpgradesDiskState): void {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = path.resolve(this.dataDir, `.final-upgrades.${process.pid}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, this.statePath);
    this.state = next;
  }

  // --------------------------------------------------------------------------
  // 1. SPECIAL OPS COMMAND CENTER
  // --------------------------------------------------------------------------
  public getSpecOpsSnapshot() {
    const missions = this.state.specOpsMissions;
    const systems = this.state.specOpsSystems;
    const avgSystemProgress = Math.round(systems.reduce((acc, s) => acc + s.progressPct, 0) / Math.max(1, systems.length));
    const livePlayableCount = missions.filter((m) => m.readiness.playableInGame).length;
    return {
      ok: true,
      missions,
      systems,
      summary: {
        totalMissions: missions.length,
        survivalModesCount: missions.filter((m) => m.category === 'survival').length,
        customMapsCount: missions.filter((m) => m.category === 'custom_map').length,
        avgSystemProgressPct: avgSystemProgress,
        livePlayableCount,
        offlineOnlyRuleEnforced: true,
      },
    };
  }

  public addSpecOpsMission(input: {
    title: string;
    category: 'mission' | 'survival' | 'custom_map';
    mapId: string;
    sourceInspiration?: string;
    coopSupport?: 'solo_and_2p' | 'solo_and_4p';
    weaponsSupported?: string[];
  }): SpecOpsMission {
    const next = structuredClone(this.state);
    const slug = input.mapId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .slice(0, 48);
    const missionId = `specops_${slug || Date.now()}`;
    const mission: SpecOpsMission = {
      missionId,
      title: input.title.trim().slice(0, 120),
      category: input.category,
      sourceInspiration: (input.sourceInspiration ?? 'Custom Blackwing Spec Ops').trim().slice(0, 120),
      mapId: slug || missionId,
      coopSupport: input.coopSupport ?? 'solo_and_4p',
      progressionUnlocked: true,
      starRatingTarget: 3,
      weaponsSupported:
        Array.isArray(input.weaponsSupported) && input.weaponsSupported.length > 0
          ? input.weaponsSupported.slice(0, 12).map((w) => String(w).slice(0, 60))
          : ['BO7 Core Loadouts'],
      assignedAgents: ['bw-codex-1'],
      blockers: ['Native custom map loading'],
      readiness: makeDefaultReadiness(10, 0, 0, 'Newly registered Special Ops entry — awaiting development & compilation.'),
      updatedAt: nowIso(),
    };
    next.specOpsMissions.push(mission);
    this.persist(next);
    return mission;
  }

  public updateSpecOpsSystem(
    systemId: string,
    patch: { status?: SpecOpsSystemTracker['status']; progressPct?: number; notes?: string },
  ): SpecOpsSystemTracker | null {
    const next = structuredClone(this.state);
    const target = next.specOpsSystems.find((s) => s.id === systemId);
    if (!target) return null;
    if (patch.status) target.status = patch.status;
    if (typeof patch.progressPct === 'number' && Number.isFinite(patch.progressPct)) {
      target.progressPct = Math.max(0, Math.min(100, Math.round(patch.progressPct)));
    }
    if (typeof patch.notes === 'string') target.notes = patch.notes.trim().slice(0, 320);
    target.updatedAt = nowIso();
    this.persist(next);
    return target;
  }

  public updateSpecOpsMissionReadiness(
    missionId: string,
    patch: {
      developmentPct?: number;
      compilationPct?: number;
      offlineVerificationPct?: number;
      installed?: boolean;
      explicitOwnerLiveGameplayVerified?: boolean;
      actor: string;
      isOwner: boolean;
      notes?: string;
    },
  ): { ok: boolean; error?: string; mission?: SpecOpsMission } {
    const next = structuredClone(this.state);
    const target = next.specOpsMissions.find((m) => m.missionId === missionId);
    if (!target) return { ok: false, error: 'Special Ops mission not found.' };

    if (patch.explicitOwnerLiveGameplayVerified && !patch.isOwner) {
      return {
        ok: false,
        error: 'Only the Hub Owner can mark a map/mission as verified playable after real in-game BO7 testing.',
      };
    }

    if (typeof patch.developmentPct === 'number') {
      const pct = Math.max(0, Math.min(100, Math.round(patch.developmentPct)));
      target.readiness.development.progressPct = pct;
      target.readiness.development.status = pct >= 100 ? 'complete' : pct > 0 ? 'in_progress' : 'not_started';
    }
    if (typeof patch.compilationPct === 'number') {
      const pct = Math.max(0, Math.min(100, Math.round(patch.compilationPct)));
      target.readiness.compilation.progressPct = pct;
      target.readiness.compilation.status = pct >= 100 ? 'compiled' : pct > 0 ? 'in_progress' : 'not_started';
    }
    if (typeof patch.offlineVerificationPct === 'number') {
      const pct = Math.max(0, Math.min(100, Math.round(patch.offlineVerificationPct)));
      target.readiness.offline_verification.progressPct = pct;
      target.readiness.offline_verification.status = pct >= 100 ? 'passed' : pct > 0 ? 'in_progress' : 'not_started';
    }
    if (typeof patch.installed === 'boolean') {
      target.readiness.installation.status = patch.installed ? 'installed' : 'not_installed';
    }
    if (typeof patch.explicitOwnerLiveGameplayVerified === 'boolean') {
      target.readiness.live_gameplay_verified.verified = patch.explicitOwnerLiveGameplayVerified;
      target.readiness.live_gameplay_verified.verifiedAt = patch.explicitOwnerLiveGameplayVerified ? nowIso() : null;
      target.readiness.live_gameplay_verified.verifiedBy = patch.explicitOwnerLiveGameplayVerified ? patch.actor : null;
      if (patch.notes) target.readiness.live_gameplay_verified.notes = patch.notes.trim().slice(0, 260);
    }

    // Hard invariant: playableInGame ONLY when live gameplay has been explicitly verified by Owner
    target.readiness.playableInGame = Boolean(
      target.readiness.live_gameplay_verified.verified && target.readiness.installation.status === 'installed',
    );
    target.updatedAt = nowIso();
    this.persist(next);
    return { ok: true, mission: target };
  }

  // --------------------------------------------------------------------------
  // 2. MENU DESIGN CENTER (5 APPROVED BLACKWING REFERENCE IMAGES FROM DRIVE)
  // --------------------------------------------------------------------------
  public getMenuDesignSnapshot() {
    const designs = this.state.menuDesigns;
    const importedCount = designs.filter((d) => Boolean(d.assetUrl)).length;
    const avgProgress = Math.round(designs.reduce((acc, d) => acc + d.implementationProgressPct, 0) / Math.max(1, designs.length));
    return {
      ok: true,
      designs,
      summary: {
        totalApprovedSlots: designs.length,
        importedFromDriveCount: importedCount,
        missingReferencesCount: designs.length - importedCount,
        avgImplementationProgressPct: avgProgress,
        agentAccessibleManifestUrl: '/api/command-center/menu-designs',
      },
    };
  }

  public saveImportedMenuImage(params: {
    slotId: string;
    driveFileId: string | null;
    driveFileName: string;
    driveWebViewLink: string | null;
    mimeType: string;
    bytes: Buffer;
    importedBy: string;
  }): { ok: boolean; error?: string; design?: MenuDesignSlot } {
    const allowedMimes: Record<string, string> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
    };
    const cleanMime = params.mimeType.toLowerCase().split(';')[0].trim();
    const ext = allowedMimes[cleanMime];
    if (!ext) {
      return { ok: false, error: 'Only PNG, JPEG, or WebP reference images are allowed (SVG blocked for security).' };
    }
    if (params.bytes.length === 0 || params.bytes.length > 5 * 1024 * 1024) {
      return { ok: false, error: 'Reference image must be between 1 byte and 5 MB.' };
    }

    const next = structuredClone(this.state);
    const slot = next.menuDesigns.find((d) => d.slotId === params.slotId);
    if (!slot) return { ok: false, error: `Unknown menu design slot: ${params.slotId}` };

    const sha256 = crypto.createHash('sha256').update(params.bytes).digest('hex');
    const safeFilename = `${slot.slotId}-${sha256.slice(0, 12)}.${ext}`;
    fs.mkdirSync(this.menuAssetsDir, { recursive: true });
    const targetPath = path.resolve(this.menuAssetsDir, safeFilename);
    if (!targetPath.startsWith(this.menuAssetsDir + path.sep)) {
      return { ok: false, error: 'Invalid asset destination path.' };
    }
    fs.writeFileSync(targetPath, params.bytes);

    slot.driveFileId = params.driveFileId;
    slot.driveFileName = params.driveFileName.trim().slice(0, 180);
    slot.driveWebViewLink =
      params.driveWebViewLink && params.driveWebViewLink.startsWith('https://')
        ? params.driveWebViewLink.slice(0, 400)
        : null;
    slot.localAssetFilename = safeFilename;
    slot.assetUrl = `/api/command-center/menu-designs/assets/${encodeURIComponent(safeFilename)}`;
    slot.sha256 = sha256;
    slot.mimeType = cleanMime;
    slot.bytes = params.bytes.length;
    slot.importedAt = nowIso();
    slot.importedBy = params.importedBy;
    if (slot.implementationStatus === 'awaiting_reference') {
      slot.implementationStatus = 'reference_imported';
    }
    const refCheck = slot.checklist.find((c) => c.id.endsWith('_ref'));
    if (refCheck) refCheck.done = true;
    slot.updatedAt = nowIso();

    this.persist(next);
    return { ok: true, design: slot };
  }

  public resolveMenuAssetPath(filename: string): { ok: boolean; filePath?: string; mimeType?: string } {
    if (!/^[a-zA-Z0-9._-]{4,120}\.(png|jpg|webp)$/.test(filename)) {
      return { ok: false };
    }
    const resolved = path.resolve(this.menuAssetsDir, filename);
    if (!resolved.startsWith(this.menuAssetsDir + path.sep) || !fs.existsSync(resolved)) {
      return { ok: false };
    }
    const ext = filename.split('.').pop()?.toLowerCase();
    const mimeType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    return { ok: true, filePath: resolved, mimeType };
  }

  public updateMenuDesignTracking(
    slotId: string,
    patch: {
      implementationStatus?: MenuDesignSlot['implementationStatus'];
      implementationProgressPct?: number;
      designNotes?: string;
      toggleChecklistId?: string;
      assignedAgents?: string[];
    },
  ): MenuDesignSlot | null {
    const next = structuredClone(this.state);
    const slot = next.menuDesigns.find((d) => d.slotId === slotId);
    if (!slot) return null;
    if (patch.implementationStatus) slot.implementationStatus = patch.implementationStatus;
    if (typeof patch.implementationProgressPct === 'number' && Number.isFinite(patch.implementationProgressPct)) {
      slot.implementationProgressPct = Math.max(0, Math.min(100, Math.round(patch.implementationProgressPct)));
    }
    if (typeof patch.designNotes === 'string') {
      slot.designNotes = patch.designNotes.trim().slice(0, 400);
    }
    if (patch.toggleChecklistId) {
      const item = slot.checklist.find((c) => c.id === patch.toggleChecklistId);
      if (item) item.done = !item.done;
    }
    if (Array.isArray(patch.assignedAgents)) {
      slot.assignedAgents = patch.assignedAgents.slice(0, 8).map((a) => String(a).trim().slice(0, 60));
    }
    slot.updatedAt = nowIso();
    this.persist(next);
    return slot;
  }

  // --------------------------------------------------------------------------
  // 3. FUTURE GAME MODES ROADMAP (12 REQUESTED MODES)
  // --------------------------------------------------------------------------
  public getFutureModesSnapshot() {
    const modes = this.state.futureModes;
    const avgPct = Math.round(modes.reduce((acc, m) => acc + m.progressPct, 0) / Math.max(1, modes.length));
    return {
      ok: true,
      modes,
      summary: {
        totalModes: modes.length,
        inProgressCount: modes.filter((m) => m.status === 'in_progress').length,
        researchingCount: modes.filter((m) => m.status === 'researching').length,
        avgProgressPct: avgPct,
        livePlayableCount: modes.filter((m) => m.readiness.playableInGame).length,
      },
    };
  }

  public updateFutureMode(
    modeId: string,
    patch: { status?: FutureGameModeTracker['status']; progressPct?: number; notes?: string },
  ): FutureGameModeTracker | null {
    const next = structuredClone(this.state);
    const mode = next.futureModes.find((m) => m.modeId === modeId);
    if (!mode) return null;
    if (patch.status) mode.status = patch.status;
    if (typeof patch.progressPct === 'number' && Number.isFinite(patch.progressPct)) {
      mode.progressPct = Math.max(0, Math.min(100, Math.round(patch.progressPct)));
      mode.readiness.development.progressPct = mode.progressPct;
      mode.readiness.development.status =
        mode.progressPct >= 100 ? 'complete' : mode.progressPct > 0 ? 'in_progress' : 'not_started';
    }
    if (typeof patch.notes === 'string') mode.notes = patch.notes.trim().slice(0, 320);
    mode.updatedAt = nowIso();
    this.persist(next);
    return mode;
  }

  // --------------------------------------------------------------------------
  // 4. HIGH-SIGNAL OWNER NOTIFICATIONS (STRICT 4-CATEGORY FILTER)
  // --------------------------------------------------------------------------
  public emitOwnerNotification(input: {
    category: OwnerNotificationCategory | 'routine_noise';
    title: string;
    detail: string;
    source: string;
    severity?: 'info' | 'warning' | 'critical';
  }): { emitted: boolean; suppressed: boolean; notification?: HighSignalOwnerNotification } {
    const allowed: OwnerNotificationCategory[] = [
      'playable_build_ready',
      'critical_blocker',
      'approval_needed',
      'milestone_completed',
    ];
    const next = structuredClone(this.state);
    if (!allowed.includes(input.category as OwnerNotificationCategory)) {
      next.suppressedRoutineNotificationCount += 1;
      this.persist(next);
      return { emitted: false, suppressed: true };
    }
    const category = input.category as OwnerNotificationCategory;
    const notif: HighSignalOwnerNotification = {
      id: `own-notif-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      category,
      severity:
        input.severity ??
        (category === 'critical_blocker' ? 'critical' : category === 'approval_needed' ? 'warning' : 'info'),
      title: input.title.trim().slice(0, 140),
      detail: input.detail.trim().slice(0, 360),
      source: input.source.trim().slice(0, 64),
      createdAt: nowIso(),
      acknowledged: false,
      acknowledgedAt: null,
    };
    next.ownerNotifications.unshift(notif);
    next.ownerNotifications = next.ownerNotifications.slice(0, 60);
    this.persist(next);
    return { emitted: true, suppressed: false, notification: notif };
  }

  public getOwnerNotificationsSnapshot() {
    const unread = this.state.ownerNotifications.filter((n) => !n.acknowledged);
    return {
      ok: true,
      allowedCategories: ['playable_build_ready', 'critical_blocker', 'approval_needed', 'milestone_completed'],
      notifications: this.state.ownerNotifications,
      unreadCount: unread.length,
      suppressedRoutineNotificationCount: this.state.suppressedRoutineNotificationCount,
    };
  }

  public acknowledgeOwnerNotification(id: string): boolean {
    const next = structuredClone(this.state);
    const target = next.ownerNotifications.find((n) => n.id === id);
    if (!target) return false;
    target.acknowledged = true;
    target.acknowledgedAt = nowIso();
    this.persist(next);
    return true;
  }

  public recordRecoveryRun(summary: string): void {
    const next = structuredClone(this.state);
    next.lastRecoveryRunAt = nowIso();
    next.lastRecoverySummary = summary.slice(0, 320);
    this.persist(next);
  }

  public getLastRecoveryStatus() {
    return {
      lastRecoveryRunAt: this.state.lastRecoveryRunAt,
      lastRecoverySummary: this.state.lastRecoverySummary,
    };
  }
}
