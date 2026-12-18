import React, { useState } from 'react';
import { ArrowRight, Crosshair, Flame, ShieldAlert, Users } from 'lucide-react';
import {
  CHARACTER_STUDIO_ITEMS,
  EXTINCTION_MAPS,
  WEAPON_STUDIO_ITEMS,
} from '../../compiler_tools/station2MigrationData';
import { station2Fetch } from '../services/station2Session';

export const WeaponStudioView: React.FC = () => {
  const [filter, setFilter] = useState('');
  const filtered = WEAPON_STUDIO_ITEMS.filter(
    (w) =>
      !filter.trim() ||
      w.name.toLowerCase().includes(filter.toLowerCase()) ||
      w.sourceGame.toLowerCase().includes(filter.toLowerCase()) ||
      w.category.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Crosshair className="h-5 w-5 text-red-500" />
              Weapon Studio
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Preserved Station 1 &amp; Station 2 weapon packs, attachments, sound aliases, and BW-IAF/1 animation pipelines.
            </p>
          </div>
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter weapons or source game..."
            aria-label="Filter weapons"
            className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs text-[var(--bw-text)] sm:w-64"
          />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--bw-text)]">{item.name}</h3>
                  <div className="text-xs text-[var(--bw-muted)]">
                    {item.sourceGame} • {item.category} • {item.rigOrClass}
                  </div>
                </div>
                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  {item.status}
                </span>
              </div>
              <p className="text-xs text-[var(--bw-text-secondary)]">{item.notes}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export const CharacterStudioView: React.FC = () => {
  const [filter, setFilter] = useState('');
  const filtered = CHARACTER_STUDIO_ITEMS.filter(
    (c) =>
      !filter.trim() ||
      c.name.toLowerCase().includes(filter.toLowerCase()) ||
      c.sourceGame.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Users className="h-5 w-5 text-red-500" />
              Character Studio
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Operators, skeletons, Cryptid &amp; Zombie enemy AI rigs, and BO7 xmodel retarget tracking.
            </p>
          </div>
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter characters or rigs..."
            aria-label="Filter characters"
            className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs text-[var(--bw-text)] sm:w-64"
          />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--bw-text)]">{item.name}</h3>
                  <div className="text-xs text-[var(--bw-muted)]">
                    {item.sourceGame} • {item.category} • {item.rigOrClass}
                  </div>
                </div>
                <span
                  className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                    item.status === 'YELLOW'
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-500/40 bg-slate-500/15 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {item.status}
                </span>
              </div>
              <p className="text-xs text-[var(--bw-text-secondary)]">{item.notes}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

interface ExtinctionCenterViewProps {
  onOpenConverterForMap: (gameId: string, mapId: string) => void;
}

interface ExtinctionStageState {
  status: string;
  progressPct: number;
  note: string;
}

interface ExtinctionMapProfile {
  mapId: string;
  name: string;
  episode: string;
  isCustomMap: boolean;
  stages: {
    extraction: ExtinctionStageState;
    conversion: ExtinctionStageState;
    compilation: ExtinctionStageState;
    materials: ExtinctionStageState;
    collision: ExtinctionStageState;
    navigation: ExtinctionStageState;
    gameplay: ExtinctionStageState;
    testing: ExtinctionStageState;
  };
  assignedDevelopers: string[];
  blockers: string[];
  liveGameplayVerified: boolean;
  updatedAt: string;
}

interface ExtinctionSystemTracker {
  id: string;
  name: string;
  category: string;
  status: string;
  progressPct: number;
  assignedAgent: string;
  notes: string;
}

interface PoCBetaCheckItem {
  id: string;
  label: string;
  passed: boolean;
  blocking: boolean;
  blockingCondition: string;
  ownerRequired: boolean;
}

interface ExtinctionCenterPayload {
  ok: boolean;
  summary: {
    totalMaps: number;
    customMapsCount: number;
    totalTrackedSystems: number;
    systemsLiveVerified: number;
    systemsStagedOrInProgress: number;
    pointOfContactBetaReady: boolean;
    pointOfContactBlockingCount: number;
  };
  maps: ExtinctionMapProfile[];
  systems: ExtinctionSystemTracker[];
  pointOfContactBetaChecklist: PoCBetaCheckItem[];
}

export const ExtinctionCenterView: React.FC<ExtinctionCenterViewProps> = ({
  onOpenConverterForMap,
}) => {
  const [selectedRelics, setSelectedRelics] = useState<string[]>([
    'Take More Damage',
    'Pistols Only',
  ]);
  const [selectedMode, setSelectedMode] = useState<'Normal' | 'Hardcore' | 'Chaos' | 'Endless Survival'>('Normal');
  const [selectedClass, setSelectedClass] = useState<'Weapon Specialist' | 'Tank' | 'Engineer' | 'Medic'>('Weapon Specialist');
  const [ghostsDirInput, setGhostsDirInput] = useState('');
  const [centerData, setCenterData] = useState<ExtinctionCenterPayload | null>(null);
  const [selectedExtMapId, setSelectedExtMapId] = useState<string>('point-of-contact');
  const [systemCategoryFilter, setSystemCategoryFilter] = useState<string>('all');
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customMapId, setCustomMapId] = useState('');
  const [customMapName, setCustomMapName] = useState('');
  const [customNotice, setCustomNotice] = useState<string | null>(null);
  const [pcOnline, setPcOnline] = useState(false);
  const [iw6Audit, setIw6Audit] = useState<{
    validated_count: number;
    total_extinction_maps: number;
    asset_conversion_unlocked: boolean;
    containers: Array<{
      map_id: string;
      map_title: string;
      status: string;
      conversion_allowed: boolean;
      detail: string;
    }>;
  } | null>(null);
  const [validatingIw6, setValidatingIw6] = useState(false);

  const loadExtinctionCenter = React.useCallback(() => {
    station2Fetch('/api/command-center/extinction-center', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ExtinctionCenterPayload | null) => {
        if (data?.ok) setCenterData(data);
      })
      .catch(() => {});
    station2Fetch('/api/command-center/pc/game-status', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { pcConnected?: boolean } | null) => {
        if (data) setPcOnline(Boolean(data.pcConnected));
      })
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    loadExtinctionCenter();
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/command-center/maps/stream');
      es.addEventListener('sync', loadExtinctionCenter);
    } catch {
      // ignore if SSE unavailable
    }
    return () => es?.close();
  }, [loadExtinctionCenter]);

  async function runIw6ContainerAudit() {
    setValidatingIw6(true);
    setCustomNotice(null);
    try {
      const res = await station2Fetch('/api/ghosts/validate-iw6', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ghostsDir: ghostsDirInput }),
      });
      const data = (await res.json().catch(() => ({}))) as { report?: typeof iw6Audit; error?: string };
      if (!res.ok) {
        setCustomNotice(data.error || 'Sign in as Owner or Editor to run the IW6 container audit.');
      } else if (data.report) {
        setIw6Audit(data.report);
        setCustomNotice('IW6 container integrity audit completed (read-only).');
      }
    } catch {
      setCustomNotice('Could not reach Station 2 backend for IW6 container audit.');
    } finally {
      setValidatingIw6(false);
    }
  }

  async function stageExtinctionPcLaunch(mapId: string, mapName: string) {
    setCustomNotice(null);
    if (!pcOnline) {
      setCustomNotice(
        `PC Bridge is currently offline — start your Windows Blackwing PC Bridge (Remote Control → Remote PC & Nexus Bridge) to request launch for ${mapName}.`,
      );
      return;
    }
    try {
      const res = await station2Fetch('/api/command-center/pc/game-control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'launch_kronus_mod',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
        approval?: { id?: string };
      };
      if (!res.ok || !data.ok) {
        setCustomNotice(data.error || 'Owner authentication & online PC Bridge required to request PC launch.');
      } else {
        setCustomNotice(
          data.message ??
            `Owner approval request (${data.approval?.id ?? 'pending'}) created for ${mapName} (${mapId}). Confirm in Settings → Owner Approvals to run on PC.`,
        );
      }
    } catch {
      setCustomNotice('Could not reach PC Bridge game-control endpoint.');
    }
  }

  async function handleRegisterCustomExtinctionMap(e: React.FormEvent) {
    e.preventDefault();
    setCustomNotice(null);
    try {
      const res = await station2Fetch('/api/command-center/extinction-center/maps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mapId: customMapId.trim(),
          name: customMapName.trim(),
          episode: 'Custom Extinction Map',
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; map?: ExtinctionMapProfile; error?: string };
      if (!res.ok || !json.ok || !json.map) {
        setCustomNotice(json.error || 'Owner/Editor write auth required to register custom Extinction maps.');
      } else {
        setCustomNotice(`Registered custom Extinction map page: ${json.map.name}.`);
        setCustomMapId('');
        setCustomMapName('');
        setShowCustomForm(false);
        loadExtinctionCenter();
        setSelectedExtMapId(json.map.mapId);
      }
    } catch {
      setCustomNotice('Failed to register custom Extinction map.');
    }
  }

  const allRelics = [
    'Take More Damage',
    'Pistols Only',
    'Smaller Wallet',
    'Mortal (No Revive)',
    'Do Less Damage',
    'No Class',
    'Earn Your Keep',
    'Stand Your Ground',
    'No Machines',
    'Fragile',
  ];

  const classesData = [
    { name: 'Weapon Specialist' as const, role: '+20% bullet damage, rapid reload & ADS speed' },
    { name: 'Tank' as const, role: 'Increased max health, armor absorption & melee stagger' },
    { name: 'Engineer' as const, role: 'Faster drill repair, trap damage bonus & economy boost' },
    { name: 'Medic' as const, role: 'Rapid revives, health regen aura & gas immunity' },
  ];

  function toggleRelic(name: string) {
    setSelectedRelics((prev) =>
      prev.includes(name) ? prev.filter((r) => r !== name) : [...prev, name],
    );
  }

  const activeExtMap =
    centerData?.maps.find((m) => m.mapId === selectedExtMapId) ?? centerData?.maps[0] ?? null;

  const visibleSystems = (centerData?.systems ?? []).filter(
    (s) => systemCategoryFilter === 'all' || s.category === systemCategoryFilter,
  );

  const stageEntries: Array<[string, ExtinctionStageState]> = activeExtMap
    ? [
        ['Extraction', activeExtMap.stages.extraction],
        ['Conversion', activeExtMap.stages.conversion],
        ['Compilation', activeExtMap.stages.compilation],
        ['Materials', activeExtMap.stages.materials],
        ['Collision', activeExtMap.stages.collision],
        ['Navigation', activeExtMap.stages.navigation],
        ['Gameplay', activeExtMap.stages.gameplay],
        ['Testing', activeExtMap.stages.testing],
      ]
    : [];

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Flame className="h-5 w-5 text-red-500" />
              Ghosts Extinction Command Center — Episodes, 24 Systems &amp; PoC Beta Gate
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Dedicated pages for Point of Contact, Nightfall, Mayday, Awakening, Exodus &amp; custom Extinction maps — tracking all 8 build stages separately plus every Extinction gameplay system.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowCustomForm((v) => !v)}
              className="rounded-md bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
            >
              + Custom Extinction Map
            </button>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-mono text-amber-800 dark:text-amber-300">
              <ShieldAlert className="h-3.5 w-3.5" />
              IW6 -&gt; BW-IAF/1
            </span>
          </div>
        </div>

        {customNotice && (
          <div className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs text-[var(--bw-text)]">
            {customNotice}
          </div>
        )}

        {showCustomForm && (
          <form
            onSubmit={(e) => void handleRegisterCustomExtinctionMap(e)}
            className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 flex flex-col gap-2 sm:flex-row sm:items-center"
          >
            <input
              type="text"
              required
              value={customMapId}
              onChange={(e) => setCustomMapId(e.target.value)}
              placeholder="Custom map slug (e.g. crater-outpost)"
              className="h-9 flex-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 text-xs text-[var(--bw-text)]"
            />
            <input
              type="text"
              required
              value={customMapName}
              onChange={(e) => setCustomMapName(e.target.value)}
              placeholder="Custom Extinction map name"
              className="h-9 flex-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 text-xs text-[var(--bw-text)]"
            />
            <button
              type="submit"
              className="h-9 rounded-md bg-red-600 hover:bg-red-500 px-4 text-xs font-semibold text-white whitespace-nowrap"
            >
              Register Map
            </button>
          </form>
        )}

        {/* Episode & Custom Map Page Selector */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--bw-border)] pt-3" role="tablist" aria-label="Extinction Map Pages">
          {(centerData?.maps ?? []).map((m) => {
            const active = m.mapId === activeExtMap?.mapId;
            return (
              <button
                key={m.mapId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedExtMapId(m.mapId)}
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

        {/* Dedicated Episode Page with 8 Separate Pipeline Stages */}
        {activeExtMap && (
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="font-mono text-[11px] text-red-600 dark:text-red-400">
                  {activeExtMap.episode} · {activeExtMap.isCustomMap ? 'Custom Map' : 'Official IW6 Episode'} · Assigned:{' '}
                  {activeExtMap.assignedDevelopers.join(', ')}
                </div>
                <h3 className="text-base font-bold text-[var(--bw-text)]">{activeExtMap.name}</h3>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!pcOnline}
                  onClick={() => void stageExtinctionPcLaunch(activeExtMap.mapId, activeExtMap.name)}
                  title={
                    pcOnline
                      ? 'Request Owner-approved BO7 Kronos launch via connected PC Bridge'
                      : 'Disabled: PC Bridge is currently offline. Connect your Windows PC Bridge in Remote Control first.'
                  }
                  className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {pcOnline ? 'Request PC Launch' : 'Launch Unavailable (PC Offline)'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenConverterForMap('ghosts', activeExtMap.mapId)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                >
                  Open Converter
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              {stageEntries.map(([stageLabel, st]) => (
                <div key={stageLabel} className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-[var(--bw-text)]">{stageLabel}</span>
                    <span className="font-mono font-bold tabular-nums text-[var(--bw-text)]">{st.progressPct}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--bw-border)] overflow-hidden">
                    <div className="h-full bg-red-600" style={{ width: `${st.progressPct}%` }} />
                  </div>
                  <div className="font-mono text-[10px] uppercase text-amber-700 dark:text-amber-400">
                    {st.status.replace(/_/g, ' ')}
                  </div>
                  <p className="text-[11px] text-[var(--bw-muted)]">{st.note}</p>
                </div>
              ))}
            </div>

            <div className="border-t border-[var(--bw-border)] pt-2.5 text-xs text-amber-800 dark:text-amber-300">
              <strong>Genuine Active Blockers:</strong> {activeExtMap.blockers.join(' · ')}
            </div>
          </div>
        )}

        {/* Dedicated Point of Contact Beta Readiness Checklist */}
        {centerData && (
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--bw-text)]">
                  Point of Contact Beta Readiness Checklist (Genuine Blocking Conditions)
                </h3>
                <p className="text-xs text-[var(--bw-muted)]">
                  Beta stays honestly locked until every blocking condition is verified on PC and in live BO7.
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-red-600 dark:text-red-400 tabular-nums">
                {centerData.summary.pointOfContactBetaReady
                  ? 'BETA READY'
                  : `BLOCKED (${centerData.summary.pointOfContactBlockingCount} Blocking Conditions Remaining)`}
              </span>
            </div>
            <div className="divide-y divide-[var(--bw-border)] border-t border-[var(--bw-border)] text-xs">
              {centerData.pointOfContactBetaChecklist.map((item) => (
                <div key={item.id} className="py-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="font-semibold text-[var(--bw-text)]">
                      [{item.passed ? 'PASS' : 'BLOCKED'}] {item.label}
                    </div>
                    <div className="text-[11px] text-[var(--bw-muted)]">{item.blockingCondition}</div>
                  </div>
                  <span className="font-mono text-[10px] text-[var(--bw-muted)] shrink-0">
                    {item.ownerRequired ? 'Owner Gate Required' : 'Technical Gate'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Read-Only IW6 FastFile 5-Map Container Validator */}
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs">
              <strong className="text-[var(--bw-text)]">Read-Only IW6 FastFile Container Gate (All 5 Extinction Maps)</strong>
              <p className="text-[var(--bw-muted)]">
                Validates authorized local <code className="font-mono">.ff</code> containers read-only (Rule 001) before attempting asset conversion.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                type="text"
                value={ghostsDirInput}
                onChange={(e) => setGhostsDirInput(e.target.value)}
                placeholder="Optional local Ghosts folder path"
                aria-label="Local Ghosts folder path"
                className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-xs text-[var(--bw-text)] sm:w-56"
              />
              <button
                type="button"
                onClick={() => void runIw6ContainerAudit()}
                disabled={validatingIw6}
                className="rounded-md bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap disabled:opacity-60"
              >
                {validatingIw6 ? 'Validating IW6...' : 'Validate 5 IW6 Containers'}
              </button>
            </div>
          </div>
          {iw6Audit && (
            <div className="border-t border-[var(--bw-border)] pt-2.5 space-y-1.5 text-xs font-mono">
              <div className="text-[var(--bw-text)]">
                Validated: {iw6Audit.validated_count}/{iw6Audit.total_extinction_maps} · Conversion Unlocked:{' '}
                <strong className={iw6Audit.asset_conversion_unlocked ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                  {iw6Audit.asset_conversion_unlocked ? 'YES' : 'BLOCKED (local authorized .ff containers required)'}
                </strong>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-5">
                {iw6Audit.containers.map((c) => (
                  <div key={c.map_id} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1.5">
                    <div className="font-semibold text-[var(--bw-text)] truncate">{c.map_title}</div>
                    <div className="text-[10px] text-[var(--bw-muted)] truncate">{c.status}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* All 24 Individual Extinction Gameplay System Trackers */}
      {centerData && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-[var(--bw-text)]">
                All {centerData.summary.totalTrackedSystems} Individual Extinction Gameplay Systems
              </h3>
              <p className="text-xs text-[var(--bw-muted)]">
                Teeth, all 4 classes, Relics, Prestige, Skill Points, Loadouts, Original &amp; BO7 Weapons, Economy, Hive Drilling, Challenges, Cryptids, Bosses, Crafting, Escape, Hardcore, Chaos, Solo &amp; 4P Co-op, Revives, Persistence, Leaderboards, Custom Difficulty &amp; Endless Survival.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'progression', 'classes', 'arsenal', 'encounter', 'modes', 'coop_social'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSystemCategoryFilter(cat)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                    systemCategoryFilter === cat
                      ? 'bg-red-600 text-white'
                      : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                  }`}
                >
                  {cat.replace('_', ' & ')}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {visibleSystems.map((sys) => (
              <div
                key={sys.id}
                className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--bw-text)]">{sys.name}</span>
                  <span className="font-mono font-bold tabular-nums text-[var(--bw-text)]">{sys.progressPct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--bw-border)] overflow-hidden">
                  <div className="h-full bg-red-600" style={{ width: `${sys.progressPct}%` }} />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--bw-muted)]">
                  <span>{sys.status.replace(/_/g, ' ')}</span>
                  <span>{sys.assignedAgent}</span>
                </div>
                <p className="text-[11px] text-[var(--bw-muted)]">{sys.notes}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Preserved Extinction Relics, Modes & Class Loadout Controls */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-2.5">
            <h3 className="font-display text-sm font-bold text-[var(--bw-text)]">Mode &amp; Class Loadout Preset</h3>
            <div className="grid grid-cols-2 gap-1.5">
              {(['Normal', 'Hardcore', 'Chaos', 'Endless Survival'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSelectedMode(mode)}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold text-left ${
                    selectedMode === mode
                      ? 'border-red-500 bg-red-500/15 text-[var(--bw-text)]'
                      : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              {classesData.map((cls) => (
                <button
                  key={cls.name}
                  type="button"
                  onClick={() => setSelectedClass(cls.name)}
                  className={`rounded-md border px-2 py-1.5 text-xs font-semibold text-left ${
                    selectedClass === cls.name
                      ? 'border-red-500 bg-red-500/15 text-[var(--bw-text)]'
                      : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)]'
                  }`}
                >
                  {cls.name}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[var(--bw-muted)]">
              Selected: <strong className="text-[var(--bw-text)]">{selectedMode}</strong> ·{' '}
              <strong className="text-[var(--bw-text)]">{selectedClass}</strong> ({classesData.find((c) => c.name === selectedClass)?.role})
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[var(--bw-text)]">
                Extinction Relics ({selectedRelics.length}/10 active)
              </h3>
              <span className="font-mono text-xs font-semibold text-[var(--bw-text)] tabular-nums">
                Bonus: +{selectedRelics.length * 20}%
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {allRelics.map((relic) => {
                const on = selectedRelics.includes(relic);
                return (
                  <button
                    key={relic}
                    type="button"
                    onClick={() => toggleRelic(relic)}
                    aria-pressed={on}
                    className={`rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition ${
                      on
                        ? 'border-red-500 bg-red-500/15 text-[var(--bw-text)]'
                        : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                    }`}
                  >
                    {relic}
                  </button>
                );
              })}
            </div>
            <div className="text-[11px] text-[var(--bw-muted)]">
              Episodes cataloged: {EXTINCTION_MAPS.map((e) => e.title).join(', ')}.
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

