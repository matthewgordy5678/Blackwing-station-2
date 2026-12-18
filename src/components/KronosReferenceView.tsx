import { useMemo, useState } from 'react';
import { Check, Copy, Play, RotateCcw, ShieldCheck } from 'lucide-react';
import {
  BLACKWING_RULE_ROWS,
  ENVIRONMENT_METADATA,
  KRONOS_GOTCHAS,
  PLAYLIST_ROW_MAP,
  STEAM_DEPOTS,
} from '../data/kronosArtifacts';
import type { WorkspaceState } from '../types/blackwing';
import {
  KRONOS_F7_PRESETS,
  generateMergedF7MenuLua,
  type KronosCompatCheckResult,
} from '../../compiler_tools/kronosCompatibilityEngine';
import { getStation2AuthHeaders, notifyStation2AuthRequired, station2Fetch } from '../services/station2Session';

interface KronosReferenceViewProps {
  state: WorkspaceState;
  onSetRuleValue: (dvar: string, value: number) => void;
}

export function KronosReferenceView({
  state,
  onSetRuleValue,
}: KronosReferenceViewProps) {
  const [copiedLua, setCopiedLua] = useState(false);
  const [depotPack, setDepotPack] = useState<'All' | 'Zombies' | 'Multiplayer' | 'Campaign' | 'Warzone'>('All');
  const [compatChecks, setCompatChecks] = useState<KronosCompatCheckResult[] | null>(null);
  const [compatMeta, setCompatMeta] = useState<{
    passCount: number;
    failCount: number;
    overheadMs: number;
    broadcastAgents: string[];
  } | null>(null);
  const [auditing, setAuditing] = useState(false);

  const luaSnippet = useMemo(
    () => generateMergedF7MenuLua(state.ruleSelections),
    [state.ruleSelections]
  );

  async function runExecutableKronosAudit() {
    setAuditing(true);
    try {
      const res = await station2Fetch('/api/kronos/compat-audit', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ hostMap: 'zm_sat_firefly', collisionTileCount: 4, collisionF3Flag: 1 }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          checks: KronosCompatCheckResult[];
          passCount: number;
          failCount: number;
          estimatedMenuOverheadMs: number;
          broadcastToNexusAgents: string[];
        };
        setCompatChecks(data.checks);
        setCompatMeta({
          passCount: data.passCount,
          failCount: data.failCount,
          overheadMs: data.estimatedMenuOverheadMs,
          broadcastAgents: data.broadcastToNexusAgents ?? [],
        });
      } else if (res.status === 401 || res.status === 403) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        notifyStation2AuthRequired(err.error);
      }
    } finally {
      setAuditing(false);
    }
  }

  function applyPreset(values: Record<string, number>) {
    for (const [dvar, val] of Object.entries(values)) {
      onSetRuleValue(dvar, val);
    }
  }

  const visibleDepots = useMemo(
    () =>
      depotPack === 'All'
        ? STEAM_DEPOTS
        : STEAM_DEPOTS.filter((d) => d.pack === depotPack),
    [depotPack]
  );

  async function handleCopyLua() {
    try {
      await navigator.clipboard.writeText(luaSnippet);
    } catch {
      // Fallback safely if clipboard unavailable
    }
    setCopiedLua(true);
    window.setTimeout(() => setCopiedLua(false), 2000);
  }

  return (
    <div className="space-y-8">
      {/* Section 1: Critical Kronos Technical Gotchas */}
      <section aria-labelledby="gotchas-heading" className="space-y-4">
        <div>
          <h2 id="gotchas-heading" className="text-lg font-semibold text-white">
            Critical BO7 Kronos Technical Gotchas
          </h2>
          <p className="text-xs text-[#8C9AB0] mt-1">
            Verified rules from ANTIGRAVITY_BO7_HANDOFF and CLAUDE_HANDOFF to avoid linker aborts and startup crashes during integration.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {KRONOS_GOTCHAS.map((item) => (
            <article
              key={item.id}
              className="border border-[#222D40] bg-[#111723] rounded-lg p-5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#8C9AB0]">
                <span>{item.sourceDoc}</span>
              </div>
              <h3 className="text-sm font-semibold text-white leading-snug">
                {item.title}
              </h3>
              <p className="text-xs text-[#FCA5A5] leading-relaxed">
                Failure mode: {item.symptom}
              </p>
              <p className="text-xs text-[#C7D1E0] leading-relaxed">
                Required fix: {item.fix}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Executable Kronos Compatibility Suite (Checks 1-15 + Nexus Auto-Broadcast) */}
      <section className="border border-[#222D40] bg-[#111723] rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Executable Kronos Compatibility Auditor &amp; F7 Guard
            </h2>
            <p className="text-xs text-[#8C9AB0] mt-0.5">
              Validates GSCC placement, latched Dvars, GSC wait state, weapon-grant calling convention, 1080p/1440p/4K LUI mouse scaling, playlist rows, collision parity, duplicate-thread guards, and broadcasts findings to all 7 Nexus agents.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runExecutableKronosAudit()}
            disabled={auditing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md shrink-0 disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" />
            {auditing ? 'Running Compatibility Audit...' : 'Run Kronos Compatibility Audit'}
          </button>
        </div>

        {compatMeta && (
          <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              Offline Compatibility Audit: <strong>{compatMeta.passCount}/{compatChecks?.length ?? 10} PASS</strong> ({compatMeta.failCount} fail) • Est. F7 menu overhead: <strong>{compatMeta.overheadMs}ms/frame</strong> • Auto-pack downloads blocked.
            </span>
            <span className="font-mono text-[11px] text-amber-300">
              Live gameplay stays YELLOW until private match • Shared with {compatMeta.broadcastAgents.length} Nexus agents
            </span>
          </div>
        )}

        {compatChecks && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {compatChecks.map((c) => (
              <div key={c.id} className="rounded-md border border-[#1E283A] bg-[#0B0F17] p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">#{c.number} {c.title}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      c.status === 'PASS'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : c.status === 'WARN'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-red-500/15 text-red-300'
                    }`}
                  >
                    {c.status}
                  </span>
                </div>
                <p className="text-[11px] text-[#9AA8BE]">{c.detail}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Interactive Blackwing RULES Configurator (F7 Merge + Presets + Reset) */}
      <section aria-labelledby="rules-heading" className="border border-[#222D40] bg-[#111723] rounded-lg overflow-hidden">
        <div className="p-5 border-b border-[#222D40] flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 id="rules-heading" className="text-sm font-semibold text-white">
                Blackwing RULES Dvar Builder (F7 Menu Merge — Preserves 314 Heroes / 212 Perks / 312 PNGs)
              </h2>
              <p className="text-xs text-[#8C9AB0] mt-0.5">
                All 7 live dvars merged with 1080p/1440p/4K mouse scaler, duplicate-handler guard, presets &amp; Reset-to-Default.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => applyPreset(KRONOS_F7_PRESETS[0].values)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#0B0F17] border border-[#222D40] hover:bg-[#1A2232] text-[#C7D1E0] rounded-md"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset to Default
              </button>
              <button
                type="button"
                onClick={handleCopyLua}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1A2232] hover:bg-[#243044] text-white rounded-md whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626]"
              >
                {copiedLua ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#4ADE80]" aria-hidden="true" />
                    Copied Merged F7 Lua
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#8C9AB0]" aria-hidden="true" />
                    Copy Merged F7 Lua
                  </>
                )}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono text-[#8C9AB0]">Gameplay Presets:</span>
            {KRONOS_F7_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.values)}
                title={preset.description}
                className="rounded border border-[#222D40] bg-[#0B0F17] hover:border-red-500/50 px-2.5 py-1 text-[11px] font-medium text-[#E6ECF5]"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-[#222D40]">
          <div className="xl:col-span-7 divide-y divide-[#1C2638]">
            {BLACKWING_RULE_ROWS.map((row) => {
              const currentVal = state.ruleSelections[row.dvar] ?? 0;
              return (
                <div
                  key={row.dvar}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-white">{row.label}</span>
                      <span aria-hidden="true" className="text-[#4B5B73]">·</span>
                      <span className="font-mono text-[#93C5FD]">{row.dvar}</span>
                    </div>
                    <p className="text-[11px] text-[#8C9AB0]">{row.desc}</p>
                    <p className="text-[11px] text-[#66758C]">Applies: {row.whenItCounts}</p>
                  </div>

                  <div className="shrink-0">
                    <label htmlFor={`rule-${row.dvar}`} className="sr-only">
                      Select {row.label}
                    </label>
                    <select
                      id={`rule-${row.dvar}`}
                      value={currentVal}
                      onChange={(e) => onSetRuleValue(row.dvar, Number(e.target.value))}
                      className="h-9 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-[#E6ECF5] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
                    >
                      {row.opts.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.value} — {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="xl:col-span-5 p-4 bg-[#0B0F17]">
            <div className="text-[11px] font-mono text-[#738299] mb-2">
              Generated Lua / Engine.ExecNow Output
            </div>
            <pre className="text-[11px] font-mono text-[#C7D1E0] leading-relaxed overflow-x-auto whitespace-pre">
              {luaSnippet}
            </pre>
          </div>
        </div>
      </section>

      {/* Section 3: Playlist Rows, Environment Metadata & Steam Depots */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section
          aria-labelledby="playlist-heading"
          className="xl:col-span-6 border border-[#222D40] bg-[#111723] rounded-lg overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-[#222D40]">
            <h2 id="playlist-heading" className="text-sm font-semibold text-white">
              Playlist Row Allocations &amp; Local Paths
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#222D40] text-[11px] text-[#738299]">
                  <th className="py-2.5 pl-5 pr-2">Mod</th>
                  <th className="py-2.5 px-2">Rows</th>
                  <th className="py-2.5 pl-2 pr-5">Host / Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1C2638]">
                {PLAYLIST_ROW_MAP.map((row) => (
                  <tr key={row.mod}>
                    <td className="py-2.5 pl-5 pr-2 font-mono text-[#E6ECF5] whitespace-nowrap">
                      {row.mod}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[#93C5FD] tabular-nums whitespace-nowrap">
                      {row.rows}
                    </td>
                    <td className="py-2.5 pl-2 pr-5 text-[#9AA8BE]">{row.host}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <dl className="p-5 border-t border-[#222D40] space-y-2 text-xs">
            <div className="flex flex-col sm:flex-row sm:justify-between gap-1">
              <dt className="text-[#8C9AB0]">Kronos GameDir</dt>
              <dd className="font-mono text-[#E6ECF5]">{ENVIRONMENT_METADATA.kronosRoot}</dd>
            </div>
            <div className="flex flex-col sm:flex-row sm:justify-between gap-1">
              <dt className="text-[#8C9AB0]">Installed Mode</dt>
              <dd className="text-[#E6ECF5]">{ENVIRONMENT_METADATA.installedFootprint}</dd>
            </div>
            <div className="flex flex-col sm:flex-row sm:justify-between gap-1">
              <dt className="text-[#8C9AB0]">Driver Service</dt>
              <dd className="font-mono text-[#C7D1E0]">{ENVIRONMENT_METADATA.driver}</dd>
            </div>
            <div className="flex flex-col sm:flex-row sm:justify-between gap-1">
              <dt className="text-[#8C9AB0]">CCS Config</dt>
              <dd className="font-mono text-[#C7D1E0]">{ENVIRONMENT_METADATA.ccsEngine}</dd>
            </div>
          </dl>
        </section>

        <section
          aria-labelledby="depots-heading"
          className="xl:col-span-6 border border-[#222D40] bg-[#111723] rounded-lg overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-[#222D40] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="depots-heading" className="text-sm font-semibold text-white">
                Steam App 1938090 Depots (cod25)
              </h2>
              <p className="text-[11px] text-[#8C9AB0] mt-0.5">
                Carry-forward requires Warzone and all 4 packs installed.
              </p>
            </div>
            <div
              role="group"
              aria-label="Filter depots by pack"
              className="inline-flex p-1 bg-[#0B0F17] border border-[#222D40] rounded-md"
            >
              {(['All', 'Zombies', 'Warzone', 'Multiplayer', 'Campaign'] as const).map((pack) => (
                <button
                  key={pack}
                  type="button"
                  onClick={() => setDepotPack(pack)}
                  aria-pressed={depotPack === pack}
                  className={`px-2 py-1 text-[11px] rounded whitespace-nowrap transition-colors ${
                    depotPack === pack
                      ? 'bg-[#1F2A3E] text-white font-medium'
                      : 'text-[#8C9AB0] hover:text-white'
                  }`}
                >
                  {pack}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#111723]">
                <tr className="border-b border-[#222D40] text-[11px] text-[#738299]">
                  <th className="py-2 pl-5 pr-2">Pack</th>
                  <th className="py-2 px-2 font-mono">Depot ID</th>
                  <th className="py-2 px-2 font-mono">Manifest ID</th>
                  <th className="py-2 pl-2 pr-5 text-right">Local</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1C2638]">
                {visibleDepots.map((d) => (
                  <tr key={`${d.pack}-${d.depotId}`}>
                    <td className="py-2 pl-5 pr-2 text-[#E6ECF5] whitespace-nowrap">{d.pack}</td>
                    <td className="py-2 px-2 font-mono text-[#C7D1E0] tabular-nums">{d.depotId}</td>
                    <td className="py-2 px-2 font-mono text-[#8C9AB0] tabular-nums">{d.manifestId}</td>
                    <td
                      className={`py-2 pl-2 pr-5 text-right whitespace-nowrap font-medium ${
                        d.installedLocally ? 'text-[#4ADE80]' : 'text-[#738299]'
                      }`}
                    >
                      {d.installedLocally ? 'Installed' : 'Not Installed'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
