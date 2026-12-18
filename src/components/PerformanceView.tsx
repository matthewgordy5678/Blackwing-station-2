import { useEffect, useMemo, useState } from 'react';
import { FPS_BASELINE } from '../data/blackwingData';
import type { WorkspaceState } from '../types/blackwing';
import { calculateFpsProjection } from '../utils/triageLogic';
import { SmartFpsBottleneckPanel } from './ReliabilitySuitePanels';
import { station2Fetch } from '../services/station2Session';

interface PerformanceViewProps {
  state: WorkspaceState;
  onToggleLever: (leverId: string) => void;
  onChangeLeverIntensity: (leverId: string, intensity: number) => void;
  onApplyPreset: (preset: 'baseline' | 'min60' | 'pref90' | 'stretch144') => void;
}

export function PerformanceView({
  state,
  onToggleLever,
  onChangeLeverIntensity,
  onApplyPreset,
}: PerformanceViewProps) {
  const [measuredState, setMeasuredState] = useState<{
    pcConnected: boolean;
    runsCount: number;
    notice: string;
    latestRun: { buildLabel: string; avgFps: number; avgFrameTimeMs: number; vramUsedGb: number } | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    station2Fetch('/api/milestone10/overview', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: {
        ok?: boolean;
        performanceCenter?: {
          pcBridgeConnected?: boolean;
          telemetryHonestyNotice?: string;
          measuredBenchmarks?: Array<{ buildLabel: string; avgFps: number; avgFrameTimeMs: number; vramUsedGb: number }>;
        };
      } | null) => {
        if (!active || !json?.ok || !json.performanceCenter) return;
        const runs = json.performanceCenter.measuredBenchmarks ?? [];
        setMeasuredState({
          pcConnected: Boolean(json.performanceCenter.pcBridgeConnected),
          runsCount: runs.length,
          notice: json.performanceCenter.telemetryHonestyNotice ?? '',
          latestRun: runs[0] ?? null,
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const proj = useMemo(
    () => calculateFpsProjection(state.optimizationLevers),
    [state.optimizationLevers]
  );

  const avgBarPct = Math.min(100, (proj.avgFps / 150) * 100);
  const lowBarPct = Math.min(100, (proj.onePercentLowFps / 150) * 100);

  const tierColor =
    proj.tierReached === 'Stretch (144+)'
      ? 'text-[#4ADE80]'
      : proj.tierReached === 'Preferred (90-120)'
        ? 'text-[#4ADE80]'
        : proj.tierReached === 'Minimum (60+)'
          ? 'text-[#93C5FD]'
          : 'text-[#F87171]';

  return (
    <div className="space-y-8">
      {/* Measured RTX 3060 Telemetry Honesty Banner */}
      <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 space-y-1">
        <div className="font-semibold text-amber-300">
          Measured RTX 3060 Telemetry vs. Theoretical Planner (Never Substituted)
        </div>
        <div>
          {measuredState?.latestRun
            ? `Latest Measured PresentMon Run (${measuredState.latestRun.buildLabel}): ${measuredState.latestRun.avgFps} FPS · ${measuredState.latestRun.avgFrameTimeMs} ms frame time · ${measuredState.latestRun.vramUsedGb} GB VRAM.`
            : measuredState?.notice ||
              'No live PresentMon / RTX 3060 benchmark runs recorded yet. The sliders below are a theoretical planning model only and never substitute for measured RTX 3060 telemetry.'}
        </div>
      </div>

      {/* Header & Target Presets */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-white">
            FPS &amp; Zone Memory Optimization Planner (Theoretical Model)
          </h2>
          <p className="text-xs text-[#8C9AB0] mt-1">
            Model optimization levers against reference host budgets ({FPS_BASELINE.avgFps} avg FPS, {FPS_BASELINE.onePercentLowFps} 1% low, ~1.8M triangles, 3,248 surfaces, 7 zones, 2.7 GB). Measured RTX 3060 telemetry is tracked separately in Milestone 10 Hub.
          </p>
        </div>

        <div
          role="group"
          aria-label="Optimization presets"
          className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 bg-[#111723] border border-[#222D40] rounded-lg shrink-0"
        >
          {[
            { id: 'baseline' as const, label: 'Stock Baseline' },
            { id: 'min60' as const, label: '60+ Minimum' },
            { id: 'pref90' as const, label: '90–120 Preferred' },
            { id: 'stretch144' as const, label: '144 Stretch' },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyPreset(preset.id)}
              className="px-2.5 py-1.5 text-xs font-medium text-[#C7D1E0] hover:text-white hover:bg-[#1F2A3E] rounded-md whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626]"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live Projected Metrics Bar */}
      <section
        aria-label="Projected performance readout"
        className="border border-[#222D40] bg-[#111723] rounded-lg p-5 space-y-6"
      >
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          <div>
            <div className="text-[11px] text-[#8C9AB0]">Projected Avg FPS</div>
            <div className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${tierColor}`}>
              {proj.avgFps.toFixed(1)}
            </div>
            <div className="text-[11px] text-[#738299] mt-0.5">{proj.tierReached}</div>
          </div>

          <div>
            <div className="text-[11px] text-[#8C9AB0]">Projected 1% Low</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-white tabular-nums">
              {proj.onePercentLowFps.toFixed(1)}
            </div>
            <div className="font-mono text-[11px] text-[#738299] mt-0.5 tabular-nums">
              was {FPS_BASELINE.onePercentLowFps}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-[#8C9AB0]">Custom Triangles</div>
            <div className="mt-1 font-mono text-xl font-semibold text-[#E6ECF5] tabular-nums">
              {(proj.triangles / 1_000_000).toFixed(2)}M
            </div>
            <div className="font-mono text-[11px] text-[#738299] mt-0.5 tabular-nums">
              was 1.80M
            </div>
          </div>

          <div>
            <div className="text-[11px] text-[#8C9AB0]">Draw Surfaces</div>
            <div className="mt-1 font-mono text-xl font-semibold text-[#E6ECF5] tabular-nums">
              {proj.surfaces.toLocaleString()}
            </div>
            <div className="font-mono text-[11px] text-[#738299] mt-0.5 tabular-nums">
              was {FPS_BASELINE.surfaces.toLocaleString()}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-[#8C9AB0]">Resident Zones</div>
            <div className="mt-1 font-mono text-xl font-semibold text-[#E6ECF5] tabular-nums">
              {proj.residentZones}
            </div>
            <div className="font-mono text-[11px] text-[#738299] mt-0.5 tabular-nums">
              was {FPS_BASELINE.residentZones}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-[#8C9AB0]">Zone Memory</div>
            <div className="mt-1 font-mono text-xl font-semibold text-[#E6ECF5] tabular-nums">
              {proj.zoneMemoryGb.toFixed(2)} GB
            </div>
            <div className="font-mono text-[11px] text-[#738299] mt-0.5 tabular-nums">
              was {FPS_BASELINE.zoneMemoryGb} GB
            </div>
          </div>
        </div>

        {/* Visual Target Gauge (0 to 150 FPS with 60, 90, 120, 144 markers) */}
        <div className="space-y-3 pt-2 border-t border-[#1E283A]">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#8C9AB0]">Average FPS vs Targets</span>
              <span className="font-mono text-[#E6ECF5] tabular-nums">
                {proj.avgFps.toFixed(1)} FPS / 144 stretch
              </span>
            </div>
            <div className="relative h-5 bg-[#0B0F17] border border-[#222D40] rounded overflow-hidden">
              <div
                style={{ transform: `scaleX(${avgBarPct / 100})` }}
                className={`h-full w-full origin-left ${
                  proj.avgFps >= 90
                    ? 'bg-[#16A34A]'
                    : proj.avgFps >= 60
                      ? 'bg-[#2563EB]'
                      : 'bg-[#DC2626]'
                }`}
              />
              {/* Target ticks: 60 (40%), 90 (60%), 120 (80%), 144 (96%) */}
              {[
                { label: '60', pct: 40 },
                { label: '90', pct: 60 },
                { label: '120', pct: 80 },
                { label: '144', pct: 96 },
              ].map((tick) => (
                <div
                  key={tick.label}
                  style={{ left: `${tick.pct}%` }}
                  className="absolute top-0 bottom-0 w-px bg-white/35"
                  title={`${tick.label} FPS target`}
                />
              ))}
            </div>
            <div className="relative h-4 text-[10px] font-mono text-[#738299] tabular-nums">
              <span className="absolute left-0">0</span>
              <span className="absolute left-[40%] -translate-x-1/2">60 Min</span>
              <span className="absolute left-[60%] -translate-x-1/2">90 Pref</span>
              <span className="absolute left-[80%] -translate-x-1/2">120</span>
              <span className="absolute right-0">144 Stretch</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#8C9AB0]">1% Low Frametime Floor</span>
              <span className="font-mono text-[#C7D1E0] tabular-nums">
                {proj.onePercentLowFps.toFixed(1)} FPS
              </span>
            </div>
            <div className="relative h-3 bg-[#0B0F17] border border-[#222D40] rounded overflow-hidden">
              <div
                style={{ transform: `scaleX(${lowBarPct / 100})` }}
                className="h-full w-full origin-left bg-[#64748B]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Optimization Levers */}
      <section aria-labelledby="levers-heading" className="border border-[#222D40] bg-[#111723] rounded-lg divide-y divide-[#222D40]">
        <div className="px-5 py-4">
          <h3 id="levers-heading" className="text-sm font-semibold text-white">
            Optimization Levers
          </h3>
          <p className="text-xs text-[#8C9AB0] mt-0.5">
            Enable each engineering lever and tune rollout intensity to plan the Performance team sprint.
          </p>
        </div>

        {state.optimizationLevers.map((lever) => (
          <div key={lever.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-sm font-semibold text-white">{lever.name}</span>
                <span aria-hidden="true" className="text-[#4B5B73]">·</span>
                <span className="text-[#8C9AB0]">{lever.category}</span>
                <span aria-hidden="true" className="text-[#4B5B73]">·</span>
                <span className="font-mono text-[#4ADE80] tabular-nums">
                  up to +{lever.maxFpsGain} avg / +{lever.maxLowFpsGain} 1% low FPS
                </span>
              </div>
              <p className="text-xs text-[#9AA8BE] leading-relaxed">{lever.description}</p>
            </div>

            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <div className="flex items-center gap-2.5 w-44">
                <label htmlFor={`intensity-${lever.id}`} className="sr-only">
                  {lever.name} rollout intensity
                </label>
                <input
                  id={`intensity-${lever.id}`}
                  type="range"
                  min={20}
                  max={100}
                  step={10}
                  disabled={!lever.enabled}
                  value={lever.intensity}
                  onChange={(e) => onChangeLeverIntensity(lever.id, Number(e.target.value))}
                  className="w-full accent-[#DC2626] disabled:opacity-40"
                />
                <span className="font-mono text-xs text-[#C7D1E0] w-9 text-right tabular-nums">
                  {lever.enabled ? `${lever.intensity}%` : 'Off'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => onToggleLever(lever.id)}
                aria-pressed={lever.enabled}
                className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626] ${
                  lever.enabled
                    ? 'bg-[#16A34A]/20 text-[#4ADE80] hover:bg-[#16A34A]/30'
                    : 'bg-[#1A2232] hover:bg-[#243044] text-[#E6ECF5]'
                }`}
              >
                {lever.enabled ? 'Enabled' : 'Enable Lever'}
              </button>
            </div>
          </div>
        ))}
      </section>

      {/* Phase 4 — Smart FPS Bottleneck Analyzer */}
      <SmartFpsBottleneckPanel />
    </div>
  );
}
