import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  Layers,
  Play,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  COD_GAME_PROFILES,
  buildUniversalConversionPlan,
  getGamesByFranchise,
  type CodMode,
  type FpsTargetPreset,
  type UniversalConversionPlan,
} from '../../compiler_tools/universalCodConverter';
import { UniversalMapEditorPanel } from './UniversalMapEditorPanel';
import { MapReadinessCenter } from './MapReadinessCenter';
import { NativeZombiesCenterPanel } from './NativeZombiesCenterPanel';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

interface MapStudioViewProps {
  initialGameId?: string;
  initialMapId?: string;
}

export const MapStudioView: React.FC<MapStudioViewProps> = ({
  initialGameId = 'bo3',
  initialMapId,
}) => {
  const [studioTab, setStudioTab] = useState<'native-zombies' | 'readiness' | 'converter' | 'editor'>('native-zombies');
  const [franchiseFilter, setFranchiseFilter] = useState<'all' | 'cod' | 'halo' | 'shooter'>('all');
  const [gameSearch, setGameSearch] = useState('');
  const [gameId, setGameId] = useState(initialGameId);

  const selectedProfile = useMemo(
    () => COD_GAME_PROFILES.find((g) => g.gameId === gameId) ?? COD_GAME_PROFILES[0],
    [gameId],
  );
  const [mapId, setMapId] = useState(initialMapId || selectedProfile.sampleMaps[0].id);
  const [mode, setMode] = useState<CodMode>(selectedProfile.supportedModes[0]);
  const [fpsPreset, setFpsPreset] = useState<FpsTargetPreset>('preferred_90_120');
  const [sourcePath, setSourcePath] = useState('');
  const [clearanceGranted, setClearanceGranted] = useState(false);
  const [plan, setPlan] = useState<UniversalConversionPlan>(() =>
    buildUniversalConversionPlan({
      gameId: selectedProfile.gameId,
      mapId: initialMapId || selectedProfile.sampleMaps[0].id,
      mode: selectedProfile.supportedModes[0],
      fpsPreset: 'preferred_90_120',
    }),
  );
  const [loading, setLoading] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const visibleGames = useMemo(() => {
    const base = getGamesByFranchise(franchiseFilter);
    if (!gameSearch.trim()) return base;
    const q = gameSearch.toLowerCase();
    return base.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.shortName.toLowerCase().includes(q) ||
        g.engineId.toLowerCase().includes(q) ||
        String(g.releaseYear).includes(q),
    );
  }, [franchiseFilter, gameSearch]);

  const codCount = useMemo(() => COD_GAME_PROFILES.filter((g) => g.franchise === 'cod').length, []);

  function handleSelectGame(newGameId: string) {
    setGameId(newGameId);
    const prof = COD_GAME_PROFILES.find((g) => g.gameId === newGameId) ?? COD_GAME_PROFILES[0];
    setMapId(prof.sampleMaps[0].id);
    setMode(prof.supportedModes[0]);
  }

  async function handleGeneratePlan(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await station2Fetch('/api/converter/plan', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          gameId,
          mapId,
          mode,
          fpsPreset,
          sourcePath,
          extractionClearanceGranted: clearanceGranted,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { plan: UniversalConversionPlan };
        setPlan(data.plan);
      } else {
        setPlan(
          buildUniversalConversionPlan({
            gameId,
            mapId,
            mode,
            fpsPreset,
            sourcePath,
            extractionClearanceGranted: clearanceGranted,
          }),
        );
      }
    } catch {
      setPlan(
        buildUniversalConversionPlan({
          gameId,
          mapId,
          mode,
          fpsPreset,
          sourcePath,
          extractionClearanceGranted: clearanceGranted,
        }),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--bw-border)] pb-3">
        {[
          { id: 'native-zombies' as const, label: 'Native Zombies Map Pages' },
          { id: 'readiness' as const, label: '12-Map Live Readiness' },
          { id: 'converter' as const, label: `Universal Game Converter (${COD_GAME_PROFILES.length} Titles)` },
          { id: 'editor' as const, label: 'Visual Map Editor (Preview)' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStudioTab(tab.id)}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              studioTab === tab.id
                ? 'bg-red-600 text-white'
                : 'border border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {studioTab === 'native-zombies' ? (
        <NativeZombiesCenterPanel
          onOpenConverter={(convGameId, targetMapId) => {
            handleSelectGame(convGameId);
            setMapId(targetMapId);
            setStudioTab('converter');
          }}
        />
      ) : studioTab === 'readiness' ? (
        <MapReadinessCenter
          onOpenInConverter={(convGameId, targetMapId) => {
            handleSelectGame(convGameId);
            setMapId(targetMapId);
            setStudioTab('converter');
          }}
        />
      ) : studioTab === 'editor' ? (
        <UniversalMapEditorPanel />
      ) : (
        <>
          {/* Universal Call of Duty, Halo & Shooter Converter Wizard */}
          <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <h2 className="font-display text-lg font-bold text-[var(--bw-text)]">
                  Map Studio &amp; Universal Shooter Converter
                </h2>
                <p className="text-xs text-[var(--bw-muted)] max-w-3xl">
                  Convert locally owned maps across every Call of Duty (COD 1 2003 through BO7 2025), Halo MCC &amp; Infinite, CS2/Source, DOOM, Quake, Titanfall 2, Battlefield, Unreal shooters, or any glTF/FBX engine into BW-IAF/1 — zero stock edits.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono text-[var(--bw-muted)] tabular-nums shrink-0">
                <Cpu className="h-3.5 w-3.5 text-sky-500" />
                <span>RTX 3060 12GB</span>
                <span aria-hidden="true">·</span>
                <span>{COD_GAME_PROFILES.length} Titles</span>
              </div>
            </div>

            {/* Franchise Filter + Instant Search */}
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between border-t border-[var(--bw-border)] pt-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all' as const, label: `All Games (${COD_GAME_PROFILES.length})` },
                  { id: 'cod' as const, label: `Call of Duty: COD 1 → BO7 (${codCount})` },
                  { id: 'halo' as const, label: 'Halo Series (2)' },
                  { id: 'shooter' as const, label: 'Halo & Other Shooters (9)' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFranchiseFilter(f.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      franchiseFilter === f.id
                        ? 'bg-red-600 text-white'
                        : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="relative sm:w-64">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--bw-muted)]" />
                <input
                  type="search"
                  value={gameSearch}
                  onChange={(e) => setGameSearch(e.target.value)}
                  placeholder="Find COD 1, Halo, BO7, Source..."
                  aria-label="Filter games"
                  className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] pl-8 pr-3 py-1.5 text-xs text-[var(--bw-text)]"
                />
              </div>
            </div>

            {/* Source Game Selector Grid */}
            <div>
              <div className="mb-2 text-xs font-semibold text-[var(--bw-muted)]">
                1. Select Source Game ({visibleGames.length} shown)
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 max-h-64 overflow-y-auto pr-1">
                {visibleGames.map((g) => {
                  const active = g.gameId === gameId;
                  return (
                    <button
                      key={g.gameId}
                      type="button"
                      onClick={() => handleSelectGame(g.gameId)}
                      className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                        active
                          ? 'border-red-500 bg-red-500/10 text-[var(--bw-text)]'
                          : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold truncate">{g.shortName}</span>
                        <span className="font-mono text-[10px] tabular-nums opacity-80">{g.releaseYear}</span>
                      </div>
                      <div className="mt-0.5 truncate text-[10px] font-mono">
                        {g.engineId} · {g.adapterStatus}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Game Live Hook Bar */}
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="text-[var(--bw-text)]">
                <strong>{selectedProfile.title}</strong>
                <span aria-hidden="true"> · </span>
                <span className="font-mono text-[var(--bw-muted)]">{selectedProfile.engineId} / {selectedProfile.scriptVm}</span>
              </div>
              <div className="text-[var(--bw-muted)]">
                Live In-Game Hook: <span className="text-[var(--bw-text)] font-medium">{selectedProfile.liveHook.overlayType} ({selectedProfile.liveHook.hotkey})</span>
              </div>
            </div>

            {/* Conversion Form */}
            <form onSubmit={(e) => void handleGeneratePlan(e)} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <div>
                  <label htmlFor="conv-map-select" className="block text-xs font-medium text-[var(--bw-muted)] mb-1">
                    2. Map Preset or Custom Map ID
                  </label>
                  <select
                    id="conv-map-select"
                    value={mapId}
                    onChange={(e) => setMapId(e.target.value)}
                    className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs text-[var(--bw-text)]"
                  >
                    {selectedProfile.sampleMaps.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.id})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="conv-mode-select" className="block text-xs font-medium text-[var(--bw-muted)] mb-1">
                    3. Gameplay Mode
                  </label>
                  <select
                    id="conv-mode-select"
                    value={mode}
                    onChange={(e) => setMode(e.target.value as CodMode)}
                    className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs text-[var(--bw-text)]"
                  >
                    {selectedProfile.supportedModes.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="conv-fps-preset" className="block text-xs font-medium text-[var(--bw-muted)] mb-1">
                    4. RTX 3060 12GB Target
                  </label>
                  <select
                    id="conv-fps-preset"
                    value={fpsPreset}
                    onChange={(e) => setFpsPreset(e.target.value as FpsTargetPreset)}
                    className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs text-[var(--bw-text)]"
                  >
                    <option value="floor_60">60 FPS Floor (Max Fidelity)</option>
                    <option value="preferred_90_120">90–120+ FPS Preferred (Balanced LOD)</option>
                    <option value="stretch_144">144 FPS Stretch (Aggressive Batching)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="conv-source-path" className="block text-xs font-medium text-[var(--bw-muted)] mb-1">
                    Local Owned Install Path (Optional)
                  </label>
                  <input
                    id="conv-source-path"
                    type="text"
                    value={sourcePath}
                    onChange={(e) => setSourcePath(e.target.value)}
                    placeholder={`e.g., C:\\Games\\${selectedProfile.shortName}`}
                    className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs text-[var(--bw-text)]"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <label className="flex items-center gap-2 text-xs text-[var(--bw-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={clearanceGranted}
                    onChange={(e) => setClearanceGranted(e.target.checked)}
                    className="rounded border-[var(--bw-border)] accent-red-600"
                  />
                  <span>
                    Owner extraction clearance confirmed for locally owned {selectedProfile.shortName} files (Rule 001 safe)
                  </span>
                </label>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-red-500 disabled:opacity-60"
                >
                  <Play className="h-3.5 w-3.5" />
                  {loading ? 'Building BW-IAF/1 Plan...' : 'Generate BW-IAF/1 Conversion Plan'}
                </button>
              </div>
            </form>
          </section>

          {/* Active Conversion Plan Output (All 14 Modular Stages) */}
          <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
                  14-Stage BW-IAF/1 Pipeline: {plan.sourceGame.shortName} ({plan.mapId}) → BO7
                </h3>
                <p className="text-xs text-[var(--bw-muted)]">{plan.honestyNotice}</p>
              </div>
              <div
                className={`inline-flex items-center gap-1.5 text-xs font-mono font-semibold whitespace-nowrap shrink-0 ${
                  plan.nativeEmissionReady
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {plan.nativeEmissionReady ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <ShieldAlert className="h-4 w-4" />
                )}
                {plan.nativeEmissionReady
                  ? 'Native BO7 Ready'
                  : `${plan.unresolvedContracts.length} UNVERIFIED_CONTRACT Gates`}
              </div>
            </div>

            {/* Analytical RTX 3060 12GB Budget Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 border-y border-[var(--bw-border)] py-3">
              <div>
                <div className="text-[11px] text-[var(--bw-muted)]">Analytical Target FPS</div>
                <div className="mt-0.5 font-mono text-lg font-bold text-[var(--bw-text)] tabular-nums">
                  {plan.hardwareBudget.targetFps} FPS
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--bw-muted)]">VRAM Cap (12GB GPU)</div>
                <div className="mt-0.5 font-mono text-lg font-bold text-[var(--bw-text)] tabular-nums">
                  {(plan.hardwareBudget.vramCapMb / 1024).toFixed(1)} GB
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--bw-muted)]">Draw-Call Ceiling</div>
                <div className="mt-0.5 font-mono text-lg font-bold text-[var(--bw-text)] tabular-nums">
                  {plan.hardwareBudget.drawCallCap.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--bw-muted)]">LOD Decimation Chain</div>
                <div className="mt-0.5 font-mono text-xs font-semibold text-[var(--bw-text)] tabular-nums">
                  {plan.hardwareBudget.lodRatios.map((r) => `${Math.round(r * 100)}%`).join(' → ')}
                </div>
              </div>
            </div>

            {/* Local Python CLI Runner Command */}
            <div className="flex flex-col gap-2 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 sm:flex-row sm:items-center sm:justify-between">
              <code className="text-xs font-mono text-[var(--bw-text)] break-all">
                {plan.cliCommand}
              </code>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(plan.cliCommand);
                  setCopiedCmd(true);
                  window.setTimeout(() => setCopiedCmd(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--bw-text)] shrink-0 hover:bg-[var(--bw-surface-hover)]"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedCmd ? 'Copied' : 'Copy CLI'}
              </button>
            </div>

            {/* 14 Stages List */}
            <div className="grid grid-cols-1 gap-x-6 divide-y divide-[var(--bw-border)] md:grid-cols-2">
              {plan.stages.map((st) => {
                const isGated = st.status === 'gated_unverified_contract';
                const isWarn = st.status === 'warning' || st.status === 'needs_local_install';
                return (
                  <div key={st.stageId} className="py-3 space-y-1">
                    <div className="flex items-start justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--bw-text)]">
                        <span className="font-mono text-[var(--bw-muted)] mr-1.5 tabular-nums">
                          {String(st.stageNumber).padStart(2, '0')}.
                        </span>
                        {st.title}
                      </span>
                      <span
                        className={`font-mono text-[11px] font-semibold shrink-0 ${
                          isGated
                            ? 'text-red-700 dark:text-red-400'
                            : isWarn
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isGated ? 'UNVERIFIED_CONTRACT' : isWarn ? 'LOCAL / CLEARANCE' : 'IAF READY'}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--bw-muted)] leading-relaxed">{st.details}</p>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-xs text-[var(--bw-muted)] pt-1">
              <Layers className="h-3.5 w-3.5 text-red-500 shrink-0" />
              <span>
                Rule 001 active: stock game files are never modified; retail BO7 emission stays gated until verified contract evidence lands.
              </span>
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0 hidden sm:inline" />
            </div>
          </section>
        </>
      )}
    </div>
  );
};
