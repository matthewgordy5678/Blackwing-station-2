import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Flame,
  Gamepad2,
  Layers,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { getStation2AuthHeaders } from '../services/station2Session';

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

interface MapReadinessRecord {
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
}

interface MapReadinessCenterProps {
  onOpenInConverter?: (converterGameId: string, mapId: string) => void;
}

export const MapReadinessCenter: React.FC<MapReadinessCenterProps> = ({ onOpenInConverter }) => {
  const [maps, setMaps] = useState<MapReadinessRecord[]>([]);
  const [modeFilter, setModeFilter] = useState<'all' | 'zombies' | 'extinction'>('all');
  const [selectedMapId, setSelectedMapId] = useState<string>('nacht');
  const [loading, setLoading] = useState(true);
  const [busySub, setBusySub] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadMaps = useCallback(async () => {
    try {
      const res = await fetch('/api/command-center/maps', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = (await res.json()) as { maps?: MapReadinessRecord[] };
        if (Array.isArray(data.maps)) {
          setMaps(data.maps);
        }
      }
    } catch {
      // keep existing state
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMaps();
  }, [loadMaps]);

  const visibleMaps = maps.filter((m) => (modeFilter === 'all' ? true : m.mode === modeFilter));
  const activeMap = maps.find((m) => m.id === selectedMapId) ?? visibleMaps[0] ?? null;

  async function handleUpdateSubsystem(
    map: MapReadinessRecord,
    subKey: string,
    patch: { offlineStatus?: OfflineSubsystemStatus; offlineProgress?: number; evidenceNote?: string },
  ) {
    setBusySub(`${map.id}:${subKey}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(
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
        maps?: MapReadinessRecord[];
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Owner or Editor sign-in required to update subsystem readiness.');
      } else {
        if (Array.isArray(data.maps)) setMaps(data.maps);
        setNotice(
          `Updated ${map.name} (${subKey}) offline validation state. Live gameplay status stays strictly separated.`,
        );
      }
    } catch {
      setErrorMsg('Failed to update map subsystem.');
    } finally {
      setBusySub(null);
    }
  }

  const zombiesCount = maps.filter((m) => m.mode === 'zombies').length;
  const extinctionCount = maps.filter((m) => m.mode === 'extinction').length;

  return (
    <div className="space-y-5">
      {/* Header & Mode Filter */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Layers className="h-5 w-5 text-red-500 shrink-0" />
              <span>Zombies &amp; Ghosts Extinction — 12-Map Live Readiness</span>
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Tracks Geometry, Textures, Collision, Navigation, Scripts, Weapons, Characters, and Performance for all 7 Zombies and 5 Extinction maps. Offline validation is strictly separated from live gameplay verification.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadMaps()}
            className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all' as const, label: `All Maps (${maps.length})` },
            { id: 'zombies' as const, label: `Zombies (${zombiesCount})` },
            { id: 'extinction' as const, label: `Ghosts Extinction (${extinctionCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setModeFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                modeFilter === tab.id
                  ? 'bg-red-600 text-white'
                  : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 12-Map Selector Grid */}
        {loading ? (
          <div className="text-xs text-[var(--bw-muted)] py-4">Loading 12-map readiness telemetry...</div>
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
                        {m.mode.toUpperCase()} · {m.converterGameId.toUpperCase()} → BO7
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold text-[var(--bw-text)] tabular-nums shrink-0">
                      {m.offlineReadinessPct}%
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-[var(--bw-border)] overflow-hidden">
                    <div
                      className="h-full bg-red-500 transition-all"
                      style={{ width: `${m.offlineReadinessPct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                    <span className="text-amber-600 dark:text-amber-400 truncate">
                      {m.liveGameplayStatus === 'live_verified'
                        ? 'LIVE VERIFIED'
                        : 'OFFLINE ONLY'}
                    </span>
                    <span className="text-[var(--bw-muted)] shrink-0">
                      {m.exactBlockers.length} blocker(s)
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Individual Live Readiness Page for Selected Map */}
      {activeMap && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className="rounded bg-red-500/15 px-2 py-0.5 text-red-600 dark:text-red-400 uppercase font-semibold">
                  {activeMap.mode}
                </span>
                <span className="text-[var(--bw-muted)]">{activeMap.sourceGame}</span>
                <span className="text-[var(--bw-muted)]">• Target: {activeMap.nativeCompilerTarget}</span>
              </div>
              <h3 className="font-display text-xl font-bold text-[var(--bw-text)]">{activeMap.name}</h3>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenInConverter && (
                <button
                  type="button"
                  onClick={() => onOpenInConverter(activeMap.converterGameId, activeMap.id)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500"
                >
                  <Wrench className="h-3.5 w-3.5" />
                  Open in Universal COD Converter
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Offline vs Live Gameplay Honesty Banner */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-sky-500/35 bg-sky-500/10 p-3.5 space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-sky-800 dark:text-sky-200">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" />
                  Offline Validation Readiness
                </span>
                <span className="font-mono text-sm font-bold">{activeMap.offlineReadinessPct}%</span>
              </div>
              <p className="text-xs text-[var(--bw-muted)]">
                Tracks Universal COD Converter asset extraction, static collision/navmesh checks, and native BO7 compiler schemas.
              </p>
            </div>

            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-800 dark:text-amber-200">
                <span className="flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4" />
                  Live In-Engine Gameplay Verification
                </span>
                <span className="font-mono text-xs font-bold uppercase">
                  {activeMap.liveGameplayStatus.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="text-xs text-[var(--bw-muted)]">{activeMap.liveGameplayNotes}</p>
            </div>
          </div>

          {/* Exact Blockers Preventing Playability */}
          <div className="rounded-lg border border-red-500/35 bg-red-500/5 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Exact Blockers Preventing {activeMap.name} From Becoming Playable ({activeMap.exactBlockers.length})</span>
            </div>
            {activeMap.exactBlockers.length === 0 ? (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">
                No open offline blockers recorded. Ready for owner-approved live boot check.
              </p>
            ) : (
              <ul className="list-disc pl-5 space-y-1 text-xs text-[var(--bw-text-secondary)]">
                {activeMap.exactBlockers.map((blk, i) => (
                  <li key={i}>{blk}</li>
                ))}
              </ul>
            )}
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

          {/* 8 Subsystems Breakdown */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {Object.values(activeMap.subsystems).map((sub) => {
              const isBusy = busySub === `${activeMap.id}:${sub.key}`;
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
                      <div className="text-[11px] font-mono text-[var(--bw-muted)]">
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
                              st === 'offline_validated' ? 100 : st === 'in_progress' ? Math.max(50, sub.offlineProgress) : sub.offlineProgress,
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
