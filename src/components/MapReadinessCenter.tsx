import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Cpu,
  Flame,
  Gamepad2,
  GitCompare,
  History,
  Layers,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Volume2,
  Wrench,
} from 'lucide-react';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

type MapMode = 'zombies' | 'extinction';
type OfflineSubsystemStatus = 'not_started' | 'in_progress' | 'offline_validated' | 'blocked';

interface MapSubsystemState {
  key: string;
  label: string;
  offlineStatus: OfflineSubsystemStatus;
  offlineProgress: number;
  liveGameplayVerified: boolean;
  evidenceNote: string;
  lastUpdatedAt: string;
}

interface MapBuildSnapshot {
  snapshotId: string;
  buildVersion: string;
  timestamp: string;
  source: string;
  summary: string;
  overallProgressPct: number;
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
  compilerStatus: string;
  canRollback: boolean;
}

interface MapVisualPreview {
  revision: number;
  updatedAt: string;
  geometryLayerReady: boolean;
  textureLayerReady: boolean;
  navmeshLayerReady: boolean;
  rooms: Array<{
    id: string;
    label: string;
    x: number;
    y: number;
    w: number;
    h: number;
    textured: boolean;
    navReady: boolean;
  }>;
  navLinks: Array<{ x1: number; y1: number; x2: number; y2: number; validated: boolean }>;
  spawnPoints: Array<{ x: number; y: number; kind: 'player' | 'zombie' | 'cryptid' | 'objective' }>;
}

interface ExtendedMapTelemetry {
  mapId: string;
  autoDiscovered: boolean;
  syncSource: string;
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
    status: string;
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
    source: string;
    measuredAt: string | null;
  };
  nativeMapLoading: {
    independentLoaderStatus: OfflineSubsystemStatus;
    seamlessMapSwitchingStatus: OfflineSubsystemStatus;
    kronusLauncherIntegrated: boolean;
    packageVerifiedOffline: boolean;
    dependencies: string[];
  };
  assignedAgents: string[];
  screenshotsAndEvidence: Array<{
    id: string;
    kind: string;
    title: string;
    note: string;
    capturedAt: string;
    submittedBy: string;
    imageUrl?: string | null;
  }>;
  estimatedRemainingHours: {
    minHours: number;
    maxHours: number;
    basis: string;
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

interface HydratedMapRecord {
  id: string;
  name: string;
  mode: MapMode;
  sourceGame: string;
  converterGameId: 'waw' | 'bo1' | 'bo2' | 'bo3' | 'ghosts';
  nativeCompilerTarget: string;
  subsystems: Record<string, MapSubsystemState>;
  exactBlockers: string[];
  offlineReadinessPct: number;
  liveGameplayStatus: 'unverified_offline_only' | 'partial_live_check' | 'live_verified';
  liveGameplayNotes: string;
  lastConverterRunAt: string | null;
  lastSyncedReportId: string | null;
  updatedAt: string;
  extended?: ExtendedMapTelemetry;
}

interface MapReadinessCenterProps {
  onOpenInConverter?: (converterGameId: string, mapId: string) => void;
  defaultModeFilter?: 'all' | 'zombies' | 'extinction';
}

export const MapReadinessCenter: React.FC<MapReadinessCenterProps> = ({
  onOpenInConverter,
  defaultModeFilter = 'all',
}) => {
  const [maps, setMaps] = useState<HydratedMapRecord[]>([]);
  const [modeFilter, setModeFilter] = useState<'all' | 'zombies' | 'extinction'>(defaultModeFilter);
  const [selectedMapId, setSelectedMapId] = useState<string>('nacht');
  const [loading, setLoading] = useState(true);
  const [syncHealth, setSyncHealth] = useState<'live' | 'cached' | 'offline'>('cached');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Visual Preview layer toggles
  const [showTexturesLayer, setShowTexturesLayer] = useState(true);
  const [showNavLayer, setShowNavLayer] = useState(true);
  const [showSpawnsLayer, setShowSpawnsLayer] = useState(true);

  // Before/After comparison state
  const [compareBeforeId, setCompareBeforeId] = useState<string>('');
  const [compareAfterId, setCompareAfterId] = useState<string>('');

  // Auto-discover / register custom map form
  const [showDiscoverForm, setShowDiscoverForm] = useState(false);
  const [newMapId, setNewMapId] = useState('');
  const [newMapName, setNewMapName] = useState('');
  const [newMapMode, setNewMapMode] = useState<MapMode>('zombies');
  const [newMapSourceGame, setNewMapSourceGame] = useState('BO3 Custom Zombies');

  // Owner Live Gameplay Evidence form
  const [liveEvidenceNote, setLiveEvidenceNote] = useState('');
  const [liveMeasuredFps, setLiveMeasuredFps] = useState('');

  const loadMaps = useCallback(async () => {
    try {
      const res = await station2Fetch('/api/command-center/maps', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = (await res.json()) as { maps?: HydratedMapRecord[] };
        if (Array.isArray(data.maps)) {
          setMaps(data.maps);
          setLastSyncedAt(new Date().toISOString());
        }
      }
    } catch {
      setSyncHealth('offline');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMaps();
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/command-center/maps/stream');
      es.addEventListener('connected', () => setSyncHealth('live'));
      es.addEventListener('sync', () => {
        setSyncHealth('live');
        void loadMaps();
      });
      es.onerror = () => setSyncHealth('cached');
    } catch {
      setSyncHealth('cached');
    }
    const fallbackTimer = window.setInterval(() => void loadMaps(), 120_000);
    return () => {
      es?.close();
      window.clearInterval(fallbackTimer);
    };
  }, [loadMaps]);

  const visibleMaps = maps.filter((m) => (modeFilter === 'all' ? true : m.mode === modeFilter));
  const activeMap = visibleMaps.find((m) => m.id === selectedMapId) ?? visibleMaps[0] ?? null;
  const ext = activeMap?.extended;
  const history = ext?.buildHistory ?? [];

  useEffect(() => {
    if (history.length >= 2) {
      setCompareAfterId(history[0].snapshotId);
      setCompareBeforeId(history[history.length - 1].snapshotId);
    } else if (history.length === 1) {
      setCompareAfterId(history[0].snapshotId);
      setCompareBeforeId(history[0].snapshotId);
    }
  }, [activeMap?.id, history.length]);

  async function handleUpdateSubsystem(
    map: HydratedMapRecord,
    subKey: string,
    patch: { offlineStatus?: OfflineSubsystemStatus; offlineProgress?: number; evidenceNote?: string },
  ) {
    setBusyAction(`${map.id}:${subKey}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch(
        `/api/command-center/maps/${encodeURIComponent(map.id)}/subsystems/${encodeURIComponent(subKey)}`,
        {
          method: 'PATCH',
          headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(patch),
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        maps?: HydratedMapRecord[];
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Owner or approved Editor sign-in required to update subsystem readiness.');
      } else {
        if (Array.isArray(data.maps)) setMaps(data.maps);
        setNotice(`Synced ${map.name} (${subKey}) and updated visual blueprint & build history.`);
      }
    } catch {
      setErrorMsg('Failed to update map subsystem.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDiscoverMap(e: React.FormEvent) {
    e.preventDefault();
    if (!newMapId.trim()) return;
    setBusyAction('discover');
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/command-center/maps/sync', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          mapId: newMapId.trim(),
          name: newMapName.trim() || undefined,
          mode: newMapMode,
          sourceGame: newMapSourceGame.trim() || 'Custom Map Source',
          syncSource: 'pc_manifest',
          summary: `Discovered & initialized ${newMapName.trim() || newMapId.trim()} dashboard.`,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        map?: HydratedMapRecord;
        maps?: HydratedMapRecord[];
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Sign in as Owner or approved Editor to sync/register a new map.');
      } else {
        if (Array.isArray(data.maps)) setMaps(data.maps);
        if (data.map) setSelectedMapId(data.map.id);
        setNewMapId('');
        setNewMapName('');
        setShowDiscoverForm(false);
        setNotice(`Auto-discovered ${data.map?.name ?? 'map'} and generated its live readiness dashboard.`);
      }
    } catch {
      setErrorMsg('Network error registering discovered map.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRollback(mapId: string, snapshotId: string) {
    setBusyAction(`rb:${snapshotId}`);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch(`/api/command-center/maps/${encodeURIComponent(mapId)}/rollback`, {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ snapshotId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        maps?: HydratedMapRecord[];
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Owner authentication required for map build rollback.');
      } else {
        if (Array.isArray(data.maps)) setMaps(data.maps);
        setNotice(`Rolled back map state cleanly to snapshot ${snapshotId}.`);
      }
    } catch {
      setErrorMsg('Rollback request failed.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSubmitOwnerLiveEvidence(e: React.FormEvent) {
    e.preventDefault();
    if (!activeMap || liveEvidenceNote.trim().length < 10) return;
    setBusyAction('live-evidence');
    setErrorMsg(null);
    setNotice(null);
    try {
      const fpsVal = Number(liveMeasuredFps);
      const res = await station2Fetch('/api/command-center/maps/sync', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          mapId: activeMap.id,
          syncSource: 'owner_live_gameplay',
          isExplicitOwnerLiveTest: true,
          summary: `Owner live BO7 gameplay verification: ${liveEvidenceNote.trim()}`,
          performanceMetrics:
            Number.isFinite(fpsVal) && fpsVal > 0
              ? { measuredFpsAvg: Math.round(fpsVal), source: 'live_bo7_telemetry' }
              : undefined,
          evidenceItem: {
            kind: 'gameplay_evidence',
            title: `Live BO7 Gameplay Verification (${activeMap.name})`,
            note: liveEvidenceNote.trim(),
            submittedBy: 'Owner',
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        maps?: HydratedMapRecord[];
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Only the Hub Owner can submit live BO7 gameplay verification.');
      } else {
        if (Array.isArray(data.maps)) setMaps(data.maps);
        setLiveEvidenceNote('');
        setLiveMeasuredFps('');
        setNotice(`Recorded Owner live BO7 gameplay evidence for ${activeMap.name}.`);
      }
    } catch {
      setErrorMsg('Failed submitting live gameplay evidence.');
    } finally {
      setBusyAction(null);
    }
  }

  const beforeSnap = history.find((h) => h.snapshotId === compareBeforeId) ?? history[history.length - 1] ?? null;
  const afterSnap = history.find((h) => h.snapshotId === compareAfterId) ?? history[0] ?? null;
  const zombiesCount = maps.filter((m) => m.mode === 'zombies').length;
  const extinctionCount = maps.filter((m) => m.mode === 'extinction').length;

  return (
    <div className="space-y-5">
      {/* Header, Live SSE Status & Map Selector */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
                <Layers className="h-5 w-5 text-red-500 shrink-0" />
                <span>Live Automatic Map Synchronization System</span>
              </h2>
              <span
                className={`inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase ${
                  syncHealth === 'live'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : syncHealth === 'offline'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                <Radio className="h-3 w-3" />
                {syncHealth === 'live'
                  ? 'LIVE SSE AUTO-SYNC'
                  : syncHealth === 'offline'
                    ? 'OFFLINE'
                    : 'CACHED (2-MIN FALLBACK)'}
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Auto-updates from Nexus Bridge, compiler reports, Blocker Doctor, PC manifests &amp; Google Drive. Tracks all {maps.length} maps + auto-discovers new custom maps without page reloads.
              {lastSyncedAt && (
                <span className="ml-2 font-mono text-[11px] tabular-nums">
                  Last sync: {new Date(lastSyncedAt).toLocaleTimeString()}
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowDiscoverForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 text-red-500" />
              Discover / Sync New Map
            </button>
            <button
              type="button"
              onClick={() => void loadMaps()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* Optional Auto-Discovery Registration Form */}
        {showDiscoverForm && (
          <form
            onSubmit={(e) => void handleDiscoverMap(e)}
            className="rounded-lg border border-red-500/35 bg-[var(--bw-surface-alt)] p-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-4"
          >
            <input
              type="text"
              value={newMapId}
              onChange={(e) => setNewMapId(e.target.value)}
              placeholder="Map slug (e.g. der_eisendrache)"
              required
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            />
            <input
              type="text"
              value={newMapName}
              onChange={(e) => setNewMapName(e.target.value)}
              placeholder="Display name (e.g. Der Eisendrache)"
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            />
            <div className="flex gap-2">
              <select
                value={newMapMode}
                onChange={(e) => setNewMapMode(e.target.value as MapMode)}
                className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1.5 text-xs text-[var(--bw-text)]"
              >
                <option value="zombies">Zombies</option>
                <option value="extinction">Extinction</option>
              </select>
              <input
                type="text"
                value={newMapSourceGame}
                onChange={(e) => setNewMapSourceGame(e.target.value)}
                placeholder="Source game"
                className="flex-1 min-w-0 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1.5 text-xs text-[var(--bw-text)]"
              />
            </div>
            <button
              type="submit"
              disabled={busyAction === 'discover'}
              className="rounded-md bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap disabled:opacity-50"
            >
              {busyAction === 'discover' ? 'Syncing...' : 'Generate Dashboard'}
            </button>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all' as const, label: `All Maps (${maps.length})` },
            { id: 'zombies' as const, label: `Custom Zombies (${zombiesCount})` },
            { id: 'extinction' as const, label: `Ghosts Extinction (${extinctionCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setModeFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                modeFilter === tab.id
                  ? 'bg-red-600 text-white'
                  : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Map Selector Grid with Mini Blueprint Preview Thumbnails */}
        {loading ? (
          <div className="text-xs text-[var(--bw-muted)] py-4">Loading live map synchronization state...</div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleMaps.map((m) => {
              const selected = activeMap?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMapId(m.id)}
                  className={`rounded-lg border p-3 text-left transition space-y-2 min-w-0 ${
                    selected
                      ? 'border-red-500 bg-red-500/10'
                      : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)] hover:border-red-500/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {m.mode === 'extinction' ? (
                          <Flame className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                        ) : (
                          <Gamepad2 className="h-3.5 w-3.5 text-red-500 shrink-0" />
                        )}
                        <span className="text-xs font-bold text-[var(--bw-text)] truncate">{m.name}</span>
                      </div>
                      <div className="text-[10px] font-mono text-[var(--bw-muted)] truncate">
                        {m.extended?.compilerBuild.latestBuildVersion ?? '0.1.0'} · {m.converterGameId.toUpperCase()} → BO7
                        {m.extended?.autoDiscovered ? ' · NEW' : ''}
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold text-[var(--bw-text)] tabular-nums shrink-0">
                      {m.offlineReadinessPct}%
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-[var(--bw-border)] overflow-hidden">
                    <div className="h-full bg-red-500 transition-all" style={{ width: `${m.offlineReadinessPct}%` }} />
                  </div>

                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                    <span
                      className={`truncate ${
                        m.liveGameplayStatus === 'live_verified'
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : m.extended?.installAndPlaytestReadiness.readyForOwnerPlaytest
                            ? 'text-sky-600 dark:text-sky-400 font-semibold'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {m.liveGameplayStatus === 'live_verified'
                        ? 'LIVE VERIFIED'
                        : m.extended?.installAndPlaytestReadiness.readyForOwnerPlaytest
                          ? 'READY FOR TEST'
                          : 'OFFLINE ONLY'}
                    </span>
                    <span className="text-[var(--bw-muted)] shrink-0 tabular-nums">
                      {m.exactBlockers.length} blocker(s)
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Full Live Readiness & Visual Blueprint Dashboard for Selected Map */}
      {activeMap && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-5">
          {/* Map Title & Metadata Strip */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className="text-red-600 dark:text-red-400 uppercase font-semibold">{activeMap.mode}</span>
                {ext?.autoDiscovered && (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                    <Sparkles className="h-3 w-3" /> AUTO-DISCOVERED
                  </span>
                )}
                <span className="text-[var(--bw-muted)]">• {activeMap.sourceGame}</span>
                <span className="text-[var(--bw-muted)]">• Target: {activeMap.nativeCompilerTarget}</span>
                <span className="text-[var(--bw-muted)] tabular-nums">
                  • Build {ext?.compilerBuild.latestBuildVersion ?? '0.1.0-offline'}
                </span>
              </div>
              <h3 className="font-display text-xl font-bold text-[var(--bw-text)]">{activeMap.name}</h3>
              {ext?.lastSyncEventSummary && (
                <p className="text-xs text-[var(--bw-muted)]">Latest sync: {ext.lastSyncEventSummary}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenInConverter && (
                <button
                  type="button"
                  onClick={() => onOpenInConverter(activeMap.converterGameId, activeMap.id)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 whitespace-nowrap"
                >
                  <Wrench className="h-3.5 w-3.5" />
                  Open in Universal Converter
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {notice && (
            <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {notice}
            </div>
          )}
          {errorMsg && (
            <div role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {/* 4-Column Extended Metrics Strip (Compiler, Performance/FPS, Material/AI/Audio, ETA & Agents) */}
          {ext && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-1">
                <div className="text-[11px] text-[var(--bw-muted)] font-medium">Compiler &amp; FastFile Build</div>
                <div className="font-mono text-sm font-bold text-[var(--bw-text)] uppercase">
                  {ext.compilerBuild.status.replace(/_/g, ' ')}
                </div>
                <div className="text-[11px] font-mono text-[var(--bw-muted)] tabular-nums">
                  v{ext.compilerBuild.latestBuildVersion} · {ext.compilerBuild.linkerErrorsCount} blocker(s)
                </div>
                <div className="text-[11px] text-[var(--bw-muted)]">
                  Loader: {ext.nativeMapLoading.independentLoaderStatus.replace(/_/g, ' ')} · Kronus:{' '}
                  {ext.nativeMapLoading.kronusLauncherIntegrated ? 'Integrated' : 'Pending'}
                </div>
              </div>

              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-1">
                <div className="text-[11px] text-[var(--bw-muted)] font-medium flex items-center justify-between">
                  <span>Performance, FPS &amp; Memory</span>
                  <Cpu className="h-3.5 w-3.5 text-sky-500" />
                </div>
                <div className="font-mono text-sm font-bold text-[var(--bw-text)] tabular-nums">
                  {ext.performanceMetrics.measuredFpsAvg != null
                    ? `${ext.performanceMetrics.measuredFpsAvg} FPS avg`
                    : 'Unmeasured (Offline Only)'}
                </div>
                <div className="text-[11px] font-mono text-[var(--bw-muted)]">
                  VRAM: {ext.performanceMetrics.vramUsageMb != null ? `${ext.performanceMetrics.vramUsageMb} MB` : 'Awaiting live test'} · RAM:{' '}
                  {ext.performanceMetrics.ramUsageMb != null ? `${ext.performanceMetrics.ramUsageMb} MB` : '—'}
                </div>
              </div>

              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-1">
                <div className="text-[11px] text-[var(--bw-muted)] font-medium flex items-center justify-between">
                  <span>Materials, AI &amp; Audio</span>
                  <Volume2 className="h-3.5 w-3.5 text-amber-500" />
                </div>
                <div className="font-mono text-xs text-[var(--bw-text)] tabular-nums">
                  Mats: {ext.materialConversion.convertedCount}/{ext.materialConversion.totalCount} ({ext.materialConversion.pbrShaderPassPct}%)
                </div>
                <div className="font-mono text-xs text-[var(--bw-text)] tabular-nums">
                  {ext.aiSystems.entityType === 'cryptid' ? 'Cryptid AI' : 'Zombie AI'}: {ext.aiSystems.progressPct}% · Audio: {ext.audioStatus.progressPct}%
                </div>
                <div className="text-[11px] text-[var(--bw-muted)]">
                  Sound aliases mapped: {ext.audioStatus.soundAliasesMapped}
                </div>
              </div>

              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-1">
                <div className="text-[11px] text-[var(--bw-muted)] font-medium flex items-center justify-between">
                  <span>Est. Remaining &amp; Assigned Agents</span>
                  <Clock className="h-3.5 w-3.5 text-emerald-500" />
                </div>
                <div className="font-mono text-sm font-bold text-[var(--bw-text)] tabular-nums">
                  {ext.estimatedRemainingHours.minHours}–{ext.estimatedRemainingHours.maxHours} hrs est.
                </div>
                <div className="text-[11px] font-mono text-sky-700 dark:text-sky-300 truncate">
                  Agents: {ext.assignedAgents.join(', ')}
                </div>
                <div className="text-[11px] text-[var(--bw-muted)]">
                  Playtest Ready: {ext.installAndPlaytestReadiness.readyForOwnerPlaytest ? 'YES (Notify Owner)' : 'Not Yet'}
                </div>
              </div>
            </div>
          )}

          {/* Visual Map Preview (Live SVG Blueprint) + Before/After Comparison */}
          {ext && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-[var(--bw-text)] uppercase tracking-wider">
                      Visual Map Preview · Rev #{ext.visualPreview.revision}
                    </h4>
                    <p className="text-[11px] text-[var(--bw-muted)]">
                      Updates automatically as Geometry, Textures &amp; Navigation data sync from agents.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setShowTexturesLayer((v) => !v)}
                      className={`rounded px-2 py-0.5 font-mono border ${
                        showTexturesLayer
                          ? 'border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'border-[var(--bw-border)] text-[var(--bw-muted)]'
                      }`}
                    >
                      Textures
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowNavLayer((v) => !v)}
                      className={`rounded px-2 py-0.5 font-mono border ${
                        showNavLayer
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-[var(--bw-border)] text-[var(--bw-muted)]'
                      }`}
                    >
                      NavMesh
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSpawnsLayer((v) => !v)}
                      className={`rounded px-2 py-0.5 font-mono border ${
                        showSpawnsLayer
                          ? 'border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          : 'border-[var(--bw-border)] text-[var(--bw-muted)]'
                      }`}
                    >
                      Spawns
                    </button>
                  </div>
                </div>

                <div className="rounded-md border border-[var(--bw-border)] bg-zinc-950 p-2 overflow-hidden">
                  <svg viewBox="0 0 360 190" className="w-full h-44" role="img" aria-label={`Live blueprint preview for ${activeMap.name}`}>
                    <defs>
                      <pattern id="bw-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                        <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="0.7" />
                      </pattern>
                    </defs>
                    <rect width="360" height="190" fill="url(#bw-grid)" />
                    {ext.visualPreview.rooms.map((rm) => (
                      <g key={rm.id}>
                        <rect
                          x={rm.x}
                          y={rm.y}
                          width={rm.w}
                          height={rm.h}
                          rx="3"
                          fill={
                            showTexturesLayer && rm.textured
                              ? 'rgba(14,165,233,0.22)'
                              : 'rgba(100,116,139,0.12)'
                          }
                          stroke={rm.navReady ? '#10b981' : '#f59e0b'}
                          strokeWidth="1.5"
                        />
                        <text x={rm.x + 6} y={rm.y + 14} fill="#e2e8f0" fontSize="9" fontFamily="monospace">
                          {rm.label}
                        </text>
                      </g>
                    ))}
                    {showNavLayer &&
                      ext.visualPreview.navLinks.map((lnk, idx) => (
                        <line
                          key={idx}
                          x1={lnk.x1}
                          y1={lnk.y1}
                          x2={lnk.x2}
                          y2={lnk.y2}
                          stroke={lnk.validated ? '#34d399' : '#f59e0b'}
                          strokeDasharray={lnk.validated ? undefined : '4 3'}
                          strokeWidth="1.8"
                        />
                      ))}
                    {showSpawnsLayer &&
                      ext.visualPreview.spawnPoints.map((sp, idx) => (
                        <circle
                          key={idx}
                          cx={sp.x}
                          cy={sp.y}
                          r="4"
                          fill={
                            sp.kind === 'player'
                              ? '#38bdf8'
                              : sp.kind === 'objective'
                                ? '#facc15'
                                : '#ef4444'
                          }
                        />
                      ))}
                  </svg>
                </div>
              </div>

              {/* Before & After Comparison + Build History Rollback */}
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-[var(--bw-text)] uppercase tracking-wider flex items-center gap-1.5">
                    <GitCompare className="h-3.5 w-3.5 text-red-500" />
                    Before &amp; After Comparison · Build History ({history.length})
                  </h4>
                </div>

                {history.length >= 2 && beforeSnap && afterSnap && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <select
                        aria-label="Compare Before Build"
                        value={compareBeforeId}
                        onChange={(e) => setCompareBeforeId(e.target.value)}
                        className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1 text-[11px] font-mono text-[var(--bw-text)]"
                      >
                        {history.map((h) => (
                          <option key={h.snapshotId} value={h.snapshotId}>
                            Before: {h.buildVersion} ({h.overallProgressPct}%)
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Compare After Build"
                        value={compareAfterId}
                        onChange={(e) => setCompareAfterId(e.target.value)}
                        className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1 text-[11px] font-mono text-[var(--bw-text)]"
                      >
                        {history.map((h) => (
                          <option key={h.snapshotId} value={h.snapshotId}>
                            After: {h.buildVersion} ({h.overallProgressPct}%)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center font-mono text-[11px] tabular-nums">
                      {[
                        { label: 'Overall', delta: afterSnap.overallProgressPct - beforeSnap.overallProgressPct, after: `${afterSnap.overallProgressPct}%` },
                        { label: 'Geometry', delta: afterSnap.geometryPct - beforeSnap.geometryPct, after: `${afterSnap.geometryPct}%` },
                        { label: 'Textures', delta: afterSnap.texturesPct - beforeSnap.texturesPct, after: `${afterSnap.texturesPct}%` },
                        { label: 'Blockers', delta: afterSnap.blockersCount - beforeSnap.blockersCount, after: `${afterSnap.blockersCount}` },
                      ].map((metric) => (
                        <div key={metric.label} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2">
                          <div className="text-[10px] text-[var(--bw-muted)]">{metric.label}</div>
                          <div className="font-bold text-[var(--bw-text)]">{metric.after}</div>
                          <div
                            className={`text-[10px] ${
                              metric.delta === 0
                                ? 'text-[var(--bw-muted)]'
                                : (metric.label === 'Blockers' ? metric.delta < 0 : metric.delta > 0)
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {metric.delta > 0 ? `+${metric.delta}` : metric.delta}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Build History List with Owner Rollback */}
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {history.slice(0, 8).map((snap) => (
                    <div
                      key={snap.snapshotId}
                      className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-semibold text-[var(--bw-text)] truncate">
                          <History className="inline h-3 w-3 mr-1 text-[var(--bw-muted)]" />
                          {snap.buildVersion} · {snap.overallProgressPct}% · {snap.source}
                        </div>
                        <div className="text-[11px] text-[var(--bw-muted)] truncate">{snap.summary}</div>
                      </div>
                      <button
                        type="button"
                        disabled={busyAction === `rb:${snap.snapshotId}`}
                        onClick={() => void handleRollback(activeMap.id, snap.snapshotId)}
                        className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2 py-1 text-[11px] font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] shrink-0 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Rollback
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Offline vs Live Gameplay Honesty & Owner Live Verification Form */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-sky-500/35 bg-sky-500/10 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-sky-800 dark:text-sky-200">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" />
                  Offline Validation &amp; Native Map Loading
                </span>
                <span className="font-mono text-sm font-bold tabular-nums">{activeMap.offlineReadinessPct}%</span>
              </div>
              <p className="text-xs text-[var(--bw-muted)]">
                Seamless switching: {ext?.nativeMapLoading.seamlessMapSwitchingStatus.replace(/_/g, ' ') ?? 'not started'} · Package verified:{' '}
                {ext?.nativeMapLoading.packageVerifiedOffline ? 'YES' : 'Pending'}
              </p>
              {ext?.nativeMapLoading.dependencies && (
                <div className="text-[11px] font-mono text-[var(--bw-muted)]">
                  Dependencies: {ext.nativeMapLoading.dependencies.join(' · ')}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => void handleSubmitOwnerLiveEvidence(e)}
              className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-amber-800 dark:text-amber-200">
                <span className="flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4" />
                  Live BO7 Gameplay Verification (Owner Only)
                </span>
                <span className="font-mono text-xs font-bold uppercase">
                  {activeMap.liveGameplayStatus.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="text-[11px] text-[var(--bw-muted)]">{activeMap.liveGameplayNotes}</p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={liveEvidenceNote}
                  onChange={(e) => setLiveEvidenceNote(e.target.value)}
                  placeholder="Record live private-match gameplay evidence (Owner only)..."
                  className="flex-1 min-w-0 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1 text-xs text-[var(--bw-text)]"
                />
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={liveMeasuredFps}
                  onChange={(e) => setLiveMeasuredFps(e.target.value)}
                  placeholder="FPS"
                  className="w-20 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1 text-xs font-mono text-[var(--bw-text)]"
                />
                <button
                  type="submit"
                  disabled={busyAction === 'live-evidence' || liveEvidenceNote.trim().length < 10}
                  className="rounded bg-amber-600 hover:bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white whitespace-nowrap disabled:opacity-50"
                >
                  Verify Live
                </button>
              </div>
            </form>
          </div>

          {/* Exact Blockers */}
          <div className="rounded-lg border border-red-500/35 bg-red-500/5 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Exact Blockers Preventing {activeMap.name} From Becoming Playable ({activeMap.exactBlockers.length})
              </span>
            </div>
            {activeMap.exactBlockers.length === 0 ? (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">
                No open offline blockers recorded. Ready for Owner live gameplay verification.
              </p>
            ) : (
              <ul className="list-disc pl-5 space-y-1 text-xs text-[var(--bw-text-secondary)]">
                {activeMap.exactBlockers.map((blk, i) => (
                  <li key={i}>{blk}</li>
                ))}
              </ul>
            )}
          </div>

          {/* 8 Subsystems Breakdown */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {Object.values(activeMap.subsystems).map((sub) => {
              const isBusy = busyAction === `${activeMap.id}:${sub.key}`;
              const statusColor =
                sub.offlineStatus === 'offline_validated'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : sub.offlineStatus === 'blocked'
                    ? 'border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300'
                    : sub.offlineStatus === 'in_progress'
                      ? 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                      : 'border-slate-500/40 bg-slate-500/15 text-[var(--bw-muted)]';

              return (
                <div
                  key={sub.key}
                  className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--bw-text)]">{sub.label}</div>
                      <div className="text-[11px] font-mono text-[var(--bw-muted)] tabular-nums">
                        Offline: {sub.offlineProgress}% · Live: {sub.liveGameplayVerified ? 'VERIFIED' : 'NOT VERIFIED'}
                      </div>
                    </div>
                    <span className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase shrink-0 ${statusColor}`}>
                      {sub.offlineStatus.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-[var(--bw-border)] overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        sub.offlineStatus === 'blocked'
                          ? 'bg-red-500'
                          : sub.offlineStatus === 'offline_validated'
                            ? 'bg-emerald-500'
                            : 'bg-sky-500'
                      }`}
                      style={{ width: `${sub.offlineProgress}%` }}
                    />
                  </div>

                  <p className="text-xs text-[var(--bw-muted)] leading-relaxed">{sub.evidenceNote}</p>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {(['in_progress', 'offline_validated', 'blocked'] as OfflineSubsystemStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleUpdateSubsystem(activeMap, sub.key, {
                            offlineStatus: st,
                            offlineProgress:
                              st === 'offline_validated'
                                ? 100
                                : st === 'in_progress'
                                  ? Math.max(50, sub.offlineProgress)
                                  : sub.offlineProgress,
                          })
                        }
                        className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1 text-[11px] font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] disabled:opacity-50"
                      >
                        Mark {st.replace(/_/g, ' ')}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
