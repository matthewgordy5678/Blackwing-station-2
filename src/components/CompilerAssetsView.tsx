import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Search } from 'lucide-react';
import { COMPILER_REPORT_STATS } from '../data/blackwingData';
import {
  NAVMESH_DUMP_META,
  NAVMESH_SECTIONS,
  TECHSET_MANIFEST_ENTRIES,
} from '../data/kronosArtifacts';
import type { WorkspaceState } from '../types/blackwing';
import { computeNavmeshByteCoverage } from '../utils/triageLogic';
import { Bo7ToolsWorkbench } from './Bo7ToolsWorkbench';
import { NexusIntegrationPanel } from './NexusIntegrationPanel';

interface CompilerAssetsViewProps {
  state: WorkspaceState;
  onToggleMapAssetGate: (assetId: string) => void;
}

const SECTION_BAR_COLORS = [
  'bg-[#64748B]',
  'bg-[#DC2626]',
  'bg-[#B91C1C]',
  'bg-[#D97706]',
  'bg-[#2563EB]',
  'bg-[#16A34A]',
  'bg-[#0D9488]',
  'bg-[#7C3AED]',
];

export function CompilerAssetsView({
  state,
  onToggleMapAssetGate,
}: CompilerAssetsViewProps) {
  const [selectedNavId, setSelectedNavId] = useState(NAVMESH_SECTIONS[1].id);
  const [techsetGame, setTechsetGame] = useState<'All' | 'cod25' | 'cod26' | 'sp26'>('cod25');
  const [techsetQuery, setTechsetQuery] = useState('');

  const navCoverage = useMemo(() => computeNavmeshByteCoverage(), []);
  const selectedNav =
    NAVMESH_SECTIONS.find((s) => s.id === selectedNavId) ?? NAVMESH_SECTIONS[0];

  const passingCount = state.mapAssetGates.filter((m) => m.newMapGatePassed).length;
  const openContracts = state.mapAssetGates.reduce(
    (sum, m) => sum + (m.newMapGatePassed ? 0 : m.unresolvedContracts),
    0
  );

  const filteredTechsets = useMemo(() => {
    const q = techsetQuery.trim().toLowerCase();
    return TECHSET_MANIFEST_ENTRIES.filter((entry) => {
      if (techsetGame !== 'All' && entry.game !== techsetGame) return false;
      if (q) {
        const hay = `${entry.file} ${entry.mode} ${entry.note ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [techsetGame, techsetQuery]);

  return (
    <div className="space-y-8">
      {/* Interactive BO7 Engineering Suite */}
      <Bo7ToolsWorkbench state={state} />

      {/* Six Native BO7 Format Contracts & Approved Evidence Gate */}
      <NexusIntegrationPanel mode="contracts" />

      {/* Compiler Progress Telemetry Strip */}
      <section
        aria-label="Native BO7 compiler telemetry"
        className="grid grid-cols-2 lg:grid-cols-4 border border-[#222D40] bg-[#111723] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#222D40]"
      >
        <div className="p-4 lg:p-5">
          <div className="text-xs text-[#8C9AB0]">Stock Asset Roundtrips</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-white tabular-nums">
            {COMPILER_REPORT_STATS.stockRoundtrips.toLocaleString()}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#738299]">
            {COMPILER_REPORT_STATS.assetTypesCovered} asset types covered
          </div>
        </div>
        <div className="p-4 lg:p-5">
          <div className="text-xs text-[#8C9AB0]">Stricter New-Map Gate</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-[#FBBF24] tabular-nums">
            {passingCount} / {state.mapAssetGates.length}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#738299]">
            {openContracts} native contracts unresolved
          </div>
        </div>
        <div className="p-4 lg:p-5">
          <div className="text-xs text-[#8C9AB0]">Conversion Framework</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-[#4ADE80] tabular-nums">
            {COMPILER_REPORT_STATS.frameworkVersion}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#738299]">
            {COMPILER_REPORT_STATS.passingTests} passing tests · Kraken OK
          </div>
        </div>
        <div className="p-4 lg:p-5">
          <div className="text-xs text-[#8C9AB0]">Fastfile Manifest Builder</div>
          <div className="mt-1.5 text-base font-semibold text-[#E6ECF5]">
            Built &amp; Staged
          </div>
          <div className="mt-1 text-[11px] text-[#8C9AB0]">
            Awaiting Manifest codec review
          </div>
        </div>
      </section>

      {/* 14 Map Asset Type New-Map Gate Matrix */}
      <section aria-labelledby="map-gate-heading" className="border border-[#222D40] bg-[#111723] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#222D40] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 id="map-gate-heading" className="text-sm font-semibold text-white">
              14 Map Asset Types — New-Map Serialization Gate
            </h2>
            <p className="text-xs text-[#8C9AB0] mt-0.5">
              Reading stock BO7 assets differs from authoring independent worlds without Ashes underneath. Toggle gates as Muse clears format contracts.
            </p>
          </div>
          <span className="font-mono text-xs text-[#8C9AB0] tabular-nums whitespace-nowrap">
            {openContracts} format contracts open
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#222D40] text-[11px] font-medium text-[#738299]">
                <th className="py-2.5 pl-5 pr-3">Asset Type</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Structural</th>
                <th className="py-2.5 px-3 whitespace-nowrap">New-Map Gate</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Open Contracts</th>
                <th className="py-2.5 px-3">Engineering Note</th>
                <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C2638]">
              {state.mapAssetGates.map((row) => (
                <tr key={row.id} className="hover:bg-[#151D2C]">
                  <td className="py-2.5 pl-5 pr-3 font-mono text-[#E6ECF5] whitespace-nowrap">
                    {row.assetType}
                  </td>
                  <td className="py-2.5 px-3 text-[#4ADE80] whitespace-nowrap">Covered</td>
                  <td
                    className={`py-2.5 px-3 whitespace-nowrap font-medium ${
                      row.newMapGatePassed ? 'text-[#4ADE80]' : 'text-[#F87171]'
                    }`}
                  >
                    {row.newMapGatePassed ? 'Passed' : 'Blocked'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#C7D1E0]">
                    {row.newMapGatePassed ? 0 : row.unresolvedContracts}
                  </td>
                  <td className="py-2.5 px-3 text-[#9AA8BE]">{row.notes}</td>
                  <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onToggleMapAssetGate(row.id)}
                      className="px-2.5 py-1 text-[11px] font-medium bg-[#1A2232] hover:bg-[#243044] text-[#E6ECF5] rounded transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626]"
                    >
                      {row.newMapGatePassed ? 'Reopen' : 'Mark Passed'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Real scr_parts Navmesh Binary Layout Inspector */}
      <section aria-labelledby="navmesh-heading" className="border border-[#222D40] bg-[#111723] rounded-lg p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <div>
            <h2 id="navmesh-heading" className="text-sm font-semibold text-white">
              Navmesh Binary Dump Inspector ({NAVMESH_DUMP_META.sourceFile})
            </h2>
            <p className="text-xs text-[#8C9AB0] mt-0.5">
              Asset #{NAVMESH_DUMP_META.assetIndex} · Hash{' '}
              <span className="font-mono text-[#C7D1E0]">{NAVMESH_DUMP_META.nameHash}</span> · Offset{' '}
              <span className="font-mono text-[#C7D1E0] tabular-nums">
                {NAVMESH_DUMP_META.offset.toLocaleString()}
              </span>{' '}
              · Total{' '}
              <span className="font-mono text-[#C7D1E0] tabular-nums">
                {NAVMESH_DUMP_META.totalBytes.toLocaleString()} B
              </span>
            </p>
          </div>
          <div className="font-mono text-xs text-[#4ADE80] tabular-nums">
            {navCoverage.coveragePct}% structure mapped
          </div>
        </div>

        {/* Proportional Byte Map Bar */}
        <div className="space-y-2">
          <div className="h-7 w-full flex rounded overflow-hidden border border-[#222D40] bg-[#0B0F17]">
            {NAVMESH_SECTIONS.map((sec, idx) => {
              const widthPct = Math.max(1.5, (sec.bytes / NAVMESH_DUMP_META.totalBytes) * 100);
              const isSelected = sec.id === selectedNav.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setSelectedNavId(sec.id)}
                  title={`${sec.label} (${sec.bytes.toLocaleString()} B)`}
                  aria-label={`Inspect ${sec.label}`}
                  style={{ width: `${widthPct}%` }}
                  className={`${SECTION_BAR_COLORS[idx % SECTION_BAR_COLORS.length]} h-full transition-opacity focus-visible:outline-2 focus-visible:outline-white ${
                    isSelected ? 'opacity-100 ring-1 ring-inset ring-white/80' : 'opacity-65 hover:opacity-90'
                  }`}
                />
              );
            })}
          </div>
          <div className="text-xs text-[#8C9AB0] flex flex-wrap items-center justify-between gap-2">
            <span>Click any byte block above or row below to inspect its structure for Blocker #6.</span>
            <span className="font-mono text-[11px] tabular-nums">
              Selected: {selectedNav.offsetHex} · {selectedNav.bytes.toLocaleString()} B
            </span>
          </div>
        </div>

        {/* Selected Section Detail + Section Table */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 overflow-x-auto border border-[#1E283A] rounded-md">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E283A] text-[11px] text-[#738299]">
                  <th className="py-2 pl-3 pr-2 font-mono">Offset</th>
                  <th className="py-2 px-2">Section</th>
                  <th className="py-2 pl-2 pr-3 text-right font-mono">Bytes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A2334]">
                {NAVMESH_SECTIONS.map((sec) => {
                  const active = sec.id === selectedNav.id;
                  return (
                    <tr
                      key={sec.id}
                      className={active ? 'bg-[#192335]' : 'hover:bg-[#151D2C]'}
                    >
                      <td className="py-2 pl-3 pr-2 font-mono text-[#8C9AB0] tabular-nums">
                        {sec.offsetHex}
                      </td>
                      <td className="py-2 px-2">
                        <button
                          type="button"
                          onClick={() => setSelectedNavId(sec.id)}
                          className="text-left text-[#E6ECF5] hover:text-white font-medium"
                        >
                          {sec.label}
                        </button>
                      </td>
                      <td className="py-2 pl-2 pr-3 text-right font-mono tabular-nums text-[#C7D1E0]">
                        {sec.bytes.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-5 p-4 bg-[#0B0F17] border border-[#1E283A] rounded-md space-y-3">
            <div className="flex items-center justify-between text-xs font-mono text-[#8C9AB0]">
              <span>Offset {selectedNav.offsetHex}</span>
              <span className="tabular-nums">
                {((selectedNav.bytes / NAVMESH_DUMP_META.totalBytes) * 100).toFixed(2)}% of file
              </span>
            </div>
            <h3 className="text-sm font-semibold text-white">{selectedNav.label}</h3>
            <p className="text-xs text-[#9AA8BE] leading-relaxed">{selectedNav.description}</p>
            <div className="pt-2 border-t border-[#1E283A] text-xs">
              <div className="text-[#738299]">Layout signature</div>
              <div className="mt-1 font-mono text-[#E6ECF5]">{selectedNav.entryCount}</div>
            </div>
          </div>
        </div>
      </section>

      {/* Techsets Manifest Explorer */}
      <section aria-labelledby="techsets-heading" className="border border-[#222D40] bg-[#111723] rounded-lg overflow-hidden">
        <div className="p-5 border-b border-[#222D40] flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="min-w-0 max-w-xl">
            <h2 id="techsets-heading" className="text-sm font-semibold text-white">
              Techsets Manifest Explorer (cod25 / cod26 / sp26)
            </h2>
            <p className="text-xs text-[#8C9AB0] mt-0.5">
              Verified shader and material fastfile targets from Season 1 Steam manifest for Blocker #10 and host diagnostics.
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
            <div
              role="group"
              aria-label="Filter techsets by game"
              className="inline-flex p-1 bg-[#0B0F17] border border-[#222D40] rounded-md shrink-0"
            >
              {(['All', 'cod25', 'cod26', 'sp26'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setTechsetGame(g)}
                  aria-pressed={techsetGame === g}
                  className={`px-2.5 py-1 text-xs font-mono rounded whitespace-nowrap transition-colors ${
                    techsetGame === g
                      ? 'bg-[#1F2A3E] text-white'
                      : 'text-[#8C9AB0] hover:text-white'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-52">
              <Search
                className="w-3.5 h-3.5 text-[#738299] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="techset-search" className="sr-only">
                Search techsets
              </label>
              <input
                id="techset-search"
                type="search"
                value={techsetQuery}
                onChange={(e) => setTechsetQuery(e.target.value)}
                placeholder="Filter e.g. zm_sat_scarab..."
                className="w-full h-8 pl-8 pr-2.5 text-xs bg-[#0B0F17] border border-[#222D40] rounded-md text-[#E6ECF5] placeholder:text-[#66758C] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#222D40] text-[11px] text-[#738299]">
                <th className="py-2.5 pl-5 pr-3">Manifest File</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Mode</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Companion Files</th>
                <th className="py-2.5 pl-3 pr-5">Diagnostics &amp; Conversion Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C2638]">
              {filteredTechsets.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-[#8C9AB0]">
                    No techset entries match &ldquo;{techsetQuery}&rdquo;.
                  </td>
                </tr>
              ) : (
                filteredTechsets.map((entry) => {
                  const isScarab = entry.file.includes('scarab');
                  return (
                    <tr key={entry.file} className="hover:bg-[#151D2C]">
                      <td className="py-2.5 pl-5 pr-3 font-mono text-[#E6ECF5] whitespace-nowrap">
                        {entry.file}
                      </td>
                      <td className="py-2.5 px-3 text-[#9AA8BE] whitespace-nowrap">
                        {entry.mode}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-[#8C9AB0] whitespace-nowrap">
                        {entry.hasFpPair ? '.fp pair' : 'ff only'}
                        {entry.hasEntities ? ' · _entities.ff' : ''}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-[#9AA8BE]">
                        <span className="inline-flex items-center gap-1.5">
                          {isScarab ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-[#F87171] shrink-0" aria-hidden="true" />
                          ) : entry.file.includes('firefly') ? (
                            <Check className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" aria-hidden="true" />
                          ) : null}
                          <span className={isScarab ? 'text-[#FCA5A5]' : ''}>{entry.note}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
