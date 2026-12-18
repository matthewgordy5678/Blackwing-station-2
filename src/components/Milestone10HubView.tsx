import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Bot,
  CheckCircle2,
  Cpu,
  Download,
  Gamepad2,
  HardDrive,
  Layers,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Wrench,
} from 'lucide-react';
import { station2Fetch } from '../services/station2Session';
import { Blocker1ResolutionCenter } from './Blocker1ResolutionCenter';
import { BlockerResolutionSuitePanel } from './BlockerResolutionSuitePanel';
import { UnifiedDevEnvironmentPanel } from './UnifiedDevEnvironmentPanel';

interface Milestone10Overview {
  revisionLabel: string;
  divisionOfWork: { muse: string; station2: string; kilo: string };
  gameDevCenter: {
    engineTrack: 'standalone_godot';
    isolatedFromBo7: true;
    isolationNotice: string;
    packages: Array<{
      id: 'godot-m9' | 'godot-m10';
      milestone: 'M9' | 'M10';
      title: string;
      authorAgent: string;
      engineVersion: string;
      packageVersion: string;
      installedVersionOnPc: string | null;
      status: string;
      progressPct: number;
      sha256: string;
      fileSizeMb: number;
      betaDownloadFileName: string;
      pcLaunchCommandKey: string;
      maps: Array<{ id: string; name: string; mode: string; progressPct: number; playableOffline: boolean }>;
      enemies: Array<{ id: string; name: string; archetype: string; status: string }>;
      weapons: Array<{ id: string; name: string; category: string; status: string }>;
      screenshots: Array<{ id: string; caption: string; capturedBy: string; capturedAt: string; imageUrl: string | null }>;
      releaseNotes: string[];
    }>;
  };
  toolCenter: {
    tools: Array<{
      id: string;
      name: string;
      category: string;
      installedVersion: string | null;
      latestAvailableVersion: string;
      downloadStatus: string;
      sha256: string;
      estimatedSizeMb: number;
      supportedLaunchCommandKey: string | null;
      launchUnsupportedReason: string | null;
      duplicateDownloadsBlocked: number;
    }>;
    duplicateProtection: {
      enabled: boolean;
      totalDuplicateDownloadsBlocked: number;
      totalDuplicateMbSaved: number;
    };
  };
  workforceCenter: {
    ollamaExcluded: boolean;
    counts: { registered: number; online: number; working: number; idle: number; unavailable: number };
    codexSummary: {
      registeredCount: number;
      onlineCount: number;
      workingCount: number;
      idleCount: number;
      unavailableCount: number;
      agents: Array<{ id: string; name: string; state: string; connected: boolean }>;
    };
    namedLeads: Array<{ id: string; name: string; role: string; state: string; connected: boolean }>;
    stalledAssignmentsCount: number;
    activeCoordinatorId: string | null;
    artifacts: Array<{ id: string; agentId: string; milestone: string; title: string; sha256: string; testEvidence: string }>;
  };
  bo7DevCenter: {
    engineTrack: 'bo7_kronus_mod';
    isolatedFromGodot: true;
    isolationNotice: string;
    blockers12: Array<{
      rank: number;
      id: string;
      title: string;
      status: string;
      assignedAgents: string[];
      evidenceRequired: string;
      notes: string;
    }>;
    targetMaps: Array<{
      id: string;
      name: string;
      offlineReadinessPct: number;
      compiledArtifactVerified: boolean;
      liveBo7Verified: boolean;
      compilerErrors: string[];
      missingDependencies: string[];
      notes: string;
    }>;
    compatibilityResearch: Array<{
      id: string;
      topic: string;
      authorAgentId: string;
      status: string;
      findings: string;
      evidenceRef: string;
    }>;
  };
  performanceCenter: {
    neverSubstitutesEstimatedForMeasured: boolean;
    pcBridgeConnected: boolean;
    liveHardwareTelemetry: {
      gpuName?: string;
      gpuUtilizationPercent?: number;
      vramUsedGb?: number;
      vramTotalGb?: number;
      ramUsedGb?: number;
      ramTotalGb?: number;
      drives?: Array<{ mount: string; freeGb: number; totalGb: number }>;
    } | null;
    telemetryHonestyNotice: string;
    measuredBenchmarks: Array<{
      id: string;
      buildLabel: string;
      engineTrack: string;
      avgFps: number;
      onePercentLowFps: number;
      avgFrameTimeMs: number;
      p99FrameTimeMs: number;
      vramUsedGb: number;
      vramTotalGb: number;
      ramUsedGb: number;
      ramTotalGb: number;
      storageFreeGb: number | null;
      measuredAt: string;
    }>;
    buildComparison: {
      comparable: boolean;
      reason: string;
      deltas: { avgFpsDelta: number; onePercentLowDelta: number; frameTimeMsDelta: number; vramUsedGbDelta: number } | null;
    };
  };
  mobileSync: {
    revision: string;
    notifyOnlyWhenInterventionNeeded: boolean;
    ownerInterventionRequiredCount: number;
    ownerInterventionAlerts: Array<{ id: string; severity: string; title: string; detail: string }>;
    backgroundUpdatesSuppressedCount: number;
    androidApkDownloadUrl: string;
  };
}

interface Milestone10HubViewProps {
  onNavigateDepartment: (dept: 'settings' | 'remote' | 'ready_to_play' | 'performance') => void;
}

interface NativeMapCodeFileView {
  path: string;
  language: string;
  purpose: string;
  sha256: string;
  lineCount: number;
  content: string;
}

interface NativeMapAbstractionView {
  mapId: string;
  classification: string;
  architectureSummary: string;
  whatIsImplementedNow: string[];
  whatRequiresLivePcVerification: string[];
  packageFileName: string;
  packageSha256: string;
  downloadUrl: string;
  files: NativeMapCodeFileView[];
}

export const Milestone10HubView: React.FC<Milestone10HubViewProps> = ({ onNavigateDepartment }) => {
  const [tab, setTab] = useState<'unified' | 'gamedev' | 'tools' | 'workforce' | 'bo7' | 'perf' | 'mobile'>('unified');
  const [data, setData] = useState<Milestone10Overview | null>(null);
  const [nativeMapCode, setNativeMapCode] = useState<NativeMapAbstractionView | null>(null);
  const [selectedCodePath, setSelectedCodePath] = useState<string>('include/bw_map_abstraction.hpp');
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const [ovRes, nativeRes] = await Promise.all([
        station2Fetch('/api/milestone10/overview', { headers: { Accept: 'application/json' } }),
        station2Fetch('/api/milestone10/bo7/native-map-abstraction', { headers: { Accept: 'application/json' } }),
      ]);
      if (ovRes.ok) {
        const json = (await ovRes.json()) as Milestone10Overview & { ok?: boolean };
        if (json.ok) setData(json);
      }
      if (nativeRes.ok) {
        const nJson = (await nativeRes.json()) as NativeMapAbstractionView & { ok?: boolean };
        if (nJson.ok) setNativeMapCode(nJson);
      }
    } catch {
      // keep existing
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function requestPackageLaunch(packageId: string) {
    setBusyKey(`launch-${packageId}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch(`/api/milestone10/game/packages/${encodeURIComponent(packageId)}/request-launch`, {
        method: 'POST',
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Authentication required to request PC Bridge launch approval.');
      } else {
        setNotice(json.message || 'Created Owner Approval request for PC Bridge launch.');
        void loadOverview();
      }
    } catch {
      setErrorMsg('Failed to contact Station 2 backend.');
    } finally {
      setBusyKey(null);
    }
  }

  async function verifyToolDownload(toolId: string) {
    setBusyKey(`dl-${toolId}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch(`/api/milestone10/tools/${encodeURIComponent(toolId)}/download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
        duplicateBlocked?: boolean;
      };
      if (res.status === 409 && json.duplicateBlocked) {
        setNotice(json.error || 'Duplicate download prevented to protect disk storage.');
        void loadOverview();
      } else if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Failed to prepare tool download.');
      } else {
        setNotice(json.message || 'Tool package verified.');
        void loadOverview();
      }
    } catch {
      setErrorMsg('Failed to contact tool center backend.');
    } finally {
      setBusyKey(null);
    }
  }

  async function launchApprovedTool(toolId: string) {
    setBusyKey(`tool-launch-${toolId}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch(`/api/milestone10/tools/${encodeURIComponent(toolId)}/launch`, {
        method: 'POST',
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Could not launch tool.');
      } else {
        setNotice(json.message || 'Tool launch queued via PC Bridge.');
        void loadOverview();
      }
    } catch {
      setErrorMsg('Failed to contact PC Bridge tool launcher.');
    } finally {
      setBusyKey(null);
    }
  }

  async function redistributeWorkforce() {
    setBusyKey('redistribute');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/milestone10/workforce/redistribute', { method: 'POST' });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        outcome?: { assignedCount?: number };
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Authentication required to redistribute stalled work.');
      } else {
        setNotice(`Redistribution sweep complete: assigned ${json.outcome?.assignedCount ?? 0} eligible task(s) to online non-Ollama agents.`);
        void loadOverview();
      }
    } catch {
      setErrorMsg('Failed to contact workforce scheduler.');
    } finally {
      setBusyKey(null);
    }
  }

  async function ackMobileAlert(id: string) {
    setBusyKey(`ack-${id}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch(`/api/milestone10/mobile/notifications/${encodeURIComponent(id)}/ack`, {
        method: 'POST',
      });
      if (res.ok) {
        setNotice('Acknowledged intervention alert.');
        void loadOverview();
      } else {
        setErrorMsg('Sign in to acknowledge Owner intervention alerts.');
      }
    } catch {
      setErrorMsg('Failed to acknowledge alert.');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-5 pb-20 md:pb-6">
      {/* Header & Division of Work */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="font-display text-xl font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Layers className="h-5 w-5 text-orange-500 shrink-0" />
              <span>Blackwing Control Hub (M12 / M13) — Muse · Station 2 · Kilo</span>
            </h1>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Muse builds the game (M12 active, M13 Signal Breach in dev). Station 2 manages verification, telemetry, approvals &amp; mobile sync. Kilo connects PC Bridge, tools &amp; Codex workers.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded border border-orange-500/40 bg-orange-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-orange-600 dark:text-orange-300">
              station2-2.10.0-m12-ops
            </span>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
        </div>

        {/* 7 Integrated Control Center Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'unified', label: '0. M12/M13 & Unified Dev Hub', icon: Wrench },
              { id: 'gamedev', label: '1. Game Dev (M9/M10 Archive)', icon: Gamepad2 },
              { id: 'tools', label: '2. Universal Tools', icon: Wrench },
              { id: 'workforce', label: '3. AI Workforce (1–30)', icon: Bot },
              { id: 'bo7', label: '4. BO7 Dev Center', icon: ShieldAlert },
              { id: 'perf', label: '5. RTX 3060 Telemetry', icon: Activity },
              { id: 'mobile', label: '6. Mobile App Sync', icon: Smartphone },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-orange-600 text-white'
                    : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {notice && (
          <div role="status" className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
            {notice}
          </div>
        )}
        {errorMsg && (
          <div role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}
      </section>

      {/* TAB 0: UNIFIED DEVELOPMENT ENVIRONMENT, UNIVERSAL TOOL REGISTRY & PIPELINE */}
      {tab === 'unified' && <UnifiedDevEnvironmentPanel />}

      {/* TAB 1: GAME DEVELOPMENT CENTER (STANDALONE GODOT M9 & M10) */}
      {tab === 'gamedev' && data && (
        <section className="space-y-4">
          <div className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-700 dark:text-sky-300 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>{data.gameDevCenter.isolationNotice}</span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {data.gameDevCenter.packages.map((pkg) => (
              <div
                key={pkg.id}
                className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-[var(--bw-text)]">{pkg.title}</div>
                    <div className="font-mono text-[11px] text-[var(--bw-muted)]">
                      {pkg.engineVersion} · Version {pkg.packageVersion} · Author: {pkg.authorAgent}
                    </div>
                  </div>
                  <span className="rounded border border-orange-500/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-orange-600 dark:text-orange-300">
                    {pkg.status.replace(/_/g, ' ')} ({pkg.progressPct}%)
                  </span>
                </div>

                {/* Installed PC Version & SHA-256 */}
                <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 font-mono text-[11px] space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--bw-muted)]">Installed on Local PC:</span>
                    <span className={pkg.installedVersionOnPc ? 'text-emerald-500 font-bold' : 'text-amber-500'}>
                      {pkg.installedVersionOnPc ?? 'Not detected (Connect PC Bridge)'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--bw-muted)]">Verified SHA-256:</span>
                    <span className="text-[var(--bw-text)] truncate">{pkg.sha256.slice(0, 20)}…</span>
                  </div>
                </div>

                {/* Maps, Enemies & Weapons */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-[11px]">
                  <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5 space-y-1">
                    <div className="font-bold text-[var(--bw-text)]">Maps ({pkg.maps.length})</div>
                    {pkg.maps.map((m) => (
                      <div key={m.id} className="text-[var(--bw-muted)]">
                        • {m.name} ({m.progressPct}%)
                      </div>
                    ))}
                  </div>
                  <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5 space-y-1">
                    <div className="font-bold text-[var(--bw-text)]">Enemies ({pkg.enemies.length})</div>
                    {pkg.enemies.map((e) => (
                      <div key={e.id} className="text-[var(--bw-muted)]">
                        • {e.name} ({e.archetype})
                      </div>
                    ))}
                  </div>
                  <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5 space-y-1">
                    <div className="font-bold text-[var(--bw-text)]">Weapons ({pkg.weapons.length})</div>
                    {pkg.weapons.map((w) => (
                      <div key={w.id} className="text-[var(--bw-muted)]">
                        • {w.name} ({w.category})
                      </div>
                    ))}
                  </div>
                </div>

                {/* Screenshots */}
                <div className="text-[11px] space-y-1">
                  <div className="font-semibold text-[var(--bw-text)]">Captured Build Screenshots ({pkg.screenshots.length})</div>
                  {pkg.screenshots.length === 0 ? (
                    <div className="text-[var(--bw-muted)]">No live screenshots uploaded for {pkg.milestone} yet.</div>
                  ) : (
                    pkg.screenshots.slice(0, 2).map((scr) => (
                      <div key={scr.id} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-[var(--bw-muted)]">
                        {scr.caption} · <span className="font-mono">{scr.capturedBy}</span>
                      </div>
                    ))
                  )}
                </div>

                {/* Hash-Verified Beta Download & Approved PC Launch Control */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={`/api/milestone10/game/packages/${encodeURIComponent(pkg.id)}/download`}
                    download={pkg.betaDownloadFileName}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-xs font-semibold text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download SHA-256 Beta ZIP ({pkg.fileSizeMb} MB Spec)</span>
                  </a>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void requestPackageLaunch(pkg.id)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>{busyKey === `launch-${pkg.id}` ? 'Requesting...' : 'Request Approved PC Launch'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 2: UNIVERSAL TOOL CENTER */}
      {tab === 'tools' && data && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <h2 className="text-base font-bold text-[var(--bw-text)]">Universal Tool Center (Approved Toolchain)</h2>
              <p className="text-[var(--bw-muted)]">
                Godot, Blender, Recast, meshoptimizer, PresentMon, Kronus &amp; GSCC. Automatic SHA-256 duplicate-download guard prevents storage bloat.
              </p>
            </div>
            <div className="font-mono text-[11px] text-emerald-500">
              Duplicates Blocked: {data.toolCenter.duplicateProtection.totalDuplicateDownloadsBlocked} (
              {data.toolCenter.duplicateProtection.totalDuplicateMbSaved} MB saved)
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {data.toolCenter.tools.map((tool) => (
              <div
                key={tool.id}
                className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-[var(--bw-text)]">{tool.name}</div>
                    <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                      Installed: {tool.installedVersion ?? 'Not detected'} · Latest: {tool.latestAvailableVersion} · ~{tool.estimatedSizeMb} MB
                    </div>
                  </div>
                  <span className="rounded border border-[var(--bw-border)] px-2 py-0.5 font-mono text-[10px] uppercase text-[var(--bw-text)]">
                    {tool.downloadStatus.replace(/_/g, ' ')}
                  </span>
                </div>

                {tool.launchUnsupportedReason && (
                  <div className="text-[11px] text-[var(--bw-muted)]">{tool.launchUnsupportedReason}</div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void verifyToolDownload(tool.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{tool.downloadStatus === 'not_installed' ? 'Verify & Cache Download' : 'Check Duplicate Guard'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null || !tool.supportedLaunchCommandKey}
                    onClick={() => void launchApprovedTool(tool.id)}
                    title={tool.launchUnsupportedReason ?? 'Launch via PC Bridge'}
                    className="inline-flex items-center gap-1 rounded-md bg-orange-600 hover:bg-orange-500 px-2.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-40"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>{tool.supportedLaunchCommandKey ? 'Launch via PC Bridge' : 'CLI Pipeline Only'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3: AI WORKFORCE CENTER */}
      {tab === 'workforce' && data && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--bw-text)]">AI Workforce Center (Codex 1–30 + Leads · Zero Ollama)</h2>
              <p className="text-[var(--bw-muted)]">
                Real agent connectivity distinguishing registered, online, working, idle, and unavailable states.
              </p>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void redistributeWorkforce()}
              className="rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {busyKey === 'redistribute' ? 'Redistributing...' : 'Detect Stalled & Redistribute Eligible Work'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 font-mono">
            {(
              [
                ['Registered', data.workforceCenter.counts.registered, 'text-[var(--bw-text)]'],
                ['Online', data.workforceCenter.counts.online, 'text-emerald-500'],
                ['Working', data.workforceCenter.counts.working, 'text-sky-500'],
                ['Idle', data.workforceCenter.counts.idle, 'text-amber-500'],
                ['Unavailable', data.workforceCenter.counts.unavailable, 'text-red-500'],
              ] as const
            ).map(([label, val, cls]) => (
              <div key={label} className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
                <div className="text-[10px] text-[var(--bw-muted)]">{label}</div>
                <div className={`text-lg font-bold ${cls}`}>{val}</div>
              </div>
            ))}
          </div>

          {/* Core Leads: Muse, Kilo, Iceman, Game Dev, Claude */}
          <div className="space-y-2">
            <div className="font-semibold text-[var(--bw-text)]">Core Leads (Muse, Kilo, Iceman, Game Dev &amp; Claude)</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {data.workforceCenter.namedLeads.map((lead) => (
                <div key={lead.id} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-[var(--bw-text)] truncate">{lead.name}</div>
                    <div className="font-mono text-[10px] text-[var(--bw-muted)] truncate">{lead.id}</div>
                  </div>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] uppercase font-bold ${
                      lead.state === 'working'
                        ? 'bg-sky-500/15 text-sky-500'
                        : lead.state === 'idle'
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : 'bg-red-500/15 text-red-500'
                    }`}
                  >
                    {lead.state}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Codex 1-30 Summary + Completed Artifacts */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-2">
              <div className="font-semibold text-[var(--bw-text)]">
                Codex 1–30 Pool ({data.workforceCenter.codexSummary.onlineCount}/{data.workforceCenter.codexSummary.registeredCount} Online · Stalled: {data.workforceCenter.stalledAssignmentsCount})
              </div>
              <div className="flex flex-wrap gap-1">
                {data.workforceCenter.codexSummary.agents.slice(0, 30).map((c) => (
                  <span
                    key={c.id}
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                      c.state === 'working'
                        ? 'bg-sky-500/20 text-sky-400'
                        : c.state === 'idle'
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-[var(--bw-surface)] text-[var(--bw-muted)] border border-[var(--bw-border)]'
                    }`}
                  >
                    {c.id.replace('bw-', '')}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-2">
              <div className="font-semibold text-[var(--bw-text)]">
                Verified Artifacts &amp; Test Evidence ({data.workforceCenter.artifacts.length})
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {data.workforceCenter.artifacts.slice(0, 6).map((art) => (
                  <div key={art.id} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2 text-[11px]">
                    <div className="font-semibold text-[var(--bw-text)]">
                      [{art.milestone}] {art.title}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                      {art.agentId} · SHA-256 {art.sha256.slice(0, 14)}…
                    </div>
                    <div className="text-[var(--bw-muted)]">{art.testEvidence}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: BO7 DEVELOPMENT CENTER (ISOLATED FROM STANDALONE GODOT) */}
      {tab === 'bo7' && data && (
        <section className="space-y-4 text-xs">
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-amber-700 dark:text-amber-300 flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0" />
            <span>{data.bo7DevCenter.isolationNotice}</span>
          </div>

          <Blocker1ResolutionCenter />

          <BlockerResolutionSuitePanel />

          {/* 5 Core BO7 Maps: Kino, Nacht, Giant, Origins, Survival */}
          <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
            <h2 className="text-base font-bold text-[var(--bw-text)]">BO7 Target Maps (Kino, Nacht, Giant, Origins &amp; Survival)</h2>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
              {data.bo7DevCenter.targetMaps.map((m) => (
                <div key={m.id} className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--bw-text)]">{m.name}</span>
                    <span className="font-mono text-[10px] text-amber-500">Offline {m.offlineReadinessPct}%</span>
                  </div>
                  <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                    Artifact Verified: {m.compiledArtifactVerified ? 'YES' : 'NO'} · Live BO7: {m.liveBo7Verified ? 'VERIFIED' : 'PENDING'}
                  </div>
                  {m.compilerErrors.length > 0 && (
                    <div className="text-[11px] text-red-500">Errors: {m.compilerErrors[0]}</div>
                  )}
                  <div className="text-[11px] text-[var(--bw-muted)]">
                    Missing: {m.missingDependencies.join(' · ')}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* All 12 Ranked BO7 Blockers + Compatibility Research */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2">
              <h3 className="font-bold text-[var(--bw-text)]">12 Ranked BO7 Blockers &amp; Required Evidence</h3>
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {data.bo7DevCenter.blockers12.map((b) => (
                  <div key={b.id} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2 space-y-0.5">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-[var(--bw-text)]">
                        #{b.rank} {b.title}
                      </span>
                      <span className="font-mono text-[10px] uppercase text-amber-500 shrink-0">{b.status}</span>
                    </div>
                    <div className="text-[11px] text-[var(--bw-muted)]">{b.notes}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2">
              <h3 className="font-bold text-[var(--bw-text)]">Supported Engine Compatibility Research</h3>
              <div className="space-y-2">
                {data.bo7DevCenter.compatibilityResearch.map((r) => (
                  <div key={r.id} className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5 space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-[var(--bw-text)]">{r.topic}</span>
                      <span className="font-mono text-[10px] text-sky-500 shrink-0">{r.status}</span>
                    </div>
                    <div className="text-[11px] text-[var(--bw-muted)]">{r.findings}</div>
                    <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                      {r.authorAgentId} · {r.evidenceRef}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Blocker #1: Real C++20 Engine-Level Map Abstraction Layer (Not GSC) */}
          {nativeMapCode && (
            <div className="rounded-xl border border-orange-500/40 bg-[var(--bw-surface)] p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-[var(--bw-text)]">
                      Experimental Research Prototype (DISABLED — Not a Supported BO7 Loader)
                    </h3>
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-500">
                      {nativeMapCode.classification}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--bw-muted)]">{nativeMapCode.architectureSummary}</p>
                </div>
                <a
                  href={nativeMapCode.downloadUrl}
                  download={nativeMapCode.packageFileName}
                  className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-2 text-xs font-semibold text-white shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download C++20 + CMake ZIP</span>
                </a>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1">
                  <div className="font-semibold text-emerald-500">Implemented &amp; Compiled Now (Zero Warnings)</div>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-[var(--bw-text)]">
                    {nativeMapCode.whatIsImplementedNow.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 space-y-1">
                  <div className="font-semibold text-amber-500">Remaining Live Windows PC / BO7 Runtime Steps</div>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-[var(--bw-text)]">
                    {nativeMapCode.whatRequiresLivePcVerification.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {nativeMapCode.files.map((f) => (
                    <button
                      key={f.path}
                      type="button"
                      onClick={() => {
                        setSelectedCodePath(f.path);
                        setCopiedCode(false);
                      }}
                      className={`rounded px-2 py-1 font-mono text-[10px] font-semibold transition-colors ${
                        selectedCodePath === f.path
                          ? 'bg-orange-600 text-white'
                          : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]'
                      }`}
                    >
                      {f.path}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const active = nativeMapCode.files.find((f) => f.path === selectedCodePath) ?? nativeMapCode.files[0];
                    if (active && navigator.clipboard) {
                      void navigator.clipboard.writeText(active.content);
                      setCopiedCode(true);
                    }
                  }}
                  className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1 text-[11px] font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
                >
                  {copiedCode ? 'Copied File' : 'Copy Active File'}
                </button>
              </div>

              {(() => {
                const active = nativeMapCode.files.find((f) => f.path === selectedCodePath) ?? nativeMapCode.files[0];
                if (!active) return null;
                return (
                  <div className="rounded-lg border border-[var(--bw-border)] bg-zinc-950 text-zinc-100 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-3 py-1.5 font-mono text-[10px] text-zinc-400">
                      <span>{active.path} · {active.lineCount} lines · {active.purpose}</span>
                      <span>ZIP SHA-256: {nativeMapCode.packageSha256.slice(0, 16)}…</span>
                    </div>
                    <pre className="max-h-80 overflow-auto p-3 font-mono text-[11px] leading-relaxed whitespace-pre">
                      {active.content}
                    </pre>
                  </div>
                );
              })()}
            </div>
          )}
        </section>
      )}

      {/* TAB 5: MEASURED RTX 3060 PERFORMANCE CENTER */}
      {tab === 'perf' && data && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
                <Cpu className="h-4 w-4 text-orange-500" />
                <span>Measured RTX 3060 Performance Center (Zero Estimated Substitution)</span>
              </h2>
              <p className="text-[var(--bw-muted)]">{data.performanceCenter.telemetryHonestyNotice}</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void launchApprovedTool('tool-presentmon')}
                className="rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Capture PresentMon RTX 3060 Sample
              </button>
              <button
                type="button"
                onClick={() => onNavigateDepartment('performance')}
                className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)]"
              >
                Open Full Planner
              </button>
            </div>
          </div>

          {data.performanceCenter.liveHardwareTelemetry ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 font-mono">
              <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
                <div className="text-[10px] text-[var(--bw-muted)]">Live GPU</div>
                <div className="font-bold text-emerald-500">
                  {data.performanceCenter.liveHardwareTelemetry.gpuName ?? 'RTX 3060'} (
                  {data.performanceCenter.liveHardwareTelemetry.gpuUtilizationPercent ?? 0}%)
                </div>
              </div>
              <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
                <div className="text-[10px] text-[var(--bw-muted)]">VRAM Used</div>
                <div className="font-bold text-[var(--bw-text)]">
                  {data.performanceCenter.liveHardwareTelemetry.vramUsedGb ?? 0} /{' '}
                  {data.performanceCenter.liveHardwareTelemetry.vramTotalGb ?? 12} GB
                </div>
              </div>
              <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
                <div className="text-[10px] text-[var(--bw-muted)]">System RAM</div>
                <div className="font-bold text-[var(--bw-text)]">
                  {data.performanceCenter.liveHardwareTelemetry.ramUsedGb ?? 0} /{' '}
                  {data.performanceCenter.liveHardwareTelemetry.ramTotalGb ?? 32} GB
                </div>
              </div>
              <div className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
                <div className="text-[10px] text-[var(--bw-muted)]">Primary Storage Free</div>
                <div className="font-bold text-[var(--bw-text)]">
                  {data.performanceCenter.liveHardwareTelemetry.drives?.[0]?.freeGb ?? '—'} GB
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Windows PC Bridge is offline — live FPS, frame times, VRAM, RAM, and disk readouts remain blank until measured on your RTX 3060.</span>
            </div>
          )}

          {/* Measured Build Comparisons */}
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
            <div className="font-semibold text-[var(--bw-text)]">
              Measured Build-to-Build Comparison ({data.performanceCenter.measuredBenchmarks.length} Recorded Runs)
            </div>
            <div className="text-[11px] text-[var(--bw-muted)]">{data.performanceCenter.buildComparison.reason}</div>
            {data.performanceCenter.buildComparison.deltas && (
              <div className="font-mono text-xs text-emerald-500">
                FPS Delta: {data.performanceCenter.buildComparison.deltas.avgFpsDelta >= 0 ? '+' : ''}
                {data.performanceCenter.buildComparison.deltas.avgFpsDelta} FPS · Frame Time Delta:{' '}
                {data.performanceCenter.buildComparison.deltas.frameTimeMsDelta} ms · VRAM Delta:{' '}
                {data.performanceCenter.buildComparison.deltas.vramUsedGbDelta} GB
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 6: MOBILE APP SYNC */}
      {tab === 'mobile' && data && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
                <Bell className="h-4 w-4 text-orange-500" />
                <span>Blackwing Mobile App Sync (Intervention-Only Alerts)</span>
              </h2>
              <p className="text-[var(--bw-muted)]">
                Synchronized with Station 2 ({data.mobileSync.revision}). Notifies Matthew ONLY when approval, playtesting, or PC action is needed.
              </p>
            </div>
            <a
              href={data.mobileSync.androidApkDownloadUrl}
              download="Blackwing_Station2_Android_APK_Project.zip"
              className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <HardDrive className="h-3.5 w-3.5" />
              <span>Download Synced Android App Project</span>
            </a>
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-[var(--bw-text)]">
              Active Owner Intervention Alerts ({data.mobileSync.ownerInterventionAlerts.length}) · Suppressed Routine Noise ({data.mobileSync.backgroundUpdatesSuppressedCount})
            </div>
            {data.mobileSync.ownerInterventionAlerts.length === 0 ? (
              <div className="rounded border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>No Owner intervention required right now.</span>
              </div>
            ) : (
              data.mobileSync.ownerInterventionAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="font-bold text-[var(--bw-text)]">{alert.title}</div>
                    <div className="text-[11px] text-[var(--bw-muted)]">{alert.detail}</div>
                  </div>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void ackMobileAlert(alert.id)}
                    className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--bw-text)] shrink-0"
                  >
                    Acknowledge
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => onNavigateDepartment('settings')}
              className="rounded-md bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-500"
            >
              Open Owner Approval Center
            </button>
            <button
              type="button"
              onClick={() => onNavigateDepartment('ready_to_play')}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)]"
            >
              Open Ready to Play
            </button>
            <button
              type="button"
              onClick={() => onNavigateDepartment('remote')}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)]"
            >
              Open PC Bridge
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
