import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Filter,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

export type ResearchCategory =
  | 'ghosts'
  | 'zombies'
  | 'native_compiler'
  | 'fps'
  | 'weapons'
  | 'characters'
  | 'ai_integration'
  | 'map_development';

export type ResearchSourceType =
  | 'github'
  | 'docs'
  | 'modding_community'
  | 'discord';

interface ResearchAgentAssignment {
  agentId: string;
  agentName: string;
  lane: string;
  assignedAt: string;
  assignedBy: string;
  dedupeKey: string;
}

interface ResearchDiscoveryItem {
  id: string;
  fingerprint: string;
  title: string;
  summary: string;
  sourceType: ResearchSourceType;
  sourceName: string;
  sourceUrl: string;
  categories: ResearchCategory[];
  isGenuinelyNew: boolean;
  acknowledgedByOwner: boolean;
  firstDiscoveredAt: string;
  lastVerifiedAt: string;
  compatibility: {
    status: 'compatible' | 'partial_adaptation_needed' | 'incompatible' | 'pending_review';
    targetEngine: string;
    rule001Safe: boolean;
    testedOn: string;
    notes: string;
  };
  assignedAgents: ResearchAgentAssignment[];
  potentialBenefits: string[];
  unresolvedBlockers: string[];
  implementationProgress: {
    pct: number;
    stage: string;
    lastUpdateNote: string;
  };
  readOnlyLocked: boolean;
  securityReviewState: 'read_only_only' | 'pending_owner_review' | 'approved_isolated_sandbox' | 'rejected';
  approvalRequestId: string | null;
  upstreamVersion?: string | null;
  localVersion?: string | null;
  pipelineStage?: 'research' | 'assigned' | 'implementing' | 'verifying' | 'completed';
  implementationOutcome?: string | null;
}

interface DailyResearchSummaryConfig {
  enabled: boolean;
  scheduleTime: string;
  timezone: string;
  nextScheduledAt: string | null;
  sources: {
    publicGithubRepos: boolean;
    developerDocs: boolean;
    moddingCommunities: boolean;
    accessibleDiscordAnnouncements: boolean;
  };
  watchedCategories: ResearchCategory[];
  readOnlyByDefault: true;
  requireReviewBeforeInstall: true;
  zeroSpendLocked: true;
  rule001Enforced: true;
  updatedAt: string;
  updatedBy: string;
}

interface DailyResearchDigest {
  digestId: string;
  generatedAt: string;
  triggeredBy: string;
  sourcesCovered: ResearchSourceType[];
  totalDiscoveriesIndexed: number;
  genuinelyNewCount: number;
  duplicatesPreventedCount: number;
  pendingSecurityReviewCount: number;
  highlights: Array<{
    discoveryId: string;
    title: string;
    sourceType: ResearchSourceType;
    isGenuinelyNew: boolean;
    keyTakeaway: string;
  }>;
  sourceBreakdown: Record<ResearchSourceType, number>;
  liveGithubCheckNote: string;
}

interface BlockerPrioritySnapshot {
  updatedAt: string;
  recommendedFocus: string;
  honestVerificationNote: string;
  criticalBlockers: Array<{
    priority: number;
    id: string;
    blocker: string;
    needed: string;
    categories: ResearchCategory[];
    verified: boolean;
  }>;
  majorBlockers: Array<{
    id: string;
    blocker: string;
    remaining: string;
    categories: ResearchCategory[];
  }>;
  mapsWaitingGameplayTesting: Array<{
    mapId: string;
    map: string;
    remainingWork: string;
    gameplayVerified: false;
  }>;
}

interface ResearchCenterPayload {
  ok: boolean;
  endpoint: string;
  generatedAt: string;
  policy: {
    readOnlyByDefault: boolean;
    requireReviewBeforeInstallOrExec: boolean;
    rule001Enforced: boolean;
    zeroSpendLocked: boolean;
    duplicateAssignmentPreventionActive: boolean;
  };
  upstreamBridge: {
    attempted: boolean;
    connected: boolean;
    mergedCount: number;
    note: string;
  };
  summary: {
    totalDiscoveries: number;
    filteredCount: number;
    genuinelyNewCount: number;
    pendingReviewCount: number;
    assignedAgentsTotal: number;
    duplicatesPreventedCount: number;
    categoryCounts: Record<ResearchCategory, number>;
  };
  filters: {
    categories: Array<{ id: ResearchCategory; label: string; count: number }>;
    activeCategory: string;
    activeSourceType: string;
    onlyNew: boolean;
    query: string;
  };
  discoveries: ResearchDiscoveryItem[];
  dailySummaryConfig: DailyResearchSummaryConfig;
  latestDigest: DailyResearchDigest | null;
  blockerPriorities: BlockerPrioritySnapshot;
  preventedDuplicates: Array<{
    id: string;
    kind: 'assignment' | 'discovery';
    key: string;
    reason: string;
    attemptedBy: string;
    preventedAt: string;
  }>;
  coordination: {
    museLane: string;
    kiloLane: string;
    station2WebLane: string;
    nonConflictingFileLocksActive: boolean;
    lastVerifiedAt: string;
  };
}

const SOURCE_LABELS: Record<ResearchSourceType, string> = {
  github: 'Public GitHub',
  docs: 'Developer Docs',
  modding_community: 'Modding Community',
  discord: 'Discord Announcements',
};

const CATEGORY_LABELS: Record<ResearchCategory, string> = {
  ghosts: 'Ghosts',
  zombies: 'Zombies',
  native_compiler: 'Native Compiler',
  fps: 'FPS',
  weapons: 'Weapons',
  characters: 'Characters',
  ai_integration: 'AI Integration',
  map_development: 'Map Development',
};

const STAGE_LABELS: Record<string, string> = {
  read_only_cataloged: 'Read-Only Cataloged',
  compatibility_checked: 'Compatibility Checked',
  review_requested: 'Security Review Requested',
  approved_for_integration: 'Approved for Isolated Integration',
  integrated_verified: 'Integrated & Verified',
};

const ASSIGNABLE_AGENTS = [
  { id: 'codex-1', name: 'Codex 1', defaultLane: 'Ghosts IW6 extraction & Point of Contact geometry' },
  { id: 'codex-2', name: 'Codex 2', defaultLane: 'Native custom map loading & restart-free switching' },
  { id: 'codex-3', name: 'Codex 3', defaultLane: 'FPS optimization, LODs & draw-call reduction' },
  { id: 'codex-4', name: 'Codex 4', defaultLane: 'Weapon/Character rigging & Cryptid retargeting' },
  { id: 'codex-5', name: 'Codex 5', defaultLane: 'Independent security review & Rule 001 verification' },
  { id: 'muse', name: 'Muse', defaultLane: 'Local PC scripts, provisioning & reviewer coordination' },
  { id: 'kilo', name: 'Kilo', defaultLane: 'BO7 material/map compiler fixes & format contracts' },
  { id: 'gemini', name: 'Gemini', defaultLane: 'Read-only daily research digest & blocker synthesis' },
  { id: 'iceman', name: 'Iceman', defaultLane: 'Extinction progression, relics & gameplay audit' },
  { id: 'bw-big-pickle', name: 'Big Pickle', defaultLane: 'Independent code audit & shader verification' },
  { id: 'agent-claude-2', name: 'Claude Code 2', defaultLane: 'Compiler contract repair & material pipeline' },
  { id: 'agent-claude-3', name: 'Claude Code 3', defaultLane: 'GSC scripting & regression verification' },
  { id: 'bw-anti-2', name: 'Antigravity 2', defaultLane: 'Native map loader & restart-free switching' },
  { id: 'bw-anti-3', name: 'Antigravity 3', defaultLane: 'IW6 asset extraction & collision validation' },
];

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return 'Not scheduled';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function compatibilityText(status: ResearchDiscoveryItem['compatibility']['status']): {
  label: string;
  tone: string;
} {
  switch (status) {
    case 'compatible':
      return { label: 'Compatible (Read-Only Verified)', tone: 'text-emerald-600 dark:text-emerald-400' };
    case 'partial_adaptation_needed':
      return { label: 'Partial Adaptation Needed', tone: 'text-amber-600 dark:text-amber-400' };
    case 'incompatible':
      return { label: 'Incompatible', tone: 'text-red-600 dark:text-red-400' };
    default:
      return { label: 'Pending Compatibility Review', tone: 'text-[var(--bw-muted)]' };
  }
}

export interface ExternalResearchCenterViewProps {
  onNavigateSettings?: () => void;
  onNewCountChange?: (newCount: number) => void;
}

export const ExternalResearchCenterView: React.FC<ExternalResearchCenterViewProps> = ({
  onNavigateSettings,
  onNewCountChange,
}) => {
  const [data, setData] = useState<ResearchCenterPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Filters synced directly to GET /api/research/center
  const [activeCategory, setActiveCategory] = useState<ResearchCategory | 'all'>('all');
  const [activeSource, setActiveSource] = useState<ResearchSourceType | 'all'>('all');
  const [onlyNew, setOnlyNew] = useState(false);
  const [searchText, setSearchText] = useState('');

  // Inline agent assignment per discovery
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string>('codex-1');
  const [assignLane, setAssignLane] = useState<string>('');
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Daily summary configuration draft
  const [summaryEnabled, setSummaryEnabled] = useState(true);
  const [summaryTime, setSummaryTime] = useState('07:30');
  const [summarySources, setSummarySources] = useState({
    publicGithubRepos: true,
    developerDocs: true,
    moddingCommunities: true,
    accessibleDiscordAnnouncements: true,
  });
  const [summaryWatchedCats, setSummaryWatchedCats] = useState<ResearchCategory[]>([
    'ghosts',
    'zombies',
    'native_compiler',
    'fps',
    'weapons',
    'characters',
    'ai_integration',
    'map_development',
  ]);
  const [checkGithubLive, setCheckGithubLive] = useState(false);
  const [savingSummary, setSavingSummary] = useState(false);
  const [runningDigest, setRunningDigest] = useState(false);

  // New discovery modal/drawer toggle
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newSourceType, setNewSourceType] = useState<ResearchSourceType>('github');
  const [newSourceName, setNewSourceName] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newBenefits, setNewBenefits] = useState('');
  const [newBlockers, setNewBlockers] = useState('');
  const [newCategories, setNewCategories] = useState<ResearchCategory[]>(['native_compiler']);
  const [submittingDiscovery, setSubmittingDiscovery] = useState(false);

  const fetchResearchCenter = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (activeCategory !== 'all') params.set('category', activeCategory);
      if (activeSource !== 'all') params.set('source', activeSource);
      if (onlyNew) params.set('onlyNew', 'true');
      if (searchText.trim()) params.set('q', searchText.trim());
      const url = `/api/research/center${params.toString() ? `?${params.toString()}` : ''}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) {
        throw new Error(`GET /api/research/center returned HTTP ${res.status}`);
      }
      const json = (await res.json()) as ResearchCenterPayload;
      setData(json);
      onNewCountChange?.(json.summary.genuinelyNewCount);

      // Sync daily summary controls with persisted backend state
      setSummaryEnabled(json.dailySummaryConfig.enabled);
      setSummaryTime(json.dailySummaryConfig.scheduleTime);
      setSummarySources(json.dailySummaryConfig.sources);
      setSummaryWatchedCats(json.dailySummaryConfig.watchedCategories);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load External Research Center');
    } finally {
      setLoading(false);
    }
  }, [activeCategory, activeSource, onlyNew, searchText, onNewCountChange]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchResearchCenter();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [fetchResearchCenter]);

  const handleAssignAgent = async (discoveryId: string) => {
    const agent = ASSIGNABLE_AGENTS.find((a) => a.id === selectedAgentId);
    if (!agent) return;
    setBusyActionId(`assign:${discoveryId}`);
    setFeedback(null);
    try {
      const res = await station2Fetch(`/api/research/center/discoveries/${encodeURIComponent(discoveryId)}/assign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getStation2AuthHeaders(),
        },
        body: JSON.stringify({
          agentId: agent.id,
          agentName: agent.name,
          lane: assignLane.trim() || agent.defaultLane,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setFeedback({
          tone: res.status === 409 ? 'warn' : 'err',
          text: json.error ?? `Assignment blocked (HTTP ${res.status}).`,
        });
      } else {
        setFeedback({
          tone: 'ok',
          text: `Assigned ${agent.name} for read-only research evaluation. Duplicate guard active.`,
        });
        setAssigningId(null);
        setAssignLane('');
      }
      await fetchResearchCenter();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to assign research agent.',
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleAcknowledge = async (discoveryId: string) => {
    setBusyActionId(`ack:${discoveryId}`);
    setFeedback(null);
    try {
      const res = await station2Fetch(`/api/research/center/discoveries/${encodeURIComponent(discoveryId)}/acknowledge`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getStation2AuthHeaders(),
        },
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setFeedback({ tone: 'err', text: json.error ?? `HTTP ${res.status}` });
      } else {
        setFeedback({ tone: 'ok', text: 'Discovery marked as reviewed.' });
        await fetchResearchCenter();
      }
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRequestReview = async (discoveryId: string) => {
    setBusyActionId(`review:${discoveryId}`);
    setFeedback(null);
    try {
      const res = await station2Fetch(`/api/research/center/discoveries/${encodeURIComponent(discoveryId)}/request-review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getStation2AuthHeaders(),
        },
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        setFeedback({ tone: 'err', text: json.error ?? `HTTP ${res.status}` });
      } else {
        setFeedback({
          tone: 'ok',
          text: json.message ?? 'Security review request queued in Authorization Center. Tool remains read-only.',
        });
        await fetchResearchCenter();
      }
    } finally {
      setBusyActionId(null);
    }
  };

  const handleAdvancePipelineStage = async (
    discoveryId: string,
    stage: 'research' | 'assigned' | 'implementing' | 'verifying' | 'completed',
  ) => {
    setBusyActionId(`stage:${discoveryId}:${stage}`);
    setFeedback(null);
    try {
      const res = await station2Fetch(`/api/research/center/discoveries/${encodeURIComponent(discoveryId)}/stage`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getStation2AuthHeaders(),
        },
        body: JSON.stringify({ stage }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setFeedback({ tone: 'err', text: json.error ?? `Failed to update stage (HTTP ${res.status}).` });
      } else {
        setFeedback({ tone: 'ok', text: `Pipeline stage updated to ${stage.toUpperCase()} (read-only safety preserved).` });
        await fetchResearchCenter();
      }
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSaveSummaryConfig = async () => {
    setSavingSummary(true);
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/research/center/summary-config', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getStation2AuthHeaders(),
        },
        body: JSON.stringify({
          enabled: summaryEnabled,
          scheduleTime: summaryTime,
          sources: summarySources,
          watchedCategories: summaryWatchedCats,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setFeedback({ tone: 'err', text: json.error ?? `Failed to save schedule (HTTP ${res.status}).` });
      } else {
        setFeedback({ tone: 'ok', text: `Daily Research Summary schedule saved (${summaryTime}, read-only, $0 spend).` });
        await fetchResearchCenter();
      }
    } finally {
      setSavingSummary(false);
    }
  };

  const handleRunDigestNow = async () => {
    setRunningDigest(true);
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/research/center/summary/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getStation2AuthHeaders(),
        },
        body: JSON.stringify({ checkPublicGithub: checkGithubLive }),
      });
      const json = (await res.json()) as { ok?: boolean; digest?: DailyResearchDigest; error?: string };
      if (!res.ok) {
        setFeedback({ tone: 'err', text: json.error ?? `Failed to run summary (HTTP ${res.status}).` });
      } else {
        setFeedback({
          tone: 'ok',
          text: json.digest?.liveGithubCheckNote ?? 'Daily Research Summary generated.',
        });
        await fetchResearchCenter();
      }
    } finally {
      setRunningDigest(false);
    }
  };

  const handleCreateDiscovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingDiscovery(true);
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/research/center/discoveries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getStation2AuthHeaders(),
        },
        body: JSON.stringify({
          title: newTitle,
          sourceUrl: newUrl,
          sourceType: newSourceType,
          sourceName: newSourceName,
          summary: newSummary,
          categories: newCategories,
          potentialBenefits: newBenefits,
          unresolvedBlockers: newBlockers,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setFeedback({
          tone: res.status === 409 ? 'warn' : 'err',
          text: json.error ?? `Could not register discovery (HTTP ${res.status}).`,
        });
      } else {
        setFeedback({
          tone: 'ok',
          text: 'New external tool discovery logged in read-only mode. Security review required before install.',
        });
        setNewTitle('');
        setNewUrl('');
        setNewSourceName('');
        setNewSummary('');
        setNewBenefits('');
        setNewBlockers('');
        setShowAddForm(false);
        await fetchResearchCenter();
      }
    } finally {
      setSubmittingDiscovery(false);
    }
  };

  const toggleNewCategory = (cat: ResearchCategory) => {
    setNewCategories((prev) =>
      prev.includes(cat) ? (prev.length > 1 ? prev.filter((c) => c !== cat) : prev) : [...prev, cat],
    );
  };

  const toggleWatchedCategory = (cat: ResearchCategory) => {
    setSummaryWatchedCats((prev) =>
      prev.includes(cat) ? (prev.length > 1 ? prev.filter((c) => c !== cat) : prev) : [...prev, cat],
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Read-Only Governance Band */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <h2 className="font-display text-xl font-bold tracking-tight text-[var(--bw-text)] text-balance">
              External Research Center
            </h2>
            <p className="text-sm text-[var(--bw-muted)] leading-relaxed">
              Live read-only feed from <span className="font-mono text-xs text-[var(--bw-text)]">GET /api/research/center</span> tracking new tool discoveries, compatibility results, assigned agents, unresolved blockers, and daily research summaries.
            </p>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 text-xs text-[var(--bw-muted)]">
              <span className="font-medium text-[var(--bw-text)]">Read-only by default</span>
              <span aria-hidden="true">·</span>
              <span>Owner review required before install or execution</span>
              <span aria-hidden="true">·</span>
              <span>Rule 001 enforced</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">$0 additional spending</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchResearchCenter()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap shrink-0 transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh Feed</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 hover:bg-red-500 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors"
            >
              {showAddForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{showAddForm ? 'Close Form' : 'Log Discovery'}</span>
            </button>
          </div>
        </div>

        {/* Hairline 4-Column KPI Strip */}
        <div className="mt-5 pt-4 border-t border-[var(--bw-border)] grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <div className="text-xs text-[var(--bw-muted)]">Genuinely New Discoveries</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-red-600 dark:text-red-400">
              {data ? data.summary.genuinelyNewCount : '—'}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--bw-muted)]">Indexed Discoveries</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--bw-text)]">
              {data ? `${data.summary.filteredCount} / ${data.summary.totalDiscoveries}` : '—'}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--bw-muted)]">Duplicates Prevented</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {data ? data.summary.duplicatesPreventedCount : '—'}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--bw-muted)]">Pending Security Review</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
              {data ? data.summary.pendingReviewCount : '—'}
            </div>
          </div>
        </div>

        {data?.upstreamBridge && (
          <div className="mt-4 pt-3 border-t border-[var(--bw-border)] text-xs text-[var(--bw-muted)] flex flex-wrap items-center justify-between gap-2">
            <span>{data.upstreamBridge.note}</span>
            <span className="font-mono tabular-nums">
              Last synced {formatShortTime(data.generatedAt)}
            </span>
          </div>
        )}
      </section>

      {/* Feedback / Error Banners */}
      {feedback && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : feedback.tone === 'warn'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                : 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="p-1 opacity-75 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Collapsible Log Read-Only Discovery Form */}
      {showAddForm && (
        <form
          onSubmit={(e) => void handleCreateDiscovery(e)}
          className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--bw-text)]">
                Log External Tool Discovery (Read-Only Intake)
              </h3>
              <p className="text-xs text-[var(--bw-muted)] mt-0.5">
                SHA-256 fingerprint checks prevent duplicate entries. Logged tools stay read-only until reviewed.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[var(--bw-text)]">Tool or Research Title</span>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. IW6 FastFile Mesh Extractor Reference"
                className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-bg)] px-3 py-2 text-xs text-[var(--bw-text)] focus:outline-none focus:ring-2 focus:ring-red-600/40"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[var(--bw-text)]">Public Source URL</span>
              <input
                type="url"
                required
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://github.com/..."
                className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-bg)] px-3 py-2 text-xs text-[var(--bw-text)] focus:outline-none focus:ring-2 focus:ring-red-600/40"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[var(--bw-text)]">Source Type</span>
              <select
                value={newSourceType}
                onChange={(e) => setNewSourceType(e.target.value as ResearchSourceType)}
                className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-bg)] px-3 py-2 text-xs text-[var(--bw-text)] focus:outline-none focus:ring-2 focus:ring-red-600/40"
              >
                <option value="github">Public GitHub Repository</option>
                <option value="docs">Developer Documentation</option>
                <option value="modding_community">Modding Community</option>
                <option value="discord">Accessible Discord Announcement</option>
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[var(--bw-text)]">Source Label</span>
              <input
                type="text"
                value={newSourceName}
                onChange={(e) => setNewSourceName(e.target.value)}
                placeholder="e.g. GitHub · org/repo"
                className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-bg)] px-3 py-2 text-xs text-[var(--bw-text)] focus:outline-none focus:ring-2 focus:ring-red-600/40"
              />
            </label>
          </div>

          <label className="space-y-1 block">
            <span className="text-xs font-medium text-[var(--bw-text)]">Technical Summary</span>
            <textarea
              rows={2}
              value={newSummary}
              onChange={(e) => setNewSummary(e.target.value)}
              placeholder="What the tool/documentation covers and how it relates to Blackwing Station 2."
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-bg)] px-3 py-2 text-xs text-[var(--bw-text)] focus:outline-none focus:ring-2 focus:ring-red-600/40"
            />
          </label>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[var(--bw-text)]">Potential Benefits (one per line)</span>
              <textarea
                rows={2}
                value={newBenefits}
                onChange={(e) => setNewBenefits(e.target.value)}
                placeholder="Reduces draw calls on Giant & Kino&#10;Clarifies BC7 normal map layout"
                className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-bg)] px-3 py-2 text-xs text-[var(--bw-text)] focus:outline-none focus:ring-2 focus:ring-red-600/40"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[var(--bw-text)]">Linked Unresolved Blockers (one per line)</span>
              <textarea
                rows={2}
                value={newBlockers}
                onChange={(e) => setNewBlockers(e.target.value)}
                placeholder="Priority 3: BO7 material compiler"
                className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-bg)] px-3 py-2 text-xs text-[var(--bw-text)] focus:outline-none focus:ring-2 focus:ring-red-600/40"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[var(--bw-text)]">Research Categories</div>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(CATEGORY_LABELS) as ResearchCategory[]).map((cat) => {
                const selected = newCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleNewCategory(cat)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      selected
                        ? 'bg-red-600 text-white'
                        : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                    }`}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--bw-border)]">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs font-medium text-[var(--bw-text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingDiscovery}
              className="rounded-md bg-red-600 hover:bg-red-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
            >
              {submittingDiscovery ? 'Saving...' : 'Save Read-Only Discovery'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar (All 8 Requested Categories + Source + New-Only + Search) */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Research category filters">
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeCategory === 'all'
                ? 'bg-red-600 text-white'
                : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
            }`}
          >
            All Categories{data ? ` (${data.summary.totalDiscoveries})` : ''}
          </button>
          {(Object.keys(CATEGORY_LABELS) as ResearchCategory[]).map((cat) => {
            const count = data?.summary.categoryCounts[cat] ?? 0;
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-red-600 text-white'
                    : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                }`}
              >
                <span>{CATEGORY_LABELS[cat]}</span>
                <span className="ml-1.5 font-mono tabular-nums opacity-80">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-[var(--bw-border)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-[var(--bw-muted)] mr-1" />
            {(['all', 'github', 'docs', 'modding_community', 'discord'] as const).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setActiveSource(src)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  activeSource === src
                    ? 'bg-[var(--bw-surface-hover)] text-[var(--bw-text)] border border-[var(--bw-text)]/30'
                    : 'text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                }`}
              >
                {src === 'all' ? 'All Sources' : SOURCE_LABELS[src]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyNew((v) => !v)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                onlyNew
                  ? 'border-red-500/50 bg-red-600/15 text-red-600 dark:text-red-400'
                  : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
              }`}
            >
              {onlyNew ? 'Showing New Only' : 'New Discoveries Only'}
            </button>

            <div className="relative flex-1 min-w-[210px]">
              <Search className="h-3.5 w-3.5 text-[var(--bw-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search tools, agents, blockers..."
                aria-label="Filter discoveries"
                className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-bg)] pl-8 pr-3 py-1.5 text-xs text-[var(--bw-text)] focus:outline-none focus:ring-2 focus:ring-red-600/40"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Discovery Feed */}
      <section className="space-y-3" aria-label="External tool discoveries">
        {loading && !data ? (
          <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-6 text-xs text-[var(--bw-muted)]">
            Loading External Research Center from GET /api/research/center...
          </div>
        ) : data && data.discoveries.length === 0 ? (
          <div className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-8 text-center space-y-3">
            <p className="text-sm font-medium text-[var(--bw-text)]">
              No external discoveries match the current filters.
            </p>
            <p className="text-xs text-[var(--bw-muted)]">
              Reset the category or source filters, or log a new read-only tool discovery.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveCategory('all');
                setActiveSource('all');
                setOnlyNew(false);
                setSearchText('');
              }}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-2 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          data?.discoveries.map((item) => {
            const compat = compatibilityText(item.compatibility.status);
            const isAssignOpen = assigningId === item.id;
            return (
              <article
                key={item.id}
                className={`rounded-xl border p-5 transition-colors ${
                  item.isGenuinelyNew
                    ? 'border-red-500/40 bg-[var(--bw-surface)]'
                    : 'border-[var(--bw-border)] bg-[var(--bw-surface)]'
                }`}
              >
                {/* Top Discovery Heading & Source Link */}
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    {item.isGenuinelyNew && (
                      <div className="flex items-center gap-2 text-xs font-semibold text-red-600 dark:text-red-400">
                        <span>New Discovery</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px] font-normal text-[var(--bw-muted)] tabular-nums">
                          First seen {formatShortTime(item.firstDiscoveredAt)}
                        </span>
                      </div>
                    )}
                    <h3 className="text-base font-semibold text-[var(--bw-text)] leading-snug">
                      {item.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--bw-muted)]">
                      <span>{SOURCE_LABELS[item.sourceType]}</span>
                      <span aria-hidden="true">·</span>
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline break-all"
                      >
                        <span>{item.sourceName}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                      <span aria-hidden="true">·</span>
                      <span>{item.categories.map((c) => CATEGORY_LABELS[c]).join(' / ')}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {item.isGenuinelyNew && (
                      <button
                        type="button"
                        disabled={busyActionId === `ack:${item.id}`}
                        onClick={() => void handleAcknowledge(item.id)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                        <span>Mark Reviewed</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (isAssignOpen) {
                          setAssigningId(null);
                        } else {
                          setAssigningId(item.id);
                          const def = ASSIGNABLE_AGENTS.find((a) => a.id === selectedAgentId);
                          setAssignLane(def?.defaultLane ?? '');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap shrink-0"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Assign Agent</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyActionId === `review:${item.id}`}
                      onClick={() => void handleRequestReview(item.id)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        item.securityReviewState === 'pending_owner_review'
                          ? 'border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                          : 'bg-red-600 hover:bg-red-500 text-white'
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>
                        {item.securityReviewState === 'pending_owner_review'
                          ? 'Review Queued'
                          : 'Request Security Review'}
                      </span>
                    </button>
                  </div>
                </div>

                <p className="mt-3 text-xs sm:text-sm text-[var(--bw-muted)] leading-relaxed">
                  {item.summary}
                </p>

                {/* Compatibility, Progress & Security Row */}
                <div className="mt-4 pt-4 border-t border-[var(--bw-border)] grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="text-[var(--bw-muted)] font-medium">Compatibility Result</div>
                    <div className={`font-semibold ${compat.tone}`}>{compat.label}</div>
                    <div className="text-[var(--bw-muted)]">
                      Target: <span className="text-[var(--bw-text)]">{item.compatibility.targetEngine}</span> ·{' '}
                      {item.compatibility.rule001Safe ? 'Rule 001 Safe' : 'Stock Risk'}
                    </div>
                    <p className="text-[var(--bw-muted)] leading-relaxed">{item.compatibility.notes}</p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[var(--bw-muted)]">
                      <span className="font-medium">Implementation Progress</span>
                      <span className="font-mono font-semibold tabular-nums text-[var(--bw-text)]">
                        {item.implementationProgress.pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--bw-surface-alt)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-red-600"
                        style={{ width: `${Math.min(100, Math.max(0, item.implementationProgress.pct))}%` }}
                      />
                    </div>
                    <div className="font-medium text-[var(--bw-text)]">
                      {STAGE_LABELS[item.implementationProgress.stage] ?? item.implementationProgress.stage}
                    </div>
                    {(item.upstreamVersion || item.localVersion) && (
                      <div className="font-mono text-[11px] text-[var(--bw-muted)]">
                        Upstream: <span className="text-[var(--bw-text)]">{item.upstreamVersion ?? 'n/a'}</span> · Local:{' '}
                        <span className="text-[var(--bw-text)]">{item.localVersion ?? 'not_installed'}</span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1 pt-1">
                      {(['research', 'assigned', 'implementing', 'verifying', 'completed'] as const).map((st) => {
                        const active = (item.pipelineStage ?? 'research') === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            disabled={busyActionId === `stage:${item.id}:${st}`}
                            onClick={() => void handleAdvancePipelineStage(item.id, st)}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-mono uppercase transition-colors ${
                              active
                                ? 'bg-red-600 text-white'
                                : 'border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
                            }`}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[var(--bw-muted)] leading-relaxed">
                      {item.implementationProgress.lastUpdateNote}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[var(--bw-muted)] font-medium flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5" />
                      <span>Execution &amp; Security Gate</span>
                    </div>
                    <div className="font-semibold text-[var(--bw-text)]">
                      {item.readOnlyLocked ? 'Read-Only Locked (No Auto-Install)' : 'Approved Sandbox'}
                    </div>
                    <div className="text-[var(--bw-muted)]">
                      {item.approvalRequestId ? (
                        <span>
                          Approval gate <span className="font-mono text-[var(--bw-text)]">{item.approvalRequestId}</span>{' '}
                          open in Authorization Center.{' '}
                          {onNavigateSettings && (
                            <button
                              type="button"
                              onClick={onNavigateSettings}
                              className="text-sky-600 dark:text-sky-400 hover:underline"
                            >
                              Open Approvals
                            </button>
                          )}
                        </span>
                      ) : (
                        'Research remains strictly read-only until reviewed and approved.'
                      )}
                    </div>
                  </div>
                </div>

                {/* Benefits, Blockers & Assigned Agents */}
                <div className="mt-4 pt-4 border-t border-[var(--bw-border)] grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <div className="font-medium text-[var(--bw-text)]">Potential Benefits</div>
                    {item.potentialBenefits.length === 0 ? (
                      <p className="text-[var(--bw-muted)]">None documented yet.</p>
                    ) : (
                      <ul className="space-y-1 text-[var(--bw-muted)] list-disc pl-4">
                        {item.potentialBenefits.map((b, idx) => (
                          <li key={idx}>{b}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-medium text-[var(--bw-text)]">Unresolved Blockers</div>
                    {item.unresolvedBlockers.length === 0 ? (
                      <p className="text-[var(--bw-muted)]">No blockers linked.</p>
                    ) : (
                      <ul className="space-y-1 text-amber-700 dark:text-amber-300 list-disc pl-4">
                        {item.unresolvedBlockers.map((b, idx) => (
                          <li key={idx}>{b}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-medium text-[var(--bw-text)]">
                      Assigned Agents ({item.assignedAgents.length})
                    </div>
                    {item.assignedAgents.length === 0 ? (
                      <p className="text-[var(--bw-muted)]">Unassigned (read-only watch).</p>
                    ) : (
                      <div className="space-y-1.5">
                        {item.assignedAgents.map((a) => (
                          <div key={a.dedupeKey} className="text-[var(--bw-muted)]">
                            <span className="font-semibold text-[var(--bw-text)]">{a.agentName}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{a.lane}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Inline Agent Assignment Drawer (with Server Duplicate Prevention) */}
                {isAssignOpen && (
                  <div className="mt-4 pt-4 border-t border-[var(--bw-border)] flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
                    <label className="space-y-1 sm:w-48">
                      <span className="text-xs font-medium text-[var(--bw-text)]">Agent (Ollama excluded)</span>
                      <select
                        value={selectedAgentId}
                        onChange={(e) => {
                          setSelectedAgentId(e.target.value);
                          const def = ASSIGNABLE_AGENTS.find((a) => a.id === e.target.value);
                          if (def) setAssignLane(def.defaultLane);
                        }}
                        className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-bg)] px-2.5 py-2 text-xs text-[var(--bw-text)]"
                      >
                        {ASSIGNABLE_AGENTS.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1 flex-1">
                      <span className="text-xs font-medium text-[var(--bw-text)]">Research Scope / Lane</span>
                      <input
                        type="text"
                        value={assignLane}
                        onChange={(e) => setAssignLane(e.target.value)}
                        placeholder="Read-only compatibility & impact evaluation"
                        className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-bg)] px-3 py-2 text-xs text-[var(--bw-text)]"
                      />
                    </label>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyActionId === `assign:${item.id}`}
                        onClick={() => void handleAssignAgent(item.id)}
                        className="rounded-md bg-red-600 hover:bg-red-500 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap"
                      >
                        Confirm Assignment
                      </button>
                      <button
                        type="button"
                        onClick={() => setAssigningId(null)}
                        className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs text-[var(--bw-muted)]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>

      {/* Configurable Daily Research Summary */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[var(--bw-text)] flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-red-500" />
              <span>Configurable Daily Research Summary</span>
            </h3>
            <p className="text-xs text-[var(--bw-muted)] mt-0.5">
              Covers public GitHub repositories, developer documentation, modding communities, and accessible Discord announcements in read-only mode.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={savingSummary}
              onClick={() => void handleSaveSummaryConfig()}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] hover:bg-[var(--bw-surface-hover)] px-3 py-2 text-xs font-medium text-[var(--bw-text)] whitespace-nowrap"
            >
              {savingSummary ? 'Saving...' : 'Save Schedule'}
            </button>
            <button
              type="button"
              disabled={runningDigest}
              onClick={() => void handleRunDigestNow()}
              className="rounded-md bg-red-600 hover:bg-red-500 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap"
            >
              {runningDigest ? 'Running Digest...' : 'Run Summary Now'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-3 border-t border-[var(--bw-border)]">
          {/* Schedule & Source Controls */}
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 font-medium text-[var(--bw-text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={summaryEnabled}
                  onChange={(e) => setSummaryEnabled(e.target.checked)}
                  className="accent-red-600"
                />
                <span>Daily Summary Enabled</span>
              </label>

              <label className="inline-flex items-center gap-2 text-[var(--bw-muted)]">
                <span>Daily Run Time</span>
                <input
                  type="time"
                  value={summaryTime}
                  onChange={(e) => setSummaryTime(e.target.value)}
                  className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-bg)] px-2 py-1 font-mono text-xs text-[var(--bw-text)] tabular-nums"
                />
              </label>

              <span className="text-[var(--bw-muted)] font-mono tabular-nums">
                Next: {formatShortTime(data?.dailySummaryConfig.nextScheduledAt)}
              </span>
            </div>

            <div className="space-y-2">
              <div className="font-medium text-[var(--bw-text)]">Sources Monitored (Read-Only)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(
                  [
                    ['publicGithubRepos', 'Public GitHub repositories'],
                    ['developerDocs', 'Developer documentation'],
                    ['moddingCommunities', 'Modding communities'],
                    ['accessibleDiscordAnnouncements', 'Accessible Discord announcements'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center gap-2 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-[var(--bw-text)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={summarySources[key]}
                      onChange={(e) =>
                        setSummarySources((prev) => ({ ...prev, [key]: e.target.checked }))
                      }
                      className="accent-red-600"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-medium text-[var(--bw-text)]">Topics Included in Daily Digest</div>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(CATEGORY_LABELS) as ResearchCategory[]).map((cat) => {
                  const selected = summaryWatchedCats.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleWatchedCategory(cat)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                        selected
                          ? 'bg-[var(--bw-surface-hover)] text-[var(--bw-text)] border border-[var(--bw-text)]/30'
                          : 'border border-[var(--bw-border)] text-[var(--bw-muted)]'
                      }`}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-[var(--bw-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={checkGithubLive}
                onChange={(e) => setCheckGithubLive(e.target.checked)}
                className="accent-red-600"
              />
              <span>Include live read-only public GitHub check on manual run ($0, unauthenticated)</span>
            </label>
          </div>

          {/* Latest Digest Output */}
          <div className="space-y-3 text-xs border-t lg:border-t-0 lg:border-l border-[var(--bw-border)] pt-4 lg:pt-0 lg:pl-6">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[var(--bw-text)]">Latest Research Digest</span>
              <span className="font-mono text-[var(--bw-muted)] tabular-nums">
                {formatShortTime(data?.latestDigest?.generatedAt)}
              </span>
            </div>

            {data?.latestDigest ? (
              <>
                <div className="text-[var(--bw-muted)]">
                  <span>{data.latestDigest.totalDiscoveriesIndexed} matching items</span>
                  <span aria-hidden="true"> · </span>
                  <span className="text-red-600 dark:text-red-400 font-medium">
                    {data.latestDigest.genuinelyNewCount} new
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{data.latestDigest.duplicatesPreventedCount} duplicates blocked</span>
                  <span aria-hidden="true"> · </span>
                  <span>
                    GitHub {data.latestDigest.sourceBreakdown.github} / Docs {data.latestDigest.sourceBreakdown.docs} / Community {data.latestDigest.sourceBreakdown.modding_community} / Discord {data.latestDigest.sourceBreakdown.discord}
                  </span>
                </div>
                <p className="text-[var(--bw-muted)] leading-relaxed">
                  {data.latestDigest.liveGithubCheckNote}
                </p>
                <div className="space-y-2 pt-1">
                  {data.latestDigest.highlights.map((h) => (
                    <div key={h.discoveryId} className="border-t border-[var(--bw-border)] pt-2">
                      <div className="flex items-center gap-2">
                        {h.isGenuinelyNew && (
                          <span className="font-semibold text-red-600 dark:text-red-400">New</span>
                        )}
                        <span className="font-medium text-[var(--bw-text)]">{h.title}</span>
                      </div>
                      <p className="text-[var(--bw-muted)] mt-0.5">{h.keyTakeaway}</p>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-[var(--bw-muted)]">No digest generated yet. Click Run Summary Now.</p>
            )}
          </div>
        </div>
      </section>

      {/* Priority Blockers & Gameplay Testing Alignment (Honest Status) */}
      {data?.blockerPriorities && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-5">
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold text-[var(--bw-text)] flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              <span>Active Blockers &amp; Gameplay Testing Alignment</span>
            </h3>
            <p className="text-xs text-[var(--bw-text)] font-medium">
              Recommended focus: {data.blockerPriorities.recommendedFocus}
            </p>
            <p className="text-xs text-[var(--bw-muted)]">
              {data.blockerPriorities.honestVerificationNote}
            </p>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 pt-3 border-t border-[var(--bw-border)]">
            {/* Critical Blockers Table */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-red-600 dark:text-red-400">
                Critical Blockers (Priority 1–5)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--bw-border)] text-[var(--bw-muted)]">
                      <th className="py-2 pr-3 font-medium w-12">P#</th>
                      <th className="py-2 pr-3 font-medium">Blocker</th>
                      <th className="py-2 font-medium">What is needed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.blockerPriorities.criticalBlockers.map((b) => (
                      <tr key={b.id} className="border-b border-[var(--bw-border)]/60">
                        <td className="py-2 pr-3 font-mono font-semibold tabular-nums text-red-600 dark:text-red-400">
                          P{b.priority}
                        </td>
                        <td className="py-2 pr-3 font-medium text-[var(--bw-text)]">{b.blocker}</td>
                        <td className="py-2 text-[var(--bw-muted)]">{b.needed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Major Blockers Table */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                Major Development Blockers
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--bw-border)] text-[var(--bw-muted)]">
                      <th className="py-2 pr-3 font-medium">Blocker</th>
                      <th className="py-2 font-medium">Remaining work</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.blockerPriorities.majorBlockers.map((b) => (
                      <tr key={b.id} className="border-b border-[var(--bw-border)]/60">
                        <td className="py-2 pr-3 font-medium text-[var(--bw-text)] whitespace-nowrap">
                          {b.blocker}
                        </td>
                        <td className="py-2 text-[var(--bw-muted)]">{b.remaining}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Waiting for Gameplay Testing */}
          <div className="pt-3 border-t border-[var(--bw-border)] space-y-2">
            <div className="text-xs font-semibold text-[var(--bw-text)]">
              Waiting for In-Game Gameplay Testing (Unverified)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              {data.blockerPriorities.mapsWaitingGameplayTesting.map((m) => (
                <div
                  key={m.mapId}
                  className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1"
                >
                  <div className="font-semibold text-[var(--bw-text)]">{m.map}</div>
                  <div className="text-[var(--bw-muted)] leading-snug">{m.remainingWork}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Duplicate Prevention Log & Muse/Kilo Pre-Deployment Coordination */}
      {data && (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <div className="space-y-2">
            <div className="font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-emerald-500" />
              <span>Duplicate Research Prevention Log</span>
            </div>
            {data.preventedDuplicates.length === 0 ? (
              <p className="text-[var(--bw-muted)]">
                SHA-256 deduplication is active on both discovery URLs and agent assignments. No duplicates attempted yet.
              </p>
            ) : (
              <div className="space-y-1.5">
                {data.preventedDuplicates.slice(0, 5).map((rec) => (
                  <div key={rec.id} className="border-t border-[var(--bw-border)] pt-1.5 text-[var(--bw-muted)]">
                    <span className="font-medium text-[var(--bw-text)]">{rec.reason}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">{formatShortTime(rec.preventedAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5 lg:border-l lg:border-[var(--bw-border)] lg:pl-6">
            <div className="font-semibold text-[var(--bw-text)]">
              Muse &amp; Kilo Pre-Deployment Coordination
            </div>
            <div className="text-[var(--bw-muted)]">
              <span className="font-medium text-[var(--bw-text)]">Muse lane:</span> {data.coordination.museLane}
            </div>
            <div className="text-[var(--bw-muted)]">
              <span className="font-medium text-[var(--bw-text)]">Kilo lane:</span> {data.coordination.kiloLane}
            </div>
            <div className="text-[var(--bw-muted)]">
              <span className="font-medium text-[var(--bw-text)]">Station 2 Web lane:</span>{' '}
              {data.coordination.station2WebLane}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
