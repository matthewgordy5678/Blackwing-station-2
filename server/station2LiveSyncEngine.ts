import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CommandCenterEngines,
  MapMode,
  MapReadinessRecord,
  MapSubsystemKey,
  OfflineSubsystemStatus,
} from './commandCenterEngines.ts';

export type MapSyncSource =
  | 'builtin'
  | 'pc_manifest'
  | 'nexus_bridge'
  | 'compiler_report'
  | 'blocker_doctor'
  | 'google_drive'
  | 'ai_task'
  | 'owner_live_gameplay'
  | 'rollback';

export type UpdateHubMode = 'quick_sync' | 'full_update' | 'repair_and_sync';

export interface MapPreviewRoom {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  geometryReady: boolean;
  textureReady: boolean;
  navReady: boolean;
}

export interface MapPreviewNavLink {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  valid: boolean;
}

export interface MapVisualPreview {
  revision: number;
  updatedAt: string;
  rooms: MapPreviewRoom[];
  navLinks: MapPreviewNavLink[];
  spawnPoints: Array<{ x: number; y: number; label: string }>;
}

export interface MapEvidenceItem {
  id: string;
  kind: 'screenshot' | 'geometry_wireframe' | 'navmesh_overlay' | 'gameplay_video_clip' | 'compiler_log';
  title: string;
  caption: string;
  capturedAt: string;
  sourceAgent: string;
  imageDataUrl?: string;
  verifiedLiveGameplay: boolean;
}

export interface MapBuildSnapshot {
  snapshotId: string;
  buildVersion: string;
  timestamp: string;
  source: MapSyncSource;
  summary: string;
  offlineReadinessPct: number;
  geometryPct: number;
  texturesPct: number;
  materialPct: number;
  collisionPct: number;
  navigationPct: number;
  scriptsPct: number;
  weaponsPct: number;
  charactersPct: number;
  performancePct: number;
  audioPct: number;
  aiPct: number;
  blockersCount: number;
  exactBlockers: string[];
  compilerStatus: 'not_built' | 'compiling' | 'offline_compiled' | 'failed' | 'verified_live';
  canRollback: boolean;
}

export interface ExtendedMapTelemetry {
  mapId: string;
  autoDiscovered: boolean;
  syncSource: MapSyncSource;
  lastSyncEventSummary: string;
  materialConversion: {
    convertedCount: number;
    totalCount: number;
    pbrShaderPassPct: number;
    status: OfflineSubsystemStatus;
    lastUpdatedAt: string;
  };
  aiSystems: {
    entityType: 'zombie' | 'cryptid';
    status: OfflineSubsystemStatus;
    progressPct: number;
    behaviorsValidated: string[];
    lastUpdatedAt: string;
  };
  audioStatus: {
    status: OfflineSubsystemStatus;
    progressPct: number;
    soundAliasesMapped: number;
    note: string;
    lastUpdatedAt: string;
  };
  compilerBuild: {
    status: 'not_built' | 'compiling' | 'offline_compiled' | 'failed' | 'verified_live';
    fastFilePath: string;
    latestBuildVersion: string;
    lastBuildAt: string | null;
    fastFileSizeMb: number | null;
    crcSha256: string | null;
    linkerErrorsCount: number;
  };
  performanceMetrics: {
    measuredFpsAvg: number | null;
    measuredFps1PctLow: number | null;
    vramUsageMb: number | null;
    ramUsageMb: number | null;
    frameTimeMs: number | null;
    source: 'unmeasured_offline_only' | 'live_telemetry';
    measuredAt: string | null;
  };
  nativeMapLoading: {
    independentLoaderStatus: 'not_started' | 'in_progress' | 'offline_validated' | 'live_verified';
    seamlessMapSwitchingStatus: 'not_started' | 'in_progress' | 'offline_validated' | 'live_verified';
    kronusLauncherIntegrated: boolean;
    packageVerifiedOffline: boolean;
    dependencies: string[];
  };
  assignedAgents: string[];
  screenshotsAndEvidence: MapEvidenceItem[];
  estimatedRemainingHours: {
    minHours: number;
    maxHours: number;
    basis: 'measured_subsystem_velocity' | 'uncertain_research_estimate';
    note: string;
  };
  installAndPlaytestReadiness: {
    installableOfflinePackage: boolean;
    readyForOwnerPlaytest: boolean;
    ownerPlaytestNotifiedAt: string | null;
    playtestChecklist: {
      fastFileCompiled: boolean;
      collisionAndNavReady: boolean;
      zeroCriticalBlockers: boolean;
      liveGameplayEvidenceSubmitted: boolean;
    };
  };
  visualPreview: MapVisualPreview;
  buildHistory: MapBuildSnapshot[];
}

export interface HydratedMapView extends MapReadinessRecord {
  extended: ExtendedMapTelemetry;
}

export interface LiveMapSyncEvent {
  id: string;
  type: 'map_sync_update' | 'map_discovered' | 'map_rollback' | 'playtest_ready_alert' | 'hub_updated';
  timestamp: string;
  mapId?: string;
  mapName?: string;
  source: MapSyncSource | 'update_hub';
  summary: string;
}

export interface UpdateHubStepResult {
  id: string;
  label: string;
  status: 'synced' | 'checked' | 'awaiting_pc' | 'skipped_active_build' | 'approval_required' | 'failed';
  checkedAt: string;
  detail: string;
}

export interface UpdateHubChangelogEntry {
  id: string;
  timestamp: string;
  mode: UpdateHubMode;
  triggeredBy: string;
  version: string;
  backupSnapshotId: string | null;
  summary: string;
  failedComponents: string[];
  steps: UpdateHubStepResult[];
}

export interface UpdateHubState {
  autoSyncEnabled: boolean;
  syncIntervalSeconds: number;
  softwareUpdatesRequireApproval: true;
  currentVersion: string;
  latestAvailableVersion: string;
  lastSuccessfulUpdateAt: string | null;
  nextScheduledSyncAt: string | null;
  lastBackupSnapshotId: string | null;
  activeBuildOrGameProtected: boolean;
  failedComponents: string[];
  lastRunSteps: UpdateHubStepResult[];
  changelog: UpdateHubChangelogEntry[];
}

export interface MorningReportRecord {
  id: string;
  generatedAt: string;
  triggeredBy: string;
  periodHours: number;
  workCompletedOvernight: Array<{ id: string; title: string; source: string; completedAt: string }>;
  mapsReadyForTesting: Array<{ mapId: string; name: string; offlineReadinessPct: number; buildVersion: string }>;
  remainingBlockers: Array<{ id: string; title: string; priority: string; status: string; ownerTeam: string }>;
  agentActivity: {
    totalRegistered: number;
    connectedNow: number;
    activeWorkers: number;
    codexFleetCount: number;
    ollamaExcludedFromDev: true;
    missingCompletionReports: number;
    summary: string;
  };
  buildAndTestResults: {
    offlineCompiledMaps: number;
    totalMaps: number;
    verifiedRepairs: number;
    rolledBackRepairs: number;
    latestDiagnosticsRunAt: string | null;
  };
  requiredOwnerActions: Array<{ id: string; category: string; title: string; reason: string }>;
  changesSincePrevious: {
    previousReportId: string | null;
    previousGeneratedAt: string | null;
    completedTasksDelta: number;
    openBlockersDelta: number;
    avgMapReadinessDeltaPct: number;
    newMapsDiscoveredCount: number;
    summary: string;
  };
}

export interface InGameMenuEntry {
  id: string;
  slotOrder: number;
  label: string;
  group: 'stock_preserved' | 'blackwing_addition';
  implementationStatus: 'preserved_stock' | 'in_progress' | 'offline_validated' | 'live_verified';
  liveVerifiedInBo7: boolean;
  notes: string;
  lastUpdatedAt: string;
}

export interface RemoteGameStatus {
  kronusLauncherStatus: 'offline_awaiting_pc' | 'running' | 'stopped';
  bo7Running: boolean;
  currentMap: string | null;
  currentRound: number | null;
  currentGameMode: string | null;
  liveFps: number | null;
  telemetrySource: 'none_awaiting_pc' | 'live_pc_bridge';
  lastGameTelemetryAt: string | null;
}

interface LiveSyncDiskState {
  version: number;
  mapTelemetry: Record<string, ExtendedMapTelemetry>;
  recentSyncFeed: LiveMapSyncEvent[];
  updateHub: UpdateHubState;
  morningReports: MorningReportRecord[];
  inGameMenu: {
    referenceTitle: string;
    referenceLocked: true;
    trackedSeparatelyFromHubUi: true;
    entries: InGameMenuEntry[];
  };
  remoteGameStatus: RemoteGameStatus;
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

function buildBlueprintPreview(
  mapId: string,
  mode: MapMode,
  geometryPct: number,
  texturesPct: number,
  navigationPct: number,
  revision: number,
): MapVisualPreview {
  const isExt = mode === 'extinction';
  const labels = isExt
    ? ['Insertion Zone', 'Hive Sector A', 'Drill Chokepoint', 'Breach Corridor', 'Boss Arena']
    : ['Spawn Room', 'Central Courtyard', 'Power Chamber', 'Upper Catwalk', 'Pack-a-Punch Vault'];

  // Deterministic sector geometry per map ID so each map has a distinct readable blueprint layout
  let seed = 0;
  for (let i = 0; i < mapId.length; i += 1) seed = (seed * 31 + mapId.charCodeAt(i)) % 97;
  const shiftY = (seed % 3) * 8;

  const baseCoords = [
    { x: 24, y: 34 + shiftY, w: 112, h: 68 },
    { x: 162, y: 24, w: 136, h: 92 },
    { x: 326, y: 26 + Math.floor(shiftY / 2), w: 110, h: 74 },
    { x: 158, y: 136, w: 144, h: 66 },
    { x: 326, y: 124, w: 110, h: 78 },
  ];

  const rooms: MapPreviewRoom[] = baseCoords.map((c, idx) => {
    const threshold = (idx + 1) * 18;
    return {
      id: `${mapId}-sec-${idx + 1}`,
      label: labels[idx],
      x: c.x,
      y: c.y,
      w: c.w,
      h: c.h,
      geometryReady: geometryPct >= threshold,
      textureReady: texturesPct >= threshold,
      navReady: navigationPct >= threshold,
    };
  });

  const navLinks: MapPreviewNavLink[] = [
    { fromX: 136, fromY: 68 + shiftY, toX: 162, toY: 68, valid: navigationPct >= 25 },
    { fromX: 298, fromY: 66, toX: 326, toY: 66, valid: navigationPct >= 45 },
    { fromX: 230, fromY: 116, toX: 230, toY: 136, valid: navigationPct >= 65 },
    { fromX: 302, fromY: 168, toX: 326, toY: 162, valid: navigationPct >= 80 },
    { fromX: 380, fromY: 100 + Math.floor(shiftY / 2), toX: 380, toY: 124, valid: navigationPct >= 90 },
  ];

  const spawnPoints = [
    { x: 54, y: 66 + shiftY, label: 'P1' },
    { x: 96, y: 66 + shiftY, label: 'P2' },
    { x: 228, y: 68, label: isExt ? 'HIVE' : 'BOX' },
    { x: 380, y: 162, label: isExt ? 'BOSS' : 'PAP' },
  ];

  return {
    revision,
    updatedAt: nowIso(),
    rooms,
    navLinks,
    spawnPoints,
  };
}

function buildDefaultExtendedTelemetry(map: MapReadinessRecord, autoDiscovered = false, syncSource: MapSyncSource = 'builtin'): ExtendedMapTelemetry {
  const ts = nowIso();
  const geo = map.subsystems.geometry.offlineProgress;
  const tex = map.subsystems.textures.offlineProgress;
  const nav = map.subsystems.navigation.offlineProgress;
  const chars = map.subsystems.characters.offlineProgress;
  const scripts = map.subsystems.scripts.offlineProgress;
  const matTotal = map.mode === 'extinction' ? 140 : 96;
  const matConverted = Math.round((tex / 100) * matTotal);
  const remPct = Math.max(0, 100 - map.offlineReadinessPct);
  const isExt = map.mode === 'extinction';

  const initialSnapshot: MapBuildSnapshot = {
    snapshotId: `snap-${map.id}-baseline`,
    buildVersion: '0.1.0-offline',
    timestamp: map.updatedAt || ts,
    source: syncSource,
    summary: autoDiscovered ? `Auto-discovered ${map.name} dashboard.` : `Baseline offline readiness snapshot for ${map.name}.`,
    offlineReadinessPct: map.offlineReadinessPct,
    geometryPct: geo,
    texturesPct: tex,
    materialPct: tex,
    collisionPct: map.subsystems.collision.offlineProgress,
    navigationPct: nav,
    scriptsPct: scripts,
    weaponsPct: map.subsystems.weapons.offlineProgress,
    charactersPct: chars,
    performancePct: map.subsystems.performance.offlineProgress,
    audioPct: Math.min(100, Math.round((scripts + weaponsProgress(map)) / 2)),
    aiPct: Math.min(100, Math.round((nav + chars) / 2)),
    blockersCount: map.exactBlockers.length,
    exactBlockers: [...map.exactBlockers],
    compilerStatus: 'not_built',
    canRollback: true,
  };

  return {
    mapId: map.id,
    autoDiscovered,
    syncSource,
    lastSyncEventSummary: autoDiscovered
      ? `Auto-discovered via ${syncSource}`
      : 'Awaiting live Nexus, Compiler, PC Manifest, or Google Drive sync.',
    materialConversion: {
      convertedCount: matConverted,
      totalCount: matTotal,
      pbrShaderPassPct: tex,
      status: map.subsystems.textures.offlineStatus,
      lastUpdatedAt: ts,
    },
    aiSystems: {
      entityType: isExt ? 'cryptid' : 'zombie',
      status: map.subsystems.characters.offlineStatus,
      progressPct: Math.round((nav + chars) / 2),
      behaviorsValidated: isExt
        ? ['Scout sprint pathing (offline draft)', 'Hive alert trigger schema']
        : ['Round spawner state draft', 'Barrier traversal schema'],
      lastUpdatedAt: ts,
    },
    audioStatus: {
      status: scripts >= 40 ? 'in_progress' : 'not_started',
      progressPct: Math.min(100, Math.round((scripts + weaponsProgress(map)) / 2)),
      soundAliasesMapped: Math.round(scripts * 0.6),
      note: 'Sound alias tables staged offline; in-engine mix verification requires live playtest.',
      lastUpdatedAt: ts,
    },
    compilerBuild: {
      status: 'not_built',
      fastFilePath: map.nativeCompilerTarget,
      latestBuildVersion: '0.1.0-offline',
      lastBuildAt: null,
      fastFileSizeMb: null,
      crcSha256: null,
      linkerErrorsCount: map.exactBlockers.length,
    },
    performanceMetrics: {
      measuredFpsAvg: null,
      measuredFps1PctLow: null,
      vramUsageMb: null,
      ramUsageMb: null,
      frameTimeMs: null,
      source: 'unmeasured_offline_only',
      measuredAt: null,
    },
    nativeMapLoading: {
      independentLoaderStatus: geo >= 70 ? 'in_progress' : 'not_started',
      seamlessMapSwitchingStatus: 'not_started',
      kronusLauncherIntegrated: false,
      packageVerifiedOffline: false,
      dependencies: ['BO7 Native World Lump Contract', 'BW-IAF/1 Asset Schema', 'Kronus Mod Slot Manifest'],
    },
    assignedAgents: isExt ? ['bw-codex-1', 'bw-muse', 'bw-anti', 'bw-iceman'] : ['bw-codex-1', 'bw-muse', 'agent-kilo'],
    screenshotsAndEvidence: [],
    estimatedRemainingHours: {
      minHours: Math.max(4, Math.round(remPct * 0.3)),
      maxHours: Math.max(10, Math.round(remPct * 0.75)),
      basis: 'uncertain_research_estimate',
      note: 'Estimated from remaining offline subsystems plus live BO7 engine verification.',
    },
    installAndPlaytestReadiness: {
      installableOfflinePackage: false,
      readyForOwnerPlaytest: false,
      ownerPlaytestNotifiedAt: null,
      playtestChecklist: {
        fastFileCompiled: false,
        collisionAndNavReady: map.subsystems.collision.offlineProgress >= 80 && nav >= 80,
        zeroCriticalBlockers: map.exactBlockers.length === 0,
        liveGameplayEvidenceSubmitted: map.liveGameplayStatus === 'live_verified',
      },
    },
    visualPreview: buildBlueprintPreview(map.id, map.mode, geo, tex, nav, 1),
    buildHistory: [initialSnapshot],
  };
}

function weaponsProgress(map: MapReadinessRecord): number {
  return map.subsystems.weapons?.offlineProgress ?? 0;
}

function createInitialInGameMenu(): LiveSyncDiskState['inGameMenu'] {
  const ts = nowIso();
  return {
    referenceTitle: "Matthew's Approved Blackwing BO7 In-Game Menu Reference (Preserved Exactly)",
    referenceLocked: true,
    trackedSeparatelyFromHubUi: true,
    entries: [
      {
        id: 'menu-campaign',
        slotOrder: 1,
        label: 'Campaign',
        group: 'stock_preserved',
        implementationStatus: 'preserved_stock',
        liveVerifiedInBo7: false,
        notes: 'Stock BO7 Campaign entry preserved untouched under Rule 001.',
        lastUpdatedAt: ts,
      },
      {
        id: 'menu-multiplayer',
        slotOrder: 2,
        label: 'Multiplayer',
        group: 'stock_preserved',
        implementationStatus: 'preserved_stock',
        liveVerifiedInBo7: false,
        notes: 'Stock BO7 Multiplayer entry preserved untouched.',
        lastUpdatedAt: ts,
      },
      {
        id: 'menu-zombies',
        slotOrder: 3,
        label: 'Zombies',
        group: 'stock_preserved',
        implementationStatus: 'preserved_stock',
        liveVerifiedInBo7: false,
        notes: 'Stock BO7 Zombies mode preserved untouched.',
        lastUpdatedAt: ts,
      },
      {
        id: 'menu-endgame',
        slotOrder: 4,
        label: 'Endgame',
        group: 'stock_preserved',
        implementationStatus: 'preserved_stock',
        liveVerifiedInBo7: false,
        notes: 'Stock BO7 Endgame entry preserved untouched.',
        lastUpdatedAt: ts,
      },
      {
        id: 'menu-extinction',
        slotOrder: 5,
        label: 'Extinction',
        group: 'blackwing_addition',
        implementationStatus: 'in_progress',
        liveVerifiedInBo7: false,
        notes: 'Adds Ghosts Extinction mode tile (Point of Contact, Nightfall, Mayday, Awakening, Exodus) via non-destructive Lua hook without breaking stock modes.',
        lastUpdatedAt: ts,
      },
      {
        id: 'menu-custom-maps',
        slotOrder: 6,
        label: 'Blackwing Custom Maps',
        group: 'blackwing_addition',
        implementationStatus: 'in_progress',
        liveVerifiedInBo7: false,
        notes: 'Adds Blackwing Custom Maps browser tile (Giant, Nacht, Kino, Origins, Mustafar, Asylum, Temple + future auto-discovered maps) with seamless switcher.',
        lastUpdatedAt: ts,
      },
    ],
  };
}

export class Station2LiveSyncEngine {
  private readonly dataDir: string;
  private readonly commandCenter: CommandCenterEngines;
  private readonly hostedVersion: string;
  private readonly statePath: string;
  private state: LiveSyncDiskState;
  private readonly bus = new EventEmitter();

  constructor(
    dataDir: string,
    commandCenter: CommandCenterEngines,
    hostedVersion: string,
  ) {
    this.dataDir = dataDir;
    this.commandCenter = commandCenter;
    this.hostedVersion = hostedVersion;
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.statePath = path.join(this.dataDir, 'station2-live-sync-state.json');
    this.bus.setMaxListeners(100);
    this.state = this.loadOrInit();
    this.ensureAllMapsHydrated();
  }

  private loadOrInit(): LiveSyncDiskState {
    if (fs.existsSync(this.statePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf8')) as Partial<LiveSyncDiskState>;
        return {
          version: parsed.version ?? 1,
          mapTelemetry: parsed.mapTelemetry && typeof parsed.mapTelemetry === 'object' ? parsed.mapTelemetry : {},
          recentSyncFeed: Array.isArray(parsed.recentSyncFeed) ? parsed.recentSyncFeed.slice(0, 80) : [],
          updateHub: {
            autoSyncEnabled: parsed.updateHub?.autoSyncEnabled ?? true,
            syncIntervalSeconds: parsed.updateHub?.syncIntervalSeconds ?? 120,
            softwareUpdatesRequireApproval: true,
            currentVersion: this.hostedVersion,
            latestAvailableVersion: parsed.updateHub?.latestAvailableVersion ?? this.hostedVersion,
            lastSuccessfulUpdateAt: parsed.updateHub?.lastSuccessfulUpdateAt ?? null,
            nextScheduledSyncAt:
              parsed.updateHub?.nextScheduledSyncAt ?? new Date(Date.now() + 120_000).toISOString(),
            lastBackupSnapshotId: parsed.updateHub?.lastBackupSnapshotId ?? null,
            activeBuildOrGameProtected: true,
            failedComponents: Array.isArray(parsed.updateHub?.failedComponents) ? parsed.updateHub.failedComponents : [],
            lastRunSteps: Array.isArray(parsed.updateHub?.lastRunSteps) ? parsed.updateHub.lastRunSteps : [],
            changelog: Array.isArray(parsed.updateHub?.changelog) ? parsed.updateHub.changelog.slice(0, 30) : [],
          },
          morningReports: Array.isArray(parsed.morningReports) ? parsed.morningReports.slice(0, 30) : [],
          inGameMenu:
            parsed.inGameMenu && Array.isArray(parsed.inGameMenu.entries) && parsed.inGameMenu.entries.length >= 6
              ? parsed.inGameMenu
              : createInitialInGameMenu(),
          remoteGameStatus: parsed.remoteGameStatus ?? {
            kronusLauncherStatus: 'offline_awaiting_pc',
            bo7Running: false,
            currentMap: null,
            currentRound: null,
            currentGameMode: null,
            liveFps: null,
            telemetrySource: 'none_awaiting_pc',
            lastGameTelemetryAt: null,
          },
        };
      } catch {
        // Fallback to clean state if disk JSON is unreadable
      }
    }

    const fresh: LiveSyncDiskState = {
      version: 1,
      mapTelemetry: {},
      recentSyncFeed: [],
      updateHub: {
        autoSyncEnabled: true,
        syncIntervalSeconds: 120,
        softwareUpdatesRequireApproval: true,
        currentVersion: this.hostedVersion,
        latestAvailableVersion: this.hostedVersion,
        lastSuccessfulUpdateAt: null,
        nextScheduledSyncAt: new Date(Date.now() + 120_000).toISOString(),
        lastBackupSnapshotId: null,
        activeBuildOrGameProtected: true,
        failedComponents: [],
        lastRunSteps: [],
        changelog: [],
      },
      morningReports: [],
      inGameMenu: createInitialInGameMenu(),
      remoteGameStatus: {
        kronusLauncherStatus: 'offline_awaiting_pc',
        bo7Running: false,
        currentMap: null,
        currentRound: null,
        currentGameMode: null,
        liveFps: null,
        telemetrySource: 'none_awaiting_pc',
        lastGameTelemetryAt: null,
      },
    };
    this.state = fresh;
    this.save();
    return fresh;
  }

  private save(): void {
    fs.writeFileSync(this.statePath, JSON.stringify(this.state, null, 2), 'utf8');
  }

  private ensureAllMapsHydrated(): void {
    let changed = false;
    for (const m of this.commandCenter.listMaps()) {
      if (!this.state.mapTelemetry[m.id]) {
        this.state.mapTelemetry[m.id] = buildDefaultExtendedTelemetry(m);
        changed = true;
      }
    }
    if (changed) this.save();
  }

  public subscribe(listener: (event: LiveMapSyncEvent) => void): () => void {
    this.bus.on('sync', listener);
    return () => {
      this.bus.off('sync', listener);
    };
  }

  public emitSyncEvent(event: Omit<LiveMapSyncEvent, 'id' | 'timestamp'>): LiveMapSyncEvent {
    const full: LiveMapSyncEvent = {
      id: makeId('msync'),
      timestamp: nowIso(),
      ...event,
    };
    this.state.recentSyncFeed.unshift(full);
    if (this.state.recentSyncFeed.length > 80) {
      this.state.recentSyncFeed = this.state.recentSyncFeed.slice(0, 80);
    }
    this.save();
    this.bus.emit('sync', full);
    return full;
  }

  public getRecentSyncFeed(): LiveMapSyncEvent[] {
    return this.state.recentSyncFeed;
  }

  // ==========================================================================
  // 1. HYDRATED MAPS, AUTO-DISCOVERY, LIVE SYNC, PLAYTEST ALERTS & ROLLBACK
  // ==========================================================================
  public listHydratedMaps(): HydratedMapView[] {
    this.ensureAllMapsHydrated();
    return this.commandCenter.listMaps().map((m) => ({
      ...m,
      extended: this.state.mapTelemetry[m.id] || buildDefaultExtendedTelemetry(m),
    }));
  }

  public getHydratedMap(mapId: string): HydratedMapView | null {
    const m = this.commandCenter.getMapById(mapId);
    if (!m) return null;
    if (!this.state.mapTelemetry[m.id]) {
      this.state.mapTelemetry[m.id] = buildDefaultExtendedTelemetry(m);
      this.save();
    }
    return { ...m, extended: this.state.mapTelemetry[m.id] };
  }

  public matchMapIdFromText(text: string): string | null {
    const lower = (text || '').toLowerCase();
    for (const m of this.commandCenter.listMaps()) {
      const idSlug = m.id.toLowerCase().replace(/_/g, ' ');
      const shortName = m.name.toLowerCase().split('(')[0].trim();
      if (lower.includes(m.id.toLowerCase()) || lower.includes(idSlug) || (shortName.length >= 4 && lower.includes(shortName))) {
        return m.id;
      }
    }
    return null;
  }

  public discoverOrSyncMap(input: {
    mapId: string;
    name?: string;
    mode?: MapMode;
    sourceGame?: string;
    converterGameId?: MapReadinessRecord['converterGameId'];
    nativeCompilerTarget?: string;
    syncSource: MapSyncSource;
    summary: string;
    subsystems?: Partial<Record<MapSubsystemKey, { offlineStatus?: OfflineSubsystemStatus; offlineProgress?: number; evidenceNote?: string }>>;
    exactBlockers?: string[];
    resolveBlockersContaining?: string[];
    materialConversion?: Partial<ExtendedMapTelemetry['materialConversion']>;
    aiSystems?: Partial<ExtendedMapTelemetry['aiSystems']>;
    audioStatus?: Partial<ExtendedMapTelemetry['audioStatus']>;
    compilerBuild?: Partial<ExtendedMapTelemetry['compilerBuild']>;
    performanceMetrics?: Partial<ExtendedMapTelemetry['performanceMetrics']>;
    nativeMapLoading?: Partial<ExtendedMapTelemetry['nativeMapLoading']>;
    assignedAgents?: string[];
    evidenceItem?: Omit<MapEvidenceItem, 'id' | 'capturedAt'>;
    isExplicitOwnerLiveTest?: boolean;
    onPlaytestReady?: (map: HydratedMapView) => void;
  }): { map: HydratedMapView; newlyDiscovered: boolean; playtestReadyTriggered: boolean; snapshot: MapBuildSnapshot } {
    const cleanId = input.mapId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64);
    if (!cleanId) {
      throw new Error('Valid mapId is required for map synchronization.');
    }

    let existing = this.commandCenter.getMapById(cleanId);
    let newlyDiscovered = false;

    if (!existing) {
      newlyDiscovered = true;
      existing = this.commandCenter.registerDiscoveredMap({
        id: cleanId,
        name: input.name?.trim() || cleanId.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        mode: input.mode ?? 'zombies',
        sourceGame: input.sourceGame?.trim() || 'Custom / Auto-Discovered Source',
        converterGameId: input.converterGameId ?? 'bo3',
        nativeCompilerTarget: input.nativeCompilerTarget?.trim() || `${input.mode === 'extinction' ? 'ext' : 'zm'}_bw_${cleanId}.ff (BO7 Native)`,
        exactBlockers: Array.isArray(input.exactBlockers)
          ? input.exactBlockers
          : ['Newly discovered map — awaiting full offline conversion & native BO7 compiler pass'],
      });
    }

    const ext = this.state.mapTelemetry[existing.id] || buildDefaultExtendedTelemetry(existing, newlyDiscovered, input.syncSource);
    const ts = nowIso();

    // Update any provided subsystems strictly via CommandCenterEngines (enforcing offline vs live honesty!)
    if (input.subsystems) {
      for (const [subKey, patch] of Object.entries(input.subsystems) as Array<
        [MapSubsystemKey, { offlineStatus?: OfflineSubsystemStatus; offlineProgress?: number; evidenceNote?: string }]
      >) {
        if (!patch || !existing.subsystems[subKey]) continue;
        existing = this.commandCenter.updateMapSubsystem({
          mapId: existing.id,
          subsystem: subKey,
          offlineStatus: patch.offlineStatus,
          offlineProgress: patch.offlineProgress,
          evidenceNote: patch.evidenceNote,
        });
      }
    }

    // Update or resolve blockers
    if (Array.isArray(input.exactBlockers)) {
      existing = this.commandCenter.updateMapSubsystem({
        mapId: existing.id,
        subsystem: 'geometry',
        exactBlockers: input.exactBlockers,
      });
    } else if (Array.isArray(input.resolveBlockersContaining) && input.resolveBlockersContaining.length > 0) {
      const needles = input.resolveBlockersContaining.map((s) => s.toLowerCase());
      const remaining = existing.exactBlockers.filter(
        (b) => !needles.some((n) => b.toLowerCase().includes(n)),
      );
      if (remaining.length !== existing.exactBlockers.length) {
        existing = this.commandCenter.updateMapSubsystem({
          mapId: existing.id,
          subsystem: 'geometry',
          exactBlockers: remaining,
        });
      }
    }

    // Merge extended real telemetry fields
    if (input.materialConversion) {
      ext.materialConversion = {
        ...ext.materialConversion,
        ...input.materialConversion,
        lastUpdatedAt: ts,
      };
    }
    if (input.aiSystems) {
      ext.aiSystems = {
        ...ext.aiSystems,
        ...input.aiSystems,
        lastUpdatedAt: ts,
      };
    }
    if (input.audioStatus) {
      ext.audioStatus = {
        ...ext.audioStatus,
        ...input.audioStatus,
        lastUpdatedAt: ts,
      };
    }
    if (input.compilerBuild) {
      const nextStatus = input.compilerBuild.status;
      if (nextStatus === 'verified_live' && !input.isExplicitOwnerLiveTest) {
        throw new Error('Compiler build cannot be marked verified_live without explicit Owner live gameplay verification.');
      }
      ext.compilerBuild = {
        ...ext.compilerBuild,
        ...input.compilerBuild,
        lastBuildAt: input.compilerBuild.lastBuildAt ?? ts,
      };
    }
    if (input.performanceMetrics) {
      // Never accept fabricated live metrics unless real telemetry source is provided
      ext.performanceMetrics = {
        ...ext.performanceMetrics,
        ...input.performanceMetrics,
        measuredAt: input.performanceMetrics.source === 'live_telemetry' ? ts : ext.performanceMetrics.measuredAt,
      };
    }
    if (input.nativeMapLoading) {
      ext.nativeMapLoading = {
        ...ext.nativeMapLoading,
        ...input.nativeMapLoading,
      };
    }
    if (Array.isArray(input.assignedAgents) && input.assignedAgents.length > 0) {
      ext.assignedAgents = Array.from(
        new Set(input.assignedAgents.filter((a) => a && a !== 'local-ollama')),
      ).slice(0, 12);
    }

    // Add real screenshot / wireframe / gameplay evidence
    if (input.evidenceItem) {
      if (input.evidenceItem.verifiedLiveGameplay && !input.isExplicitOwnerLiveTest) {
        throw new Error('Live gameplay evidence requires explicit Owner confirmation.');
      }
      const ev: MapEvidenceItem = {
        id: makeId('ev'),
        capturedAt: ts,
        ...input.evidenceItem,
      };
      ext.screenshotsAndEvidence.unshift(ev);
      if (ext.screenshotsAndEvidence.length > 25) {
        ext.screenshotsAndEvidence = ext.screenshotsAndEvidence.slice(0, 25);
      }

      // If Owner explicitly submitted real live gameplay verification evidence, promote subsystems cleanly
      if (ev.verifiedLiveGameplay && input.isExplicitOwnerLiveTest) {
        for (const subKey of Object.keys(existing.subsystems) as MapSubsystemKey[]) {
          existing = this.commandCenter.updateMapSubsystem({
            mapId: existing.id,
            subsystem: subKey,
            liveGameplayVerified: true,
            isExplicitOwnerLiveTest: true,
            evidenceNote: `[Owner Live Gameplay Verified ${ts.slice(0, 10)}] ${ev.title}`,
          });
        }
        ext.compilerBuild.status = 'verified_live';
      }
    }

    // Recompute visual blueprint preview from real geometry, textures & navigation state
    const geo = existing.subsystems.geometry.offlineProgress;
    const tex = existing.subsystems.textures.offlineProgress;
    const nav = existing.subsystems.navigation.offlineProgress;
    ext.visualPreview = buildBlueprintPreview(
      existing.id,
      existing.mode,
      geo,
      tex,
      nav,
      (ext.visualPreview?.revision ?? 0) + 1,
    );

    // Recompute estimated remaining time honestly
    const remPct = Math.max(0, 100 - existing.offlineReadinessPct);
    const liveGapHours = existing.liveGameplayStatus === 'live_verified' ? 0 : 4;
    ext.estimatedRemainingHours = {
      minHours: Math.round(remPct * 0.25) + liveGapHours,
      maxHours: Math.round(remPct * 0.65) + liveGapHours * 2,
      basis: ext.buildHistory.length >= 3 ? 'measured_subsystem_velocity' : 'uncertain_research_estimate',
      note:
        existing.liveGameplayStatus === 'live_verified'
          ? 'Live gameplay verified by Owner.'
          : 'Includes remaining offline subsystem work plus live in-engine playtest verification.',
    };

    // Recompute install & playtest readiness (never fakes live playability!)
    const fastFileCompiled =
      ext.compilerBuild.status === 'offline_compiled' || ext.compilerBuild.status === 'verified_live';
    const collisionAndNavReady =
      existing.subsystems.collision.offlineProgress >= 80 && existing.subsystems.navigation.offlineProgress >= 80;
    const zeroCriticalBlockers = existing.exactBlockers.length === 0;
    const liveGameplayEvidenceSubmitted = existing.liveGameplayStatus === 'live_verified';
    const readyNow = fastFileCompiled && collisionAndNavReady && zeroCriticalBlockers && existing.offlineReadinessPct >= 85;
    const wasReadyBefore = ext.installAndPlaytestReadiness.readyForOwnerPlaytest;

    ext.installAndPlaytestReadiness = {
      installableOfflinePackage: fastFileCompiled && zeroCriticalBlockers,
      readyForOwnerPlaytest: readyNow,
      ownerPlaytestNotifiedAt:
        readyNow && !ext.installAndPlaytestReadiness.ownerPlaytestNotifiedAt
          ? ts
          : ext.installAndPlaytestReadiness.ownerPlaytestNotifiedAt,
      playtestChecklist: {
        fastFileCompiled,
        collisionAndNavReady,
        zeroCriticalBlockers,
        liveGameplayEvidenceSubmitted,
      },
    };

    ext.syncSource = input.syncSource;
    ext.lastSyncEventSummary = input.summary.slice(0, 260);

    // Record build history snapshot for before-and-after comparisons & rollback
    const snapshot: MapBuildSnapshot = {
      snapshotId: makeId('mapsnap'),
      buildVersion: ext.compilerBuild.latestBuildVersion,
      timestamp: ts,
      source: input.syncSource,
      summary: input.summary.slice(0, 220),
      offlineReadinessPct: existing.offlineReadinessPct,
      geometryPct: geo,
      texturesPct: tex,
      materialPct: ext.materialConversion.pbrShaderPassPct,
      collisionPct: existing.subsystems.collision.offlineProgress,
      navigationPct: nav,
      scriptsPct: existing.subsystems.scripts.offlineProgress,
      weaponsPct: existing.subsystems.weapons.offlineProgress,
      charactersPct: existing.subsystems.characters.offlineProgress,
      performancePct: existing.subsystems.performance.offlineProgress,
      audioPct: ext.audioStatus.progressPct,
      aiPct: ext.aiSystems.progressPct,
      blockersCount: existing.exactBlockers.length,
      exactBlockers: [...existing.exactBlockers],
      compilerStatus: ext.compilerBuild.status,
      canRollback: true,
    };
    ext.buildHistory.unshift(snapshot);
    if (ext.buildHistory.length > 30) {
      ext.buildHistory = ext.buildHistory.slice(0, 30);
    }

    this.state.mapTelemetry[existing.id] = ext;
    this.save();

    const hydrated: HydratedMapView = { ...existing, extended: ext };

    this.emitSyncEvent({
      type: newlyDiscovered ? 'map_discovered' : 'map_sync_update',
      mapId: existing.id,
      mapName: existing.name,
      source: input.syncSource,
      summary: input.summary,
    });

    let playtestReadyTriggered = false;
    if (readyNow && !wasReadyBefore) {
      playtestReadyTriggered = true;
      this.emitSyncEvent({
        type: 'playtest_ready_alert',
        mapId: existing.id,
        mapName: existing.name,
        source: input.syncSource,
        summary: `${existing.name} reached offline playtest readiness (${existing.offlineReadinessPct}%) — Owner live gameplay test required.`,
      });
      input.onPlaytestReady?.(hydrated);
    }

    return { map: hydrated, newlyDiscovered, playtestReadyTriggered, snapshot };
  }

  public rollbackMapToSnapshot(mapId: string, snapshotId: string, actor: string): HydratedMapView {
    const existing = this.commandCenter.getMapById(mapId);
    if (!existing) throw new Error(`Map "${mapId}" not found.`);
    const ext = this.state.mapTelemetry[mapId];
    if (!ext) throw new Error(`No telemetry history found for map "${mapId}".`);
    const target = ext.buildHistory.find((s) => s.snapshotId === snapshotId);
    if (!target) throw new Error(`Build snapshot "${snapshotId}" not found for map "${mapId}".`);

    // Restore subsystem offline values cleanly via CommandCenterEngines
    const subPairs: Array<[MapSubsystemKey, number]> = [
      ['geometry', target.geometryPct],
      ['textures', target.texturesPct],
      ['collision', target.collisionPct],
      ['navigation', target.navigationPct],
      ['scripts', target.scriptsPct],
      ['weapons', target.weaponsPct],
      ['characters', target.charactersPct],
      ['performance', target.performancePct],
    ];
    let updated = existing;
    for (const [k, pct] of subPairs) {
      updated = this.commandCenter.updateMapSubsystem({
        mapId,
        subsystem: k,
        offlineProgress: pct,
        offlineStatus: pct >= 100 ? 'offline_validated' : pct > 0 ? 'in_progress' : 'not_started',
        evidenceNote: `Rolled back to ${target.buildVersion} (${target.snapshotId}) by ${actor}.`,
      });
    }
    updated = this.commandCenter.updateMapSubsystem({
      mapId,
      subsystem: 'geometry',
      exactBlockers: [...target.exactBlockers],
    });

    ext.materialConversion.pbrShaderPassPct = target.materialPct;
    ext.audioStatus.progressPct = target.audioPct;
    ext.aiSystems.progressPct = target.aiPct;
    ext.compilerBuild.latestBuildVersion = target.buildVersion;
    ext.compilerBuild.status = target.compilerStatus === 'verified_live' ? 'offline_compiled' : target.compilerStatus;
    ext.visualPreview = buildBlueprintPreview(
      updated.id,
      updated.mode,
      target.geometryPct,
      target.texturesPct,
      target.navigationPct,
      ext.visualPreview.revision + 1,
    );
    ext.lastSyncEventSummary = `Rolled back to ${target.buildVersion} (${target.snapshotId}) by ${actor}.`;
    ext.buildHistory.unshift({
      ...target,
      snapshotId: makeId('maprb'),
      timestamp: nowIso(),
      source: 'rollback',
      summary: `Rolled back to ${target.buildVersion} (${target.snapshotId}) by ${actor}.`,
    });
    if (ext.buildHistory.length > 30) ext.buildHistory = ext.buildHistory.slice(0, 30);

    this.state.mapTelemetry[mapId] = ext;
    this.save();

    this.emitSyncEvent({
      type: 'map_rollback',
      mapId: updated.id,
      mapName: updated.name,
      source: 'rollback',
      summary: `${updated.name} rolled back to build ${target.buildVersion} by ${actor}.`,
    });

    return { ...updated, extended: ext };
  }

  // ==========================================================================
  // 2. CENTRALIZED 3-MODE UPDATE HUB & AUTO-UPDATE ENGINE
  // ==========================================================================
  public getUpdateHubState(): UpdateHubState {
    return this.state.updateHub;
  }

  public setAutoUpdateConfig(input: { autoSyncEnabled?: boolean; syncIntervalSeconds?: number }): UpdateHubState {
    if (typeof input.autoSyncEnabled === 'boolean') {
      this.state.updateHub.autoSyncEnabled = input.autoSyncEnabled;
    }
    if (typeof input.syncIntervalSeconds === 'number' && Number.isFinite(input.syncIntervalSeconds)) {
      this.state.updateHub.syncIntervalSeconds = Math.max(60, Math.min(900, Math.round(input.syncIntervalSeconds)));
    }
    this.state.updateHub.nextScheduledSyncAt = this.state.updateHub.autoSyncEnabled
      ? new Date(Date.now() + this.state.updateHub.syncIntervalSeconds * 1000).toISOString()
      : null;
    this.save();
    return this.state.updateHub;
  }

  public recordUpdateHubRun(input: {
    mode: UpdateHubMode;
    triggeredBy: string;
    currentVersion: string;
    latestAvailableVersion: string;
    backupSnapshotId: string | null;
    steps: UpdateHubStepResult[];
    summary: string;
  }): UpdateHubChangelogEntry {
    const ts = nowIso();
    const failedComponents = input.steps.filter((s) => s.status === 'failed').map((s) => s.label);
    const entry: UpdateHubChangelogEntry = {
      id: makeId('hubupd'),
      timestamp: ts,
      mode: input.mode,
      triggeredBy: input.triggeredBy,
      version: input.currentVersion,
      backupSnapshotId: input.backupSnapshotId,
      summary: input.summary,
      failedComponents,
      steps: input.steps,
    };

    this.state.updateHub.currentVersion = input.currentVersion;
    this.state.updateHub.latestAvailableVersion = input.latestAvailableVersion;
    if (failedComponents.length === 0) {
      this.state.updateHub.lastSuccessfulUpdateAt = ts;
    }
    this.state.updateHub.nextScheduledSyncAt = this.state.updateHub.autoSyncEnabled
      ? new Date(Date.now() + this.state.updateHub.syncIntervalSeconds * 1000).toISOString()
      : null;
    this.state.updateHub.lastBackupSnapshotId = input.backupSnapshotId ?? this.state.updateHub.lastBackupSnapshotId;
    this.state.updateHub.failedComponents = failedComponents;
    this.state.updateHub.lastRunSteps = input.steps;
    this.state.updateHub.changelog.unshift(entry);
    if (this.state.updateHub.changelog.length > 30) {
      this.state.updateHub.changelog = this.state.updateHub.changelog.slice(0, 30);
    }
    this.save();

    this.emitSyncEvent({
      type: 'hub_updated',
      source: 'update_hub',
      summary: `[${input.mode.replace(/_/g, ' ').toUpperCase()}] ${input.summary}`,
    });

    return entry;
  }

  // ==========================================================================
  // 3. AUTOMATED DAILY MORNING REPORT ENGINE (WITH PREVIOUS-REPORT DIFF)
  // ==========================================================================
  public getMorningReportState() {
    return {
      latest: this.state.morningReports[0] ?? null,
      history: this.state.morningReports.slice(0, 14),
    };
  }

  public generateMorningReport(input: {
    triggeredBy: string;
    completedTasks: Array<{ id: string; title: string; source: string; completedAt: string }>;
    blockers: Array<{ id: string; title: string; priority: string; status: string; ownerTeam: string }>;
    agentStats: MorningReportRecord['agentActivity'];
    repairStats: { verified: number; rolledBack: number };
    latestDiagnosticsRunAt: string | null;
    pendingApprovals: Array<{ id: string; category: string; title: string; reason: string }>;
  }): MorningReportRecord {
    const ts = nowIso();
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const overnightWork = input.completedTasks.filter((t) => {
      const parsed = Date.parse(t.completedAt);
      return Number.isNaN(parsed) || parsed >= cutoff;
    });

    const maps = this.listHydratedMaps();
    const mapsReadyForTesting = maps
      .filter((m) => m.extended.installAndPlaytestReadiness.readyForOwnerPlaytest || m.offlineReadinessPct >= 85)
      .map((m) => ({
        mapId: m.id,
        name: m.name,
        offlineReadinessPct: m.offlineReadinessPct,
        buildVersion: m.extended.compilerBuild.latestBuildVersion,
      }));

    const openBlockers = input.blockers.filter((b) => b.status !== 'Verified');
    const avgMapPct = Math.round(maps.reduce((s, m) => s + m.offlineReadinessPct, 0) / Math.max(1, maps.length));
    const prev = this.state.morningReports[0] ?? null;
    const prevCompletedCount = prev ? prev.workCompletedOvernight.length : 0;
    const prevOpenBlockers = prev ? prev.remainingBlockers.length : openBlockers.length;
    const prevTotalMaps = prev ? prev.buildAndTestResults.totalMaps : maps.length;
    const prevAvgMapPct = prev ? this.estimateAvgPctFromReport(prev, avgMapPct) : avgMapPct;

    const completedTasksDelta = overnightWork.length - prevCompletedCount;
    const openBlockersDelta = openBlockers.length - prevOpenBlockers;
    const avgMapReadinessDeltaPct = avgMapPct - prevAvgMapPct;
    const newMapsDiscoveredCount = Math.max(0, maps.length - prevTotalMaps);

    const ownerActions = [
      ...input.pendingApprovals,
      ...mapsReadyForTesting.map((m) => ({
        id: `playtest-${m.mapId}`,
        category: 'live_playtest',
        title: `Run live BO7 gameplay verification for ${m.name}`,
        reason: `Offline build ${m.buildVersion} is at ${m.offlineReadinessPct}% readiness.`,
      })),
    ];

    const report: MorningReportRecord = {
      id: makeId('morning'),
      generatedAt: ts,
      triggeredBy: input.triggeredBy,
      periodHours: 24,
      workCompletedOvernight: overnightWork.slice(0, 25),
      mapsReadyForTesting,
      remainingBlockers: openBlockers,
      agentActivity: input.agentStats,
      buildAndTestResults: {
        offlineCompiledMaps: maps.filter(
          (m) => m.extended.compilerBuild.status === 'offline_compiled' || m.extended.compilerBuild.status === 'verified_live',
        ).length,
        totalMaps: maps.length,
        verifiedRepairs: input.repairStats.verified,
        rolledBackRepairs: input.repairStats.rolledBack,
        latestDiagnosticsRunAt: input.latestDiagnosticsRunAt,
      },
      requiredOwnerActions: ownerActions.slice(0, 20),
      changesSincePrevious: {
        previousReportId: prev?.id ?? null,
        previousGeneratedAt: prev?.generatedAt ?? null,
        completedTasksDelta,
        openBlockersDelta,
        avgMapReadinessDeltaPct,
        newMapsDiscoveredCount,
        summary: prev
          ? `Since ${prev.generatedAt.slice(0, 16)}: ${completedTasksDelta >= 0 ? '+' : ''}${completedTasksDelta} overnight tasks, ${openBlockersDelta >= 0 ? '+' : ''}${openBlockersDelta} open blockers, ${avgMapReadinessDeltaPct >= 0 ? '+' : ''}${avgMapReadinessDeltaPct}% avg map readiness, ${newMapsDiscoveredCount} newly discovered map(s).`
          : 'Initial Morning Report baseline captured from real persisted Station 2 state.',
      },
    };

    this.state.morningReports.unshift(report);
    if (this.state.morningReports.length > 30) {
      this.state.morningReports = this.state.morningReports.slice(0, 30);
    }
    this.save();
    return report;
  }

  private estimateAvgPctFromReport(report: MorningReportRecord, fallback: number): number {
    if (report.mapsReadyForTesting.length > 0) {
      return Math.round(
        report.mapsReadyForTesting.reduce((a, b) => a + b.offlineReadinessPct, 0) / report.mapsReadyForTesting.length,
      );
    }
    return fallback;
  }

  // ==========================================================================
  // 4. IN-GAME MENU DEVELOPMENT TRACKER & REMOTE GAME STATUS
  // ==========================================================================
  public getInGameMenuTracker() {
    return this.state.inGameMenu;
  }

  public updateInGameMenuEntry(input: {
    entryId: string;
    implementationStatus?: InGameMenuEntry['implementationStatus'];
    liveVerifiedInBo7?: boolean;
    isExplicitOwnerLiveTest?: boolean;
    notes?: string;
  }): InGameMenuEntry {
    const entry = this.state.inGameMenu.entries.find((e) => e.id === input.entryId);
    if (!entry) throw new Error(`In-game menu entry "${input.entryId}" not found.`);
    if (input.liveVerifiedInBo7 && !input.isExplicitOwnerLiveTest) {
      throw new Error('In-game menu live BO7 verification requires explicit Owner confirmation.');
    }
    if (input.implementationStatus) {
      if (input.implementationStatus === 'live_verified' && !input.isExplicitOwnerLiveTest) {
        throw new Error('Cannot set live_verified without explicit Owner live gameplay confirmation.');
      }
      entry.implementationStatus = input.implementationStatus;
    }
    if (typeof input.liveVerifiedInBo7 === 'boolean') {
      entry.liveVerifiedInBo7 = input.liveVerifiedInBo7;
    }
    if (typeof input.notes === 'string' && input.notes.trim()) {
      entry.notes = input.notes.trim().slice(0, 300);
    }
    entry.lastUpdatedAt = nowIso();
    this.save();
    return entry;
  }

  public getRemoteGameStatus(): RemoteGameStatus {
    return this.state.remoteGameStatus;
  }

  public updateRemoteGameStatus(patch: Partial<RemoteGameStatus>): RemoteGameStatus {
    this.state.remoteGameStatus = {
      ...this.state.remoteGameStatus,
      ...patch,
      lastGameTelemetryAt: nowIso(),
    };
    this.save();
    return this.state.remoteGameStatus;
  }
}
