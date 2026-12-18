import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  FileCode2,
  FileUp,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  clearExpiredDriveToken,
  getCachedDriveToken,
  signInWithGoogleDrive,
} from '../services/googleDriveAuth';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

interface FreeModelSlot {
  model: string;
  family: 'gemini' | 'gemma';
  status: 'ready' | 'cooldown';
  cooldownRemainingSec: number;
}

interface GeminiStatusPayload {
  configured: boolean;
  allowPaidFallback: false;
  requestsToday: number;
  maxRequestsPerDay: number;
  requestsInLastMinute: number;
  maxRequestsPerMinute: number;
  lastModelSelected: string | null;
  rotationPool?: FreeModelSlot[];
}

interface DoctorFinding {
  id: string;
  blockerRank: number;
  category: string;
  severity: 'critical' | 'high' | 'medium' | 'info';
  title: string;
  evidence: string;
  recommendedFix: string;
  autoStageable: boolean;
}

interface SplitFileMeta {
  filename: string;
  extension: string;
  lineCount: number;
  byteLength: number;
  detectedDomain: string;
  preview: string;
}

interface PatchApiResponse {
  mode: 'ai-and-deterministic' | 'deterministic-only' | 'deterministic-fallback';
  modelUsed: string;
  switchedFrom: Array<{ model: string; reason: string }>;
  notice: string;
  unifiedPatch: string;
  aiNotes: string | null;
  quota: GeminiStatusPayload | null;
  analysis: {
    sourceFilename: string;
    wasMultiFileBundle: boolean;
    files: SplitFileMeta[];
    allFindings: DoctorFinding[];
    recommendedReviewers: string[];
    summary: string;
    doctorReport: {
      verifiedChecksPassed: string[];
    };
  };
}

const REVIEW_LANES = [
  'Anti / Compiler',
  'Muse / Navmesh & Collision',
  'Codex 5 / Security Audit',
  'Kilo / Mustafar & PoC',
] as const;

const SAMPLE_COMBINED_BUNDLE = `=== FILE: bw_poc_extraction_gate.py ===
import subprocess

def run_gate_check(cmd):
    return subprocess.run(cmd, shell=True)

=== FILE: lua/kronos_lobby_post.lua ===
local function apply_lobby_dvars()
    Dvar.SetDvarString("party_maxplayers", "18")
end

=== FILE: zm_mustafar.zone ===
material,mustafar_lava_glow
material,mustafar_lava_glow
xmodel,mustafar_bridge_01
`;

const SEVERITY_ACCENT: Record<DoctorFinding['severity'], string> = {
  critical: 'border-l-[#DC2626] text-[#FCA5A5]',
  high: 'border-l-[#F59E0B] text-[#FCD34D]',
  medium: 'border-l-[#38BDF8] text-[#7DD3FC]',
  info: 'border-l-[#64748B] text-[#CBD5E1]',
};

export function CodePatcherView() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [filename, setFilename] = useState('ALL_8_GEMINI_FILES_COMBINED.txt');
  const [content, setContent] = useState('');
  const [goal, setGoal] = useState(
    'Fix BO7 compiler blockers, security risks, and latched dvar crashes; output a minimal unified diff ready for Anti/Muse/Codex 5.',
  );
  const [reviewLane, setReviewLane] = useState<string>(REVIEW_LANES[0]);
  const [preferredModel, setPreferredModel] = useState<string>('auto');
  const [geminiStatus, setGeminiStatus] = useState<GeminiStatusPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PatchApiResponse | null>(null);
  const [copiedPatch, setCopiedPatch] = useState(false);
  const [confirmDriveUpload, setConfirmDriveUpload] = useState(false);
  const [uploadingToDrive, setUploadingToDrive] = useState(false);
  const [driveUploadSuccess, setDriveUploadSuccess] = useState<{
    name: string;
    webViewLink?: string;
  } | null>(null);
  const [syncedDriveInfo, setSyncedDriveInfo] = useState<{
    fileName: string;
    fileCount: number;
    patchCount: number;
  } | null>(null);

  async function refreshModelStatus() {
    try {
      const res = await station2Fetch('/api/gemini/status', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = (await res.json()) as GeminiStatusPayload;
        setGeminiStatus(data);
      }
    } catch {
      // Non-blocking
    }
  }

  async function loadSyncedDriveAnalysis(applyToView = false) {
    try {
      const res = await station2Fetch('/api/drive/synced-analysis', { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const data = (await res.json()) as {
        synced: boolean;
        driveSync: { fileName: string; splitFileNames: string[] } | null;
        analysis: (PatchApiResponse['analysis'] & { filePatches?: Array<unknown> }) | null;
        unifiedPatch?: string;
      };
      if (!data.synced || !data.driveSync || !data.analysis) return;
      setSyncedDriveInfo({
        fileName: data.driveSync.fileName,
        fileCount: data.driveSync.splitFileNames.length,
        patchCount: data.analysis.filePatches?.length ?? 0,
      });
      if (applyToView) {
        setFilename(data.driveSync.fileName);
        setError(null);
        setResult({
          mode: 'deterministic-only',
          modelUsed: 'deterministic-contract-auditor',
          switchedFrom: [],
          notice: `Loaded synced Google Drive bundle (${data.driveSync.fileName}) — ${data.analysis.files.length} files analyzed, ${data.analysis.filePatches?.length ?? 0} verified unified patch(es) ready.`,
          unifiedPatch: data.unifiedPatch ?? '',
          aiNotes: null,
          quota: geminiStatus,
          analysis: data.analysis,
        });
      }
    } catch {
      // Non-blocking
    }
  }

  useEffect(() => {
    void refreshModelStatus();
    void loadSyncedDriveAnalysis(false);
  }, []);

  function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 750_000) {
      setError('Selected file exceeds 750 KB limit. Upload a text, Python, JSON, Lua, Zone, or log file under 750 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setFilename(file.name);
      setContent(text);
      setError(null);
    };
    reader.onerror = () => {
      setError('Could not read the selected file from device storage.');
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  async function handleRunPatcher(deterministicOnly = false) {
    if (!content.trim()) {
      setError('Upload a file (like ALL_8_GEMINI_FILES_COMBINED.txt) or paste code first.');
      return;
    }
    setLoading(true);
    setError(null);
    setCopiedPatch(false);

    try {
      if (deterministicOnly) {
        const res = await station2Fetch('/api/doctor/analyze', {
          method: 'POST',
          headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ filename, content }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(typeof data?.error === 'string' ? data.error : `Analyze failed (${res.status}).`);
          return;
        }
        setResult({
          mode: 'deterministic-only',
          modelUsed: 'blocker-doctor-deterministic',
          switchedFrom: [],
          notice: 'Deterministic Blocker Doctor scan completed locally ($0 spend).',
          unifiedPatch: data.combinedUnifiedDiff ?? '',
          aiNotes: null,
          quota: geminiStatus,
          analysis: data,
        });
      } else {
        const res = await station2Fetch('/api/gemini/patch', {
          method: 'POST',
          headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            filename,
            content,
            goal,
            reviewLane,
            preferredModel,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(typeof data?.error === 'string' ? data.error : `Patch generator failed (${res.status}).`);
          return;
        }
        const typed = data as PatchApiResponse;
        setResult(typed);
        if (typed.quota) {
          setGeminiStatus(typed.quota);
        }
      }
    } catch {
      setError('Could not reach the local Command Center backend.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCopyPatch() {
    if (!result?.unifiedPatch) return;
    try {
      await navigator.clipboard.writeText(result.unifiedPatch);
      setCopiedPatch(true);
      window.setTimeout(() => setCopiedPatch(false), 2000);
    } catch {
      setError('Clipboard access denied by browser. Use Download .patch instead.');
    }
  }

  function handleDownloadPatch() {
    if (!result?.unifiedPatch) return;
    const blob = new Blob([result.unifiedPatch], { type: 'text/x-diff;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'blackwing_verified_fixes.patch';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleConfirmSaveToDrive() {
    if (!result?.unifiedPatch) return;
    setUploadingToDrive(true);
    setError(null);
    setDriveUploadSuccess(null);
    try {
      let token = getCachedDriveToken();
      if (!token) {
        const authResult = await signInWithGoogleDrive();
        token = authResult.accessToken;
      }
      const res = await station2Fetch('/api/drive/upload', {
        method: 'POST',
        headers: getStation2AuthHeaders({
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        }),
        body: JSON.stringify({
          filename: 'blackwing_verified_fixes.patch',
          content: result.unifiedPatch,
          confirmedByUser: true,
        }),
      });
      const data = (await res.json()) as {
        uploaded?: boolean;
        file?: { id: string; name: string; webViewLink?: string };
        error?: string;
        sessionExpired?: boolean;
      };
      if (res.status === 401 || data?.sessionExpired) {
        clearExpiredDriveToken();
        setError('Google Drive session expired. Tap "Save .patch to Drive" again to reconnect.');
      } else if (!res.ok) {
        setError(data?.error || 'Could not save patch to Google Drive.');
      } else {
        setDriveUploadSuccess({
          name: data.file?.name ?? 'blackwing_verified_fixes.patch',
          webViewLink: data.file?.webViewLink,
        });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not sign in or upload staged patch to Google Drive.',
      );
    } finally {
      setUploadingToDrive(false);
      setConfirmDriveUpload(false);
    }
  }

  const rotationPool = geminiStatus?.rotationPool ?? [
    { model: 'gemini-4-hydrogen', family: 'gemini', status: 'ready', cooldownRemainingSec: 0 },
    { model: 'gemini-3.5-flash-lite', family: 'gemini', status: 'ready', cooldownRemainingSec: 0 },
    { model: 'gemini-2.5-flash-lite', family: 'gemini', status: 'ready', cooldownRemainingSec: 0 },
    { model: 'gemini-2.5-flash', family: 'gemini', status: 'ready', cooldownRemainingSec: 0 },
    { model: 'gemma-4-31b-it', family: 'gemma', status: 'ready', cooldownRemainingSec: 0 },
    { model: 'gemma-3-27b-it', family: 'gemma', status: 'ready', cooldownRemainingSec: 0 },
  ];

  const readyModelCount = rotationPool.filter((m) => m.status === 'ready').length;

  return (
    <div className="space-y-6">
      {/* Compact Header & $0 Free-Tier Switcher Summary */}
      <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="font-display text-base sm:text-lg font-semibold text-white">
              1-Click Code Patcher &amp; Bundle Loader
            </h2>
            <p className="text-xs sm:text-sm text-[#8C9AB0] leading-relaxed">
              Upload Anti&apos;s <span className="font-mono text-[#E6ECF5]">ALL_8_GEMINI_FILES_COMBINED.txt</span> or paste any{' '}
              <span className="font-mono text-[#E6ECF5]">.py / .json / .lua / .zone / .log</span> file to auto-split, run Blocker Doctor, and output ready-to-apply unified patches.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refreshModelStatus()}
            className="min-h-[44px] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] bg-[#172031] hover:bg-[#1E293E] border border-[#27344A] rounded-md inline-flex items-center justify-center gap-2 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {readyModelCount}/{rotationPool.length} Free Models Ready ($0)
            </span>
          </button>
        </div>

        {/* Smart Free-Tier Model Switcher Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#9BA8BE]">
              Smart Free-Tier Model Switcher ($0 spend — paid fallback locked off)
            </span>
            <select
              aria-label="Free-tier model selector"
              value={preferredModel}
              onChange={(e) => setPreferredModel(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-[#0B0F17] border border-[#263348] rounded-md text-[#E6ECF5] focus:outline-none focus:border-[#DC2626]"
            >
              <option value="auto">
                Auto Smart Switch — Rotate Gemini &amp; Gemma on 429 ($0)
              </option>
              {rotationPool.map((slot) => (
                <option key={slot.model} value={slot.model}>
                  {slot.model} ({slot.family.toUpperCase()} —{' '}
                  {slot.status === 'ready'
                    ? 'Ready'
                    : `Cooldown ${slot.cooldownRemainingSec}s`}
                  )
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#9BA8BE]">
              Target Review Lane
            </span>
            <select
              aria-label="Target review lane"
              value={reviewLane}
              onChange={(e) => setReviewLane(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-[#0B0F17] border border-[#263348] rounded-md text-[#E6ECF5] focus:outline-none focus:border-[#DC2626]"
            >
              {REVIEW_LANES.map((lane) => (
                <option key={lane} value={lane}>
                  {lane}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* File Upload + Quick Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.py,.json,.md,.lua,.gsc,.csc,.zone,.csv,.log,.ts,.bat"
            onChange={handleFileSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-4 py-2.5 text-sm font-medium bg-[#182234] hover:bg-[#22304A] text-white border border-[#2C3C57] rounded-md inline-flex items-center justify-center gap-2"
          >
            <FileUp className="w-4 h-4 text-[#DC2626]" aria-hidden="true" />
            <span>Upload File (.txt / .py / .json)</span>
          </button>

          {syncedDriveInfo && (
            <button
              type="button"
              onClick={() => void loadSyncedDriveAnalysis(true)}
              className="min-h-[44px] px-4 py-2.5 text-sm font-semibold bg-[#0F241C] hover:bg-[#143327] text-[#6EE7B7] border border-[#1E523F] rounded-md inline-flex items-center justify-center gap-2"
            >
              <Cloud className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
              <span>
                Load Synced Drive Bundle ({syncedDriveInfo.fileCount} files · {syncedDriveInfo.patchCount} patches)
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setFilename('ALL_8_GEMINI_FILES_COMBINED.txt');
              setContent(SAMPLE_COMBINED_BUNDLE);
              setError(null);
            }}
            className="min-h-[44px] px-4 py-2.5 text-sm font-medium bg-[#141B29] hover:bg-[#1C2638] text-[#CBD5E1] border border-[#243146] rounded-md inline-flex items-center justify-center gap-2"
          >
            <FileCode2 className="w-4 h-4 text-[#8C9AB0]" aria-hidden="true" />
            <span>Load Sample Bundle</span>
          </button>

          {content && (
            <button
              type="button"
              onClick={() => {
                setContent('');
                setResult(null);
                setError(null);
              }}
              className="min-h-[44px] px-3.5 py-2.5 text-xs font-medium text-[#9BA8BE] hover:text-white bg-[#0E131E] border border-[#1E283A] rounded-md inline-flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {/* Filename & Goal Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs text-[#8C9AB0]">Source Filename</span>
            <input
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              placeholder="ALL_8_GEMINI_FILES_COMBINED.txt"
              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-[#0B0F17] border border-[#263348] rounded-md text-[#E6ECF5] focus:outline-none focus:border-[#DC2626]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#8C9AB0]">Patch Goal (optional)</span>
            <input
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-[#0B0F17] border border-[#263348] rounded-md text-[#E6ECF5] focus:outline-none focus:border-[#DC2626]"
            />
          </label>
        </div>

        {/* Paste Code / Combined Bundle Textarea */}
        <label className="block space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#8C9AB0]">
            <span>Paste Code, Log, or Combined Multi-File Bundle</span>
            <span className="font-mono tabular-nums">
              {content.length.toLocaleString()} chars
            </span>
          </div>
          <textarea
            aria-label="Code or combined bundle input"
            rows={8}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Tap 'Upload File' above to pick ALL_8_GEMINI_FILES_COMBINED.txt from Google Drive, or paste .py / .lua / .zone / .json / .log text here..."
            className="w-full p-3 text-xs sm:text-sm font-mono bg-[#0B0F17] border border-[#263348] rounded-md text-[#E6ECF5] placeholder-[#526078] focus:outline-none focus:border-[#DC2626] resize-y"
          />
        </label>

        {error && (
          <div
            role="alert"
            className="p-3 text-xs sm:text-sm text-[#FCA5A5] bg-[#2A1215] border border-[#7F1D1D] rounded-md"
          >
            {error}
          </div>
        )}

        {/* Primary & Secondary Run Buttons */}
        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRunPatcher(false)}
            className="min-h-[48px] flex-1 px-5 py-3 text-sm font-semibold bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white rounded-md inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>
              {loading ? 'Analyzing & Generating Patch...' : 'Analyze & Generate Unified Patch'}
            </span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRunPatcher(true)}
            className="min-h-[48px] px-4 py-3 text-sm font-medium bg-[#141B29] hover:bg-[#1C2638] disabled:opacity-60 text-[#CBD5E1] border border-[#263348] rounded-md inline-flex items-center justify-center gap-2 transition-colors"
          >
            <ShieldCheck className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
            <span>Offline Blocker Doctor Only</span>
          </button>
        </div>
      </section>

      {/* Output Section */}
      {result && (
        <div className="space-y-4">
          {/* Summary & Model Switcher Telemetry */}
          <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="font-display text-sm sm:text-base font-semibold text-white">
                  Patcher Result
                </h3>
                <p className="text-xs text-[#9BA8BE] mt-0.5">{result.analysis.summary}</p>
              </div>
              <div className="text-xs font-mono text-[#10B981] bg-[#0B1E1A] border border-[#14532D] px-2.5 py-1.5 rounded-md self-start sm:self-auto">
                Engine: {result.modelUsed}
              </div>
            </div>

            <p className="text-xs text-[#8C9AB0] bg-[#0E131E] border border-[#1E283A] rounded-md p-3">
              {result.notice}
            </p>

            {result.switchedFrom.length > 0 && (
              <div className="text-xs text-[#FCD34D] bg-[#241B0D] border border-[#78350F] rounded-md p-3 space-y-1">
                <div className="font-semibold">Automatic Free-Tier Failover Hops:</div>
                {result.switchedFrom.map((hop, idx) => (
                  <div key={`${hop.model}-${idx}`} className="font-mono text-[11px]">
                    {idx + 1}. Skipped {hop.model} ({hop.reason})
                  </div>
                ))}
              </div>
            )}

            {/* Split Files List */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-[#9BA8BE]">
                Detected Files ({result.analysis.files.length}) — Reviewers:{' '}
                <span className="text-[#E6ECF5]">
                  {result.analysis.recommendedReviewers.join(', ')}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {result.analysis.files.map((f) => (
                  <div
                    key={f.filename}
                    className="bg-[#0B0F17] border border-[#1E283A] rounded-md px-3 py-2 flex items-center justify-between gap-2 min-w-0"
                  >
                    <span className="font-mono text-xs text-[#E6ECF5] truncate">
                      {f.filename}
                    </span>
                    <span className="font-mono text-[11px] text-[#738299] shrink-0">
                      {f.lineCount}L
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Findings */}
          {result.analysis.allFindings.length > 0 && (
            <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-3">
              <h3 className="font-display text-sm sm:text-base font-semibold text-white">
                Blocker Doctor Findings ({result.analysis.allFindings.length})
              </h3>
              <div className="space-y-2.5">
                {result.analysis.allFindings.map((f, idx) => (
                  <div
                    key={`${f.id}-${idx}`}
                    className={`bg-[#0B0F17] border border-[#1E283A] border-l-4 rounded-md p-3 space-y-1 ${SEVERITY_ACCENT[f.severity]}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold">{f.id}</span>
                      <span className="text-[11px] uppercase tracking-wider text-[#8C9AB0]">
                        {f.severity} · Rank #{f.blockerRank}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-white">{f.title}</div>
                    <div className="text-xs text-[#9BA8BE]">{f.recommendedFix}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Unified Diff Output */}
          <section className="bg-[#111723] border border-[#1E283A] rounded-lg p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div>
                <h3 className="font-display text-sm sm:text-base font-semibold text-white">
                  Ready-to-Apply Unified Patch (.patch)
                </h3>
                <p className="text-xs text-[#8C9AB0]">
                  Hand off directly to Anti, Muse, or Codex 5 — original files are never modified automatically.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!result.unifiedPatch}
                  onClick={() => setConfirmDriveUpload(true)}
                  className="min-h-[44px] flex-1 sm:flex-none px-3.5 py-2 text-xs font-semibold bg-[#0F241C] hover:bg-[#143327] disabled:opacity-40 text-[#6EE7B7] border border-[#1E523F] rounded-md inline-flex items-center justify-center gap-1.5"
                >
                  <CloudUpload className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                  <span>Save .patch to Drive</span>
                </button>
                <button
                  type="button"
                  disabled={!result.unifiedPatch}
                  onClick={() => void handleCopyPatch()}
                  className="min-h-[44px] flex-1 sm:flex-none px-3.5 py-2 text-xs font-medium bg-[#182234] hover:bg-[#22304A] disabled:opacity-40 text-white border border-[#2C3C57] rounded-md inline-flex items-center justify-center gap-1.5"
                >
                  {copiedPatch ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy Patch</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!result.unifiedPatch}
                  onClick={handleDownloadPatch}
                  className="min-h-[44px] flex-1 sm:flex-none px-3.5 py-2 text-xs font-medium bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-40 text-white rounded-md inline-flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download .patch</span>
                </button>
              </div>
            </div>

            {driveUploadSuccess && (
              <div className="p-3 text-xs text-[#A7F3D0] bg-[#0B1E1A] border border-[#14532D] rounded-md flex flex-wrap items-center justify-between gap-2">
                <span>
                  Saved <span className="font-mono font-semibold">{driveUploadSuccess.name}</span> to your Google Drive! Ready for Anti to pull.
                </span>
                {driveUploadSuccess.webViewLink && (
                  <a
                    href={driveUploadSuccess.webViewLink}
                    target="_blank"
                    rel="noreferrer"
                    className="underline font-medium text-[#6EE7B7]"
                  >
                    Open in Drive
                  </a>
                )}
              </div>
            )}

            {result.unifiedPatch ? (
              <pre className="w-full max-h-[380px] overflow-auto bg-[#070A10] border border-[#1E283A] rounded-md p-3.5 text-xs font-mono leading-relaxed text-[#D7E2F1]">
                {result.unifiedPatch}
              </pre>
            ) : (
              <div className="p-4 text-xs text-[#8C9AB0] bg-[#0B0F17] border border-[#1E283A] rounded-md">
                No automatic deterministic line edits were required for this snippet. Review the findings above or provide a specific patch goal when a server-side free Gemini key is active.
              </div>
            )}

            {result.aiNotes && (
              <details className="bg-[#0B0F17] border border-[#1E283A] rounded-md p-3">
                <summary className="text-xs font-medium text-[#CBD5E1] cursor-pointer">
                  Full Free-Tier Model Review Notes ({result.modelUsed})
                </summary>
                <pre className="mt-2.5 whitespace-pre-wrap text-xs font-mono text-[#9BA8BE] leading-relaxed">
                  {result.aiNotes}
                </pre>
              </details>
            )}
          </section>
        </div>
      )}

      {confirmDriveUpload && result?.unifiedPatch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="patcher-drive-upload-title"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-[#111723] border border-[#2C3C57] rounded-lg p-5 space-y-4">
            <h3
              id="patcher-drive-upload-title"
              className="font-display text-base font-semibold text-white"
            >
              Save Verified Patch to Google Drive?
            </h3>
            <p className="text-xs text-[#9BA8BE] leading-relaxed">
              This will create a new file{' '}
              <span className="font-mono text-white">blackwing_verified_fixes.patch</span>{' '}
              ({result.unifiedPatch.length.toLocaleString()} bytes) in your Google Drive so Anti can pull and apply it safely on your PC. Existing Drive files are never modified.
            </p>
            <div className="flex flex-col sm:flex-row gap-2 justify-end">
              <button
                type="button"
                disabled={uploadingToDrive}
                onClick={() => setConfirmDriveUpload(false)}
                className="min-h-[44px] px-4 py-2 text-xs font-medium text-[#CBD5E1] bg-[#172031] border border-[#27344A] rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={uploadingToDrive}
                onClick={() => void handleConfirmSaveToDrive()}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 rounded-md"
              >
                {uploadingToDrive ? 'Saving to Google Drive...' : 'Confirm & Save to Drive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
