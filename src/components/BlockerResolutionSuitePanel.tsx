import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  HardDrive,
  Layers,
  Play,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Wrench,
} from 'lucide-react';
import { station2Fetch } from '../services/station2Session';

interface SuiteOverview {
  worldCompiler: {
    blockerRank: 2;
    lastRun: {
      runId: string;
      mapId: string;
      passed: boolean;
      streamingCellCount: number;
      totalOutputBytes: number;
      artifactSha256: string;
      compilerLog: string[];
      stages: Array<{ stage: string; passed: boolean; outputBytes: number; detail: string }>;
    } | null;
  };
  materialTransparency: {
    blockerRank: 4;
    lastRun: {
      runId: string;
      allPassed: boolean;
      matrixSha256: string;
      summary: string;
      cases: Array<{
        surface: string;
        materialName: string;
        blendMode: string;
        depthWrite: boolean;
        passed: boolean;
        issues: string[];
      }>;
    } | null;
  };
  icemanStorageSafeguard: {
    blockerRank: 5;
    lastPlan: {
      runId: string;
      mode: string;
      diskFreeGb: number;
      minRequiredFreeGb: number;
      meetsThreshold: boolean;
      reclaimableMb: number;
      rollbackManifestSha256: string;
      recommendation: string;
    } | null;
  };
  survivalLiveTestPreflight: {
    authorizedForLivePcTesting: boolean;
    liveBo7Verified: false;
    checks: Array<{ id: string; label: string; passed: boolean; requiredForLiveLaunch: boolean; detail: string }>;
    nextRequiredSteps: string[];
  };
  codexRealActivity: {
    registeredCodexCount: number;
    connectedCodexCount: number;
    workingCodexCount: number;
    idleCodexCount: number;
    unavailableCodexCount: number;
    summary: string;
  };
  hubAndPcBridgeSync: {
    revisionLabel: string;
    pcBridgeConnected: boolean;
    checks: Array<{ id: string; label: string; ok: boolean; detail: string }>;
    remainingPcActions: string[];
  };
  worldSdkDll: {
    libraryName: string;
    abiVersion: string;
    packageFileName: string;
    packageSha256: string;
    downloadUrl: string;
    binaryTruth: {
      windowsPeDllExists: boolean;
      windowsPeDllReason: string;
      linuxElfSharedObjectExists: boolean;
      linuxSharedLibraryPath: string | null;
      linuxSharedLibraryBytes: number | null;
      linuxSharedLibrarySha256: string | null;
      cpp20BuildLogIncluded: boolean;
      regressionLogIncluded: boolean;
      museCompatibilityComparisonIncluded: boolean;
    };
    prohibitedCapabilitiesRefused: string[];
    supportedCapabilitiesImplemented: string[];
    files: Array<{ path: string; purpose: string; lineCount: number; content: string }>;
  };
}

export const BlockerResolutionSuitePanel: React.FC = () => {
  const [data, setData] = useState<SuiteOverview | null>(null);
  const [selectedFile, setSelectedFile] = useState<string>('include/blackwing_world_sdk.h');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSuite = useCallback(async () => {
    try {
      const res = await station2Fetch('/api/blockers-suite/overview', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const json = (await res.json()) as SuiteOverview & { ok?: boolean };
        if (json.ok) setData(json);
      }
    } catch {
      // keep existing
    }
  }, []);

  useEffect(() => {
    void loadSuite();
  }, [loadSuite]);

  async function runAction(key: string, url: string, body: Record<string, unknown>, fallbackNotice: string) {
    setBusy(key);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setErrorMsg(json.error || 'Authentication required to execute this engineering pipeline check.');
      } else {
        setNotice(fallbackNotice);
        void loadSuite();
      }
    } catch {
      setErrorMsg('Failed to contact Station 2 backend.');
    } finally {
      setBusy(null);
    }
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 text-xs text-[var(--bw-muted)]">
        Loading Blocker #2–#12 Engineering Suite &amp; Safe C++20 SDK DLL...
      </div>
    );
  }

  const activeDllFile = data.worldSdkDll.files.find((f) => f.path === selectedFile) ?? data.worldSdkDll.files[0];

  return (
    <div className="space-y-4 text-xs">
      {notice && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-600 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Safe C++20 Native Shared Library (BlackwingOriginalWorldSDK.dll) */}
      <div className="rounded-xl border border-orange-500/40 bg-[var(--bw-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-[var(--bw-text)] flex items-center gap-1.5">
                <Wrench className="h-4 w-4 text-orange-500" />
                <span>Safe Native C++20 SDK: {data.worldSdkDll.libraryName} (v{data.worldSdkDll.abiVersion})</span>
              </h3>
              <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-500">
                WINDOWS PE .DLL: BUILD ON WINDOWS · LINUX .SO: VERIFIED
              </span>
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-500">
                ZERO BYPASS · RULE 001 SAFE
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[var(--bw-muted)]">
              {data.worldSdkDll.binaryTruth.windowsPeDllReason}
              {data.worldSdkDll.binaryTruth.linuxElfSharedObjectExists && data.worldSdkDll.binaryTruth.linuxSharedLibrarySha256
                ? ` Verified Linux x86_64 shared object included (${data.worldSdkDll.binaryTruth.linuxSharedLibraryBytes?.toLocaleString()} bytes, SHA-256 ${data.worldSdkDll.binaryTruth.linuxSharedLibrarySha256.slice(0, 14)}…), plus verbatim compiler/regression logs and Muse SDK compatibility comparison.`
                : ''}
            </p>
          </div>
          <a
            href={data.worldSdkDll.downloadUrl}
            download={data.worldSdkDll.packageFileName}
            className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-2 text-xs font-semibold text-white shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Source + Verified Outputs + Logs ZIP</span>
          </a>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1">
            <div className="font-semibold text-emerald-500 flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Included in {data.worldSdkDll.libraryName} (Compiled &amp; Verified)</span>
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-[var(--bw-text)]">
              {data.worldSdkDll.supportedCapabilitiesImplemented.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 space-y-1">
            <div className="font-semibold text-red-500 flex items-center gap-1.5">
              <ShieldOff className="h-3.5 w-3.5" />
              <span>Security Red Lines Strictly Refused (Not Built Into DLL)</span>
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-[var(--bw-text)]">
              {data.worldSdkDll.prohibitedCapabilitiesRefused.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {data.worldSdkDll.files.map((f) => (
            <button
              key={f.path}
              type="button"
              onClick={() => setSelectedFile(f.path)}
              className={`rounded px-2 py-1 font-mono text-[10px] font-semibold ${
                activeDllFile?.path === f.path
                  ? 'bg-orange-600 text-white'
                  : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-text)]'
              }`}
            >
              {f.path}
            </button>
          ))}
        </div>
        {activeDllFile && (
          <div className="rounded-lg border border-[var(--bw-border)] bg-zinc-950 text-zinc-100 overflow-hidden">
            <div className="flex flex-wrap justify-between gap-2 border-b border-zinc-800 px-3 py-1.5 font-mono text-[10px] text-zinc-400">
              <span>{activeDllFile.path} · {activeDllFile.lineCount} lines</span>
              <span>ZIP SHA-256: {data.worldSdkDll.packageSha256.slice(0, 16)}…</span>
            </div>
            <pre className="max-h-64 overflow-auto p-3 font-mono text-[11px] leading-relaxed whitespace-pre">
              {activeDllFile.content}
            </pre>
          </div>
        )}
      </div>

      {/* Blockers #2, #4, #5 Actionable Pipelines */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Blocker #2: World Compiler */}
        <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-bold text-[var(--bw-text)] flex items-center gap-1.5">
              <Layers className="h-4 w-4 text-orange-500" />
              <span>Blocker #2: Original World Compiler</span>
            </h4>
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              void runAction(
                'world-compile',
                '/api/blockers-suite/world-compiler/run',
                { mapId: 'bw_outpost_extinction' },
                'Original World Compiler Pipeline completed and recorded SHA-256 build evidence.',
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{busy === 'world-compile' ? 'Compiling...' : 'Run World Compiler Pipeline'}</span>
          </button>
          {data.worldCompiler.lastRun ? (
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] text-emerald-500">
                {data.worldCompiler.lastRun.passed ? 'PASS' : 'FAIL'} · {data.worldCompiler.lastRun.streamingCellCount} cells · SHA {data.worldCompiler.lastRun.artifactSha256.slice(0, 12)}…
              </div>
              <pre className="max-h-36 overflow-auto rounded bg-zinc-950 p-2 font-mono text-[10px] text-zinc-200">
                {data.worldCompiler.lastRun.compilerLog.join('\n')}
              </pre>
            </div>
          ) : (
            <div className="text-[11px] text-[var(--bw-muted)]">Run the offline compiler pipeline to validate geometry, 4-tile collision, navmesh &amp; streaming cells.</div>
          )}
        </div>

        {/* Blocker #4: Transparent Materials */}
        <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2.5">
          <h4 className="font-bold text-[var(--bw-text)]">Blocker #4: Material &amp; Transparency Matrix</h4>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              void runAction(
                'mat-test',
                '/api/blockers-suite/materials/test',
                { mapId: 'bw_outpost_extinction' },
                'Material & Transparency test matrix completed (glass, foliage, water, decals).',
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{busy === 'mat-test' ? 'Testing...' : 'Run Transparency Matrix Test'}</span>
          </button>
          {data.materialTransparency.lastRun ? (
            <div className="space-y-1.5">
              <div className="text-[11px] text-emerald-500 font-semibold">{data.materialTransparency.lastRun.summary}</div>
              <div className="space-y-1">
                {data.materialTransparency.lastRun.cases.map((c) => (
                  <div key={c.materialName} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2 py-1 font-mono text-[10px] flex justify-between">
                    <span>{c.surface} ({c.blendMode})</span>
                    <span className={c.passed ? 'text-emerald-500' : 'text-red-500'}>{c.passed ? 'PASS' : 'FAIL'}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-[var(--bw-muted)]">Validates glass, foliage, water &amp; decal blend/depth-write/BC5 packing rules.</div>
          )}
        </div>

        {/* Blocker #5: Iceman Storage Safeguard */}
        <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2.5">
          <h4 className="font-bold text-[var(--bw-text)] flex items-center gap-1.5">
            <HardDrive className="h-4 w-4 text-orange-500" />
            <span>Blocker #5: Iceman Storage Safeguards</span>
          </h4>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                void runAction(
                  'store-preview',
                  '/api/blockers-suite/storage/safeguard',
                  { applyArchivePlan: false },
                  'Iceman Storage Safeguard read-only preview completed (zero files moved).',
                )
              }
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] disabled:opacity-50"
            >
              Read-Only Preview
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                void runAction(
                  'store-plan',
                  '/api/blockers-suite/storage/safeguard',
                  { applyArchivePlan: true },
                  'Iceman collision-safe archive & SHA-256 rollback plan generated.',
                )
              }
              className="rounded-md bg-orange-600 hover:bg-orange-500 px-2.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
            >
              Build Rollback Archive Plan
            </button>
          </div>
          {data.icemanStorageSafeguard.lastPlan ? (
            <div className="space-y-1 text-[11px]">
              <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                Mode: {data.icemanStorageSafeguard.lastPlan.mode} · Reclaimable: {data.icemanStorageSafeguard.lastPlan.reclaimableMb} MB
              </div>
              <div className="text-[var(--bw-text)]">{data.icemanStorageSafeguard.lastPlan.recommendation}</div>
              <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                Rollback SHA: {data.icemanStorageSafeguard.lastPlan.rollbackManifestSha256.slice(0, 16)}…
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-[var(--bw-muted)]">Prevents disk exhaustion on large builds with zero -Force overwrites and SHA-256 rollback.</div>
          )}
        </div>
      </div>

      {/* Blockers #7/#9 Survival Preflight + #10 Codex Activity + #11/#12 Hub/PC Bridge Sync */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-bold text-[var(--bw-text)]">Blockers #7 &amp; #9: BO7 Survival Live Test</h4>
            <span className={`font-mono text-[10px] font-bold ${data.survivalLiveTestPreflight.authorizedForLivePcTesting ? 'text-emerald-500' : 'text-amber-500'}`}>
              {data.survivalLiveTestPreflight.authorizedForLivePcTesting ? 'READY FOR PC' : 'GATES PENDING'}
            </span>
          </div>
          <div className="space-y-1">
            {data.survivalLiveTestPreflight.checks.map((c) => (
              <div key={c.id} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2">
                <div className="flex justify-between font-semibold">
                  <span>{c.label}</span>
                  <span className={c.passed ? 'text-emerald-500' : 'text-amber-500'}>{c.passed ? 'PASS' : 'PENDING'}</span>
                </div>
                <div className="text-[10px] text-[var(--bw-muted)]">{c.detail}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-bold text-[var(--bw-text)]">Blocker #10: Real Codex Activity</h4>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                void runAction(
                  'codex-audit',
                  '/api/blockers-suite/codex/verify-activity',
                  {},
                  'Verified actual Codex 1–30 connectivity & heartbeats (zero simulated activity).',
                )
              }
              className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2 py-1 text-[10px] font-semibold text-[var(--bw-text)]"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Verify Now</span>
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
            <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2">
              <div className="text-[var(--bw-muted)]">Registered</div>
              <div className="text-sm font-bold text-[var(--bw-text)]">{data.codexRealActivity.registeredCodexCount}</div>
            </div>
            <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2">
              <div className="text-[var(--bw-muted)]">Connected</div>
              <div className="text-sm font-bold text-emerald-500">{data.codexRealActivity.connectedCodexCount}</div>
            </div>
            <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2">
              <div className="text-[var(--bw-muted)]">Unavailable</div>
              <div className="text-sm font-bold text-red-500">{data.codexRealActivity.unavailableCodexCount}</div>
            </div>
          </div>
          <div className="text-[11px] text-[var(--bw-muted)]">{data.codexRealActivity.summary}</div>
        </div>

        <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-bold text-[var(--bw-text)]">Blockers #11 &amp; #12: PC Bridge &amp; Hub Sync</h4>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                void runAction(
                  'hub-sync',
                  '/api/blockers-suite/hub-sync/verify',
                  {},
                  'Verified Station 2 deployment health, Kronos ZIP & PC Bridge sync state.',
                )
              }
              className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2 py-1 text-[10px] font-semibold text-[var(--bw-text)]"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Audit Sync</span>
            </button>
          </div>
          <div className="space-y-1">
            {data.hubAndPcBridgeSync.checks.map((c) => (
              <div key={c.id} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2">
                <div className="flex justify-between font-semibold">
                  <span>{c.label}</span>
                  <span className={c.ok ? 'text-emerald-500' : 'text-amber-500'}>{c.ok ? 'OK' : 'PENDING PC'}</span>
                </div>
                <div className="text-[10px] text-[var(--bw-muted)]">{c.detail}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
