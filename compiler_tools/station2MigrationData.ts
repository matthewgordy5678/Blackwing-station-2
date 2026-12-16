export interface MigrationComparisonRow {
  area: string;
  station1: string;
  station2: string;
  status: 'Migrated' | 'Upgraded' | 'Preserved';
}

export interface DriveAppIntegrationTarget {
  id: 'web-pwa' | 'windows-desktop' | 'android-apk';
  name: string;
  platform: string;
  driveFolder: string;
  subfolderKey: string;
  installMethod: string;
  syncStatus: 'Ready for Drive Sync' | 'PWA Active Locally';
  missingLocalNotice: string;
}

export interface ExtinctionMapSpec {
  id: string;
  codeName: string;
  title: string;
  episode: string;
  hivesCount: number;
  primaryBoss: string;
  signatureMechanic: string;
  conversionStatus: 'YELLOW' | 'GRAY';
  systems: string[];
}

export interface StudioPresetItem {
  id: string;
  name: string;
  sourceGame: string;
  category: string;
  rigOrClass: string;
  status: 'YELLOW' | 'GRAY';
  notes: string;
}

export const STATION_MIGRATION_COMPARISON: MigrationComparisonRow[] = [
  {
    area: 'Interface & Navigation',
    station1: 'Multiple separate dashboards & legacy tabs',
    station2: 'Unified 13-department shell with global search, favorites, recents & dark/light theme',
    status: 'Upgraded',
  },
  {
    area: 'Maps, Weapons, Characters & Custom Content',
    station1: 'Local BO3/BO7 presets, Mustafar/Giant configs, cheats, relics & private-match rules',
    station2: 'All existing presets preserved inside Map, Weapon, Character & Extinction Studios',
    status: 'Preserved',
  },
  {
    area: 'Native BO7 Compiler & 6 Contracts',
    station1: 'Manual patch scripts and standalone Python utilities',
    station2: 'P0 atomic verifier + P1 core + Phases 6-12 + 6 parallel native format contract parsers',
    status: 'Upgraded',
  },
  {
    area: 'Multi-Game Conversion',
    station1: 'BO3-centric host-map workflows',
    station2: 'Universal Call of Duty Converter (BW-IAF/1) across BO3, Ghosts, BO1/2, WaW, IW, AW, WWII+',
    status: 'Upgraded',
  },
  {
    area: 'Tool Health & Testing',
    station1: 'Manual script checks and scattered duplicate tools',
    station2: 'Tool Doctor (GREEN/YELLOW/RED/GRAY + archive duplicates) & 14-item Playtest Center',
    status: 'Upgraded',
  },
  {
    area: 'AI Coordination & $0 Spend',
    station1: 'Separate agent chats & manual file handoffs',
    station2: 'Shared Nexus HTTP/Drive Bridge across Google, Anti, Codex, DeepSeek, Muse, Game Dev & Kilo',
    status: 'Migrated',
  },
  {
    area: 'Multi-Platform Access',
    station1: 'Separate Drive folders (Web PWA, Windows, Android APK)',
    station2: 'Unified installable Web PWA + synced Windows Desktop & Android APK/TWA packages',
    status: 'Upgraded',
  },
];

export const DRIVE_APP_TARGETS: DriveAppIntegrationTarget[] = [
  {
    id: 'web-pwa',
    name: 'Blackwing Studio — Web App (PWA)',
    platform: 'Web / Mobile / Desktop Browser',
    driveFolder: 'My Drive → Blackwing → Blackwing_Studio_Web_PWA',
    subfolderKey: 'Blackwing_Studio_Web_PWA',
    installMethod: 'Direct browser install via Web App Manifest + Service Worker (offline-ready)',
    syncStatus: 'PWA Active Locally',
    missingLocalNotice: 'Connect Google Drive in Compiler/Downloads to sync updates directly into Blackwing_Studio_Web_PWA.',
  },
  {
    id: 'windows-desktop',
    name: 'Blackwing Studio — Windows Desktop App',
    platform: 'Windows 10/11 (x64)',
    driveFolder: 'My Drive → Blackwing → Blackwing_Studio_Mobile_Windows',
    subfolderKey: 'Blackwing_Studio_Mobile_Windows',
    installMethod: 'Local Station 2 Server + Chromium/Edge App Mode Launcher (.bat / Electron-compatible wrapper)',
    syncStatus: 'Ready for Drive Sync',
    missingLocalNotice: 'Existing proprietary Windows binary inside Drive is not locally mirrored in this cloud container; run bw_station1_migrate_and_backup.py on PC to inventory and merge safely.',
  },
  {
    id: 'android-apk',
    name: 'Blackwing Studio — Android APK (Phone)',
    platform: 'Android (Phone / Tablet)',
    driveFolder: 'My Drive → Blackwing → Blackwing_Studio_Mobile_APK',
    subfolderKey: 'Blackwing_Studio_Mobile_APK',
    installMethod: 'Installable Mobile PWA + Trusted Web Activity (TWA) / Capacitor APK wrapper pointing to Station 2',
    syncStatus: 'Ready for Drive Sync',
    missingLocalNotice: 'Signed Android keystore/APK inside Drive is not locally present in this cloud container; Web PWA installs immediately on Android Chrome while TWA/Capacitor manifest is staged for APK rebuild.',
  },
];

export const EXTINCTION_MAPS: ExtinctionMapSpec[] = [
  {
    id: 'ext-poc',
    codeName: 'mp_alien_town',
    title: 'Point of Contact',
    episode: 'Episode 0 (Base)',
    hivesCount: 14,
    primaryBoss: 'Barrier Hives & Rhinos',
    signatureMechanic: 'Town -> Cabin -> City drill defense & nuke exfil sprint',
    conversionStatus: 'YELLOW',
    systems: ['Laser Drill', 'Barrier Hives', 'Cryptid Spawners', 'Relics', 'Class Upgrades', 'Teeth Armory'],
  },
  {
    id: 'ext-nightfall',
    codeName: 'mp_alien_armory',
    title: 'Nightfall',
    episode: 'Episode 1',
    hivesCount: 12,
    primaryBoss: 'Breeder (Spider Boss)',
    signatureMechanic: 'Alaskan research facility, Phantom cryptids & Venom-X prototype',
    conversionStatus: 'YELLOW',
    systems: ['Laser Drill', 'Breeder Boss AI', 'Venom-X Weapon', 'Phantoms', 'Relics', 'Teeth Armory'],
  },
  {
    id: 'ext-mayday',
    codeName: 'mp_alien_beacon',
    title: 'Mayday',
    episode: 'Episode 2',
    hivesCount: 11,
    primaryBoss: 'Kraken',
    signatureMechanic: 'Cargo ship deck combat, Seeder turrets & craftable schematics',
    conversionStatus: 'YELLOW',
    systems: ['Craftable Schematics', 'Kraken Boss AI', 'Seeders', 'Tesla Traps', 'Relics', 'Teeth Armory'],
  },
  {
    id: 'ext-awakening',
    codeName: 'mp_alien_dlc3',
    title: 'Awakening',
    episode: 'Episode 3',
    hivesCount: 10,
    primaryBoss: 'Ancestor / Vanguard Obelisks',
    signatureMechanic: 'Subterranean Cryptid Ark, Gargoyles, Bombers & Ark attachments',
    conversionStatus: 'YELLOW',
    systems: ['Obelisk Defense', 'Ark Attachment', 'Gargoyles & Mammoths', 'Low-Gravity Jump', 'Relics'],
  },
  {
    id: 'ext-exodus',
    codeName: 'mp_alien_last',
    title: 'Exodus',
    episode: 'Episode 4 (Finale)',
    hivesCount: 9,
    primaryBoss: 'Ancestors (Open-Route Finale)',
    signatureMechanic: 'Non-linear generator activation, Cortex escort & final Ancestor battle',
    conversionStatus: 'YELLOW',
    systems: ['Open-Route Generators', 'Ancestor Psionics', 'Cortex Drone', 'Master Armory', '10-Relic Run'],
  },
];

export const WEAPON_STUDIO_ITEMS: StudioPresetItem[] = [
  {
    id: 'wpn-raygun-mk2',
    name: 'Ray Gun Mark II (BO3/BO2 Pack)',
    sourceGame: 'BO3 (T7)',
    category: 'Wonder Weapon',
    rigOrClass: '3-Round Burst Energy Pistol',
    status: 'YELLOW',
    notes: 'BW-IAF/1 weapon stats, VFX descriptors & sound alias stubs staged; retail BO7 xanim contract pending.',
  },
  {
    id: 'wpn-venom-x',
    name: 'Venom-X (Ghosts Extinction)',
    sourceGame: 'Ghosts (IW6)',
    category: 'Extinction Wonder Weapon',
    rigOrClass: 'Bioluminescent Launcher + 4 Ammo Variants',
    status: 'YELLOW',
    notes: 'Mapped projectile splash & Cryptid slow debuff hooks into BW-IAF/1.',
  },
  {
    id: 'wpn-wunderwaffe',
    name: 'Wunderwaffe DG-2 (The Giant)',
    sourceGame: 'BO3 (T7)',
    category: 'Wonder Weapon',
    rigOrClass: 'Chain-Lightning Rifle',
    status: 'YELLOW',
    notes: 'Paired with The Giant Game Dev prep; chain-arc GSC script translated for Kronos review.',
  },
  {
    id: 'wpn-mustafar-saber',
    name: 'Mustafar Plasma Blade & Blaster Pack',
    sourceGame: 'BO3 Custom',
    category: 'Custom Melee / Energy',
    rigOrClass: 'Custom Viewmodel + Sound Aliases',
    status: 'YELLOW',
    notes: 'Deduplicated .zone asset refs to resolve Mustafar memory spike.',
  },
  {
    id: 'wpn-ppsh41',
    name: 'PPSh-41 (WaW / BO3 Classic)',
    sourceGame: 'WaW / BO3',
    category: 'SMG',
    rigOrClass: '71-Round Drum SMG + PAP Upgrade',
    status: 'YELLOW',
    notes: 'Attachment rail & Pack-a-Punch stat table normalized in BW-IAF/1.',
  },
];

export const CHARACTER_STUDIO_ITEMS: StudioPresetItem[] = [
  {
    id: 'chr-primis-crew',
    name: 'Primis Crew (Dempsey, Nikolai, Takeo, Richtofen)',
    sourceGame: 'BO3 (T7)',
    category: 'Playable Operator',
    rigOrClass: 'T7 Humanoid Rig -> BO7 Retarget',
    status: 'YELLOW',
    notes: 'Skeleton bone-map table built in BW-IAF/1; awaiting retail BO7 xmodel header contract.',
  },
  {
    id: 'chr-cryptid-scout',
    name: 'Extinction Cryptid Pack (Scout, Hunter, Scorpion, Rhino)',
    sourceGame: 'Ghosts (IW6)',
    category: 'Enemy AI Archetype',
    rigOrClass: 'Quadruped / Heavy Cryptid Rig',
    status: 'YELLOW',
    notes: 'Wall-climb & leap nav-link metadata staged for Extinction Center.',
  },
  {
    id: 'chr-mustafar-droids',
    name: 'Mustafar Battle Droid & Lava Zombie Pack',
    sourceGame: 'BO3 Custom',
    category: 'Custom Enemy AI',
    rigOrClass: 'Humanoid Custom Rig + Emissive Shader',
    status: 'YELLOW',
    notes: 'LOD decimation targets generated for RTX 3060 12GB 90-120+ FPS budget.',
  },
  {
    id: 'chr-exo-zombies',
    name: 'Atlas Exo Zombies (EMZ, Charger, Goliath)',
    sourceGame: 'AW (S1)',
    category: 'Enemy AI Archetype',
    rigOrClass: 'Exo-Boost Bipedal Rig',
    status: 'GRAY',
    notes: 'Adapter scaffold staged; requires local owned AW extraction.',
  },
];
