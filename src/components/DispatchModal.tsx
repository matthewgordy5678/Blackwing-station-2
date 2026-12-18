import { useEffect, useMemo, useState } from 'react';
import { Check, CloudUpload, Copy, Download, FolderArchive, RefreshCw, ShieldCheck, X } from 'lucide-react';
import {
  clearExpiredDriveToken,
  getCachedDriveToken,
  signInWithGoogleDrive,
} from '../services/googleDriveAuth';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';
import type { WorkspaceState } from '../types/blackwing';
import { generateFullDispatchMarkdown } from '../utils/triageLogic';

export interface BackendHealthInfo {
  status: string;
  storage: string;
  packageFileCount: number;
  upstream?: {
    configured: boolean;
    connected: boolean;
    mode: 'standalone-local' | 'blackwing-connected';
    baseUrlHost: string | null;
    message: string;
  };
  gemini?: {
    configured: boolean;
    allowPaidFallback: boolean;
    requestsToday?: number;
    maxRequestsPerDay?: number;
  };
}

interface PackageManifest {
  filename: string;
  targetInstallDir: string;
  fileCount: number;
  totalUncompressedBytes: number;
  files: Array<{ path: string; bytes: number }>;
}

interface DispatchModalProps {
  open: boolean;
  state: WorkspaceState;
  backendHealth: BackendHealthInfo | null;
  syncNotice: string | null;
  onSyncUpstream: () => Promise<void>;
  onClose: () => void;
}

export function DispatchModal({
  open,
  state,
  backendHealth,
  syncNotice,
  onSyncUpstream,
  onClose,
}: DispatchModalProps) {
  const [activeTab, setActiveTab] = useState<'package' | 'brief'>('package');
  const [copied, setCopied] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [manifest, setManifest] = useState<PackageManifest | null>(null);
  const [confirmDriveUpload, setConfirmDriveUpload] = useState(false);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [driveStatusMsg, setDriveStatusMsg] = useState<string | null>(null);
  const [driveErrorMsg, setDriveErrorMsg] = useState<string | null>(null);

  const markdown = useMemo(() => generateFullDispatchMarkdown(state), [state]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    station2Fetch('/api/package/manifest', { headers: { Accept: 'application/json' } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PackageManifest | null) => {
        if (!cancelled && data) setManifest(data);
      })
      .catch(() => {
        // Ignore if running without backend
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(markdown);
    } catch {
      // Safe fallback in headless environments
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  function handleDownloadJson() {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'blackwing-station2-triage-state.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSyncClick() {
    setSyncing(true);
    try {
      await onSyncUpstream();
    } finally {
      setSyncing(false);
    }
  }

  async function handleConfirmedDriveZipUpload() {
    setUploadingDrive(true);
    setDriveErrorMsg(null);
    setDriveStatusMsg(null);
    try {
      let token = getCachedDriveToken();
      if (!token) {
        const res = await signInWithGoogleDrive();
        token = res.accessToken;
      }
      const resp = await station2Fetch('/api/drive/upload-package', {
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
      const data = await resp.json();
      if (resp.status === 401 || data?.sessionExpired) {
        clearExpiredDriveToken();
        setDriveErrorMsg('Google Drive session expired. Tap Save ZIP to Google Drive again to reconnect.');
      } else if (!resp.ok) {
        setDriveErrorMsg(data?.error || 'Failed to upload ZIP to Google Drive.');
      } else {
        const uploadedList = (data.files ?? []) as Array<{ name: string; folderPath: string }>;
        const summary = uploadedList.map((f) => `${f.folderPath}${f.name}`).join(' + ');
        setDriveStatusMsg(`Uploaded to Google Drive: ${summary}. Your PC Drive app will sync it automatically.`);
      }
    } catch (err) {
      setDriveErrorMsg(err instanceof Error ? err.message : 'Google Drive upload cancelled or failed.');
    } finally {
      setUploadingDrive(false);
      setConfirmDriveUpload(false);
    }
  }

  const totalKb = manifest ? Math.max(1, Math.round(manifest.totalUncompressedBytes / 1024)) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dispatch-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
    >
      <div className="w-full max-w-3xl bg-[#111723] border border-[#243044] rounded-lg overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-4 border-b border-[#222D40] flex items-center justify-between gap-4">
          <div>
            <h2 id="dispatch-modal-title" className="text-base font-semibold text-white">
              Dispatch Brief &amp; Local Deployment Package
            </h2>
            <p className="text-xs text-[#8C9AB0] mt-0.5">
              Download the complete non-destructive Blackwing Station 2 integration ZIP or export the live triage brief.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-[#8C9AB0] hover:text-white rounded-md focus-visible:outline-2 focus-visible:outline-[#DC2626]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Clean 2-tab bar */}
        <div className="px-5 pt-3 border-b border-[#222D40] flex items-center gap-4 bg-[#0E1420]">
          <button
            type="button"
            onClick={() => setActiveTab('package')}
            className={`pb-2.5 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'package'
                ? 'border-[#DC2626] text-white'
                : 'border-transparent text-[#8C9AB0] hover:text-[#E6ECF5]'
            }`}
          >
            Local Package &amp; Backend Sync
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('brief')}
            className={`pb-2.5 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'brief'
                ? 'border-[#DC2626] text-white'
                : 'border-transparent text-[#8C9AB0] hover:text-[#E6ECF5]'
            }`}
          >
            Nightly Dispatch Brief (Markdown)
          </button>
        </div>

        {activeTab === 'package' ? (
          <div className="p-5 overflow-y-auto flex-1 bg-[#0B0F17] space-y-4">
            <div className="p-4 rounded-md bg-[#111723] border border-[#243044] space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <FolderArchive className="w-4 h-4 text-[#DC2626]" aria-hidden="true" />
                    <span>blackwing-station2-blocker-command-center.zip</span>
                  </div>
                  <p className="text-xs text-[#8C9AB0]">
                    Target install folder:{' '}
                    <code className="font-mono text-[#D6DFEC]">
                      {manifest?.targetInstallDir ?? 'C:\\BO7 Kronos\\integrations\\blackwing-blocker-command-center'}
                    </code>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingDrive}
                    onClick={() => {
                      setDriveErrorMsg(null);
                      setConfirmDriveUpload(true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-[#05150F] rounded-md whitespace-nowrap transition-colors"
                  >
                    <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                    Save ZIP + .patch to Drive
                  </button>
                  <a
                    href="/api/package/download"
                    download="blackwing-station2-blocker-command-center.zip"
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md whitespace-nowrap transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Download Complete ZIP
                  </a>
                </div>
              </div>

              {confirmDriveUpload && (
                <div className="p-3 rounded-md bg-[#0E1B18] border border-[#1E5643] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                  <span className="text-[#D1FAE5]">
                    Confirm upload of <strong className="font-mono">blackwing-station2-blocker-command-center.zip</strong> + <strong className="font-mono">blackwing_verified_fixes.patch</strong> to <strong className="font-mono">My Drive / Blackwing/</strong>?
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDriveUpload(false)}
                      className="px-3 py-1.5 bg-[#172031] hover:bg-[#22304A] text-[#CBD5E1] rounded"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={uploadingDrive}
                      onClick={() => void handleConfirmedDriveZipUpload()}
                      className="px-3 py-1.5 font-semibold bg-[#10B981] hover:bg-[#059669] text-[#05150F] rounded"
                    >
                      {uploadingDrive ? 'Uploading...' : 'Confirm & Upload'}
                    </button>
                  </div>
                </div>
              )}
              {driveStatusMsg && (
                <div className="p-2.5 rounded bg-[#0B1E1A] border border-[#14532D] text-xs text-[#A7F3D0]">
                  {driveStatusMsg}
                </div>
              )}
              {driveErrorMsg && (
                <div role="alert" className="p-2.5 rounded bg-[#2A1215] border border-[#7F1D1D] text-xs text-[#FCA5A5]">
                  {driveErrorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#1E283A] text-xs">
                <div>
                  <div className="text-[#738299]">Packaged Files</div>
                  <div className="font-mono text-white mt-0.5 tabular-nums">
                    {manifest ? `${manifest.fileCount} files (${totalKb} KB raw)` : 'Loading manifest...'}
                  </div>
                </div>
                <div>
                  <div className="text-[#738299]">Persistence Backend</div>
                  <div className="font-mono text-white mt-0.5">
                    {backendHealth?.upstream?.connected
                      ? `Station 2 (${backendHealth.upstream.baseUrlHost})`
                      : 'Confined Local JSON Store'}
                  </div>
                </div>
                <div>
                  <div className="text-[#738299]">Gemini Spend Guard</div>
                  <div className="font-mono text-emerald-400 mt-0.5">
                    $0 Policy (Paid Fallback Disabled)
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-md bg-[#111723] border border-[#243044] space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  <span>Included Integration Modules (Secret-Free &amp; Non-Destructive)</span>
                </div>
                <button
                  type="button"
                  onClick={handleSyncClick}
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1A2232] hover:bg-[#243044] text-[#E6ECF5] rounded-md disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Sync Station 2 API
                </button>
              </div>
              <ul className="text-xs text-[#A3B1C6] space-y-1.5 list-disc pl-4">
                <li>
                  <strong className="text-[#E6ECF5]">Command Center Frontend + Express Backend:</strong>{' '}
                  Atomic JSON state store, optional Bearer write guard, and Blackwing Station 2 adapter (<code className="font-mono">server/</code>, <code className="font-mono">src/</code>).
                </li>
                <li>
                  <strong className="text-[#E6ECF5]">BO7 Native Compiler Engineering Tools:</strong>{' '}
                  Real <code className="font-mono">scr_parts</code> navmesh parser, <code className="font-mono">cod26</code> techsets manifest validator, Kronos preflight linter, and automated regression tests (<code className="font-mono">compiler_tools/</code>).
                </li>
                <li>
                  <strong className="text-[#E6ECF5]">Gemini Permanent Development Agent:</strong>{' '}
                  Auto free-tier model discovery, hard <code className="font-mono">allowPaidFallback: false</code>, Anti-configurable <code className="font-mono">C:/D:/E:/F:/Google Drive</code> access policy, staged unified-diff patches, checkpointing, and offline mock tests (<code className="font-mono">gemini_agent/</code>).
                </li>
                <li>
                  <strong className="text-[#E6ECF5]">Windows Scripts, VS Code Workspace &amp; Docs:</strong>{' '}
                  <code className="font-mono">install_windows.bat</code>, <code className="font-mono">start_command_center.bat</code>, <code className="font-mono">verify_package.ps1</code>, API &amp; Anti integration guides, and BO7 Compiler Engineering Report (<code className="font-mono">docs/</code>).
                </li>
              </ul>
              {syncNotice && (
                <div className="mt-2 p-2.5 rounded bg-[#0B0F17] border border-[#243044] text-xs text-[#C7D2E5]">
                  {syncNotice}
                </div>
              )}
              {backendHealth?.upstream?.message && !syncNotice && (
                <div className="mt-2 p-2.5 rounded bg-[#0B0F17] border border-[#1E283A] text-xs text-[#8C9AB0]">
                  {backendHealth.upstream.message}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="p-5 overflow-y-auto flex-1 bg-[#0B0F17]">
            <pre className="text-xs font-mono text-[#D6DFEC] leading-relaxed whitespace-pre-wrap">
              {markdown}
            </pre>
          </div>
        )}

        <div className="px-5 py-3.5 border-t border-[#222D40] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1A2232] hover:bg-[#243044] text-[#E6ECF5] rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626]"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export JSON State
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-[#8C9AB0] hover:text-white rounded-md"
            >
              Close
            </button>
            {activeTab === 'brief' ? (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626]"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    Copied Markdown
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Dispatch Brief
                  </>
                )}
              </button>
            ) : (
              <a
                href="/api/package/download"
                download="blackwing-station2-blocker-command-center.zip"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md transition-colors"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download ZIP Package
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
