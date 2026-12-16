import React, { useState } from 'react';
import { ArrowRight, Crosshair, Flame, ShieldAlert, Users } from 'lucide-react';
import {
  CHARACTER_STUDIO_ITEMS,
  EXTINCTION_MAPS,
  WEAPON_STUDIO_ITEMS,
} from '../../compiler_tools/station2MigrationData';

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

export const ExtinctionCenterView: React.FC<ExtinctionCenterViewProps> = ({
  onOpenConverterForMap,
}) => {
  const [selectedRelics, setSelectedRelics] = useState<string[]>([
    'Take More Damage',
    'Pistols Only',
  ]);
  const [ghostsDirInput, setGhostsDirInput] = useState('');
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

  async function runIw6ContainerAudit() {
    setValidatingIw6(true);
    try {
      const res = await fetch('/api/ghosts/validate-iw6', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ghostsDir: ghostsDirInput }),
      });
      if (res.ok) {
        const data = (await res.json()) as { report?: typeof iw6Audit };
        if (data.report) setIw6Audit(data.report);
      }
    } catch {
      // ignore transient error
    } finally {
      setValidatingIw6(false);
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

  function toggleRelic(name: string) {
    setSelectedRelics((prev) =>
      prev.includes(name) ? prev.filter((r) => r !== name) : [...prev, name],
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Flame className="h-5 w-5 text-red-500" />
              Extinction Center — All 5 Ghosts Maps &amp; Gameplay Systems
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Point of Contact, Nightfall, Mayday, Awakening, and Exodus conversion specs, Cryptid AI, drills, hives, Teeth Armory &amp; Relics.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-mono text-amber-800 dark:text-amber-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            IW6 -&gt; BW-IAF/1 (YELLOW Offline)
          </span>
        </div>

        {/* Read-Only IW6 FastFile 5-Map Container Validator */}
        <div className="mt-4 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-3">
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

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {EXTINCTION_MAPS.map((m) => (
            <div
              key={m.id}
              className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-red-600 dark:text-red-400">
                      {m.episode} • {m.codeName}
                    </div>
                    <h3 className="text-base font-bold text-[var(--bw-text)]">{m.title}</h3>
                  </div>
                  <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    {m.conversionStatus}
                  </span>
                </div>
                <p className="text-xs text-[var(--bw-text-secondary)]">
                  <strong>Boss / Encounter:</strong> {m.primaryBoss} ({m.hivesCount} hives) — {m.signatureMechanic}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {m.systems.map((sys) => (
                    <span
                      key={sys}
                      className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-0.5 text-[11px] text-[var(--bw-muted)]"
                    >
                      {sys}
                    </span>
                  ))}
                </div>
              </div>
              <div className="pt-2 border-t border-[var(--bw-border)] flex justify-end">
                <button
                  type="button"
                  onClick={() => onOpenConverterForMap('ghosts', m.codeName)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                >
                  Open in Universal Converter
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Preserved Extinction Relics Loadout */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
              Extinction Relics &amp; Private-Match Presets
            </h3>
            <p className="text-xs text-[var(--bw-muted)]">
              Preserved from Station 1 — toggle active relics for custom Extinction runs ({selectedRelics.length}/10 active).
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-[var(--bw-text)]">
            Bonus Multiplier: +{selectedRelics.length * 20}%
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {allRelics.map((relic) => {
            const on = selectedRelics.includes(relic);
            return (
              <button
                key={relic}
                type="button"
                onClick={() => toggleRelic(relic)}
                aria-pressed={on}
                className={`rounded-md border px-3 py-2 text-left text-xs font-medium transition ${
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
      </section>
    </div>
  );
};
