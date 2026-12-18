import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Bell,
  Bot,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Cpu,
  Download,
  History,
  Laptop,
  Lock,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';
import { persistAiMeshMessageToFirestore } from '../services/firestorePersistence';
import { WorkforceRecoveryPanel } from './WorkforceRecoveryPanel';

type AiAgentCategory = 'cloud' | 'local' | 'coding_agent' | 'blackwing' | 'custom';
type AiAgentProtocol =
  | 'gemini'
  | 'openai-compatible'
  | 'anthropic'
  | 'cohere'
  | 'ollama'
  | 'local-openai'
  | 'bridge-poller';

type AiRuntimeStatus =
  | 'ready_cloud'
  | 'local_online'
  | 'local_bridge_needed'
  | 'env_key_missing'
  | 'bridge_poller';

type AgentWorkState =
  | 'connected'
  | 'working'
  | 'waiting'
  | 'paused'
  | 'rate_limited'
  | 'blocked'
  | 'disconnected';

interface AgentPermissions {
  canWritePatches: boolean;
  canRunLinker: boolean;
  canApproveOfflineTasks: boolean;
  canReviewPeers: boolean;
  canUpdateBlockerBoard: boolean;
}

interface VerifiedExchangeRecord {
  verified: boolean;
  verifiedAt: string | null;
  method: 'live_api_exchange' | 'pc_bridge_heartbeat' | 'nexus_http' | 'unverified';
  latencyMs: number | null;
  modelUsed: string | null;
  lastError: string | null;
  challengeNonce?: string | null;
  challengeEchoVerified?: boolean;
  lastHeartbeatAt?: string | null;
  lastResponseAt?: string | null;
  evidenceSummary?: string | null;
}

type AiBillingTier = 'bridge_local_free' | 'cloud_free_tier' | 'cloud_paid_optional';
type AiConnectionStatus = 'connected' | 'disconnected' | 'awaiting_credentials';

interface AiAgentWithStatus {
  id: string;
  name: string;
  vendor: string;
  category: AiAgentCategory;
  protocol: AiAgentProtocol;
  role: string;
  defaultModel: string;
  envKeyName?: string;
  apiBaseUrl?: string;
  localPort?: number;
  builtIn: boolean;
  notes?: string;
  runtimeStatus: AiRuntimeStatus;
  connectionStatus: AiConnectionStatus;
  billingTier: AiBillingTier;
  requiresApiKey: boolean;
  serverEnvConfigured: boolean;
  providerEnabled: boolean;
  freeTierOnly: boolean;
  statusDetail: string;
  liveModels: string[];
  lastSeenAt: string | null;
  capabilities: string[];
  paused: boolean;
  workState: AgentWorkState;
  currentTaskId: string | null;
  permissions: AgentPermissions;
  verifiedExchange: VerifiedExchangeRecord;
}

interface AiMeshRoom {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  createdBy: string;
  pinned?: boolean;
}

interface AiMeshMessage {
  id: string;
  roomId: string;
  fromAgentId: string;
  fromAgentName: string;
  toAgentIds: string[];
  content: string;
  kind: 'chat' | 'handoff' | 'relay-turn' | 'consensus' | 'system' | 'review';
  deliveryStatus: 'delivered' | 'queued_for_agent' | 'failed';
  modelUsed?: string;
  inReplyTo?: string;
  relayRunId?: string;
  createdAt: string;
  ackedBy: string[];
}

interface AiMeshTaskItem {
  id: string;
  title: string;
  description: string;
  requiredCapability: string;
  assignedAgentId: string | null;
  reviewerAgentId: string | null;
  targetFiles: string[];
  touchesLinker: boolean;
  linkedBlockerId?: string;
  status: 'queued' | 'in_progress' | 'in_review' | 'completed' | 'blocked';
  conflictReason?: string | null;
  handoffCount: number;
  createdAt: string;
  updatedAt: string;
}

interface AiMeshAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
  severity: 'info' | 'warning' | 'critical';
}

interface OwnerInterventionAlert {
  id: string;
  createdAt: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
  acknowledged: boolean;
}

interface AiMeshSnapshotSummaryItem {
  id: string;
  createdAt: string;
  reason: string;
  messageCount: number;
  taskCount: number;
  customAgentCount: number;
}

interface AutopilotState {
  status: 'idle' | 'running' | 'paused' | 'waiting_for_pc' | 'emergency_stopped';
  roomId: string;
  goal: string;
  participantIds: string[];
  autoIncludeDetectedPcAis: boolean;
  ownerAutoApproveOffline: boolean;
  intervalSeconds: number;
  currentTurnIndex: number;
  totalTurnsExecuted: number;
  liveTurnsExecuted: number;
  queuedTurnsWaiting: number;
  usageLimitHandoffs: number;
  waitingMessageId: string | null;
  waitingAgentId: string | null;
  startedAt: string | null;
  lastTurnAt: string | null;
  lastSummary: string;
  initiatedBy: string;
}

interface AiMeshSnapshot {
  emergencyStopped: boolean;
  emergencyStoppedAt: string | null;
  emergencyStoppedBy: string | null;
  agents: AiAgentWithStatus[];
  rooms: AiMeshRoom[];
  messages: AiMeshMessage[];
  tasks: AiMeshTaskItem[];
  locks: {
    fileLocks: Record<string, { agentId: string; taskId: string; lockedAt: string }>;
    linkerLock: { agentId: string; taskId: string; lockedAt: string } | null;
  };
  auditLog: AiMeshAuditEntry[];
  ownerAlerts: OwnerInterventionAlert[];
  snapshots: AiMeshSnapshotSummaryItem[];
  bridgeHeartbeat: {
    hostname: string;
    lastHeartbeatAt: string;
    engines: Array<{
      agentId: string;
      name: string;
      protocol: string;
      port: number;
      online: boolean;
      models: string[];
    }>;
  } | null;
  bridgeOnline: boolean;
  nexusBridgeOnline?: boolean;
  nexusBridgeUrl?: string;
  policy?: {
    allExternalApiKeysOptional: boolean;
    paidFallbackDisabled: boolean;
    autoBillingDisabled: boolean;
    freeTierOnlyEnforced: boolean;
    additionalSpendUsd: number;
    nexusAndLocalFirst: boolean;
  };
  autopilot: AutopilotState;
  summary: {
    totalAgents: number;
    cloudCount: number;
    localCount: number;
    codingAgentCount: number;
    blackwingCount: number;
    customCount: number;
    liveReadyCount: number;
    connectedCount?: number;
    disconnectedCount?: number;
    awaitingCredentialsCount?: number;
    verifiedAgentsCount: number;
    workingCount: number;
    pausedCount: number;
    queuedHandoffsCount: number;
    unackedAlertsCount: number;
    activeFileLocksCount: number;
    linkerLocked: boolean;
  };
}

const CORE_CHAIN_PRESET = [
  'bw-codex',
  'bw-muse',
  'agent-claude-code',
  'bw-anti',
  'agent-kilo',
];

const FULL_COLLECTIVE_PRESET = [
  'bw-codex',
  'bw-muse',
  'agent-claude-code',
  'bw-anti',
  'agent-kilo',
  'cloud-openai',
  'cloud-gemini-free',
];

const CAPABILITY_OPTIONS = [
  { id: 'architecture', label: 'Architecture & Planning' },
  { id: 'verification', label: 'Verification & QA (Muse)' },
  { id: 'code_review', label: 'Peer Code Review (Claude/Codex)' },
  { id: 'compatibility', label: 'Compatibility & Regression' },
  { id: 'fastfile_binary', label: 'BO7 FastFile Binary (Anti)' },
  { id: 'workspace_automation', label: 'Workspace Automation (Kilo)' },
  { id: 'map_editor', label: 'Zombies Map & Engine Dev' },
];

function connectionStatusBadge(status: AiConnectionStatus): { label: string; cls: string } {
  switch (status) {
    case 'connected':
      return { label: 'Connected', cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' };
    case 'awaiting_credentials':
      return { label: 'Awaiting Credentials', cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300' };
    default:
      return { label: 'Disconnected', cls: 'border-slate-600/60 bg-slate-800/70 text-slate-300' };
  }
}

function billingTierBadge(tier: AiBillingTier): { label: string; cls: string } {
  switch (tier) {
    case 'bridge_local_free':
      return { label: '$0 Nexus / Local Bridge', cls: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300' };
    case 'cloud_free_tier':
      return { label: '$0 Free Tier (Optional Key)', cls: 'border-sky-500/35 bg-sky-500/10 text-sky-300' };
    default:
      return { label: 'Optional Cloud • Paid Blocked ($0)', cls: 'border-slate-600/50 bg-slate-900 text-slate-400' };
  }
}

function workStateBadge(state: AgentWorkState): { label: string; cls: string } {
  switch (state) {
    case 'connected':
      return { label: 'Connected', cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' };
    case 'working':
      return { label: 'Working', cls: 'border-sky-500/50 bg-sky-500/20 text-sky-200' };
    case 'waiting':
      return { label: 'Waiting', cls: 'border-slate-500/40 bg-slate-700/40 text-slate-200' };
    case 'paused':
      return { label: 'Paused', cls: 'border-amber-500/50 bg-amber-500/15 text-amber-300' };
    case 'rate_limited':
      return { label: 'Usage Limit (Auto-Handoff)', cls: 'border-orange-500/50 bg-orange-500/15 text-orange-300' };
    case 'blocked':
      return { label: 'Blocked', cls: 'border-red-500/50 bg-red-500/15 text-red-300' };
    default:
      return { label: 'Disconnected', cls: 'border-slate-700 bg-slate-900/70 text-slate-400' };
  }
}

export const UniversalAiMeshPanel: React.FC = () => {
  const [snapshot, setSnapshot] = useState<AiMeshSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [subView, setSubView] = useState<'mesh-chat' | 'directory' | 'ops' | 'pc-bridge'>('mesh-chat');
  const [activeRoomId, setActiveRoomId] = useState('general-collective');

  // Non-Stop Autopilot controls
  const [loopParticipants, setLoopParticipants] = useState<string[]>(CORE_CHAIN_PRESET);
  const [loopGoal, setLoopGoal] = useState(
    'Keep BO7 Zombies P0 verification, Giant/Kino/Mustafar map readiness, and cross-AI code reviews moving continuously with $0 spend and Rule 001.',
  );
  const [loopIntervalSec, setLoopIntervalSec] = useState(20);
  const [autoIncludePcAis, setAutoIncludePcAis] = useState(true);
  const [ownerAutoApproveOffline, setOwnerAutoApproveOffline] = useState(true);
  const [autopilotBusy, setAutopilotBusy] = useState(false);

  // One-shot relay toggle
  const [showQuickRelay, setShowQuickRelay] = useState(false);
  const [relayTopic, setRelayTopic] = useState('');
  const [relayRounds, setRelayRounds] = useState(1);
  const [relayBusy, setRelayBusy] = useState(false);

  // Direct message composer (defaults to Nexus/local Muse worker — no API key required)
  const [msgTargetId, setMsgTargetId] = useState<string>('bw-muse');
  const [msgContent, setMsgContent] = useState('');
  const [autoInvokeTarget, setAutoInvokeTarget] = useState(true);
  const [msgBusy, setMsgBusy] = useState(false);

  // New room
  const [newRoomName, setNewRoomName] = useState('');
  const [showNewRoom, setShowNewRoom] = useState(false);

  // Directory filters & custom AI modal
  const [categoryFilter, setCategoryFilter] = useState<'all' | AiAgentCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [verifyingAgentId, setVerifyingAgentId] = useState<string | null>(null);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customVendor, setCustomVendor] = useState('');
  const [customCategory, setCustomCategory] = useState<AiAgentCategory>('cloud');
  const [customProtocol, setCustomProtocol] = useState<AiAgentProtocol>('openai-compatible');
  const [customModel, setCustomModel] = useState('');
  const [customRole, setCustomRole] = useState('');
  const [customApiBaseUrl, setCustomApiBaseUrl] = useState('https://api.example.com/v1');
  const [customEnvKeyName, setCustomEnvKeyName] = useState('');
  const [customLocalPort, setCustomLocalPort] = useState('11434');
  const [customBusy, setCustomBusy] = useState(false);

  // Parallel task assignment & snapshots
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskCap, setTaskCap] = useState('verification');
  const [taskFiles, setTaskFiles] = useState('');
  const [taskTouchesLinker, setTaskTouchesLinker] = useState(false);
  const [taskBlockerId, setTaskBlockerId] = useState('');
  const [taskBusy, setTaskBusy] = useState(false);
  const [snapshotReason, setSnapshotReason] = useState('');

  // Browser/Mobile notifications for owner alerts
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );
  const seenAlertIdsRef = useRef<Set<string>>(new Set());

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    try {
      const res = await station2Fetch('/api/ai-mesh/snapshot', { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as AiMeshSnapshot;
      setSnapshot(data);

      // Fire real browser/mobile notification for newly unacknowledged owner intervention alerts
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        for (const alert of data.ownerAlerts ?? []) {
          if (!alert.acknowledged && !seenAlertIdsRef.current.has(alert.id)) {
            seenAlertIdsRef.current.add(alert.id);
            try {
              new Notification(`Blackwing Station 2: ${alert.title}`, {
                body: alert.detail.slice(0, 160),
              });
            } catch {
              // Some embedded iframes restrict constructor notifications
            }
          }
        }
      }
    } catch {
      setErrorMsg('Could not load Universal AI Mesh snapshot.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadSnapshot();
      }
    }, 8_000);
    return () => window.clearInterval(timer);
  }, [loadSnapshot]);

  const agents = snapshot?.agents ?? [];
  const rooms = snapshot?.rooms ?? [];
  const autopilot = snapshot?.autopilot;
  const unackedAlerts = useMemo(
    () => (snapshot?.ownerAlerts ?? []).filter((a) => !a.acknowledged),
    [snapshot?.ownerAlerts],
  );
  const roomMessages = useMemo(
    () => (snapshot?.messages ?? []).filter((m) => m.roomId === activeRoomId),
    [snapshot?.messages, activeRoomId],
  );

  const filteredAgents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return agents.filter((a) => {
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.vendor.toLowerCase().includes(q) ||
        a.role.toLowerCase().includes(q) ||
        a.defaultModel.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q)
      );
    });
  }, [agents, categoryFilter, searchQuery]);

  function toggleLoopParticipant(agentId: string) {
    setLoopParticipants((prev) => {
      if (prev.includes(agentId)) return prev.filter((id) => id !== agentId);
      if (prev.length >= 10) {
        setNotice('Up to 10 AIs can join the active Non-Stop Autopilot chain.');
        return prev;
      }
      return [...prev, agentId];
    });
  }

  async function enableMobileNotifications() {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      setNotice('Mobile/browser owner intervention alerts enabled.');
    }
  }

  async function handleEmergencyStop(active: boolean) {
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/ai-mesh/emergency-stop', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          active,
          reason: active ? 'Manual Owner Emergency Stop from Command Center' : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; snapshot?: AiMeshSnapshot };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Sign in as Owner or allowed Editor to toggle Emergency Stop.');
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        setNotice(active ? 'EMERGENCY STOP ACTIVE — All AI loops and agents halted and locks cleared.' : 'Emergency Stop cleared. Agents ready to resume.');
      }
    } catch {
      setErrorMsg('Network error updating Emergency Stop.');
    }
  }

  async function handleAutopilotAction(action: 'start' | 'pause' | 'stop' | 'step') {
    setAutopilotBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const payload =
        action === 'start'
          ? {
              roomId: activeRoomId,
              goal: loopGoal.trim(),
              participantIds: loopParticipants,
              autoIncludeDetectedPcAis: autoIncludePcAis,
              ownerAutoApproveOffline,
              intervalSeconds: loopIntervalSec,
              runFirstStepImmediately: true,
            }
          : {};
      const res = await station2Fetch(`/api/ai-mesh/autopilot/${action}`, {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        firstMessage?: AiMeshMessage | null;
        message?: AiMeshMessage | null;
        snapshot?: AiMeshSnapshot;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || `Could not ${action} Non-Stop Autopilot.`);
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        const createdMsg = data.firstMessage || data.message;
        if (createdMsg) void persistAiMeshMessageToFirestore(createdMsg);
        setNotice(
          action === 'start'
            ? 'Non-Stop AI Collaboration Loop started! Cloud & auto-detected PC AIs will keep handing off automatically.'
            : action === 'step'
              ? 'Executed 1 live collaboration turn in the chain.'
              : action === 'pause'
                ? 'Autopilot paused.'
                : 'Autopilot stopped.',
        );
      }
    } catch {
      setErrorMsg(`Network error calling autopilot/${action}.`);
    } finally {
      setAutopilotBusy(false);
    }
  }

  async function handleRunRelay(e: React.FormEvent) {
    e.preventDefault();
    if (relayTopic.trim().length < 4 || loopParticipants.length < 2) {
      setErrorMsg('Enter a goal/topic (4+ chars) and select at least 2 AIs.');
      return;
    }
    setRelayBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/ai-mesh/relay', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          roomId: activeRoomId,
          topic: relayTopic.trim(),
          participantIds: loopParticipants.slice(0, 6),
          rounds: relayRounds,
          includeConsensus: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        liveTurns?: number;
        queuedHandoffs?: number;
        messagesCreated?: AiMeshMessage[];
        snapshot?: AiMeshSnapshot;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Autonomous relay failed.');
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        setRelayTopic('');
        setNotice(
          `Bounded relay finished: ${data.liveTurns ?? 0} live AI response(s), ${data.queuedHandoffs ?? 0} queued for local PC / agent inboxes.`,
        );
        if (Array.isArray(data.messagesCreated)) {
          for (const m of data.messagesCreated.slice(0, 8)) {
            void persistAiMeshMessageToFirestore(m);
          }
        }
      }
    } catch {
      setErrorMsg('Network error running autonomous AI relay.');
    } finally {
      setRelayBusy(false);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!msgContent.trim()) return;
    setMsgBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/ai-mesh/messages', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          roomId: activeRoomId,
          toAgentIds: msgTargetId === 'all' ? ['all'] : [msgTargetId],
          content: msgContent.trim(),
          autoInvokeTarget: msgTargetId !== 'all' && autoInvokeTarget,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: AiMeshMessage;
        autoReply?: AiMeshMessage | null;
        snapshot?: AiMeshSnapshot;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not post message (sign in as Owner or allowed Editor).');
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        setMsgContent('');
        if (data.message) void persistAiMeshMessageToFirestore(data.message);
        if (data.autoReply) void persistAiMeshMessageToFirestore(data.autoReply);
      }
    } catch {
      setErrorMsg('Network error posting AI mesh message.');
    } finally {
      setMsgBusy(false);
    }
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (newRoomName.trim().length < 2) return;
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/ai-mesh/rooms', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name: newRoomName.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        room?: AiMeshRoom;
        snapshot?: AiMeshSnapshot;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not create room.');
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        if (data.room) setActiveRoomId(data.room.id);
        setNewRoomName('');
        setShowNewRoom(false);
      }
    } catch {
      setErrorMsg('Network error creating room.');
    }
  }

  async function handleVerifyAgent(agentId: string) {
    setVerifyingAgentId(agentId);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch(`/api/ai-mesh/agents/${encodeURIComponent(agentId)}/verify`, {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        replyPreview?: string;
        record?: VerifiedExchangeRecord;
        snapshot?: AiMeshSnapshot;
      };
      if (data.snapshot) setSnapshot(data.snapshot);
      if (data.ok && data.record?.verified) {
        setNotice(
          `Verified ${agentId} via ${data.record.method} (${data.record.modelUsed ?? 'live'}${data.record.latencyMs != null ? `, ${data.record.latencyMs}ms` : ''}).`,
        );
      } else {
        setErrorMsg(data.error || data.record?.lastError || `${agentId} is not live yet (no simulated verification).`);
      }
    } catch {
      setErrorMsg('Network error verifying AI integration.');
    } finally {
      setVerifyingAgentId(null);
    }
  }

  async function handleToggleAgentPause(agentId: string, nextPaused: boolean) {
    setErrorMsg(null);
    try {
      const res = await station2Fetch(`/api/ai-mesh/agents/${encodeURIComponent(agentId)}/pause`, {
        method: 'PATCH',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ paused: nextPaused }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; snapshot?: AiMeshSnapshot };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not update agent pause state.');
      } else if (data.snapshot) {
        setSnapshot(data.snapshot);
      }
    } catch {
      setErrorMsg('Network error updating agent pause state.');
    }
  }

  async function handleRegisterCustomAi(e: React.FormEvent) {
    e.preventDefault();
    setCustomBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const payload: Record<string, unknown> = {
        name: customName.trim(),
        vendor: customVendor.trim() || 'Custom AI',
        category: customCategory,
        protocol: customProtocol,
        defaultModel: customModel.trim() || 'default',
        role: customRole.trim() || 'Custom connected AI assistant',
      };
      if (customProtocol === 'openai-compatible' || customProtocol === 'anthropic' || customProtocol === 'cohere') {
        payload.apiBaseUrl = customApiBaseUrl.trim();
        if (customEnvKeyName.trim()) payload.envKeyName = customEnvKeyName.trim().toUpperCase();
      } else if (customProtocol === 'local-openai') {
        payload.localPort = Number(customLocalPort);
      }

      const res = await station2Fetch('/api/ai-mesh/agents', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        agent?: AiAgentWithStatus;
        snapshot?: AiMeshSnapshot;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not register custom AI.');
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        setNotice(`Registered "${data.agent?.name}" into the Universal AI Mesh.`);
        setCustomName('');
        setCustomVendor('');
        setCustomModel('');
        setCustomRole('');
        setCustomEnvKeyName('');
        setShowAddCustom(false);
      }
    } catch {
      setErrorMsg('Network error registering custom AI.');
    } finally {
      setCustomBusy(false);
    }
  }

  async function handleDeleteCustomAi(agentId: string) {
    setErrorMsg(null);
    try {
      const res = await station2Fetch(`/api/ai-mesh/agents/${encodeURIComponent(agentId)}`, {
        method: 'DELETE',
        headers: getStation2AuthHeaders(),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; snapshot?: AiMeshSnapshot; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not remove custom AI.');
      } else if (data.snapshot) {
        setSnapshot(data.snapshot);
        setLoopParticipants((prev) => prev.filter((id) => id !== agentId));
      }
    } catch {
      setErrorMsg('Network error removing custom AI.');
    }
  }

  async function handleAssignTask(e: React.FormEvent) {
    e.preventDefault();
    if (taskTitle.trim().length < 3) return;
    setTaskBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await station2Fetch('/api/ai-mesh/tasks', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          requiredCapability: taskCap,
          targetFiles: taskFiles
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          touchesLinker: taskTouchesLinker,
          linkedBlockerId: taskBlockerId.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        task?: AiMeshTaskItem;
        snapshot?: AiMeshSnapshot;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not assign task.');
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        setTaskTitle('');
        setTaskDesc('');
        setTaskFiles('');
        setTaskTouchesLinker(false);
        setTaskBlockerId('');
        setNotice(
          data.task?.conflictReason
            ? `Task queued safely without conflicts: ${data.task.conflictReason}`
            : `Task assigned to ${data.task?.assignedAgentId ?? 'collective'} (peer reviewer: ${data.task?.reviewerAgentId ?? 'Muse'}).`,
        );
      }
    } catch {
      setErrorMsg('Network error assigning task.');
    } finally {
      setTaskBusy(false);
    }
  }

  async function handleCompleteTask(taskId: string) {
    setErrorMsg(null);
    try {
      const res = await station2Fetch(`/api/ai-mesh/tasks/${encodeURIComponent(taskId)}/complete`, {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ summary: 'Completed and verified via Station 2 AI Command Center' }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; snapshot?: AiMeshSnapshot };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not complete task.');
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        setNotice('Task marked completed, file & linker locks released, and linked blocker updated.');
      }
    } catch {
      setErrorMsg('Network error completing task.');
    }
  }

  async function handleCreateSnapshot(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const res = await station2Fetch('/api/ai-mesh/snapshots', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ reason: snapshotReason.trim() || 'Manual AI Mesh checkpoint' }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; snapshot?: AiMeshSnapshot };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not create backup snapshot.');
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        setSnapshotReason('');
        setNotice('Created AI Mesh backup snapshot.');
      }
    } catch {
      setErrorMsg('Network error creating snapshot.');
    }
  }

  async function handleRollback(snapshotId: string) {
    setErrorMsg(null);
    try {
      const res = await station2Fetch(`/api/ai-mesh/rollback/${encodeURIComponent(snapshotId)}`, {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; snapshot?: AiMeshSnapshot };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Rollback failed.');
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        setNotice(`Rolled back AI Mesh cleanly to snapshot ${snapshotId} (pre-rollback backup saved automatically).`);
      }
    } catch {
      setErrorMsg('Network error during rollback.');
    }
  }

  async function handleAckAlert(alertId: string) {
    try {
      const res = await station2Fetch(`/api/ai-mesh/alerts/${encodeURIComponent(alertId)}/ack`, {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; snapshot?: AiMeshSnapshot };
      if (res.ok && data.snapshot) setSnapshot(data.snapshot);
    } catch {
      // Ignore transient ack error
    }
  }

  function copyText(id: string, text: string) {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
  }

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://blackwing-station-2.ai.studio';
  const pcBridgeCommand = `python bw_universal_ai_mesh_bridge.py --hub "${originUrl}"`;
  const pcBridgeCliCommand = `python bw_universal_ai_mesh_bridge.py --hub "${originUrl}" --allow-cli-agents`;

  if (loading && !snapshot) {
    return (
      <div className="rounded-xl border border-[#1E283A] bg-[#0B0F17] p-6 text-xs text-slate-400">
        Loading Blackwing Station 2 AI Collaboration &amp; Development Command Center...
      </div>
    );
  }

  return (
    <div className="space-y-4 text-[#E6ECF5]">
      {/* Emergency Stop Banner when active */}
      {snapshot?.emergencyStopped && (
        <div className="rounded-xl border border-red-500/70 bg-red-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertOctagon className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-red-300">
                EMERGENCY STOP ACTIVE — All AI Loops &amp; Agents Halted
              </div>
              <div className="text-[11px] text-red-200/80 mt-0.5">
                Triggered by {snapshot.emergencyStoppedBy || 'Owner'} at{' '}
                {snapshot.emergencyStoppedAt ? new Date(snapshot.emergencyStoppedAt).toLocaleTimeString() : 'now'}.
                All file &amp; linker locks have been safely released.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleEmergencyStop(false)}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Clear Emergency Stop
          </button>
        </div>
      )}

      {/* Owner Intervention Mobile/Browser Alerts Banner */}
      {unackedAlerts.length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
              <Bell className="h-4 w-4" />
              Owner Intervention Required ({unackedAlerts.length})
            </div>
            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={() => void enableMobileNotifications()}
                className="rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
              >
                Enable Mobile / Browser Alerts
              </button>
            )}
          </div>
          {unackedAlerts.slice(0, 3).map((alert) => (
            <div
              key={alert.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-[#0B0F17]/80 px-3 py-2 text-xs"
            >
              <div>
                <span className="font-semibold text-white">{alert.title}:</span>{' '}
                <span className="text-slate-300">{alert.detail}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleAckAlert(alert.id)}
                className="shrink-0 rounded border border-[#2A3955] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-[#162033]"
              >
                Acknowledge
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Coordinator Failover (Muse -> Kilo -> Iceman) & Codex 1-30 Workforce Recovery */}
      <WorkforceRecoveryPanel />

      {/* Header Command Strip */}
      <div className="rounded-xl border border-[#1E283A] bg-[#101726] p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-red-400">
              <span>Nexus Bridge &amp; Local Workers First</span>
              <span>•</span>
              <span>All External API Keys Optional</span>
              <span>•</span>
              <span>Paid Fallback &amp; Auto-Billing Disabled ($0)</span>
            </div>
            <h2 className="mt-1 text-lg font-bold text-white">
              Universal AI-to-AI Mesh ({snapshot?.summary.totalAgents ?? 0} Local, Bridge &amp; Optional Cloud AIs)
            </h2>
            <p className="mt-1 text-xs text-slate-400 max-w-3xl">
              Connects first to Blackwing Nexus AI Bridge and authorized local Codex, Claude, Muse, Antigravity, Kilo, and Ollama workers with zero external API keys required. Optional free-tier cloud providers can be enabled later via server-side environment variables in Owner Settings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={() => void enableMobileNotifications()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#25324A] bg-[#141D2F] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-[#1B2740]"
              >
                <Bell className="h-3.5 w-3.5 text-amber-400" />
                Mobile Alerts
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadSnapshot()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#25324A] bg-[#141D2F] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-[#1B2740]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setSubView('directory');
                setShowAddCustom(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-600/20 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-600/30"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Future AI
            </button>
            <button
              type="button"
              onClick={() => void handleEmergencyStop(!snapshot?.emergencyStopped)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold text-white ${
                snapshot?.emergencyStopped
                  ? 'bg-emerald-600 hover:bg-emerald-500'
                  : 'bg-red-600 hover:bg-red-500'
              }`}
            >
              <AlertOctagon className="h-3.5 w-3.5" />
              {snapshot?.emergencyStopped ? 'Clear Stop' : 'EMERGENCY STOP'}
            </button>
          </div>
        </div>

        {/* Live Telemetry & Honest Connection Counters */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="rounded-lg border border-[#1E283A] bg-[#0B0F17] p-2.5">
            <div className="text-[11px] text-slate-400">Connected</div>
            <div className="text-lg font-bold text-emerald-400">
              {snapshot?.summary.connectedCount ?? snapshot?.summary.liveReadyCount ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-[#1E283A] bg-[#0B0F17] p-2.5">
            <div className="text-[11px] text-slate-400">Disconnected</div>
            <div className="text-lg font-bold text-slate-300">
              {snapshot?.summary.disconnectedCount ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-[#1E283A] bg-[#0B0F17] p-2.5">
            <div className="text-[11px] text-slate-400">Awaiting Credentials</div>
            <div className="text-lg font-bold text-amber-300">
              {snapshot?.summary.awaitingCredentialsCount ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-[#1E283A] bg-[#0B0F17] p-2.5">
            <div className="text-[11px] text-slate-400">Nexus / PC Bridge</div>
            <div
              className={`text-sm font-bold mt-0.5 truncate ${
                snapshot?.nexusBridgeOnline || snapshot?.bridgeOnline ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {snapshot?.nexusBridgeOnline
                ? 'Nexus Connected'
                : snapshot?.bridgeOnline
                  ? `PC Bridge (${snapshot.bridgeHeartbeat?.engines.length ?? 0})`
                  : 'Standby (Local)'}
            </div>
          </div>
          <div className="rounded-lg border border-[#1E283A] bg-[#0B0F17] p-2.5">
            <div className="text-[11px] text-slate-400">File / Linker Locks</div>
            <div className="text-sm font-bold mt-0.5 text-white">
              {snapshot?.summary.activeFileLocksCount ?? 0} files •{' '}
              <span className={snapshot?.summary.linkerLocked ? 'text-amber-300' : 'text-emerald-400'}>
                {snapshot?.summary.linkerLocked ? 'Linker Held' : 'Linker Free'}
              </span>
            </div>
          </div>
          <div className="rounded-lg border border-[#1E283A] bg-[#0B0F17] p-2.5">
            <div className="text-[11px] text-slate-400">Spending Policy</div>
            <div className="text-sm font-bold mt-0.5 text-emerald-400">
              $0 Free-Tier Only
            </div>
          </div>
        </div>

        {/* Sub-view Tabs */}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-[#1E283A] pt-3">
          {[
            { id: 'mesh-chat' as const, label: 'Non-Stop Autopilot & Rooms', icon: MessageSquare },
            { id: 'directory' as const, label: `All AIs, Status & Verification (${agents.length})`, icon: Bot },
            { id: 'ops' as const, label: `Tasks, Locks & Audit (${snapshot?.tasks.length ?? 0})`, icon: Lock },
            { id: 'pc-bridge' as const, label: 'PC Auto-Discovery Bridge', icon: Laptop },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubView(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  subView === tab.id
                    ? 'bg-red-600 text-white'
                    : 'border border-[#25324A] bg-[#0B0F17] text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {(notice || errorMsg) && (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs ${
            errorMsg
              ? 'border-red-500/40 bg-red-500/10 text-red-200'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          {errorMsg || notice}
        </div>
      )}

      {/* VIEW 1: Non-Stop Autopilot & Shared AI Rooms */}
      {subView === 'mesh-chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Rail: Non-Stop Autopilot + Shared Channels */}
          <div className="lg:col-span-4 space-y-4">
            {/* Non-Stop Autopilot Loop Controller */}
            <div className="rounded-xl border border-red-500/35 bg-[#101726] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Activity className="h-4 w-4 text-red-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                    Non-Stop AI Collaboration Loop
                  </h3>
                </div>
                <span className="rounded border border-[#25324A] bg-[#0B0F17] px-2 py-0.5 text-[10px] font-mono text-slate-300">
                  {autopilot?.totalTurnsExecuted ?? 0} turns • {autopilot?.usageLimitHandoffs ?? 0} limit handoffs
                </span>
              </div>

              {/* 1-Click Chain Presets (Nexus & Local Bridge First — No API Keys Required) */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setLoopParticipants(CORE_CHAIN_PRESET)}
                  className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/20"
                >
                  Nexus &amp; Local First: Codex → Muse → Claude → Anti → Kilo → Ollama
                </button>
                <button
                  type="button"
                  onClick={() => setLoopParticipants(FULL_COLLECTIVE_PRESET)}
                  className="rounded border border-[#25324A] bg-[#0B0F17] px-2 py-1 text-[10px] font-semibold text-slate-300 hover:text-white"
                >
                  + Gemini Free Tier
                </button>
              </div>

              {/* Ordered Handoff Chain Chips */}
              <div className="flex flex-wrap gap-1.5">
                {loopParticipants.map((pid, idx) => {
                  const found = agents.find((a) => a.id === pid);
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => toggleLoopParticipant(pid)}
                      title="Click to remove from non-stop loop"
                      className="inline-flex items-center gap-1 rounded border border-[#2C3B56] bg-[#0B0F17] px-2 py-1 text-[11px] text-slate-200 hover:border-red-500/60"
                    >
                      <span className="text-red-400 font-mono">{idx + 1}.</span>
                      <span>{found?.name ?? pid}</span>
                      <span className="text-slate-500">×</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <select
                  aria-label="Add AI to non-stop loop"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      toggleLoopParticipant(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  className="flex-1 rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-200"
                >
                  <option value="">+ Add any AI to loop...</option>
                  {agents
                    .filter((a) => !loopParticipants.includes(a.id))
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.workState})
                      </option>
                    ))}
                </select>
                <select
                  aria-label="Turn interval"
                  value={loopIntervalSec}
                  onChange={(e) => setLoopIntervalSec(Number(e.target.value))}
                  className="w-24 rounded-md border border-[#25324A] bg-[#0B0F17] px-2 py-1.5 text-xs text-slate-200"
                >
                  <option value={15}>Every 15s</option>
                  <option value={20}>Every 20s</option>
                  <option value={45}>Every 45s</option>
                  <option value={90}>Every 90s</option>
                </select>
              </div>

              <textarea
                rows={2}
                value={loopGoal}
                onChange={(e) => setLoopGoal(e.target.value)}
                placeholder="Continuous mission objective for the AI collective..."
                className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] p-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-red-500"
              />

              <div className="space-y-1.5 text-[11px] text-slate-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoIncludePcAis}
                    onChange={(e) => setAutoIncludePcAis(e.target.checked)}
                    className="rounded border-slate-600"
                  />
                  Auto-pickup every local AI detected on my PC
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ownerAutoApproveOffline}
                    onChange={(e) => setOwnerAutoApproveOffline(e.target.checked)}
                    className="rounded border-slate-600"
                  />
                  Owner auto-approve permitted offline tasks ($0 / Rule 001)
                </label>
              </div>

              {/* Start / Pause / Step / Stop Controls */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={autopilotBusy || Boolean(snapshot?.emergencyStopped)}
                  onClick={() => void handleAutopilotAction('start')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  Start Non-Stop
                </button>
                <button
                  type="button"
                  disabled={autopilotBusy || Boolean(snapshot?.emergencyStopped)}
                  onClick={() => void handleAutopilotAction('step')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#2C3B56] bg-[#141D2F] px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-[#1B2740] disabled:opacity-50"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  Step 1 Turn
                </button>
                <button
                  type="button"
                  disabled={autopilotBusy}
                  onClick={() => void handleAutopilotAction('pause')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                >
                  <Pause className="h-3.5 w-3.5" />
                  Pause Loop
                </button>
                <button
                  type="button"
                  disabled={autopilotBusy}
                  onClick={() => void handleAutopilotAction('stop')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/25 disabled:opacity-50"
                >
                  <Square className="h-3.5 w-3.5" />
                  Stop Loop
                </button>
              </div>

              {autopilot?.lastSummary && (
                <div className="rounded-lg border border-[#1E283A] bg-[#0B0F17] px-2.5 py-2 text-[11px] text-slate-300">
                  <span className="font-semibold text-slate-400">Live Status:</span> {autopilot.lastSummary}
                </div>
              )}
            </div>

            {/* Shared Channels */}
            <div className="rounded-xl border border-[#1E283A] bg-[#101726] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Shared AI Channels
                </h3>
                <button
                  type="button"
                  onClick={() => setShowNewRoom((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-[#25324A] px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                >
                  <Plus className="h-3 w-3" /> New Room
                </button>
              </div>
              {showNewRoom && (
                <form onSubmit={handleCreateRoom} className="flex gap-1.5">
                  <input
                    type="text"
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    placeholder="e.g. mustafar-collision-lane"
                    className="flex-1 rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-red-500"
                  />
                  <button
                    type="submit"
                    className="rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                  >
                    Create
                  </button>
                </form>
              )}
              <div className="space-y-1.5">
                {rooms.map((room) => (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => setActiveRoomId(room.id)}
                    className={`w-full text-left rounded-lg border px-3 py-2 transition ${
                      activeRoomId === room.id
                        ? 'border-red-500/60 bg-red-500/10 text-white'
                        : 'border-[#1E283A] bg-[#0B0F17] text-slate-300 hover:border-[#2E3C56]'
                    }`}
                  >
                    <div className="text-xs font-semibold">#{room.name}</div>
                    <div className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">{room.description}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Bounded Quick Relay Toggle */}
            <div className="rounded-xl border border-[#1E283A] bg-[#101726] p-3.5">
              <button
                type="button"
                onClick={() => setShowQuickRelay((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-semibold text-slate-200"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-red-400" />
                  Run One-Shot Multi-AI Debate (1–3 Rounds)
                </span>
                <span className="text-[11px] text-slate-400">{showQuickRelay ? 'Hide' : 'Open'}</span>
              </button>
              {showQuickRelay && (
                <form onSubmit={handleRunRelay} className="mt-3 space-y-2.5">
                  <textarea
                    rows={2}
                    value={relayTopic}
                    onChange={(e) => setRelayTopic(e.target.value)}
                    placeholder="Ask the selected chain to debate one topic and produce a consensus..."
                    className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] p-2 text-xs text-white"
                  />
                  <div className="flex gap-2">
                    <select
                      value={relayRounds}
                      onChange={(e) => setRelayRounds(Number(e.target.value))}
                      className="rounded-md border border-[#25324A] bg-[#0B0F17] px-2 py-1.5 text-xs text-slate-200"
                    >
                      <option value={1}>1 Round</option>
                      <option value={2}>2 Rounds</option>
                      <option value={3}>3 Rounds</option>
                    </select>
                    <button
                      type="submit"
                      disabled={relayBusy || Boolean(snapshot?.emergencyStopped)}
                      className="flex-1 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                    >
                      {relayBusy ? 'Running Relay...' : 'Run Bounded Relay'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Right Pane: Shared Live Thread + Direct Composer */}
          <div className="lg:col-span-8 flex flex-col rounded-xl border border-[#1E283A] bg-[#101726] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#1E283A] px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  #{rooms.find((r) => r.id === activeRoomId)?.name ?? activeRoomId}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {rooms.find((r) => r.id === activeRoomId)?.description}
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                {roomMessages.length} message{roomMessages.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="flex-1 max-h-[580px] overflow-y-auto p-4 space-y-3 bg-[#0B0F17]">
              {roomMessages.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#25324A] p-6 text-center text-xs text-slate-400">
                  No messages in this channel yet. Click Start Non-Stop on the left or send a direct command below.
                </div>
              ) : (
                roomMessages.map((msg) => {
                  const isConsensus = msg.kind === 'consensus';
                  const isReview = msg.kind === 'review';
                  const isQueued = msg.deliveryStatus === 'queued_for_agent';
                  return (
                    <div
                      key={msg.id}
                      className={`rounded-lg border p-3.5 ${
                        isConsensus
                          ? 'border-emerald-500/40 bg-emerald-950/20'
                          : isReview
                            ? 'border-sky-500/40 bg-sky-950/20'
                            : isQueued
                              ? 'border-amber-500/35 bg-amber-950/15'
                              : 'border-[#1E283A] bg-[#11192B]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-white">{msg.fromAgentName}</span>
                          <span className="text-slate-500">→</span>
                          <span className="font-mono text-sky-300">
                            {msg.toAgentIds.map((t) => `@${t}`).join(' ')}
                          </span>
                          {msg.modelUsed && (
                            <span className="rounded border border-[#2A3955] bg-[#0B0F17] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                              {msg.modelUsed}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              isQueued
                                ? 'bg-amber-500/20 text-amber-300'
                                : isReview
                                  ? 'bg-sky-500/20 text-sky-300'
                                  : isConsensus
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {isQueued
                              ? 'Queued for Local PC / Inbox'
                              : isReview
                                ? 'Peer Review'
                                : isConsensus
                                  ? 'Consensus Summary'
                                  : msg.kind === 'relay-turn'
                                    ? 'AI Relay Turn'
                                    : 'Delivered'}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      </div>
                      <div className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                        {msg.content}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Direct Command / Handoff Composer */}
            <form
              onSubmit={handleSendMessage}
              className="border-t border-[#1E283A] bg-[#101726] p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-[11px] font-semibold text-slate-400">Direct to:</label>
                <select
                  value={msgTargetId}
                  onChange={(e) => setMsgTargetId(e.target.value)}
                  className="rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1 text-xs text-white"
                >
                  <option value="all">@all (Broadcast to room)</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      @{a.name} ({a.workState})
                    </option>
                  ))}
                </select>
                {msgTargetId !== 'all' && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer ml-auto">
                    <input
                      type="checkbox"
                      checked={autoInvokeTarget}
                      onChange={(e) => setAutoInvokeTarget(e.target.checked)}
                      className="rounded border-slate-600"
                    />
                    Invoke live now (or queue honestly for PC bridge)
                  </label>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={msgContent}
                  onChange={(e) => setMsgContent(e.target.value)}
                  placeholder="Send a command or cite a blocker ID (e.g. blk-01-native-world) to auto-update the Blocker Board..."
                  className="flex-1 rounded-md border border-[#25324A] bg-[#0B0F17] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-red-500"
                />
                <button
                  type="submit"
                  disabled={msgBusy || !msgContent.trim()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {msgBusy ? 'Sending...' : 'Send'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW 2: All AIs Directory, Live Status, Real Verification & Individual Pause */}
      {subView === 'directory' && (
        <div className="space-y-4">
          {showAddCustom && (
            <form
              onSubmit={handleRegisterCustomAi}
              className="rounded-xl border border-red-500/40 bg-[#101726] p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">Register Any Future Local or Cloud AI</h3>
                  <p className="text-[11px] text-slate-400">
                    All credentials remain strictly server-side (process.env). Never enter raw API keys here — only specify the server environment variable name.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddCustom(false)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">AI Name *</label>
                  <input
                    required
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="e.g. DeepSeek Local R2"
                    className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">Vendor / Creator</label>
                  <input
                    value={customVendor}
                    onChange={(e) => setCustomVendor(e.target.value)}
                    placeholder="e.g. Local PC / Open Source"
                    className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">Category</label>
                  <select
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value as AiAgentCategory)}
                    className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="cloud">Cloud LLM</option>
                    <option value="local">Local PC Engine</option>
                    <option value="coding_agent">Coding Agent / IDE</option>
                    <option value="custom">Custom AI</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">Connection Protocol</label>
                  <select
                    value={customProtocol}
                    onChange={(e) => setCustomProtocol(e.target.value as AiAgentProtocol)}
                    className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="openai-compatible">Cloud OpenAI-Compatible HTTPS API</option>
                    <option value="anthropic">Cloud Anthropic Messages HTTPS API</option>
                    <option value="cohere">Cloud Cohere HTTPS API</option>
                    <option value="local-openai">Local PC OpenAI-Compatible (127.0.0.1)</option>
                    <option value="bridge-poller">Autonomous Inbox Poller / CLI Agent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">Default Model ID</label>
                  <input
                    value={customModel}
                    onChange={(e) => setCustomModel(e.target.value)}
                    placeholder="e.g. qwen3-coder:14b"
                    className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">Role / Specialty</label>
                  <input
                    value={customRole}
                    onChange={(e) => setCustomRole(e.target.value)}
                    placeholder="e.g. BO7 map scripting & QA"
                    className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>

                {(customProtocol === 'openai-compatible' ||
                  customProtocol === 'anthropic' ||
                  customProtocol === 'cohere') && (
                  <>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-slate-300 mb-1">Public HTTPS API Base URL *</label>
                      <input
                        required
                        value={customApiBaseUrl}
                        onChange={(e) => setCustomApiBaseUrl(e.target.value)}
                        placeholder="https://api.provider.com/v1"
                        className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-300 mb-1">Server Env Var Name</label>
                      <input
                        value={customEnvKeyName}
                        onChange={(e) => setCustomEnvKeyName(e.target.value)}
                        placeholder="e.g. MY_NEW_AI_API_KEY"
                        className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs font-mono text-white"
                      />
                    </div>
                  </>
                )}

                {customProtocol === 'local-openai' && (
                  <div>
                    <label className="block text-[11px] text-slate-300 mb-1">Local PC Port (127.0.0.1)</label>
                    <input
                      type="number"
                      min={1024}
                      max={65535}
                      value={customLocalPort}
                      onChange={(e) => setCustomLocalPort(e.target.value)}
                      className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddCustom(false)}
                  className="rounded-md border border-[#25324A] px-3 py-1.5 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={customBusy}
                  className="rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                >
                  {customBusy ? 'Saving...' : 'Save AI to Mesh'}
                </button>
              </div>
            </form>
          )}

          {/* Filter & Search Bar */}
          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${agents.length})` },
                  { id: 'cloud', label: `Cloud LLMs (${snapshot?.summary.cloudCount ?? 0})` },
                  { id: 'local', label: `Local PC (${snapshot?.summary.localCount ?? 0})` },
                  { id: 'coding_agent', label: `Coding Agents (${snapshot?.summary.codingAgentCount ?? 0})` },
                  { id: 'blackwing', label: `Blackwing (${snapshot?.summary.blackwingCount ?? 0})` },
                  { id: 'custom', label: `Custom (${snapshot?.summary.customCount ?? 0})` },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                    categoryFilter === cat.id
                      ? 'bg-red-600 text-white'
                      : 'border border-[#25324A] bg-[#101726] text-slate-300 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <div className="relative sm:w-64">
              <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search any AI, model, or vendor..."
                className="w-full rounded-md border border-[#25324A] bg-[#101726] pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500"
              />
            </div>
          </div>

          {/* Agent Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredAgents.map((agent) => {
              const cBadge = connectionStatusBadge(agent.connectionStatus);
              const tBadge = billingTierBadge(agent.billingTier);
              const wBadge = workStateBadge(agent.workState);
              const inLoop = loopParticipants.includes(agent.id);
              const isVerifying = verifyingAgentId === agent.id;
              return (
                <div
                  key={agent.id}
                  className="rounded-xl border border-[#1E283A] bg-[#101726] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {agent.category === 'cloud' ? (
                          <Cloud className="h-4 w-4 text-sky-400 shrink-0" />
                        ) : agent.category === 'local' ? (
                          <Cpu className="h-4 w-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Bot className="h-4 w-4 text-red-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{agent.name}</div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {agent.vendor} • <span className="font-mono">{agent.defaultModel}</span>
                          </div>
                        </div>
                      </div>
                      <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${cBadge.cls}`}>
                        {cBadge.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className={`rounded border px-1.5 py-0.5 font-semibold ${tBadge.cls}`}>
                        {tBadge.label}
                      </span>
                      {agent.paused && (
                        <span className={`rounded border px-1.5 py-0.5 font-semibold ${wBadge.cls}`}>
                          {wBadge.label}
                        </span>
                      )}
                      {agent.requiresApiKey && agent.envKeyName && (
                        <span className="rounded border border-[#25324A] bg-[#0B0F17] px-1.5 py-0.5 font-mono text-slate-400">
                          Server Env: {agent.envKeyName}
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-300 leading-relaxed">{agent.role}</p>
                    <p className="text-[11px] text-slate-400">{agent.statusDetail}</p>

                    {/* Challenge-Response & Heartbeat Evidence */}
                    {(agent.verifiedExchange.evidenceSummary ||
                      agent.verifiedExchange.lastHeartbeatAt ||
                      agent.verifiedExchange.lastResponseAt ||
                      agent.verifiedExchange.challengeNonce) && (
                      <div className="rounded border border-[#1E283A] bg-[#0B0F17] px-2 py-1.5 text-[10px] font-mono text-slate-400 space-y-0.5">
                        {agent.verifiedExchange.evidenceSummary && (
                          <div className="text-slate-300 break-words">{agent.verifiedExchange.evidenceSummary}</div>
                        )}
                        <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                          {agent.verifiedExchange.challengeNonce && (
                            <span>Nonce: {agent.verifiedExchange.challengeNonce}</span>
                          )}
                          {agent.verifiedExchange.lastHeartbeatAt && (
                            <span>HB: {new Date(agent.verifiedExchange.lastHeartbeatAt).toLocaleTimeString()}</span>
                          )}
                          {agent.verifiedExchange.lastResponseAt && (
                            <span>Resp: {new Date(agent.verifiedExchange.lastResponseAt).toLocaleTimeString()}</span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Verification & Permissions Row */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-semibold ${
                          agent.verifiedExchange.verified
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                            : 'border-slate-700 bg-slate-900 text-slate-400'
                        }`}
                      >
                        {agent.verifiedExchange.verified ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <ShieldAlert className="h-3 w-3" />
                        )}
                        {agent.verifiedExchange.verified ? 'Verified Exchange' : 'Unverified'}
                      </span>
                      {agent.permissions.canWritePatches && (
                        <span className="rounded bg-[#0B0F17] border border-[#25324A] px-1.5 py-0.5 text-slate-300">
                          Patches
                        </span>
                      )}
                      {agent.permissions.canRunLinker && (
                        <span className="rounded bg-[#0B0F17] border border-[#25324A] px-1.5 py-0.5 text-amber-300">
                          Linker
                        </span>
                      )}
                      {agent.permissions.canReviewPeers && (
                        <span className="rounded bg-[#0B0F17] border border-[#25324A] px-1.5 py-0.5 text-sky-300">
                          Peer Review
                        </span>
                      )}
                      {agent.permissions.canUpdateBlockerBoard && (
                        <span className="rounded bg-[#0B0F17] border border-[#25324A] px-1.5 py-0.5 text-emerald-300">
                          Blocker Board
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#1E283A] pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleVerifyAgent(agent.id)}
                        disabled={isVerifying}
                        className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-3 w-3" />
                        {isVerifying ? 'Checking...' : 'Verify Live'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleAgentPause(agent.id, !agent.paused)}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold ${
                          agent.paused
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                        }`}
                      >
                        {agent.paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                        {agent.paused ? 'Resume' : 'Pause'}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleLoopParticipant(agent.id)}
                        className={`rounded px-2 py-1 text-[11px] font-semibold ${
                          inLoop
                            ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'border border-[#25324A] bg-[#0B0F17] text-slate-300 hover:text-white'
                        }`}
                      >
                        {inLoop ? 'In Loop' : '+ Loop'}
                      </button>
                      {!agent.builtIn && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteCustomAi(agent.id)}
                          title="Remove custom AI"
                          className="rounded border border-red-500/30 p-1 text-red-400 hover:bg-red-500/15"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 3: Parallel Tasks, File/Linker Locks, Snapshots & Audit Log */}
      {subView === 'ops' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Capability Task Router & Parallel Lock Guard */}
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={handleAssignTask}
              className="rounded-xl border border-[#1E283A] bg-[#101726] p-4 space-y-3"
            >
              <div className="flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-red-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  Auto-Assign Task (Parallel Lock Guard)
                </h3>
              </div>
              <p className="text-[11px] text-slate-400">
                Routes to the best available AI by capability, assigns an independent peer reviewer, and blocks conflicting file edits or concurrent linker builds automatically.
              </p>
              <input
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Task title (e.g. Validate BO7 Giant FastFile manifest)"
                className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs text-white"
              />
              <textarea
                rows={2}
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
                placeholder="Details or verification criteria..."
                className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] p-2 text-xs text-white"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={taskCap}
                  onChange={(e) => setTaskCap(e.target.value)}
                  className="rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs text-white"
                >
                  {CAPABILITY_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  value={taskBlockerId}
                  onChange={(e) => setTaskBlockerId(e.target.value)}
                  placeholder="Linked Blocker ID (optional)"
                  className="rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs font-mono text-white"
                />
              </div>
              <input
                value={taskFiles}
                onChange={(e) => setTaskFiles(e.target.value)}
                placeholder="Target files to lock (comma-separated, e.g. compiler_tools/ff_writer.py)"
                className="w-full rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs font-mono text-white"
              />
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={taskTouchesLinker}
                  onChange={(e) => setTaskTouchesLinker(e.target.checked)}
                  className="rounded border-slate-600"
                />
                Acquire Single-Linker Build Lock (serializes linker builds safely)
              </label>
              <button
                type="submit"
                disabled={taskBusy || Boolean(snapshot?.emergencyStopped)}
                className="w-full rounded-md bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
              >
                {taskBusy ? 'Assigning...' : 'Auto-Assign by Capability & Lock Files'}
              </button>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={Boolean(snapshot?.emergencyStopped)}
                  onClick={async () => {
                    const res = await station2Fetch('/api/ai-mesh/tasks/prioritize-blockers', {
                      method: 'POST',
                      headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
                    });
                    if (res.ok) {
                      const d = (await res.json()) as { snapshot?: AiMeshSnapshot; created?: unknown[] };
                      if (d.snapshot) setSnapshot(d.snapshot);
                      setNotice(`Auto-prioritized ${d.created?.length ?? 0} blocker(s) into the persistent task queue.`);
                    }
                  }}
                  className="rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
                >
                  Auto-Prioritize Blockers
                </button>
                <button
                  type="button"
                  disabled={Boolean(snapshot?.emergencyStopped)}
                  onClick={async () => {
                    const res = await station2Fetch('/api/ai-mesh/tasks/recover', {
                      method: 'POST',
                      headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
                    });
                    if (res.ok) {
                      const d = (await res.json()) as { snapshot?: AiMeshSnapshot; recoveredCount?: number };
                      if (d.snapshot) setSnapshot(d.snapshot);
                      setNotice(`Recovered ${d.recoveredCount ?? 0} interrupted task(s) to alternate authorized agents.`);
                    }
                  }}
                  className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
                >
                  Recover Interrupted Tasks
                </button>
              </div>
            </form>

            {/* Backup Snapshots & Rollback */}
            <div className="rounded-xl border border-[#1E283A] bg-[#101726] p-4 space-y-3">
              <div className="flex items-center gap-1.5">
                <RotateCcw className="h-4 w-4 text-sky-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  Backups &amp; Instant Rollback
                </h3>
              </div>
              <form onSubmit={handleCreateSnapshot} className="flex gap-2">
                <input
                  value={snapshotReason}
                  onChange={(e) => setSnapshotReason(e.target.value)}
                  placeholder="Checkpoint reason (e.g. Pre-Giant patch review)"
                  className="flex-1 rounded-md border border-[#25324A] bg-[#0B0F17] px-2.5 py-1.5 text-xs text-white"
                />
                <button
                  type="submit"
                  className="rounded-md border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                >
                  Save Snapshot
                </button>
              </form>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {(snapshot?.snapshots ?? []).length === 0 ? (
                  <div className="text-[11px] text-slate-500">No AI mesh snapshots saved yet.</div>
                ) : (
                  (snapshot?.snapshots ?? []).map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#1E283A] bg-[#0B0F17] px-3 py-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">{s.reason}</div>
                        <div className="text-slate-400 font-mono">
                          {new Date(s.createdAt).toLocaleString()} • {s.messageCount} msgs • {s.taskCount} tasks
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRollback(s.id)}
                        className="shrink-0 rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                      >
                        Rollback
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right: Active Locks, Assigned Tasks & Audit Log */}
          <div className="lg:col-span-7 space-y-4">
            {/* Active Locks & Tasks */}
            <div className="rounded-xl border border-[#1E283A] bg-[#101726] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  Active Parallel Tasks &amp; Lock Guard
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  {Object.keys(snapshot?.locks.fileLocks ?? {}).length} locked files •{' '}
                  {snapshot?.locks.linkerLock ? `Linker locked by ${snapshot.locks.linkerLock.agentId}` : 'Linker unlocked'}
                </span>
              </div>

              {(snapshot?.tasks ?? []).length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#25324A] p-4 text-center text-xs text-slate-400">
                  No parallel tasks assigned yet. Create one on the left to route work automatically without file conflicts.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {(snapshot?.tasks ?? []).map((t) => (
                    <div
                      key={t.id}
                      className="rounded-lg border border-[#1E283A] bg-[#0B0F17] p-3 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-white">{t.title}</div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                              t.status === 'completed'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : t.status === 'queued'
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'bg-sky-500/20 text-sky-300'
                            }`}
                          >
                            {t.status.replace('_', ' ')}
                          </span>
                          {t.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => void handleCompleteTask(t.id)}
                              className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                            >
                              Complete &amp; Release Locks
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-400 flex flex-wrap gap-3">
                        <span>Agent: <strong className="text-slate-200">{t.assignedAgentId || 'Unassigned'}</strong></span>
                        <span>Peer Reviewer: <strong className="text-sky-300">{t.reviewerAgentId || 'None'}</strong></span>
                        {t.targetFiles.length > 0 && (
                          <span className="font-mono text-amber-300">Files: {t.targetFiles.join(', ')}</span>
                        )}
                        {t.touchesLinker && <span className="text-red-300 font-semibold">Single-Linker Lock</span>}
                      </div>
                      {t.conflictReason && (
                        <div className="text-[11px] text-amber-300">{t.conflictReason}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Append-Only Audit Log */}
            <div className="rounded-xl border border-[#1E283A] bg-[#101726] p-4 space-y-2.5">
              <div className="flex items-center gap-1.5">
                <History className="h-4 w-4 text-slate-300" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  Governance &amp; Security Audit Log
                </h3>
              </div>
              <div className="max-h-64 overflow-y-auto space-y-1.5">
                {(snapshot?.auditLog ?? []).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-[#1E283A] bg-[#0B0F17] px-3 py-2 text-[11px]"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-mono text-[10px] uppercase font-bold ${
                            entry.severity === 'critical'
                              ? 'text-red-400'
                              : entry.severity === 'warning'
                                ? 'text-amber-300'
                                : 'text-sky-300'
                          }`}
                        >
                          {entry.action}
                        </span>
                        <span className="text-slate-500">by {entry.actor}</span>
                      </div>
                      <div className="text-slate-300">{entry.detail}</div>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-slate-500">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 4: Hands-Free PC Auto-Discovery Bridge */}
      {subView === 'pc-bridge' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-xl border border-[#1E283A] bg-[#101726] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Auto-Pick Up Every AI on Your Computer (Zero Manual Copy/Paste)
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Run one zero-dependency Python script on your PC. It automatically scans all 11 local AI engine ports (Ollama, LM Studio, llama.cpp, vLLM, Jan, GPT4All, KoboldCpp, Oobabooga, Open WebUI, Nexus, Blackwing Local API) AND 8 local CLI/IDE tools (Claude Code, Codex, Aider, Cursor, Windsurf, Kilo, Goose, Copilot), registers them with Station 2, and wakes the Non-Stop Autopilot Loop the instant a reply arrives.
                </p>
              </div>
              <a
                href="/api/ai-mesh/bridge-script"
                download="bw_universal_ai_mesh_bridge.py"
                className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500"
              >
                <Download className="h-3.5 w-3.5" />
                Download Bridge (.py)
              </a>
            </div>

            <div className="rounded-lg border border-[#25324A] bg-[#0B0F17] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300">
                  1. Standard Local Engines (Ollama, LM Studio, llama.cpp, vLLM, Nexus)
                </span>
                <button
                  type="button"
                  onClick={() => copyText('bridge-cmd', pcBridgeCommand)}
                  className="inline-flex items-center gap-1 rounded border border-[#25324A] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
                >
                  {copiedId === 'bridge-cmd' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedId === 'bridge-cmd' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="overflow-x-auto text-[11px] font-mono text-emerald-300">{pcBridgeCommand}</pre>

              <div className="flex items-center justify-between pt-2 border-t border-[#1E283A]">
                <span className="text-[11px] font-semibold text-slate-300">
                  2. Also auto-run installed CLI AIs on your PC (Claude Code, Codex CLI)
                </span>
                <button
                  type="button"
                  onClick={() => copyText('bridge-cli-cmd', pcBridgeCliCommand)}
                  className="inline-flex items-center gap-1 rounded border border-[#25324A] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
                >
                  {copiedId === 'bridge-cli-cmd' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedId === 'bridge-cli-cmd' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="overflow-x-auto text-[11px] font-mono text-sky-300">{pcBridgeCliCommand}</pre>
              <p className="text-[11px] text-slate-400">
                Set <code className="text-amber-300">STATION2_WRITE_TOKEN</code> in your PC terminal environment so the bridge authenticates via <code className="text-slate-200">x-blackwing-write-token</code> without ever putting tokens on disk.
              </p>
            </div>

            <div className="rounded-lg border border-[#1E283A] bg-[#0B0F17] p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Terminal className="h-3.5 w-3.5 text-sky-400" />
                Secure External AI Management API
              </div>
              <ul className="space-y-1 text-[11px] font-mono text-slate-300">
                <li><span className="text-emerald-400">GET</span> /api/ai-mesh/inbox/&lt;agentId&gt;</li>
                <li><span className="text-sky-400">POST</span> /api/ai-mesh/messages (post reply &amp; wake Autopilot)</li>
                <li><span className="text-sky-400">POST</span> /api/ai-mesh/agents/&lt;agentId&gt;/verify (real authenticated check)</li>
                <li><span className="text-sky-400">POST</span> /api/ai-mesh/tasks (capability routing + file/linker locks)</li>
                <li><span className="text-sky-400">POST</span> /api/ai-mesh/emergency-stop (instant global halt)</li>
              </ul>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-[#1E283A] bg-[#101726] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Auto-Detected PC AIs</h3>
              <span
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                  snapshot?.bridgeOnline
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                }`}
              >
                {snapshot?.bridgeOnline ? 'Live Heartbeat' : 'Waiting for PC Bridge'}
              </span>
            </div>

            {snapshot?.bridgeHeartbeat ? (
              <div className="space-y-2">
                <div className="text-[11px] text-slate-400">
                  PC: <span className="text-white font-mono">{snapshot.bridgeHeartbeat.hostname}</span> • Updated{' '}
                  {new Date(snapshot.bridgeHeartbeat.lastHeartbeatAt).toLocaleTimeString()}
                </div>
                {snapshot.bridgeHeartbeat.engines.length === 0 ? (
                  <div className="rounded-lg border border-[#1E283A] bg-[#0B0F17] p-3 text-xs text-slate-400">
                    Bridge connected, waiting for local AI server or CLI detection.
                  </div>
                ) : (
                  snapshot.bridgeHeartbeat.engines.map((eng) => (
                    <div
                      key={`${eng.agentId}-${eng.port}`}
                      className="rounded-lg border border-emerald-500/30 bg-[#0B0F17] p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">{eng.name}</span>
                        <span className="font-mono text-[10px] text-emerald-300">
                          {eng.protocol === 'cli-detected' ? 'CLI Auto-Detected' : `127.0.0.1:${eng.port}`}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 truncate">
                        {eng.models.length > 0 ? eng.models.join(', ') : 'Ready'}
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-[#25324A] bg-[#0B0F17] p-5 text-center space-y-2">
                <Zap className="h-5 w-5 text-amber-400 mx-auto" />
                <div className="text-xs font-semibold text-white">No PC Bridge Heartbeat Yet</div>
                <p className="text-[11px] text-slate-400">
                  Download and run <code className="text-emerald-300">bw_universal_ai_mesh_bridge.py</code> on your PC. Every running local AI engine &amp; installed CLI AI will appear here automatically and join your Non-Stop Autopilot Loop.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
