import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCode2,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { station2Fetch } from '../services/station2Session';

interface AuditEntry {
  id: string;
  functionName: string;
  sourcePath: string;
  classification: string;
  supportedAsProductionLoader: boolean;
  nativeBo7Disabled: boolean;
  notes: string;
}

interface CompatibilityLane {
  id: string;
  title: string;
  status: string;
  supportedInterface: string;
  enabled: boolean;
  summary: string;
}

interface ValidationReport {
  validatedAt: string;
  mapId: string;
  packageSha256: string;
  valid: boolean;
  summary: string;
  domains: Array<{
    domain: string;
    passed: boolean;
    checksRun: number;
    errors: string[];
    warnings: string[];
  }>;
}

interface TransitionEvidence {
  runId: string;
  executedAt: string;
  completionCriteriaMetForStandalone: boolean;
  nativeBo7Verified: boolean;
  transitionsAttempted: number;
  transitionsSucceeded: number;
  rollbackFaultsInjected: number;
  rollbacksRecoveredCleanly: number;
  persistentPlayerStateVerified: boolean;
  resourceLeaksDetected: number;
  peakSharedHandles: number;
  finalActiveHandlesAfterCleanup: number;
  durationMs: number;
  avgTransitionMs: number;
  evidenceSha256: string;
  verdict: string;
}

interface EvidenceRecord {
  id: string;
  recordedAt: string;
  lane: string;
  kind: string;
  mapId: string;
  source: string;
  artifactSha256: string;
  summary: string;
  logExcerpt: string;
  verified: boolean;
}

interface Blocker1OverviewData {
  sprintTitle: string;
  nativeBo7IntegrationDisabled: boolean;
  experimentalMemoryProbeTreatedAsLoader: boolean;
  completionCriteria: {
    statement: string;
    standaloneLaneMet: boolean;
    independentNativeBo7LaneMet: boolean;
    nativeBo7BlockerReason: string | null;
  };
  implementationAudit: AuditEntry[];
  museWorldRegistry: {
    adapter: {
      adapterId: string;
      adapterName: string;
      registeredMapsCount: number;
      activeMapId: string | null;
      activeSharedResourceCount: number;
      totalAllocatedMb: number;
    };
    registeredPackages: Array<{
      mapId: string;
      displayName: string;
      version: string;
      geometry: { triangleCount: number };
      collision: { tiles: unknown[] };
      navigation: { walkablePolygons: number };
      materials: unknown[];
      dependencies: { hostMapDependency: string | null; modifiesStockBo7Files: boolean };
    }>;
  };
  standalone100TransitionVerification: TransitionEvidence | null;
  recentPackageValidations: ValidationReport[];
  kronosDeveloperRequest: {
    fileName: string;
    sha256: string;
    downloadUrl: string;
    minimalTestMapId: string;
    minimalTestMapValid: boolean;
    missingInterfaces: Array<{ symbol: string; signature: string; purpose: string }>;
  };
  supportedCompatibilityOptions: Array<{
    id: string;
    name: string;
    usesDocumentedSdkOnly: boolean;
    status: string;
    independentOriginalMapsSupported: boolean;
    summary: string;
  }>;
  compatibilityTestingCenter: {
    lanes: CompatibilityLane[];
  };
  evidenceLedger: EvidenceRecord[];
}

export const Blocker1ResolutionCenter: React.FC = () => {
  const [data, setData] = useState<Blocker1OverviewData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = await station2Fetch('/api/blocker1/overview', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const json = (await res.json()) as Blocker1OverviewData & { ok?: boolean };
        if (json.ok) setData(json);
      }
    } catch {
      // keep existing
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function run100Transitions() {
    setBusy('verify-100');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/blocker1/standalone/verify-100', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transitionsCount: 100 }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        verification?: TransitionEvidence;
      };
      if (!res.ok || !json.ok || !json.verification) {
        setErrorMsg(json.error || 'Authentication required to execute the 100-transition verification run.');
      } else {
        setNotice(json.verification.verdict);
        void loadData();
      }
    } catch {
      setErrorMsg('Failed to contact Station 2 backend.');
    } finally {
      setBusy(null);
    }
  }

  async function revalidateMinimalMap() {
    if (!data) return;
    const minimalPkg = data.museWorldRegistry.registeredPackages.find(
      (p) => p.mapId === data.kronosDeveloperRequest.minimalTestMapId,
    );
    if (!minimalPkg) return;
    setBusy('validate-pkg');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/blocker1/validate-package', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mapPackage: minimalPkg, registerInStandalone: true }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; report?: ValidationReport };
      if (!res.ok || !json.report) {
        setErrorMsg(json.error || 'Authentication required to run package validation.');
      } else {
        setNotice(`${json.report.summary} (SHA-256 ${json.report.packageSha256.slice(0, 14)}…)`);
        void loadData();
      }
    } catch {
      setErrorMsg('Failed to validate map package.');
    } finally {
      setBusy(null);
    }
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 text-xs text-[var(--bw-muted)]">
        Loading Blocker #1 Resolution Sprint Center...
      </div>
    );
  }

  const run = data.standalone100TransitionVerification;

  return (
    <div className="space-y-4 text-xs">
      {/* Header & Strict Boundary Banner */}
      <div className="rounded-xl border border-orange-500/40 bg-[var(--bw-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[var(--bw-text)]">{data.sprintTitle}</h2>
              <span className="rounded bg-red-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-red-500">
                NATIVE BO7 DISABLED (AWAITING KRONOS SDK)
              </span>
            </div>
            <p className="mt-1 text-[var(--bw-muted)]">
              Completion criteria: {data.completionCriteria.statement}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void run100Transitions()}
              className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{busy === 'verify-100' ? 'Running 100 Transitions...' : 'Verify 100 Standalone Transitions'}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-2 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-[11px] text-red-600 dark:text-red-300 flex items-center gap-2">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            Experimental memory-signature probing is strictly excluded as a supported loader. Independent native BO7
            integration stays hard-disabled until Kronos confirms a documented SDK interface.
          </span>
        </div>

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

        {/* 3-Lane Compatibility Testing Center */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {data.compatibilityTestingCenter.lanes.map((lane) => (
            <div
              key={lane.id}
              className={`rounded-lg border p-3 space-y-1.5 ${
                lane.enabled
                  ? 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)]'
                  : 'border-red-500/30 bg-red-500/5'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-[var(--bw-text)]">{lane.title}</span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold shrink-0 ${
                    !lane.enabled
                      ? 'bg-red-500/15 text-red-500'
                      : lane.status.includes('VERIFIED_100')
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : 'bg-amber-500/15 text-amber-500'
                  }`}
                >
                  {lane.status}
                </span>
              </div>
              <div className="font-mono text-[10px] text-[var(--bw-muted)]">{lane.supportedInterface}</div>
              <p className="text-[11px] text-[var(--bw-muted)]">{lane.summary}</p>
            </div>
          ))}
        </div>

        {/* 100-Transition Standalone Verification Telemetry */}
        {run && (
          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/5 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" />
                <span>Measured Standalone 100-Transition Evidence ({run.runId})</span>
              </div>
              <span className="font-mono text-[10px] text-[var(--bw-muted)]">
                SHA-256: {run.evidenceSha256.slice(0, 16)}…
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 font-mono text-[11px]">
              <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2">
                <div className="text-[10px] text-[var(--bw-muted)]">Transitions</div>
                <div className="font-bold text-emerald-500">
                  {run.transitionsSucceeded}/{run.transitionsAttempted}
                </div>
              </div>
              <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2">
                <div className="text-[10px] text-[var(--bw-muted)]">Atomic Rollbacks</div>
                <div className="font-bold text-emerald-500">
                  {run.rollbacksRecoveredCleanly}/{run.rollbackFaultsInjected}
                </div>
              </div>
              <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2">
                <div className="text-[10px] text-[var(--bw-muted)]">Player State</div>
                <div className="font-bold text-emerald-500">
                  {run.persistentPlayerStateVerified ? 'PRESERVED' : 'CORRUPTED'}
                </div>
              </div>
              <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2">
                <div className="text-[10px] text-[var(--bw-muted)]">Resource Leaks</div>
                <div className="font-bold text-emerald-500">{run.resourceLeaksDetected}</div>
              </div>
              <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2">
                <div className="text-[10px] text-[var(--bw-muted)]">Measured Time</div>
                <div className="font-bold text-[var(--bw-text)]">{run.durationMs} ms</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Audit + 5-Domain Package Validator */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2.5">
          <h3 className="font-bold text-[var(--bw-text)] flex items-center gap-1.5">
            <ShieldAlert className="h-4 w-4 text-orange-500" />
            <span>1. Map-Loading Implementation Audit</span>
          </h3>
          <div className="space-y-2">
            {data.implementationAudit.map((item) => (
              <div key={item.id} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-semibold text-[var(--bw-text)]">{item.functionName}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                      item.classification === 'implemented_verified_standalone'
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : item.classification === 'dependent_on_undocumented_engine_api'
                          ? 'bg-red-500/15 text-red-500'
                          : 'bg-amber-500/15 text-amber-500'
                    }`}
                  >
                    {item.classification.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="font-mono text-[10px] text-[var(--bw-muted)]">{item.sourcePath}</div>
                <div className="text-[11px] text-[var(--bw-muted)]">{item.notes}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-[var(--bw-text)]">
              2. Independent Map Package Validator &amp; Muse World Registry
            </h3>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void revalidateMinimalMap()}
              className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1 text-[11px] font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] disabled:opacity-50"
            >
              {busy === 'validate-pkg' ? 'Validating...' : 'Re-Validate Minimal Original Map'}
            </button>
          </div>
          <div className="space-y-2">
            {data.recentPackageValidations.slice(0, 4).map((val) => (
              <div key={`${val.mapId}-${val.validatedAt}`} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold font-mono text-[var(--bw-text)]">{val.mapId}</span>
                  <span className={`font-mono text-[10px] font-bold ${val.valid ? 'text-emerald-500' : 'text-red-500'}`}>
                    {val.valid ? '5/5 DOMAINS PASS' : 'VALIDATION FAILED'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                  {val.domains.map((d) => (
                    <span
                      key={d.domain}
                      className={`rounded px-1.5 py-0.5 ${
                        d.passed ? 'bg-emerald-500/15 text-emerald-500' : 'bg-red-500/15 text-red-500'
                      }`}
                    >
                      {d.domain}: {d.passed ? 'OK' : 'FAIL'}
                    </span>
                  ))}
                </div>
                <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                  Package SHA-256: {val.packageSha256.slice(0, 20)}…
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Kronos Developer Request + Documented Compatibility Options + Real Evidence Ledger */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-[var(--bw-text)] flex items-center gap-1.5">
                <FileCode2 className="h-4 w-4 text-orange-500" />
                <span>3. Kronos Developer Request Package (Documented SDK Only)</span>
              </h3>
              <p className="text-[11px] text-[var(--bw-muted)]">
                Exact missing C-ABI interface spec + validated minimal original test map ({data.kronosDeveloperRequest.minimalTestMapId}).
              </p>
            </div>
            <a
              href={data.kronosDeveloperRequest.downloadUrl}
              download={data.kronosDeveloperRequest.fileName}
              className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Kronos Request ZIP</span>
            </a>
          </div>
          <div className="space-y-1.5">
            {data.kronosDeveloperRequest.missingInterfaces.map((iface) => (
              <div key={iface.symbol} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2 space-y-0.5">
                <div className="font-mono text-[11px] font-semibold text-orange-500">{iface.signature}</div>
                <div className="text-[11px] text-[var(--bw-muted)]">{iface.purpose}</div>
              </div>
            ))}
          </div>
          <div className="font-mono text-[10px] text-[var(--bw-muted)]">
            ZIP SHA-256: {data.kronosDeveloperRequest.sha256.slice(0, 24)}…
          </div>
        </div>

        <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
          <h3 className="font-bold text-[var(--bw-text)]">4. Real Evidence Ledger (Compiler Logs, Hashes &amp; Measured Runs)</h3>
          {data.evidenceLedger.length === 0 ? (
            <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 text-[11px] text-[var(--bw-muted)]">
              No runtime evidence recorded yet. Click &ldquo;Verify 100 Standalone Transitions&rdquo; or run a package validation to record measured SHA-256 evidence.
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {data.evidenceLedger.slice(0, 12).map((ev) => (
                <div key={ev.id} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-[var(--bw-text)]">
                      [{ev.kind}] {ev.mapId}
                    </span>
                    <span className="font-mono text-[10px] text-emerald-500">
                      {ev.artifactSha256.slice(0, 14)}…
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--bw-muted)]">{ev.summary}</div>
                  {ev.logExcerpt && (
                    <pre className="rounded bg-zinc-950 p-2 font-mono text-[10px] text-zinc-200 overflow-x-auto">
                      {ev.logExcerpt}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
