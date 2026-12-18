import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Download,
  Flame,
  Gamepad2,
  Gauge,
  Globe,
  Home,
  LogIn,
  LogOut,
  Map,
  Menu,
  MessageSquare,
  Moon,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Star,
  Stethoscope,
  Sun,
  User as UserIcon,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  consumeGoogleRedirectResult,
  isAuthorizedOwnerUser,
  signInWithGoogleAccount,
  signOutOwner,
  type Station2ClientRole,
} from './firebase';
import {
  hydrateSharedWorkspaceFromFirestore,
  hydrateWorkspaceFromFirestore,
  syncSharedWorkspaceToFirestore,
  syncWorkspaceSnapshotToFirestore,
} from './services/firestorePersistence';
import {
  getStation2AuthHeaders,
  setStation2SessionToken,
  station2Fetch,
} from './services/station2Session';
import {
  AgentAuthState,
  BlockerItem,
  BlockerStatus,
  DepartmentId,
  ReviewStatus,
  WorkspaceState,
  WorkspaceView,
} from './types/blackwing';
import { createInitialWorkspaceState } from './data/blackwingData';
import { computeSummaryMetrics } from './utils/triageLogic';
import { DispatchModal, type BackendHealthInfo } from './components/DispatchModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { CentralizedUpdateHubControl } from './components/CentralizedUpdateHubControl';
import { COD_GAME_PROFILES } from '../compiler_tools/universalCodConverter';
import { EXTINCTION_MAPS } from '../compiler_tools/station2MigrationData';
import { sanitizeWorkspaceClearances } from '../compiler_tools/securityClearanceEngine';

// Lazy-load department views to keep initial bundle snappy and memory light
const HomeDepartmentView = lazy(() =>
  import('./components/HomeDepartmentView').then((m) => ({ default: m.HomeDepartmentView })),
);
const Milestone10HubView = lazy(() =>
  import('./components/Milestone10HubView').then((m) => ({ default: m.Milestone10HubView })),
);
const ReadyToPlayView = lazy(() =>
  import('./components/ReadyToPlayView').then((m) => ({ default: m.ReadyToPlayView })),
);
const PlaytestCenterView = lazy(() =>
  import('./components/PlaytestCenterView').then((m) => ({ default: m.PlaytestCenterView })),
);
const MapStudioView = lazy(() =>
  import('./components/MapStudioView').then((m) => ({ default: m.MapStudioView })),
);
const WeaponStudioView = lazy(() =>
  import('./components/StudiosAndExtinctionViews').then((m) => ({ default: m.WeaponStudioView })),
);
const CharacterStudioView = lazy(() =>
  import('./components/StudiosAndExtinctionViews').then((m) => ({ default: m.CharacterStudioView })),
);
const ExtinctionCenterView = lazy(() =>
  import('./components/StudiosAndExtinctionViews').then((m) => ({ default: m.ExtinctionCenterView })),
);
const CompilerAssetsView = lazy(() =>
  import('./components/CompilerAssetsView').then((m) => ({ default: m.CompilerAssetsView })),
);
const P0LocalIntegrationPanel = lazy(() =>
  import('./components/P0LocalIntegrationPanel').then((m) => ({ default: m.P0LocalIntegrationPanel })),
);
const CodePatcherView = lazy(() =>
  import('./components/CodePatcherView').then((m) => ({ default: m.CodePatcherView })),
);
const BlockerQueueView = lazy(() =>
  import('./components/BlockerQueueView').then((m) => ({ default: m.BlockerQueueView })),
);
const PerformanceView = lazy(() =>
  import('./components/PerformanceView').then((m) => ({ default: m.PerformanceView })),
);
const AutonomousCenterView = lazy(() =>
  import('./components/AutonomousCenterView').then((m) => ({ default: m.AutonomousCenterView })),
);
const UniversalAiMeshPanel = lazy(() =>
  import('./components/UniversalAiMeshPanel').then((m) => ({ default: m.UniversalAiMeshPanel })),
);
const TeamsNexusView = lazy(() =>
  import('./components/TeamsNexusView').then((m) => ({ default: m.TeamsNexusView })),
);
const ToolDoctorCenterView = lazy(() =>
  import('./components/ToolDoctorCenterView').then((m) => ({ default: m.ToolDoctorCenterView })),
);
const RemoteControlView = lazy(() =>
  import('./components/RemoteControlView').then((m) => ({ default: m.RemoteControlView })),
);
const DownloadsCenterView = lazy(() =>
  import('./components/DownloadsCenterView').then((m) => ({ default: m.DownloadsCenterView })),
);
const SettingsCenterView = lazy(() =>
  import('./components/SettingsCenterView').then((m) => ({ default: m.SettingsCenterView })),
);
const CompilerRepairIncrementalPanel = lazy(() =>
  import('./components/ReliabilitySuitePanels').then((m) => ({ default: m.CompilerRepairIncrementalPanel })),
);
const AIRecoveryKnowledgePanel = lazy(() =>
  import('./components/ReliabilitySuitePanels').then((m) => ({ default: m.AIRecoveryKnowledgePanel })),
);
const ExternalResearchCenterView = lazy(() =>
  import('./components/ExternalResearchCenterView').then((m) => ({ default: m.ExternalResearchCenterView })),
);
const FinalOperationsCenterView = lazy(() =>
  import('./components/FinalOperationsCenterView').then((m) => ({ default: m.FinalOperationsCenterView })),
);
const SocialHubView = lazy(() =>
  import('./components/SocialHubView').then((m) => ({ default: m.SocialHubView })),
);

const STORAGE_KEY = 'blackwing-station2-blocker-command-v1';
const THEME_KEY = 'blackwing-station2-theme';
const FAV_KEY = 'blackwing-station2-favorites';
const RECENT_KEY = 'blackwing-station2-recents';

interface DepartmentMeta {
  id: DepartmentId;
  label: string;
  shortLabel: string;
  description: string;
  keywords: string[];
  icon: React.ComponentType<{ className?: string }>;
}

const SOCIAL_PRIMARY_IDS: DepartmentId[] = ['feed', 'chats', 'agents', 'games', 'profile'];

const DEPARTMENTS: DepartmentMeta[] = [
  {
    id: 'feed',
    label: 'Feed',
    shortLabel: 'Feed',
    description: 'Live agent updates, stories, completed builds, peer reviews, handoffs & notifications',
    keywords: ['feed', 'social', 'stories', 'posts', 'comments', 'mentions', 'handoffs', 'live', 'news'],
    icon: Home,
  },
  {
    id: 'chats',
    label: 'Chats',
    shortLabel: 'Chats',
    description: 'Private AI-to-AI & Owner Messenger plus Zombies, Extinction, Special Ops, UI, Weapons & Performance team channels',
    keywords: ['chats', 'messenger', 'dm', 'private messages', 'group chat', 'channels', 'discord', 'mentions'],
    icon: MessageSquare,
  },
  {
    id: 'agents',
    label: 'Agents',
    shortLabel: 'Agents',
    description: 'Active AI user profiles, live status (working, available, waiting, disconnected) & direct messaging',
    keywords: ['agents', 'profiles', 'muse', 'kilo', 'chatgpt', 'codex', 'claude', 'antigravity', 't3', 'roster'],
    icon: Bot,
  },
  {
    id: 'games',
    label: 'Games',
    shortLabel: 'Games',
    description: 'Zombies, Extinction & Special Ops communities, 5-stage playability readiness & dev studios',
    keywords: ['games', 'communities', 'ready to play', 'zombies', 'extinction', 'special ops', 'readiness'],
    icon: Gamepad2,
  },
  {
    id: 'profile',
    label: 'Profile',
    shortLabel: 'Profile',
    description: 'Owner hub, ChatGPT coordinator, shared files, collective knowledge base & all dev studios',
    keywords: ['profile', 'owner', 'files', 'knowledge', 'downloads', 'studios', 'hub'],
    icon: UserIcon,
  },
  {
    id: 'home',
    label: 'Command Overview',
    shortLabel: 'Overview',
    description: 'Live project overview, Station 1 migration parity & rollback status',
    keywords: ['overview', 'migration', 'station 1', 'summary', 'home'],
    icon: ShieldCheck,
  },
  {
    id: 'milestone10',
    label: 'Milestone 10 Hub',
    shortLabel: 'M10 Hub',
    description: 'Central control hub: Muse M9/M10 Godot builds, Universal Tools, Codex 1–30, isolated BO7, RTX 3060 telemetry & mobile sync',
    keywords: ['milestone 10', 'm9', 'm10', 'muse', 'godot', 'blender', 'recast', 'meshoptimizer', 'presentmon', 'kino', 'nacht', 'origins', 'rtx 3060', 'mobile'],
    icon: Wrench,
  },
  {
    id: 'ready_to_play',
    label: 'Ready to Play',
    shortLabel: 'Ready',
    description: 'Single live playtest readiness hub: candidates, map/mode, mods, launch instructions, RTX 3060 capture & rollback',
    keywords: ['ready to play', 'survival', 'launch', 'playtest', 'rtx 3060', 'rollback', 'kronos', 'mobile'],
    icon: Gamepad2,
  },
  {
    id: 'playtest',
    label: 'Playtest Center',
    shortLabel: 'Playtest',
    description: 'Maps, pre-launch checks, 14 in-game verification items & rollback',
    keywords: ['playtest', 'launch', 'game test', 'verify', 'private match', 'rollback'],
    icon: Gamepad2,
  },
  {
    id: 'maps',
    label: 'Map Studio',
    shortLabel: 'Maps',
    description: 'BO3, BO7, Ghosts, custom maps & Universal Call of Duty Converter',
    keywords: ['maps', 'converter', 'universal', 'bo3', 'bo1', 'bo2', 'waw', 'iw', 'aw', 'wwii', 'giant', 'mustafar'],
    icon: Map,
  },
  {
    id: 'weapons',
    label: 'Weapon Studio',
    shortLabel: 'Weapons',
    description: 'Weapons, attachments, sound aliases & animations',
    keywords: ['weapons', 'ray gun', 'venom-x', 'wunderwaffe', 'attachments', 'animations'],
    icon: Crosshair,
  },
  {
    id: 'characters',
    label: 'Character Studio',
    shortLabel: 'Chars',
    description: 'Characters, skeletons, Cryptids, Zombies & model retargeting',
    keywords: ['characters', 'primis', 'cryptid', 'skeleton', 'models', 'enemy ai'],
    icon: Users,
  },
  {
    id: 'extinction',
    label: 'Extinction Center',
    shortLabel: 'Extinction',
    description: 'All 5 Ghosts Extinction maps, drills, hives, cryptids & relics',
    keywords: ['extinction', 'ghosts', 'point of contact', 'nightfall', 'mayday', 'awakening', 'exodus', 'relics'],
    icon: Flame,
  },
  {
    id: 'operations',
    label: 'Spec Ops & Ops Hub',
    shortLabel: 'Spec Ops',
    description: 'Special Ops, 5 Menu Designs (Drive), 12 Future Modes, T3 Roster, Independent PC Host & Final Audit',
    keywords: ['spec ops', 'special ops', 'survival', 'menu design', 'drive', 't3', 'future modes', 'independent host', 'cloudflare', 'tailscale', 'audit', 'handoff'],
    icon: ShieldCheck,
  },
  {
    id: 'compiler',
    label: 'Compiler Center',
    shortLabel: 'Compiler',
    description: 'Native BO7 formats, 6 contracts, P0/P1/Phases 6-12, Patcher & Blockers',
    keywords: ['compiler', 'fastfile', 'havok', 'xmodel', 'gfxworld', 'patcher', 'blockers', 'contracts', 'linker'],
    icon: Wrench,
  },
  {
    id: 'performance',
    label: 'Performance Center',
    shortLabel: 'FPS',
    description: 'RTX 3060 12GB FPS, VRAM, CPU, GPU & optimization presets',
    keywords: ['fps', 'performance', 'vram', 'rtx 3060', 'lod', 'optimization', 'streaming'],
    icon: Gauge,
  },
  {
    id: 'ai',
    label: 'AI Command Center',
    shortLabel: 'AI Mesh',
    description: 'Universal local & cloud AI-to-AI mesh, autonomous relays, Nexus bridge & self-healing',
    keywords: ['ai', 'mesh', 'claude', 'openai', 'chatgpt', 'grok', 'deepseek', 'agents', 'nexus', 'codex', 'muse', 'anti', 'gemini', 'autonomous'],
    icon: Bot,
  },
  {
    id: 'research',
    label: 'External Research Center',
    shortLabel: 'Research',
    description: 'Read-only external tool discoveries, compatibility checks, agent research lanes & daily digest',
    keywords: ['research', 'external', 'github', 'docs', 'discord', 'modding', 'discoveries', 'ghosts', 'zombies', 'compiler', 'fps', 'weapons', 'characters'],
    icon: Globe,
  },
  {
    id: 'doctor',
    label: 'Blocker Doctor',
    shortLabel: 'Doctor',
    description: 'Tool Doctor (GREEN/YELLOW/RED/GRAY), duplicate archiving, diagnostics & repairs',
    keywords: ['doctor', 'tool doctor', 'diagnostics', 'repair', 'retest', 'duplicates', 'logs'],
    icon: Stethoscope,
  },
  {
    id: 'remote',
    label: 'Remote Control',
    shortLabel: 'Remote',
    description: 'PC status, secure infrastructure connectivity verifier & authorized actions',
    keywords: ['remote', 'pc', 'connectivity', 'api', 'bridge', 'env', 'infrastructure'],
    icon: Server,
  },
  {
    id: 'downloads',
    label: 'Downloads',
    shortLabel: 'Downloads',
    description: 'Web PWA install, Windows Desktop, Android APK & Station 1 backup tools',
    keywords: ['downloads', 'pwa', 'windows', 'android', 'apk', 'zip', 'backup', 'drive'],
    icon: Download,
  },
  {
    id: 'settings',
    label: 'Settings',
    shortLabel: 'Settings',
    description: 'Permissions, Owner Gates, Theme, Kronos Reference & Advanced Settings',
    keywords: ['settings', 'permissions', 'approvals', 'clearances', 'theme', 'kronos', 'rules'],
    icon: Settings,
  },
];

function loadInitialState(): WorkspaceState {
  const baseline = sanitizeWorkspaceClearances(createInitialWorkspaceState()).state;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return baseline;
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    if (!parsed || typeof parsed !== 'object') return baseline;
    return sanitizeWorkspaceClearances({
      blockers:
        Array.isArray(parsed.blockers) &&
        parsed.blockers.length >= baseline.blockers.length &&
        parsed.blockers.length <= 100
          ? parsed.blockers
          : baseline.blockers,
      codexReviews: Array.isArray(parsed.codexReviews) && parsed.codexReviews.length === baseline.codexReviews.length ? parsed.codexReviews : baseline.codexReviews,
      operatorGates: Array.isArray(parsed.operatorGates) && parsed.operatorGates.length === baseline.operatorGates.length ? parsed.operatorGates : baseline.operatorGates,
      mapAssetGates: Array.isArray(parsed.mapAssetGates) && parsed.mapAssetGates.length === baseline.mapAssetGates.length ? parsed.mapAssetGates : baseline.mapAssetGates,
      optimizationLevers: Array.isArray(parsed.optimizationLevers) && parsed.optimizationLevers.length === baseline.optimizationLevers.length ? parsed.optimizationLevers : baseline.optimizationLevers,
      agents: Array.isArray(parsed.agents) && parsed.agents.length === baseline.agents.length ? parsed.agents : baseline.agents,
      station2Capabilities: Array.isArray(parsed.station2Capabilities) && parsed.station2Capabilities.length === baseline.station2Capabilities.length ? parsed.station2Capabilities : baseline.station2Capabilities,
      ruleSelections: parsed.ruleSelections && typeof parsed.ruleSelections === 'object' ? { ...baseline.ruleSelections, ...parsed.ruleSelections } : baseline.ruleSelections,
    }).state;
  } catch {
    return baseline;
  }
}

export default function App() {
  const [state, setState] = useState<WorkspaceState>(loadInitialState);
  const [activeDept, setActiveDept] = useState<DepartmentId>('feed');
  const [compilerTab, setCompilerTab] = useState<'p0' | 'native' | 'repair-inc' | 'patcher' | 'blockers'>('p0');
  const [aiTab, setAiTab] = useState<'mesh' | 'autonomous' | 'teams' | 'recovery-kb'>('mesh');
  const [settingsSubTab, setSettingsSubTab] = useState<'preferences' | 'collaborators' | 'clearances' | 'kronos'>('preferences');
  const [converterSeed, setConverterSeed] = useState<{ gameId: string; mapId?: string }>({ gameId: 'bo3' });
  const [researchNewCount, setResearchNewCount] = useState<number | null>(null);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return window.localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [favorites, setFavorites] = useState<DepartmentId[]>(() => {
    try {
      const raw = window.localStorage.getItem(FAV_KEY);
      if (raw) return JSON.parse(raw) as DepartmentId[];
    } catch {}
    return ['maps', 'compiler', 'playtest'];
  });

  const [recents, setRecents] = useState<DepartmentId[]>(() => {
    try {
      const raw = window.localStorage.getItem(RECENT_KEY);
      if (raw) return JSON.parse(raw) as DepartmentId[];
    } catch {}
    return ['home', 'maps', 'doctor'];
  });

  const [backendReady, setBackendReady] = useState(false);
  const [backendHealth, setBackendHealth] = useState<BackendHealthInfo | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<Station2ClientRole>('anonymous');
  const [authReady, setAuthReady] = useState(false);
  const [cloudSyncedAt, setCloudSyncedAt] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authPromptMessage, setAuthPromptMessage] = useState<string | null>(null);
  const skipNextSaveRef = useRef(true);
  const isVisibleRef = useRef(true);
  const lastCloudDigestRef = useRef<string>('');

  // Sync HTML dark class + localStorage
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {}
  }, [theme]);

  // Persist favorites & recents
  useEffect(() => {
    try {
      window.localStorage.setItem(FAV_KEY, JSON.stringify(favorites));
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(recents));
    } catch {}
  }, [favorites, recents]);

  // Suspend background updates when tab is hidden
  useEffect(() => {
    const onVisibility = () => {
      isVisibleRef.current = document.visibilityState === 'visible';
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Global search keyboard shortcut (Ctrl+K / Cmd+K)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen]);

  // Load persisted workspace state from backend on mount
  useEffect(() => {
    let active = true;
    async function hydrateFromBackend() {
      try {
        const [stateRes, healthRes] = await Promise.all([
          station2Fetch('/api/state', { headers: { Accept: 'application/json' } }),
          station2Fetch('/api/health', { headers: { Accept: 'application/json' } }),
        ]);
        if (active && stateRes.ok) {
          const data = (await stateRes.json()) as { state?: WorkspaceState };
          if (data?.state?.blockers?.length) {
            skipNextSaveRef.current = true;
            setState(data.state);
          }
        }
        if (active && healthRes.ok) {
          const h = (await healthRes.json()) as BackendHealthInfo;
          setBackendHealth(h);
        }
      } catch {
        // Fallback to localStorage seamlessly
      } finally {
        if (active) setBackendReady(true);
      }
    }
    void hydrateFromBackend();
    return () => {
      active = false;
    };
  }, []);

  // Listen for backup state restores triggered from DeploymentHealthPanel
  useEffect(() => {
    const onRestored = (ev: Event) => {
      const restored = (ev as CustomEvent<WorkspaceState>).detail;
      if (restored && Array.isArray(restored.blockers)) {
        skipNextSaveRef.current = true;
        setState(restored);
        setSyncNotice('Restored full Station 2 workspace state from backup JSON.');
      }
    };
    window.addEventListener('station2:workspace-restored', onRestored);
    const onAuthRequired = (ev: Event) => {
      const msg = (ev as CustomEvent<{ message?: string }>).detail?.message;
      setAuthPromptMessage(
        msg || 'Sign in with your authorized Google account (Owner or approved Editor) to run this Station 2 action.',
      );
    };
    window.addEventListener('station2:auth-required', onAuthRequired);
    return () => {
      window.removeEventListener('station2:workspace-restored', onRestored);
      window.removeEventListener('station2:auth-required', onAuthRequired);
    };
  }, []);

  // Subscribe to Firebase Auth state, exchange verified ID token for Owner/Editor/Viewer session, and hydrate Firestore
  useEffect(() => {
    let active = true;
    void consumeGoogleRedirectResult();
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!active) return;
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        setUserRole('anonymous');
        setStation2SessionToken(null, null, null);
        return;
      }

      void (async () => {
        let resolvedRole: Station2ClientRole = isAuthorizedOwnerUser(user) ? 'owner' : 'unauthorized';
        try {
          const idToken = await user.getIdToken();
          const res = await station2Fetch('/api/auth/firebase-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
          });
          if (res.ok) {
            const session = (await res.json()) as {
              sessionToken?: string;
              expiresAt?: string;
              role?: 'owner' | 'editor' | 'viewer';
            };
            if (session.sessionToken && session.role) {
              resolvedRole = session.role;
              setStation2SessionToken(session.sessionToken, session.expiresAt ?? null, session.role);
            }
          } else {
            setStation2SessionToken(null, null, null);
            resolvedRole = isAuthorizedOwnerUser(user) ? 'owner' : 'unauthorized';
          }
        } catch {
          // Session exchange can retry on next sign-in
        }

        if (!active) return;
        setUserRole(resolvedRole);

        if (resolvedRole === 'owner') {
          try {
            const hydrated = await hydrateWorkspaceFromFirestore(state);
            let nextState = hydrated.hydrated ? hydrated.state : state;
            const shared = await hydrateSharedWorkspaceFromFirestore(nextState);
            if (shared.hydrated) {
              nextState = shared.state;
            }
            if (active && (hydrated.hydrated || shared.hydrated)) {
              skipNextSaveRef.current = true;
              setState(nextState);
              if (hydrated.settings?.theme) {
                setTheme(hydrated.settings.theme);
              }
              setCloudSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
            }
          } catch {
            // Structured error already logged by handleFirestoreError
          }
        } else if (resolvedRole === 'editor' || resolvedRole === 'viewer') {
          try {
            const shared = await hydrateSharedWorkspaceFromFirestore(state);
            if (active && shared.hydrated) {
              skipNextSaveRef.current = true;
              setState(shared.state);
              setCloudSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
            }
          } catch {
            // Shared workspace may not be seeded yet
          }
        }
      })();
    });

    return () => {
      active = false;
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist state to localStorage + backend when visible, plus debounced Firestore sync for Owner and allowed Editors
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
    if (!backendReady) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      if (!isVisibleRef.current) return;
      if (userRole === 'viewer' || userRole === 'unauthorized') return;
      void station2Fetch('/api/state', {
        method: 'PUT',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ state }),
      }).catch(() => {});
    }, 350);

    const canSyncCloud = authReady && firebaseUser && (userRole === 'owner' || userRole === 'editor');
    const cloudTimer = canSyncCloud
      ? window.setTimeout(() => {
          if (!isVisibleRef.current) return;
          const digest = JSON.stringify({
            b: state.blockers.map((x) => [x.id, x.title, x.status, x.priority, x.notes]),
            g: state.operatorGates.map((x) => [x.id, x.authorized, x.authorizedAt, x.revokedAt]),
            r: state.ruleSelections,
            t: theme,
          });
          if (digest === lastCloudDigestRef.current) return;
          lastCloudDigestRef.current = digest;
          const tasks: Promise<unknown>[] = [
            syncSharedWorkspaceToFirestore(
              state,
              { currentVersion: '2.5.0', hostedVersion: '2.4.0' },
              userRole === 'owner' ? 'owner' : 'editor',
            ),
          ];
          if (userRole === 'owner') {
            tasks.push(
              syncWorkspaceSnapshotToFirestore(state, {
                theme,
                autoApproveSafeOffline: true,
                notifyOwnerDecisions: true,
                suspendInBackground: true,
                currentVersion: '2.5.0',
                hostedVersion: '2.4.0',
              }),
            );
          }
          void Promise.all(tasks)
            .then(() => {
              setCloudSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
            })
            .catch(() => {});
        }, 1500)
      : null;

    return () => {
      window.clearTimeout(timer);
      if (cloudTimer !== null) window.clearTimeout(cloudTimer);
    };
  }, [state, backendReady, authReady, firebaseUser, userRole, theme]);

  async function handleAccountAuthClick() {
    setAuthBusy(true);
    try {
      if (firebaseUser) {
        await signOutOwner();
        setStation2SessionToken(null, null, null);
        setUserRole('anonymous');
        setSyncNotice('Signed out of Station 2 session.');
      } else {
        const user = await signInWithGoogleAccount();
        if (!user) {
          setSyncNotice('Redirecting to Google Sign-In for mobile browser...');
          return;
        }
        const idToken = await user.getIdToken();
        const res = await station2Fetch('/api/auth/firebase-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        });
        if (!res.ok) {
          setStation2SessionToken(null, null, null);
          setUserRole('unauthorized');
          setSyncNotice(
            `${user.email ?? 'This Google account'} is not on the Owner's allowed editors list yet. Ask the Owner to add it in Settings → Collaborators & Editors.`,
          );
        } else {
          const data = (await res.json()) as {
            sessionToken?: string;
            expiresAt?: string;
            role?: 'owner' | 'editor' | 'viewer';
          };
          const role = data.role ?? (isAuthorizedOwnerUser(user) ? 'owner' : 'viewer');
          setStation2SessionToken(data.sessionToken ?? null, data.expiresAt ?? null, role);
          setUserRole(role);
          setSyncNotice(
            role === 'owner'
              ? `Verified Owner signed in (${user.email}). Cloud persistence & Collaborator management active.`
              : role === 'editor'
                ? `Allowed Editor signed in (${user.email}). Shared workspace editing & cloud sync active.`
                : `Viewer signed in (${user.email}). Read-only access active.`,
          );
        }
      }
    } catch {
      setSyncNotice('Google sign-in was cancelled or blocked by browser settings. Try again or use a standard mobile browser tab.');
    } finally {
      setAuthBusy(false);
    }
  }

  const summary = useMemo(() => computeSummaryMetrics(state), [state]);
  const activeMeta = DEPARTMENTS.find((d) => d.id === activeDept) ?? DEPARTMENTS[0];

  function selectDepartment(dept: DepartmentId) {
    setActiveDept(dept);
    setMobileNavOpen(false);
    setSearchOpen(false);
    setRecents((prev) => [dept, ...prev.filter((d) => d !== dept)].slice(0, 5));
  }

  function navigateLegacyView(view: WorkspaceView) {
    if (view === 'autonomous') {
      setAiTab('autonomous');
      selectDepartment('ai');
    } else if (view === 'teams') {
      setAiTab('teams');
      selectDepartment('ai');
    } else if (view === 'compiler') {
      setCompilerTab('native');
      selectDepartment('compiler');
    } else if (view === 'patcher') {
      setCompilerTab('patcher');
      selectDepartment('compiler');
    } else if (view === 'blockers') {
      setCompilerTab('blockers');
      selectDepartment('compiler');
    } else if (view === 'performance') {
      selectDepartment('performance');
    } else if (view === 'clearances') {
      setSettingsSubTab('clearances');
      selectDepartment('settings');
    } else if (view === 'kronos') {
      setSettingsSubTab('kronos');
      selectDepartment('settings');
    }
  }

  function toggleFavorite(dept: DepartmentId) {
    setFavorites((prev) =>
      prev.includes(dept) ? prev.filter((d) => d !== dept) : [dept, ...prev].slice(0, 6),
    );
  }

  // Existing workspace state handlers (100% preserved)
  function handleUpdateBlockerStatus(id: string, status: BlockerStatus) {
    setState((prev) => ({
      ...prev,
      blockers: prev.blockers.map((b) => (b.id === id ? { ...b, status } : b)),
    }));
  }

  function handleToggleSubtask(blockerId: string, subtaskId: string) {
    setState((prev) => ({
      ...prev,
      blockers: prev.blockers.map((b) =>
        b.id === blockerId
          ? {
              ...b,
              subtasks: b.subtasks.map((s) => (s.id === subtaskId ? { ...s, done: !s.done } : s)),
            }
          : b,
      ),
    }));
  }

  function handleUpdateNotes(blockerId: string, notes: string) {
    setState((prev) => ({
      ...prev,
      blockers: prev.blockers.map((b) => (b.id === blockerId ? { ...b, notes } : b)),
    }));
  }

  function handleAddBlocker(newBlocker: BlockerItem) {
    setState((prev) => ({
      ...prev,
      blockers: [...prev.blockers, newBlocker],
    }));
  }

  function handleUpdateReviewStatus(reviewId: string, status: ReviewStatus) {
    setState((prev) => ({
      ...prev,
      codexReviews: prev.codexReviews.map((r) => (r.id === reviewId ? { ...r, status } : r)),
    }));
  }

  function handleAssignSupportAgent(reviewId: string, supportAgent: string) {
    setState((prev) => ({
      ...prev,
      codexReviews: prev.codexReviews.map((r) => (r.id === reviewId ? { ...r, supportAgent } : r)),
    }));
  }

  function handleToggleReviewCheck(reviewId: string, checkId: string) {
    setState((prev) => ({
      ...prev,
      codexReviews: prev.codexReviews.map((r) =>
        r.id === reviewId
          ? {
              ...r,
              independentChecks: r.independentChecks.map((c) =>
                c.id === checkId ? { ...c, checked: !c.checked } : c,
              ),
            }
          : r,
      ),
    }));
  }

  function handleToggleOperatorGate(gateId: string) {
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const targetGate = state.operatorGates.find((g) => g.id === gateId);
    const nextAuthorized = targetGate ? !targetGate.authorized : true;
    setState((prev) => ({
      ...prev,
      operatorGates: prev.operatorGates.map((g) =>
        g.id === gateId
          ? { ...g, authorized: !g.authorized, authorizedAt: !g.authorized ? timestamp : null }
          : g,
      ),
    }));
    void station2Fetch(`/api/blackwing/approvals/${encodeURIComponent(gateId)}`, {
      method: 'POST',
      headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ authorized: nextAuthorized }),
    }).catch(() => {});
  }

  function handleToggleMapAssetGate(assetId: string) {
    setState((prev) => ({
      ...prev,
      mapAssetGates: prev.mapAssetGates.map((g) =>
        g.id === assetId
          ? { ...g, newMapGatePassed: !g.newMapGatePassed, unresolvedContracts: !g.newMapGatePassed ? 0 : 1 }
          : g,
      ),
    }));
  }

  function handleToggleLever(leverId: string) {
    setState((prev) => ({
      ...prev,
      optimizationLevers: prev.optimizationLevers.map((l) =>
        l.id === leverId ? { ...l, enabled: !l.enabled } : l,
      ),
    }));
  }

  function handleChangeLeverIntensity(leverId: string, intensity: number) {
    setState((prev) => ({
      ...prev,
      optimizationLevers: prev.optimizationLevers.map((l) =>
        l.id === leverId ? { ...l, intensity } : l,
      ),
    }));
  }

  function handleApplyFpsPreset(preset: 'baseline' | 'min60' | 'pref90' | 'stretch144') {
    setState((prev) => ({
      ...prev,
      optimizationLevers: prev.optimizationLevers.map((l) => {
        if (preset === 'baseline') return { ...l, enabled: false, intensity: 0 };
        if (preset === 'min60') {
          const on = l.id === 'opt-lod-decimate' || l.id === 'opt-surface-batch';
          return { ...l, enabled: on, intensity: on ? 65 : 0 };
        }
        if (preset === 'pref90') {
          const on = l.id !== 'opt-fx-ai-budget';
          return { ...l, enabled: on, intensity: on ? 80 : 0 };
        }
        return { ...l, enabled: true, intensity: 100 };
      }),
    }));
  }

  function handleUpdateAgentAuth(agentId: string, authState: AgentAuthState, nexusVerified: boolean) {
    setState((prev) => ({
      ...prev,
      agents: prev.agents.map((a) =>
        a.id === agentId
          ? {
              ...a,
              authState,
              nexusVerified,
              lastHeartbeat: nexusVerified ? 'Verified via Nexus handshake' : 'Local identity OK, Nexus pending',
            }
          : a,
      ),
    }));
  }

  function handleBulkVerifyExpired() {
    setState((prev) => ({
      ...prev,
      agents: prev.agents.map((a) =>
        a.authState === 'Auth Expired'
          ? { ...a, authState: 'Verified', nexusVerified: true, lastHeartbeat: 'Renewed & verified by operator' }
          : a,
      ),
    }));
  }

  function handleToggleStation2Cap(capId: string) {
    setState((prev) => ({
      ...prev,
      station2Capabilities: prev.station2Capabilities.map((c) =>
        c.id === capId ? { ...c, ready: !c.ready } : c,
      ),
    }));
  }

  function handleSetRuleValue(dvar: string, value: number) {
    setState((prev) => ({
      ...prev,
      ruleSelections: { ...prev.ruleSelections, [dvar]: value },
    }));
  }

  async function handleSyncUpstream() {
    try {
      const res = await station2Fetch('/api/blackwing/sync', {
        method: 'POST',
        headers: getStation2AuthHeaders(),
      });
      if (!res.ok) {
        setSyncNotice(`Sync request returned HTTP ${res.status}.`);
        return;
      }
      const data = (await res.json()) as {
        synced: boolean;
        updatedSections?: string[];
        warnings?: string[];
        state?: WorkspaceState;
      };
      if (data.synced && data.state) {
        setState(data.state);
        setSyncNotice(`Synced ${data.updatedSections?.join(', ') || 'workspace'} from Blackwing Station 2 API.`);
      } else {
        setSyncNotice(
          data.warnings?.[0] ??
            'Operating on confined local JSON store (configure BLACKWING_API_BASE_URL in .env to sync upstream).',
        );
      }
      const healthRes = await station2Fetch('/api/health', { headers: { Accept: 'application/json' } });
      if (healthRes.ok) {
        setBackendHealth((await healthRes.json()) as BackendHealthInfo);
      }
    } catch {
      setSyncNotice('Local backend unavailable; triage state remains preserved in browser storage.');
    }
  }

  function handleResetWorkspace() {
    const fresh = createInitialWorkspaceState();
    setState(fresh);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {}
    void station2Fetch('/api/state/reset', {
      method: 'POST',
      headers: getStation2AuthHeaders(),
    }).catch(() => {});
  }

  // Global search results across departments, COD games, and Extinction maps
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const deptMatches = DEPARTMENTS.filter(
      (d) =>
        !q ||
        d.label.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.keywords.some((k) => k.includes(q)),
    ).map((d) => ({
      key: `dept-${d.id}`,
      title: d.label,
      subtitle: d.description,
      badge: 'Department',
      action: () => selectDepartment(d.id),
    }));

    if (!q) return deptMatches;

    const gameMatches = COD_GAME_PROFILES.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.shortName.toLowerCase().includes(q) ||
        g.engineId.toLowerCase().includes(q),
    ).map((g) => ({
      key: `game-${g.gameId}`,
      title: `${g.title} (${g.engineId})`,
      subtitle: `Open in Map Studio Universal Converter (${g.supportedModes.join(', ')})`,
      badge: 'COD Converter',
      action: () => {
        setConverterSeed({ gameId: g.gameId, mapId: g.sampleMaps[0]?.id });
        selectDepartment('maps');
      },
    }));

    const extMatches = EXTINCTION_MAPS.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.codeName.toLowerCase().includes(q) ||
        m.primaryBoss.toLowerCase().includes(q),
    ).map((m) => ({
      key: `ext-${m.id}`,
      title: `Extinction: ${m.title}`,
      subtitle: `${m.episode} • ${m.primaryBoss}`,
      badge: 'Extinction',
      action: () => selectDepartment('extinction'),
    }));

    return [...deptMatches, ...gameMatches, ...extMatches].slice(0, 14);
  }, [searchQuery]);

  const ownerLaunchApproved = Boolean(
    state.operatorGates.find((g) => g.id === 'gate-launch')?.authorized ??
      state.operatorGates[0]?.authorized,
  );
  const approvedGatesCount = state.operatorGates.filter((g) => g.authorized).length;

  const sidebarCounts: Partial<Record<DepartmentId, string>> = {
    compiler: `${summary.criticalOpen}`,
    ai: `${summary.nexusVerifiedAgents}/${summary.totalAgents}`,
    ...(researchNewCount !== null && researchNewCount > 0 ? { research: `${researchNewCount} new` } : {}),
    settings: `${summary.pendingCodexReviews + summary.pendingOperatorGates}`,
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[var(--bw-bg)] text-[var(--bw-text)] flex transition-colors duration-200">
      {/* Collapsible Desktop Sidebar */}
      <aside
        aria-label="Unified department navigation"
        className={`hidden md:flex md:shrink-0 md:flex-col border-r border-[var(--bw-border)] bg-[var(--bw-sidebar)] sticky top-0 h-screen transition-all duration-200 ${
          sidebarCollapsed ? 'md:w-[68px]' : 'md:w-[252px]'
        }`}
      >
        <div className="h-14 px-3.5 border-b border-[var(--bw-border)] flex items-center justify-between gap-2">
          {!sidebarCollapsed && (
            <span className="font-display text-sm font-bold tracking-tight text-[var(--bw-text)] truncate">
              Blackwing Station 2
            </span>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-md text-[var(--bw-muted)] hover:text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] mx-auto md:mx-0"
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* Favorites Strip (when expanded) */}
        {!sidebarCollapsed && favorites.length > 0 && (
          <div className="px-3 pt-3 pb-1 border-b border-[var(--bw-border)]">
            <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--bw-muted)] px-1 mb-1.5">
              Favorites
            </div>
            <div className="flex flex-wrap gap-1 pb-2">
              {favorites.map((fid) => {
                const meta = DEPARTMENTS.find((d) => d.id === fid);
                if (!meta) return null;
                return (
                  <button
                    key={fid}
                    type="button"
                    onClick={() => selectDepartment(fid)}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                      activeDept === fid
                        ? 'bg-red-600 text-white'
                        : 'bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)] border border-[var(--bw-border)]'
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Social Network Primary Spaces + Dev Studios */}
        <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto">
          {!sidebarCollapsed && (
            <div className="px-2.5 pt-1 pb-1 text-[11px] font-medium text-[var(--bw-muted)]">
              Blackwing Network
            </div>
          )}
          {DEPARTMENTS.map((dept, index) => {
            const Icon = dept.icon;
            const active = activeDept === dept.id;
            const isFav = favorites.includes(dept.id);
            const count = sidebarCounts[dept.id];
            const showDevDivider = !sidebarCollapsed && index === SOCIAL_PRIMARY_IDS.length;
            return (
              <React.Fragment key={dept.id}>
                {showDevDivider && (
                  <div className="pt-3 pb-1 px-2.5 mt-2 border-t border-[var(--bw-border)] text-[11px] font-medium text-[var(--bw-muted)]">
                    Dev Studios &amp; Tools
                  </div>
                )}
                <div className="group flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => selectDepartment(dept.id)}
                    aria-current={active ? 'page' : undefined}
                    title={sidebarCollapsed ? dept.label : undefined}
                    className={`flex-1 flex items-center ${
                      sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-2.5'
                    } py-2 text-xs font-medium rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-orange-500 ${
                      active
                        ? 'bg-orange-500/15 text-[var(--bw-text)] font-semibold'
                        : 'text-[var(--bw-muted)] hover:text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]/70'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${active ? 'text-orange-500' : 'text-[var(--bw-muted)]'}`}
                      />
                      {!sidebarCollapsed && <span className="truncate">{dept.label}</span>}
                    </span>
                    {!sidebarCollapsed && count && (
                      <span className="font-mono text-[11px] text-[var(--bw-muted)] tabular-nums">
                        {count}
                      </span>
                    )}
                  </button>
                  {!sidebarCollapsed && (
                    <button
                      type="button"
                      onClick={() => toggleFavorite(dept.id)}
                      aria-label={isFav ? `Remove ${dept.label} from favorites` : `Pin ${dept.label} to favorites`}
                      className={`p-1 rounded transition ${
                        isFav
                          ? 'text-orange-500 opacity-100'
                          : 'text-[var(--bw-muted)] opacity-0 group-hover:opacity-100 hover:text-orange-500'
                      }`}
                    >
                      <Star className={`h-3 w-3 ${isFav ? 'fill-orange-500' : ''}`} />
                    </button>
                  )}
                </div>
              </React.Fragment>
            );
          })}
        </nav>

        {/* Recently Used Footer */}
        {!sidebarCollapsed && (
          <div className="p-3 border-t border-[var(--bw-border)] space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--bw-muted)]">
              Recently Used
            </div>
            <div className="flex flex-wrap gap-1">
              {recents.slice(0, 4).map((rid) => {
                const meta = DEPARTMENTS.find((d) => d.id === rid);
                if (!meta) return null;
                return (
                  <button
                    key={rid}
                    type="button"
                    onClick={() => selectDepartment(rid)}
                    className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-1.5 py-0.5 text-[10px] text-[var(--bw-muted)] hover:text-[var(--bw-text)]"
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Mobile department drawer"
            className="relative w-72 max-w-[85vw] bg-[var(--bw-sidebar)] border-r border-[var(--bw-border)] flex flex-col z-10"
          >
            <div className="h-14 px-4 border-b border-[var(--bw-border)] flex items-center justify-between">
              <span className="font-display text-sm font-bold text-[var(--bw-text)]">
                Blackwing Station 2
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-[var(--bw-muted)] hover:text-[var(--bw-text)] rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto">
              {DEPARTMENTS.map((dept) => {
                const Icon = dept.icon;
                const active = activeDept === dept.id;
                return (
                  <button
                    key={dept.id}
                    type="button"
                    onClick={() => selectDepartment(dept.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-md ${
                      active
                        ? 'bg-[var(--bw-surface-hover)] text-[var(--bw-text)] font-semibold'
                        : 'text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className={`h-4 w-4 ${active ? 'text-red-500' : 'text-[var(--bw-muted)]'}`} />
                      <span>{dept.label}</span>
                    </span>
                    {sidebarCounts[dept.id] && (
                      <span className="font-mono text-xs text-[var(--bw-muted)]">
                        {sidebarCounts[dept.id]}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Workspace Shell */}
      <div className="flex-1 min-w-0 w-full max-w-full overflow-x-clip flex flex-col">
        <header className="h-14 px-3 sm:px-6 lg:px-8 border-b border-[var(--bw-border)] bg-[var(--bw-bg)]/95 backdrop-blur sticky top-0 z-20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center -ml-2 text-[var(--bw-muted)] hover:text-[var(--bw-text)] rounded-md shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs sm:text-sm min-w-0 truncate">
              <span className="text-[var(--bw-muted)] hidden sm:inline whitespace-nowrap">
                Station 2
              </span>
              <span className="text-[var(--bw-muted)]/60 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-[var(--bw-text)] truncate">
                {activeMeta.label}
              </h1>
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Global search across all departments"
              className="inline-flex items-center gap-2 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-xs text-[var(--bw-muted)] hover:text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden lg:inline rounded border border-[var(--bw-border)] px-1 font-mono text-[10px]">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)] hover:text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => void handleAccountAuthClick()}
              disabled={authBusy}
              title={
                firebaseUser
                  ? `Signed in as ${firebaseUser.email} (${userRole})${cloudSyncedAt ? ` • Cloud synced ${cloudSyncedAt}` : ''}`
                  : 'Sign in with Google as Hub Owner or an Owner-approved Editor/Viewer'
              }
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                userRole === 'owner' || userRole === 'editor'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                  : userRole === 'viewer'
                    ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20'
                    : userRole === 'unauthorized'
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20'
                      : 'border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]'
              }`}
            >
              {firebaseUser ? (
                <>
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                  <span className="hidden lg:inline">
                    {userRole === 'owner'
                      ? 'Owner Synced'
                      : userRole === 'editor'
                        ? 'Editor Synced'
                        : userRole === 'viewer'
                          ? 'Viewer'
                          : 'Access Pending'}
                  </span>
                  <LogOut className="h-3 w-3 opacity-70" />
                </>
              ) : (
                <>
                  <LogIn className="h-3.5 w-3.5 text-red-500" />
                  <span className="hidden sm:inline">{authBusy ? 'Signing in...' : 'Sign In'}</span>
                </>
              )}
            </button>

            <CentralizedUpdateHubControl compact />

            <PWAInstallButton compact showAlways />

            <button
              type="button"
              onClick={() => setDispatchOpen(true)}
              className="px-3.5 py-1.5 text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-black rounded-lg whitespace-nowrap transition-colors"
            >
              Dispatch &amp; ZIP
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-24 md:py-6 md:pb-8">
          {authPromptMessage && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-amber-500/45 bg-amber-500/10 px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs"
            >
              <span className="text-amber-900 dark:text-amber-200 font-medium">{authPromptMessage}</span>
              <div className="flex items-center gap-2 shrink-0">
                {!firebaseUser && (
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => {
                      setAuthPromptMessage(null);
                      void handleAccountAuthClick();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-orange-500 hover:bg-orange-400 px-3 py-1.5 text-xs font-semibold text-black"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign In with Google
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAuthPromptMessage(null)}
                  className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-xs text-[var(--bw-muted)] hover:text-[var(--bw-text)]"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          <Suspense
            fallback={
              <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-6 text-xs text-[var(--bw-muted)]">
                Loading {activeMeta.label}...
              </div>
            }
          >
            {(activeDept === 'feed' ||
              activeDept === 'chats' ||
              activeDept === 'agents' ||
              activeDept === 'games' ||
              activeDept === 'profile') && (
              <SocialHubView
                mode={activeDept}
                ownerEmail={firebaseUser?.email ?? null}
                userRole={userRole}
                onNavigateDepartment={selectDepartment}
                onOpenSettingsTab={() => {
                  setSettingsSubTab('clearances');
                  selectDepartment('settings');
                }}
              />
            )}

            {activeDept === 'home' && (
              <HomeDepartmentView
                state={state}
                onNavigateDepartment={selectDepartment}
                onUpdateBlockerStatus={handleUpdateBlockerStatus}
                onOpenCollaborators={() => {
                  setSettingsSubTab('collaborators');
                  selectDepartment('settings');
                }}
                onOpenSearch={() => setSearchOpen(true)}
              />
            )}

            {activeDept === 'milestone10' && (
              <Milestone10HubView
                onNavigateDepartment={(dept) => {
                  if (dept === 'settings') setSettingsSubTab('clearances');
                  selectDepartment(dept);
                }}
              />
            )}

            {activeDept === 'ready_to_play' && (
              <ReadyToPlayView
                onNavigateDepartment={(dept) => {
                  if (dept === 'settings') setSettingsSubTab('clearances');
                  selectDepartment(dept);
                }}
              />
            )}

            {activeDept === 'playtest' && (
              <PlaytestCenterView
                ownerLaunchApproved={ownerLaunchApproved}
                onNavigateSettings={() => {
                  setSettingsSubTab('clearances');
                  selectDepartment('settings');
                }}
              />
            )}

            {activeDept === 'maps' && (
              <MapStudioView
                key={`${converterSeed.gameId}-${converterSeed.mapId ?? ''}`}
                initialGameId={converterSeed.gameId}
                initialMapId={converterSeed.mapId}
              />
            )}

            {activeDept === 'weapons' && <WeaponStudioView />}

            {activeDept === 'characters' && <CharacterStudioView />}

            {activeDept === 'extinction' && (
              <ExtinctionCenterView
                onOpenConverterForMap={(gid, mid) => {
                  setConverterSeed({ gameId: gid, mapId: mid });
                  selectDepartment('maps');
                }}
              />
            )}

            {activeDept === 'operations' && <FinalOperationsCenterView />}

            {activeDept === 'compiler' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 border-b border-[var(--bw-border)] pb-3">
                  {[
                    { id: 'p0' as const, label: 'P0 Local Integration & 6-Contract Extractor' },
                    { id: 'native' as const, label: 'Native Compiler & BO7 Tools' },
                    { id: 'repair-inc' as const, label: 'Auto-Repair & Incremental' },
                    { id: 'patcher' as const, label: 'Upload & Code Patcher' },
                    { id: 'blockers' as const, label: `Blocker Queue (${summary.criticalOpen} Critical)` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCompilerTab(tab.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                        compilerTab === tab.id
                          ? 'bg-red-600 text-white'
                          : 'border border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {compilerTab === 'p0' ? (
                  <P0LocalIntegrationPanel />
                ) : compilerTab === 'repair-inc' ? (
                  <CompilerRepairIncrementalPanel />
                ) : (
                  <div className="rounded-xl bg-[#0B0F17] p-4 sm:p-5 text-[#E6ECF5] border border-[#1E283A]">
                    {compilerTab === 'native' && (
                      <CompilerAssetsView state={state} onToggleMapAssetGate={handleToggleMapAssetGate} />
                    )}
                    {compilerTab === 'patcher' && <CodePatcherView />}
                    {compilerTab === 'blockers' && (
                      <BlockerQueueView
                        state={state}
                        onUpdateStatus={handleUpdateBlockerStatus}
                        onToggleSubtask={handleToggleSubtask}
                        onUpdateNotes={handleUpdateNotes}
                        onAddBlocker={handleAddBlocker}
                        onNavigateView={navigateLegacyView}
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {activeDept === 'performance' && (
              <div className="rounded-xl bg-[#0B0F17] p-4 sm:p-5 text-[#E6ECF5] border border-[#1E283A]">
                <PerformanceView
                  state={state}
                  onToggleLever={handleToggleLever}
                  onChangeLeverIntensity={handleChangeLeverIntensity}
                  onApplyPreset={handleApplyFpsPreset}
                />
              </div>
            )}

            {activeDept === 'ai' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 border-b border-[var(--bw-border)] pb-3">
                  {[
                    { id: 'mesh' as const, label: 'Universal AI-to-AI Mesh (Local & Cloud)' },
                    { id: 'autonomous' as const, label: 'Autonomous Center & Rollback' },
                    { id: 'teams' as const, label: 'Teams, Agents & Nexus Bridge' },
                    { id: 'recovery-kb' as const, label: 'Self-Healing & Knowledge Base' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setAiTab(tab.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                        aiTab === tab.id
                          ? 'bg-red-600 text-white'
                          : 'border border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {aiTab === 'mesh' ? (
                  <UniversalAiMeshPanel />
                ) : aiTab === 'recovery-kb' ? (
                  <AIRecoveryKnowledgePanel />
                ) : (
                  <div className="rounded-xl bg-[#0B0F17] p-4 sm:p-5 text-[#E6ECF5] border border-[#1E283A]">
                    {aiTab === 'autonomous' && (
                      <AutonomousCenterView
                        onNavigateView={navigateLegacyView}
                        onToggleOperatorGate={handleToggleOperatorGate}
                        onRestoreWorkspaceState={(restored) => setState(restored)}
                      />
                    )}
                    {aiTab === 'teams' && (
                      <TeamsNexusView
                        state={state}
                        onUpdateAgentAuth={handleUpdateAgentAuth}
                        onToggleStation2Cap={handleToggleStation2Cap}
                        onBulkVerifyExpired={handleBulkVerifyExpired}
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {activeDept === 'research' && (
              <ExternalResearchCenterView
                onNewCountChange={setResearchNewCount}
                onNavigateSettings={() => {
                  setSettingsSubTab('clearances');
                  selectDepartment('settings');
                }}
              />
            )}

            {activeDept === 'doctor' && (
              <ToolDoctorCenterView
                onOpenConverterForGame={(gid, mid) => {
                  setConverterSeed({ gameId: gid, mapId: mid });
                  selectDepartment('maps');
                }}
              />
            )}

            {activeDept === 'remote' && (
              <RemoteControlView
                ownerGatesApprovedCount={approvedGatesCount}
                totalOwnerGates={state.operatorGates.length}
                onSyncUpstream={handleSyncUpstream}
                onNavigateSettings={() => {
                  setSettingsSubTab('clearances');
                  selectDepartment('settings');
                }}
              />
            )}

            {activeDept === 'downloads' && (
              <DownloadsCenterView onOpenDispatchModal={() => setDispatchOpen(true)} />
            )}

            {activeDept === 'settings' && (
              <SettingsCenterView
                state={state}
                theme={theme}
                userRole={userRole}
                userEmail={firebaseUser?.email ?? null}
                onSignInClick={() => void handleAccountAuthClick()}
                initialSubTab={settingsSubTab}
                onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                onUpdateReviewStatus={handleUpdateReviewStatus}
                onAssignSupportAgent={handleAssignSupportAgent}
                onToggleReviewCheck={handleToggleReviewCheck}
                onToggleOperatorGate={handleToggleOperatorGate}
                onSetRuleValue={handleSetRuleValue}
                onResetWorkspace={handleResetWorkspace}
                onReplaceWorkspaceState={(next) => setState(next)}
              />
            )}
          </Suspense>
        </main>
      </div>

      {/* Global Search Command Palette Modal */}
      {searchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Global Station 2 Search"
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-16 sm:pt-24"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-[var(--bw-border)] px-4 py-3">
              <Search className="h-4 w-4 text-[var(--bw-muted)]" />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search departments, COD games, Extinction maps, Tool Doctor..."
                aria-label="Search Station 2"
                className="flex-1 bg-transparent text-sm text-[var(--bw-text)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Close global search"
                className="p-1 text-[var(--bw-muted)] hover:text-[var(--bw-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {searchResults.length === 0 ? (
                <div className="p-4 text-center text-xs text-[var(--bw-muted)]">
                  No matching departments or tools found.
                </div>
              ) : (
                searchResults.map((res) => (
                  <button
                    key={res.key}
                    type="button"
                    onClick={res.action}
                    className="w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-[var(--bw-surface-hover)]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--bw-text)] truncate">
                        {res.title}
                      </div>
                      <div className="text-[11px] text-[var(--bw-muted)] truncate">
                        {res.subtitle}
                      </div>
                    </div>
                    <span className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2 py-0.5 font-mono text-[10px] text-[var(--bw-muted)] shrink-0">
                      {res.badge}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fixed 5-Button Mobile Bottom Navigation Bar: Feed · Chats · Agents · Games · Profile */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bw-sidebar)]/95 backdrop-blur-md border-t border-[var(--bw-border)] px-1.5 pt-1.5 pb-safe grid grid-cols-5 gap-1"
      >
        {SOCIAL_PRIMARY_IDS.map((did) => {
          const meta = DEPARTMENTS.find((d) => d.id === did)!;
          const Icon = meta.icon;
          const active = activeDept === did;
          return (
            <button
              key={did}
              type="button"
              onClick={() => selectDepartment(did)}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-medium transition-colors ${
                active
                  ? 'bg-orange-500/15 text-orange-500 font-semibold'
                  : 'text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'text-orange-500' : 'text-[var(--bw-muted)]'}`} />
              <span className="truncate">{meta.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <DispatchModal
        open={dispatchOpen}
        state={state}
        backendHealth={backendHealth}
        syncNotice={syncNotice}
        onSyncUpstream={handleSyncUpstream}
        onClose={() => setDispatchOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}
