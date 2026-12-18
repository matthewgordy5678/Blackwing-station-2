import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CloudUpload,
  Code2,
  Copy,
  Download,
  FolderUp,
  HardDrive,
  Layers,
  Package,
  Plus,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  clearExpiredDriveToken,
  getCachedDriveToken,
  signInWithGoogleDrive,
} from '../services/googleDriveAuth';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';
import type { WorkspaceState } from '../types/blackwing';
import { Bo7AllToolsUpgraderPanel } from './Bo7AllToolsUpgraderPanel';

type Bo7ToolTab =
  | 'all-tools'
  | 'kronos-mod'
  | 'slot-cap'
  | 'zone-builder'
  | 'lua-gsc-linter'
  | 'havok-cast'
  | 'backup-rollback';

interface Bo7ModPreset {
  id: string;
  label: string;
  description: string;
  config: {
    modName: string;
    hostMap: string;
    maxPlayers: number;
    rules: Record<string, number>;
  };
}

interface GeneratedModResponse {
  modName: string;
  hostMap: string;
  maxPlayers: number;
  hostRiskWarning: string | null;
  files: Array<{ relativePath: string; content: string; byteLength: number }>;
  lintFindings: Array<{ ruleId: string; severity: string; file: string; message: string; fix: string }>;
  preflightPassed: boolean;
  cliCommand: string;
}

interface ZoneSlotCapResponse {
  zoneCap: number;
  hostReservedSlots: number;
  maxSafeOverlays: number;
  detectedPacks: number;
  withinCap: boolean;
  overflowCount: number;
  silentlyDroppedPacks: string[];
  recommendation: string;
}

interface ZoneOpDraft {
  mode: 'replace' | 'add';
  assetType: string;
  assetIdHex: string;
  payloadFile: string;
}

interface ZoneBuildPlanResponse {
  valid: boolean;
  errors: string[];
  warnings: string[];
  sanitizedZoneName: string;
  rootF1Delta: number;
  flaggedAddedTypes: string[];
  estimatedOutputMb: number;
  estimatedSavingsPct: number;
  cliCommand: string;
  batScript: string;
}

interface LintFixResponse {
  filename: string;
  beforeFindings: Array<{ ruleId: string; severity: string; file: string; message: string; fix: string }>;
  afterFindings: Array<{ ruleId: string; severity: string; file: string; message: string; fix: string }>;
  fixedContent: string;
  changesApplied: string[];
  cleanAfterFix: boolean;
}

interface HavokCastResponse {
  passed: boolean;
  errorCount: number;
  warningCount: number;
  passCount: number;
  checkedAssetName: string;
  hostMap: string;
  findings: Array<{ id: string; severity: 'error' | 'warning' | 'pass'; contract: string; message: string; fix: string }>;
  pythonCommand: string;
}

interface BackupScriptResponse {
  filename: string;
  bo7RootDir: string;
  modName: string;
  batContent: string;
  rollbackCommand: string;
}

const TOOL_TABS: Array<{ id: Bo7ToolTab; label: string; shortLabel: string; icon: typeof Package }> = [
  { id: 'all-tools', label: 'All 60+ Tools Upgrader', shortLabel: 'All 60+ Tools', icon: FolderUp },
  { id: 'kronos-mod', label: 'Kronos Mod Builder', shortLabel: 'Mod Builder', icon: Package },
  { id: 'slot-cap', label: '32-Slot Cap Auditor', shortLabel: '32-Slot Cap', icon: Layers },
  { id: 'zone-builder', label: 'Native .ff Zone Builder', shortLabel: '.ff Builder', icon: Wrench },
  { id: 'lua-gsc-linter', label: 'Lua / GSC Linter + Fix', shortLabel: 'Lua/GSC Fix', icon: Code2 },
  { id: 'havok-cast', label: 'Havok & Cast Validator', shortLabel: 'Havok/Cast', icon: ShieldCheck },
  { id: 'backup-rollback', label: 'Stock-Safe Backup', shortLabel: 'Backup .bat', icon: HardDrive },
];

const KINO_OVERFLOW_PACKS = Array.from({ length: 33 }, (_, i) => `bw_own_kino_pack_${String(i + 1).padStart(2, '0')}`).join('\n');
const SAFE_FIREFLY_PACKS = Array.from({ length: 14 }, (_, i) => `bw_own_firefly_${String(i + 1).padStart(2, '0')}`).join('\n');

const SAMPLE_BUGGY_LUA = `-- Example broken BO7 Kronos LUI post-load script
Dvar.SetDvarString("party_maxplayers", "18")
Dvar.SetDvarString("sv_maxclients", "18")

function LUI.UIRoot.QueueMouseInput(self, event)
  -- Missing 1080p mouse coordinate scaling and boolean return!
  local mx = event.x
end
`;

const SAMPLE_BUGGY_GSC = `// Example broken BO7 Kronos weapon give call
function bw_give_raygun(player)
{
    [[ level.zm_dm_give_named_fn ]](player, "ray_gun_zm");
}
`;

const SAMPLE_VALID_HAVOK = JSON.stringify(
  {
    asset_name: 'mustafar_bridge_col',
    asset_type: 'xmodeldetailcollision',
    host_map: 'zm_sat_firefly',
    f3_flag: 1,
    vertices: [
      [0, 0, 0],
      [256, 0, 0],
      [256, 128, 32],
      [0, 128, 32],
    ],
    bones: [
      { name: 'tag_origin', parent: -1 },
      { name: 'j_bridge_span', parent: 0 },
    ],
  },
  null,
  2,
);

const SAMPLE_BROKEN_HAVOK = `{
  "asset_name": "scarab_bad_physics",
  "asset_type": "physicsasset",
  "host_map": "zm_sat_scarab",
  "f3_flag": 0,
  "vertices": [
    [0, 0, 0],
    [128, NaN, 16],
    [Infinity, 64, 0]
  ],
  "bones": [
    { "name": "tag_origin", "parent": 0 }
  ]
}`;

const ASSET_TYPES = [
  'xmodel',
  'material',
  'xmodeldetailcollision',
  'physicsasset',
  'dynamicbones',
  'proceduralbones',
  'navmesh',
  'scriptparsetree',
];

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function Bo7ToolsWorkbench({ state }: { state: WorkspaceState }) {
  const [activeTool, setActiveTool] = useState<Bo7ToolTab>('all-tools');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Tool 1: Kronos Mod Builder
  const [presets, setPresets] = useState<Bo7ModPreset[]>([]);
  const [modName, setModName] = useState('blackwing_station2_tools');
  const [hostMap, setHostMap] = useState('zm_sat_firefly');
  const [maxPlayers, setMaxPlayers] = useState(18);
  const [rules, setRules] = useState<Record<string, number>>(() => ({
    bw_rule_zspeed: state.ruleSelections.bw_rule_zspeed ?? 1,
    bw_rule_headshots: state.ruleSelections.bw_rule_headshots ?? 0,
    bw_rule_hardcore: state.ruleSelections.bw_rule_hardcore ?? 0,
    bw_rule_vampire: state.ruleSelections.bw_rule_vampire ?? 0,
    bw_rule_difficulty: state.ruleSelections.bw_rule_difficulty ?? 0,
    bw_rule_start_round: state.ruleSelections.bw_rule_start_round ?? 1,
    bw_rule_drops: state.ruleSelections.bw_rule_drops ?? 1,
  }));
  const [builtMod, setBuiltMod] = useState<GeneratedModResponse | null>(null);
  const [selectedModFile, setSelectedModFile] = useState<string>('lua/bw_station2_tools_post.lua');
  const [confirmModDriveUpload, setConfirmModDriveUpload] = useState(false);
  const [driveUploadNotice, setDriveUploadNotice] = useState<string | null>(null);

  // Tool 2: 32-Slot Cap Auditor
  const [packListText, setPackListText] = useState(SAFE_FIREFLY_PACKS);
  const [slotAudit, setSlotAudit] = useState<ZoneSlotCapResponse | null>(null);

  // Tool 3: Native .ff Zone Builder
  const [tplPath, setTplPath] = useState('C:\\BO7 Kronos\\cod25\\zm_sat_firefly.ff');
  const [zoneName, setZoneName] = useState('zm_bw_mustafar_stage');
  const [outPath, setOutPath] = useState('C:\\BO7 Kronos\\staged\\zm_bw_mustafar_stage.ff');
  const [compression, setCompression] = useState<1 | 6>(6);
  const [oodlePath, setOodlePath] = useState('C:\\BO7 Kronos\\oo2core_8_win64.dll');
  const [rawMb, setRawMb] = useState(96);
  const [zoneOps, setZoneOps] = useState<ZoneOpDraft[]>([
    {
      mode: 'replace',
      assetType: 'xmodel',
      assetIdHex: '0x1122334455667788',
      payloadFile: 'C:\\BO7 Kronos\\staged\\assets\\mustafar_platform.bin',
    },
    {
      mode: 'add',
      assetType: 'physicsasset',
      assetIdHex: '0x5566778899AABBCC',
      payloadFile: 'C:\\BO7 Kronos\\staged\\assets\\mustafar_havok.bin',
    },
  ]);
  const [zonePlan, setZonePlan] = useState<ZoneBuildPlanResponse | null>(null);

  // Tool 4: Lua / GSC Linter + Auto-Fix
  const [scriptFilename, setScriptFilename] = useState('lua/bw_menu_post.lua');
  const [scriptContent, setScriptContent] = useState(SAMPLE_BUGGY_LUA);
  const [lintFixResult, setLintFixResult] = useState<LintFixResponse | null>(null);

  // Tool 5: Havok & Cast Validator
  const [havokInput, setHavokInput] = useState(SAMPLE_VALID_HAVOK);
  const [havokReport, setHavokReport] = useState<HavokCastResponse | null>(null);

  // Tool 6: Stock-Safe Backup & Rollback
  const [backupRoot, setBackupRoot] = useState('C:\\BO7 Kronos');
  const [backupModName, setBackupModName] = useState('blackwing_station2_tools');
  const [includeChecksum, setIncludeChecksum] = useState(true);
  const [cleanCompiled, setCleanCompiled] = useState(true);
  const [backupResult, setBackupResult] = useState<BackupScriptResponse | null>(null);

  useEffect(() => {
    station2Fetch('/api/bo7-tools/presets')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.presets) setPresets(data.presets);
      })
      .catch(() => {});
  }, []);

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      setErrorMsg('Clipboard blocked by browser; select text manually to copy.');
    }
  }

  function applyPreset(preset: Bo7ModPreset) {
    setModName(preset.config.modName);
    setHostMap(preset.config.hostMap);
    setMaxPlayers(preset.config.maxPlayers);
    setRules({ ...preset.config.rules });
    setErrorMsg(null);
  }

  async function handleBuildMod() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/bo7-tools/build-mod', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ modName, hostMap, maxPlayers, rules }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Mod build failed');
      setBuiltMod(data);
      if (data.files?.length > 0) setSelectedModFile(data.files[1]?.relativePath ?? data.files[0].relativePath);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to build BO7 mod package.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadModZip() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/bo7-tools/download-mod-zip', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ modName, hostMap, maxPlayers, rules }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Failed to generate BO7 mod ZIP');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${modName.replace(/[^a-zA-Z0-9_]/g, '_') || 'blackwing_mod'}_bo7_kronos_mod.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ZIP download failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmedUploadModToDrive() {
    setBusy(true);
    setErrorMsg(null);
    setDriveUploadNotice(null);
    try {
      let token = getCachedDriveToken();
      if (!token) {
        const res = await signInWithGoogleDrive();
        token = res.accessToken;
      }
      const res = await station2Fetch('/api/drive/upload-package', {
        method: 'POST',
        headers: getStation2AuthHeaders({
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        }),
        body: JSON.stringify({
          kind: 'kronos-mod-zip',
          confirmedByUser: true,
          modConfig: { modName, hostMap, maxPlayers, rules },
        }),
      });
      const data = await res.json();
      if (res.status === 401 || data?.sessionExpired) {
        clearExpiredDriveToken();
        throw new Error('Google Drive session expired. Tap Save Mod .zip to Google Drive again to reconnect.');
      }
      if (!res.ok) throw new Error(data?.error || 'Google Drive upload failed.');
      const f = (data.files ?? [])[0] as { name: string; folderPath: string } | undefined;
      setDriveUploadNotice(
        f
          ? `Saved ${f.folderPath}${f.name} to Google Drive! Your PC Drive app will sync it automatically.`
          : 'Saved BO7 Kronos Mod .zip to Google Drive!',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Drive upload failed.');
    } finally {
      setBusy(false);
      setConfirmModDriveUpload(false);
    }
  }

  async function handleAudit32Slot(overrideText?: string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const src = overrideText ?? packListText;
      const packNames = src
        .split(/[\r\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await station2Fetch('/api/bo7-tools/check-32-slot', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ packNames }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '32-slot audit failed');
      setSlotAudit(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to audit 32-slot cap.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePlanZoneBuild() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/bo7-tools/plan-zone-build', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          templatePath: tplPath,
          outputZoneName: zoneName,
          outputPath: outPath,
          compression,
          oodleDllPath: oodlePath,
          estimatedRawMb: rawMb,
          operations: zoneOps,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Zone build plan failed');
      setZonePlan(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to build zone plan.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLintFix(overrideFile?: string, overrideContent?: string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/bo7-tools/lint-fix', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          filename: overrideFile ?? scriptFilename,
          content: overrideContent ?? scriptContent,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Preflight lint failed');
      setLintFixResult(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to lint Kronos script.');
    } finally {
      setBusy(false);
    }
  }

  async function handleValidateHavok(overrideJson?: string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/bo7-tools/validate-havok-cast', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ payload: overrideJson ?? havokInput }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Havok/Cast validation failed');
      setHavokReport(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Validation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateBackup() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/bo7-tools/backup-script', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          bo7RootDir: backupRoot,
          modName: backupModName,
          includeStockChecksum: includeChecksum,
          cleanCompiledGscc: cleanCompiled,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Backup script generation failed');
      setBackupResult(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate backup script.');
    } finally {
      setBusy(false);
    }
  }

  const activeModFileObj = builtMod?.files.find((f) => f.relativePath === selectedModFile) ?? builtMod?.files[0];

  return (
    <section
      aria-labelledby="bo7-tools-workbench-heading"
      className="border border-[#263349] bg-[#111723] rounded-lg overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-4 border-b border-[#222D40] flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-[#0E1420]">
        <div>
          <h2 id="bo7-tools-workbench-heading" className="text-base font-semibold text-white">
            Blackwing BO7 Engineering Tools Suite (7 Live Tools · All 60+ PC Registry)
          </h2>
          <p className="text-xs text-[#8C9AB0] mt-0.5">
            All-tools PC BO7 bulk upgrader &amp; registry, Kronos mod packager, 32-slot zone cap auditor, native .ff zone builder, Lua/GSC auto-fixer, Havok/Cast validator, and stock-safe rollback generator. Stock .ff files are never modified.
          </p>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-mono text-[#9AA8BE] shrink-0">
          <span className="px-2 py-1 rounded bg-[#162033] border border-[#24324A] text-[#4ADE80]">
            Offline Verified · $0 Spend
          </span>
        </div>
      </div>

      {/* 6-Tool Navigation Strip */}
      <div
        role="tablist"
        aria-label="BO7 engineering tools"
        className="px-3 sm:px-5 py-2.5 border-b border-[#222D40] bg-[#0B0F17] flex flex-wrap gap-1.5"
      >
        {TOOL_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTool === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setActiveTool(tab.id);
                setErrorMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626] ${
                isActive
                  ? 'bg-[#DC2626] text-white'
                  : 'bg-[#141C2B] text-[#B6C3D8] hover:bg-[#1C273B] hover:text-white border border-[#222D40]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="sm:hidden">{tab.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div role="alert" className="mx-4 sm:mx-5 mt-4 p-3 rounded-md bg-[#2A1419] border border-[#7F1D1D] text-xs text-[#FCA5A5] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#F87171]" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="p-4 sm:p-5">
        {/* ================= TOOL 0: ALL 60+ TOOLS BO7 UPGRADER ================= */}
        {activeTool === 'all-tools' && <Bo7AllToolsUpgraderPanel />}

        {/* ================= TOOL 1: KRONOS MOD BUILDER ================= */}
        {activeTool === 'kronos-mod' && (
          <div className="space-y-5">
            {presets.length > 0 && (
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wider text-[#738299] mb-2">
                  1-Tap BO7 Presets
                </div>
                <div className="flex flex-wrap gap-2">
                  {presets.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPreset(p)}
                      title={p.description}
                      className="px-3 py-1.5 min-h-[36px] text-xs bg-[#172133] hover:bg-[#22304A] text-[#E6ECF5] border border-[#26344C] rounded-md transition-colors"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="bo7-mod-name" className="block text-xs text-[#9AA8BE] mb-1">
                  Mod Folder Name
                </label>
                <input
                  id="bo7-mod-name"
                  type="text"
                  value={modName}
                  onChange={(e) => setModName(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-white focus-visible:outline-2 focus-visible:outline-[#DC2626]"
                />
              </div>
              <div>
                <label htmlFor="bo7-host-map" className="block text-xs text-[#9AA8BE] mb-1">
                  Target BO7 Host Map
                </label>
                <select
                  id="bo7-host-map"
                  value={hostMap}
                  onChange={(e) => setHostMap(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-white focus-visible:outline-2 focus-visible:outline-[#DC2626]"
                >
                  <option value="zm_sat_firefly">zm_sat_firefly (Safe Survival Host)</option>
                  <option value="zm_blackwing_test">zm_blackwing_test (Native Own-Map Stage)</option>
                  <option value="zm_sat_scarab">zm_sat_scarab (Warning: 0xc0000005 Crash Risk)</option>
                </select>
              </div>
              <div>
                <label htmlFor="bo7-max-players" className="block text-xs text-[#9AA8BE] mb-1">
                  Max Players (1–18 via Engine.ExecNow)
                </label>
                <input
                  id="bo7-max-players"
                  type="number"
                  min={1}
                  max={18}
                  value={maxPlayers}
                  onChange={(e) => setMaxPlayers(Math.max(1, Math.min(18, Number(e.target.value) || 1)))}
                  className="w-full h-10 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-white focus-visible:outline-2 focus-visible:outline-[#DC2626]"
                />
              </div>
            </div>

            {hostMap === 'zm_sat_scarab' && (
              <div className="p-3 rounded-md bg-[#2A1419] border border-[#7F1D1D] text-xs text-[#FCA5A5] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-[#F87171]" aria-hidden="true" />
                <span>
                  <strong>zm_sat_scarab</strong> has a confirmed missing collision tile crash (0xc0000005 in zm_guided). Switch to <strong>zm_sat_firefly</strong> for safe Survival testing.
                </span>
              </div>
            )}

            {/* 7 Rules Grid */}
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#738299] mb-2">
                7 Blackwing RULES Dvar Defaults
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                {[
                  { key: 'bw_rule_zspeed', label: 'Zombie Speed', max: 3 },
                  { key: 'bw_rule_headshots', label: 'Headshots Only', max: 1 },
                  { key: 'bw_rule_hardcore', label: 'Hardcore', max: 1 },
                  { key: 'bw_rule_vampire', label: 'Vampire', max: 1 },
                  { key: 'bw_rule_difficulty', label: 'Difficulty', max: 2 },
                  { key: 'bw_rule_start_round', label: 'Start Round', max: 50 },
                  { key: 'bw_rule_drops', label: 'Powerup Drops', max: 1 },
                ].map((r) => (
                  <div key={r.key} className="p-2.5 bg-[#0B0F17] border border-[#1E283A] rounded-md">
                    <label htmlFor={`rule-${r.key}`} className="block text-[11px] text-[#8C9AB0] truncate">
                      {r.label}
                    </label>
                    <input
                      id={`rule-${r.key}`}
                      type="number"
                      min={0}
                      max={r.max}
                      value={rules[r.key] ?? 0}
                      onChange={(e) =>
                        setRules((prev) => ({
                          ...prev,
                          [r.key]: Math.max(0, Math.min(r.max, Number(e.target.value) || 0)),
                        }))
                      }
                      className="mt-1.5 w-full h-8 px-2 text-xs font-mono bg-[#141C2B] border border-[#243147] rounded text-white"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={handleBuildMod}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white rounded-md transition-colors"
              >
                <Package className="w-4 h-4" aria-hidden="true" />
                Generate &amp; Preflight-Lint Mod
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadModZip}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-[#1B263B] hover:bg-[#253550] disabled:opacity-60 text-white border border-[#2E3F5E] rounded-md transition-colors"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Download BO7 Mod .zip
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setErrorMsg(null);
                  setConfirmModDriveUpload(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-[#05150F] rounded-md transition-colors"
              >
                <CloudUpload className="w-4 h-4" aria-hidden="true" />
                Save Mod .zip to Google Drive
              </button>
            </div>

            {confirmModDriveUpload && (
              <div className="p-3 rounded-md bg-[#0E1B18] border border-[#1E5643] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                <span className="text-[#D1FAE5]">
                  Confirm upload of <strong className="font-mono">{modName}_bo7_kronos_mod.zip</strong> to <strong className="font-mono">My Drive / Blackwing/</strong>?
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmModDriveUpload(false)}
                    className="px-3 py-1.5 bg-[#172031] hover:bg-[#22304A] text-[#CBD5E1] rounded"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmedUploadModToDrive()}
                    className="px-3 py-1.5 font-semibold bg-[#10B981] hover:bg-[#059669] text-[#05150F] rounded"
                  >
                    {busy ? 'Uploading...' : 'Confirm & Save to Drive'}
                  </button>
                </div>
              </div>
            )}

            {driveUploadNotice && (
              <div className="p-3 rounded-md bg-[#0B1E1A] border border-[#14532D] text-xs text-[#A7F3D0]">
                {driveUploadNotice}
              </div>
            )}

            {builtMod && (
              <div className="border border-[#222D40] rounded-md bg-[#0B0F17] overflow-hidden">
                <div className="px-4 py-3 border-b border-[#1E283A] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <Check className="w-4 h-4 text-[#4ADE80]" aria-hidden="true" />
                    <span className="font-semibold text-white">{builtMod.modName}</span>
                    <span className="font-mono text-[#4ADE80]">
                      {builtMod.preflightPassed
                        ? `Preflight PASS (0 errors · ${builtMod.files.length} files)`
                        : `${builtMod.lintFindings.length} lint issue(s)`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText('mod-cli', builtMod.cliCommand)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] bg-[#162033] hover:bg-[#202E47] text-[#E6ECF5] rounded"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    {copiedId === 'mod-cli' ? 'Copied PC CLI' : 'Copy Windows CLI'}
                  </button>
                </div>

                <div className="px-3 py-2 border-b border-[#1E283A] flex flex-wrap gap-1.5 bg-[#0E1420]">
                  {builtMod.files.map((f) => (
                    <button
                      key={f.relativePath}
                      type="button"
                      onClick={() => setSelectedModFile(f.relativePath)}
                      className={`px-2.5 py-1 text-[11px] font-mono rounded ${
                        activeModFileObj?.relativePath === f.relativePath
                          ? 'bg-[#22304A] text-white'
                          : 'text-[#8C9AB0] hover:text-white'
                      }`}
                    >
                      {f.relativePath} ({f.byteLength} B)
                    </button>
                  ))}
                </div>
                {activeModFileObj && (
                  <pre className="p-4 text-[11px] font-mono text-[#CBD5E1] overflow-x-auto max-h-64 leading-relaxed">
                    {activeModFileObj.content}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= TOOL 2: 32-SLOT ZONE CAP AUDITOR ================= */}
        {activeTool === 'slot-cap' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[#9AA8BE]">
                BO7&apos;s zone list holds <strong>32 total slots</strong> (9 stock host + <strong>23 max custom overlay packs</strong>). Paste active .ff overlay pack names below to catch silent pack drops before launching.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPackListText(KINO_OVERFLOW_PACKS);
                    handleAudit32Slot(KINO_OVERFLOW_PACKS);
                  }}
                  className="px-3 py-1.5 min-h-[36px] text-xs bg-[#2A1419] hover:bg-[#3B1B22] text-[#FCA5A5] border border-[#7F1D1D] rounded-md"
                >
                  Load Kino 33-Pack Overflow
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPackListText(SAFE_FIREFLY_PACKS);
                    handleAudit32Slot(SAFE_FIREFLY_PACKS);
                  }}
                  className="px-3 py-1.5 min-h-[36px] text-xs bg-[#172133] hover:bg-[#22304A] text-[#E6ECF5] border border-[#26344C] rounded-md"
                >
                  Load Safe 14-Pack List
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="bo7-pack-list" className="block text-xs text-[#9AA8BE] mb-1">
                Active Custom Overlay .ff Packs (one per line or comma-separated)
              </label>
              <textarea
                id="bo7-pack-list"
                rows={6}
                value={packListText}
                onChange={(e) => setPackListText(e.target.value)}
                className="w-full p-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-[#E6ECF5] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
              />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => handleAudit32Slot()}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md"
            >
              <Layers className="w-4 h-4" aria-hidden="true" />
              Audit 32-Slot Zone Cap
            </button>

            {slotAudit && (
              <div
                className={`p-4 rounded-md border space-y-3 ${
                  slotAudit.withinCap
                    ? 'bg-[#0D1E17] border-[#1E563B]'
                    : 'bg-[#251217] border-[#881D27]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-white">
                    {slotAudit.withinCap
                      ? `PASS — ${slotAudit.detectedPacks} / ${slotAudit.maxSafeOverlays} Custom Overlay Slots Used`
                      : `OVERFLOW — ${slotAudit.overflowCount} Pack(s) Silently Dropped (${slotAudit.detectedPacks} / ${slotAudit.maxSafeOverlays})`}
                  </div>
                  <span className="font-mono text-xs text-[#CBD5E1]">
                    Total Slots: {slotAudit.hostReservedSlots + slotAudit.detectedPacks} / {slotAudit.zoneCap}
                  </span>
                </div>
                <p className="text-xs text-[#CBD5E1]">{slotAudit.recommendation}</p>
                {slotAudit.silentlyDroppedPacks.length > 0 && (
                  <div className="p-3 rounded bg-[#0B0F17] border border-[#5B1820]">
                    <div className="text-[11px] font-semibold text-[#FCA5A5] mb-1.5">
                      Silently Dropped Packs (past slot 23):
                    </div>
                    <div className="flex flex-wrap gap-1.5 font-mono text-[11px] text-[#F87171]">
                      {slotAudit.silentlyDroppedPacks.map((p) => (
                        <span key={p} className="px-2 py-0.5 rounded bg-[#2A1419] border border-[#5B1820]">
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= TOOL 3: NATIVE .FF ZONE BUILDER ================= */}
        {activeTool === 'zone-builder' && (
          <div className="space-y-4">
            <p className="text-xs text-[#9AA8BE]">
              Generates a verified <code className="font-mono text-[#E6ECF5]">bw_bo7_zone_builder.py replace-asset</code> command &amp; .bat script that wires <code className="font-mono text-[#E6ECF5]">bo7_ff_writer.py</code> + <code className="font-mono text-[#E6ECF5]">bw_bo7_manifest_codec.py</code>, auto-sets <code className="font-mono text-[#E6ECF5]">f3_flag=1</code> &amp; <code className="font-mono text-[#E6ECF5]">ROOT.f1</code>, compresses with Kraken ID 6 (~67.7% smaller), and protects stock .ff files.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label htmlFor="zb-template" className="block text-xs text-[#9AA8BE] mb-1">
                  Read-Only Template .ff
                </label>
                <input
                  id="zb-template"
                  type="text"
                  value={tplPath}
                  onChange={(e) => setTplPath(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-white"
                />
              </div>
              <div>
                <label htmlFor="zb-name" className="block text-xs text-[#9AA8BE] mb-1">
                  Output Zone Name (no dot)
                </label>
                <input
                  id="zb-name"
                  type="text"
                  value={zoneName}
                  onChange={(e) => setZoneName(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-white"
                />
              </div>
              <div>
                <label htmlFor="zb-out" className="block text-xs text-[#9AA8BE] mb-1">
                  Staged Output .ff Path
                </label>
                <input
                  id="zb-out"
                  type="text"
                  value={outPath}
                  onChange={(e) => setOutPath(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-white"
                />
              </div>
              <div>
                <label htmlFor="zb-comp" className="block text-xs text-[#9AA8BE] mb-1">
                  Compression Mode
                </label>
                <select
                  id="zb-comp"
                  value={compression}
                  onChange={(e) => setCompression(Number(e.target.value) === 6 ? 6 : 1)}
                  className="w-full h-9 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-white"
                >
                  <option value={6}>ID 6 — Oodle Kraken (~67.7% smaller)</option>
                  <option value={1}>ID 1 — Stored (uncompressed 64 KiB blocks)</option>
                </select>
              </div>
              <div>
                <label htmlFor="zb-oodle" className="block text-xs text-[#9AA8BE] mb-1">
                  Oodle DLL Path (for ID 6)
                </label>
                <input
                  id="zb-oodle"
                  type="text"
                  value={oodlePath}
                  onChange={(e) => setOodlePath(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-white"
                />
              </div>
              <div>
                <label htmlFor="zb-rawmb" className="block text-xs text-[#9AA8BE] mb-1">
                  Estimated Raw Stream (MB)
                </label>
                <input
                  id="zb-rawmb"
                  type="number"
                  min={1}
                  max={4096}
                  value={rawMb}
                  onChange={(e) => setRawMb(Math.max(1, Number(e.target.value) || 64))}
                  className="w-full h-9 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-white"
                />
              </div>
            </div>

            {/* Asset operations */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#CBD5E1]">
                  Asset Operations (--replace / --add)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setZoneOps((prev) => [
                      ...prev,
                      {
                        mode: 'add',
                        assetType: 'xmodeldetailcollision',
                        assetIdHex: '0xAABBCCDDEEFF0022',
                        payloadFile: 'C:\\BO7 Kronos\\staged\\assets\\new_asset.bin',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#172133] hover:bg-[#22304A] text-white rounded"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add Asset Row
                </button>
              </div>

              {zoneOps.map((op, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 bg-[#0B0F17] border border-[#1E283A] rounded-md items-center"
                >
                  <select
                    aria-label={`Operation mode ${idx + 1}`}
                    value={op.mode}
                    onChange={(e) =>
                      setZoneOps((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, mode: e.target.value === 'add' ? 'add' : 'replace' } : item,
                        ),
                      )
                    }
                    className="sm:col-span-2 h-8 px-2 text-xs font-mono bg-[#141C2B] border border-[#243147] rounded text-white"
                  >
                    <option value="replace">--replace</option>
                    <option value="add">--add</option>
                  </select>
                  <select
                    aria-label={`Asset type ${idx + 1}`}
                    value={op.assetType}
                    onChange={(e) =>
                      setZoneOps((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, assetType: e.target.value } : item)),
                      )
                    }
                    className="sm:col-span-3 h-8 px-2 text-xs font-mono bg-[#141C2B] border border-[#243147] rounded text-white"
                  >
                    {ASSET_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label={`Asset ID hex ${idx + 1}`}
                    type="text"
                    value={op.assetIdHex}
                    onChange={(e) =>
                      setZoneOps((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, assetIdHex: e.target.value } : item)),
                      )
                    }
                    placeholder="0x1122334455667788"
                    className="sm:col-span-3 h-8 px-2 text-xs font-mono bg-[#141C2B] border border-[#243147] rounded text-white"
                  />
                  <input
                    aria-label={`Payload path ${idx + 1}`}
                    type="text"
                    value={op.payloadFile}
                    onChange={(e) =>
                      setZoneOps((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, payloadFile: e.target.value } : item)),
                      )
                    }
                    placeholder="payload.bin"
                    className="sm:col-span-3 h-8 px-2 text-xs font-mono bg-[#141C2B] border border-[#243147] rounded text-white"
                  />
                  <button
                    type="button"
                    aria-label={`Remove asset row ${idx + 1}`}
                    onClick={() => setZoneOps((prev) => prev.filter((_, i) => i !== idx))}
                    className="sm:col-span-1 h-8 flex items-center justify-center bg-[#2A1419] hover:bg-[#3E1C23] text-[#FCA5A5] rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handlePlanZoneBuild}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md"
            >
              <Wrench className="w-4 h-4" aria-hidden="true" />
              Validate &amp; Build Zone Plan
            </button>

            {zonePlan && (
              <div className="p-4 rounded-md bg-[#0B0F17] border border-[#222D40] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-xs font-semibold ${zonePlan.valid ? 'text-[#4ADE80]' : 'text-[#F87171]'}`}>
                    {zonePlan.valid ? 'VALID BO7 ZONE BUILD PLAN' : `BLOCKED (${zonePlan.errors.length} error)`}
                  </span>
                  <div className="flex flex-wrap gap-3 font-mono text-[11px] text-[#9AA8BE]">
                    <span>ROOT.f1 delta: +{zonePlan.rootF1Delta}</span>
                    <span>Est. output: {zonePlan.estimatedOutputMb} MB (-{zonePlan.estimatedSavingsPct}%)</span>
                  </div>
                </div>

                {zonePlan.errors.map((e, i) => (
                  <div key={i} className="text-xs text-[#FCA5A5]">• {e}</div>
                ))}
                {zonePlan.warnings.map((w, i) => (
                  <div key={i} className="text-xs text-[#FBBF24]">• {w}</div>
                ))}

                {zonePlan.valid && (
                  <>
                    <pre className="p-3 rounded bg-[#111723] border border-[#1E283A] text-[11px] font-mono text-[#E6ECF5] overflow-x-auto whitespace-pre-wrap break-all">
                      {zonePlan.cliCommand}
                    </pre>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => copyText('zb-cli', zonePlan.cliCommand)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#172133] hover:bg-[#22304A] text-white rounded"
                      >
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        {copiedId === 'zb-cli' ? 'Copied CLI' : 'Copy Command'}
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadTextFile(`build_${zonePlan.sanitizedZoneName}.bat`, zonePlan.batScript)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#1B263B] hover:bg-[#253550] text-white border border-[#2E3F5E] rounded"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        Download Build .bat
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= TOOL 4: LUA / GSC PREFLIGHT LINTER + AUTO-FIX ================= */}
        {activeTool === 'lua-gsc-linter' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[#9AA8BE]">
                Detects and auto-fixes BO7 Kronos crashes: <code className="font-mono text-[#E6ECF5]">Dvar.SetDvarString</code> latched ints, missing 1080p mouse scaling / boolean return, and unbound <code className="font-mono text-[#E6ECF5]">zm_dm_give_named_fn</code> calls.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setScriptFilename('lua/bw_menu_post.lua');
                    setScriptContent(SAMPLE_BUGGY_LUA);
                    handleLintFix('lua/bw_menu_post.lua', SAMPLE_BUGGY_LUA);
                  }}
                  className="px-3 py-1.5 min-h-[36px] text-xs bg-[#172133] hover:bg-[#22304A] text-[#E6ECF5] border border-[#26344C] rounded-md"
                >
                  Load Buggy Lua Sample
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScriptFilename('scripts/zm_bw_weapons.gsc');
                    setScriptContent(SAMPLE_BUGGY_GSC);
                    handleLintFix('scripts/zm_bw_weapons.gsc', SAMPLE_BUGGY_GSC);
                  }}
                  className="px-3 py-1.5 min-h-[36px] text-xs bg-[#172133] hover:bg-[#22304A] text-[#E6ECF5] border border-[#26344C] rounded-md"
                >
                  Load Buggy GSC Sample
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label htmlFor="lint-filename" className="block text-xs text-[#9AA8BE] mb-1">
                  Script Relative Path (.lua or .gsc)
                </label>
                <input
                  id="lint-filename"
                  type="text"
                  value={scriptFilename}
                  onChange={(e) => setScriptFilename(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-white"
                />
              </div>
            </div>

            <div>
              <label htmlFor="lint-source" className="block text-xs text-[#9AA8BE] mb-1">
                Kronos Lua / GSC Script Content
              </label>
              <textarea
                id="lint-source"
                rows={7}
                value={scriptContent}
                onChange={(e) => setScriptContent(e.target.value)}
                className="w-full p-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-[#E6ECF5]"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleLintFix()}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md"
              >
                <Code2 className="w-4 h-4" aria-hidden="true" />
                Run Preflight Lint &amp; Auto-Fix
              </button>
              {lintFixResult && lintFixResult.changesApplied.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setScriptContent(lintFixResult.fixedContent);
                    handleLintFix(scriptFilename, lintFixResult.fixedContent);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-[#166534] hover:bg-[#15803D] text-white rounded-md"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  Apply Auto-Fix to Editor
                </button>
              )}
            </div>

            {lintFixResult && (
              <div className="p-4 rounded-md bg-[#0B0F17] border border-[#222D40] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white">
                    Detected {lintFixResult.beforeFindings.length} issue(s) → After Auto-Fix:{' '}
                    <span className={lintFixResult.cleanAfterFix ? 'text-[#4ADE80]' : 'text-[#F87171]'}>
                      {lintFixResult.afterFindings.length} remaining
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('fixed-script', lintFixResult.fixedContent)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] bg-[#162033] hover:bg-[#202E47] text-white rounded"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    {copiedId === 'fixed-script' ? 'Copied Fixed Script' : 'Copy Fixed Script'}
                  </button>
                </div>

                {lintFixResult.beforeFindings.length > 0 && (
                  <ul className="space-y-1.5 text-xs">
                    {lintFixResult.beforeFindings.map((f, i) => (
                      <li key={i} className="p-2 rounded bg-[#1B1419] border border-[#5B1820] text-[#FCA5A5]">
                        <span className="font-mono font-semibold text-[#F87171]">[{f.ruleId}]</span> {f.message}
                      </li>
                    ))}
                  </ul>
                )}

                {lintFixResult.changesApplied.length > 0 && (
                  <div className="space-y-1 text-xs text-[#4ADE80]">
                    {lintFixResult.changesApplied.map((c, i) => (
                      <div key={i}>✓ {c}</div>
                    ))}
                  </div>
                )}

                <pre className="p-3 rounded bg-[#111723] border border-[#1E283A] text-[11px] font-mono text-[#CBD5E1] overflow-x-auto max-h-56">
                  {lintFixResult.fixedContent}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* ================= TOOL 5: HAVOK & CAST CONTRACT VALIDATOR ================= */}
        {activeTool === 'havok-cast' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[#9AA8BE]">
                Validates BO7 Cast geometry &amp; Havok collision descriptors against finite-float (NaN/Inf), bone hierarchy, FlatBuffers <code className="font-mono text-[#E6ECF5]">f3_flag == 1</code>, and <code className="font-mono text-[#E6ECF5]">zm_sat_scarab</code> collision tile rules.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setHavokInput(SAMPLE_VALID_HAVOK);
                    handleValidateHavok(SAMPLE_VALID_HAVOK);
                  }}
                  className="px-3 py-1.5 min-h-[36px] text-xs bg-[#172133] hover:bg-[#22304A] text-[#E6ECF5] border border-[#26344C] rounded-md"
                >
                  Load Valid Firefly Collision
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHavokInput(SAMPLE_BROKEN_HAVOK);
                    handleValidateHavok(SAMPLE_BROKEN_HAVOK);
                  }}
                  className="px-3 py-1.5 min-h-[36px] text-xs bg-[#2A1419] hover:bg-[#3B1B22] text-[#FCA5A5] border border-[#7F1D1D] rounded-md"
                >
                  Load Broken Scarab + NaN Sample
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="havok-json-input" className="block text-xs text-[#9AA8BE] mb-1">
                Cast / Havok Asset Descriptor JSON
              </label>
              <textarea
                id="havok-json-input"
                rows={8}
                value={havokInput}
                onChange={(e) => setHavokInput(e.target.value)}
                className="w-full p-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-[#E6ECF5]"
              />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => handleValidateHavok()}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              Validate Havok &amp; Cast Contracts
            </button>

            {havokReport && (
              <div className="p-4 rounded-md bg-[#0B0F17] border border-[#222D40] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className={`text-sm font-semibold ${havokReport.passed ? 'text-[#4ADE80]' : 'text-[#F87171]'}`}>
                    {havokReport.passed
                      ? `CONTRACTS PASSED (${havokReport.passCount} checks OK)`
                      : `FAILED — ${havokReport.errorCount} Contract Violation(s)`}
                  </div>
                  <span className="font-mono text-xs text-[#8C9AB0]">
                    {havokReport.checkedAssetName} · {havokReport.hostMap}
                  </span>
                </div>
                <div className="space-y-2">
                  {havokReport.findings.map((f) => (
                    <div
                      key={`${f.id}-${f.message}`}
                      className={`p-2.5 rounded border text-xs ${
                        f.severity === 'error'
                          ? 'bg-[#251217] border-[#7F1D1D] text-[#FCA5A5]'
                          : f.severity === 'warning'
                            ? 'bg-[#251E10] border-[#854D0E] text-[#FDE68A]'
                            : 'bg-[#0D1E17] border-[#1E563B] text-[#86EFAC]'
                      }`}
                    >
                      <div className="font-mono text-[11px] font-semibold">
                        [{f.id}] {f.contract}
                      </div>
                      <div className="mt-0.5 text-[#E6ECF5]">{f.message}</div>
                      <div className="mt-0.5 text-[11px] opacity-85">Fix: {f.fix}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TOOL 6: STOCK-SAFE BACKUP & ROLLBACK ================= */}
        {activeTool === 'backup-rollback' && (
          <div className="space-y-4">
            <p className="text-xs text-[#9AA8BE]">
              Generates a Windows snapshot &amp; 1-click <code className="font-mono text-[#E6ECF5]">ROLLBACK.bat</code> script for your BO7 PC. Reads stock <code className="font-mono text-[#E6ECF5]">zm_sat_*.ff</code> files strictly read-only for SHA-256 verification and backs up your custom mods &amp; staged zones before any test run.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="bk-root" className="block text-xs text-[#9AA8BE] mb-1">
                  BO7 Kronos PC Folder
                </label>
                <input
                  id="bk-root"
                  type="text"
                  value={backupRoot}
                  onChange={(e) => setBackupRoot(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-white"
                />
              </div>
              <div>
                <label htmlFor="bk-mod" className="block text-xs text-[#9AA8BE] mb-1">
                  Mod Folder to Snapshot
                </label>
                <input
                  id="bk-mod"
                  type="text"
                  value={backupModName}
                  onChange={(e) => setBackupModName(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono bg-[#0B0F17] border border-[#222D40] rounded-md text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 text-xs text-[#CBD5E1]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeChecksum}
                  onChange={(e) => setIncludeChecksum(e.target.checked)}
                  className="accent-[#DC2626]"
                />
                Record read-only SHA-256 checksums of stock BO7 zones
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cleanCompiled}
                  onChange={(e) => setCleanCompiled(e.target.checked)}
                  className="accent-[#DC2626]"
                />
                Move stale scripts\compiled\ into backup (prevents Kronos error -2)
              </label>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleGenerateBackup}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md"
            >
              <HardDrive className="w-4 h-4" aria-hidden="true" />
              Generate Stock-Safe Backup &amp; Rollback .bat
            </button>

            {backupResult && (
              <div className="p-4 rounded-md bg-[#0B0F17] border border-[#222D40] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs text-[#4ADE80]">{backupResult.filename}</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => copyText('bk-bat', backupResult.batContent)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#172133] hover:bg-[#22304A] text-white rounded"
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      {copiedId === 'bk-bat' ? 'Copied .bat' : 'Copy Script'}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadTextFile(backupResult.filename, backupResult.batContent)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#1B263B] hover:bg-[#253550] text-white border border-[#2E3F5E] rounded"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Download .bat
                    </button>
                  </div>
                </div>
                <pre className="p-3 rounded bg-[#111723] border border-[#1E283A] text-[11px] font-mono text-[#CBD5E1] overflow-x-auto max-h-60">
                  {backupResult.batContent}
                </pre>
              </div>
            )}

            {/* PC CLI Bundle Reference */}
            <div className="p-3.5 rounded-md bg-[#0E1420] border border-[#1E283A] text-xs text-[#9AA8BE] space-y-1.5">
              <div className="font-semibold text-white">
                Bundled PC Python 3 &amp; Windows CLI Tools (included in Dispatch &amp; Download ZIP)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-[11px] text-[#CBD5E1]">
                <div>• scripts/bw_bo7_upgrade_all_tools.py (+ .bat)</div>
                <div>• scripts/bw_bo7_zone_builder.py (+ .bat)</div>
                <div>• scripts/bw_bo7_preflight_check.py (+ .bat)</div>
                <div>• scripts/apply_blackwing_verified_fixes.py (+ .bat)</div>
                <div>• compiler_tools/patches/blackwing_verified_fixes.patch</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
