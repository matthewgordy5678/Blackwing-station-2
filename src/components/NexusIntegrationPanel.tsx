import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, ShieldCheck } from 'lucide-react';
import { station2Fetch } from '../services/station2Session';

type NexusTaskStatus = 'queued' | 'in_progress' | 'verified' | 'blocked';

interface NexusTask {
  id: string;
  lane: 'Anti' | 'Codex' | 'DeepSeek' | 'Muse' | 'Game Dev';
  priority: 'P0' | 'P1';
  title: string;
  detail: string;
  status: NexusTaskStatus;
  linkedContracts: string[];
  updatedAt: string;
  lastResultNote: string;
}

interface NativeContract {
  contractId: string;
  label: string;
  status: 'UNVERIFIED_CONTRACT' | 'VERIFIED_FROM_EVIDENCE';
  evidenceSha256: string | null;
  sourceRef: string;
  verifiedAt: string | null;
  verifiedFields: Record<string, unknown>;
  errors: string[];
  missingFields: string[];
}

interface DeepSeekReconciliation {
  ok: boolean;
  checkedAt: string;
  conflictCount: number;
  conflicts: Array<{
    file: string;
    candidateLines: [number, number];
    p0OwnedLines: [number, number];
    resolution: string;
  }>;
  stockViolations: string[];
  cleanFiles: string[];
}

interface MuseAudit {
  ok: boolean;
  auditedAt: string;
  checks: Record<string, boolean>;
  touchedCanonicalFiles: string[];
  verifiedContractsCount: number;
  unverifiedContractsCount: number;
}

interface NexusBridgeSnapshot {
  transportMode: 'http-nexus-live' | 'drive-fallback';
  nexusConfigured: boolean;
  nexusHost: string | null;
  lastSyncAt: string | null;
  lastSyncSummary: string;
  tasks: NexusTask[];
  contracts: NativeContract[];
  dedupFingerprints: Record<string, string>;
  lastReconciliation: DeepSeekReconciliation | null;
  lastMuseAudit: MuseAudit | null;
}

const TASK_STATUS_STYLE: Record<NexusTaskStatus, { label: string; cls: string }> = {
  queued: { label: 'Queued', cls: 'text-[#8C9AB0]' },
  in_progress: { label: 'In Progress', cls: 'text-[#FBBF24]' },
  verified: { label: 'Verified', cls: 'text-[#4ADE80]' },
  blocked: { label: 'Blocked', cls: 'text-[#F87171]' },
};

interface NexusIntegrationPanelProps {
  mode: 'queue' | 'contracts';
}

export function NexusIntegrationPanel({ mode }: NexusIntegrationPanelProps) {
  const [bridge, setBridge] = useState<NexusBridgeSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // DeepSeek reconciliation form state
  const [diffText, setDiffText] = useState('');

  // Anti evidence ingestion form state
  const [selectedContractId, setSelectedContractId] = useState('xmodel_header');
  const [sourceRef, setSourceRef] = useState('anti:approved_stock_dump');
  const [evidenceJson, setEvidenceJson] = useState('');

  const loadBridge = useCallback(async () => {
    try {
      const res = await station2Fetch('/api/nexus/bridge', { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { bridge: NexusBridgeSnapshot };
      setBridge(data.bridge);
    } catch (err) {
      setNotice({
        tone: 'err',
        text: err instanceof Error ? `Failed to load Nexus bridge: ${err.message}` : 'Failed to load Nexus bridge.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBridge();
  }, [loadBridge]);

  async function handleSyncNexus() {
    setBusyAction('sync');
    setNotice(null);
    try {
      const res = await station2Fetch('/api/nexus/sync', { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as {
        syncedViaHttp?: boolean;
        message?: string;
        bridge?: NexusBridgeSnapshot;
        state?: NexusBridgeSnapshot;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (data.state) setBridge(data.state);
      setNotice({
        tone: data.syncedViaHttp ? 'ok' : 'warn',
        text: data.message || 'Nexus exchange completed.',
      });
    } catch (err) {
      setNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Nexus sync failed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleMuseAudit() {
    setBusyAction('muse');
    setNotice(null);
    try {
      const res = await station2Fetch('/api/nexus/muse-audit', { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as {
        audit?: MuseAudit;
        state?: NexusBridgeSnapshot;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (data.state) setBridge(data.state);
      const passedCount = data.audit ? Object.values(data.audit.checks).filter(Boolean).length : 0;
      const totalCount = data.audit ? Object.keys(data.audit.checks).length : 0;
      setNotice({
        tone: data.audit?.ok ? 'ok' : 'err',
        text: data.audit?.ok
          ? `Muse independent audit passed (${passedCount}/${totalCount} checks).`
          : `Muse audit flagged ${totalCount - passedCount} failing check(s).`,
      });
    } catch (err) {
      setNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Muse audit failed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTaskStatusChange(taskId: string, status: NexusTaskStatus) {
    setBusyAction(taskId);
    try {
      const res = await station2Fetch(`/api/nexus/tasks/${encodeURIComponent(taskId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json().catch(() => ({}))) as { bridge?: NexusBridgeSnapshot; error?: string };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (data.bridge) setBridge(data.bridge);
    } catch (err) {
      setNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Task update failed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReconcileDiff() {
    if (!diffText.trim()) {
      setNotice({ tone: 'warn', text: 'Paste a DeepSeek unified diff before checking for hunk overlaps.' });
      return;
    }
    setBusyAction('reconcile');
    setNotice(null);
    try {
      const res = await station2Fetch('/api/nexus/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ diffText }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reconciliation?: DeepSeekReconciliation;
        state?: NexusBridgeSnapshot;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (data.state) setBridge(data.state);
      setNotice({
        tone: data.reconciliation?.ok ? 'ok' : 'err',
        text: data.reconciliation?.ok
          ? `Zero hunk overlaps detected across ${data.reconciliation.cleanFiles.length} file(s).`
          : `Detected ${data.reconciliation?.conflictCount ?? 0} hunk conflict(s) and ${data.reconciliation?.stockViolations.length ?? 0} Rule-001 violation(s).`,
      });
    } catch (err) {
      setNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Patch overlap check failed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleIngestEvidence() {
    if (!evidenceJson.trim()) {
      setNotice({ tone: 'warn', text: 'Paste an approved JSON stock-dump evidence payload first.' });
      return;
    }
    let parsedPayload: Record<string, unknown>;
    try {
      const raw = JSON.parse(evidenceJson) as unknown;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('Evidence must be a JSON object.');
      }
      parsedPayload = raw as Record<string, unknown>;
    } catch (err) {
      setNotice({
        tone: 'err',
        text: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON payload.',
      });
      return;
    }

    setBusyAction('evidence');
    setNotice(null);
    try {
      const res = await station2Fetch('/api/nexus/evidence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contractId: selectedContractId,
          sourceRef: sourceRef.trim() || 'anti:approved_stock_dump',
          payload: parsedPayload,
        }),
      });
      const data = (await res.json()) as {
        ingestedCount?: number;
        verifiedCount?: number;
        duplicatesSkipped?: Array<{ contractId: string; existingRef: string }>;
        results?: NativeContract[];
        state?: NexusBridgeSnapshot;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (data.state) setBridge(data.state);
      if (data.duplicatesSkipped && data.duplicatesSkipped.length > 0) {
        setNotice({
          tone: 'warn',
          text: `Duplicate evidence skipped (already indexed as ${data.duplicatesSkipped[0].existingRef}).`,
        });
      } else {
        const latest = data.results?.[0];
        if (latest?.status === 'VERIFIED_FROM_EVIDENCE') {
          setNotice({
            tone: 'ok',
            text: `${latest.label} verified from approved evidence (${data.verifiedCount}/6 contracts verified).`,
          });
        } else {
          const reason = latest?.errors[0] || latest?.missingFields[0] || 'Contract remains unverified.';
          setNotice({ tone: 'warn', text: `Contract stayed UNVERIFIED_CONTRACT: ${reason}` });
        }
      }
    } catch (err) {
      setNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Evidence ingestion failed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  if (loading) {
    return (
      <section className="border border-[#222D40] bg-[#111723] rounded-lg p-5 space-y-3" aria-busy="true">
        <div className="h-4 w-56 bg-[#1A2232] rounded" />
        <div className="h-3 w-96 max-w-full bg-[#161E2E] rounded" />
        <div className="h-24 w-full bg-[#0E1420] rounded" />
      </section>
    );
  }

  if (!bridge) {
    return (
      <section className="border border-[#222D40] bg-[#111723] rounded-lg p-5 text-xs text-[#F87171]">
        Nexus bridge state unavailable. Refresh the page or check the backend server.
      </section>
    );
  }

  const verifiedContracts = bridge.contracts.filter((c) => c.status === 'VERIFIED_FROM_EVIDENCE').length;
  const dedupCount = Object.keys(bridge.dedupFingerprints).length;

  if (mode === 'queue') {
    return (
      <section aria-labelledby="nexus-bridge-queue-heading" className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <h2 id="nexus-bridge-queue-heading" className="text-lg font-semibold text-white">
              Nexus Bridge &amp; P0 Compiler Task Queue
            </h2>
            <p className="text-xs text-[#8C9AB0] mt-1">
              {bridge.transportMode === 'http-nexus-live'
                ? `HTTP Nexus connected (${bridge.nexusHost ?? 'configured'})`
                : 'Google Drive fallback active'}
              {' · '}
              <span className="font-mono tabular-nums">{verifiedContracts}/6</span> native contracts verified
              {' · '}
              <span className="font-mono tabular-nums">{dedupCount}</span> research fingerprints indexed
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSyncNexus()}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'sync' ? 'animate-spin' : ''}`} aria-hidden="true" />
              Sync Nexus
            </button>
            <button
              type="button"
              onClick={() => void handleMuseAudit()}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1A2232] hover:bg-[#243044] disabled:opacity-60 text-[#E6ECF5] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#4ADE80]" aria-hidden="true" />
              Run Muse Audit
            </button>
            <a
              href="/api/nexus/drive-packet"
              download="blackwing_nexus_exchange.json"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1A2232] hover:bg-[#243044] text-[#E6ECF5] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-[#8C9AB0]" aria-hidden="true" />
              Download Drive Packet
            </a>
          </div>
        </div>

        {notice && (
          <div
            role="status"
            className={`px-4 py-2.5 text-xs rounded-md border ${
              notice.tone === 'ok'
                ? 'border-[#1E3A2F] bg-[#0F1F18] text-[#4ADE80]'
                : notice.tone === 'warn'
                  ? 'border-[#3F3116] bg-[#1D170B] text-[#FBBF24]'
                  : 'border-[#451E24] bg-[#210F13] text-[#F87171]'
            }`}
          >
            {notice.text}
          </div>
        )}

        <div className="border border-[#222D40] bg-[#111723] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#222D40] text-[11px] text-[#738299]">
                  <th className="py-2.5 pl-5 pr-3 whitespace-nowrap">Lane</th>
                  <th className="py-2.5 px-3">Active P0 / P1 Task</th>
                  <th className="py-2.5 px-3">Latest Result</th>
                  <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1C2638]">
                {bridge.tasks.map((task) => {
                  const st = TASK_STATUS_STYLE[task.status];
                  return (
                    <tr key={task.id} className="hover:bg-[#151D2C]">
                      <td className="py-3 pl-5 pr-3 font-semibold text-white whitespace-nowrap">
                        {task.lane}
                        <span className="ml-2 font-mono text-[11px] text-[#738299]">{task.priority}</span>
                      </td>
                      <td className="py-3 px-3 text-[#C7D1E0]">
                        <div className="font-medium text-[#E6ECF5]">{task.title}</div>
                        <div className="text-[11px] text-[#8C9AB0] mt-0.5">{task.detail}</div>
                      </td>
                      <td className="py-3 px-3 text-[11px] text-[#9AA8BE]">{task.lastResultNote}</td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <label className="sr-only" htmlFor={`task-status-${task.id}`}>
                          Status for {task.lane}
                        </label>
                        <select
                          id={`task-status-${task.id}`}
                          value={task.status}
                          disabled={busyAction === task.id}
                          onChange={(e) =>
                            void handleTaskStatusChange(task.id, e.target.value as NexusTaskStatus)
                          }
                          className={`h-8 px-2 text-xs font-medium bg-[#0B0F17] border border-[#222D40] rounded-md focus-visible:outline-2 focus-visible:outline-[#DC2626] ${st.cls}`}
                        >
                          <option value="queued">Queued</option>
                          <option value="in_progress">In Progress</option>
                          <option value="verified">Verified</option>
                          <option value="blocked">Blocked</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* DeepSeek Hunk Overlap Reconciler */}
          <div className="border-t border-[#222D40] p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">DeepSeek Manifest &amp; Serializer Overlap Check</h3>
                <p className="text-xs text-[#8C9AB0] mt-0.5">
                  Paste a candidate unified diff to verify zero line-range conflicts against the P0 verified patch and Rule 001.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleReconcileDiff()}
                disabled={busyAction !== null}
                className="px-3 py-1.5 text-xs font-medium bg-[#1A2232] hover:bg-[#243044] disabled:opacity-60 text-[#E6ECF5] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Check Patch Overlap
              </button>
            </div>
            <textarea
              value={diffText}
              onChange={(e) => setDiffText(e.target.value)}
              rows={3}
              placeholder="--- a/bw_bo7_manifest_codec.py&#10;+++ b/bw_bo7_manifest_codec.py&#10;@@ -140,4 +140,10 @@"
              className="w-full p-3 font-mono text-xs bg-[#0B0F17] border border-[#222D40] rounded-md text-[#E6ECF5] placeholder:text-[#66758C] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
            />
            {bridge.lastReconciliation && (
              <div className="text-xs font-mono text-[#9AA8BE] tabular-nums">
                Last check:{' '}
                <span className={bridge.lastReconciliation.ok ? 'text-[#4ADE80]' : 'text-[#F87171]'}>
                  {bridge.lastReconciliation.ok ? 'Zero Conflicts' : `${bridge.lastReconciliation.conflictCount} Conflict(s)`}
                </span>
                {bridge.lastReconciliation.conflicts.length > 0 && (
                  <span className="ml-2 text-[#F87171]">
                    {bridge.lastReconciliation.conflicts[0].resolution}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  // mode === 'contracts'
  return (
    <section aria-labelledby="six-native-contracts-heading" className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <h2 id="six-native-contracts-heading" className="text-lg font-semibold text-white">
            Six BO7 Native Format Contracts &amp; Evidence Gate
          </h2>
          <p className="text-xs text-[#8C9AB0] mt-1">
            Contracts remain explicitly <span className="font-mono text-[#FBBF24]">UNVERIFIED_CONTRACT</span> until approved stock-dump evidence from Anti validates cleanly ·{' '}
            <span className="font-mono tabular-nums">{verifiedContracts}/6</span> verified ·{' '}
            <span className="font-mono tabular-nums">{dedupCount}</span> research hashes indexed
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleMuseAudit()}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1A2232] hover:bg-[#243044] disabled:opacity-60 text-[#E6ECF5] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#4ADE80]" aria-hidden="true" />
            Run Muse Audit
          </button>
          <button
            type="button"
            onClick={() => void handleSyncNexus()}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'sync' ? 'animate-spin' : ''}`} aria-hidden="true" />
            Pull Nexus Evidence
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`px-4 py-2.5 text-xs rounded-md border ${
            notice.tone === 'ok'
              ? 'border-[#1E3A2F] bg-[#0F1F18] text-[#4ADE80]'
              : notice.tone === 'warn'
                ? 'border-[#3F3116] bg-[#1D170B] text-[#FBBF24]'
                : 'border-[#451E24] bg-[#210F13] text-[#F87171]'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="border border-[#222D40] bg-[#111723] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#222D40] text-[11px] text-[#738299]">
                <th className="py-2.5 pl-5 pr-3 whitespace-nowrap">Contract</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-3">Required Approved Evidence / Verified Facts</th>
                <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">Evidence SHA-256</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C2638]">
              {bridge.contracts.map((c) => {
                const isVerified = c.status === 'VERIFIED_FROM_EVIDENCE';
                return (
                  <tr key={c.contractId} className="hover:bg-[#151D2C]">
                    <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                      <div className="font-medium text-white">{c.label}</div>
                      <div className="font-mono text-[11px] text-[#738299]">{c.contractId}</div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] whitespace-nowrap">
                      <span className={isVerified ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}>
                        {isVerified ? 'VERIFIED_FROM_EVIDENCE' : 'UNVERIFIED_CONTRACT'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[#9AA8BE]">
                      {isVerified ? (
                        <span className="font-mono text-[11px] text-[#C7D1E0]">
                          {Object.entries(c.verifiedFields)
                            .slice(0, 4)
                            .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
                            .join(' · ')}
                        </span>
                      ) : (
                        <span>{c.errors[0] || c.missingFields[0]}</span>
                      )}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right font-mono text-[11px] text-[#738299] whitespace-nowrap tabular-nums">
                      {c.evidenceSha256 ? c.evidenceSha256.slice(0, 12) : 'Awaiting Anti'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Anti Approved Evidence Ingestion Form */}
        <div className="border-t border-[#222D40] p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">Ingest Approved Anti Format Evidence</h3>
              <p className="text-xs text-[#8C9AB0] mt-0.5">
                Deduplicated by SHA-256 against completed local research. Requires <span className="font-mono">approved_stock_evidence: true</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleIngestEvidence()}
              disabled={busyAction !== null}
              className="px-3.5 py-1.5 text-xs font-medium bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Ingest Evidence
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="contract-select" className="block text-[11px] text-[#8C9AB0] mb-1">
                Target Format Contract
              </label>
              <select
                id="contract-select"
                value={selectedContractId}
                onChange={(e) => setSelectedContractId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-[#0B0F17] border border-[#222D40] rounded-md text-[#E6ECF5] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
              >
                {bridge.contracts.map((c) => (
                  <option key={c.contractId} value={c.contractId}>
                    {c.label} ({c.contractId})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="evidence-source-ref" className="block text-[11px] text-[#8C9AB0] mb-1">
                Evidence Source Reference
              </label>
              <input
                id="evidence-source-ref"
                type="text"
                value={sourceRef}
                onChange={(e) => setSourceRef(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-[#E6ECF5] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
              />
            </div>
          </div>
          <textarea
            value={evidenceJson}
            onChange={(e) => setEvidenceJson(e.target.value)}
            rows={3}
            placeholder='{"approved_stock_evidence": true, "type_hash": "0x35c1c6ba", ...}'
            className="w-full p-3 font-mono text-xs bg-[#0B0F17] border border-[#222D40] rounded-md text-[#E6ECF5] placeholder:text-[#66758C] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
          />

          {bridge.lastMuseAudit && (
            <div className="pt-2 border-t border-[#1C2638] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-[#8C9AB0] tabular-nums">
              <span className={bridge.lastMuseAudit.ok ? 'text-[#4ADE80]' : 'text-[#F87171]'}>
                Muse Audit: {bridge.lastMuseAudit.ok ? 'PASS' : 'FAIL'}
              </span>
              {Object.entries(bridge.lastMuseAudit.checks).map(([k, ok]) => (
                <span key={k} className={ok ? 'text-[#9AA8BE]' : 'text-[#F87171]'}>
                  {k}: {ok ? 'ok' : 'fail'}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
