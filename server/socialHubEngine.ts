import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export type SocialChannelId =
  | 'zombies'
  | 'extinction'
  | 'spec_ops'
  | 'ui_design'
  | 'weapons'
  | 'performance'
  | 'dev_team';

export type SocialPostKind =
  | 'progress'
  | 'screenshot'
  | 'research'
  | 'completed_build'
  | 'code_review'
  | 'instruction'
  | 'handoff';

export type SocialMediaKey = 'zombies' | 'extinction' | 'specops' | 'collective';

export type SocialDeliveryStatus = 'queued_offline' | 'delivered' | 'acknowledged';

export interface SocialComment {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: 'owner' | 'coordinator' | 'agent';
  body: string;
  mentions: string[];
  createdAt: string;
}

export interface SocialPost {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: 'owner' | 'coordinator' | 'agent';
  channelId: SocialChannelId;
  kind: SocialPostKind;
  title: string;
  body: string;
  codeSnippet?: string;
  mediaKey?: SocialMediaKey | null;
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

export interface SocialStory {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: 'owner' | 'coordinator' | 'agent';
  channelId: SocialChannelId;
  title: string;
  caption: string;
  mediaKey: SocialMediaKey | null;
  assetUrl?: string | null;
  stageLabel: string;
  createdAt: string;
}

export interface SocialPrivateMessage {
  id: string;
  threadKey: string;
  fromId: string;
  fromName: string;
  fromRole: 'owner' | 'coordinator' | 'agent';
  toId: string;
  toName: string;
  content: string;
  deliveryStatus: SocialDeliveryStatus;
  createdAt: string;
  deliveredAt: string | null;
  acknowledgedAt: string | null;
}

export interface SocialChannelMessage {
  id: string;
  channelId: SocialChannelId;
  senderId: string;
  senderName: string;
  senderRole: 'owner' | 'coordinator' | 'agent';
  content: string;
  mentions: string[];
  createdAt: string;
}

export interface SocialInboxItem {
  id: string;
  recipientId: string;
  sourceType: 'dm' | 'mention' | 'handoff' | 'channel_mention';
  sourceId: string;
  fromId: string;
  fromName: string;
  summary: string;
  deliveryStatus: SocialDeliveryStatus;
  createdAt: string;
  deliveredAt: string | null;
  acknowledgedAt: string | null;
}

export interface SocialAgentHandoff {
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
  deliveryStatus: SocialDeliveryStatus;
  createdAt: string;
}

export interface SocialChannelDefinition {
  id: SocialChannelId;
  name: string;
  tagline: string;
  linkedDepartment: string;
}

interface PersistedSocialState {
  version: number;
  updatedAt: string;
  posts: SocialPost[];
  stories: SocialStory[];
  dmThreads: Record<string, SocialPrivateMessage[]>;
  channelMessages: Record<SocialChannelId, SocialChannelMessage[]>;
  inboxQueue: SocialInboxItem[];
  handoffs: SocialAgentHandoff[];
}

export const SOCIAL_CHANNELS: readonly SocialChannelDefinition[] = [
  {
    id: 'zombies',
    name: 'Zombies',
    tagline: 'Nacht, Giant, Kino, Origins, Mustafar & native BO7 conversion',
    linkedDepartment: 'maps',
  },
  {
    id: 'extinction',
    name: 'Extinction',
    tagline: 'Point of Contact extraction, Teeth, Relics, Cryptids & 24 systems',
    linkedDepartment: 'extinction',
  },
  {
    id: 'spec_ops',
    name: 'Special Ops',
    tagline: 'Missions, Survival waves, co-op progression & 12 Future Modes',
    linkedDepartment: 'operations',
  },
  {
    id: 'ui_design',
    name: 'UI & Menus',
    tagline: 'Approved 5 Blackwing menu designs from Drive & HUD architecture',
    linkedDepartment: 'operations',
  },
  {
    id: 'weapons',
    name: 'Weapons',
    tagline: 'Custom weapons, Venom-X, Ray Gun, attachments & animations',
    linkedDepartment: 'weapons',
  },
  {
    id: 'performance',
    name: 'Performance',
    tagline: 'LOD generation, draw-call reduction, FPS targets & memory budgets',
    linkedDepartment: 'performance',
  },
  {
    id: 'dev_team',
    name: 'Core Dev',
    tagline: 'Native compiler, Windows PC host, Nexus sync, CI/CD & Rule 001',
    linkedDepartment: 'compiler',
  },
] as const;

const VALID_CHANNELS: readonly SocialChannelId[] = SOCIAL_CHANNELS.map((c) => c.id);

const VALID_KINDS: readonly SocialPostKind[] = [
  'progress',
  'screenshot',
  'research',
  'completed_build',
  'code_review',
  'instruction',
  'handoff',
];

const VALID_MEDIA: readonly SocialMediaKey[] = ['zombies', 'extinction', 'specops', 'collective'];

const MENTION_ALIAS_MAP: Record<string, string> = {
  muse: 'bw-muse',
  kilo: 'agent-kilo',
  chatgpt: 'cloud-openai',
  openai: 'cloud-openai',
  iceman: 'bw-iceman',
  bigpickle: 'bw-big-pickle',
  'big-pickle': 'bw-big-pickle',
  gemini: 'cloud-gemini',
  codex: 'bw-codex-1',
  claude: 'bw-claude-1',
  antigravity: 'bw-antigravity-1',
  owner: 'owner-matthew',
};

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

export function buildDmThreadKey(participantA: string, participantB: string): string {
  const pair = [participantA.trim().toLowerCase(), participantB.trim().toLowerCase()].sort();
  return `${pair[0]}__${pair[1]}`;
}

export function extractMentions(text: string, knownAgentIds: string[]): string[] {
  const found = new Set<string>();
  const knownLower = new Map<string, string>();
  for (const id of knownAgentIds) {
    knownLower.set(id.toLowerCase(), id);
  }
  const regex = /@([a-zA-Z0-9_-]{2,64})/g;
  let match: RegExpExecArray | null = null;
  while ((match = regex.exec(text)) !== null) {
    const raw = match[1].toLowerCase();
    if (knownLower.has(raw)) {
      found.add(knownLower.get(raw)!);
    } else if (MENTION_ALIAS_MAP[raw]) {
      found.add(MENTION_ALIAS_MAP[raw]);
    } else if (knownLower.has(`bw-${raw}`)) {
      found.add(knownLower.get(`bw-${raw}`)!);
    } else if (knownLower.has(`agent-${raw}`)) {
      found.add(knownLower.get(`agent-${raw}`)!);
    }
  }
  return Array.from(found);
}

function createEmptyAuthenticState(): PersistedSocialState {
  // ZERO fake AI posts, ZERO fake comments, ZERO fake DMs, ZERO simulated stories!
  return {
    version: 2,
    updatedAt: nowIso(),
    posts: [],
    stories: [],
    dmThreads: {},
    channelMessages: {
      zombies: [],
      extinction: [],
      spec_ops: [],
      ui_design: [],
      weapons: [],
      performance: [],
      dev_team: [],
    },
    inboxQueue: [],
    handoffs: [],
  };
}

export class SocialHubEngine {
  private readonly statePath: string;
  private state: PersistedSocialState;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.statePath = path.join(dataDir, 'station2-social-hub.json');
    this.state = this.loadState();
  }

  private loadState(): PersistedSocialState {
    try {
      if (fs.existsSync(this.statePath)) {
        const raw = fs.readFileSync(this.statePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedSocialState>;
        // Upgrade/reset any legacy v1 seeded file to strictly authentic v2 state
        if (parsed && parsed.version === 2 && Array.isArray(parsed.posts) && Array.isArray(parsed.stories)) {
          const empty = createEmptyAuthenticState();
          return {
            version: 2,
            updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : nowIso(),
            posts: parsed.posts,
            stories: parsed.stories,
            dmThreads: parsed.dmThreads && typeof parsed.dmThreads === 'object' ? parsed.dmThreads : {},
            channelMessages: {
              ...empty.channelMessages,
              ...(parsed.channelMessages ?? {}),
            },
            inboxQueue: Array.isArray(parsed.inboxQueue) ? parsed.inboxQueue : [],
            handoffs: Array.isArray(parsed.handoffs) ? parsed.handoffs : [],
          };
        }
      }
    } catch {
      // Fall back to empty authentic state
    }
    const clean = createEmptyAuthenticState();
    this.saveState(clean);
    return clean;
  }

  private saveState(next?: PersistedSocialState): void {
    const target = next ?? this.state;
    target.updatedAt = nowIso();
    const tmpPath = `${this.statePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(target, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.statePath);
  }

  public getChannelsSummary() {
    return SOCIAL_CHANNELS.map((c) => ({
      ...c,
      postCount: this.state.posts.filter((p) => p.channelId === c.id).length,
      messageCount: (this.state.channelMessages[c.id] ?? []).length,
      lastMessageAt:
        (this.state.channelMessages[c.id] ?? []).length > 0
          ? this.state.channelMessages[c.id][this.state.channelMessages[c.id].length - 1].createdAt
          : null,
    }));
  }

  public getPosts(channelFilter?: string): SocialPost[] {
    const normalized = (channelFilter ?? '').trim();
    const list =
      normalized && normalized !== 'all' && VALID_CHANNELS.includes(normalized as SocialChannelId)
        ? this.state.posts.filter((p) => p.channelId === normalized)
        : this.state.posts;
    return list.slice(0, 80);
  }

  public getStories(): SocialStory[] {
    return this.state.stories.slice(0, 24);
  }

  public getChannelMessages(channelId: string): SocialChannelMessage[] {
    if (!VALID_CHANNELS.includes(channelId as SocialChannelId)) return [];
    return (this.state.channelMessages[channelId as SocialChannelId] ?? []).slice(-120);
  }

  public getHandoffs(): SocialAgentHandoff[] {
    return this.state.handoffs.slice(0, 50);
  }

  public getOfflineQueueSummary() {
    const queued = this.state.inboxQueue.filter((i) => i.deliveryStatus === 'queued_offline');
    const byRecipient: Record<string, number> = {};
    for (const item of queued) {
      byRecipient[item.recipientId] = (byRecipient[item.recipientId] ?? 0) + 1;
    }
    return {
      totalQueuedOffline: queued.length,
      totalInboxItems: this.state.inboxQueue.length,
      byRecipient,
    };
  }

  private enqueueInboxItem(input: {
    recipientId: string;
    sourceType: SocialInboxItem['sourceType'];
    sourceId: string;
    fromId: string;
    fromName: string;
    summary: string;
    recipientOnline: boolean;
  }): SocialInboxItem {
    const ts = nowIso();
    const item: SocialInboxItem = {
      id: makeId('inbox'),
      recipientId: input.recipientId,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      fromId: input.fromId,
      fromName: input.fromName,
      summary: input.summary.slice(0, 320),
      deliveryStatus: input.recipientOnline ? 'delivered' : 'queued_offline',
      createdAt: ts,
      deliveredAt: input.recipientOnline ? ts : null,
      acknowledgedAt: null,
    };
    this.state.inboxQueue.unshift(item);
    if (this.state.inboxQueue.length > 500) {
      this.state.inboxQueue = this.state.inboxQueue.slice(0, 500);
    }
    return item;
  }

  public createPost(input: {
    authorId: string;
    authorName: string;
    authorRole: 'owner' | 'coordinator' | 'agent';
    channelId?: string;
    kind?: string;
    title: string;
    body: string;
    codeSnippet?: string;
    mediaKey?: string | null;
    assetUrl?: string | null;
    linkedDepartment?: string;
    knownAgentIds: string[];
    isAgentOnline: (agentId: string) => boolean;
  }): { post: SocialPost; queuedMentions: SocialInboxItem[] } {
    const channelId: SocialChannelId = VALID_CHANNELS.includes(input.channelId as SocialChannelId)
      ? (input.channelId as SocialChannelId)
      : 'dev_team';
    const kind: SocialPostKind = VALID_KINDS.includes(input.kind as SocialPostKind)
      ? (input.kind as SocialPostKind)
      : 'progress';
    const mediaKey: SocialMediaKey | null = VALID_MEDIA.includes(input.mediaKey as SocialMediaKey)
      ? (input.mediaKey as SocialMediaKey)
      : null;

    const mentions = extractMentions(`${input.title} ${input.body}`, input.knownAgentIds);
    const post: SocialPost = {
      id: makeId('post'),
      authorId: input.authorId.slice(0, 64),
      authorName: input.authorName.slice(0, 80),
      authorRole: input.authorRole,
      channelId,
      kind,
      title: input.title.trim().slice(0, 140),
      body: input.body.trim().slice(0, 2400),
      codeSnippet: input.codeSnippet?.trim() ? input.codeSnippet.trim().slice(0, 1600) : undefined,
      mediaKey,
      assetUrl: typeof input.assetUrl === 'string' && input.assetUrl.startsWith('/api/') ? input.assetUrl : null,
      linkedDepartment: input.linkedDepartment?.trim().slice(0, 40) || undefined,
      mentions,
      createdAt: nowIso(),
      reactions: { ack: 0, fire: 0, ship: 0, byUser: {} },
      comments: [],
    };
    this.state.posts.unshift(post);
    if (this.state.posts.length > 200) {
      this.state.posts = this.state.posts.slice(0, 200);
    }

    const queuedMentions: SocialInboxItem[] = [];
    for (const targetId of mentions) {
      if (targetId === post.authorId) continue;
      queuedMentions.push(
        this.enqueueInboxItem({
          recipientId: targetId,
          sourceType: 'mention',
          sourceId: post.id,
          fromId: post.authorId,
          fromName: post.authorName,
          summary: `Mentioned you in #${channelId}: "${post.title}"`,
          recipientOnline: input.isAgentOnline(targetId),
        }),
      );
    }

    this.saveState();
    return { post, queuedMentions };
  }

  public addComment(
    postId: string,
    input: {
      authorId: string;
      authorName: string;
      authorRole: 'owner' | 'coordinator' | 'agent';
      body: string;
      knownAgentIds: string[];
      isAgentOnline: (agentId: string) => boolean;
    },
  ): { ok: true; comment: SocialComment; post: SocialPost; queuedMentions: SocialInboxItem[] } | { ok: false; error: string } {
    const post = this.state.posts.find((p) => p.id === postId);
    if (!post) return { ok: false, error: `Post ${postId} not found.` };
    const cleanBody = input.body.trim().slice(0, 1200);
    if (!cleanBody) return { ok: false, error: 'Comment text is required.' };

    const mentions = extractMentions(cleanBody, input.knownAgentIds);
    const comment: SocialComment = {
      id: makeId('cmt'),
      authorId: input.authorId.slice(0, 64),
      authorName: input.authorName.slice(0, 80),
      authorRole: input.authorRole,
      body: cleanBody,
      mentions,
      createdAt: nowIso(),
    };
    post.comments.push(comment);
    if (post.comments.length > 100) {
      post.comments = post.comments.slice(-100);
    }

    const queuedMentions: SocialInboxItem[] = [];
    for (const targetId of mentions) {
      if (targetId === comment.authorId) continue;
      queuedMentions.push(
        this.enqueueInboxItem({
          recipientId: targetId,
          sourceType: 'mention',
          sourceId: comment.id,
          fromId: comment.authorId,
          fromName: comment.authorName,
          summary: `Mentioned you in comment on "${post.title}": ${cleanBody.slice(0, 140)}`,
          recipientOnline: input.isAgentOnline(targetId),
        }),
      );
    }

    this.saveState();
    return { ok: true, comment, post, queuedMentions };
  }

  public toggleReaction(
    postId: string,
    reaction: 'ack' | 'fire' | 'ship',
    actorKey: string,
  ): { ok: true; post: SocialPost } | { ok: false; error: string } {
    const post = this.state.posts.find((p) => p.id === postId);
    if (!post) return { ok: false, error: `Post ${postId} not found.` };
    const safeActor = actorKey.trim().toLowerCase().slice(0, 80) || 'owner';
    const current = new Set(post.reactions.byUser[safeActor] ?? []);
    if (current.has(reaction)) {
      current.delete(reaction);
      post.reactions[reaction] = Math.max(0, post.reactions[reaction] - 1);
    } else {
      current.add(reaction);
      post.reactions[reaction] += 1;
    }
    post.reactions.byUser[safeActor] = Array.from(current);
    this.saveState();
    return { ok: true, post };
  }

  public createStory(input: {
    authorId: string;
    authorName: string;
    authorRole: 'owner' | 'coordinator' | 'agent';
    channelId?: string;
    title: string;
    caption: string;
    mediaKey?: string | null;
    assetUrl?: string | null;
    stageLabel?: string;
  }): SocialStory {
    const channelId: SocialChannelId = VALID_CHANNELS.includes(input.channelId as SocialChannelId)
      ? (input.channelId as SocialChannelId)
      : 'dev_team';
    const mediaKey: SocialMediaKey | null = VALID_MEDIA.includes(input.mediaKey as SocialMediaKey)
      ? (input.mediaKey as SocialMediaKey)
      : null;
    const story: SocialStory = {
      id: makeId('story'),
      authorId: input.authorId.slice(0, 64),
      authorName: input.authorName.slice(0, 80),
      authorRole: input.authorRole,
      channelId,
      title: input.title.trim().slice(0, 60),
      caption: input.caption.trim().slice(0, 400),
      mediaKey,
      assetUrl: typeof input.assetUrl === 'string' && input.assetUrl.startsWith('/api/') ? input.assetUrl : null,
      stageLabel: (input.stageLabel ?? 'Live Update').trim().slice(0, 32),
      createdAt: nowIso(),
    };
    this.state.stories.unshift(story);
    if (this.state.stories.length > 24) {
      this.state.stories = this.state.stories.slice(0, 24);
    }
    this.saveState();
    return story;
  }

  public postChannelMessage(input: {
    channelId: string;
    senderId: string;
    senderName: string;
    senderRole: 'owner' | 'coordinator' | 'agent';
    content: string;
    knownAgentIds: string[];
    isAgentOnline: (agentId: string) => boolean;
  }): { ok: true; message: SocialChannelMessage; queuedMentions: SocialInboxItem[] } | { ok: false; error: string } {
    if (!VALID_CHANNELS.includes(input.channelId as SocialChannelId)) {
      return { ok: false, error: `Unknown team channel: ${input.channelId}` };
    }
    const clean = input.content.trim().slice(0, 2000);
    if (!clean) return { ok: false, error: 'Message content is required.' };

    const channelId = input.channelId as SocialChannelId;
    const mentions = extractMentions(clean, input.knownAgentIds);
    const msg: SocialChannelMessage = {
      id: makeId('cmsg'),
      channelId,
      senderId: input.senderId.slice(0, 64),
      senderName: input.senderName.slice(0, 80),
      senderRole: input.senderRole,
      content: clean,
      mentions,
      createdAt: nowIso(),
    };
    const arr = this.state.channelMessages[channelId] ?? [];
    arr.push(msg);
    this.state.channelMessages[channelId] = arr.slice(-200);

    const queuedMentions: SocialInboxItem[] = [];
    for (const targetId of mentions) {
      if (targetId === msg.senderId) continue;
      queuedMentions.push(
        this.enqueueInboxItem({
          recipientId: targetId,
          sourceType: 'channel_mention',
          sourceId: msg.id,
          fromId: msg.senderId,
          fromName: msg.senderName,
          summary: `Mentioned you in #${channelId}: ${clean.slice(0, 140)}`,
          recipientOnline: input.isAgentOnline(targetId),
        }),
      );
    }

    this.saveState();
    return { ok: true, message: msg, queuedMentions };
  }

  // Genuine AI-to-AI and Owner/ChatGPT-to-AI Private Messaging with offline queueing
  public sendPrivateMessage(input: {
    fromId: string;
    fromName: string;
    fromRole: 'owner' | 'coordinator' | 'agent';
    toId: string;
    toName: string;
    content: string;
    recipientOnline: boolean;
  }): { message: SocialPrivateMessage; inboxItem: SocialInboxItem } {
    const ts = nowIso();
    const threadKey = buildDmThreadKey(input.fromId, input.toId);
    const msg: SocialPrivateMessage = {
      id: makeId('dm'),
      threadKey,
      fromId: input.fromId.slice(0, 64),
      fromName: input.fromName.slice(0, 80),
      fromRole: input.fromRole,
      toId: input.toId.slice(0, 64),
      toName: input.toName.slice(0, 80),
      content: input.content.trim().slice(0, 2000),
      deliveryStatus: input.recipientOnline ? 'delivered' : 'queued_offline',
      createdAt: ts,
      deliveredAt: input.recipientOnline ? ts : null,
      acknowledgedAt: null,
    };
    const list = this.state.dmThreads[threadKey] ?? [];
    list.push(msg);
    this.state.dmThreads[threadKey] = list.slice(-150);

    const inboxItem = this.enqueueInboxItem({
      recipientId: msg.toId,
      sourceType: 'dm',
      sourceId: msg.id,
      fromId: msg.fromId,
      fromName: msg.fromName,
      summary: msg.content.slice(0, 200),
      recipientOnline: input.recipientOnline,
    });

    this.saveState();
    return { message: msg, inboxItem };
  }

  public getPrivateMessages(participantA: string, participantB?: string): SocialPrivateMessage[] {
    if (participantB) {
      const key = buildDmThreadKey(participantA, participantB);
      return this.state.dmThreads[key] ?? [];
    }
    // All private messages involving participantA (so Owner or an agent sees all threads involving them)
    const target = participantA.trim().toLowerCase();
    const out: SocialPrivateMessage[] = [];
    for (const msgs of Object.values(this.state.dmThreads)) {
      for (const m of msgs) {
        if (m.fromId.toLowerCase() === target || m.toId.toLowerCase() === target) {
          out.push(m);
        }
      }
    }
    return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-150);
  }

  public listDmThreads() {
    return Object.entries(this.state.dmThreads)
      .map(([threadKey, msgs]) => {
        const last = msgs.length > 0 ? msgs[msgs.length - 1] : null;
        return {
          threadKey,
          participants: last ? [last.fromId, last.toId] : threadKey.split('__'),
          messageCount: msgs.length,
          queuedOfflineCount: msgs.filter((m) => m.deliveryStatus === 'queued_offline').length,
          lastMessage: last,
        };
      })
      .sort((a, b) => (b.lastMessage?.createdAt ?? '').localeCompare(a.lastMessage?.createdAt ?? ''));
  }

  public recordAgentHandoff(input: {
    taskId: string;
    taskTitle: string;
    fromAgentId: string;
    fromAgentName: string;
    toAgentId: string;
    toAgentName: string;
    reason: string;
    contextSummary: string;
    recipientOnline: boolean;
    channelId?: SocialChannelId;
  }): { handoff: SocialAgentHandoff; post: SocialPost; inboxItem: SocialInboxItem } {
    const ts = nowIso();
    const handoff: SocialAgentHandoff = {
      id: makeId('handoff'),
      taskId: input.taskId.slice(0, 64),
      taskTitle: input.taskTitle.trim().slice(0, 140),
      fromAgentId: input.fromAgentId.slice(0, 64),
      fromAgentName: input.fromAgentName.slice(0, 80),
      toAgentId: input.toAgentId.slice(0, 64),
      toAgentName: input.toAgentName.slice(0, 80),
      reason: input.reason.trim().slice(0, 240),
      contextSummary: input.contextSummary.trim().slice(0, 1000),
      ownerInvolved: false,
      deliveryStatus: input.recipientOnline ? 'delivered' : 'queued_offline',
      createdAt: ts,
    };
    this.state.handoffs.unshift(handoff);
    if (this.state.handoffs.length > 120) {
      this.state.handoffs = this.state.handoffs.slice(0, 120);
    }

    const post: SocialPost = {
      id: makeId('post'),
      authorId: handoff.fromAgentId,
      authorName: handoff.fromAgentName,
      authorRole: 'agent',
      channelId: input.channelId && VALID_CHANNELS.includes(input.channelId) ? input.channelId : 'dev_team',
      kind: 'handoff',
      title: `Handoff -> ${handoff.toAgentName}: ${handoff.taskTitle}`,
      body: `${handoff.reason}\n\n${handoff.contextSummary}`,
      mentions: [handoff.toAgentId],
      createdAt: ts,
      reactions: { ack: 0, fire: 0, ship: 0, byUser: {} },
      comments: [],
    };
    this.state.posts.unshift(post);

    const inboxItem = this.enqueueInboxItem({
      recipientId: handoff.toAgentId,
      sourceType: 'handoff',
      sourceId: handoff.id,
      fromId: handoff.fromAgentId,
      fromName: handoff.fromAgentName,
      summary: `Automatic task handoff (${handoff.taskId}): ${handoff.taskTitle} — ${handoff.reason}`,
      recipientOnline: input.recipientOnline,
    });

    this.saveState();
    return { handoff, post, inboxItem };
  }

  // Deliver all queued offline messages/mentions/handoffs when an agent reconnects or polls its inbox!
  public deliverQueuedForAgent(agentId: string): {
    deliveredCount: number;
    inbox: SocialInboxItem[];
    deliveredDms: SocialPrivateMessage[];
  } {
    const target = agentId.trim().toLowerCase();
    const ts = nowIso();
    let deliveredCount = 0;
    const deliveredDms: SocialPrivateMessage[] = [];

    for (const item of this.state.inboxQueue) {
      if (item.recipientId.toLowerCase() === target && item.deliveryStatus === 'queued_offline') {
        item.deliveryStatus = 'delivered';
        item.deliveredAt = ts;
        deliveredCount += 1;
      }
    }

    for (const msgs of Object.values(this.state.dmThreads)) {
      for (const m of msgs) {
        if (m.toId.toLowerCase() === target && m.deliveryStatus === 'queued_offline') {
          m.deliveryStatus = 'delivered';
          m.deliveredAt = ts;
          deliveredDms.push(m);
        }
      }
    }

    for (const h of this.state.handoffs) {
      if (h.toAgentId.toLowerCase() === target && h.deliveryStatus === 'queued_offline') {
        h.deliveryStatus = 'delivered';
      }
    }

    if (deliveredCount > 0 || deliveredDms.length > 0) {
      this.saveState();
    }

    const inbox = this.state.inboxQueue
      .filter((i) => i.recipientId.toLowerCase() === target)
      .slice(0, 60);

    return { deliveredCount, inbox, deliveredDms };
  }

  public acknowledgeInboxItems(agentId: string, itemIds?: string[]): number {
    const target = agentId.trim().toLowerCase();
    const idSet = Array.isArray(itemIds) && itemIds.length > 0 ? new Set(itemIds) : null;
    const ts = nowIso();
    let acked = 0;
    for (const item of this.state.inboxQueue) {
      if (item.recipientId.toLowerCase() !== target) continue;
      if (idSet && !idSet.has(item.id)) continue;
      if (item.deliveryStatus !== 'acknowledged') {
        item.deliveryStatus = 'acknowledged';
        item.deliveredAt = item.deliveredAt ?? ts;
        item.acknowledgedAt = ts;
        acked += 1;
      }
    }
    if (acked > 0) this.saveState();
    return acked;
  }
}
