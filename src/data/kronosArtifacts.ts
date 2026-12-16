import type {
  BlackwingRuleRow,
  DepotManifestEntry,
  KronosGotcha,
  NavmeshSection,
  TechsetEntry,
} from '../types/blackwing.ts';

// Parsed directly from attached scr_parts_cc1ee857.txt
export const NAVMESH_DUMP_META = {
  assetIndex: 2,
  assetType: 'navmesh',
  offset: 395228,
  totalBytes: 1443280,
  nameHash: '6461267563206452601',
  sourceFile: 'scr_parts_cc1ee857.txt',
};

export const NAVMESH_SECTIONS: NavmeshSection[] = [
  {
    id: 'nav-header',
    label: 'Header & f38748a0_e1 descriptor',
    offsetHex: '0x000000',
    bytes: 608,
    entryCount: '192 B header + 4 × 104 B (416 B)',
    description: 'Asset header (0x00..0xb0) plus 4-element f38748a0_e1 array defining the 4 primary navmesh buffers.',
  },
  {
    id: 'nav-buf-1',
    label: 'Primary Tile Buffer 0',
    offsetHex: '0x000260',
    bytes: 547844,
    entryCount: '4 B prefix + 547,840 B payload',
    description: 'Largest contiguous walkable polygon/BVH tile block (37.96% of asset).',
  },
  {
    id: 'nav-buf-2',
    label: 'Primary Tile Buffer 1',
    offsetHex: '0x085e64',
    bytes: 542164,
    entryCount: '4 B prefix + 542,160 B payload',
    description: 'Secondary contiguous tile geometry & edge-connectivity payload (37.56% of asset).',
  },
  {
    id: 'nav-buf-3',
    label: 'Primary Tile Buffer 2',
    offsetHex: '0x10a438',
    bytes: 101676,
    entryCount: '4 B prefix + 101,672 B payload',
    description: 'Mid-size navigation partition data (7.04% of asset).',
  },
  {
    id: 'nav-buf-4',
    label: 'Primary Tile Buffer 3',
    offsetHex: '0x123164',
    bytes: 161780,
    entryCount: '4 B prefix + 161,776 B payload',
    description: 'Fourth navigation partition / off-mesh connector buffer (11.21% of asset).',
  },
  {
    id: 'nav-e2',
    label: 'f38748a0_e2 & f38cc300_e1 clusters',
    offsetHex: '0x14a958',
    bytes: 12304,
    entryCount: '55 e2 entries + nested f38cc300_e1 reads + 880 B table',
    description: '55 zone/traversal cluster headers with variable-count f38cc300_e1 sub-records (96–160 B chunks).',
  },
  {
    id: 'nav-e4',
    label: 'f38748a0_e4 link records',
    offsetHex: '0x14d968',
    bytes: 9072,
    entryCount: '54 × 56 B headers (3,024 B) + 54 × 112 B data (6,048 B)',
    description: '54 fixed-stride traversal link blocks (each 96 B struct + four 4 B indices).',
  },
  {
    id: 'nav-e5',
    label: 'f38748a0_e5 node table + tail',
    offsetHex: '0x14fcd8',
    bytes: 67824,
    entryCount: '501 × 76 B (38,076 B) + 1,501 × 4 B + 23,744 B tail',
    description: '501 nav-node descriptors followed by 4-byte index stream and final 23,744 B footer block.',
  },
];

// Curated & exact entries from attached cod26-season1_0_1-steam_ship_steam_techsets_manifest_16bf735a.csv
export const TECHSET_MANIFEST_ENTRIES: TechsetEntry[] = [
  { game: 'cod25', mode: 'Zombies', file: 'cod25\\techsets_zm_sat_firefly.ff', hasFpPair: true, hasEntities: false, note: 'Ashes of the Damned — boots and runs cleanly; active Blackwing host.' },
  { game: 'cod25', mode: 'Zombies', file: 'cod25\\techsets_zm_sat_scarab.ff', hasFpPair: true, hasEntities: false, note: 'Warning: Directed/Guided mode (gt=zm_guided) hit 0xc0000005 missing 4 collision tiles.' },
  { game: 'cod25', mode: 'Zombies', file: 'cod25\\techsets_zm_sat_hornet.ff', hasFpPair: true, hasEntities: false, note: 'BO7 Zombies map techset pair (.ff + .fp).' },
  { game: 'cod25', mode: 'Zombies', file: 'cod25\\techsets_zm_sat_locust.ff', hasFpPair: true, hasEntities: false, note: 'BO7 Zombies map techset pair (.ff + .fp).' },
  { game: 'cod25', mode: 'Zombies', file: 'cod25\\techsets_zm_sat_mantis.ff', hasFpPair: true, hasEntities: false, note: 'BO7 Zombies map techset pair (.ff + .fp).' },
  { game: 'cod25', mode: 'Zombies', file: 'cod25\\techsets_zm_sat_ruby.ff', hasFpPair: true, hasEntities: false, note: 'BO7 Zombies map techset pair (.ff + .fp).' },
  { game: 'cod25', mode: 'Zombies', file: 'cod25\\techsets_zm_sat_ztron4.ff', hasFpPair: true, hasEntities: false, note: 'Dead Ops / Ztron4 Zombies techset pair (.ff + .fp).' },
  { game: 'cod25', mode: 'Global / Core', file: 'cod25\\techsets_ingame_zm.ff', hasFpPair: true, hasEntities: false, note: 'Core Zombies shader & material techset library — primary target for Blocker #10.' },
  { game: 'cod25', mode: 'Global / Core', file: 'cod25\\techsets_global.ff', hasFpPair: true, hasEntities: false, note: 'Shared base shader bindings across all cod25 zones.' },
  { game: 'cod25', mode: 'Global / Core', file: 'cod25\\techsets_frontend_ui.ff', hasFpPair: true, hasEntities: false, note: 'Frontend LUI rendering shaders (used by F7 Blackwing Menu).' },
  { game: 'cod25', mode: 'Global / Core', file: 'cod25\\techsets_code_reloadable.ff', hasFpPair: true, hasEntities: false, note: 'Reloadable runtime engine shader primitives.' },
  { game: 'cod25', mode: 'Multiplayer', file: 'cod25\\techsets_mp_sat_rm_nt2025.ff', hasFpPair: true, hasEntities: false, note: 'Nuketown 2025 remaster shader techsets.' },
  { game: 'cod25', mode: 'Multiplayer', file: 'cod25\\techsets_mp_sat_rm_raid.ff', hasFpPair: true, hasEntities: false, note: 'Raid remaster shader techsets.' },
  { game: 'cod25', mode: 'Multiplayer', file: 'cod25\\techsets_mp_sat_rm_hijacked.ff', hasFpPair: true, hasEntities: false, note: 'Hijacked remaster shader techsets.' },
  { game: 'cod25', mode: 'Multiplayer', file: 'cod25\\techsets_mp_sat_the_forge.ff', hasFpPair: true, hasEntities: false, note: 'The Forge MP map techset pair.' },
  { game: 'cod25', mode: 'Multiplayer', file: 'cod25\\techsets_mp_sat_sm_nexus.ff', hasFpPair: true, hasEntities: true, note: 'Includes separate _entities.ff techset split.' },
  { game: 'cod25', mode: 'Multiplayer', file: 'cod25\\techsets_mp_sat_sur_115.ff', hasFpPair: true, hasEntities: false, note: 'Survival 115 map techset pair.' },
  { game: 'cod26', mode: 'Global / Core', file: 'cod26\\techsets_global_stream_cfwd_mp.ff', hasFpPair: true, hasEntities: false, note: 'Carry-forward MP streaming techsets (cod26 Season 1).' },
  { game: 'cod26', mode: 'Multiplayer', file: 'cod26\\techsets_mp_rex_rm_shipment.ff', hasFpPair: true, hasEntities: true, note: 'cod26 Rex entity-split techset structure.' },
  { game: 'cod26', mode: 'Multiplayer', file: 'cod26\\techsets_mp_rex_rm_shoothouse.ff', hasFpPair: true, hasEntities: true, note: 'Includes _entities.ff and _subset_ai.ff splits.' },
  { game: 'sp26', mode: 'Campaign', file: 'sp26\\techsets_global_sp.ff', hasFpPair: false, hasEntities: false, note: 'SP26 global campaign techsets (no .fp pair).' },
  { game: 'sp26', mode: 'Campaign', file: 'sp26\\techsets_sp_rex_meltdown.ff', hasFpPair: false, hasEntities: true, note: 'Includes _entities.ff and _subset_ai.ff campaign splits.' },
];

// Exact 7 Blackwing RULES rows from blackwing_rules_rows_9cdee099.md
export const BLACKWING_RULE_ROWS: BlackwingRuleRow[] = [
  {
    label: 'ZOMBIE SPEED',
    dvar: 'bw_rule_zspeed',
    desc: 'Overrides movement pace for all standard zombies every 0.5 s.',
    whenItCounts: 'Live (every 0.5 s, all normal zombies)',
    opts: [
      { label: 'NORMAL', value: 0 },
      { label: 'WALKERS', value: 1 },
      { label: 'RUNNERS', value: 2 },
      { label: 'SPRINTERS', value: 3 },
      { label: 'SUPER SPRINTERS', value: 4 },
    ],
  },
  {
    label: 'HEADSHOTS ONLY',
    dvar: 'bw_rule_headshots',
    desc: 'Bullets to the body deal 0 damage; melee, explosive, and wonder weapons still hurt.',
    whenItCounts: 'Live',
    opts: [
      { label: 'OFF', value: 0 },
      { label: 'ON', value: 1 },
    ],
  },
  {
    label: 'HARDCORE',
    dvar: 'bw_rule_hardcore',
    desc: 'Caps player health at 100 HP max with no automatic health regeneration.',
    whenItCounts: 'Live',
    opts: [
      { label: 'OFF', value: 0 },
      { label: 'ON', value: 1 },
    ],
  },
  {
    label: 'VAMPIRE',
    dvar: 'bw_rule_vampire',
    desc: 'Drains -2 HP/s down to 15 HP floor; restores +25 HP per zombie kill.',
    whenItCounts: 'Live',
    opts: [
      { label: 'OFF', value: 0 },
      { label: 'ON', value: 1 },
    ],
  },
  {
    label: 'DIFFICULTY',
    dvar: 'bw_rule_difficulty',
    desc: 'Scales outgoing player damage multiplier against zombies.',
    whenItCounts: 'Live',
    opts: [
      { label: 'NORMAL (1.0x)', value: 0 },
      { label: 'EASY (1.5x)', value: 1 },
      { label: 'HARD (0.8x)', value: 2 },
      { label: 'EXTREME (0.6x)', value: 3 },
    ],
  },
  {
    label: 'START ROUND',
    dvar: 'bw_rule_start_round',
    desc: 'Sets opening round plus round × 1,000 starting points (capped at 100,000 pts).',
    whenItCounts: 'First round start only',
    opts: [
      { label: 'ROUND 1', value: 0 },
      { label: 'ROUND 10', value: 10 },
      { label: 'ROUND 25', value: 25 },
      { label: 'ROUND 50', value: 50 },
      { label: 'ROUND 100', value: 100 },
      { label: 'ROUND 255', value: 255 },
    ],
  },
  {
    label: 'POWER-UP DROPS',
    dvar: 'bw_rule_drops',
    desc: 'Adds extra power-up drop rolls on top of stock zombie drops.',
    whenItCounts: 'Live (extra drops on top of stock)',
    opts: [
      { label: 'NORMAL', value: 0 },
      { label: 'MORE (5%/kill)', value: 1 },
      { label: 'LOTS (15%/kill)', value: 2 },
    ],
  },
];

// Exact critical Kronos technical gotchas from ANTIGRAVITY_BO7_HANDOFF & CLAUDE_HANDOFF
export const KRONOS_GOTCHAS: KronosGotcha[] = [
  {
    id: 'gotcha-acts-hash',
    title: 'Never drop manual acts.exe .gscc files into scripts\\compiled\\',
    symptom: 'gsc: link ... failed (-2) aborts Kronos GSC linker loop due to 0x0000000000000000 script name hash.',
    fix: 'Always compile-test into %TEMP% and leave scripts\\compiled\\ empty so Kronos compiles .gsc -> .gscc on launch with authentic hashes.',
    sourceDoc: 'ANTIGRAVITY_BO7_HANDOFF.md',
  },
  {
    id: 'gotcha-dvar-crash',
    title: 'Startup crash cod25-cod.exe+a914414 on latched engine dvars',
    symptom: 'Immediate startup crash when calling Dvar.SetDvarString on native integer/latched dvars (party_maxplayers, sv_maxclients, com_maxclients) during early Lua load.',
    fix: 'Use Engine.ExecNow("set party_maxplayers ...", 0) only when triggered interactively.',
    sourceDoc: 'ANTIGRAVITY_BO7_HANDOFF.md',
  },
  {
    id: 'gotcha-mouse-4k',
    title: 'Mouse clicks misaligned at 1440p / 4K in LUI',
    symptom: 'LUI.UIRoot.QueueInput ignores mouse; QueueMouseInput delivers window pixels (2560x1440) while LUI draws in 1920x1080 units.',
    fix: 'Scale via RootPixelsToUnits / pixelsTo1080p inside QueueMouseInput and always return a Lua boolean.',
    sourceDoc: 'ANTIGRAVITY_BO7_HANDOFF.md',
  },
  {
    id: 'gotcha-gsc-wait',
    title: 'Kronos GSC loses local variables across wait statements',
    symptom: 'Silent nil/corrupted state inside loops or autoexec scripts after any wait.',
    fix: 'Store persistent state on level.* or self.* only; defer nengine_store_* / setdvar out of autoexec into a level thread after level.gamemodebundle is defined.',
    sourceDoc: 'CLAUDE_HANDOFF.md',
  },
  {
    id: 'gotcha-give-named',
    title: 'zm_dm_give_named_fn calling convention & 18-bot spawning',
    symptom: 'Weapon grant fails if player is passed as first argument instead of self.',
    fix: 'Call on player entity as self: p [[ level.zm_dm_give_named_fn ]](wname). Spawn 18 bots via level.bot_funcs["bots_spawn"](count, team, &cb) after raising party_maxplayers to 18.',
    sourceDoc: 'ANTIGRAVITY_BO7_HANDOFF.md',
  },
  {
    id: 'gotcha-scarab-collision',
    title: 'zm_sat_scarab collision crash vs zm_sat_firefly host',
    symptom: 'zm_sat_scarab in Directed/Guided mode (gt=zm_guided) throws 0xc0000005 ("collision: 4 tiles were missing from built worlds").',
    fix: 'Keep Ashes of the Damned (zm_sat_firefly) as verified survival host until native Havok collision tile serialization clears Blocker #5.',
    sourceDoc: 'CLAUDE_HANDOFF.md',
  },
];

// Exact Steam App 1938090 depots from install_*.bat files
export const STEAM_DEPOTS: DepotManifestEntry[] = [
  { pack: 'Zombies', depotId: '4085097', manifestId: '8274763178703616603', installedLocally: true },
  { pack: 'Zombies', depotId: '4085096', manifestId: '5321560636191814492', installedLocally: true },
  { pack: 'Zombies', depotId: '4085079', manifestId: '3873151052960831502', installedLocally: true },
  { pack: 'Zombies', depotId: '4085077', manifestId: '7779915912462183087', installedLocally: true },
  { pack: 'Zombies', depotId: '5092424', manifestId: '4535629253245344069', installedLocally: true },
  { pack: 'Warzone', depotId: '2278284', manifestId: '4057137807799911775', installedLocally: false },
  { pack: 'Multiplayer', depotId: '4085128', manifestId: '4481592489556551884', installedLocally: false },
  { pack: 'Multiplayer', depotId: '4085127', manifestId: '6329265834529252883', installedLocally: false },
  { pack: 'Multiplayer', depotId: '4085111', manifestId: '7609476797596275912', installedLocally: false },
  { pack: 'Multiplayer', depotId: '4085098', manifestId: '6211860833867871078', installedLocally: false },
  { pack: 'Multiplayer', depotId: '5092425', manifestId: '1355830956517463092', installedLocally: false },
  { pack: 'Campaign', depotId: '4098669', manifestId: '6526385639908902861', installedLocally: false },
  { pack: 'Campaign', depotId: '4098668', manifestId: '70898899935997720', installedLocally: false },
  { pack: 'Campaign', depotId: '4085132', manifestId: '2186653859153498824', installedLocally: false },
  { pack: 'Campaign', depotId: '5092426', manifestId: '4988215358019026924', installedLocally: false },
  { pack: 'Campaign', depotId: '4085129', manifestId: '6368288161973800695', installedLocally: false },
];

export const PLAYLIST_ROW_MAP = [
  { mod: 'blackwater_lake', scope: 'Workshop Survival', rows: '1000000200..203', host: 'zm_sat_firefly' },
  { mod: 'rex_arena', scope: 'Workshop Boss Arena', rows: '1000000206..207', host: 'zm_sat_firefly' },
  { mod: 'blackwing_station', scope: 'Blackwing Outbreak', rows: '1000000300..303, 320..321', host: 'zm_sat_firefly (bw_station_active=1)' },
  { mod: 'mustafar_survival', scope: 'Mustafar Survival', rows: '1000000304..307, 322..323', host: 'zm_sat_firefly (BO3 repair active)' },
  { mod: 'harvest_feast_survival', scope: 'Harvest Feast Survival', rows: '1000000308..311, 324..325', host: 'zm_sat_firefly' },
  { mod: 'blackwing_menu', scope: '8-Tab Menu Tile (F7)', rows: '1000000340..343', host: '314 Heroes, 212 Perks, 312 PNGs' },
];

export const ENVIRONMENT_METADATA = {
  kronosRoot: 'C:\\BO7 Kronos\\cod25',
  installedFootprint: 'Zombies only (~90.4 GB, carryForward: false, imgui: true)',
  driver: 'Randgrid.sys (6,036,248 B, Kronos v1.41, lumen_randgrid_sat)',
  bo3ModTools: 'D:\\SteamLibrary\\steamapps\\common\\Call of Duty Black Ops III 455130\\',
  ccsEngine: 'cod26 engineVersion 13.4 · ccsRestrict 29836037_1870',
  ccsPatchPack: 'cod26\\main\\extccs\\56\\pack_patch_pc_13.4.29836037_1870.bin',
  hudThemeId: 'blackwing_hud (id = 990777, verified working live)',
};
