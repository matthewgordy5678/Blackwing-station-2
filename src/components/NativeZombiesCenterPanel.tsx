import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  History,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

interface NativeZombiesMapProfile {
  mapId: string;
  name: string;
  sourceGame: string;
  primaryGoal: 'native_independent';
  currentPlayableVersion: string;
  nativeVersion: {
    version: string;
    status: 'not_compiled' | 'compiled_unverified' | 'blocked_compiler' | 'live_verified';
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
    doors: string;
    perks: string;
    power: string;
    packAPunch: string;
    notes: string;
  };
  easterEggAndGameplayScripting: {
    progressPct: number;
    status: string;
    notes: string;
  };
  weaponsAndCharacterSupport: {
    weaponsMapped: string[];
    charactersMapped: string[];
    status: string;
  };
  telemetry: {
    measuredFpsAvg: number | null;
    measuredFps1PctLow: number | null;
    measuredVramGb: number | null;
    measuredRamGb: number | null;
    telemetrySource: string;
  };
  compilerBlockers: string[];
  assignedDevelopers: string[];
  screenshotsAndGameplayEvidence: Array<{
    id: string;
    capturedAt: string;
    caption: string;
    verifiedLiveBo7: boolean;
    pathOrUrl: string;
  }>;
  buildHistory: Array<{
    buildId: string;
    version: string;
    buildKind: 'native' | 'temporary_hybrid';
    timestamp: string;
    sha256: string | null;
    outcome: string;
    notes: string;
  }>;
  verifiedPackageDownload: {
    available: boolean;
    fileName: string | null;
    sha256: string | null;
    note: string;
  };
  installationReadiness: 'ready_to_play' | 'ready_to_install' | 'blocked_offline_only';
  rollbackOptions: Array<{
    backupId: string;
    label: string;
    createdAt: string;
    verified: boolean;
  }>;
  updatedAt: string;
}

interface ZombiesCenterPayload {
  ok: boolean;
  generatedAt: string;
  primaryGoalPolicy: string;
  summary: {
    totalMaps: number;
    nativeVerifiedCount: number;
    readyToPlayCount: number;
    readyToInstallCount: number;
    blockedOfflineCount: number;
    temporaryHybridCount: number;
  };
  maps: NativeZombiesMapProfile[];
}

export const NativeZombiesCenterPanel: React.FC<{
  onOpenConverter?: (gameId: string, mapId: string) => void;
}> = ({ onOpenConverter }) => {
  const [data, setData] = useState<ZombiesCenterPayload | null>(null);
  const [selectedMapId, setSelectedMapId] = useState<string>('kino');
  const [loading, setLoading] = useState(true);
  const [showRegister, setShowRegister] = useState(false);
  const [newMapId, setNewMapId] = useState('');
  const [newName, setNewName] = useState('');
  const [newSourceGame, setNewSourceGame] = useState('BO3');
  const [newDevs, setNewDevs] = useState('Kilo, Codex 2');
  const [statusMsg, setStatusMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadCenter = useCallback(async () => {
    setLoading(true);
    try {
      const res = await station2Fetch('/api/command-center/zombies-maps', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const json = (await res.json()) as ZombiesCenterPayload;
        setData(json);
        if (json.maps.length > 0 && !json.maps.some((m) => m.mapId === selectedMapId)) {
          setSelectedMapId(json.maps[0].mapId);
        }
      }
    } catch {
      // keep existing state
    } finally {
      setLoading(false);
    }
  }, [selectedMapId]);

  useEffect(() => {
    void loadCenter();
  }, [loadCenter]);

  async function handleRegisterMap(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await station2Fetch('/api/command-center/zombies-maps/register', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          mapId: newMapId.trim(),
          name: newName.trim(),
          sourceGame: newSourceGame.trim(),
          assignedDevelopers: newDevs
            .split(',')
            .map((d) => d.trim())
            .filter(Boolean),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        map?: NativeZombiesMapProfile;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.map) {
        setStatusMsg({ tone: 'err', text: json.error || 'Write authorization required to register custom maps.' });
      } else {
        setStatusMsg({ tone: 'ok', text: `Registered native Zombies map page: ${json.map.name}.` });
        setNewMapId('');
        setNewName('');
        setShowRegister(false);
        await loadCenter();
        setSelectedMapId(json.map.mapId);
      }
    } catch {
      setStatusMsg({ tone: 'err', text: 'Network error while registering Zombies map.' });
    } finally {
      setSubmitting(false);
    }
  }

  const activeMap = data?.maps.find((m) => m.mapId === selectedMapId) ?? data?.maps[0] ?? null;

  return (
    <div className="space-y-5">
      {/* Header & Summary Strip */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Layers className="h-5 w-5 text-red-500" />
              <span>Native Zombies Development Center</span>
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)] max-w-3xl">
              {data?.primaryGoalPolicy ??
                'Fully native independent BO7 maps are the primary development goal. Temporary hybrid builds are explicitly separated from native builds.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadCenter()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setShowRegister((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Register Custom Map
            </button>
          </div>
        </div>

        {statusMsg && (
          <div
            role={statusMsg.tone === 'err' ? 'alert' : 'status'}
            className={`rounded-md border px-3 py-2 text-xs ${
              statusMsg.tone === 'ok'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {showRegister && (
          <form
            onSubmit={(e) => void handleRegisterMap(e)}
            className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            <input
              type="text"
              required
              value={newMapId}
              onChange={(e) => setNewMapId(e.target.value)}
              placeholder="Map slug (e.g. mob-of-the-dead)"
              className="h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 text-xs text-[var(--bw-text)]"
            />
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Map display name"
              className="h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 text-xs text-[var(--bw-text)]"
            />
            <input
              type="text"
              value={newSourceGame}
              onChange={(e) => setNewSourceGame(e.target.value)}
              placeholder="Source game (e.g. BO2 / BO3)"
              className="h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 text-xs text-[var(--bw-text)]"
            />
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newDevs}
                onChange={(e) => setNewDevs(e.target.value)}
                placeholder="Assigned devs"
                className="h-9 flex-1 min-w-0 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 text-xs text-[var(--bw-text)]"
              />
              <button
                type="submit"
                disabled={submitting}
                className="h-9 rounded-md bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 shrink-0"
              >
                Save
              </button>
            </div>
          </form>
        )}

        {/* KPI Bar */}
        {data && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 border-t border-[var(--bw-border)] pt-3 text-xs">
            <div>
              <div className="text-[var(--bw-muted)]">Registered Maps</div>
              <div className="font-mono text-base font-bold tabular-nums text-[var(--bw-text)]">
                {data.summary.totalMaps}
              </div>
            </div>
            <div>
              <div className="text-[var(--bw-muted)]">Native Live Verified</div>
              <div className="font-mono text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {data.summary.nativeVerifiedCount}
              </div>
            </div>
            <div>
              <div className="text-[var(--bw-muted)]">Ready to Install</div>
              <div className="font-mono text-base font-bold tabular-nums text-sky-600 dark:text-sky-400">
                {data.summary.readyToInstallCount}
              </div>
            </div>
            <div>
              <div className="text-[var(--bw-muted)]">Temporary Hybrids</div>
              <div className="font-mono text-base font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {data.summary.temporaryHybridCount}
              </div>
            </div>
            <div>
              <div className="text-[var(--bw-muted)]">Blocked Offline Only</div>
              <div className="font-mono text-base font-bold tabular-nums text-red-600 dark:text-red-400">
                {data.summary.blockedOfflineCount}
              </div>
            </div>
          </div>
        )}

        {/* Individual Map Selector Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--bw-border)] pt-3" role="tablist" aria-label="Registered Native Zombies Maps">
          {(data?.maps ?? []).map((m) => {
            const active = m.mapId === activeMap?.mapId;
            return (
              <button
                key={m.mapId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedMapId(m.mapId)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-red-600 text-white'
                    : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                }`}
              >
                {m.name}
              </button>
            );
          })}
        </div>
      </section>

      {/* Dedicated Individual Map Page */}
      {activeMap && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between border-b border-[var(--bw-border)] pb-4">
            <div className="space-y-1">
              <div className="text-xs font-mono text-[var(--bw-muted)]">
                Source: {activeMap.sourceGame} · Primary Goal: Native Independent BO7 Map · Readiness:{' '}
                <strong
                  className={
                    activeMap.installationReadiness === 'ready_to_play'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : activeMap.installationReadiness === 'ready_to_install'
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-amber-600 dark:text-amber-400'
                  }
                >
                  {activeMap.installationReadiness.replace(/_/g, ' ').toUpperCase()}
                </strong>
              </div>
              <h3 className="font-display text-xl font-bold text-[var(--bw-text)]">{activeMap.name}</h3>
              <p className="text-xs text-[var(--bw-text-secondary)]">
                <strong>Current Playable Version:</strong> {activeMap.currentPlayableVersion}
              </p>
            </div>
            {onOpenConverter && (
              <button
                type="button"
                onClick={() => onOpenConverter('bo3', activeMap.mapId)}
                className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] shrink-0 self-start"
              >
                Open in Universal Converter
              </button>
            )}
          </div>

          {/* Native Primary Target vs Temporary Hybrid Workaround */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-emerald-700 dark:text-emerald-300">
                  PRIMARY GOAL — Native Independent Build
                </strong>
                <span className="font-mono text-[11px] text-[var(--bw-text)]">{activeMap.nativeVersion.version}</span>
              </div>
              <div className="font-mono text-[11px] text-[var(--bw-muted)]">
                Status: {activeMap.nativeVersion.status.replace(/_/g, ' ')} · Loads without stock host:{' '}
                {activeMap.nativeVersion.loadsIndependentlyWithoutStockHost ? 'YES' : 'NO (Blocked by Priority 4)'}
              </div>
              <p className="text-[var(--bw-text-secondary)]">{activeMap.nativeVersion.note}</p>
            </div>

            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-amber-800 dark:text-amber-300">
                  TEMPORARY WORKAROUND — Hybrid Build
                </strong>
                <span className="font-mono text-[11px] text-[var(--bw-text)]">
                  {activeMap.hybridVersion.version ?? 'None'}
                </span>
              </div>
              <div className="font-mono text-[11px] text-[var(--bw-muted)]">
                Status: {activeMap.hybridVersion.status.replace(/_/g, ' ')} · Never promoted as native release
              </div>
              <p className="text-[var(--bw-text-secondary)]">{activeMap.hybridVersion.note}</p>
            </div>
          </div>

          {/* Pipeline Progress Bars */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
            {[
              { label: 'Geometry Conversion', pct: activeMap.geometryConversionPct },
              { label: 'Texture Conversion', pct: activeMap.textureConversionPct },
              { label: 'Collision Progress', pct: activeMap.collisionProgressPct },
              { label: 'Nav & Zombie Pathing', pct: activeMap.navigationAndZombiePathingPct },
              { label: 'Easter Egg & Scripting', pct: activeMap.easterEggAndGameplayScripting.progressPct },
            ].map((bar) => (
              <div key={bar.label} className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[var(--bw-muted)] truncate">{bar.label}</span>
                  <span className="font-mono font-bold tabular-nums text-[var(--bw-text)]">{bar.pct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--bw-border)] overflow-hidden">
                  <div className="h-full bg-red-600" style={{ width: `${bar.pct}%` }} />
                </div>
              </div>
            ))}
          </div>

          {/* Core Gameplay Systems, Weapons/Characters, Telemetry */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 text-xs">
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-2">
              <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                <Wrench className="h-3.5 w-3.5 text-red-500" />
                Doors, Perks, Power &amp; Pack-a-Punch
              </div>
              <dl className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                <dt className="text-[var(--bw-muted)]">Doors:</dt>
                <dd className="text-[var(--bw-text)]">{activeMap.doorsPerksPowerPap.doors}</dd>
                <dt className="text-[var(--bw-muted)]">Perks:</dt>
                <dd className="text-[var(--bw-text)]">{activeMap.doorsPerksPowerPap.perks}</dd>
                <dt className="text-[var(--bw-muted)]">Power:</dt>
                <dd className="text-[var(--bw-text)]">{activeMap.doorsPerksPowerPap.power}</dd>
                <dt className="text-[var(--bw-muted)]">Pack-a-Punch:</dt>
                <dd className="text-[var(--bw-text)]">{activeMap.doorsPerksPowerPap.packAPunch}</dd>
              </dl>
              <p className="text-[11px] text-[var(--bw-muted)] border-t border-[var(--bw-border)] pt-2">
                {activeMap.doorsPerksPowerPap.notes}
              </p>
              <p className="text-[11px] text-[var(--bw-text-secondary)]">
                <strong>Scripting ({activeMap.easterEggAndGameplayScripting.status}):</strong>{' '}
                {activeMap.easterEggAndGameplayScripting.notes}
              </p>
            </div>

            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-2">
              <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-sky-500" />
                Measured FPS &amp; Memory Usage
              </div>
              <dl className="grid grid-cols-2 gap-1.5 font-mono text-[11px] tabular-nums">
                <dt className="text-[var(--bw-muted)]">Measured FPS Avg:</dt>
                <dd className="text-[var(--bw-text)]">
                  {activeMap.telemetry.measuredFpsAvg !== null ? `${activeMap.telemetry.measuredFpsAvg} FPS` : 'Unmeasured'}
                </dd>
                <dt className="text-[var(--bw-muted)]">1% Low FPS:</dt>
                <dd className="text-[var(--bw-text)]">
                  {activeMap.telemetry.measuredFps1PctLow !== null ? `${activeMap.telemetry.measuredFps1PctLow} FPS` : 'Unmeasured'}
                </dd>
                <dt className="text-[var(--bw-muted)]">VRAM Usage:</dt>
                <dd className="text-[var(--bw-text)]">
                  {activeMap.telemetry.measuredVramGb !== null ? `${activeMap.telemetry.measuredVramGb} GB` : 'Unmeasured'}
                </dd>
                <dt className="text-[var(--bw-muted)]">System RAM:</dt>
                <dd className="text-[var(--bw-text)]">
                  {activeMap.telemetry.measuredRamGb !== null ? `${activeMap.telemetry.measuredRamGb} GB` : 'Unmeasured'}
                </dd>
              </dl>
              <p className="text-[11px] text-[var(--bw-muted)] border-t border-[var(--bw-border)] pt-2">
                Source: {activeMap.telemetry.telemetrySource.replace(/_/g, ' ')} (zero simulated FPS).
              </p>
              <div className="text-[11px] text-[var(--bw-text-secondary)]">
                <strong>Weapons:</strong> {activeMap.weaponsAndCharacterSupport.weaponsMapped.join(', ')}
                <br />
                <strong>Characters:</strong> {activeMap.weaponsAndCharacterSupport.charactersMapped.join(', ')}
              </div>
            </div>

            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-2">
              <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                Current Compiler Blockers &amp; Developers
              </div>
              <div className="text-[11px] text-[var(--bw-muted)]">
                <strong>Assigned Developers:</strong>{' '}
                {activeMap.assignedDevelopers.length > 0 ? activeMap.assignedDevelopers.join(', ') : 'Unassigned'}
              </div>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-amber-800 dark:text-amber-300">
                {activeMap.compilerBlockers.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Missing Textures & Material/Transparency Issues */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-2">
              <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                Missing Textures ({activeMap.missingTextures.length})
              </div>
              {activeMap.missingTextures.length === 0 ? (
                <p className="text-[var(--bw-muted)]">No missing textures logged for this build.</p>
              ) : (
                <ul className="space-y-1 font-mono text-[11px] text-[var(--bw-text-secondary)]">
                  {activeMap.missingTextures.map((tex, i) => (
                    <li key={i}>• {tex}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-2">
              <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-red-500" />
                Transparency &amp; Material Problems ({activeMap.transparencyAndMaterialProblems.length})
              </div>
              {activeMap.transparencyAndMaterialProblems.length === 0 ? (
                <p className="text-[var(--bw-muted)]">No open transparency or material issues logged.</p>
              ) : (
                <ul className="space-y-1 text-[11px] text-[var(--bw-text-secondary)]">
                  {activeMap.transparencyAndMaterialProblems.map((prob, i) => (
                    <li key={i}>• {prob}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Build History, Verified Downloads, Screenshots & Rollback Options */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 text-xs border-t border-[var(--bw-border)] pt-4">
            <div className="space-y-2">
              <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                <History className="h-3.5 w-3.5 text-sky-500" />
                Build History ({activeMap.buildHistory.length})
              </div>
              {activeMap.buildHistory.length === 0 ? (
                <p className="text-[var(--bw-muted)]">No compiled builds recorded yet.</p>
              ) : (
                <div className="divide-y divide-[var(--bw-border)] border-t border-b border-[var(--bw-border)]">
                  {activeMap.buildHistory.map((b) => (
                    <div key={b.buildId} className="py-2 space-y-0.5">
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="font-semibold text-[var(--bw-text)]">{b.version}</span>
                        <span className="text-[var(--bw-muted)]">{b.buildKind} · {b.outcome}</span>
                      </div>
                      <p className="text-[11px] text-[var(--bw-muted)]">{b.notes}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                <Download className="h-3.5 w-3.5 text-emerald-500" />
                Verified Package Download &amp; Gameplay Evidence
              </div>
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1.5">
                <div className="font-mono text-[11px] font-semibold text-[var(--bw-text)]">
                  {activeMap.verifiedPackageDownload.available
                    ? activeMap.verifiedPackageDownload.fileName
                    : 'Not Yet Live-Verified for Download'}
                </div>
                <p className="text-[11px] text-[var(--bw-muted)]">{activeMap.verifiedPackageDownload.note}</p>
                {activeMap.verifiedPackageDownload.sha256 && (
                  <div className="font-mono text-[10px] text-[var(--bw-muted)] break-all">
                    SHA-256: {activeMap.verifiedPackageDownload.sha256}
                  </div>
                )}
              </div>
              <div className="text-[11px] text-[var(--bw-muted)]">
                Screenshots / Gameplay Evidence:{' '}
                {activeMap.screenshotsAndGameplayEvidence.length === 0
                  ? 'None verified in live BO7 yet.'
                  : `${activeMap.screenshotsAndGameplayEvidence.length} capture(s) attached.`}
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                <RotateCcw className="h-3.5 w-3.5 text-amber-500" />
                Verified Rollback Options ({activeMap.rollbackOptions.length})
              </div>
              {activeMap.rollbackOptions.length === 0 ? (
                <p className="text-[var(--bw-muted)]">No rollback snapshots staged for this map yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {activeMap.rollbackOptions.map((rb) => (
                    <div
                      key={rb.backupId}
                      className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--bw-text)] truncate">{rb.label}</div>
                        <div className="font-mono text-[10px] text-[var(--bw-muted)]">{rb.backupId}</div>
                      </div>
                      {rb.verified && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
