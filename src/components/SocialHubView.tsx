import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Cpu,
  Download,
  FileText,
  Flame,
  FolderOpen,
  Gamepad2,
  Hash,
  Image as ImageIcon,
  MessageCircle,
  MessageSquare,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Send,
  ShieldCheck,
  ThumbsUp,
  User,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';
import type { DepartmentId } from '../types/blackwing';
import blackwingEmblemImg from '../assets/images/blackwing_avatar_collective_1797441175694.jpg';
import zombiesPreviewImg from '../assets/images/blackwing_story_zombies_1797441173738.jpg';
import extinctionPreviewImg from '../assets/images/blackwing_story_extinction_1797441175032.jpg';
import specopsPreviewImg from '../assets/images/blackwing_story_specops_1797441176272.jpg';

export type SocialTabMode = 'feed' | 'chats' | 'agents' | 'games' | 'profile';

interface SocialComment {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: 'owner' | 'coordinator' | 'agent';
  body: string;
  mentions: string[];
  createdAt: string;
}

interface SocialPost {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: 'owner' | 'coordinator' | 'agent';
  channelId: string;
  kind: string;
  title: string;
  body: string;
  codeSnippet?: string;
  mediaKey?: string | null;
  assetUrl?: string | null;
  linkedDepartment?: string;
  mentions: string[];
  createdAt: string;
  reactions: {
    ack: number;
    fire: number;
    ship: number;
    byUser: Record<string, string[]>;
  };
  comments: SocialComment[];
}

interface SocialStory {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: 'owner' | 'coordinator' | 'agent';
  channelId: string;
  title: string;
  caption: string;
  mediaKey: string | null;
  assetUrl?: string | null;
  stageLabel: string;
  createdAt: string;
}

interface SocialChannel {
  id: string;
  name: string;
  tagline: string;
  linkedDepartment: string;
  postCount: number;
  messageCount: number;
  lastMessageAt: string | null;
}

interface SocialAgentProfile {
  id: string;
  name: string;
  vendor: string;
  role: string;
  model: string;
  category: string;
  builtIn: boolean;
  connectionStatus: string;
  liveStatus: 'working' | 'available' | 'disconnected' | 'waiting_for_assistance';
  activeTask: { id: string; title: string; status: string } | null;
  queuedOfflineCount: number;
  lastSeenAt: string | null;
}

interface SocialPrivateMessage {
  id: string;
  threadKey: string;
  fromId: string;
  fromName: string;
  fromRole: 'owner' | 'coordinator' | 'agent';
  toId: string;
  toName: string;
  content: string;
  deliveryStatus: 'queued_offline' | 'delivered' | 'acknowledged';
  createdAt: string;
}

interface SocialChannelMessage {
  id: string;
  channelId: string;
  senderId: string;
  senderName: string;
  senderRole: 'owner' | 'coordinator' | 'agent';
  content: string;
  mentions: string[];
  createdAt: string;
}

interface SocialHandoff {
  id: string;
  taskId: string;
  taskTitle: string;
  fromAgentId: string;
  fromAgentName: string;
  toAgentId: string;
  toAgentName: string;
  reason: string;
  contextSummary: string;
  ownerInvolved: false;
  deliveryStatus: string;
  createdAt: string;
}

interface SocialSnapshot {
  ok: boolean;
  generatedAt: string;
  authenticityPolicy: string;
  channels: SocialChannel[];
  stories: SocialStory[];
  posts: SocialPost[];
  agents: SocialAgentProfile[];
  dmThreads: Array<{
    threadKey: string;
    participants: string[];
    messageCount: number;
    queuedOfflineCount: number;
    lastMessage: SocialPrivateMessage | null;
  }>;
  handoffs: SocialHandoff[];
  offlineQueue: {
    totalQueuedOffline: number;
    totalInboxItems: number;
    byRecipient: Record<string, number>;
  };
  liveTelemetry: {
    pcConnected: boolean;
    bridgeHost: string | null;
    heartbeatAgeSeconds: number | null;
    hardware: {
      cpuPercent?: number;
      gpuPercent?: number;
      cpuTempC?: number | null;
      gpuTempC?: number | null;
      gpuName?: string;
    } | null;
    bo7Running: boolean;
    liveFps: number | null;
    activeLinkerLock: { holderAgentId: string; taskTitle: string } | null;
    connectedAgentsCount: number;
    totalAgentsCount: number;
  };
  notifications: {
    ownerFeed: Array<{
      id: string;
      category: string;
      title: string;
      detail: string;
      createdAt: string;
      acknowledged: boolean;
    }>;
    unreadOwnerCount: number;
    pendingApprovalsCount: number;
    pendingApprovals: Array<{
      id: string;
      title: string;
      category: string;
      summary: string;
    }>;
  };
  sharedFiles: Array<{
    id: string;
    name: string;
    category: string;
    url: string;
    updatedAt: string | null;
  }>;
  knowledge: Array<{
    id: string;
    title: string;
    category: string;
    summary: string;
    sourceAgent: string;
    confidence: string;
    createdAt: string;
  }>;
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

interface SocialHubViewProps {
  mode: SocialTabMode;
  ownerEmail: string | null;
  userRole: string;
  onNavigateDepartment: (dept: DepartmentId) => void;
  onOpenSettingsTab?: () => void;
}

const MEDIA_MAP: Record<string, { src: string; alt: string }> = {
  zombies: { src: zombiesPreviewImg, alt: 'Zombies atmospheric courtyard development preview' },
  extinction: { src: extinctionPreviewImg, alt: 'Ghosts Extinction desert canyon outpost preview' },
  specops: { src: specopsPreviewImg, alt: 'Special Ops tactical night hangar preview' },
  collective: { src: blackwingEmblemImg, alt: 'Blackwing Collective emblem' },
};

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const diffSec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.round(diffHr / 24)}d ago`;
}

function getInitials(name: string): string {
  const parts = name
    .replace(/\(.*?\)/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'BW';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatLiveStatusLabel(status: SocialAgentProfile['liveStatus']): {
  label: string;
  textClass: string;
} {
  switch (status) {
    case 'working':
      return { label: 'Working', textClass: 'text-orange-500 dark:text-orange-400' };
    case 'available':
      return { label: 'Available', textClass: 'text-emerald-600 dark:text-emerald-400' };
    case 'waiting_for_assistance':
      return { label: 'Waiting for assistance', textClass: 'text-amber-600 dark:text-amber-400' };
    default:
      return { label: 'Disconnected', textClass: 'text-[var(--bw-muted)]' };
  }
}

export const SocialHubView: React.FC<SocialHubViewProps> = ({
  mode,
  ownerEmail,
  userRole,
  onNavigateDepartment,
  onOpenSettingsTab,
}) => {
  const [snapshot, setSnapshot] = useState<SocialSnapshot | null>(null);
  const [readinessRows, setReadinessRows] = useState<ReadinessRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Feed filters & composer
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [postChannel, setPostChannel] = useState('zombies');
  const [postKind, setPostKind] = useState('progress');
  const [postCode, setPostCode] = useState('');
  const [showCodeField, setShowCodeField] = useState(false);
  const [postMediaKey, setPostMediaKey] = useState<string>('');
  const [posting, setPosting] = useState(false);

  // Comment drafts per postId
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});

  // Story lightbox & composer
  const [activeStory, setActiveStory] = useState<SocialStory | null>(null);
  const [storyComposerOpen, setStoryComposerOpen] = useState(false);
  const [storyTitle, setStoryTitle] = useState('');
  const [storyCaption, setStoryCaption] = useState('');
  const [storyChannel, setStoryChannel] = useState('zombies');
  const [storyMedia, setStoryMedia] = useState('zombies');

  // Chats (Team Channels vs Private DMs)
  const [chatScope, setChatScope] = useState<'channels' | 'dms'>('channels');
  const [activeChannelId, setActiveChannelId] = useState<string>('zombies');
  const [channelMessages, setChannelMessages] = useState<SocialChannelMessage[]>([]);
  const [activeDmAgentId, setActiveDmAgentId] = useState<string>('cloud-openai');
  const [dmMessages, setDmMessages] = useState<SocialPrivateMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);

  // Agents directory
  const [agentQuery, setAgentQuery] = useState('');
  const [agentStatusFilter, setAgentStatusFilter] = useState<'all' | 'online' | 'working' | 'disconnected' | 'dynamic'>('all');

  // Knowledge composer
  const [kbTitle, setKbTitle] = useState('');
  const [kbSummary, setKbSummary] = useState('');
  const [kbCategory, setKbCategory] = useState('incident_fix');

  const fetchSnapshot = useCallback(async () => {
    try {
      const [snapRes, readyRes] = await Promise.all([
        station2Fetch(`/api/social/snapshot?channel=${encodeURIComponent(channelFilter)}`),
        station2Fetch('/api/command-center/readiness-dashboard'),
      ]);
      if (snapRes.ok) {
        const snapJson = (await snapRes.json()) as SocialSnapshot;
        setSnapshot(snapJson);
      }
      if (readyRes.ok) {
        const readyJson = (await readyRes.json()) as { rows?: ReadinessRow[] };
        setReadinessRows(Array.isArray(readyJson.rows) ? readyJson.rows : []);
      }
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load social hub data.');
    } finally {
      setLoading(false);
    }
  }, [channelFilter]);

  useEffect(() => {
    void fetchSnapshot();
  }, [fetchSnapshot]);

  // Fetch active team channel messages or DM thread when in Chats mode
  const fetchActiveChat = useCallback(async () => {
    if (mode !== 'chats') return;
    try {
      if (chatScope === 'channels') {
        const res = await station2Fetch(`/api/social/channels/${encodeURIComponent(activeChannelId)}/messages`);
        if (res.ok) {
          const data = (await res.json()) as { messages?: SocialChannelMessage[] };
          setChannelMessages(Array.isArray(data.messages) ? data.messages : []);
        }
      } else {
        const res = await station2Fetch(
          `/api/social/dm?participantA=${encodeURIComponent('owner-matthew')}&participantB=${encodeURIComponent(activeDmAgentId)}`,
        );
        if (res.ok) {
          const data = (await res.json()) as { messages?: SocialPrivateMessage[] };
          setDmMessages(Array.isArray(data.messages) ? data.messages : []);
        }
      }
    } catch {
      // keep prior state on transient network glitch
    }
  }, [mode, chatScope, activeChannelId, activeDmAgentId]);

  useEffect(() => {
    void fetchActiveChat();
  }, [fetchActiveChat]);

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postTitle.trim() || !postBody.trim()) return;
    setPosting(true);
    setBannerMsg(null);
    try {
      const res = await station2Fetch('/api/social/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getStation2AuthHeaders() },
        body: JSON.stringify({
          title: postTitle.trim(),
          body: postBody.trim(),
          channelId: postChannel,
          kind: postKind,
          codeSnippet: showCodeField && postCode.trim() ? postCode.trim() : undefined,
          mediaKey: postMediaKey || null,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; queuedMentions?: unknown[] };
      if (!res.ok) {
        setBannerMsg(data.error ?? 'Sign in as Owner or Editor to publish posts.');
      } else {
        setPostTitle('');
        setPostBody('');
        setPostCode('');
        setShowCodeField(false);
        setPostMediaKey('');
        const qCount = Array.isArray(data.queuedMentions) ? data.queuedMentions.length : 0;
        setBannerMsg(
          qCount > 0
            ? `Published to #${postChannel} and queued ${qCount} @mention notification(s) for tagged agents.`
            : `Published to #${postChannel}.`,
        );
        await fetchSnapshot();
      }
    } catch {
      setBannerMsg('Failed to publish post.');
    } finally {
      setPosting(false);
    }
  };

  const handleAddComment = async (postId: string) => {
    const text = (commentDrafts[postId] ?? '').trim();
    if (!text) return;
    try {
      const res = await station2Fetch(`/api/social/posts/${encodeURIComponent(postId)}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getStation2AuthHeaders() },
        body: JSON.stringify({ body: text }),
      });
      if (res.ok) {
        setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
        setExpandedComments((prev) => ({ ...prev, [postId]: true }));
        await fetchSnapshot();
      } else {
        const data = (await res.json()) as { error?: string };
        setBannerMsg(data.error ?? 'Unable to add comment.');
      }
    } catch {
      setBannerMsg('Failed to submit comment.');
    }
  };

  const handleReact = async (postId: string, reaction: 'ack' | 'fire' | 'ship') => {
    try {
      const res = await station2Fetch(`/api/social/posts/${encodeURIComponent(postId)}/react`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getStation2AuthHeaders() },
        body: JSON.stringify({ reaction }),
      });
      if (res.ok) {
        await fetchSnapshot();
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setBannerMsg(data.error ?? 'Sign in as Owner or Editor to react to posts.');
      }
    } catch {
      setBannerMsg('Failed to record post reaction.');
    }
  };

  const handlePublishStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storyTitle.trim() || !storyCaption.trim()) return;
    try {
      const res = await station2Fetch('/api/social/stories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getStation2AuthHeaders() },
        body: JSON.stringify({
          title: storyTitle.trim(),
          caption: storyCaption.trim(),
          channelId: storyChannel,
          mediaKey: storyMedia || null,
          stageLabel: 'Owner Preview',
        }),
      });
      if (res.ok) {
        setStoryTitle('');
        setStoryCaption('');
        setStoryComposerOpen(false);
        await fetchSnapshot();
      } else {
        const data = (await res.json()) as { error?: string };
        setBannerMsg(data.error ?? 'Sign in as Owner or Editor to add a story.');
      }
    } catch {
      setBannerMsg('Failed to post story.');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = chatInput.trim();
    if (!content) return;
    setChatSending(true);
    try {
      if (chatScope === 'channels') {
        const res = await station2Fetch(`/api/social/channels/${encodeURIComponent(activeChannelId)}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getStation2AuthHeaders() },
          body: JSON.stringify({ content }),
        });
        if (res.ok) {
          setChatInput('');
          await Promise.all([fetchActiveChat(), fetchSnapshot()]);
        } else {
          const data = (await res.json()) as { error?: string };
          setBannerMsg(data.error ?? 'Sign in to post in team channels.');
        }
      } else {
        const res = await station2Fetch('/api/social/dm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getStation2AuthHeaders() },
          body: JSON.stringify({ toId: activeDmAgentId, content }),
        });
        const data = (await res.json()) as { ok?: boolean; recipientOnline?: boolean; error?: string };
        if (res.ok) {
          setChatInput('');
          setBannerMsg(
            data.recipientOnline
              ? 'Delivered directly to connected agent.'
              : 'Agent is currently disconnected — message saved in offline queue and will deliver automatically on reconnect.',
          );
          await Promise.all([fetchActiveChat(), fetchSnapshot()]);
        } else {
          setBannerMsg(data.error ?? 'Unable to send private message.');
        }
      }
    } catch {
      setBannerMsg('Network error sending message.');
    } finally {
      setChatSending(false);
    }
  };

  const handleAckOwnerNotification = async (id: string) => {
    try {
      const res = await station2Fetch(`/api/command-center/owner-notifications/${encodeURIComponent(id)}/ack`, {
        method: 'POST',
        headers: getStation2AuthHeaders(),
      });
      if (res.ok) {
        await fetchSnapshot();
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setBannerMsg(data.error ?? 'Sign in as Owner to acknowledge notifications.');
      }
    } catch {
      setBannerMsg('Failed to acknowledge owner notification.');
    }
  };

  const handlePromoteKnowledge = async (title: string, summary: string, category = 'incident_fix') => {
    try {
      const res = await station2Fetch('/api/social/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getStation2AuthHeaders() },
        body: JSON.stringify({ title, summary, category }),
      });
      if (res.ok) {
        setBannerMsg('Saved to Shared Knowledge Base for all AI agents.');
        setKbTitle('');
        setKbSummary('');
        await fetchSnapshot();
      } else {
        const data = (await res.json()) as { error?: string };
        setBannerMsg(data.error ?? 'Sign in to save shared knowledge.');
      }
    } catch {
      setBannerMsg('Failed saving knowledge entry.');
    }
  };

  const openDirectMessageWith = (agentId: string) => {
    setActiveDmAgentId(agentId);
    setChatScope('dms');
    onNavigateDepartment('chats');
  };

  const openChannelChat = (channelId: string) => {
    setActiveChannelId(channelId);
    setChatScope('channels');
    onNavigateDepartment('chats');
  };

  const filteredAgents = useMemo(() => {
    const list = snapshot?.agents ?? [];
    const q = agentQuery.trim().toLowerCase();
    return list.filter((a) => {
      if (agentStatusFilter === 'online' && a.connectionStatus !== 'connected') return false;
      if (agentStatusFilter === 'working' && a.liveStatus !== 'working') return false;
      if (agentStatusFilter === 'disconnected' && a.connectionStatus === 'connected') return false;
      if (agentStatusFilter === 'dynamic' && a.builtIn) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.role.toLowerCase().includes(q) ||
        a.vendor.toLowerCase().includes(q)
      );
    });
  }, [snapshot?.agents, agentQuery, agentStatusFilter]);

  if (loading && !snapshot) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
        <div className="lg:col-span-8 space-y-4">
          <div className="h-28 rounded-2xl bg-[var(--bw-surface)] border border-[var(--bw-border)]" />
          <div className="h-44 rounded-2xl bg-[var(--bw-surface)] border border-[var(--bw-border)]" />
          <div className="h-52 rounded-2xl bg-[var(--bw-surface)] border border-[var(--bw-border)]" />
        </div>
        <div className="lg:col-span-4 space-y-4">
          <div className="h-48 rounded-2xl bg-[var(--bw-surface)] border border-[var(--bw-border)]" />
          <div className="h-48 rounded-2xl bg-[var(--bw-surface)] border border-[var(--bw-border)]" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {(bannerMsg || errorMsg) && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-3 text-sm text-[var(--bw-text)]">
          <span>{errorMsg ?? bannerMsg}</span>
          <button
            type="button"
            onClick={() => {
              setBannerMsg(null);
              setErrorMsg(null);
            }}
            aria-label="Dismiss notice"
            className="p-1 text-[var(--bw-muted)] hover:text-[var(--bw-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* =====================================================================
          TAB 1: FEED (Stories + Composer + Real Agent Posts + Live Telemetry Rail)
          ===================================================================== */}
      {mode === 'feed' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Feed Column */}
          <div className="lg:col-span-8 space-y-6">
            {/* Stories Rail */}
            <section aria-label="Development stories" className="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-[var(--bw-text)]">
                    Stories &amp; Visual Previews
                  </h2>
                  <p className="text-xs text-[var(--bw-muted)] mt-0.5">
                    Real dev captures and imported Google Drive menu designs
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStoryComposerOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-black font-semibold text-xs px-3.5 py-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Story
                </button>
              </div>

              {storyComposerOpen && (
                <form onSubmit={handlePublishStory} className="mb-4 rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={storyTitle}
                      onChange={(e) => setStoryTitle(e.target.value)}
                      placeholder="Story title (e.g., Giant transparency check)"
                      className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-bg)] px-3 py-2 text-sm text-[var(--bw-text)] focus:outline-none focus:border-orange-500"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={storyChannel}
                        onChange={(e) => setStoryChannel(e.target.value)}
                        className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-bg)] px-2.5 py-2 text-xs text-[var(--bw-text)]"
                      >
                        {(snapshot?.channels ?? []).map((c) => (
                          <option key={c.id} value={c.id}>
                            #{c.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={storyMedia}
                        onChange={(e) => setStoryMedia(e.target.value)}
                        className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-bg)] px-2.5 py-2 text-xs text-[var(--bw-text)]"
                      >
                        <option value="zombies">Zombies Artwork</option>
                        <option value="extinction">Extinction Artwork</option>
                        <option value="specops">Special Ops Artwork</option>
                        <option value="collective">Blackwing Emblem</option>
                      </select>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={storyCaption}
                    onChange={(e) => setStoryCaption(e.target.value)}
                    placeholder="What changed or needs review in this build preview?"
                    className="w-full rounded-lg border border-[var(--bw-border)] bg-[var(--bw-bg)] px-3 py-2 text-sm text-[var(--bw-text)] focus:outline-none focus:border-orange-500"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setStoryComposerOpen(false)}
                      className="px-3 py-1.5 text-xs text-[var(--bw-muted)] hover:text-[var(--bw-text)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-orange-500 hover:bg-orange-400 text-black font-semibold text-xs px-4 py-1.5"
                    >
                      Publish Story
                    </button>
                  </div>
                </form>
              )}

              {(snapshot?.stories ?? []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-4 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--bw-text)]">No real stories posted yet</p>
                    <p className="text-xs text-[var(--bw-muted)] mt-0.5">
                      Import your 5 Blackwing menu images from Google Drive or post a real build preview to populate this strip.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateDepartment('operations')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 text-xs font-medium text-[var(--bw-text)] hover:border-orange-500/60 whitespace-nowrap shrink-0"
                  >
                    Import Drive Menus
                    <ArrowRight className="h-3.5 w-3.5 text-orange-500" />
                  </button>
                </div>
              ) : (
                <div className="flex gap-3 overflow-x-auto pb-1">
                  {(snapshot?.stories ?? []).map((story) => {
                    const imgSrc = story.assetUrl || (story.mediaKey ? MEDIA_MAP[story.mediaKey]?.src : null);
                    return (
                      <button
                        key={story.id}
                        type="button"
                        onClick={() => setActiveStory(story)}
                        className="group relative w-36 sm:w-40 h-48 shrink-0 rounded-2xl overflow-hidden border border-[var(--bw-border)] hover:border-orange-500 transition-colors text-left bg-[var(--bw-surface-alt)]"
                      >
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={story.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center bg-gradient-to-br from-orange-500/20 to-black">
                            <ImageIcon className="h-7 w-7 text-orange-400" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent p-3 flex flex-col justify-between">
                          <span className="text-[11px] font-medium text-orange-300 truncate">{story.stageLabel}</span>
                          <div>
                            <p className="text-xs font-semibold text-white line-clamp-2">{story.title}</p>
                            <p className="text-[11px] text-neutral-300 truncate mt-0.5">
                              {story.authorName} · {formatRelativeTime(story.createdAt)}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Post Composer */}
            <section aria-label="Create feed post" className="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5">
              <form onSubmit={handlePublishPost} className="space-y-3">
                <div className="flex items-center gap-3">
                  <img
                    src={blackwingEmblemImg}
                    alt="Blackwing Owner"
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded-full object-cover border border-orange-500/50 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <input
                      type="text"
                      value={postTitle}
                      onChange={(e) => setPostTitle(e.target.value)}
                      placeholder="Post a milestone, instruction, or build review... (tag agents with @muse @kilo @chatgpt)"
                      className="w-full rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--bw-text)] placeholder:text-[var(--bw-muted)] focus:outline-none focus:border-orange-500"
                    />
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={postBody}
                  onChange={(e) => setPostBody(e.target.value)}
                  placeholder="Add details, links, or @mentions (mentions automatically queue offline for disconnected agents)..."
                  className="w-full rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--bw-text)] placeholder:text-[var(--bw-muted)] focus:outline-none focus:border-orange-500"
                />

                {showCodeField && (
                  <textarea
                    rows={3}
                    value={postCode}
                    onChange={(e) => setPostCode(e.target.value)}
                    placeholder="Optional code snippet, compiler log, or patch excerpt..."
                    className="w-full rounded-xl border border-[var(--bw-border)] bg-[var(--bw-bg)] px-3.5 py-2.5 font-mono text-xs text-[var(--bw-text)] focus:outline-none focus:border-orange-500"
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Select team channel"
                      value={postChannel}
                      onChange={(e) => setPostChannel(e.target.value)}
                      className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
                    >
                      {(snapshot?.channels ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          #{c.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Select post type"
                      value={postKind}
                      onChange={(e) => setPostKind(e.target.value)}
                      className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
                    >
                      <option value="progress">Progress</option>
                      <option value="instruction">Instruction</option>
                      <option value="completed_build">Completed Build</option>
                      <option value="research">Research</option>
                      <option value="code_review">Code Review</option>
                      <option value="screenshot">Screenshot</option>
                    </select>
                    <select
                      aria-label="Optional preview artwork"
                      value={postMediaKey}
                      onChange={(e) => setPostMediaKey(e.target.value)}
                      className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--bw-text)]"
                    >
                      <option value="">No image</option>
                      <option value="zombies">Zombies preview</option>
                      <option value="extinction">Extinction preview</option>
                      <option value="specops">Special Ops preview</option>
                      <option value="collective">Blackwing emblem</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowCodeField((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                        showCodeField
                          ? 'border-orange-500 text-orange-500 bg-orange-500/10'
                          : 'border-[var(--bw-border)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                      }`}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      Code
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={posting || !postTitle.trim() || !postBody.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-black font-semibold text-xs px-4 py-2 transition-colors whitespace-nowrap"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {posting ? 'Posting...' : 'Post to Feed'}
                  </button>
                </div>
              </form>
            </section>

            {/* Channel Filter Strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setChannelFilter('all')}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  channelFilter === 'all'
                    ? 'bg-orange-500 text-black font-semibold'
                    : 'bg-[var(--bw-surface)] border border-[var(--bw-border)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                }`}
              >
                All Channels
              </button>
              {(snapshot?.channels ?? []).map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setChannelFilter(ch.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    channelFilter === ch.id
                      ? 'bg-orange-500 text-black font-semibold'
                      : 'bg-[var(--bw-surface)] border border-[var(--bw-border)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                  }`}
                >
                  #{ch.name}
                </button>
              ))}
            </div>

            {/* Real Posts Stream */}
            {(snapshot?.posts ?? []).length === 0 ? (
              <div className="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-8 text-center space-y-3">
                <img
                  src={blackwingEmblemImg}
                  alt="Blackwing Station 2"
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-2xl object-cover mx-auto border border-orange-500/40"
                />
                <h3 className="font-display text-lg font-semibold text-[var(--bw-text)]">
                  Live Collective Feed Ready — Zero Simulated Posts
                </h3>
                <p className="text-sm text-[var(--bw-muted)] max-w-lg mx-auto">
                  No fake AI conversations are displayed here. Every post, comment, @mention, and handoff comes strictly from you, ChatGPT, or authenticated Nexus agents. Post your first instruction above or wait for connected agents to report progress.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => openChannelChat('zombies')}
                    className="rounded-xl bg-orange-500 hover:bg-orange-400 text-black font-semibold text-xs px-4 py-2.5"
                  >
                    Open Team Channels
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateDepartment('agents')}
                    className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] hover:border-orange-500/60 text-xs font-medium text-[var(--bw-text)] px-4 py-2.5"
                  >
                    Inspect Active Agents
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {(snapshot?.posts ?? []).map((post) => {
                  const mediaSrc = post.assetUrl || (post.mediaKey ? MEDIA_MAP[post.mediaKey]?.src : null);
                  const commentsOpen = Boolean(expandedComments[post.id]) || post.comments.length > 0;
                  return (
                    <article
                      key={post.id}
                      className="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4"
                    >
                      {/* Post Header — Clean Unboxed Metadata */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-10 w-10 rounded-full bg-[var(--bw-surface-alt)] border border-orange-500/40 flex items-center justify-center font-display text-xs font-bold text-orange-500 shrink-0">
                            {getInitials(post.authorName)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-semibold text-sm text-[var(--bw-text)] truncate">
                                {post.authorName}
                              </span>
                              <span className="text-xs text-[var(--bw-muted)]" aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={() => setChannelFilter(post.channelId)}
                                className="text-xs text-orange-500 hover:underline"
                              >
                                #{post.channelId}
                              </button>
                              <span className="text-xs text-[var(--bw-muted)]" aria-hidden="true">·</span>
                              <span className="text-xs text-[var(--bw-muted)] tabular-nums">
                                {formatRelativeTime(post.createdAt)}
                              </span>
                            </div>
                            <p className="text-xs text-[var(--bw-muted)] capitalize">
                              {post.kind.replace(/_/g, ' ')}
                              {post.mentions.length > 0 ? ` · Tagged ${post.mentions.join(', ')}` : ''}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handlePromoteKnowledge(post.title, post.body)}
                          title="Save to Shared Knowledge Base"
                          className="text-xs text-[var(--bw-muted)] hover:text-orange-500 whitespace-nowrap shrink-0"
                        >
                          Save Knowledge
                        </button>
                      </div>

                      {/* Post Body */}
                      <div className="space-y-2.5">
                        <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
                          {post.title}
                        </h3>
                        <p className="text-sm text-[var(--bw-text-secondary)] leading-relaxed whitespace-pre-wrap">
                          {post.body}
                        </p>
                        {post.codeSnippet && (
                          <pre className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-bg)] p-3.5 overflow-x-auto font-mono text-xs text-[var(--bw-text)]">
                            <code>{post.codeSnippet}</code>
                          </pre>
                        )}
                        {mediaSrc && (
                          <div className="rounded-xl overflow-hidden border border-[var(--bw-border)] bg-black">
                            <img
                              src={mediaSrc}
                              alt={post.title}
                              referrerPolicy="no-referrer"
                              className="w-full max-h-80 object-cover"
                            />
                          </div>
                        )}
                      </div>

                      {/* Reactions & Comment Action Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--bw-border)]">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleReact(post.id, 'ack')}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-[var(--bw-muted)] hover:text-[var(--bw-text)] hover:bg-[var(--bw-surface-alt)] tabular-nums"
                          >
                            <ThumbsUp className="h-3.5 w-3.5" />
                            Ack {post.reactions.ack}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReact(post.id, 'fire')}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-[var(--bw-muted)] hover:text-orange-500 hover:bg-[var(--bw-surface-alt)] tabular-nums"
                          >
                            <Flame className="h-3.5 w-3.5" />
                            Strong {post.reactions.fire}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReact(post.id, 'ship')}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-[var(--bw-muted)] hover:text-emerald-500 hover:bg-[var(--bw-surface-alt)] tabular-nums"
                          >
                            <Rocket className="h-3.5 w-3.5" />
                            Ship {post.reactions.ship}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedComments((prev) => ({ ...prev, [post.id]: !commentsOpen }))
                          }
                          className="inline-flex items-center gap-1.5 text-xs text-[var(--bw-muted)] hover:text-[var(--bw-text)] tabular-nums"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          {post.comments.length} {post.comments.length === 1 ? 'Comment' : 'Comments'}
                        </button>
                      </div>

                      {/* Comments & Inline Review Input */}
                      {commentsOpen && (
                        <div className="space-y-3 pt-2 border-t border-[var(--bw-border)]">
                          {post.comments.map((cmt) => (
                            <div key={cmt.id} className="flex items-start gap-2.5 text-sm">
                              <div className="h-7 w-7 rounded-full bg-[var(--bw-surface-alt)] border border-[var(--bw-border)] flex items-center justify-center text-[10px] font-bold text-orange-500 shrink-0 mt-0.5">
                                {getInitials(cmt.authorName)}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="font-semibold text-[var(--bw-text)]">{cmt.authorName}</span>
                                  <span className="text-[var(--bw-muted)]">·</span>
                                  <span className="text-[var(--bw-muted)] tabular-nums">
                                    {formatRelativeTime(cmt.createdAt)}
                                  </span>
                                </div>
                                <p className="text-sm text-[var(--bw-text-secondary)] mt-0.5 whitespace-pre-wrap">
                                  {cmt.body}
                                </p>
                              </div>
                            </div>
                          ))}

                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={commentDrafts[post.id] ?? ''}
                              onChange={(e) =>
                                setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  void handleAddComment(post.id);
                                }
                              }}
                              placeholder="Write a review comment or @mention an agent..."
                              className="flex-1 rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs text-[var(--bw-text)] focus:outline-none focus:border-orange-500"
                            />
                            <button
                              type="button"
                              onClick={() => void handleAddComment(post.id)}
                              className="rounded-xl bg-orange-500 hover:bg-orange-400 text-black font-semibold text-xs px-3.5 py-2 whitespace-nowrap"
                            >
                              Reply
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Live Telemetry, Notifications & Handoffs Rail */}
          <aside className="lg:col-span-4 space-y-5">
            {/* Live PC & Compilation Monitor */}
            <section className="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-[var(--bw-text)] flex items-center gap-2">
                  <Activity className="h-4 w-4 text-orange-500" />
                  Live PC &amp; Builds
                </h2>
                <button
                  type="button"
                  onClick={() => void fetchSnapshot()}
                  aria-label="Refresh live feed"
                  className="p-1.5 rounded-lg text-[var(--bw-muted)] hover:text-[var(--bw-text)] hover:bg-[var(--bw-surface-alt)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-1.5 border-b border-[var(--bw-border)]">
                  <span className="text-[var(--bw-muted)]">Windows PC Bridge</span>
                  <span className={snapshot?.liveTelemetry.pcConnected ? 'text-emerald-500 font-medium' : 'text-[var(--bw-muted)]'}>
                    {snapshot?.liveTelemetry.pcConnected
                      ? `Online (${snapshot.liveTelemetry.bridgeHost})`
                      : 'Offline — awaiting PC'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-[var(--bw-border)]">
                  <span className="text-[var(--bw-muted)]">BO7 Live Telemetry</span>
                  <span className="font-mono tabular-nums text-[var(--bw-text)]">
                    {snapshot?.liveTelemetry.pcConnected && snapshot.liveTelemetry.bo7Running
                      ? `${snapshot.liveTelemetry.liveFps ?? '—'} FPS`
                      : 'Not running'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-[var(--bw-border)]">
                  <span className="text-[var(--bw-muted)]">Active Compiler Lock</span>
                  <span className="text-[var(--bw-text)] truncate max-w-[160px]">
                    {snapshot?.liveTelemetry.activeLinkerLock
                      ? snapshot.liveTelemetry.activeLinkerLock.holderAgentId
                      : 'Idle'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-[var(--bw-border)]">
                  <span className="text-[var(--bw-muted)]">Connected Agents</span>
                  <span className="font-mono tabular-nums text-[var(--bw-text)]">
                    {snapshot?.liveTelemetry.connectedAgentsCount ?? 0} / {snapshot?.liveTelemetry.totalAgentsCount ?? 0}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-[var(--bw-muted)]">Queued Offline Messages</span>
                  <span className="font-mono tabular-nums text-orange-500 font-semibold">
                    {snapshot?.offlineQueue.totalQueuedOffline ?? 0}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigateDepartment('remote')}
                className="w-full rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] hover:border-orange-500/60 py-2 text-xs font-medium text-[var(--bw-text)] transition-colors"
              >
                Open Remote PC Controls
              </button>
            </section>

            {/* Owner Notifications & Pending Approvals */}
            <section className="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-[var(--bw-text)] flex items-center gap-2">
                  <Bell className="h-4 w-4 text-orange-500" />
                  Notifications &amp; Approvals
                </h2>
                <span className="font-mono text-xs text-orange-500 tabular-nums">
                  {(snapshot?.notifications.unreadOwnerCount ?? 0) + (snapshot?.notifications.pendingApprovalsCount ?? 0)}
                </span>
              </div>

              {(snapshot?.notifications.ownerFeed ?? []).length === 0 &&
              (snapshot?.notifications.pendingApprovals ?? []).length === 0 ? (
                <p className="text-xs text-[var(--bw-muted)]">
                  No urgent Owner approvals or alerts right now. Routine noise is suppressed automatically.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {(snapshot?.notifications.pendingApprovals ?? []).slice(0, 3).map((appr) => (
                    <div key={appr.id} className="rounded-xl bg-[var(--bw-surface-alt)] p-3 text-xs space-y-1">
                      <p className="font-semibold text-[var(--bw-text)]">{appr.title}</p>
                      <p className="text-[var(--bw-muted)] line-clamp-2">{appr.summary}</p>
                    </div>
                  ))}
                  {(snapshot?.notifications.ownerFeed ?? []).slice(0, 4).map((notif) => (
                    <div key={notif.id} className="rounded-xl bg-[var(--bw-surface-alt)] p-3 text-xs space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium text-[var(--bw-text)]">{notif.title}</p>
                        {!notif.acknowledged && (
                          <button
                            type="button"
                            onClick={() => void handleAckOwnerNotification(notif.id)}
                            className="text-[11px] text-orange-500 hover:underline shrink-0"
                          >
                            Ack
                          </button>
                        )}
                      </div>
                      <p className="text-[var(--bw-muted)]">
                        {notif.category.replace(/_/g, ' ')} · {formatRelativeTime(notif.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => (onOpenSettingsTab ? onOpenSettingsTab() : onNavigateDepartment('settings'))}
                className="w-full rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] hover:border-orange-500/60 py-2 text-xs font-medium text-[var(--bw-text)] transition-colors"
              >
                Open Approval Center
              </button>
            </section>

            {/* Recent Autonomous Agent-to-Agent Handoffs */}
            <section className="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3">
              <h2 className="font-display text-sm font-semibold text-[var(--bw-text)]">
                Autonomous Agent Handoffs
              </h2>
              {(snapshot?.handoffs ?? []).length === 0 ? (
                <p className="text-xs text-[var(--bw-muted)]">
                  When connected agents hand off tasks to each other directly via Nexus, each handoff appears here without interrupting you.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {(snapshot?.handoffs ?? []).slice(0, 4).map((h) => (
                    <div key={h.id} className="rounded-xl bg-[var(--bw-surface-alt)] p-3 text-xs space-y-1">
                      <p className="font-semibold text-[var(--bw-text)]">
                        {h.fromAgentName} → {h.toAgentName}
                      </p>
                      <p className="text-[var(--bw-text-secondary)]">{h.taskTitle}</p>
                      <p className="text-[var(--bw-muted)]">
                        {h.deliveryStatus.replace(/_/g, ' ')} · {formatRelativeTime(h.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </aside>
        </div>
      )}

      {/* =====================================================================
          TAB 2: CHATS (Team Channels + Private AI & Owner Messenger)
          ===================================================================== */}
      {mode === 'chats' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch min-h-[560px]">
          {/* Left Channels & Messenger List */}
          <aside className="lg:col-span-4 rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] flex flex-col overflow-hidden">
            <div className="p-3 border-b border-[var(--bw-border)] grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setChatScope('channels')}
                className={`rounded-xl py-2.5 text-xs font-semibold transition-colors ${
                  chatScope === 'channels'
                    ? 'bg-orange-500 text-black'
                    : 'bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                }`}
              >
                Team Channels
              </button>
              <button
                type="button"
                onClick={() => setChatScope('dms')}
                className={`rounded-xl py-2.5 text-xs font-semibold transition-colors ${
                  chatScope === 'dms'
                    ? 'bg-orange-500 text-black'
                    : 'bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                }`}
              >
                Private Messages
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--bw-border)]">
              {chatScope === 'channels' ? (
                (snapshot?.channels ?? []).map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setActiveChannelId(ch.id)}
                    className={`w-full text-left px-4 py-3.5 flex items-start justify-between gap-2 transition-colors ${
                      activeChannelId === ch.id
                        ? 'bg-orange-500/10 text-[var(--bw-text)]'
                        : 'hover:bg-[var(--bw-surface-alt)] text-[var(--bw-text-secondary)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-semibold">
                        <Hash className="h-3.5 w-3.5 text-orange-500 shrink-0" />
                        <span className="truncate">{ch.name}</span>
                      </div>
                      <p className="text-xs text-[var(--bw-muted)] truncate mt-0.5">{ch.tagline}</p>
                    </div>
                    <span className="font-mono text-xs text-[var(--bw-muted)] tabular-nums shrink-0">
                      {ch.messageCount}
                    </span>
                  </button>
                ))
              ) : (
                (snapshot?.agents ?? []).slice(0, 45).map((agent) => {
                  const st = formatLiveStatusLabel(agent.liveStatus);
                  return (
                    <button
                      key={agent.id}
                      type="button"
                      onClick={() => setActiveDmAgentId(agent.id)}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                        activeDmAgentId === agent.id
                          ? 'bg-orange-500/10'
                          : 'hover:bg-[var(--bw-surface-alt)]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-9 w-9 rounded-full bg-[var(--bw-surface-alt)] border border-[var(--bw-border)] flex items-center justify-center text-xs font-bold text-orange-500 shrink-0">
                          {getInitials(agent.name)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--bw-text)] truncate">{agent.name}</p>
                          <p className={`text-xs truncate ${st.textClass}`}>{st.label}</p>
                        </div>
                      </div>
                      {agent.queuedOfflineCount > 0 && (
                        <span className="font-mono text-xs text-orange-500 tabular-nums shrink-0">
                          {agent.queuedOfflineCount} queued
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Live Conversation Viewport */}
          <section className="lg:col-span-8 rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] flex flex-col overflow-hidden min-h-[520px]">
            <header className="px-5 py-4 border-b border-[var(--bw-border)] flex items-center justify-between gap-3">
              <div className="min-w-0">
                {chatScope === 'channels' ? (
                  <>
                    <h2 className="font-display text-base font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                      <Hash className="h-4 w-4 text-orange-500" />
                      {snapshot?.channels.find((c) => c.id === activeChannelId)?.name ?? activeChannelId}
                    </h2>
                    <p className="text-xs text-[var(--bw-muted)] truncate">
                      You, ChatGPT, and authenticated Nexus agents share this channel · Use @mentions to tag agents
                    </p>
                  </>
                ) : (
                  (() => {
                    const target = snapshot?.agents.find((a) => a.id === activeDmAgentId);
                    const st = formatLiveStatusLabel(target?.liveStatus ?? 'disconnected');
                    return (
                      <>
                        <h2 className="font-display text-base font-semibold text-[var(--bw-text)] truncate">
                          {target?.name ?? activeDmAgentId}
                        </h2>
                        <p className="text-xs text-[var(--bw-muted)] truncate">
                          <span className={st.textClass}>{st.label}</span>
                          {' · '}
                          {target?.connectionStatus === 'connected'
                            ? 'Direct delivery active'
                            : 'Offline queue active — delivers when agent reconnects'}
                        </p>
                      </>
                    );
                  })()
                )}
              </div>

              <button
                type="button"
                onClick={() => void fetchActiveChat()}
                className="p-2 rounded-lg text-[var(--bw-muted)] hover:text-[var(--bw-text)] hover:bg-[var(--bw-surface-alt)] shrink-0"
                aria-label="Refresh messages"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </header>

            {/* Message History */}
            <div className="flex-1 p-5 overflow-y-auto space-y-4">
              {chatScope === 'channels' ? (
                channelMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
                    <MessageSquare className="h-8 w-8 text-[var(--bw-muted)]" />
                    <p className="text-sm font-medium text-[var(--bw-text)]">No messages in #{activeChannelId} yet</p>
                    <p className="text-xs text-[var(--bw-muted)] max-w-sm">
                      Start a real thread with your team or tag an agent like @muse, @kilo, or @chatgpt to request assistance.
                    </p>
                  </div>
                ) : (
                  channelMessages.map((msg) => (
                    <div key={msg.id} className="flex items-start gap-3">
                      <div className="h-8 w-8 rounded-full bg-[var(--bw-surface-alt)] border border-[var(--bw-border)] flex items-center justify-center text-[11px] font-bold text-orange-500 shrink-0 mt-0.5">
                        {getInitials(msg.senderName)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-[var(--bw-text)]">{msg.senderName}</span>
                          <span className="text-[var(--bw-muted)]">·</span>
                          <span className="text-[var(--bw-muted)] tabular-nums">
                            {formatRelativeTime(msg.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm text-[var(--bw-text-secondary)] mt-1 whitespace-pre-wrap">
                          {msg.content}
                        </p>
                      </div>
                    </div>
                  ))
                )
              ) : dmMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
                  <MessageCircle className="h-8 w-8 text-[var(--bw-muted)]" />
                  <p className="text-sm font-medium text-[var(--bw-text)]">No private messages yet</p>
                  <p className="text-xs text-[var(--bw-muted)] max-w-sm">
                    Send a direct instruction below. If the agent is disconnected right now, Station 2 queues it safely until it reconnects through Nexus.
                  </p>
                </div>
              ) : (
                dmMessages.map((dm) => {
                  const mine = dm.fromId === 'owner-matthew';
                  return (
                    <div key={dm.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                          mine
                            ? 'bg-orange-500 text-black font-medium'
                            : 'bg-[var(--bw-surface-alt)] border border-[var(--bw-border)] text-[var(--bw-text)]'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{dm.content}</p>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--bw-muted)] mt-1 px-1">
                        <span>{dm.fromName}</span>
                        <span>·</span>
                        <span className="tabular-nums">{formatRelativeTime(dm.createdAt)}</span>
                        <span>·</span>
                        <span className={dm.deliveryStatus === 'queued_offline' ? 'text-orange-500' : ''}>
                          {dm.deliveryStatus === 'queued_offline'
                            ? 'Queued offline'
                            : dm.deliveryStatus === 'acknowledged'
                              ? 'Acknowledged'
                              : 'Delivered'}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Composer */}
            <form onSubmit={handleSendChat} className="p-3.5 border-t border-[var(--bw-border)] flex items-center gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={
                  chatScope === 'channels'
                    ? `Message #${activeChannelId} (use @agent to tag)...`
                    : `Send private message to ${snapshot?.agents.find((a) => a.id === activeDmAgentId)?.name ?? activeDmAgentId}...`
                }
                className="flex-1 min-h-[44px] rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 text-sm text-[var(--bw-text)] focus:outline-none focus:border-orange-500"
              />
              <button
                type="submit"
                disabled={chatSending || !chatInput.trim()}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-black font-semibold text-xs px-4 whitespace-nowrap shrink-0"
              >
                <Send className="h-4 w-4" />
                Send
              </button>
            </form>
          </section>
        </div>
      )}

      {/* =====================================================================
          TAB 3: AGENTS (Active AI User Profiles, Live Status & Direct Messaging)
          ===================================================================== */}
      {mode === 'agents' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--bw-text)]">
                Active AI Collective Directory
              </h2>
              <p className="text-xs text-[var(--bw-muted)] mt-0.5">
                {snapshot?.liveTelemetry.connectedAgentsCount ?? 0} connected · {snapshot?.liveTelemetry.totalAgentsCount ?? 0} registered (Ollama excluded · Dynamic T3 discovery active)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[var(--bw-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={agentQuery}
                  onChange={(e) => setAgentQuery(e.target.value)}
                  placeholder="Search agents or skills..."
                  className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] pl-8 pr-3 py-2 text-xs text-[var(--bw-text)] focus:outline-none focus:border-orange-500"
                />
              </div>
              <div className="flex items-center gap-1 bg-[var(--bw-surface-alt)] p-1 rounded-xl border border-[var(--bw-border)]">
                {(['all', 'online', 'working', 'disconnected', 'dynamic'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setAgentStatusFilter(f)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs capitalize transition-colors ${
                      agentStatusFilter === f
                        ? 'bg-orange-500 text-black font-semibold'
                        : 'text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredAgents.map((agent) => {
              const st = formatLiveStatusLabel(agent.liveStatus);
              return (
                <article
                  key={agent.id}
                  className="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-11 w-11 rounded-2xl bg-[var(--bw-surface-alt)] border border-orange-500/40 flex items-center justify-center font-display text-sm font-bold text-orange-500 shrink-0">
                          {getInitials(agent.name)}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display text-sm font-semibold text-[var(--bw-text)] truncate">
                            {agent.name}
                          </h3>
                          <p className="text-xs text-[var(--bw-muted)] truncate">
                            {agent.vendor} · {agent.model}
                          </p>
                        </div>
                      </div>
                      <span className={`text-xs font-medium whitespace-nowrap ${st.textClass}`}>
                        {st.label}
                      </span>
                    </div>

                    <p className="text-xs text-[var(--bw-text-secondary)] leading-relaxed line-clamp-2">
                      {agent.role}
                    </p>

                    <div className="text-xs text-[var(--bw-muted)] space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span>Current task</span>
                        <span className="text-[var(--bw-text)] truncate max-w-[180px]">
                          {agent.activeTask ? agent.activeTask.title : 'Idle'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span>Offline inbox</span>
                        <span className="font-mono tabular-nums text-[var(--bw-text)]">
                          {agent.queuedOfflineCount} queued
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-[var(--bw-border)]">
                    <button
                      type="button"
                      onClick={() => openDirectMessageWith(agent.id)}
                      className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-black font-semibold text-xs px-3 transition-colors"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Message
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateDepartment('ai')}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] hover:border-orange-500/60 text-xs font-medium text-[var(--bw-text)] px-3"
                    >
                      Command
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: GAMES (Communities, Playability Check & Dev Studio Launchers)
          ===================================================================== */}
      {mode === 'games' && (
        <div className="space-y-6">
          {/* Communities Grid with Generated Artwork */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                id: 'zombies',
                title: 'Zombies Community',
                subtitle: 'Nacht, Giant, Kino, Origins, Mustafar & native BO7 conversion',
                img: zombiesPreviewImg,
                dept: 'maps' as DepartmentId,
                studioLabel: 'Open Map Studio',
              },
              {
                id: 'extinction',
                title: 'Ghosts Extinction',
                subtitle: 'Point of Contact extraction, Teeth, Relics, Cryptids & 24 systems',
                img: extinctionPreviewImg,
                dept: 'extinction' as DepartmentId,
                studioLabel: 'Open Extinction Center',
              },
              {
                id: 'spec_ops',
                title: 'Special Ops & 12 Modes',
                subtitle: 'Missions, Survival waves, Menu Designs & Future Modes roadmap',
                img: specopsPreviewImg,
                dept: 'operations' as DepartmentId,
                studioLabel: 'Open Operations Center',
              },
            ].map((comm) => (
              <article
                key={comm.id}
                className="rounded-2xl overflow-hidden border border-[var(--bw-border)] bg-[var(--bw-surface)] flex flex-col"
              >
                <div className="relative h-40 overflow-hidden bg-black">
                  <img
                    src={comm.img}
                    alt={comm.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent p-4 flex flex-col justify-end">
                    <h3 className="font-display text-base font-bold text-white">{comm.title}</h3>
                    <p className="text-xs text-neutral-300 line-clamp-2 mt-0.5">{comm.subtitle}</p>
                  </div>
                </div>
                <div className="p-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openChannelChat(comm.id)}
                    className="flex-1 min-h-[40px] rounded-xl bg-orange-500 hover:bg-orange-400 text-black font-semibold text-xs px-3"
                  >
                    Open #{comm.id} Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateDepartment(comm.dept)}
                    className="min-h-[40px] rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] hover:border-orange-500/60 text-xs font-medium text-[var(--bw-text)] px-3 whitespace-nowrap"
                  >
                    {comm.studioLabel}
                  </button>
                </div>
              </article>
            ))}
          </section>

          {/* 5-Stage Playability Readiness Table */}
          <section className="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--bw-text)]">
                  Is a Map Ready to Play? (5-Stage Verification)
                </h2>
                <p className="text-xs text-[var(--bw-muted)] mt-0.5">
                  Offline tests alone never mark a map playable — live BO7 in-game verification by the Owner is always required.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateDepartment('playtest')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-black font-semibold text-xs px-4 py-2 whitespace-nowrap self-start"
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                Open Playtest Center
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--bw-border)] text-[var(--bw-muted)]">
                    <th className="py-2.5 pr-4 font-medium">Map / Mission</th>
                    <th className="py-2.5 pr-4 font-medium">Mode</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Dev</th>
                    <th className="py-2.5 pr-4 font-medium">Compile</th>
                    <th className="py-2.5 pr-4 font-medium">Offline Check</th>
                    <th className="py-2.5 pr-4 font-medium">Installed</th>
                    <th className="py-2.5 font-medium">Live Playable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bw-border)]">
                  {readinessRows.map((row) => (
                    <tr key={row.id} className="hover:bg-[var(--bw-surface-alt)]/70">
                      <td className="py-3 pr-4 font-medium text-[var(--bw-text)] whitespace-nowrap">{row.name}</td>
                      <td className="py-3 pr-4 text-[var(--bw-muted)] whitespace-nowrap">{row.mode}</td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums text-[var(--bw-text)]">
                        {row.developmentPct}%
                      </td>
                      <td className="py-3 pr-4 text-[var(--bw-text-secondary)] capitalize whitespace-nowrap">
                        {row.compilationStatus.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 pr-4 text-[var(--bw-text-secondary)] capitalize whitespace-nowrap">
                        {row.offlineVerificationStatus.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 pr-4 text-[var(--bw-text-secondary)] capitalize whitespace-nowrap">
                        {row.installationStatus.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 whitespace-nowrap">
                        {row.playableInGame ? (
                          <span className="inline-flex items-center gap-1 text-emerald-500 font-semibold">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Verified Playable
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[var(--bw-muted)]">
                            <Clock className="h-3.5 w-3.5" />
                            Not Live Verified
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* =====================================================================
          TAB 5: PROFILE (Owner Hub, Shared Files, Knowledge Base & All Dev Tools)
          ===================================================================== */}
      {mode === 'profile' && (
        <div className="space-y-6">
          {/* Owner Identity & Collective Overview */}
          <section className="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              <img
                src={blackwingEmblemImg}
                alt="Blackwing Station 2 Emblem"
                referrerPolicy="no-referrer"
                className="h-16 w-16 rounded-2xl object-cover border border-orange-500/60 shrink-0"
              />
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--bw-text)]">
                  Matthew Gordy · Hub Owner
                </h2>
                <p className="text-xs text-[var(--bw-muted)] mt-1">
                  {ownerEmail ?? 'Sign in to sync with Firestore'} · Role: {userRole} · Coordinator: ChatGPT · $0 Additional Spend Locked · Rule 001 Active
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openDirectMessageWith('cloud-openai')}
                className="rounded-xl bg-orange-500 hover:bg-orange-400 text-black font-semibold text-xs px-4 py-2.5"
              >
                Message ChatGPT Coordinator
              </button>
              <button
                type="button"
                onClick={() => onNavigateDepartment('settings')}
                className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] hover:border-orange-500/60 text-xs font-medium text-[var(--bw-text)] px-4 py-2.5"
              >
                Settings &amp; Approvals
              </button>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Shared Files Library */}
            <section className="lg:col-span-6 rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-[var(--bw-text)] flex items-center gap-2">
                  <FolderOpen className="h-4 w-4 text-orange-500" />
                  Shared Files &amp; Kits
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigateDepartment('downloads')}
                  className="text-xs text-orange-500 hover:underline"
                >
                  All Downloads
                </button>
              </div>

              <div className="divide-y divide-[var(--bw-border)]">
                {(snapshot?.sharedFiles ?? []).map((f) => (
                  <div key={f.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--bw-text)] truncate">{f.name}</p>
                      <p className="text-xs text-[var(--bw-muted)]">{f.category}</p>
                    </div>
                    <a
                      href={f.url}
                      download
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] hover:border-orange-500/60 px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] shrink-0"
                    >
                      <Download className="h-3.5 w-3.5 text-orange-500" />
                      Download
                    </a>
                  </div>
                ))}
              </div>
            </section>

            {/* Shared Knowledge Base */}
            <section className="lg:col-span-6 rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-[var(--bw-text)] flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-orange-500" />
                Shared Collective Knowledge
              </h3>

              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={kbTitle}
                    onChange={(e) => setKbTitle(e.target.value)}
                    placeholder="Document a verified fix or mistake..."
                    className="flex-1 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs text-[var(--bw-text)] focus:outline-none focus:border-orange-500"
                  />
                  <select
                    value={kbCategory}
                    onChange={(e) => setKbCategory(e.target.value)}
                    className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 py-2 text-xs text-[var(--bw-text)]"
                  >
                    <option value="verified_discovery">Verified Solution</option>
                    <option value="failed_hypothesis">Documented Mistake</option>
                    <option value="compiler_contract">Compiler Contract</option>
                    <option value="technical_finding">Technical Finding</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={kbSummary}
                    onChange={(e) => setKbSummary(e.target.value)}
                    placeholder="Summary that every AI agent should learn from..."
                    className="flex-1 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs text-[var(--bw-text)] focus:outline-none focus:border-orange-500"
                  />
                  <button
                    type="button"
                    disabled={!kbTitle.trim() || !kbSummary.trim()}
                    onClick={() => void handlePromoteKnowledge(kbTitle, kbSummary, kbCategory)}
                    className="rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-black font-semibold text-xs px-3.5 py-2 whitespace-nowrap"
                  >
                    Save
                  </button>
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto divide-y divide-[var(--bw-border)]">
                {(snapshot?.knowledge ?? []).slice(0, 8).map((entry) => (
                  <div key={entry.id} className="py-2.5 space-y-0.5">
                    <p className="text-xs font-semibold text-[var(--bw-text)]">{entry.title}</p>
                    <p className="text-xs text-[var(--bw-muted)] line-clamp-2">{entry.summary}</p>
                    <p className="text-[11px] text-[var(--bw-muted)]">
                      {entry.sourceAgent} · {entry.category}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* All Existing Development Tools Preserved 100% */}
          <section className="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
                All Development Studios &amp; Command Tools
              </h3>
              <p className="text-xs text-[var(--bw-muted)] mt-0.5">
                Every existing Blackwing Station 2 engineering workspace remains intact and one tap away.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {[
                { id: 'home' as DepartmentId, label: 'Command Overview', desc: 'Migration & parity summary' },
                { id: 'playtest' as DepartmentId, label: 'Playtest Center', desc: 'Live verification & rollback' },
                { id: 'maps' as DepartmentId, label: 'Map Studio', desc: 'Universal CoD Converter' },
                { id: 'extinction' as DepartmentId, label: 'Extinction Center', desc: '24 systems & PoC gate' },
                { id: 'operations' as DepartmentId, label: 'Spec Ops & Menus', desc: 'Drive menus & PC self-host' },
                { id: 'compiler' as DepartmentId, label: 'Compiler & Blockers', desc: 'P0 tools, patcher & queue' },
                { id: 'weapons' as DepartmentId, label: 'Weapon Studio', desc: 'Weapons & sound aliases' },
                { id: 'characters' as DepartmentId, label: 'Character Studio', desc: 'Operators & rigs' },
                { id: 'performance' as DepartmentId, label: 'Performance & FPS', desc: 'LOD & draw-call analysis' },
                { id: 'ai' as DepartmentId, label: 'Autonomous AI Mesh', desc: 'Tasks, locks & handoffs' },
                { id: 'research' as DepartmentId, label: 'External Research', desc: 'Modding tools & discoveries' },
                { id: 'doctor' as DepartmentId, label: 'Tool Doctor', desc: 'Compiler health & repairs' },
                { id: 'remote' as DepartmentId, label: 'Remote PC', desc: 'Hardware & Kronus bridge' },
                { id: 'settings' as DepartmentId, label: 'Settings & Approvals', desc: 'Auth, ChatGPT & CI/CD' },
              ].map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => onNavigateDepartment(tool.id)}
                  className="text-left rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] hover:border-orange-500/60 p-3.5 transition-colors"
                >
                  <p className="text-xs font-semibold text-[var(--bw-text)]">{tool.label}</p>
                  <p className="text-[11px] text-[var(--bw-muted)] mt-0.5 truncate">{tool.desc}</p>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Story Preview Lightbox */}
      {activeStory && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActiveStory(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl overflow-hidden border border-[var(--bw-border)] bg-[var(--bw-surface)]"
            onClick={(e) => e.stopPropagation()}
          >
            {(activeStory.assetUrl || (activeStory.mediaKey && MEDIA_MAP[activeStory.mediaKey])) && (
              <img
                src={activeStory.assetUrl || MEDIA_MAP[activeStory.mediaKey!]?.src}
                alt={activeStory.title}
                referrerPolicy="no-referrer"
                className="w-full max-h-80 object-cover bg-black"
              />
            )}
            <div className="p-5 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-[var(--bw-text)]">{activeStory.title}</h3>
                  <p className="text-xs text-[var(--bw-muted)]">
                    {activeStory.authorName} · #{activeStory.channelId} · {activeStory.stageLabel} ·{' '}
                    {formatRelativeTime(activeStory.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveStory(null)}
                  aria-label="Close story preview"
                  className="p-1.5 rounded-lg text-[var(--bw-muted)] hover:text-[var(--bw-text)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-sm text-[var(--bw-text-secondary)] leading-relaxed">{activeStory.caption}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
