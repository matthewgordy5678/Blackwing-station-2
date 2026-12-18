import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CloudUpload,
  Copy,
  Download,
  FolderUp,
  Search,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';
import {
  clearExpiredDriveToken,
  getCachedDriveToken,
  signInWithGoogleDrive,
} from '../services/googleDriveAuth';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

interface ToolAuditFinding {
  ruleId: string;
  severity: 'error' | 'warning' | 'info';
  line: number;
  autoFixable: boolean;
  message: string;
  fix: string;
}

interface BlackwingToolRecord {
  id: string;
  name: string;
  relPath: string;
  category: string;
  ext: string;
  origin: 'station2-builtin' | 'drive-synced' | 'pc-catalog-ref' | 'user-imported';
  status:
    | 'upgraded-verified'
    | 'bo7-ready'
    | 'upgrade-available'
    | 'needs-manual-upgrade'
    | 'clearance-gated'
    | 'pc-sync-needed';
  readinessScore: number;
  summary: string;
  bo7UpgradeNote: string;
  findings: ToolAuditFinding[];
  upgradesApplied: string[];
  hasUpgradedSource?: boolean;
}

interface BatchUpgradeResponse {
  totalProcessed: number;
  upgradedCount: number;
  cleanCount: number;
  manualAttentionCount: number;
  combinedPatch: string;
  results: Array<{
    record: BlackwingToolRecord;
    changed: boolean;
    unifiedDiff: string;
  }>;
  mergedCatalog: BlackwingToolRecord[];
}

const STATUS_LABELS: Record<BlackwingToolRecord['status'], { label: string; cls: string }> = {
  'upgraded-verified': { label: 'BO7 Upgraded', cls: 'text-[#4ADE80]' },
  'bo7-ready': { label: 'BO7 Ready', cls: 'text-[#38BDF8]' },
  'upgrade-available': { label: 'Upgrade Ready', cls: 'text-[#FBBF24]' },
  'needs-manual-upgrade': { label: 'Manual Review', cls: 'text-[#F87171]' },
  'clearance-gated': { label: 'Codex 5 Gate', cls: 'text-[#C084FC]' },
  'pc-sync-needed': { label: 'On PC (Run Upgrader)', cls: 'text-[#9AA8BE]' },
};

const SAMPLE_PC_BATCH = [
  {
    filename: 'tools/bw_legacy_map_launcher.py',
    content: `import argparse\nimport subprocess\n\ndef main():\n    ap = argparse.ArgumentParser()\n    ap.add_argument("--host", default="zm_sat_scarab")\n    args = ap.parse_args()\n    print("Launching BO7 map on", args.host)\n`,
  },
  {
    filename: 'tools/lui/bw_legacy_hud_post.lua',
    content: `-- Legacy Blackwing HUD script before BO7 upgrade\nDvar.SetDvarString("party_maxplayers", "18")\nDvar.SetDvarString("bw_rule_zspeed", "2")\n\nfunction LUI.UIRoot.QueueMouseInput(self, event)\n  return true\nend\n`,
  },
  {
    filename: 'tools/own_map/bw_custom_weapons.gsc',
    content: `function bw_give_wonder(player)\n{\n    [[ level.zm_dm_give_named_fn ]](player, "ray_gun_zm");\n}\n`,
  },
  {
    filename: 'tools/launch_bo7_stage.bat',
    content: `@echo off\npy -3 C:\\BO7 Kronos\\tools\\bw_own_map_session.py --verify\n`,
  },
];

function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function Bo7AllToolsUpgraderPanel() {
  const [tools, setTools] = useState<BlackwingToolRecord[]>([]);
  const [toolsDir, setToolsDir] = useState('C:\\BO7 Kronos\\tools');
  const [pcBulkCmd, setPcBulkCmd] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [batchReport, setBatchReport] = useState<BatchUpgradeResponse | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDriveSave, setConfirmDriveSave] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    station2Fetch(`/api/bo7-tools/catalog?toolsDir=${encodeURIComponent(toolsDir)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.tools) {
          setTools((prev) => (prev.length > data.tools.length ? prev : data.tools));
        }
        if (data?.pcBulkUpgradeCmd) setPcBulkCmd(data.pcBulkUpgradeCmd);
      })
      .catch(() => {});
  }, [toolsDir]);

  const categories = useMemo(() => {
    const set = new Set<string>(tools.map((t) => t.category));
    return ['All', ...Array.from(set).sort()];
  }, [tools]);

  const filteredTools = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tools.filter((t) => {
      if (categoryFilter !== 'All' && t.category !== categoryFilter) return false;
      if (!q) return true;
      return `${t.name} ${t.relPath} ${t.category} ${t.summary} ${t.bo7UpgradeNote}`.toLowerCase().includes(q);
    });
  }, [tools, search, categoryFilter]);

  const readyOrUpgradedCount = useMemo(
    () => tools.filter((t) => t.status === 'upgraded-verified' || t.status === 'bo7-ready').length,
    [tools],
  );

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      setErrorMsg('Clipboard blocked by browser; select the command manually to copy.');
    }
  }

  async function runBatchUpgrade(files: Array<{ filename: string; content: string }>, sourceLabel: string) {
    setBusy(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await station2Fetch('/api/bo7-tools/batch-upgrade', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ files }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Batch BO7 upgrade failed.');
      setBatchReport(data);
      if (Array.isArray(data.mergedCatalog)) {
        setTools(data.mergedCatalog);
      }
      setStatusNotice(
        `Scanned ${data.totalProcessed} tool(s) from ${sourceLabel}: ${data.upgradedCount} auto-upgraded for BO7, ${data.cleanCount} already clean, ${data.manualAttentionCount} needing manual review.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Batch BO7 upgrade failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleFilesSelected(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusNotice(null);

    try {
      const filesArr = Array.from(fileList);
      // Check if user imported blackwing_all_tools_manifest.json from PC upgrader
      const manifestFile = filesArr.find((f) => f.name.toLowerCase().endsWith('.json'));
      if (manifestFile && filesArr.length === 1) {
        const text = await manifestFile.text();
        const res = await station2Fetch('/api/bo7-tools/import-manifest', {
          method: 'POST',
          headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ manifestJson: text }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to import PC tools manifest.');
        if (Array.isArray(data.tools)) setTools(data.tools);
        setStatusNotice(
          `Imported ${data.importedCount} PC Blackwing tools from ${manifestFile.name} — ${data.totalCatalogCount} total tools now loaded in workbench!`,
        );
        return;
      }

      const batch: Array<{ filename: string; content: string }> = [];
      for (const f of filesArr.slice(0, 150)) {
        if (!/\.(py|lua|gsc|bat|ps1)$/i.test(f.name)) continue;
        const content = await f.text();
        const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
        batch.push({ filename: rel, content });
      }
      if (batch.length === 0) {
        throw new Error('Select .py, .lua, .gsc, .bat, .ps1 tool scripts or blackwing_all_tools_manifest.json.');
      }
      await runBatchUpgrade(batch, `${batch.length} imported file(s)`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not read selected tool files.');
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleConfirmedDriveSave() {
    setBusy(true);
    setErrorMsg(null);
    try {
      let token = getCachedDriveToken();
      if (!token) {
        const auth = await signInWithGoogleDrive();
        token = auth.accessToken;
      }

      // If we have a live upgraded patch from imported tools, upload it; otherwise upload full tools ZIP + verified patch
      if (batchReport?.combinedPatch) {
        const res = await station2Fetch('/api/drive/upload', {
          method: 'POST',
          headers: getStation2AuthHeaders({
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          }),
          body: JSON.stringify({
            filename: 'blackwing_all_tools_bo7_upgrades.patch',
            content: batchReport.combinedPatch,
            confirmedByUser: true,
          }),
        });
        const data = await res.json();
        if (res.status === 401 || data?.sessionExpired) {
          clearExpiredDriveToken();
          throw new Error('Google Drive session expired. Tap again to reconnect.');
        }
        if (!res.ok) throw new Error(data?.error || 'Drive upload failed.');
        setStatusNotice(
          `Saved ${data.folderPath ?? 'My Drive/'}${data.file?.name ?? 'blackwing_all_tools_bo7_upgrades.patch'} to Google Drive!`,
        );
      } else {
        const res = await station2Fetch('/api/drive/upload-package', {
          method: 'POST',
          headers: getStation2AuthHeaders({
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          }),
          body: JSON.stringify({
            kind: 'bundle-all',
            confirmedByUser: true,
          }),
        });
        const data = await res.json();
        if (res.status === 401 || data?.sessionExpired) {
          clearExpiredDriveToken();
          throw new Error('Google Drive session expired. Tap again to reconnect.');
        }
        if (!res.ok) throw new Error(data?.error || 'Drive upload failed.');
        const names = (data.files ?? []).map((f: { folderPath: string; name: string }) => `${f.folderPath}${f.name}`).join(' + ');
        setStatusNotice(`Saved ${names} to Google Drive! Run scripts\\run_bo7_upgrade_all_tools.bat on your PC to upgrade all 60+ tools.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Drive upload failed.');
    } finally {
      setBusy(false);
      setConfirmDriveSave(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Top Action & PC Bulk Upgrader Banner */}
      <div className="p-4 rounded-md bg-[#0E1420] border border-[#24324A] space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              All 60+ Blackwing Tools — BO7 Bulk Upgrader &amp; Live Registry
            </h3>
            <p className="text-xs text-[#9AA8BE] mt-0.5 leading-relaxed">
              Includes all <strong className="text-white">{tools.length} verified tools</strong> from your Drive sync &amp; Station 2, plus a safe Python 3 bulk-upgrader (<code className="font-mono text-[#E6ECF5]">bw_bo7_upgrade_all_tools.py</code>) that scans, backs up, and upgrades <strong className="text-white">every tool in your PC folder</strong> with AST verification and exports <code className="font-mono text-[#E6ECF5]">blackwing_all_tools_manifest.json</code> to load all 60+ right here.
            </p>
          </div>
          <div className="flex items-center gap-3 font-mono text-xs shrink-0">
            <div className="px-2.5 py-1.5 rounded bg-[#141D2E] border border-[#24324A]">
              <span className="text-[#8C9AB0]">Tracked: </span>
              <span className="text-white font-semibold tabular-nums">{tools.length}</span>
            </div>
            <div className="px-2.5 py-1.5 rounded bg-[#0E1F19] border border-[#1E5643]">
              <span className="text-[#86EFAC]">BO7 Ready: </span>
              <span className="text-[#4ADE80] font-semibold tabular-nums">{readyOrUpgradedCount}</span>
            </div>
          </div>
        </div>

        {/* PC Folder Input + 1-Line Bulk Command */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-end">
          <div className="lg:col-span-4">
            <label htmlFor="pc-tools-dir" className="block text-[11px] text-[#8C9AB0] mb-1">
              Your PC Blackwing Tools Folder
            </label>
            <input
              id="pc-tools-dir"
              type="text"
              value={toolsDir}
              onChange={(e) => setToolsDir(e.target.value)}
              className="w-full h-9 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-white focus-visible:outline-2 focus-visible:outline-[#DC2626]"
            />
          </div>
          <div className="lg:col-span-8 flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".py,.lua,.gsc,.bat,.ps1,.json"
              aria-label="Import Blackwing PC tools or manifest JSON"
              onChange={(e) => void handleFilesSelected(e.target.files)}
              className="sr-only"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white rounded-md transition-colors"
            >
              <FolderUp className="w-4 h-4" aria-hidden="true" />
              Import PC Tools / Manifest (.py/.json)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runBatchUpgrade(SAMPLE_PC_BATCH, '4 legacy BO7 sample tools')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold bg-[#1B263B] hover:bg-[#253550] disabled:opacity-60 text-white border border-[#2E3F5E] rounded-md transition-colors"
            >
              <Sparkles className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
              Test Live BO7 Batch Upgrade
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setErrorMsg(null);
                setConfirmDriveSave(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-[#05150F] rounded-md transition-colors"
            >
              <CloudUpload className="w-4 h-4" aria-hidden="true" />
              {batchReport?.combinedPatch ? 'Save Upgraded .patch to Drive' : 'Save Upgrader ZIP to Drive'}
            </button>
          </div>
        </div>

        {/* Confirmation Bar for Google Drive Save */}
        {confirmDriveSave && (
          <div className="p-3 rounded-md bg-[#0E1B18] border border-[#1E5643] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <span className="text-[#D1FAE5]">
              Confirm upload of{' '}
              <strong className="font-mono">
                {batchReport?.combinedPatch
                  ? 'blackwing_all_tools_bo7_upgrades.patch'
                  : 'blackwing-station2-blocker-command-center.zip + blackwing_verified_fixes.patch'}
              </strong>{' '}
              to <strong className="font-mono">My Drive / Blackwing/</strong>?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDriveSave(false)}
                className="px-3 py-1.5 bg-[#172031] hover:bg-[#22304A] text-[#CBD5E1] rounded"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmedDriveSave()}
                className="px-3 py-1.5 font-semibold bg-[#10B981] hover:bg-[#059669] text-[#05150F] rounded"
              >
                {busy ? 'Uploading...' : 'Confirm & Save to Drive'}
              </button>
            </div>
          </div>
        )}

        {/* Windows CLI Command Box */}
        <div className="p-3 rounded bg-[#0B0F17] border border-[#1E283A] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#9AA8BE]">
              <Terminal className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              1-Command PC Bulk BO7 Upgrader (auto-backs up &amp; AST-checks all 60+ tools)
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => copyText('pc-bulk-cmd', pcBulkCmd)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] bg-[#162033] hover:bg-[#202E47] text-[#E6ECF5] rounded"
              >
                <Copy className="w-3 h-3" aria-hidden="true" />
                {copiedId === 'pc-bulk-cmd' ? 'Copied' : 'Copy Command'}
              </button>
              <a
                href="/api/bo7-tools/upgrader-cli?variant=py"
                download="bw_bo7_upgrade_all_tools.py"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] bg-[#162033] hover:bg-[#202E47] text-[#E6ECF5] rounded"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                .py Script
              </a>
              <a
                href="/api/bo7-tools/upgrader-cli?variant=bat"
                download="run_bo7_upgrade_all_tools.bat"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] bg-[#162033] hover:bg-[#202E47] text-[#E6ECF5] rounded"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                .bat Launcher
              </a>
            </div>
          </div>
          <pre className="text-[11px] font-mono text-[#CBD5E1] overflow-x-auto whitespace-pre-wrap break-all">
            {pcBulkCmd ||
              `py -3 scripts\\bw_bo7_upgrade_all_tools.py --tools-dir "${toolsDir}" --upgrade --manifest-out "G:\\My Drive\\Blackwing\\blackwing_all_tools_manifest.json"`}
          </pre>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="p-3 rounded-md bg-[#2A1419] border border-[#7F1D1D] text-xs text-[#FCA5A5] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#F87171]" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusNotice && (
        <div className="p-3 rounded-md bg-[#0B1E1A] border border-[#14532D] text-xs text-[#A7F3D0] flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0 text-[#4ADE80]" aria-hidden="true" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Batch Upgrade Unified Diff Output */}
      {batchReport && batchReport.combinedPatch && (
        <div className="border border-[#1E5643] rounded-md bg-[#0B0F17] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#1E283A] bg-[#0E1A16] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <Wrench className="w-4 h-4 text-[#4ADE80]" aria-hidden="true" />
              <span className="font-semibold text-white">
                Generated BO7 Upgrade Patch ({batchReport.upgradedCount} tool{batchReport.upgradedCount === 1 ? '' : 's'} upgraded)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyText('batch-patch', batchReport.combinedPatch)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] bg-[#162033] hover:bg-[#202E47] text-white rounded"
              >
                <Copy className="w-3 h-3" aria-hidden="true" />
                {copiedId === 'batch-patch' ? 'Copied Patch' : 'Copy .patch'}
              </button>
              <button
                type="button"
                onClick={() => downloadText('blackwing_all_tools_bo7_upgrades.patch', batchReport.combinedPatch)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] bg-[#1B263B] hover:bg-[#253550] text-white border border-[#2E3F5E] rounded"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                Download .patch
              </button>
            </div>
          </div>
          <pre className="p-3.5 text-[11px] font-mono text-[#CBD5E1] overflow-x-auto max-h-56 leading-relaxed">
            {batchReport.combinedPatch}
          </pre>
        </div>
      )}

      {/* Search & Category Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter tools by category">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={categoryFilter === cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1.5 text-[11px] font-medium rounded transition-colors ${
                categoryFilter === cat
                  ? 'bg-[#22304A] text-white border border-[#3B527A]'
                  : 'bg-[#0E1420] text-[#9AA8BE] hover:text-white border border-[#1E283A]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64 shrink-0">
          <Search
            className="w-3.5 h-3.5 text-[#738299] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="all-tools-search" className="sr-only">
            Filter Blackwing tools
          </label>
          <input
            id="all-tools-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tools (e.g. manifest, nav, cast)..."
            className="w-full h-8 pl-8 pr-2.5 text-xs bg-[#0B0F17] border border-[#222D40] rounded-md text-[#E6ECF5] placeholder:text-[#66758C] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
          />
        </div>
      </div>

      {/* Tool Catalog Table */}
      <div className="overflow-x-auto border border-[#1E283A] rounded-md bg-[#0B0F17]">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#1E283A] text-[11px] font-medium text-[#738299] bg-[#0E1420]">
              <th className="py-2.5 pl-4 pr-3">Tool Script</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Category</th>
              <th className="py-2.5 px-3 whitespace-nowrap">BO7 Status</th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">Score</th>
              <th className="py-2.5 pl-3 pr-4">BO7 Upgrade &amp; Engineering Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#182233]">
            {filteredTools.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-[#8C9AB0]">
                  No tools match &ldquo;{search}&rdquo;.
                </td>
              </tr>
            ) : (
              filteredTools.map((tool) => {
                const st = STATUS_LABELS[tool.status] ?? STATUS_LABELS['bo7-ready'];
                return (
                  <tr key={tool.id} className="hover:bg-[#131C2B]">
                    <td className="py-2.5 pl-4 pr-3 align-top">
                      <div className="font-mono text-[#E6ECF5] font-medium">{tool.name}</div>
                      <div className="font-mono text-[10px] text-[#738299] truncate max-w-[240px]">
                        {tool.relPath}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 align-top text-[#9AA8BE] whitespace-nowrap">
                      {tool.category}
                    </td>
                    <td className={`py-2.5 px-3 align-top font-medium whitespace-nowrap ${st.cls}`}>
                      {st.label}
                    </td>
                    <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-[#CBD5E1]">
                      {tool.readinessScore}%
                    </td>
                    <td className="py-2.5 pl-3 pr-4 align-top text-[#9AA8BE] leading-relaxed">
                      <div className="text-[#CBD5E1]">{tool.summary}</div>
                      <div className="text-[11px] text-[#8C9AB0] mt-0.5">{tool.bo7UpgradeNote}</div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
