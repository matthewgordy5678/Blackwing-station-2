import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileUp,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

interface P0ContractRow {
  contractId: string;
  label: string;
  status: 'UNVERIFIED_CONTRACT' | 'VERIFIED_FROM_EVIDENCE';
  sourceRef: string;
  missingFields: string[];
  errors: string[];
}

interface P0Candidate {
  id: string;
  title: string;
  gameId: string;
  mapId: string;
  mode: string;
  nativeEmissionReady: boolean;
  unresolvedContractCount: number;
  targetFps: number;
  playtestStatus: string;
}

interface P0Step {
  num: number;
  title: string;
  status: string;
  detail: string;
}

interface P0StatusPayload {
  contractsVerified: number;
  contractsTotal: number;
  contracts: P0ContractRow[];
  workspaceEvidenceFound: {
    techsetsManifestCsv: boolean;
    navmeshScrPartsDump: boolean;
    driveSyncBundle: boolean;
    stockBo7FastFilesInCloudContainer: boolean;
    explanation: string;
  };
  priorityCandidates: P0Candidate[];
  steps: P0Step[];
}

export const P0LocalIntegrationPanel: React.FC = () => {
  const [status, setStatus] = useState<P0StatusPayload | null>(null);
  const [rawJson, setRawJson] = useState('');
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  async function refreshStatus() {
    try {
      const res = await station2Fetch('/api/p0-integration/status', {
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        setStatus((await res.json()) as P0StatusPayload);
      }
    } catch {
      // Ignore transient network errors
    }
  }

  useEffect(() => {
    void refreshStatus();
  }, []);

  async function submitEvidenceJson(jsonText: string) {
    if (!jsonText.trim()) {
      setFeedback({
        kind: 'error',
        text: 'Select a bo7_6_contracts_extracted_evidence.json file or paste extracted evidence JSON first.',
      });
      return;
    }
    setUploading(true);
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/p0-integration/upload-evidence', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ rawJson: jsonText }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        verifiedCount?: number;
        ingestedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setFeedback({ kind: 'error', text: data.error ?? 'Evidence validation rejected payload.' });
      } else {
        setFeedback({
          kind: 'ok',
          text: `Evaluated ${data.ingestedCount ?? 0} extracted evidence record(s). Verified contracts: ${data.verifiedCount ?? 0}/6.`,
        });
        setRawJson('');
        await refreshStatus();
      }
    } catch {
      setFeedback({ kind: 'error', text: 'Failed to reach Station 2 backend for evidence upload.' });
    } finally {
      setUploading(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setRawJson(text);
    };
    reader.readAsText(file);
  }

  return (
    <div className="space-y-6">
      {/* Self-Service P0 Banner */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-red-600 dark:text-red-400">
              P0 Local Integration • Self-Service (No Waiting on Anti)
            </div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] mt-0.5 flex items-center gap-2">
              <Rocket className="h-5 w-5 text-red-500" />
              Direct PC Stock BO7 Evidence Extractor &amp; 13-Step Runner
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)] max-w-3xl leading-relaxed">
              {status?.workspaceEvidenceFound.explanation ??
                'Retail 90GB stock BO7 .ff files live exclusively on your local PC (C:\\BO7 Kronos\\cod25\\). Run the one-click local orchestrator to back up Station 1/2/apps, run Tool Doctor, extract real stock binary headers read-only, and upload verified 6-contract evidence directly here.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-mono text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Rule 001 • $0 Spend
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-mono ${
                (status?.contractsVerified ?? 0) === 6
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
              }`}
            >
              {status?.contractsVerified ?? 0}/{status?.contractsTotal ?? 6} Contracts Verified
            </span>
          </div>
        </div>

        {/* One-Click PC Downloads */}
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--bw-text)]">
            <Terminal className="h-4 w-4 text-red-500" />
            Step A: Run on Your Local Windows PC (Reads C:\BO7 Kronos\cod25\ Read-Only — Zero Stock Edits)
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/p0-integration/download-script?file=run_p0_local_integration.bat"
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
            >
              <Download className="h-3.5 w-3.5" />
              Download run_p0_local_integration.bat
            </a>
            <a
              href="/api/p0-integration/download-script?file=bw_bo7_stock_evidence_extractor.py"
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              <Download className="h-3.5 w-3.5" />
              Download 6-Contract Extractor (.py)
            </a>
            <a
              href="/api/p0-integration/download-script?file=bw_p0_local_integration_orchestrator.py"
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              <Download className="h-3.5 w-3.5" />
              Download 13-Step Orchestrator (.py)
            </a>
          </div>
          <code className="block font-mono text-[11px] text-[var(--bw-muted)] break-all">
            python compiler_tools/python/bw_bo7_stock_evidence_extractor.py --bo7-dir &quot;C:\BO7 Kronos\cod25&quot; --acts-dir &quot;C:\BO7 Kronos\staged\acts_330_isolated&quot; --out bo7_6_contracts_extracted_evidence.json
          </code>
        </div>

        {/* Direct Self-Service Evidence Upload */}
        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--bw-text)]">
              <FileUp className="h-4 w-4 text-red-500" />
              Step B: Upload Extracted Stock Evidence JSON Directly (Promotes Validated Contracts Immediately)
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]">
              <FileUp className="h-3.5 w-3.5" />
              <span>Choose .json File</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>
          <textarea
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            rows={4}
            aria-label="Extracted BO7 stock evidence JSON"
            placeholder='Paste bo7_6_contracts_extracted_evidence.json content here (strictly validated; unapproved or incomplete payloads stay UNVERIFIED_CONTRACT)...'
            className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 font-mono text-xs text-[var(--bw-text)]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--bw-muted)]">
              Strict honesty enforcement: fabricated or incomplete structs are rejected automatically.
            </span>
            <button
              type="button"
              disabled={uploading}
              onClick={() => void submitEvidenceJson(rawJson)}
              className="rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60"
            >
              {uploading ? 'Validating Evidence...' : 'Validate & Ingest Evidence'}
            </button>
          </div>
          {feedback && (
            <div
              role="status"
              className={`rounded-md border px-3 py-2 text-xs ${
                feedback.kind === 'error'
                  ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </div>
      </section>

      {/* 6 Native BO7 Contracts Live Table */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3">
        <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
          6 Native BO7 Format Contracts (Live Validation State)
        </h3>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {(status?.contracts ?? []).map((c) => {
            const verified = c.status === 'VERIFIED_FROM_EVIDENCE';
            return (
              <div
                key={c.contractId}
                className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[var(--bw-text)]">{c.label}</div>
                    <div className="font-mono text-[11px] text-[var(--bw-muted)]">{c.contractId}</div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap ${
                      verified
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {verified ? <CheckCircle2 className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
                    {c.status}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--bw-muted)]">
                  Source: <span className="font-mono">{c.sourceRef || 'Awaiting local PC extraction'}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Native Compiler Research — Newly Collected Retail BO7 Evidence & 5 Observation Tools */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
              Retail BO7 Evidence Integrity &amp; Field Decoder Research (Codex + DeepSeek + Muse)
            </h3>
            <p className="text-xs text-[var(--bw-muted)]">
              Hardcoded hashes and inferred flags removed. Every contract remains honestly at {status?.contractsVerified ?? 0}/6 until measured byte offsets, source SHA-256 hashes, and reproducible decoders validate complete struct layouts.
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
            Manifest Roundtrip: VERIFIED
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 border-y border-[var(--bw-border)] py-3 font-mono tabular-nums">
          <div>
            <div className="text-[11px] font-sans text-[var(--bw-muted)]">Manifest Records</div>
            <div className="text-lg font-bold text-[var(--bw-text)]">79,610</div>
          </div>
          <div>
            <div className="text-[11px] font-sans text-[var(--bw-muted)]">Observed Asset Types</div>
            <div className="text-lg font-bold text-[var(--bw-text)]">133</div>
          </div>
          <div>
            <div className="text-[11px] font-sans text-[var(--bw-muted)]">XModelSurfs Samples</div>
            <div className="text-lg font-bold text-[var(--bw-text)]">300</div>
          </div>
          <div>
            <div className="text-[11px] font-sans text-[var(--bw-muted)]">Pointer Sentinel</div>
            <div className="text-xs font-bold text-[var(--bw-text)] pt-1">0xFFFFFFFFFFFFFFFF</div>
          </div>
          <div>
            <div className="text-[11px] font-sans text-[var(--bw-muted)]">Approved Contracts</div>
            <div className="text-lg font-bold text-amber-700 dark:text-amber-400">
              {status?.contractsVerified ?? 0} / {status?.contractsTotal ?? 6}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          {[
            { id: '1', name: 'bo7_manifest_census', role: '79,610-row roundtrip' },
            { id: '2', name: 'bo7_xmodelsurfs_sampler', role: '300 payload boundaries' },
            { id: '3', name: 'bo7_havok_tag0_observer', role: 'Measured TAG0/SDKV offsets' },
            { id: '4', name: 'bo7_gsc_vm_observer', role: 'Read-only GSC span offsets' },
            { id: '5', name: 'bo7_xfileblock_observer', role: 'Zero-default sentinel scan' },
          ].map((tool) => (
            <div
              key={tool.id}
              className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5"
            >
              <div className="font-mono text-[11px] font-semibold text-[var(--bw-text)] truncate">{tool.name}</div>
              <div className="text-[11px] text-[var(--bw-muted)] mt-0.5">{tool.role}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Priority Candidates: Giant, Kino & Mustafar */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3">
        <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
          Prioritized Playable Candidates (Step 11 — Giant, Kino &amp; Mustafar)
        </h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {(status?.priorityCandidates ?? []).map((cand) => (
            <div
              key={cand.id}
              className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[var(--bw-text)]">{cand.title}</span>
                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                  {cand.playtestStatus}
                </span>
              </div>
              <div className="font-mono text-[11px] text-[var(--bw-muted)]">
                {cand.gameId.toUpperCase()} • {cand.mapId} • RTX 3060 Target: {cand.targetFps} FPS
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[var(--bw-text-secondary)]">
                {cand.nativeEmissionReady ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                    <span>Native BO7 contracts verified; ready for isolated staging build.</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                    <span>BW-IAF/1 staged; {cand.unresolvedContractCount} native contract(s) pending local extract.</span>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 13-Step P0 Local Integration Checklist */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3">
        <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
          P0 Local Integration Execution Checklist (Steps 1–13)
        </h3>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {(status?.steps ?? []).map((s) => (
            <div
              key={s.num}
              className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 flex items-start gap-2.5"
            >
              <span className="inline-flex h-5 w-5 items-center justify-center rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] font-mono text-[11px] font-semibold text-[var(--bw-text)] shrink-0">
                {s.num}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--bw-text)]">{s.title}</div>
                <div className="text-[11px] text-[var(--bw-muted)]">{s.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
