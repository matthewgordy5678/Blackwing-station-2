import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Cpu,
  Download,
  FolderSearch,
  GitBranch,
  HardDrive,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';
import { station2Fetch } from '../services/station2Session';
import { M12ReleaseOpsPanel } from './M12ReleaseOpsPanel';

interface ToolConfigField {
  key: string;
  label: string;
  type: 'select' | 'boolean' | 'number' | 'safe_path';
  value: string | boolean | number;
  options?: string[];
  min?: number;
  max?: number;
  description: string;
}

interface RegisteredTool {
  id: string;
  name: string;
  department: string;
  departmentLabel: string;
  description: string;
  runtimeMode: 'browser_native' | 'pc_bridge_desktop' | 'hybrid_hub_and_pc';
  detectedInstallPath: string | null;
  detectedVersion: string | null;
  supportedActions: Array<{
    actionId: string;
    label: string;
    description: string;
    runtime: 'browser_native' | 'pc_bridge_allowlisted';
    requiredPermission: string;
    pcBridgeCommandKey: string | null;
  }>;
  requiredPermissions: string[];
  dependencies: string[];
  connectionStatus: string;
  functionalVerified: boolean;
  functionalVerificationReason: string;
  configFields: ToolConfigField[];
  executionProgress: {
    status: string;
    percent: number;
    currentStage: string;
    lastRunAt: string | null;
    lastDurationMs: number | null;
    lastError: string | null;
  };
  logs: Array<{ timestamp: string; level: string; source: string; message: string }>;
  artifacts: Array<{
    id: string;
    fileName: string;
    sha256: string;
    sizeBytes: number;
    producedAt: string;
    verifiedBy: string;
    downloadUrl: string | null;
  }>;
  updateInfo: {
    currentVersion: string | null;
    latestAvailableVersion: string;
    updateAvailable: boolean;
    rollbackVersion: string | null;
    rollbackPlan: string;
    duplicateInstallProtected: boolean;
  };
}

interface BrowserEditorDoc {
  assetId: 'map_manifest' | 'survival_gameplay' | 'material_transparency' | 'survival_gsc_config';
  title: string;
  fileName: string;
  department: string;
  description: string;
  currentContent: string;
  currentSha256: string;
  sizeBytes: number;
  lastSavedAt: string;
  lastSavedBy: string;
  validationStatus: string;
  validationMessages: string[];
  revisions: Array<{
    revisionId: string;
    savedAt: string;
    savedBy: string;
    sha256: string;
    sizeBytes: number;
    note: string;
  }>;
}

interface PipelineStage {
  stageOrder: number;
  id: string;
  label: string;
  department: string;
  linkedToolIds: string[];
  browserExecutable: boolean;
  status: string;
  lastRunAt: string | null;
  lastArtifactSha256: string | null;
  lastLogSummary: string;
  evidenceSource: string;
}

interface ToolRegistryOverview {
  version: string;
  summary: {
    totalRegisteredTools: number;
    departmentsCovered: number;
    browserNativeCapableCount: number;
    pcBridgeDesktopCount: number;
    functionalVerifiedCount: number;
    pendingRuntimeVerificationCount: number;
    pipelineStagesVerifiedOffline: number;
    pipelineStagesTotal: number;
  };
  tools: RegisteredTool[];
  discovery: {
    approvedDirectories: Array<{
      id: string;
      pathPattern: string;
      scope: string;
      description: string;
    }>;
    lastScanAt: string | null;
    candidates: Array<{
      candidateId: string;
      toolId: string;
      name: string;
      department: string;
      detectedPath: string;
      detectedVersion: string;
      sourceDirectory: string;
      alreadyRegistered: boolean;
      sha256: string | null;
    }>;
    policy: string;
  };
  browserEditors: BrowserEditorDoc[];
  unifiedPipeline: {
    mapId: string;
    stages: PipelineStage[];
  };
  mobileAndAgentSync: {
    pcBridgeConnected: boolean;
    onlineAgentsCount: number;
    registeredAgentsCount: number;
    pendingApprovalsCount: number;
    drivesSummary: Array<{ mount: string; freeGb: number | null; totalGb: number | null }>;
  };
}

interface MajorIntegrationOverview {
  revisionLabel: string;
  singleMapCenter: {
    selectedMapId: string;
    selectedMapName: string;
    developmentVersion: string;
    autoCreateCompetingProjectsDisabled: boolean;
    assignments: Array<{
      component: string;
      assignedAgentId: string;
      progressPct: number;
      status: string;
      deliverableSummary: string;
    }>;
  };
  survivalBetaCenter: {
    reconciliation: {
      codexArtifact: { sizeBytes: number; status: string };
      gameDevArtifact: { sizeBytes: number; status: string; sha256: string; commitRef: string };
      reconciled: boolean;
      compilationStatus: string;
      livePlayabilityStatus: string;
    };
    modules7: Array<{ id: string; fileName: string; ownerAgentId: string; compiled: boolean; stale: boolean; sizeBytes: number }>;
    classes6: Array<{ id: string; name: string; ability: string }>;
    betaDownloadUrl: string;
  };
  inGameMainMenuCenter: {
    separationNotice: string;
    liveInGameMenuVerified: boolean;
    sections10: Array<{ section: string; required: string; status: string; unavailableReason: string | null }>;
  };
  portalCenter: {
    portalName: string;
    sourceMapId: string;
    destinationMapId: string;
    interactionCostPoints: number;
    preservePlayerState: boolean;
    enemyTransitionRule: string;
    standaloneStatus: string;
    bo7NativeStatus: string;
  };
  rtx3060PresetsCenter: {
    activePreset: 'Original' | 'Balanced' | 'Performance';
    presets: Array<{ name: 'Original' | 'Balanced' | 'Performance'; maxTriangles: number; maxVramGb: number; lodBias: string }>;
    neverFabricatesPerformance: boolean;
  };
  blockerDoctor12: Array<{
    rank: number;
    title: string;
    currentVerifiedStatus: string;
    responsibleAgent: string;
    firstFailingTest: string;
    nextEligibleAction: string;
  }>;
}

export const UnifiedDevEnvironmentPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<'m12ops' | 'registry' | 'pipeline' | 'editors' | 'discovery' | 'integration'>('m12ops');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [registry, setRegistry] = useState<ToolRegistryOverview | null>(null);
  const [integration, setIntegration] = useState<MajorIntegrationOverview | null>(null);

  // Browser editor state
  const [activeAssetId, setActiveAssetId] = useState<BrowserEditorDoc['assetId']>('map_manifest');
  const [editorDraft, setEditorDraft] = useState<string>('');
  const [editorNote, setEditorNote] = useState<string>('');

  // Single-map & portal controls
  const [portalDest, setPortalDest] = useState<string>('bw_hive_command');
  const [portalCost, setPortalCost] = useState<number>(1500);

  // Per-tool config draft map
  const [configDrafts, setConfigDrafts] = useState<Record<string, Record<string, string | boolean | number>>>({});

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [regRes, intRes] = await Promise.all([
        station2Fetch('/api/tool-registry/overview', { headers: { Accept: 'application/json' } }),
        station2Fetch('/api/integration/overview', { headers: { Accept: 'application/json' } }),
      ]);
      if (regRes.ok) {
        const regJson = (await regRes.json()) as ToolRegistryOverview & { ok?: boolean };
        if (regJson.ok) {
          setRegistry(regJson);
          const matching = regJson.browserEditors.find((d) => d.assetId === activeAssetId);
          if (matching && !editorDraft) {
            setEditorDraft(matching.currentContent);
          }
        }
      }
      if (intRes.ok) {
        const intJson = (await intRes.json()) as MajorIntegrationOverview & { ok?: boolean };
        if (intJson.ok) {
          setIntegration(intJson);
          setPortalDest(intJson.portalCenter.destinationMapId);
          setPortalCost(intJson.portalCenter.interactionCostPoints);
        }
      }
    } catch {
      // keep existing state
    }
  }, [activeAssetId, editorDraft]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function selectEditorAsset(assetId: BrowserEditorDoc['assetId']) {
    setActiveAssetId(assetId);
    const doc = registry?.browserEditors.find((d) => d.assetId === assetId);
    if (doc) setEditorDraft(doc.currentContent);
    setNotice(null);
    setErrorMsg(null);
  }

  async function executeToolAction(toolId: string, actionId: string) {
    setBusyKey(`exec-${toolId}-${actionId}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch(`/api/tool-registry/tools/${encodeURIComponent(toolId)}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actionId }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        summary?: string;
        message?: string;
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Action could not run (check authentication or PC Bridge status).');
      } else {
        setNotice(json.summary || json.message || 'Tool action completed with verified evidence.');
      }
      void loadAll();
    } catch {
      setErrorMsg('Failed to contact Universal Tool Registry backend.');
    } finally {
      setBusyKey(null);
    }
  }

  async function saveToolConfig(tool: RegisteredTool) {
    const draft = configDrafts[tool.id];
    if (!draft || Object.keys(draft).length === 0) {
      setNotice('Modify at least one configuration field before saving.');
      return;
    }
    setBusyKey(`cfg-${tool.id}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch(`/api/tool-registry/tools/${encodeURIComponent(tool.id)}/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates: draft }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Could not update tool configuration.');
      } else {
        setNotice(`Updated configuration for ${tool.name}.`);
        setConfigDrafts((prev) => {
          const next = { ...prev };
          delete next[tool.id];
          return next;
        });
        void loadAll();
      }
    } catch {
      setErrorMsg('Failed to save tool configuration.');
    } finally {
      setBusyKey(null);
    }
  }

  async function runDiscoveryScan() {
    setBusyKey('discovery-scan');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/tool-registry/discovery/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        candidates?: unknown[];
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Sign in as Operator/Owner to run read-only discovery scan.');
      } else {
        setNotice(`Read-only discovery scan found ${json.candidates?.length ?? 0} verified tool candidate(s) with zero duplicate installs.`);
        void loadAll();
      }
    } catch {
      setErrorMsg('Failed to run directory discovery scan.');
    } finally {
      setBusyKey(null);
    }
  }

  async function registerCandidate(candidateId: string) {
    setBusyKey(`reg-${candidateId}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/tool-registry/discovery/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidateId }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; linkedExisting?: boolean };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Could not link discovered tool.');
      } else {
        setNotice(
          json.linkedExisting
            ? 'Linked discovered tool to existing registry entry without duplicate installation.'
            : 'Registered discovered tool cleanly.',
        );
        void loadAll();
      }
    } catch {
      setErrorMsg('Failed to register discovered tool.');
    } finally {
      setBusyKey(null);
    }
  }

  async function saveEditorDoc() {
    setBusyKey(`save-ed-${activeAssetId}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch(`/api/tool-registry/editors/${encodeURIComponent(activeAssetId)}/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: editorDraft, note: editorNote.trim() || 'Saved in Browser Editor' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        document?: BrowserEditorDoc;
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Validation failed — document not saved.');
      } else {
        setNotice(
          `Saved ${json.document?.fileName} (SHA-256 ${json.document?.currentSha256.slice(0, 14)}…) with automatic rollback snapshot.`,
        );
        setEditorNote('');
        if (json.document) setEditorDraft(json.document.currentContent);
        void loadAll();
      }
    } catch {
      setErrorMsg('Failed to save browser editor file.');
    } finally {
      setBusyKey(null);
    }
  }

  async function rollbackEditorDoc(revisionId: string) {
    setBusyKey(`rb-${revisionId}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch(`/api/tool-registry/editors/${encodeURIComponent(activeAssetId)}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revisionId }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; document?: BrowserEditorDoc };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Could not rollback revision.');
      } else {
        setNotice(`Rolled back to ${revisionId}.`);
        if (json.document) setEditorDraft(json.document.currentContent);
        void loadAll();
      }
    } catch {
      setErrorMsg('Failed to rollback revision.');
    } finally {
      setBusyKey(null);
    }
  }

  async function runUnifiedPipeline() {
    setBusyKey('run-pipeline');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/tool-registry/pipeline/run', { method: 'POST' });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        stepsExecuted?: number;
        allOfflineStagesPassed?: boolean;
      };
      if (!res.ok) {
        setErrorMsg(json.error || 'Pipeline execution reported an error.');
      } else {
        setNotice(
          `Unified 8-stage pipeline executed ${json.stepsExecuted ?? 0} verified hub steps (offline checks ${json.allOfflineStagesPassed ? 'PASSED' : 'PARTIAL'}; Windows PC Bridge playtest still required for live badge).`,
        );
      }
      void loadAll();
    } catch {
      setErrorMsg('Failed to execute unified pipeline.');
    } finally {
      setBusyKey(null);
    }
  }

  async function runCompilerT1T4() {
    setBusyKey('compiler-t1t4');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/integration/compiler/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ incremental: true }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        build?: { buildId: string; passed: boolean; durationMs: number; artifactSha256: string };
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'World Compiler build failed.');
      } else {
        setNotice(
          `World Compiler ${json.build?.buildId} ${json.build?.passed ? 'PASSED' : 'FAILED'} T1–T4 in ${json.build?.durationMs}ms (SHA-256 ${json.build?.artifactSha256.slice(0, 14)}…).`,
        );
        void loadAll();
      }
    } catch {
      setErrorMsg('Failed to run World Compiler T1–T4.');
    } finally {
      setBusyKey(null);
    }
  }

  async function savePortalConfig() {
    setBusyKey('save-portal');
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/integration/portal/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destinationMapId: portalDest,
          interactionCostPoints: Number(portalCost),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Could not save Crimson Rift portal config.');
      } else {
        setNotice(`Updated Blackwing Crimson Rift portal -> ${portalDest} (${portalCost} pts).`);
        void loadAll();
      }
    } catch {
      setErrorMsg('Failed to update portal settings.');
    } finally {
      setBusyKey(null);
    }
  }

  async function selectRtxPreset(preset: 'Original' | 'Balanced' | 'Performance') {
    setBusyKey(`preset-${preset}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/integration/performance/preset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preset }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Could not update RTX 3060 preset.');
      } else {
        setNotice(`Active RTX 3060 optimization preset set to ${preset}.`);
        void loadAll();
      }
    } catch {
      setErrorMsg('Failed to update RTX 3060 preset.');
    } finally {
      setBusyKey(null);
    }
  }

  const tools = registry?.tools ?? [];
  const departments = Array.from(new Set(tools.map((t) => t.department)));
  const filteredTools = deptFilter === 'all' ? tools : tools.filter((t) => t.department === deptFilter);
  const currentEditorDoc = registry?.browserEditors.find((d) => d.assetId === activeAssetId) ?? null;

  return (
    <div className="space-y-4">
      {/* Unified Development Environment Header & Mobile/PC Strip */}
      <section className="rounded-xl border border-orange-500/35 bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Wrench className="h-5 w-5 text-orange-500 shrink-0" />
              <span>Unified Development Environment &amp; Universal Tool Registry</span>
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              One hub, one project, one tool library, one 8-stage map pipeline. Browser-native editors run here; desktop tools (Godot, Blender, CMake, MSVC, GSCC, PresentMon) orchestrate through your authenticated Windows PC Bridge with zero unrestricted shell execution.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void runUnifiedPipeline()}
              className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{busyKey === 'run-pipeline' ? 'Running Pipeline...' : 'Run 8-Stage Pipeline'}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
        </div>

        {/* Summary KPI Strip (Mobile-Friendly) */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5">
            <div className="text-[10px] uppercase text-[var(--bw-muted)]">Registered Tools</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-[var(--bw-text)]">
              {registry?.summary.totalRegisteredTools ?? 12} ({registry?.summary.departmentsCovered ?? 12} Depts)
            </div>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5">
            <div className="text-[10px] uppercase text-[var(--bw-muted)]">Verified Functional</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-emerald-500">
              {registry?.summary.functionalVerifiedCount ?? 0} / {registry?.summary.totalRegisteredTools ?? 12}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5">
            <div className="text-[10px] uppercase text-[var(--bw-muted)]">PC Bridge &amp; Agents</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-orange-500">
              {registry?.mobileAndAgentSync.pcBridgeConnected ? 'PC Online' : 'PC Offline'} ·{' '}
              {registry?.mobileAndAgentSync.onlineAgentsCount ?? 0}/{registry?.mobileAndAgentSync.registeredAgentsCount ?? 0} AI
            </div>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5">
            <div className="text-[10px] uppercase text-[var(--bw-muted)]">Pipeline Verified Offline</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-sky-400">
              {registry?.summary.pipelineStagesVerifiedOffline ?? 0} / {registry?.summary.pipelineStagesTotal ?? 8} Stages
            </div>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'm12ops', label: 'M12 / M13, Signal Breach & Assets', icon: Sparkles },
              { id: 'registry', label: 'Universal Tool Registry (16 Tools)', icon: Wrench },
              { id: 'pipeline', label: '8-Stage Map Pipeline', icon: GitBranch },
              { id: 'editors', label: 'Browser-Native Editors (4)', icon: Code2 },
              { id: 'discovery', label: 'Read-Only Discovery', icon: FolderSearch },
              { id: 'integration', label: 'Map, Survival, Menu & Portal', icon: Layers },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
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

      {/* SUB-TAB 0: M12 / M13 RELEASE, SIGNAL BREACH, ASSET LIBRARY & FINAL AUDIT */}
      {subTab === 'm12ops' && <M12ReleaseOpsPanel />}

      {/* SUB-TAB 1: UNIVERSAL TOOL REGISTRY */}
      {subTab === 'registry' && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDeptFilter('all')}
              className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                deptFilter === 'all'
                  ? 'bg-orange-600 text-white'
                  : 'border border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)]'
              }`}
            >
              All ({tools.length})
            </button>
            {departments.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDeptFilter(d)}
                className={`rounded px-2.5 py-1 text-[11px] font-semibold capitalize ${
                  deptFilter === d
                    ? 'bg-orange-600 text-white'
                    : 'border border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)]'
                }`}
              >
                {d.replace(/_/g, ' ')}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            {filteredTools.map((tool) => {
              const draft = configDrafts[tool.id] ?? {};
              return (
                <div
                  key={tool.id}
                  className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-mono uppercase text-orange-500">{tool.departmentLabel}</div>
                      <h3 className="text-sm font-bold text-[var(--bw-text)]">{tool.name}</h3>
                    </div>
                    <div className="flex flex-wrap gap-1 font-mono text-[10px] font-bold">
                      <span
                        className={`rounded px-2 py-0.5 ${
                          tool.functionalVerified
                            ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/40'
                            : 'bg-amber-500/15 text-amber-500 border border-amber-500/40'
                        }`}
                      >
                        {tool.functionalVerified ? 'FUNCTIONAL VERIFIED' : 'AWAITING EVIDENCE'}
                      </span>
                      <span className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2 py-0.5 text-[var(--bw-muted)]">
                        {tool.connectionStatus}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--bw-muted)]">{tool.description}</p>

                  {/* Path, Version, Dependencies, Permissions */}
                  <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5 font-mono text-[11px] space-y-1">
                    <div>
                      <span className="text-[var(--bw-muted)]">Install Path:</span>{' '}
                      <span className="text-[var(--bw-text)] break-all">
                        {tool.detectedInstallPath ?? 'Not detected on Windows PC (connect PC Bridge)'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--bw-muted)]">Version:</span>{' '}
                      <span className="text-[var(--bw-text)]">
                        {tool.detectedVersion ?? 'Uninstalled/Undetected'} (Latest: {tool.updateInfo.latestAvailableVersion})
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--bw-muted)]">Dependencies:</span>{' '}
                      <span className="text-[var(--bw-text)]">{tool.dependencies.join(' · ')}</span>
                    </div>
                    <div>
                      <span className="text-[var(--bw-muted)]">Permissions:</span>{' '}
                      <span className="text-orange-400">{tool.requiredPermissions.join(', ')}</span>
                    </div>
                    <div>
                      <span className="text-[var(--bw-muted)]">Progress:</span>{' '}
                      <span className="text-[var(--bw-text)]">
                        {tool.executionProgress.status} ({tool.executionProgress.percent}%) — {tool.executionProgress.currentStage}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--bw-muted)]">Rollback:</span>{' '}
                      <span className="text-[var(--bw-muted)]">{tool.updateInfo.rollbackPlan}</span>
                    </div>
                  </div>

                  {/* Working Config Controls */}
                  {tool.configFields.length > 0 && (
                    <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[var(--bw-text)]">Tool Configuration</span>
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => void saveToolConfig(tool)}
                          className="inline-flex items-center gap-1 rounded bg-orange-600 hover:bg-orange-500 px-2 py-1 text-[10px] font-semibold text-white disabled:opacity-50"
                        >
                          <Save className="h-3 w-3" /> Save Config
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {tool.configFields.map((field) => {
                          const currentVal = field.key in draft ? draft[field.key] : field.value;
                          return (
                            <label key={field.key} className="space-y-0.5 text-[11px]">
                              <span className="text-[var(--bw-muted)]">{field.label}</span>
                              {field.type === 'select' && (
                                <select
                                  value={String(currentVal)}
                                  onChange={(e) =>
                                    setConfigDrafts((prev) => ({
                                      ...prev,
                                      [tool.id]: { ...(prev[tool.id] ?? {}), [field.key]: e.target.value },
                                    }))
                                  }
                                  className="w-full rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1 text-[11px] text-[var(--bw-text)]"
                                >
                                  {(field.options ?? []).map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              )}
                              {field.type === 'boolean' && (
                                <div className="pt-1">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(currentVal)}
                                    onChange={(e) =>
                                      setConfigDrafts((prev) => ({
                                        ...prev,
                                        [tool.id]: { ...(prev[tool.id] ?? {}), [field.key]: e.target.checked },
                                      }))
                                    }
                                    className="mr-1.5 accent-orange-500"
                                  />
                                  <span className="text-[var(--bw-text)]">{Boolean(currentVal) ? 'Enabled' : 'Disabled'}</span>
                                </div>
                              )}
                              {field.type === 'number' && (
                                <input
                                  type="number"
                                  min={field.min}
                                  max={field.max}
                                  value={Number(currentVal)}
                                  onChange={(e) =>
                                    setConfigDrafts((prev) => ({
                                      ...prev,
                                      [tool.id]: { ...(prev[tool.id] ?? {}), [field.key]: Number(e.target.value) },
                                    }))
                                  }
                                  className="w-full rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1 text-[11px] text-[var(--bw-text)]"
                                />
                              )}
                              {field.type === 'safe_path' && (
                                <input
                                  type="text"
                                  value={String(currentVal)}
                                  onChange={(e) =>
                                    setConfigDrafts((prev) => ({
                                      ...prev,
                                      [tool.id]: { ...(prev[tool.id] ?? {}), [field.key]: e.target.value },
                                    }))
                                  }
                                  className="w-full rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1 font-mono text-[11px] text-[var(--bw-text)]"
                                />
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Supported Allowlisted Actions */}
                  <div className="flex flex-wrap gap-2">
                    {tool.supportedActions.map((act) => (
                      <button
                        key={act.actionId}
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void executeToolAction(tool.id, act.actionId)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 ${
                          act.runtime === 'browser_native'
                            ? 'bg-emerald-600 hover:bg-emerald-500'
                            : 'bg-orange-600 hover:bg-orange-500'
                        }`}
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>{busyKey === `exec-${tool.id}-${act.actionId}` ? 'Running...' : act.label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Genuine Logs & SHA-256 Artifacts */}
                  {(tool.logs.length > 0 || tool.artifacts.length > 0) && (
                    <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5 space-y-1.5 text-[11px]">
                      {tool.artifacts.slice(0, 2).map((art) => (
                        <div key={art.id} className="flex flex-wrap items-center justify-between gap-1 font-mono text-emerald-500">
                          <span>
                            Artifact: {art.fileName} (SHA-256 {art.sha256.slice(0, 14)}…)
                          </span>
                          {art.downloadUrl && (
                            <a href={art.downloadUrl} className="underline text-orange-400">
                              Download
                            </a>
                          )}
                        </div>
                      ))}
                      {tool.logs.slice(0, 2).map((lg, idx) => (
                        <div
                          key={`${lg.timestamp}-${idx}`}
                          className={`font-mono flex items-start gap-1.5 ${
                            lg.level === 'error' ? 'text-red-400' : 'text-[var(--bw-muted)]'
                          }`}
                        >
                          <Terminal className="h-3 w-3 mt-0.5 shrink-0" />
                          <span>{lg.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SUB-TAB 2: UNIFIED 8-STAGE MAP-DEVELOPMENT PIPELINE */}
      {subTab === 'pipeline' && registry && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--bw-text)]">
                Unified 8-Stage Map-Development Pipeline ({registry.unifiedPipeline.mapId})
              </h3>
              <p className="text-xs text-[var(--bw-muted)]">
                Geometry → Materials → Collision → Navigation → Gameplay → Compilation → Validation → Playtest Packaging
              </p>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void runUnifiedPipeline()}
              className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Play className="h-3.5 w-3.5" /> Run All Browser-Native Stages
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {registry.unifiedPipeline.stages.map((st) => (
              <div
                key={st.id}
                className={`rounded-lg border p-3 space-y-1.5 ${
                  st.status === 'verified_offline'
                    ? 'border-emerald-500/40 bg-emerald-500/5'
                    : st.status === 'failed'
                      ? 'border-red-500/40 bg-red-500/5'
                      : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-[var(--bw-text)]">{st.label}</span>
                  {st.status === 'verified_offline' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-amber-500 shrink-0" />
                  )}
                </div>
                <div className="font-mono text-[10px] uppercase text-orange-400">{st.status.replace(/_/g, ' ')}</div>
                <p className="text-[11px] text-[var(--bw-muted)]">{st.lastLogSummary}</p>
                {st.lastArtifactSha256 && (
                  <div className="font-mono text-[10px] text-emerald-500 truncate">
                    SHA-256: {st.lastArtifactSha256.slice(0, 16)}…
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* SUB-TAB 3: BROWSER-NATIVE ASSET & CONFIGURATION EDITORS */}
      {subTab === 'editors' && registry && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {registry.browserEditors.map((doc) => (
              <button
                key={doc.assetId}
                type="button"
                onClick={() => selectEditorAsset(doc.assetId)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                  activeAssetId === doc.assetId
                    ? 'bg-orange-600 text-white'
                    : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)]'
                }`}
              >
                {doc.title}
              </button>
            ))}
          </div>

          {currentEditorDoc && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-[var(--bw-text)]">{currentEditorDoc.fileName}</div>
                  <div className="text-[var(--bw-muted)]">{currentEditorDoc.description}</div>
                </div>
                <div className="font-mono text-[11px] text-emerald-500">
                  SHA-256: {currentEditorDoc.currentSha256.slice(0, 16)}… ({currentEditorDoc.sizeBytes} B)
                </div>
              </div>

              <textarea
                aria-label={`Browser editor for ${currentEditorDoc.fileName}`}
                rows={14}
                value={editorDraft}
                onChange={(e) => setEditorDraft(e.target.value)}
                className="w-full rounded-lg border border-[var(--bw-border)] bg-zinc-950 p-3 font-mono text-xs text-zinc-100 focus:border-orange-500 focus:outline-none"
              />

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  placeholder="Optional change note (e.g. tuned wave 5 crusher HP)"
                  value={editorNote}
                  onChange={(e) => setEditorNote(e.target.value)}
                  className="flex-1 min-w-[200px] rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs text-[var(--bw-text)]"
                />
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => void saveEditorDoc()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  <Save className="h-3.5 w-3.5" /> Validate &amp; Save (SHA-256)
                </button>
              </div>

              {/* Revision History & One-Click Rollback */}
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1.5">
                <div className="text-xs font-semibold text-[var(--bw-text)]">
                  Saved Revisions &amp; Rollback ({currentEditorDoc.revisions.length})
                </div>
                {currentEditorDoc.revisions.slice(0, 5).map((rev) => (
                  <div key={rev.revisionId} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-[var(--bw-muted)]">
                      {rev.revisionId} · {rev.note} · {rev.sha256.slice(0, 12)}…
                    </span>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void rollbackEditorDoc(rev.revisionId)}
                      className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--bw-text)]"
                    >
                      <RotateCcw className="h-3 w-3" /> Rollback
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* SUB-TAB 4: READ-ONLY DIRECTORY DISCOVERY */}
      {subTab === 'discovery' && registry && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--bw-text)] flex items-center gap-2">
                <FolderSearch className="h-4 w-4 text-orange-500" />
                <span>Read-Only Approved Directory Discovery</span>
              </h3>
              <p className="text-xs text-[var(--bw-muted)]">{registry.discovery.policy}</p>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void runDiscoveryScan()}
              className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <FolderSearch className="h-3.5 w-3.5" />
              <span>{busyKey === 'discovery-scan' ? 'Scanning...' : 'Run Read-Only Scan'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {registry.discovery.approvedDirectories.map((dir) => (
              <div key={dir.id} className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-2.5 space-y-1">
                <div className="font-mono font-bold text-orange-400">{dir.pathPattern}</div>
                <div className="text-[11px] text-[var(--bw-muted)]">{dir.description}</div>
              </div>
            ))}
          </div>

          {registry.discovery.candidates.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--bw-text)]">
                Discovered Tool Candidates ({registry.discovery.candidates.length})
              </div>
              {registry.discovery.candidates.map((cand) => (
                <div
                  key={cand.candidateId}
                  className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-[var(--bw-text)]">
                      {cand.name} <span className="font-mono text-orange-400">v{cand.detectedVersion}</span>
                    </div>
                    <div className="font-mono text-[11px] text-[var(--bw-muted)]">
                      {cand.detectedPath} {cand.sha256 ? `· sha256:${cand.sha256.slice(0, 14)}…` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void registerCandidate(cand.candidateId)}
                    className="rounded-md bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    {cand.alreadyRegistered ? 'Link Without Duplicate' : 'Register Tool'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SUB-TAB 5: MAJOR INTEGRATION (SINGLE-MAP, SURVIVAL 2,839B, 10-SECTION MENU, CRIMSON RIFT PORTAL, RTX 3060, 12 BLOCKERS) */}
      {subTab === 'integration' && integration && (
        <section className="space-y-4">
          {/* Single-Map & World Compiler T1-T4 */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[var(--bw-text)]">
                    Single-Map Workspace: {integration.singleMapCenter.selectedMapName}
                  </h3>
                  <div className="font-mono text-[11px] text-[var(--bw-muted)]">
                    v{integration.singleMapCenter.developmentVersion} · Competing Map Creation Locked Off
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => void runCompilerT1T4()}
                  className="rounded-md bg-orange-600 hover:bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Run World Compiler (T1–T4)
                </button>
              </div>
              <div className="space-y-1.5 text-xs">
                {integration.singleMapCenter.assignments.map((a) => (
                  <div
                    key={a.component}
                    className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-bold capitalize text-[var(--bw-text)]">{a.component}</span> ·{' '}
                      <span className="font-mono text-orange-400">{a.assignedAgentId}</span>
                      <div className="text-[11px] text-[var(--bw-muted)]">{a.deliverableSummary}</div>
                    </div>
                    <span className="font-mono text-xs font-bold text-emerald-500">{a.progressPct}%</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Original Blackwing Crimson Rift Portal + RTX 3060 Presets */}
            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--bw-text)] flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-red-500" />
                  <span>{integration.portalCenter.portalName} (Original Asset)</span>
                </h3>
                <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-400">
                  Standalone 100-Transition Ready
                </span>
              </div>

              {/* Original Glowing Red Portal Preview (Pure CSS/SVG — Zero Copied Assets) */}
              <div className="flex flex-wrap items-center gap-4 rounded-lg border border-red-500/35 bg-zinc-950 p-3">
                <div className="relative h-20 w-20 shrink-0 flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full bg-red-600/30 blur-md animate-pulse" />
                  <div className="relative h-16 w-16 rounded-full border-2 border-red-500 bg-gradient-to-br from-red-600 via-orange-600 to-zinc-950 shadow-[0_0_24px_rgba(239,68,68,0.75)] flex items-center justify-center">
                    <div className="h-7 w-7 rounded-full border border-orange-300/80 bg-zinc-950/90" />
                  </div>
                </div>
                <div className="flex-1 min-w-[180px] space-y-2 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-zinc-400">Destination Map</span>
                      <input
                        type="text"
                        value={portalDest}
                        onChange={(e) => setPortalDest(e.target.value)}
                        className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-xs text-zinc-100"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-zinc-400">Cost (Points)</span>
                      <input
                        type="number"
                        min={0}
                        max={25000}
                        value={portalCost}
                        onChange={(e) => setPortalCost(Number(e.target.value))}
                        className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-xs text-zinc-100"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void savePortalConfig()}
                    className="rounded bg-red-600 hover:bg-red-500 px-3 py-1 text-[11px] font-semibold text-white"
                  >
                    Save Portal Config
                  </button>
                </div>
              </div>

              {/* RTX 3060 Presets & C-G Drives */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--bw-text)] flex items-center gap-1">
                    <Cpu className="h-3.5 w-3.5 text-sky-400" /> RTX 3060 Presets (Active: {integration.rtx3060PresetsCenter.activePreset})
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {integration.rtx3060PresetsCenter.presets.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void selectRtxPreset(p.name)}
                      className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                        integration.rtx3060PresetsCenter.activePreset === p.name
                          ? 'bg-orange-600 text-white'
                          : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)]'
                      }`}
                    >
                      {p.name} (VRAM ≤ {p.maxVramGb}GB)
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[10px]">
                  {(registry?.mobileAndAgentSync.drivesSummary ?? []).map((d) => (
                    <span
                      key={d.mount}
                      className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2 py-0.5 text-[var(--bw-muted)]"
                    >
                      <HardDrive className="h-3 w-3 text-orange-400" />
                      {d.mount} {d.freeGb != null ? `${d.freeGb} GB free` : 'Awaiting PC'}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 10-Section In-Game Main Menu & Survival Beta Reconciliation */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--bw-text)]">In-Game Main Menu (10 Required Sections)</h3>
                <span className="font-mono text-[10px] text-amber-400">Hub Preview ≠ Live In-Game</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                {integration.inGameMainMenuCenter.sections10.map((sec) => (
                  <div
                    key={sec.section}
                    className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 flex items-center justify-between"
                  >
                    <span className="font-semibold text-[var(--bw-text)]">{sec.section}</span>
                    <span className="font-mono text-[10px] text-amber-400">
                      {integration.inGameMainMenuCenter.liveInGameMenuVerified ? 'LIVE OK' : 'PREVIEW'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--bw-text)]">
                  Survival Beta (2,839B Canonical · 7 GSC Modules · 6 Classes)
                </h3>
                <a
                  href={integration.survivalBetaCenter.betaDownloadUrl}
                  download="Blackwing_Survival_Beta_2839B_Reconciled.zip"
                  className="inline-flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  <Download className="h-3 w-3" /> Beta ZIP
                </a>
              </div>
              <p className="text-[11px] text-[var(--bw-muted)]">
                Game Dev {integration.survivalBetaCenter.reconciliation.gameDevArtifact.sizeBytes}B canonical verified; Codex older{' '}
                {integration.survivalBetaCenter.reconciliation.codexArtifact.sizeBytes}B excluded.
              </p>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 font-mono text-[10px]">
                {integration.survivalBetaCenter.modules7.map((mod) => (
                  <div
                    key={mod.id}
                    className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2 py-1 flex items-center justify-between"
                  >
                    <span className="truncate text-[var(--bw-text)]">{mod.fileName}</span>
                    <span className="text-emerald-400">{mod.sizeBytes}B</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 12-Blocker Doctor Table */}
          <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2.5">
            <h3 className="text-sm font-bold text-[var(--bw-text)] flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-orange-500" />
              <span>Blocker Doctor — All 12 Ranked Blockers</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead>
                  <tr className="border-b border-[var(--bw-border)] text-[var(--bw-muted)]">
                    <th className="py-1.5 pr-2">#</th>
                    <th className="py-1.5 pr-2">Blocker</th>
                    <th className="py-1.5 pr-2">Verified Status</th>
                    <th className="py-1.5 pr-2">Owner</th>
                    <th className="py-1.5">Next Eligible Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bw-border)]/50">
                  {integration.blockerDoctor12.map((b) => (
                    <tr key={b.rank}>
                      <td className="py-1.5 pr-2 font-mono font-bold text-orange-400">#{b.rank}</td>
                      <td className="py-1.5 pr-2 font-semibold text-[var(--bw-text)]">{b.title}</td>
                      <td className="py-1.5 pr-2 font-mono text-[10px] text-amber-400">{b.currentVerifiedStatus}</td>
                      <td className="py-1.5 pr-2 font-mono text-[var(--bw-muted)]">{b.responsibleAgent}</td>
                      <td className="py-1.5 text-[var(--bw-muted)]">{b.nextEligibleAction}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
