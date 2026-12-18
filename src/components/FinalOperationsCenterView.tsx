import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Bot,
  CheckCircle2,
  Cloud,
  Compass,
  Download,
  FolderSearch,
  Image as ImageIcon,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Server,
  ShieldCheck,
  Smartphone,
  Target,
  Upload,
} from 'lucide-react';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';
import {
  clearExpiredDriveToken,
  getCachedDriveToken,
  signInWithGoogleDrive,
} from '../services/googleDriveAuth';

type OpsSubTab = 'specops' | 'menus' | 'readiness' | 'roster' | 'hosting' | 'audit';

interface SpecOpsMission {
  missionId: string;
  title: string;
  category: 'mission' | 'survival' | 'custom_map';
  sourceInspiration: string;
  mapId: string;
  coopSupport: string;
  weaponsSupported: string[];
  assignedAgents: string[];
  blockers: string[];
  readiness: {
    development: { status: string; progressPct: number };
    compilation: { status: string; progressPct: number };
    offline_verification: { status: string; progressPct: number };
    installation: { status: string };
    live_gameplay_verified: { verified: boolean; verifiedBy: string | null };
    playableInGame: boolean;
  };
}

interface SpecOpsSystem {
  id: string;
  label: string;
  area: string;
  status: string;
  progressPct: number;
  notes: string;
}

interface MenuDesignSlot {
  slotId: string;
  slotNumber: number;
  title: string;
  targetScreen: string;
  description: string;
  driveFileId: string | null;
  driveFileName: string | null;
  assetUrl: string | null;
  implementationStatus: string;
  implementationProgressPct: number;
  assignedAgents: string[];
  checklist: Array<{ id: string; label: string; done: boolean }>;
  designNotes: string;
}

interface DriveSearchFile {
  id: string;
  name: string;
  mimeType?: string;
  size?: string;
  webViewLink?: string;
}

interface FutureModeItem {
  modeId: string;
  name: string;
  phase: string;
  status: string;
  progressPct: number;
  engineDependencies: string[];
  blockers: string[];
  notes: string;
}

interface ReadinessRow {
  id: string;
  name: string;
  mode: string;
  developmentPct: number;
  compilationStatus: string;
  offlineVerificationStatus: string;
  installationStatus: string;
  liveGameplayVerified: boolean;
  playableInGame: boolean;
  blockers: string[];
}

export const FinalOperationsCenterView: React.FC = () => {
  const [subTab, setSubTab] = useState<OpsSubTab>('specops');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // State slices
  const [specOps, setSpecOps] = useState<{ missions: SpecOpsMission[]; systems: SpecOpsSystem[]; summary?: any } | null>(null);
  const [menuDesigns, setMenuDesigns] = useState<{ designs: MenuDesignSlot[]; summary?: any } | null>(null);
  const [readiness, setReadiness] = useState<{ rows: ReadinessRow[]; hardInvariant?: string; totalTracked?: number; livePlayableCount?: number } | null>(null);
  const [futureModes, setFutureModes] = useState<{ modes: FutureModeItem[]; summary?: any } | null>(null);
  const [roster, setRoster] = useState<any>(null);
  const [chatgptVerify, setChatgptVerify] = useState<any>(null);
  const [pcVerify, setPcVerify] = useState<any>(null);
  const [ownerNotifs, setOwnerNotifs] = useState<any>(null);
  const [indHost, setIndHost] = useState<any>(null);
  const [audit, setAudit] = useState<any>(null);

  // Forms
  const [newMissionTitle, setNewMissionTitle] = useState('');
  const [newMissionMapId, setNewMissionMapId] = useState('');
  const [newMissionCategory, setNewMissionCategory] = useState<'mission' | 'survival' | 'custom_map'>('mission');

  const [driveToken, setDriveToken] = useState<string | null>(() => getCachedDriveToken());
  const [driveQuery, setDriveQuery] = useState('Blackwing');
  const [driveResults, setDriveResults] = useState<DriveSearchFile[]>([]);
  const [searchingDrive, setSearchingDrive] = useState(false);
  const [importingSlot, setImportingSlot] = useState<string | null>(null);
  const [selectedSlotForDrive, setSelectedSlotForDrive] = useState<string>('menu_1_main_title');

  const [newAgentId, setNewAgentId] = useState('');
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentModel, setNewAgentModel] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [soR, mdR, rdR, fmR, rosR, cgR, pcR, onR, ihR, auR] = await Promise.all([
        station2Fetch('/api/command-center/spec-ops').then((r) => (r.ok ? r.json() : null)),
        station2Fetch('/api/command-center/menu-designs').then((r) => (r.ok ? r.json() : null)),
        station2Fetch('/api/command-center/readiness-dashboard').then((r) => (r.ok ? r.json() : null)),
        station2Fetch('/api/command-center/future-modes').then((r) => (r.ok ? r.json() : null)),
        station2Fetch('/api/ai-mesh/agents/roster').then((r) => (r.ok ? r.json() : null)),
        station2Fetch('/api/command-center/chatgpt/verification').then((r) => (r.ok ? r.json() : null)),
        station2Fetch('/api/command-center/pc/verification').then((r) => (r.ok ? r.json() : null)),
        station2Fetch('/api/command-center/owner-notifications').then((r) => (r.ok ? r.json() : null)),
        station2Fetch('/api/command-center/independent-host/status').then((r) => (r.ok ? r.json() : null)),
        station2Fetch('/api/command-center/integration-audit').then((r) => (r.ok ? r.json() : null)),
      ]);
      if (soR) setSpecOps(soR);
      if (mdR) setMenuDesigns(mdR);
      if (rdR) setReadiness(rdR);
      if (fmR) setFutureModes(fmR);
      if (rosR) setRoster(rosR);
      if (cgR) setChatgptVerify(cgR);
      if (pcR) setPcVerify(pcR);
      if (onR) setOwnerNotifs(onR);
      if (ihR) setIndHost(ihR);
      if (auR) setAudit(auR);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleAddMission(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    if (!newMissionTitle.trim() || !newMissionMapId.trim()) return;
    setBusyAction('add-mission');
    try {
      const res = await station2Fetch('/api/command-center/spec-ops/missions', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: newMissionTitle.trim(),
          mapId: newMissionMapId.trim(),
          category: newMissionCategory,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Sign in as Owner or approved Editor to add missions.');
      } else {
        setSpecOps(data.specOps);
        setNewMissionTitle('');
        setNewMissionMapId('');
        setNotice(`Added Special Ops entry: ${data.mission.title}`);
        void loadAll();
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConnectDriveAndSearch() {
    setErrorMsg(null);
    setNotice(null);
    setSearchingDrive(true);
    try {
      let token = driveToken || getCachedDriveToken();
      if (!token) {
        const authRes = await signInWithGoogleDrive();
        token = authRes.accessToken;
        setDriveToken(token);
      }
      const res = await station2Fetch('/api/command-center/menu-designs/drive-search', {
        method: 'POST',
        headers: getStation2AuthHeaders({
          'Content-Type': 'application/json',
          'x-google-drive-token': token,
        }),
        body: JSON.stringify({ query: driveQuery }),
      });
      const data = await res.json();
      if (res.status === 401) {
        clearExpiredDriveToken();
        setDriveToken(null);
        setErrorMsg(data.error ?? 'Google Drive session expired — click Search Google Drive again to reconnect.');
      } else if (!res.ok) {
        setErrorMsg(data.error ?? 'Google Drive search failed.');
      } else {
        setDriveResults(data.files ?? []);
        setNotice(`Found ${(data.files ?? []).length} image(s) in Google Drive matching "${driveQuery || 'all images'}".`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Drive sign-in was cancelled or blocked.');
    } finally {
      setSearchingDrive(false);
    }
  }

  async function handleImportFromDrive(file: DriveSearchFile, slotId: string) {
    const token = driveToken || getCachedDriveToken();
    if (!token) {
      setErrorMsg('Connect Google Drive first.');
      return;
    }
    setImportingSlot(slotId);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/command-center/menu-designs/import-from-drive', {
        method: 'POST',
        headers: getStation2AuthHeaders({
          'Content-Type': 'application/json',
          'x-google-drive-token': token,
        }),
        body: JSON.stringify({
          slotId,
          driveFileId: file.id,
          fileName: file.name,
          webViewLink: file.webViewLink ?? null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Failed importing image from Drive.');
      } else {
        setMenuDesigns(data.menuDesigns);
        setNotice(`Imported "${file.name}" into ${slotId} — now accessible to Muse, Kilo, Codex, ChatGPT & all T3 agents.`);
      }
    } finally {
      setImportingSlot(null);
    }
  }

  async function handleLocalFileImport(slotId: string, file: File) {
    setImportingSlot(slotId);
    setErrorMsg(null);
    setNotice(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed reading image file.'));
        reader.readAsDataURL(file);
      });
      const res = await station2Fetch('/api/command-center/menu-designs/import-from-drive', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          slotId,
          fileName: file.name,
          mimeType: file.type || 'image/png',
          imageBase64: dataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Could not import image.');
      } else {
        setMenuDesigns(data.menuDesigns);
        setNotice(`Imported "${file.name}" into ${slotId} and published to agent manifest.`);
      }
    } finally {
      setImportingSlot(null);
    }
  }

  async function handleToggleMenuCheck(slotId: string, checkId: string) {
    const res = await station2Fetch(`/api/command-center/menu-designs/${encodeURIComponent(slotId)}`, {
      method: 'PATCH',
      headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ toggleChecklistId: checkId }),
    });
    if (res.ok) {
      void loadAll();
    } else {
      const data = await res.json().catch(() => ({}));
      setErrorMsg(data.error ?? 'Sign in to update checklist.');
    }
  }

  async function handleDiscoverAgent(e: React.FormEvent) {
    e.preventDefault();
    if (!newAgentId.trim()) return;
    setBusyAction('discover-agent');
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/ai-mesh/agents/discover', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          id: newAgentId.trim(),
          name: newAgentName.trim() || newAgentId.trim(),
          model: newAgentModel.trim() || 't3-dynamic',
          vendor: 'T3 Authenticated Collective',
          protocol: 'bridge-poller',
          authenticated: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Failed registering dynamic T3 agent.');
      } else {
        setNewAgentId('');
        setNewAgentName('');
        setNewAgentModel('');
        setNotice(`Dynamically registered ${data.agent.name} (${data.agent.id}) without code changes.`);
        void loadAll();
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunRecovery() {
    setBusyAction('recovery');
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/command-center/recovery/run', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ maxLockAgeMinutes: 30 }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Sign in to run automatic recovery.');
      } else {
        setNotice(data.recovery?.summary ?? 'Automatic recovery completed.');
        void loadAll();
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAckOwnerNotif(id: string) {
    const res = await station2Fetch(`/api/command-center/owner-notifications/${encodeURIComponent(id)}/ack`, {
      method: 'POST',
      headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
    });
    if (res.ok) {
      const data = await res.json();
      setOwnerNotifs(data.feed);
    }
  }

  async function handleFinalHandoffDispatch() {
    setBusyAction('final-handoff');
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/command-center/handoff/final-dispatch', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          note: 'Independent Station 2 self-hosting kit, Special Ops, Menu Designs, Dynamic T3 Roster & Audit ready.',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Sign in to dispatch handoff to Muse, Kilo & ChatGPT.');
      } else {
        setNotice(
          `Complete independent handoff dispatched to ${(data.dispatchedTo ?? []).join(', ')} (${data.packetsCount} Nexus packets + AI Mesh review).`,
        );
        void loadAll();
      }
    } finally {
      setBusyAction(null);
    }
  }

  const tabs: Array<{ id: OpsSubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'specops', label: 'Special Ops', icon: Target },
    { id: 'menus', label: 'Menu Designs (5)', icon: ImageIcon },
    { id: 'readiness', label: 'Readiness & 12 Modes', icon: Compass },
    { id: 'roster', label: 'T3 Roster & Recovery', icon: Bot },
    { id: 'hosting', label: 'Independent PC Host & Mobile', icon: Server },
    { id: 'audit', label: 'Final Audit & Handoff', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)]">
              Blackwing Final Operations &amp; Independent Self-Hosting Center
            </h2>
            <p className="text-xs text-[var(--bw-muted)] mt-0.5">
              Special Ops, 5 Google Drive Menu Designs, Dynamic T3 Roster, 5-Stage Game Readiness, 12 Future Modes, Windows PC Independent Hosting &amp; Final Integration Audit ($0 spend, Rule 001).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh All
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[var(--bw-border)] pt-3">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'border-red-500/60 bg-red-600/15 text-red-600 dark:text-red-300'
                    : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: SPECIAL OPS COMMAND CENTER */}
      {subTab === 'specops' && specOps && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] p-3.5">
              <div className="text-[11px] text-[var(--bw-muted)]">Missions &amp; Survival</div>
              <div className="mt-1 font-mono text-xl font-bold text-[var(--bw-text)]">{specOps.summary?.totalMissions ?? 0}</div>
            </div>
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] p-3.5">
              <div className="text-[11px] text-[var(--bw-muted)]">Systems Avg Progress</div>
              <div className="mt-1 font-mono text-xl font-bold text-sky-600 dark:text-sky-300">
                {specOps.summary?.avgSystemProgressPct ?? 0}%
              </div>
            </div>
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] p-3.5">
              <div className="text-[11px] text-[var(--bw-muted)]">Live BO7 Verified Playable</div>
              <div className="mt-1 font-mono text-xl font-bold text-amber-600 dark:text-amber-300">
                {specOps.summary?.livePlayableCount ?? 0}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] p-3.5">
              <div className="text-[11px] text-[var(--bw-muted)]">Playability Policy</div>
              <div className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                Live In-Game Proof Required
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
              <h3 className="text-sm font-bold text-[var(--bw-text)]">Special Ops Systems (Survival, Co-Op, Progression &amp; Weapons)</h3>
              <div className="space-y-2.5">
                {specOps.systems.map((sys) => (
                  <div key={sys.id} className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--bw-text)]">{sys.label}</span>
                      <span className="font-mono text-[11px] text-sky-600 dark:text-sky-300">{sys.progressPct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-sm bg-black/20 overflow-hidden">
                      <div className="h-full bg-sky-500" style={{ width: `${sys.progressPct}%` }} />
                    </div>
                    <p className="text-[11px] text-[var(--bw-muted)]">{sys.notes}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
              <h3 className="text-sm font-bold text-[var(--bw-text)]">Special Ops Missions, Survival &amp; Custom Maps</h3>
              <form onSubmit={handleAddMission} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  value={newMissionTitle}
                  onChange={(e) => setNewMissionTitle(e.target.value)}
                  placeholder="Mission / Survival title"
                  className="sm:col-span-2 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
                />
                <input
                  value={newMissionMapId}
                  onChange={(e) => setNewMissionMapId(e.target.value)}
                  placeholder="map_id"
                  className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
                />
                <select
                  value={newMissionCategory}
                  onChange={(e) => setNewMissionCategory(e.target.value as any)}
                  className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2 py-1.5 text-xs text-[var(--bw-text)]"
                >
                  <option value="mission">Mission</option>
                  <option value="survival">Survival</option>
                  <option value="custom_map">Custom Map</option>
                </select>
                <button
                  type="submit"
                  disabled={busyAction === 'add-mission'}
                  className="sm:col-span-4 inline-flex items-center justify-center gap-1.5 rounded-md bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Register Special Ops Mission / Custom Map
                </button>
              </form>

              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {specOps.missions.map((m) => (
                  <div key={m.missionId} className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[var(--bw-text)]">{m.title}</span>
                      <span className="font-mono text-[10px] uppercase text-amber-600 dark:text-amber-300">
                        {m.category.replace('_', ' ')} · {m.readiness.playableInGame ? 'LIVE PLAYABLE' : 'NOT LIVE VERIFIED'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--bw-muted)]">
                      Co-Op: {m.coopSupport.replace(/_/g, ' ')} · Weapons: {m.weaponsSupported.join(', ')}
                    </div>
                    <div className="grid grid-cols-5 gap-1 font-mono text-[10px] text-center">
                      <div className="rounded border border-[var(--bw-border)] px-1 py-0.5">Dev {m.readiness.development.progressPct}%</div>
                      <div className="rounded border border-[var(--bw-border)] px-1 py-0.5">Comp {m.readiness.compilation.progressPct}%</div>
                      <div className="rounded border border-[var(--bw-border)] px-1 py-0.5">Offline {m.readiness.offline_verification.progressPct}%</div>
                      <div className="rounded border border-[var(--bw-border)] px-1 py-0.5">{m.readiness.installation.status === 'installed' ? 'Installed' : 'Not Inst.'}</div>
                      <div className="rounded border border-[var(--bw-border)] px-1 py-0.5">{m.readiness.live_gameplay_verified.verified ? 'Live OK' : 'Awaiting Live'}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MENU DESIGN CENTER (5 GOOGLE DRIVE REFERENCE IMAGES) */}
      {subTab === 'menus' && menuDesigns && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--bw-text)]">
                  Import the 5 Approved Blackwing Menu Reference Images from Google Drive
                </h3>
                <p className="text-xs text-[var(--bw-muted)]">
                  Imported images are hosted at <code className="font-mono text-[11px]">/api/command-center/menu-designs</code> so Muse, Kilo, Codex, Claude, ChatGPT &amp; all T3 agents can inspect exact reference layouts.
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-sky-600 dark:text-sky-300">
                {menuDesigns.summary?.importedFromDriveCount ?? 0} / 5 Imported
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                value={driveQuery}
                onChange={(e) => setDriveQuery(e.target.value)}
                placeholder="Search Drive images (e.g. Blackwing or Menu)"
                className="flex-1 min-w-[200px] rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs text-[var(--bw-text)]"
              />
              <select
                value={selectedSlotForDrive}
                onChange={(e) => setSelectedSlotForDrive(e.target.value)}
                className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
              >
                {menuDesigns.designs.map((d) => (
                  <option key={d.slotId} value={d.slotId}>
                    Target: #{d.slotNumber} {d.title.slice(0, 32)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={searchingDrive}
                onClick={() => void handleConnectDriveAndSearch()}
                className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 hover:bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                <FolderSearch className="h-3.5 w-3.5" />
                {searchingDrive ? 'Searching Drive...' : driveToken ? 'Search Google Drive' : 'Sign in & Search Google Drive'}
              </button>
            </div>

            {driveResults.length > 0 && (
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-2">
                <div className="text-[11px] font-semibold text-[var(--bw-muted)]">
                  Google Drive Images Found — Click Import to assign to selected slot ({selectedSlotForDrive})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                  {driveResults.map((f) => (
                    <div key={f.id} className="flex items-center justify-between gap-2 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-2 text-xs">
                      <span className="truncate font-medium text-[var(--bw-text)]">{f.name}</span>
                      <button
                        type="button"
                        disabled={importingSlot !== null}
                        onClick={() => void handleImportFromDrive(f, selectedSlotForDrive)}
                        className="rounded bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-white shrink-0"
                      >
                        Import
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {menuDesigns.designs.map((slot) => (
              <div key={slot.slotId} className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[10px] uppercase text-red-500 font-semibold">
                      Approved Design #{slot.slotNumber} · {slot.implementationStatus.replace(/_/g, ' ')}
                    </div>
                    <h4 className="text-sm font-bold text-[var(--bw-text)]">{slot.title}</h4>
                    <p className="text-[11px] text-[var(--bw-muted)]">{slot.targetScreen}</p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1 text-[11px] font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] shrink-0">
                    <Upload className="h-3 w-3" />
                    Upload File
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleLocalFileImport(slot.slotId, file);
                      }}
                    />
                  </label>
                </div>

                {slot.assetUrl ? (
                  <div className="rounded-lg border border-emerald-500/30 bg-black/30 overflow-hidden">
                    <img
                      src={slot.assetUrl}
                      alt={slot.title}
                      className="w-full max-h-44 object-contain bg-black"
                    />
                    <div className="px-2.5 py-1.5 text-[10px] font-mono text-emerald-400 flex items-center justify-between gap-2">
                      <span className="truncate">{slot.driveFileName}</span>
                      <span>Agent URL Ready</span>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-5 text-center text-xs text-[var(--bw-muted)]">
                    Awaiting reference image import from Google Drive or file upload.
                  </div>
                )}

                <div className="space-y-1">
                  {slot.checklist.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => void handleToggleMenuCheck(slot.slotId, c.id)}
                      className="w-full flex items-center gap-2 text-left text-xs text-[var(--bw-text)] hover:text-sky-400"
                    >
                      <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${c.done ? 'text-emerald-500' : 'text-[var(--bw-muted)] opacity-40'}`} />
                      <span className={c.done ? 'line-through opacity-75' : ''}>{c.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: GAME READINESS DASHBOARD + 12 FUTURE GAME MODES */}
      {subTab === 'readiness' && (
        <div className="space-y-4">
          {readiness && (
            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[var(--bw-text)]">
                    5-Stage Game Readiness Dashboard ({readiness.totalTracked} Tracked · {readiness.livePlayableCount} Live Playable)
                  </h3>
                  <p className="text-[11px] text-amber-600 dark:text-amber-300 font-medium">
                    {readiness.hardInvariant}
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--bw-border)] text-[11px] text-[var(--bw-muted)]">
                      <th className="py-2 pr-3">Map / Mission</th>
                      <th className="py-2 pr-3">Mode</th>
                      <th className="py-2 pr-3">1. Dev</th>
                      <th className="py-2 pr-3">2. Compile</th>
                      <th className="py-2 pr-3">3. Offline Verify</th>
                      <th className="py-2 pr-3">4. Install</th>
                      <th className="py-2">5. Live Gameplay</th>
                    </tr>
                  </thead>
                  <tbody>
                    {readiness.rows.map((r) => (
                      <tr key={`${r.mode}-${r.id}`} className="border-b border-[var(--bw-border)]/50">
                        <td className="py-2 pr-3 font-semibold text-[var(--bw-text)]">{r.name}</td>
                        <td className="py-2 pr-3 text-[var(--bw-muted)]">{r.mode}</td>
                        <td className="py-2 pr-3 font-mono">{r.developmentPct}%</td>
                        <td className="py-2 pr-3 font-mono text-[11px]">{r.compilationStatus}</td>
                        <td className="py-2 pr-3 font-mono text-[11px]">{r.offlineVerificationStatus}</td>
                        <td className="py-2 pr-3 font-mono text-[11px]">{r.installationStatus}</td>
                        <td className="py-2 font-mono text-[11px]">
                          <span className={r.playableInGame ? 'text-emerald-500 font-bold' : 'text-amber-500'}>
                            {r.playableInGame ? 'VERIFIED PLAYABLE' : 'UNVERIFIED'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {futureModes && (
            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[var(--bw-text)]">
                  Future Game Modes Roadmap ({futureModes.modes.length} Modes)
                </h3>
                <span className="font-mono text-xs text-sky-600 dark:text-sky-300">
                  Avg {futureModes.summary?.avgProgressPct ?? 0}%
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {futureModes.modes.map((m) => (
                  <div key={m.modeId} className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--bw-text)]">{m.name}</span>
                      <span className="font-mono text-[11px] text-sky-600 dark:text-sky-300">{m.progressPct}%</span>
                    </div>
                    <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                      {m.phase} · {m.status}
                    </div>
                    <p className="text-[11px] text-[var(--bw-muted)] leading-snug">{m.notes}</p>
                    <div className="text-[10px] text-amber-600 dark:text-amber-300">
                      Deps: {m.engineDependencies.join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: DYNAMIC T3 ROSTER, CHATGPT/PC VERIFICATION, OWNER ALERTS & RECOVERY */}
      {subTab === 'roster' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Dynamic T3 Auto-Discovery */}
            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--bw-text)]">Dynamic AI Roster (Unlimited T3 Agents)</h3>
                <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                  {roster?.totalAgents ?? 0} Total ({roster?.dynamicDiscoveredCount ?? 0} Dynamic)
                </span>
              </div>
              <p className="text-[11px] text-[var(--bw-muted)]">
                Newly authenticated T3 agents are automatically discovered on heartbeat or registered below without code changes. Ollama remains excluded.
              </p>
              <form onSubmit={handleDiscoverAgent} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  value={newAgentId}
                  onChange={(e) => setNewAgentId(e.target.value)}
                  placeholder="agent-id (e.g. t3-codex-31)"
                  className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
                />
                <input
                  value={newAgentName}
                  onChange={(e) => setNewAgentName(e.target.value)}
                  placeholder="Display Name"
                  className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
                />
                <input
                  value={newAgentModel}
                  onChange={(e) => setNewAgentModel(e.target.value)}
                  placeholder="Model (e.g. o3-pro)"
                  className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
                />
                <button
                  type="submit"
                  disabled={busyAction === 'discover-agent'}
                  className="sm:col-span-3 rounded-md bg-sky-600 hover:bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Register / Auto-Discover Authenticated T3 Agent
                </button>
              </form>

              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--bw-text)]">Automatic Recovery (Locks, Tasks &amp; Services)</span>
                  <button
                    type="button"
                    disabled={busyAction === 'recovery'}
                    onClick={() => void handleRunRecovery()}
                    className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Run Recovery Now
                  </button>
                </div>
                <p className="text-[11px] text-[var(--bw-muted)]">
                  Releases stale file locks, recovers interrupted tasks with checkpoints intact, and never interrupts live linker compilation.
                </p>
              </div>
            </div>

            {/* ChatGPT & Remote PC Honest Verification */}
            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-[var(--bw-text)]">Honest Connectivity Verification (ChatGPT &amp; Windows PC)</h3>
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1">
                <div className="font-semibold text-[var(--bw-text)]">
                  ChatGPT Two-Way Channel: <span className="font-mono uppercase text-amber-600 dark:text-amber-300">{chatgptVerify?.chatgptAgentStatus ?? 'checking'}</span>
                </div>
                <div className="text-[11px] text-[var(--bw-muted)]">
                  Active Scoped Tokens: {chatgptVerify?.activeScopedTokensCount ?? 0} · Recorded Two-Way Exchanges: {chatgptVerify?.twoWayExchangesRecorded ?? 0} · Disconnected Agents Accurately Shown: {chatgptVerify?.disconnectedAgentsCount ?? 0}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1">
                <div className="font-semibold text-[var(--bw-text)]">
                  Windows PC Bridge:{' '}
                  <span className={`font-mono uppercase ${pcVerify?.connected ? 'text-emerald-500' : 'text-amber-500'}`}>
                    {pcVerify?.connected ? `ONLINE (${pcVerify.bridgeHost})` : 'OFFLINE / DISCONNECTED'}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--bw-muted)]">{pcVerify?.honestNote}</div>
              </div>

              {/* High-Signal Owner Notifications (4 Triggers Only) */}
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--bw-text)] inline-flex items-center gap-1.5">
                    <Bell className="h-3.5 w-3.5 text-amber-500" />
                    High-Signal Owner Notifications (4 Triggers Only)
                  </span>
                  <span className="font-mono text-[10px] text-[var(--bw-muted)]">
                    Suppressed noise: {ownerNotifs?.suppressedRoutineNotificationCount ?? 0}
                  </span>
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {(ownerNotifs?.notifications ?? []).slice(0, 5).map((n: any) => (
                    <div key={n.id} className="flex items-start justify-between gap-2 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[11px] text-[var(--bw-text)]">{n.title}</div>
                        <div className="text-[10px] text-[var(--bw-muted)]">{n.category.replace(/_/g, ' ')}</div>
                      </div>
                      {!n.acknowledged && (
                        <button
                          type="button"
                          onClick={() => void handleAckOwnerNotif(n.id)}
                          className="rounded border border-[var(--bw-border)] px-2 py-0.5 text-[10px] font-semibold hover:bg-[var(--bw-surface-hover)] shrink-0"
                        >
                          Ack
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: INDEPENDENT WINDOWS PC HOSTING & MOBILE APK / IPHONE PWA */}
      {subTab === 'hosting' && indHost && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--bw-text)]">
                  Independent Self-Hosting Comparison ($0 Spend — No Manual Publish Required)
                </h3>
                <p className="text-xs text-[var(--bw-muted)]">
                  Fallback preserved untouched: <code className="font-mono">{indHost.aiStudioFallbackPreserved}</code> · Same Firebase Auth &amp; Firestore DB preserved.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href="/api/command-center/independent-host/bundle.zip"
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Windows Independent Host Kit (.zip)
                </a>
                <a
                  href="/api/mobile/android-apk-project.zip"
                  className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Android APK Kit (.zip)
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(indHost.hostingComparison ?? []).map((opt: any) => (
                <div key={opt.id} className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--bw-text)]">{opt.name}</span>
                    <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                      ${opt.monthlyCostUsd}/mo
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--bw-muted)] leading-snug">{opt.summary}</p>
                  <div className="font-mono text-[10px] text-[var(--bw-muted)]">
                    Manual Publish: {opt.manualPublishRequired ? 'Yes' : 'Eliminated'} · Open Ports: {opt.openRouterPortsRequired ? 'Yes' : 'Zero'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2 text-xs">
              <div className="font-bold text-[var(--bw-text)] flex items-center gap-1.5">
                <Cloud className="h-4 w-4 text-sky-500" />
                Verified Independent Hosting &amp; CI/CD Artifacts
              </div>
              <div className="grid grid-cols-1 gap-1 font-mono text-[11px]">
                {Object.entries(indHost.artifactsReady ?? {}).map(([k, ok]) => (
                  <div key={k} className="flex items-center justify-between">
                    <span className="text-[var(--bw-muted)]">{k}</span>
                    <span className={ok ? 'text-emerald-500 font-semibold' : 'text-amber-500'}>
                      {ok ? 'READY' : 'MISSING'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-2 text-xs">
              <div className="font-bold text-[var(--bw-text)] flex items-center gap-1.5">
                <Smartphone className="h-4 w-4 text-red-500" />
                Mobile App (Android APK CI + iPhone Safari PWA)
              </div>
              <p className="text-[11px] text-[var(--bw-muted)]">
                <strong>Android APK ($0):</strong> Push to GitHub and run <code className="font-mono">Build Blackwing Station 2 Android APK</code> in GitHub Actions, or download the APK Kit ZIP above.
              </p>
              <p className="text-[11px] text-[var(--bw-muted)]">
                <strong>iPhone PWA ($0):</strong> Open your Station 2 HTTPS URL in <strong>Safari</strong> → tap <strong>Share</strong> → <strong>Add to Home Screen</strong>. Includes 180×180 PNG Apple Touch Icon, standalone mode, auto-update detection &amp; preserved Google login sessions.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: FINAL INTEGRATION AUDIT & COMPLETE HANDOFF */}
      {subTab === 'audit' && audit && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--bw-text)]">
                  Final Integration Audit ({audit.verifiedCount}/{audit.totalChecks} Verified Ready)
                </h3>
                <p className="text-xs text-[var(--bw-muted)]">
                  Honest real-time check of auth boundaries, PC bridge, ChatGPT, Google Drive menu imports, Android APK, iPhone PWA &amp; independent self-hosting.
                </p>
              </div>
              <button
                type="button"
                disabled={busyAction === 'final-handoff'}
                onClick={() => void handleFinalHandoffDispatch()}
                className="inline-flex items-center gap-1.5 rounded-md bg-red-600 hover:bg-red-500 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {busyAction === 'final-handoff' ? 'Dispatching...' : 'Send Complete Handoff to Muse, Kilo & ChatGPT'}
              </button>
            </div>

            <div className="space-y-2">
              {(audit.checks ?? []).map((chk: any) => (
                <div
                  key={chk.id}
                  className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                      {chk.status === 'verified' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                      )}
                      <span>{chk.area}</span>
                    </div>
                    <p className="text-[11px] text-[var(--bw-muted)] mt-0.5">{chk.detail}</p>
                  </div>
                  <span className="font-mono text-[10px] uppercase shrink-0 text-[var(--bw-muted)]">
                    {String(chk.status).replace(/_/g, ' ')}
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs space-y-1">
              <div className="font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5" />
                Outstanding Engineering Blockers (Tracked Honestly)
              </div>
              <ul className="list-disc pl-5 text-[11px] text-[var(--bw-muted)] space-y-0.5">
                {(audit.outstandingBlockers ?? []).map((b: string) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
