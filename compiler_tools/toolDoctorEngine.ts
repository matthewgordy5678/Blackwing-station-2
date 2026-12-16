export type ToolHealthStatus = 'GREEN' | 'YELLOW' | 'RED' | 'GRAY';

export type ToolCategory =
  | 'Compiler'
  | 'Converter'
  | 'Playtest & QA'
  | 'Map / Zone'
  | 'Lua / GSC'
  | 'Performance'
  | 'AI Bridge'
  | 'Migration & Backup';

export interface ToolDoctorEntry {
  id: string;
  name: string;
  source: 'Station 1' | 'Station 2' | 'Kronos';
  category: ToolCategory;
  language: 'Python' | 'TypeScript' | 'Lua' | 'GSC' | 'Batch' | 'PowerShell';
  path: string;
  status: ToolHealthStatus;
  runtimeVerified: boolean;
  offlineTestsPassed: boolean;
  dependenciesOk: boolean;
  duplicateOf?: string;
  assignedAgent: 'Google' | 'Anti' | 'Codex' | 'DeepSeek' | 'Muse' | 'Game Dev' | 'Kilo';
  issues: string[];
  lastCheckedAt: string;
  lastLog: string;
}

export interface InGameVerificationItem {
  id: string;
  number: number;
  label: string;
  category: 'Core Load' | 'Traversal & AI' | 'Combat & Progression' | 'Stability & FPS';
  status: ToolHealthStatus;
  offlineChecksSummary: string;
  liveRuntimeVerified: boolean;
  verifiedByOwner: boolean;
  runtimeEvidenceNote: string;
  verifiedAt: string | null;
}

export const INITIAL_TOOL_DOCTOR_ENTRIES: ToolDoctorEntry[] = [
  {
    id: 'td-p0-patch',
    name: 'BO7 FastFile Verifier & Manifest Guard (P0)',
    source: 'Station 2',
    category: 'Compiler',
    language: 'Python',
    path: 'compiler_tools/patches/blackwing_verified_fixes.patch',
    status: 'YELLOW',
    runtimeVerified: false,
    offlineTestsPassed: true,
    dependenciesOk: true,
    assignedAgent: 'Codex',
    issues: ['Awaiting live BO7 Kronos retail FastFile load test after isolated staging passes.'],
    lastCheckedAt: '2026-12-15T04:15:00Z',
    lastLog: '8/8 P0 malformed binary & atomic-replace regression tests passed offline.',
  },
  {
    id: 'td-p1-core',
    name: 'BO7 Native P1 Compiler Core',
    source: 'Station 2',
    category: 'Compiler',
    language: 'Python',
    path: 'compiler_tools/python/bw_bo7_p1_compiler_core.py',
    status: 'YELLOW',
    runtimeVerified: false,
    offlineTestsPassed: true,
    dependenciesOk: true,
    assignedAgent: 'DeepSeek',
    issues: ['Retail BO7 vertex/Havok binary headers remain UNVERIFIED_CONTRACT until Anti evidence lands.'],
    lastCheckedAt: '2026-12-15T04:15:00Z',
    lastLog: '12/12 P1 + Phases 6-12 offline tests passed.',
  },
  {
    id: 'td-universal-converter',
    name: 'Universal Game Converter (COD 1-BO7, Halo & Shooters — BW-IAF/1)',
    source: 'Station 2',
    category: 'Converter',
    language: 'Python',
    path: 'compiler_tools/python/bw_universal_cod_converter.py',
    status: 'YELLOW',
    runtimeVerified: false,
    offlineTestsPassed: true,
    dependenciesOk: true,
    assignedAgent: 'Google',
    issues: ['Stage 10 retail BO7 emission gated on 6 native format contracts.'],
    lastCheckedAt: '2026-12-15T04:18:00Z',
    lastLog: '14-stage BW-IAF/1 pipeline validated across all 22 COD titles (2003-2025), Halo MCC/Infinite & 7 shooter engines.',
  },
  {
    id: 'td-live-ingame-suite',
    name: 'Combined Live In-Game Tool Suite (All CODs, Halo & Shooters)',
    source: 'Station 2',
    category: 'Lua / GSC',
    language: 'Python',
    path: 'compiler_tools/python/bw_live_ingame_tool_bridge.py',
    status: 'YELLOW',
    runtimeVerified: false,
    offlineTestsPassed: true,
    dependenciesOk: true,
    assignedAgent: 'Game Dev',
    issues: ['Offline script generator ready; live private-match test tracked in Playtest Center.'],
    lastCheckedAt: '2026-12-15T04:20:00Z',
    lastLog: 'Unified F7 Rules, Asset Spawner, Collision Inspector, FPS Governor, Debugger & Map Hot-Swap bundle ready across 31 games.',
  },
  {
    id: 'td-6-contracts',
    name: '6 Native BO7 Format Contract Parsers',
    source: 'Station 2',
    category: 'Compiler',
    language: 'Python',
    path: 'compiler_tools/python/bw_bo7_native_format_contracts.py',
    status: 'YELLOW',
    runtimeVerified: false,
    offlineTestsPassed: true,
    dependenciesOk: true,
    assignedAgent: 'Anti',
    issues: ['Awaiting approved retail BO7 binary evidence payloads from Anti/Nexus.'],
    lastCheckedAt: '2026-12-15T04:16:00Z',
    lastLog: '5/5 contract parser & Nexus staging runner tests passed offline.',
  },
  {
    id: 'td-phases-6-12',
    name: 'Phases 6-12 FPS, Lighting, Testing & Self-Repair',
    source: 'Station 2',
    category: 'Performance',
    language: 'Python',
    path: 'compiler_tools/python/bw_bo7_phases_6_to_12.py',
    status: 'YELLOW',
    runtimeVerified: false,
    offlineTestsPassed: true,
    dependenciesOk: true,
    assignedAgent: 'Muse',
    issues: ['RTX 3060 12GB budgets are analytical offline estimates pending live Frame-Time capture.'],
    lastCheckedAt: '2026-12-15T04:15:00Z',
    lastLog: 'Analytical LOD, VRAM, navmesh repair, and self-repair checks passed.',
  },
  {
    id: 'td-kronos-zone-builder',
    name: 'BO7 Kronos Safe Zone Builder CLI',
    source: 'Kronos',
    category: 'Map / Zone',
    language: 'Python',
    path: 'scripts/bw_bo7_zone_builder.py',
    status: 'YELLOW',
    runtimeVerified: false,
    offlineTestsPassed: true,
    dependenciesOk: true,
    assignedAgent: 'Game Dev',
    issues: ['Requires local C:\\BO7 Kronos Oodle DLL + owner-approved test launch to promote to GREEN.'],
    lastCheckedAt: '2026-12-15T04:10:00Z',
    lastLog: '32-slot zone cap check & atomic output guard active.',
  },
  {
    id: 'td-kronos-preflight',
    name: 'BO7 Kronos Preflight & 32-Slot Auditor',
    source: 'Kronos',
    category: 'Playtest & QA',
    language: 'Python',
    path: 'scripts/bw_bo7_preflight_check.py',
    status: 'GREEN',
    runtimeVerified: true,
    offlineTestsPassed: true,
    dependenciesOk: true,
    assignedAgent: 'Muse',
    issues: [],
    lastCheckedAt: '2026-12-15T04:12:00Z',
    lastLog: 'Verified CLI runtime execution: checks stock safety, 32-slot cap, and path quoting.',
  },
  {
    id: 'td-nexus-bridge',
    name: 'Blackwing Nexus HTTP & Drive Bridge',
    source: 'Station 2',
    category: 'AI Bridge',
    language: 'TypeScript',
    path: 'server/nexusBridge.ts',
    status: 'GREEN',
    runtimeVerified: true,
    offlineTestsPassed: true,
    dependenciesOk: true,
    assignedAgent: 'Kilo',
    issues: [],
    lastCheckedAt: '2026-12-15T04:15:00Z',
    lastLog: 'Server runtime verified; automatic Google Drive fallback active when local PC offline.',
  },
  {
    id: 'td-station1-backup',
    name: 'Station 1 Pre-Migration Backup & 3-App Inventory',
    source: 'Station 1',
    category: 'Migration & Backup',
    language: 'Python',
    path: 'scripts/bw_station1_migrate_and_backup.py',
    status: 'GREEN',
    runtimeVerified: true,
    offlineTestsPassed: true,
    dependenciesOk: true,
    assignedAgent: 'Google',
    issues: [],
    lastCheckedAt: '2026-12-15T04:18:00Z',
    lastLog: 'Verified non-destructive backup and Drive Studio folder scanner.',
  },
  {
    id: 'td-s1-legacy-scarab-patcher',
    name: 'Legacy Station 1 Host-Map Hardcoder (zm_sat_scarab)',
    source: 'Station 1',
    category: 'Lua / GSC',
    language: 'Lua',
    path: 'legacy_station1/patch_zm_sat_scarab_only.lua',
    status: 'RED',
    runtimeVerified: false,
    offlineTestsPassed: false,
    dependenciesOk: false,
    assignedAgent: 'Game Dev',
    issues: [
      'Hardcoded zm_sat_scarab host-map lock breaks multi-map & Extinction workflows.',
      'Unquoted C:\\BO7 Kronos path fails when spaces exist.',
    ],
    lastCheckedAt: '2026-12-15T04:12:00Z',
    lastLog: 'Flagged RED by Tool Doctor — repair via Universal Map parameterizer or archive.',
  },
  {
    id: 'td-s1-duplicate-upgrader',
    name: 'Station 1 Duplicate Batch Upgrader (v1 copy)',
    source: 'Station 1',
    category: 'Compiler',
    language: 'Batch',
    path: 'legacy_station1/old_run_upgrade_copy.bat',
    status: 'GRAY',
    runtimeVerified: false,
    offlineTestsPassed: false,
    dependenciesOk: true,
    duplicateOf: 'scripts/run_bo7_upgrade_all_tools.bat',
    assignedAgent: 'Codex',
    issues: ['Consolidated duplicate — safely archived without deleting original file.'],
    lastCheckedAt: '2026-12-15T04:12:00Z',
    lastLog: 'Archived duplicate preserved in rollback folder.',
  },
];

export const INITIAL_INGAME_VERIFICATION_ITEMS: InGameVerificationItem[] = [
  {
    id: 'ig-01-launch',
    number: 1,
    label: 'Map loads and launches cleanly in BO7 private match',
    category: 'Core Load',
    status: 'YELLOW',
    offlineChecksSummary: 'Zone manifest & 32-slot cap passed offline; live private-match launch pending owner approval.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
  {
    id: 'ig-02-spawn',
    number: 2,
    label: 'Player spawns cleanly without void fall or stuck geometry',
    category: 'Core Load',
    status: 'YELLOW',
    offlineChecksSummary: 'Spawn node clearance verified in offline map tester; awaiting live spawn check.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
  {
    id: 'ig-03-floors-collision',
    number: 3,
    label: 'Floors, stairs, walls, and collision hulls behave accurately',
    category: 'Traversal & AI',
    status: 'YELLOW',
    offlineChecksSummary: 'Phase 10 offline geometry audit passed; Havok 2024 live collision pending.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
  {
    id: 'ig-04-zombies-ai',
    number: 4,
    label: 'Zombies / Cryptids spawn, pathfind, and navigate without stalling',
    category: 'Traversal & AI',
    status: 'YELLOW',
    offlineChecksSummary: 'Navmesh sector connectivity checked offline; live AI navigation unverified.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
  {
    id: 'ig-05-doors-blockers',
    number: 5,
    label: 'Buyable doors, debris, and zone unlocks open and update pathing',
    category: 'Traversal & AI',
    status: 'YELLOW',
    offlineChecksSummary: 'Phase 9 door trigger conversion audited offline.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
  {
    id: 'ig-06-weapons-audio',
    number: 6,
    label: 'Weapons, attachments, reload animations, and audio play cleanly',
    category: 'Combat & Progression',
    status: 'YELLOW',
    offlineChecksSummary: 'BW-IAF/1 weapon/xanim/sound mappings validated offline.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
  {
    id: 'ig-07-perks-pap',
    number: 7,
    label: 'Perks, Pack-a-Punch, Mystery Box, and Wallbuys function',
    category: 'Combat & Progression',
    status: 'YELLOW',
    offlineChecksSummary: 'Phase 9 perk/PAP script bindings audited offline.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
  {
    id: 'ig-08-traps-elevators',
    number: 8,
    label: 'Traps, teleporters, elevators, and Extinction drills/hives trigger properly',
    category: 'Combat & Progression',
    status: 'YELLOW',
    offlineChecksSummary: 'Interactive script entities parsed in offline audit.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
  {
    id: 'ig-09-power-ee',
    number: 9,
    label: 'Power switch, quests, relics, and custom Blackwing rules apply',
    category: 'Combat & Progression',
    status: 'YELLOW',
    offlineChecksSummary: 'Kronos DVAR rule menu script linted cleanly offline.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
  {
    id: 'ig-10-lighting-fx',
    number: 10,
    label: 'Original map lighting, textures, fog, fire, and lava FX preserved',
    category: 'Core Load',
    status: 'YELLOW',
    offlineChecksSummary: 'Phase 8 material/shader fidelity budget passed offline.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
  {
    id: 'ig-11-fps-rtx3060',
    number: 11,
    label: 'Sustained 60+ FPS floor (90-120+ target) on RTX 3060 12GB',
    category: 'Stability & FPS',
    status: 'YELLOW',
    offlineChecksSummary: 'Analytical RTX 3060 12GB budget passes; real live frame-time telemetry required.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
  {
    id: 'ig-12-vram-ram',
    number: 12,
    label: 'VRAM <= 10.2 GB and System RAM stable across rounds (no leaks)',
    category: 'Stability & FPS',
    status: 'YELLOW',
    offlineChecksSummary: 'Phase 11 zone streaming & resident budget modeled offline.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
  {
    id: 'ig-13-multiplayer-18p',
    number: 13,
    label: 'Co-op / private-match party sync and HUD overlays stay stable',
    category: 'Stability & FPS',
    status: 'YELLOW',
    offlineChecksSummary: 'Max-player slot config verified offline; live private-match co-op unverified.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
  {
    id: 'ig-14-clean-exit-rollback',
    number: 14,
    label: 'Clean match exit, restart, and one-click known-good rollback',
    category: 'Stability & FPS',
    status: 'YELLOW',
    offlineChecksSummary: 'Rollback snapshot & stock checksum verification tested offline.',
    liveRuntimeVerified: false,
    verifiedByOwner: false,
    runtimeEvidenceNote: '',
    verifiedAt: null,
  },
];

export function summarizeToolStatuses(tools: ToolDoctorEntry[]): Record<ToolHealthStatus, number> & { total: number } {
  const counts: Record<ToolHealthStatus, number> = { GREEN: 0, YELLOW: 0, RED: 0, GRAY: 0 };
  for (const t of tools) {
    counts[t.status] += 1;
  }
  return { ...counts, total: tools.length };
}

export function validateInGameVerificationPromotion(params: {
  targetStatus: ToolHealthStatus;
  ownerConfirmed: boolean;
  runtimeEvidenceNote: string;
}): { ok: boolean; error?: string } {
  if (params.targetStatus === 'GREEN') {
    if (!params.ownerConfirmed) {
      return {
        ok: false,
        error: 'Honesty Guard: Cannot mark an in-game system GREEN without explicit owner live playtest confirmation.',
      };
    }
    if (params.runtimeEvidenceNote.trim().length < 12) {
      return {
        ok: false,
        error: 'Honesty Guard: Provide concrete live private-match runtime evidence (e.g. map, round, measured FPS/log note, >= 12 chars) before promoting to GREEN.',
      };
    }
  }
  return { ok: true };
}
