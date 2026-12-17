import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { BlackwingStationAdapter } from './blackwingAdapter.ts';
import type { CommandCenterEngines } from './commandCenterEngines.ts';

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

export type CompatibilityStatus =
  | 'compatible'
  | 'partial_adaptation_needed'
  | 'incompatible'
  | 'pending_review';

export type ImplementationStage =
  | 'read_only_cataloged'
  | 'compatibility_checked'
  | 'review_requested'
  | 'approved_for_integration'
  | 'integrated_verified';

export interface ResearchAgentAssignment {
  agentId: string;
  agentName: string;
  lane: string;
  assignedAt: string;
  assignedBy: string;
  dedupeKey: string;
}

export type ResearchPipelineStage =
  | 'research'
  | 'assigned'
  | 'implementing'
  | 'verifying'
  | 'completed';

export interface ResearchDiscoveryItem {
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
  upstreamVersion?: string;
  localVersion?: string | null;
  pipelineStage?: ResearchPipelineStage;
  implementationOutcome?: string | null;
  compatibility: {
    status: CompatibilityStatus;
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
    stage: ImplementationStage;
    lastUpdateNote: string;
  };
  readOnlyLocked: boolean;
  securityReviewState: 'read_only_only' | 'pending_owner_review' | 'approved_isolated_sandbox' | 'rejected';
  approvalRequestId: string | null;
}

export interface DailyResearchSummaryConfig {
  enabled: boolean;
  scheduleTime: string; // HH:MM (24h)
  timezone: string;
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

export interface DailyResearchDigest {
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

export interface BlockerPrioritySnapshot {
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

export interface PreventedDuplicateRecord {
  id: string;
  kind: 'assignment' | 'discovery';
  key: string;
  reason: string;
  attemptedBy: string;
  preventedAt: string;
}

interface ResearchDiskState {
  version: number;
  discoveries: ResearchDiscoveryItem[];
  summaryConfig: DailyResearchSummaryConfig;
  latestDigest: DailyResearchDigest | null;
  preventedDuplicates: PreventedDuplicateRecord[];
  coordination: {
    museLane: string;
    kiloLane: string;
    station2WebLane: string;
    nonConflictingFileLocksActive: boolean;
    lastVerifiedAt: string;
  };
}

export const ALL_RESEARCH_CATEGORIES: ResearchCategory[] = [
  'ghosts',
  'zombies',
  'native_compiler',
  'fps',
  'weapons',
  'characters',
  'ai_integration',
  'map_development',
];

export const RESEARCH_CATEGORY_LABELS: Record<ResearchCategory, string> = {
  ghosts: 'Ghosts',
  zombies: 'Zombies',
  native_compiler: 'Native Compiler',
  fps: 'FPS',
  weapons: 'Weapons',
  characters: 'Characters',
  ai_integration: 'AI Integration',
  map_development: 'Map Development',
};

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

export function computeDiscoveryFingerprint(sourceUrl: string, title: string): string {
  const normalizedUrl = sourceUrl.trim().toLowerCase().replace(/\/+$/, '');
  const normalizedTitle = title.trim().toLowerCase().replace(/\s+/g, ' ');
  return crypto.createHash('sha256').update(`${normalizedUrl}|${normalizedTitle}`).digest('hex').slice(0, 24);
}

export function computeAssignmentDedupeKey(discoveryId: string, agentId: string): string {
  return crypto
    .createHash('sha256')
    .update(`${discoveryId.trim().toLowerCase()}|${agentId.trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 20);
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export class ExternalResearchCenterEngine {
  private readonly dataDir: string;
  private readonly statePath: string;
  private state: ResearchDiskState;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.statePath = path.join(this.dataDir, 'external-research-center.json');
    this.state = this.loadOrInit();
  }

  private createSeedDiscoveries(): ResearchDiscoveryItem[] {
    const now = nowIso();
    const olderStamp = new Date(Date.now() - 1000 * 60 * 60 * 36).toISOString();

    const makeItem = (
      id: string,
      title: string,
      sourceUrl: string,
      rest: Omit<ResearchDiscoveryItem, 'id' | 'fingerprint' | 'title' | 'sourceUrl' | 'assignedAgents'> & {
        assignedAgents: Array<{ agentId: string; agentName: string; lane: string; assignedAt: string; assignedBy: string }>;
      },
    ): ResearchDiscoveryItem => ({
      id,
      fingerprint: computeDiscoveryFingerprint(sourceUrl, title),
      title,
      sourceUrl,
      ...rest,
      assignedAgents: rest.assignedAgents.map((a) => ({
        ...a,
        dedupeKey: computeAssignmentDedupeKey(id, a.agentId),
      })),
    });

    return [
      makeItem(
        'res-iw6-fastfile-oat',
        'OpenAssetTools (OAT) IW6 FastFile & Zone Unlinker Reference',
        'https://github.com/Laupetin/OpenAssetTools',
        {
          summary:
            'Open-source Call of Duty FastFile linker/unlinker reference with documented IW6 zone structures, XModel/XImage headers, and asset stream layouts relevant to Ghosts Point of Contact extraction.',
          sourceType: 'github',
          sourceName: 'GitHub · Laupetin/OpenAssetTools',
          categories: ['ghosts', 'native_compiler', 'map_development'],
          isGenuinelyNew: true,
          acknowledgedByOwner: false,
          firstDiscoveredAt: now,
          lastVerifiedAt: now,
          compatibility: {
            status: 'partial_adaptation_needed',
            targetEngine: 'IW6 -> BO7 Native Pipeline',
            rule001Safe: true,
            testedOn: 'Read-only source audit only (no retail files touched)',
            notes: 'IW6 asset layout aligns with Ghosts Extraction goals; requires isolated read-only extraction after replacement reviewer security sign-off.',
          },
          assignedAgents: [
            {
              agentId: 'codex-1',
              agentName: 'Codex 1',
              lane: 'Ghosts IW6 FastFile extraction & Point of Contact geometry',
              assignedAt: now,
              assignedBy: 'Research Coordinator',
            },
            {
              agentId: 'muse',
              agentName: 'Muse',
              lane: 'Replacement reviewer clearance checklist & isolated staging',
              assignedAt: now,
              assignedBy: 'Research Coordinator',
            },
          ],
          potentialBenefits: [
            'Accelerates Ghosts IW6 FastFile extraction for Point of Contact geometry and Extinction assets',
            'Provides verifiable open-source structure definitions without touching stock BO7 files (Rule 001)',
            'Directly informs native custom map packaging layout',
          ],
          unresolvedBlockers: [
            'Priority 1: Ghosts extraction clearance — replacement reviewers have not yet confirmed acceptance',
            'Priority 2: Ghosts IW6 fastfile extraction — Point of Contact geometry and assets not yet extracted',
          ],
          implementationProgress: {
            pct: 25,
            stage: 'compatibility_checked',
            lastUpdateNote: 'Read-only structural compatibility reviewed; awaiting replacement reviewer clearance before local PC test.',
          },
          readOnlyLocked: true,
          securityReviewState: 'pending_owner_review',
          approvalRequestId: null,
        },
      ),
      makeItem(
        'res-bo7-material-techset-spec',
        'DirectX 12 / BC7 Normal Map & Alpha-Test Material Pipeline Reference',
        'https://learn.microsoft.com/en-us/windows/win32/direct3d11/bc7-format',
        {
          summary:
            'Microsoft Direct3D BC7 block compression, tangent-space normal map channel packing, and alpha-cutout blend state documentation used to repair transparent materials and missing textures in the BO7 material compiler.',
          sourceType: 'docs',
          sourceName: 'Microsoft Learn · Direct3D Texture & Material Docs',
          categories: ['native_compiler', 'zombies', 'fps', 'map_development'],
          isGenuinelyNew: true,
          acknowledgedByOwner: false,
          firstDiscoveredAt: now,
          lastVerifiedAt: now,
          compatibility: {
            status: 'compatible',
            targetEngine: 'BO7 Material Compiler (RTX 3060 12GB)',
            rule001Safe: true,
            testedOn: 'Static specification verified against 79,610 retail manifest observations',
            notes: 'Directly explains alpha transparency flags and BC7/BC5 normal map swizzle mismatches seen on Giant and Kino.',
          },
          assignedAgents: [
            {
              agentId: 'kilo',
              agentName: 'Kilo',
              lane: 'BO7 material compiler transparent/normal-map repair',
              assignedAt: now,
              assignedBy: 'Research Coordinator',
            },
          ],
          potentialBenefits: [
            'Fixes transparent materials, missing textures, and inverted/missing normal maps across Giant, Kino, and Origins',
            'Reduces texture re-sampling VRAM overhead on RTX 3060 12GB',
          ],
          unresolvedBlockers: [
            'Priority 3: BO7 material compiler — transparent materials, missing textures and normal maps unresolved',
            'Gameplay testing pending for Giant (material repair) and Kino (missing texture repair)',
          ],
          implementationProgress: {
            pct: 45,
            stage: 'compatibility_checked',
            lastUpdateNote: 'Matched BC5/BC7 channel contracts against Giant & Kino failure logs; compiler patch staged for verification.',
          },
          readOnlyLocked: true,
          securityReviewState: 'read_only_only',
          approvalRequestId: null,
        },
      ),
      makeItem(
        'res-meshoptimizer-lod-drawcalls',
        'meshoptimizer — Automated LOD Simplification & Vertex Cache Optimization',
        'https://github.com/zeux/meshoptimizer',
        {
          summary:
            'MIT-licensed geometry simplification, meshlet/index optimization, and draw-call batching library widely used to cut triangle counts and stabilize 60+ FPS on dense custom maps.',
          sourceType: 'github',
          sourceName: 'GitHub · zeux/meshoptimizer',
          categories: ['fps', 'map_development', 'weapons', 'characters'],
          isGenuinelyNew: true,
          acknowledgedByOwner: false,
          firstDiscoveredAt: now,
          lastVerifiedAt: now,
          compatibility: {
            status: 'compatible',
            targetEngine: 'Offline XModel / GfxWorld Build Pipeline',
            rule001Safe: true,
            testedOn: 'Read-only license & CLI workflow audit ($0 MIT license)',
            notes: 'Runs strictly as an offline build-time geometry optimizer before native BO7 packaging; requires Owner review prior to local installation.',
          },
          assignedAgents: [
            {
              agentId: 'codex-3',
              agentName: 'Codex 3',
              lane: 'LOD generation, geometry optimization & draw-call reduction',
              assignedAt: now,
              assignedBy: 'Research Coordinator',
            },
          ],
          potentialBenefits: [
            'Automates multi-tier LOD generation for Nacht, Giant, Kino, Origins, and Mustafar',
            'Reduces draw calls and vertex shading load to protect RTX 3060 12GB frame times',
            'Zero licensing cost ($0 MIT)',
          ],
          unresolvedBlockers: [
            'Major blocker: FPS — LOD generation, geometry optimization and reduced draw calls',
            'In-game FPS telemetry verification still pending live BO7 playtest',
          ],
          implementationProgress: {
            pct: 20,
            stage: 'read_only_cataloged',
            lastUpdateNote: 'Cataloged in read-only mode; pending Owner review before installing local CLI tool.',
          },
          readOnlyLocked: true,
          securityReviewState: 'read_only_only',
          approvalRequestId: null,
        },
      ),
      makeItem(
        'res-kronus-native-map-loader',
        'Modding Community Notes: Standalone Zone Mounting & Runtime Map Switching',
        'https://github.com/Scobalula/Greyhound',
        {
          summary:
            'Community reference architecture for asset container discovery, isolated mod container mounting, and switching custom zones cleanly without replacing stock retail host maps.',
          sourceType: 'modding_community',
          sourceName: 'COD Modding Community · Asset Container & Loader Patterns',
          categories: ['native_compiler', 'zombies', 'map_development', 'ghosts'],
          isGenuinelyNew: false,
          acknowledgedByOwner: true,
          firstDiscoveredAt: olderStamp,
          lastVerifiedAt: now,
          compatibility: {
            status: 'partial_adaptation_needed',
            targetEngine: 'Kronus Isolated Mod Container + Native BO7 Loader',
            rule001Safe: true,
            testedOn: 'Read-only architectural review',
            notes: 'Must be adapted strictly to Kronus isolated mount hooks so stock BO7 host files are never overwritten.',
          },
          assignedAgents: [
            {
              agentId: 'codex-2',
              agentName: 'Codex 2',
              lane: 'Native custom map loading & restart-free map switching',
              assignedAt: olderStamp,
              assignedBy: 'Research Coordinator',
            },
          ],
          potentialBenefits: [
            'Unblocks independent custom map loading without hijacking stock retail host maps',
            'Supports switching between Nacht, Giant, Kino, Origins, Mustafar, and Extinction maps without restarting BO7',
          ],
          unresolvedBlockers: [
            'Priority 4: Native custom map loading — load custom maps independently without stock host maps',
            'Major blocker: Map switching — switch between custom maps without restarting BO7',
          ],
          implementationProgress: {
            pct: 35,
            stage: 'compatibility_checked',
            lastUpdateNote: 'Isolated loader hook spec drafted; requires native BO7 runtime verification.',
          },
          readOnlyLocked: true,
          securityReviewState: 'read_only_only',
          approvalRequestId: null,
        },
      ),
      makeItem(
        'res-cod-weapon-rig-retarget',
        'Cast / SEAnim Open Model & Skeleton Retargeting Format Specification',
        'https://github.com/dtzxporter/cast',
        {
          summary:
            'Open specification for Call of Duty skeletal rigs, weapon viewmodel bones, and animation clips (Cryptids, Zombies, Primis characters, and Venom-X / Ray Gun viewmodels).',
          sourceType: 'github',
          sourceName: 'GitHub · dtzxporter/cast',
          categories: ['weapons', 'characters', 'ghosts', 'zombies'],
          isGenuinelyNew: false,
          acknowledgedByOwner: true,
          firstDiscoveredAt: olderStamp,
          lastVerifiedAt: now,
          compatibility: {
            status: 'compatible',
            targetEngine: 'Weapon Studio & Character Studio Retargeter',
            rule001Safe: true,
            testedOn: 'Format schema validated against existing bone hierarchy maps',
            notes: 'Supports Cryptid multi-limbed rigs and BO3/Ghosts weapon anim curves cleanly in read-only import pipelines.',
          },
          assignedAgents: [
            {
              agentId: 'codex-4',
              agentName: 'Codex 4',
              lane: 'Cryptid/Zombie skeleton retargeting & custom weapon anims',
              assignedAt: olderStamp,
              assignedBy: 'Research Coordinator',
            },
          ],
          potentialBenefits: [
            'Standardizes Cryptid, Zombie, and character bone retargeting across Ghosts and BO3 imports',
            'Streamlines Venom-X, Ray Gun, and custom weapon viewmodel animation verification',
          ],
          unresolvedBlockers: [
            'Major blocker: Extinction gameplay — Cryptids, classes, progression and co-op integration into BO7',
          ],
          implementationProgress: {
            pct: 40,
            stage: 'compatibility_checked',
            lastUpdateNote: 'Bone-map schema verified; waiting on extracted Point of Contact Cryptid assets.',
          },
          readOnlyLocked: true,
          securityReviewState: 'read_only_only',
          approvalRequestId: null,
        },
      ),
      makeItem(
        'res-discord-kronus-announcements',
        'Accessible Modding Discord Announcements — Kronus Hook & UI Menu Updates',
        'https://discord.com/developers/docs/resources/channel',
        {
          summary:
            'Read-only digest channel policy for publicly accessible Discord developer announcements covering Kronus mod loader updates, BO7 custom menu hooks, and known stability regressions.',
          sourceType: 'discord',
          sourceName: 'Accessible Discord Announcements (Read-Only Feed)',
          categories: ['zombies', 'map_development', 'ai_integration'],
          isGenuinelyNew: true,
          acknowledgedByOwner: false,
          firstDiscoveredAt: now,
          lastVerifiedAt: now,
          compatibility: {
            status: 'pending_review',
            targetEngine: 'Blackwing Edition Main Menu & Kronus Loader',
            rule001Safe: true,
            testedOn: 'Read-only policy verified (no bot tokens or private scraping)',
            notes: 'Tracks only Owner-accessible public announcement channels when configured; zero unauthorized scraping.',
          },
          assignedAgents: [
            {
              agentId: 'gemini',
              agentName: 'Gemini',
              lane: 'Read-only daily research digest & announcement triage',
              assignedAt: now,
              assignedBy: 'Research Coordinator',
            },
          ],
          potentialBenefits: [
            'Flags breaking Kronus loader updates before playtest builds are compiled',
            'Tracks community findings for implementing the approved Blackwing Edition Main Menu inside BO7',
          ],
          unresolvedBlockers: [
            'Major blocker: Main menu — implement approved Blackwing Edition design inside BO7',
            'Priority 5: AI agent connectivity — verify all newly provisioned agents respond reliably',
          ],
          implementationProgress: {
            pct: 30,
            stage: 'read_only_cataloged',
            lastUpdateNote: 'Read-only announcement digest schema active; awaiting PC bridge Discord relay binding if desired.',
          },
          readOnlyLocked: true,
          securityReviewState: 'read_only_only',
          approvalRequestId: null,
        },
      ),
      makeItem(
        'res-mcp-agent-health-protocol',
        'Model Context Protocol & Scoped Agent Provisioning Handshake Spec',
        'https://modelcontextprotocol.io/specification',
        {
          summary:
            'Open specification for scoped tool permissions, structured agent health heartbeats, and read-only research sandboxing without incurring paid API spend.',
          sourceType: 'docs',
          sourceName: 'Model Context Protocol · Open Specification',
          categories: ['ai_integration'],
          isGenuinelyNew: false,
          acknowledgedByOwner: true,
          firstDiscoveredAt: olderStamp,
          lastVerifiedAt: now,
          compatibility: {
            status: 'compatible',
            targetEngine: 'Blackwing Nexus & Codex 1–30 Provisioning',
            rule001Safe: true,
            testedOn: 'Verified against Station 2 read-only guardrails',
            notes: 'Supports scoped per-agent tokens, deterministic heartbeats, and strict $0 spend caps.',
          },
          assignedAgents: [
            {
              agentId: 'muse',
              agentName: 'Muse',
              lane: 'Codex agent session verification & Nexus connectivity',
              assignedAt: olderStamp,
              assignedBy: 'Research Coordinator',
            },
          ],
          potentialBenefits: [
            'Improves diagnostic clarity when verifying all newly provisioned Codex agents',
            'Prevents overlapping agent research runs via deterministic task locks',
          ],
          unresolvedBlockers: [
            'Priority 5: AI agent connectivity — latest agent sessions remain unverified',
            'Major blocker: Station 2 — verify every new control works with the actual PC backend',
          ],
          implementationProgress: {
            pct: 55,
            stage: 'compatibility_checked',
            lastUpdateNote: 'Handshake schema aligned with Station 2 Connection Doctor; awaiting live PC agent responses.',
          },
          readOnlyLocked: true,
          securityReviewState: 'read_only_only',
          approvalRequestId: null,
        },
      ),
      makeItem(
        'res-tool-graywolf',
        'GrayWolf — Call of Duty FastFile & Material Inspection Reference',
        'https://github.com/Scobalula/Greyhound',
        {
          summary:
            'Community reference toolset tracked for material/image header extraction, normal-map channel inspection, and asset cross-referencing across IW6/T7/IW9 titles.',
          sourceType: 'github',
          sourceName: 'GitHub · GrayWolf / Greyhound Asset Lineage',
          categories: ['ghosts', 'zombies', 'native_compiler', 'map_development'],
          isGenuinelyNew: true,
          acknowledgedByOwner: false,
          firstDiscoveredAt: now,
          lastVerifiedAt: now,
          upstreamVersion: 'upstream-tracked (read-only)',
          localVersion: 'not installed (awaiting security review)',
          pipelineStage: 'research',
          implementationOutcome: null,
          compatibility: {
            status: 'partial_adaptation_needed',
            targetEngine: 'IW6 / BO7 Asset Inspection Pipeline',
            rule001Safe: true,
            testedOn: 'Read-only metadata comparison only',
            notes: 'Useful for read-only material/texture inspection; requires security review before local execution.',
          },
          assignedAgents: [
            {
              agentId: 'bw-anti-2',
              agentName: 'Antigravity 2',
              lane: 'IW6 asset layout & material header inspection',
              assignedAt: now,
              assignedBy: 'Research Coordinator',
            },
          ],
          potentialBenefits: [
            'Cross-checks missing albedo & normal maps on Giant, Kino, and Point of Contact',
            'Compares upstream extraction capabilities without touching stock game files',
          ],
          unresolvedBlockers: [
            'Priority 2: Ghosts IW6 fastfile extraction',
            'Priority 3: BO7 material compiler — missing textures & normal maps',
          ],
          implementationProgress: {
            pct: 15,
            stage: 'read_only_cataloged',
            lastUpdateNote: 'Tracked in Research -> Assign stage; read-only locked.',
          },
          readOnlyLocked: true,
          securityReviewState: 'read_only_only',
          approvalRequestId: null,
        },
      ),
      makeItem(
        'res-tool-husky',
        'Husky — Call of Duty Map Geometry & .map Exporter Reference',
        'https://github.com/Scobalula/Husky',
        {
          summary:
            'Open-source Call of Duty map geometry exporter supporting static mesh & GfxWorld structure inspection for classic COD maps (WaW through Ghosts/BO3).',
          sourceType: 'github',
          sourceName: 'GitHub · Scobalula/Husky',
          categories: ['ghosts', 'zombies', 'map_development', 'fps'],
          isGenuinelyNew: true,
          acknowledgedByOwner: false,
          firstDiscoveredAt: now,
          lastVerifiedAt: now,
          upstreamVersion: 'v1.x upstream',
          localVersion: 'not installed (read-only audit)',
          pipelineStage: 'assigned',
          implementationOutcome: null,
          compatibility: {
            status: 'partial_adaptation_needed',
            targetEngine: 'BW-IAF/1 Geometry Conversion Input',
            rule001Safe: true,
            testedOn: 'Read-only source audit',
            notes: 'Helpful for Point of Contact & classic Zombies geometry reference; must stay isolated from stock BO7 directories.',
          },
          assignedAgents: [
            {
              agentId: 'bw-codex-1',
              agentName: 'Codex 1',
              lane: 'Point of Contact geometry & LOD reference audit',
              assignedAt: now,
              assignedBy: 'Research Coordinator',
            },
          ],
          potentialBenefits: [
            'Accelerates Point of Contact and Origins geometry export verification',
            'Feeds triangle/draw-call budgets for FPS optimization',
          ],
          unresolvedBlockers: [
            'Priority 1: Ghosts extraction clearance',
            'Priority 2: Ghosts IW6 fastfile extraction',
          ],
          implementationProgress: {
            pct: 20,
            stage: 'compatibility_checked',
            lastUpdateNote: 'Assigned for read-only schema comparison; not installed.',
          },
          readOnlyLocked: true,
          securityReviewState: 'read_only_only',
          approvalRequestId: null,
        },
      ),
      makeItem(
        'res-tool-gsc-tool',
        'gsc-tool — Open-Source GSC/CSC Compiler & Decompiler Reference',
        'https://github.com/xensik/gsc-tool',
        {
          summary:
            'Open-source Call of Duty GSC script compiler/decompiler documenting IW6 Ghosts & T7/T8 bytecode opcodes for Extinction hive drills, Cryptids, perks, and Easter eggs.',
          sourceType: 'github',
          sourceName: 'GitHub · xensik/gsc-tool',
          categories: ['ghosts', 'zombies', 'native_compiler', 'weapons', 'characters'],
          isGenuinelyNew: true,
          acknowledgedByOwner: false,
          firstDiscoveredAt: now,
          lastVerifiedAt: now,
          upstreamVersion: 'v1.5+ upstream',
          localVersion: 'not installed (read-only audit)',
          pipelineStage: 'assigned',
          implementationOutcome: null,
          compatibility: {
            status: 'compatible',
            targetEngine: 'Extinction & Zombies Gameplay Scripting Reference',
            rule001Safe: true,
            testedOn: 'Read-only opcode spec audit',
            notes: 'Directly assists translating Ghosts Extinction & Zombies scripts into BO7 isolated mod scripts.',
          },
          assignedAgents: [
            {
              agentId: 'bw-iceman',
              agentName: 'Iceman',
              lane: 'Extinction hive drilling, Teeth, classes & Cryptid script parity',
              assignedAt: now,
              assignedBy: 'Research Coordinator',
            },
          ],
          potentialBenefits: [
            'Speeds up Teeth, 4 classes, Relics, hive drilling, and escape sequence scripting',
            'Supports Nacht, Giant, Kino, Origins, and Mustafar gameplay script validation',
          ],
          unresolvedBlockers: [
            'Major blocker: Extinction gameplay integration into BO7',
          ],
          implementationProgress: {
            pct: 30,
            stage: 'compatibility_checked',
            lastUpdateNote: 'Read-only reference assigned to Iceman & Claude Code 3.',
          },
          readOnlyLocked: true,
          securityReviewState: 'read_only_only',
          approvalRequestId: null,
        },
      ),
      makeItem(
        'res-tool-zonetool',
        'ZoneTool — Native FastFile Zone Builder & IW6 Asset Pipeline Reference',
        'https://github.com/ZoneTool/zonetool',
        {
          summary:
            'Open-source IW5/IW6/H1 FastFile zone compiler reference detailing asset pools, material techsets, XModel surfaces, and standalone zone loading.',
          sourceType: 'github',
          sourceName: 'GitHub · ZoneTool/zonetool',
          categories: ['ghosts', 'native_compiler', 'map_development'],
          isGenuinelyNew: true,
          acknowledgedByOwner: false,
          firstDiscoveredAt: now,
          lastVerifiedAt: now,
          upstreamVersion: 'main (upstream)',
          localVersion: 'reference only (read-only)',
          pipelineStage: 'assigned',
          implementationOutcome: null,
          compatibility: {
            status: 'partial_adaptation_needed',
            targetEngine: 'IW6 Extraction & Native BO7 Zone Loader Reference',
            rule001Safe: true,
            testedOn: 'Read-only C++ struct audit',
            notes: 'IW6 asset pool definitions directly inform Ghosts extraction and independent native map loading contracts.',
          },
          assignedAgents: [
            {
              agentId: 'bw-anti-3',
              agentName: 'Antigravity 3',
              lane: 'Independent native map loading & seamless map switching architecture',
              assignedAt: now,
              assignedBy: 'Research Coordinator',
            },
          ],
          potentialBenefits: [
            'Clarifies IW6 fastfile asset tables for Ghosts Point of Contact',
            'Informs standalone custom map zone mounting without stock host maps',
          ],
          unresolvedBlockers: [
            'Priority 2: Ghosts IW6 fastfile extraction',
            'Priority 4: Native custom map loading without stock host maps',
          ],
          implementationProgress: {
            pct: 25,
            stage: 'compatibility_checked',
            lastUpdateNote: 'Assigned for read-only structural contract mapping.',
          },
          readOnlyLocked: true,
          securityReviewState: 'read_only_only',
          approvalRequestId: null,
        },
      ),
    ];
  }

  private createDefaultState(): ResearchDiskState {
    const now = nowIso();
    const discoveries = this.createSeedDiscoveries();
    const summaryConfig: DailyResearchSummaryConfig = {
      enabled: true,
      scheduleTime: '07:30',
      timezone: 'America/Los_Angeles',
      sources: {
        publicGithubRepos: true,
        developerDocs: true,
        moddingCommunities: true,
        accessibleDiscordAnnouncements: true,
      },
      watchedCategories: [...ALL_RESEARCH_CATEGORIES],
      readOnlyByDefault: true,
      requireReviewBeforeInstall: true,
      zeroSpendLocked: true,
      rule001Enforced: true,
      updatedAt: now,
      updatedBy: 'Station 2 Policy Default',
    };

    const initialState: ResearchDiskState = {
      version: 1,
      discoveries,
      summaryConfig,
      latestDigest: null,
      preventedDuplicates: [],
      coordination: {
        museLane: 'Local PC scripts, Codex provisioning, Ghosts extraction staging & replacement reviewer coordination',
        kiloLane: 'BO7 native material/map compiler repairs & format contracts',
        station2WebLane: 'External Research Center UI tab, read-only GET /api/research/center bridge & Owner approval gating',
        nonConflictingFileLocksActive: true,
        lastVerifiedAt: now,
      },
    };
    initialState.latestDigest = this.composeDigest(initialState, 'Station 2 Initial Sync', 'Local verified research baseline loaded (read-only).');
    return initialState;
  }

  private loadOrInit(): ResearchDiskState {
    try {
      if (fs.existsSync(this.statePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf8')) as Partial<ResearchDiskState>;
        if (parsed && Array.isArray(parsed.discoveries) && parsed.summaryConfig) {
          const base = this.createDefaultState();
          return {
            ...base,
            ...parsed,
            summaryConfig: {
              ...base.summaryConfig,
              ...parsed.summaryConfig,
              sources: {
                ...base.summaryConfig.sources,
                ...(parsed.summaryConfig.sources ?? {}),
              },
              // Hard-locked safety rails
              readOnlyByDefault: true,
              requireReviewBeforeInstall: true,
              zeroSpendLocked: true,
              rule001Enforced: true,
            },
            preventedDuplicates: Array.isArray(parsed.preventedDuplicates) ? parsed.preventedDuplicates : [],
          };
        }
      }
    } catch {
      // Fall back to deterministic seed
    }
    const fresh = this.createDefaultState();
    this.persist(fresh);
    return fresh;
  }

  private persist(next: ResearchDiskState): void {
    this.state = next;
    fs.writeFileSync(this.statePath, JSON.stringify(next, null, 2), 'utf8');
  }

  public getBlockerPrioritySnapshot(): BlockerPrioritySnapshot {
    return {
      updatedAt: nowIso(),
      recommendedFocus:
        'Concentrate newly available agents on three areas: Ghosts extraction, compiler repairs, and native map loading. Solving those unlocks nearly every map in development.',
      honestVerificationNote:
        'Firewall and initial storage blockers have been addressed. Replacement reviewers have not yet confirmed acceptance, and latest agent sessions and in-game gameplay readiness remain unverified.',
      criticalBlockers: [
        {
          priority: 1,
          id: 'crit-ghosts-clearance',
          blocker: 'Ghosts extraction clearance',
          needed: 'Replacement reviewers complete the security checks.',
          categories: ['ghosts'],
          verified: false,
        },
        {
          priority: 2,
          id: 'crit-ghosts-iw6-extraction',
          blocker: 'Ghosts IW6 fastfile extraction',
          needed: 'Successfully extract Point of Contact geometry and assets.',
          categories: ['ghosts', 'map_development'],
          verified: false,
        },
        {
          priority: 3,
          id: 'crit-bo7-material-compiler',
          blocker: 'BO7 material compiler',
          needed: 'Fix transparent materials, missing textures and normal maps.',
          categories: ['native_compiler', 'zombies', 'map_development'],
          verified: false,
        },
        {
          priority: 4,
          id: 'crit-native-custom-map-loading',
          blocker: 'Native custom map loading',
          needed: 'Load custom maps independently without stock host maps.',
          categories: ['native_compiler', 'map_development', 'zombies'],
          verified: false,
        },
        {
          priority: 5,
          id: 'crit-ai-agent-connectivity',
          blocker: 'AI agent connectivity',
          needed: 'Get all newly provisioned agents responding and working.',
          categories: ['ai_integration'],
          verified: false,
        },
      ],
      majorBlockers: [
        {
          id: 'maj-extinction-gameplay',
          blocker: 'Extinction gameplay',
          remaining: 'Integrate Teeth, classes, Cryptids, Relics, progression and co-op into BO7.',
          categories: ['ghosts', 'characters', 'weapons'],
        },
        {
          id: 'maj-fps',
          blocker: 'FPS',
          remaining: 'LOD generation, geometry optimization and reduced draw calls.',
          categories: ['fps', 'map_development'],
        },
        {
          id: 'maj-map-switching',
          blocker: 'Map switching',
          remaining: 'Switch between custom maps without restarting BO7.',
          categories: ['native_compiler', 'map_development'],
        },
        {
          id: 'maj-main-menu',
          blocker: 'Main menu',
          remaining: 'Implement approved Blackwing Edition design inside BO7.',
          categories: ['map_development', 'zombies'],
        },
        {
          id: 'maj-storage',
          blocker: 'Storage',
          remaining: 'C: is above minimum but still has limited headroom.',
          categories: ['map_development', 'native_compiler'],
        },
        {
          id: 'maj-station2-backend',
          blocker: 'Station 2',
          remaining: 'Verify that every new control works with the actual PC backend.',
          categories: ['ai_integration'],
        },
      ],
      mapsWaitingGameplayTesting: [
        { mapId: 'nacht', map: 'Nacht', remainingWork: 'Install and test compiled package.', gameplayVerified: false },
        { mapId: 'giant', map: 'Giant', remainingWork: 'Material compiler repair and gameplay verification.', gameplayVerified: false },
        { mapId: 'kino', map: 'Kino', remainingWork: 'Missing texture repairs and retest.', gameplayVerified: false },
        { mapId: 'origins', map: 'Origins', remainingWork: 'Compilation and integration.', gameplayVerified: false },
        { mapId: 'mustafar', map: 'Mustafar', remainingWork: 'Verify geometry and starting-room functionality.', gameplayVerified: false },
      ],
    };
  }

  private composeDigest(
    state: ResearchDiskState,
    triggeredBy: string,
    liveGithubCheckNote: string,
  ): DailyResearchDigest {
    const enabledSources: ResearchSourceType[] = [];
    if (state.summaryConfig.sources.publicGithubRepos) enabledSources.push('github');
    if (state.summaryConfig.sources.developerDocs) enabledSources.push('docs');
    if (state.summaryConfig.sources.moddingCommunities) enabledSources.push('modding_community');
    if (state.summaryConfig.sources.accessibleDiscordAnnouncements) enabledSources.push('discord');

    const watchedSet = new Set(state.summaryConfig.watchedCategories);
    const matching = state.discoveries.filter(
      (d) => enabledSources.includes(d.sourceType) && d.categories.some((c) => watchedSet.has(c)),
    );

    const sourceBreakdown: Record<ResearchSourceType, number> = {
      github: 0,
      docs: 0,
      modding_community: 0,
      discord: 0,
    };
    for (const item of matching) {
      sourceBreakdown[item.sourceType] += 1;
    }

    const genuinelyNew = matching.filter((d) => d.isGenuinelyNew);
    const highlights = [...genuinelyNew, ...matching.filter((d) => !d.isGenuinelyNew)]
      .slice(0, 6)
      .map((d) => ({
        discoveryId: d.id,
        title: d.title,
        sourceType: d.sourceType,
        isGenuinelyNew: d.isGenuinelyNew,
        keyTakeaway: d.potentialBenefits[0] ?? d.summary,
      }));

    return {
      digestId: makeId('digest'),
      generatedAt: nowIso(),
      triggeredBy,
      sourcesCovered: enabledSources,
      totalDiscoveriesIndexed: matching.length,
      genuinelyNewCount: genuinelyNew.length,
      duplicatesPreventedCount: state.preventedDuplicates.length,
      pendingSecurityReviewCount: matching.filter((d) => d.securityReviewState === 'pending_owner_review').length,
      highlights,
      sourceBreakdown,
      liveGithubCheckNote,
    };
  }

  private computeNextScheduledIso(scheduleTime: string): string {
    const match = /^(\d{2}):(\d{2})$/.exec(scheduleTime);
    const hours = match ? Math.min(23, Math.max(0, Number(match[1]))) : 7;
    const mins = match ? Math.min(59, Math.max(0, Number(match[2]))) : 30;
    const next = new Date();
    next.setHours(hours, mins, 0, 0);
    if (next.getTime() <= Date.now()) {
      next.setDate(next.getDate() + 1);
    }
    return next.toISOString();
  }

  public async getResearchCenterSnapshot(options: {
    category?: string;
    sourceType?: string;
    onlyNew?: boolean;
    query?: string;
    adapter?: BlackwingStationAdapter;
  }) {
    let upstreamBridge: {
      attempted: boolean;
      connected: boolean;
      mergedCount: number;
      note: string;
    } = {
      attempted: false,
      connected: false,
      mergedCount: 0,
      note: 'Operating on Station 2 persistent read-only research store (PC backend not reachable from cloud runtime).',
    };

    // Opportunistic read-only merge from upstream PC Nexus /api/research/center when configured & reachable
    if (options.adapter) {
      const cfgStatus = await options.adapter.checkStatus().catch(() => null);
      if (cfgStatus?.configured && cfgStatus.connected && process.env.BLACKWING_API_BASE_URL) {
        upstreamBridge.attempted = true;
        try {
          const target = new URL('/api/research/center', process.env.BLACKWING_API_BASE_URL);
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 2500);
          try {
            const headers: Record<string, string> = { Accept: 'application/json' };
            if (process.env.BLACKWING_API_TOKEN) {
              headers.Authorization = `Bearer ${process.env.BLACKWING_API_TOKEN.trim()}`;
            }
            const res = await fetch(target.toString(), { headers, signal: controller.signal });
            if (res.ok) {
              const payload = (await res.json()) as { discoveries?: unknown[] };
              upstreamBridge.connected = true;
              if (Array.isArray(payload.discoveries)) {
                let merged = 0;
                for (const raw of payload.discoveries) {
                  if (!raw || typeof raw !== 'object') continue;
                  const item = raw as Partial<ResearchDiscoveryItem>;
                  if (typeof item.title !== 'string' || typeof item.sourceUrl !== 'string') continue;
                  if (!isSafeHttpsUrl(item.sourceUrl)) continue;
                  const fp = computeDiscoveryFingerprint(item.sourceUrl, item.title);
                  if (this.state.discoveries.some((d) => d.fingerprint === fp)) continue;
                  const validCats = Array.isArray(item.categories)
                    ? item.categories.filter((c): c is ResearchCategory =>
                        ALL_RESEARCH_CATEGORIES.includes(c as ResearchCategory),
                      )
                    : (['map_development'] as ResearchCategory[]);
                  this.state.discoveries.unshift({
                    id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : makeId('res-pc'),
                    fingerprint: fp,
                    title: item.title.trim().slice(0, 160),
                    summary: typeof item.summary === 'string' ? item.summary.trim().slice(0, 500) : 'Discovered via PC Nexus backend.',
                    sourceType:
                      item.sourceType === 'github' ||
                      item.sourceType === 'docs' ||
                      item.sourceType === 'modding_community' ||
                      item.sourceType === 'discord'
                        ? item.sourceType
                        : 'github',
                    sourceName: typeof item.sourceName === 'string' ? item.sourceName.trim().slice(0, 120) : 'PC Nexus Research Feed',
                    sourceUrl: item.sourceUrl.trim(),
                    categories: validCats.length > 0 ? validCats : ['map_development'],
                    isGenuinelyNew: true,
                    acknowledgedByOwner: false,
                    firstDiscoveredAt: typeof item.firstDiscoveredAt === 'string' ? item.firstDiscoveredAt : nowIso(),
                    lastVerifiedAt: nowIso(),
                    compatibility: item.compatibility ?? {
                      status: 'pending_review',
                      targetEngine: 'BO7 / Station 2',
                      rule001Safe: true,
                      testedOn: 'Upstream PC report (read-only)',
                      notes: 'Awaiting local compatibility check and Owner review.',
                    },
                    assignedAgents: Array.isArray(item.assignedAgents) ? item.assignedAgents : [],
                    potentialBenefits: Array.isArray(item.potentialBenefits) ? item.potentialBenefits : [],
                    unresolvedBlockers: Array.isArray(item.unresolvedBlockers) ? item.unresolvedBlockers : [],
                    implementationProgress: item.implementationProgress ?? {
                      pct: 10,
                      stage: 'read_only_cataloged',
                      lastUpdateNote: 'Synced read-only from PC backend.',
                    },
                    readOnlyLocked: true,
                    securityReviewState: 'read_only_only',
                    approvalRequestId: null,
                  });
                  merged += 1;
                }
                if (merged > 0) {
                  this.persist({ ...this.state });
                }
                upstreamBridge.mergedCount = merged;
                upstreamBridge.note = `Connected to PC backend /api/research/center (${merged} new deduplicated discoveries merged).`;
              } else {
                upstreamBridge.note = 'Connected to PC backend /api/research/center (no new items to merge).';
              }
            } else {
              upstreamBridge.note = `PC backend /api/research/center returned HTTP ${res.status}; serving Station 2 persistent store.`;
            }
          } finally {
            clearTimeout(timer);
          }
        } catch {
          upstreamBridge.note = 'PC backend /api/research/center unreachable; serving Station 2 persistent read-only store.';
        }
      }
    }

    const catFilter =
      options.category && ALL_RESEARCH_CATEGORIES.includes(options.category as ResearchCategory)
        ? (options.category as ResearchCategory)
        : null;
    const srcFilter =
      options.sourceType === 'github' ||
      options.sourceType === 'docs' ||
      options.sourceType === 'modding_community' ||
      options.sourceType === 'discord'
        ? options.sourceType
        : null;
    const q = (options.query ?? '').trim().toLowerCase();

    const filtered = this.state.discoveries.filter((item) => {
      if (catFilter && !item.categories.includes(catFilter)) return false;
      if (srcFilter && item.sourceType !== srcFilter) return false;
      if (options.onlyNew && !item.isGenuinelyNew) return false;
      if (q) {
        const hay = [
          item.title,
          item.summary,
          item.sourceName,
          item.sourceUrl,
          item.compatibility.notes,
          ...item.potentialBenefits,
          ...item.unresolvedBlockers,
          ...item.assignedAgents.map((a) => `${a.agentName} ${a.lane}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const categoryCounts: Record<ResearchCategory, number> = {
      ghosts: 0,
      zombies: 0,
      native_compiler: 0,
      fps: 0,
      weapons: 0,
      characters: 0,
      ai_integration: 0,
      map_development: 0,
    };
    for (const d of this.state.discoveries) {
      for (const c of d.categories) {
        categoryCounts[c] += 1;
      }
    }

    return {
      ok: true,
      endpoint: '/api/research/center',
      generatedAt: nowIso(),
      policy: {
        readOnlyByDefault: true,
        requireReviewBeforeInstallOrExec: true,
        rule001Enforced: true,
        zeroSpendLocked: true,
        duplicateAssignmentPreventionActive: true,
      },
      upstreamBridge,
      summary: {
        totalDiscoveries: this.state.discoveries.length,
        filteredCount: filtered.length,
        genuinelyNewCount: this.state.discoveries.filter((d) => d.isGenuinelyNew).length,
        pendingReviewCount: this.state.discoveries.filter((d) => d.securityReviewState === 'pending_owner_review').length,
        assignedAgentsTotal: this.state.discoveries.reduce((acc, d) => acc + d.assignedAgents.length, 0),
        duplicatesPreventedCount: this.state.preventedDuplicates.length,
        categoryCounts,
      },
      filters: {
        categories: ALL_RESEARCH_CATEGORIES.map((id) => ({
          id,
          label: RESEARCH_CATEGORY_LABELS[id],
          count: categoryCounts[id],
        })),
        activeCategory: catFilter ?? 'all',
        activeSourceType: srcFilter ?? 'all',
        onlyNew: Boolean(options.onlyNew),
        query: q,
      },
      discoveries: filtered,
      dailySummaryConfig: {
        ...this.state.summaryConfig,
        nextScheduledAt: this.state.summaryConfig.enabled
          ? this.computeNextScheduledIso(this.state.summaryConfig.scheduleTime)
          : null,
      },
      latestDigest: this.state.latestDigest,
      blockerPriorities: this.getBlockerPrioritySnapshot(),
      preventedDuplicates: this.state.preventedDuplicates.slice(0, 15),
      coordination: this.state.coordination,
    };
  }

  public addDiscovery(
    input: {
      title: string;
      summary: string;
      sourceType: ResearchSourceType;
      sourceName: string;
      sourceUrl: string;
      categories: ResearchCategory[];
      potentialBenefits?: string[];
      unresolvedBlockers?: string[];
      compatibilityNotes?: string;
    },
    actor: string,
  ):
    | { ok: true; discovery: ResearchDiscoveryItem }
    | { ok: false; status: number; error: string; duplicateOfId?: string } {
    const title = input.title.trim();
    const sourceUrl = input.sourceUrl.trim();
    if (title.length < 4) {
      return { ok: false, status: 400, error: 'Discovery title must be at least 4 characters.' };
    }
    if (!isSafeHttpsUrl(sourceUrl)) {
      return { ok: false, status: 400, error: 'Provide a valid public http(s) source link.' };
    }
    const validCategories = input.categories.filter((c) => ALL_RESEARCH_CATEGORIES.includes(c));
    if (validCategories.length === 0) {
      return { ok: false, status: 400, error: 'Select at least one research category.' };
    }

    const fingerprint = computeDiscoveryFingerprint(sourceUrl, title);
    const existing = this.state.discoveries.find(
      (d) =>
        d.fingerprint === fingerprint ||
        d.sourceUrl.trim().toLowerCase().replace(/\/+$/, '') === sourceUrl.toLowerCase().replace(/\/+$/, ''),
    );
    if (existing) {
      const record: PreventedDuplicateRecord = {
        id: makeId('dedupe'),
        kind: 'discovery',
        key: fingerprint,
        reason: `Duplicate discovery prevented: "${title}" matches existing record "${existing.title}" (${existing.id}).`,
        attemptedBy: actor,
        preventedAt: nowIso(),
      };
      this.persist({
        ...this.state,
        preventedDuplicates: [record, ...this.state.preventedDuplicates].slice(0, 50),
      });
      return {
        ok: false,
        status: 409,
        error: record.reason,
        duplicateOfId: existing.id,
      };
    }

    const now = nowIso();
    const discovery: ResearchDiscoveryItem = {
      id: makeId('res'),
      fingerprint,
      title: title.slice(0, 160),
      summary: (input.summary.trim() || 'Cataloged read-only external tool discovery.').slice(0, 500),
      sourceType: input.sourceType,
      sourceName: (input.sourceName.trim() || new URL(sourceUrl).hostname).slice(0, 120),
      sourceUrl,
      categories: Array.from(new Set(validCategories)),
      isGenuinelyNew: true,
      acknowledgedByOwner: false,
      firstDiscoveredAt: now,
      lastVerifiedAt: now,
      compatibility: {
        status: 'pending_review',
        targetEngine: 'BO7 / Station 2',
        rule001Safe: true,
        testedOn: 'Read-only intake (not installed or executed)',
        notes: (input.compatibilityNotes?.trim() || 'Awaiting read-only compatibility audit and Owner review.').slice(0, 320),
      },
      assignedAgents: [],
      potentialBenefits: (input.potentialBenefits ?? []).map((b) => b.trim()).filter(Boolean).slice(0, 6),
      unresolvedBlockers: (input.unresolvedBlockers ?? []).map((b) => b.trim()).filter(Boolean).slice(0, 6),
      implementationProgress: {
        pct: 10,
        stage: 'read_only_cataloged',
        lastUpdateNote: `Cataloged in read-only mode by ${actor}.`,
      },
      readOnlyLocked: true,
      securityReviewState: 'read_only_only',
      approvalRequestId: null,
    };

    const nextState: ResearchDiskState = {
      ...this.state,
      discoveries: [discovery, ...this.state.discoveries],
    };
    nextState.latestDigest = this.composeDigest(nextState, actor, 'Updated digest after new read-only discovery intake.');
    this.persist(nextState);
    return { ok: true, discovery };
  }

  public assignAgent(
    discoveryId: string,
    input: { agentId: string; agentName: string; lane: string },
    actor: string,
  ):
    | { ok: true; discovery: ResearchDiscoveryItem; assignment: ResearchAgentAssignment }
    | { ok: false; status: number; error: string } {
    const idx = this.state.discoveries.findIndex((d) => d.id === discoveryId);
    if (idx === -1) {
      return { ok: false, status: 404, error: `Unknown research discovery "${discoveryId}".` };
    }
    const agentId = input.agentId.trim();
    const agentName = input.agentName.trim() || agentId;
    const lane = input.lane.trim() || 'Read-only compatibility & impact evaluation';
    if (!agentId) {
      return { ok: false, status: 400, error: 'agentId is required.' };
    }
    if (agentId.toLowerCase().includes('ollama')) {
      return {
        ok: false,
        status: 409,
        error: 'Ollama is excluded from active development assignments per Owner directive.',
      };
    }

    const target = this.state.discoveries[idx];
    const dedupeKey = computeAssignmentDedupeKey(target.id, agentId);
    const alreadyAssigned = target.assignedAgents.find(
      (a) => a.dedupeKey === dedupeKey || a.agentId.toLowerCase() === agentId.toLowerCase(),
    );
    if (alreadyAssigned) {
      const record: PreventedDuplicateRecord = {
        id: makeId('dedupe'),
        kind: 'assignment',
        key: dedupeKey,
        reason: `Duplicate research assignment prevented: ${agentName} is already assigned to "${target.title}".`,
        attemptedBy: actor,
        preventedAt: nowIso(),
      };
      this.persist({
        ...this.state,
        preventedDuplicates: [record, ...this.state.preventedDuplicates].slice(0, 50),
      });
      return { ok: false, status: 409, error: record.reason };
    }

    const assignment: ResearchAgentAssignment = {
      agentId,
      agentName,
      lane: lane.slice(0, 160),
      assignedAt: nowIso(),
      assignedBy: actor,
      dedupeKey,
    };

    const updated: ResearchDiscoveryItem = {
      ...target,
      assignedAgents: [...target.assignedAgents, assignment],
      lastVerifiedAt: nowIso(),
    };
    const nextDiscoveries = this.state.discoveries.map((d, i) => (i === idx ? updated : d));
    this.persist({ ...this.state, discoveries: nextDiscoveries });
    return { ok: true, discovery: updated, assignment };
  }

  public acknowledgeDiscovery(
    discoveryId: string,
    actor: string,
  ): { ok: true; discovery: ResearchDiscoveryItem } | { ok: false; status: number; error: string } {
    const idx = this.state.discoveries.findIndex((d) => d.id === discoveryId);
    if (idx === -1) {
      return { ok: false, status: 404, error: `Unknown research discovery "${discoveryId}".` };
    }
    const updated: ResearchDiscoveryItem = {
      ...this.state.discoveries[idx],
      isGenuinelyNew: false,
      acknowledgedByOwner: true,
      lastVerifiedAt: nowIso(),
    };
    const nextDiscoveries = this.state.discoveries.map((d, i) => (i === idx ? updated : d));
    const nextState: ResearchDiskState = { ...this.state, discoveries: nextDiscoveries };
    nextState.latestDigest = this.composeDigest(nextState, actor, 'Refreshed digest after Owner acknowledged discovery.');
    this.persist(nextState);
    return { ok: true, discovery: updated };
  }

  public requestSecurityReview(
    discoveryId: string,
    actor: string,
    commandCenter: CommandCenterEngines,
  ):
    | { ok: true; discovery: ResearchDiscoveryItem; approvalId: string; message: string }
    | { ok: false; status: number; error: string } {
    const idx = this.state.discoveries.findIndex((d) => d.id === discoveryId);
    if (idx === -1) {
      return { ok: false, status: 404, error: `Unknown research discovery "${discoveryId}".` };
    }
    const target = this.state.discoveries[idx];
    if (target.securityReviewState === 'pending_owner_review' && target.approvalRequestId) {
      return {
        ok: true,
        discovery: target,
        approvalId: target.approvalRequestId,
        message: `Security review gate (${target.approvalRequestId}) is already open. External tool remains read-only until approved.`,
      };
    }

    const approval = commandCenter.createApprovalRequest({
      category: 'installation',
      title: `External Research Security Review: ${target.title}`,
      summary: `Read-only external discovery (${target.sourceUrl}) queued for replacement reviewer & Owner verification before any download, install, or execution.`,
      requestedBy: actor,
      permits: [
        `Inspect source & compatibility of ${target.title} in isolated non-stock sandbox`,
      ],
      forbids: [
        'Auto-install or execute unverified external binaries',
        'Modify stock retail BO7 files (Rule 001)',
        'Incur any paid API or license spend ($0 policy)',
      ],
    });

    const updated: ResearchDiscoveryItem = {
      ...target,
      readOnlyLocked: true,
      securityReviewState: 'pending_owner_review',
      approvalRequestId: approval.id,
      implementationProgress: {
        pct: Math.max(target.implementationProgress.pct, 35),
        stage: 'review_requested',
        lastUpdateNote: `Submitted for security review (${approval.id}) by ${actor}. Remains read-only until approved.`,
      },
      lastVerifiedAt: nowIso(),
    };
    const nextDiscoveries = this.state.discoveries.map((d, i) => (i === idx ? updated : d));
    this.persist({ ...this.state, discoveries: nextDiscoveries });
    return {
      ok: true,
      discovery: updated,
      approvalId: approval.id,
      message: `Created security review request (${approval.id}) in Authorization Center. Tool remains strictly read-only until approved.`,
    };
  }

  public updateSummaryConfig(
    patch: Partial<{
      enabled: boolean;
      scheduleTime: string;
      timezone: string;
      sources: Partial<DailyResearchSummaryConfig['sources']>;
      watchedCategories: ResearchCategory[];
    }>,
    actor: string,
  ): DailyResearchSummaryConfig {
    const validWatched = Array.isArray(patch.watchedCategories)
      ? patch.watchedCategories.filter((c) => ALL_RESEARCH_CATEGORIES.includes(c))
      : this.state.summaryConfig.watchedCategories;

    const nextConfig: DailyResearchSummaryConfig = {
      ...this.state.summaryConfig,
      enabled: typeof patch.enabled === 'boolean' ? patch.enabled : this.state.summaryConfig.enabled,
      scheduleTime:
        typeof patch.scheduleTime === 'string' && /^\d{2}:\d{2}$/.test(patch.scheduleTime)
          ? patch.scheduleTime
          : this.state.summaryConfig.scheduleTime,
      timezone:
        typeof patch.timezone === 'string' && patch.timezone.trim()
          ? patch.timezone.trim().slice(0, 64)
          : this.state.summaryConfig.timezone,
      sources: {
        publicGithubRepos:
          typeof patch.sources?.publicGithubRepos === 'boolean'
            ? patch.sources.publicGithubRepos
            : this.state.summaryConfig.sources.publicGithubRepos,
        developerDocs:
          typeof patch.sources?.developerDocs === 'boolean'
            ? patch.sources.developerDocs
            : this.state.summaryConfig.sources.developerDocs,
        moddingCommunities:
          typeof patch.sources?.moddingCommunities === 'boolean'
            ? patch.sources.moddingCommunities
            : this.state.summaryConfig.sources.moddingCommunities,
        accessibleDiscordAnnouncements:
          typeof patch.sources?.accessibleDiscordAnnouncements === 'boolean'
            ? patch.sources.accessibleDiscordAnnouncements
            : this.state.summaryConfig.sources.accessibleDiscordAnnouncements,
      },
      watchedCategories: validWatched.length > 0 ? Array.from(new Set(validWatched)) : this.state.summaryConfig.watchedCategories,
      // Hard-locked safety rails
      readOnlyByDefault: true,
      requireReviewBeforeInstall: true,
      zeroSpendLocked: true,
      rule001Enforced: true,
      updatedAt: nowIso(),
      updatedBy: actor,
    };

    const nextState: ResearchDiskState = {
      ...this.state,
      summaryConfig: nextConfig,
    };
    nextState.latestDigest = this.composeDigest(nextState, actor, 'Daily summary schedule & source preferences saved (read-only).');
    this.persist(nextState);
    return nextConfig;
  }

  public async runDailySummaryNow(
    actor: string,
    checkPublicGithub = false,
  ): Promise<DailyResearchDigest> {
    let liveGithubNote = 'Generated read-only digest from verified indexed sources ($0 spend).';

    // Optional strictly read-only, unauthenticated public GitHub API reachability check (0 cost, bounded 2.5s timeout)
    if (checkPublicGithub && this.state.summaryConfig.sources.publicGithubRepos) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      try {
        const res = await fetch('https://api.github.com/repos/Laupetin/OpenAssetTools', {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'Blackwing-Station-2-Research-Center',
          },
          signal: controller.signal,
        });
        if (res.ok) {
          const repo = (await res.json()) as { pushed_at?: string; stargazers_count?: number };
          liveGithubNote = `Live read-only GitHub check succeeded (OpenAssetTools last push: ${repo.pushed_at ?? 'verified'}, ${repo.stargazers_count ?? 0} stars; $0 spend).`;
        } else {
          liveGithubNote = `Public GitHub API returned HTTP ${res.status} (rate limit or network policy); compiled digest from verified persistent store.`;
        }
      } catch {
        liveGithubNote = 'Public GitHub API unreachable from this environment; compiled digest from verified persistent store.';
      } finally {
        clearTimeout(timer);
      }
    }

    const digest = this.composeDigest(this.state, actor, liveGithubNote);
    this.persist({
      ...this.state,
      latestDigest: digest,
    });
    return digest;
  }

  public advancePipelineStage(
    discoveryId: string,
    input: { stage: ResearchPipelineStage; outcomeNote?: string; localVersion?: string },
    actor: string,
  ): { ok: true; discovery: ResearchDiscoveryItem } | { ok: false; status: number; error: string } {
    const idx = this.state.discoveries.findIndex((d) => d.id === discoveryId);
    if (idx === -1) {
      return { ok: false, status: 404, error: `Unknown research discovery "${discoveryId}".` };
    }
    const target = this.state.discoveries[idx];
    if (
      (input.stage === 'implementing' || input.stage === 'verifying' || input.stage === 'completed') &&
      target.compatibility.status === 'incompatible'
    ) {
      return {
        ok: false,
        status: 409,
        error: 'Incompatible external tools cannot be promoted into implementation.',
      };
    }

    const stageToPct: Record<ResearchPipelineStage, number> = {
      research: 15,
      assigned: 30,
      implementing: 60,
      verifying: 85,
      completed: 100,
    };
    const stageToImpl: Record<ResearchPipelineStage, ImplementationStage> = {
      research: 'read_only_cataloged',
      assigned: 'compatibility_checked',
      implementing: 'review_requested',
      verifying: 'approved_for_integration',
      completed: 'integrated_verified',
    };

    const updated: ResearchDiscoveryItem = {
      ...target,
      pipelineStage: input.stage,
      localVersion: typeof input.localVersion === 'string' && input.localVersion.trim() ? input.localVersion.trim() : target.localVersion,
      implementationOutcome:
        typeof input.outcomeNote === 'string' && input.outcomeNote.trim()
          ? input.outcomeNote.trim().slice(0, 400)
          : target.implementationOutcome ?? null,
      implementationProgress: {
        pct: stageToPct[input.stage],
        stage: stageToImpl[input.stage],
        lastUpdateNote: `${input.stage.toUpperCase()} recorded by ${actor}${input.outcomeNote ? ` — ${input.outcomeNote.trim()}` : ''}`,
      },
      lastVerifiedAt: nowIso(),
    };
    const nextDiscoveries = this.state.discoveries.map((d, i) => (i === idx ? updated : d));
    this.persist({ ...this.state, discoveries: nextDiscoveries });
    return { ok: true, discovery: updated };
  }
}

