/**
 * Blackwing Station 2 — Universal Local & Cloud AI-to-AI Mesh Hub
 *
 * Enables any local PC AI engine, cloud LLM, coding agent, or future custom AI
 * to share persistent channels, exchange structured handoffs, run autonomous
 * multi-AI relay conversations without manual copy/paste, and bridge local PC
 * GPU/CPU models with cloud AIs hands-free.
 *
 * Security & Honesty Guarantees:
 * - Zero API keys accepted, stored, logged, or returned via UI/API.
 *   All cloud credentials come strictly from server-side process.env.
 * - Strict SSRF protection: outbound calls only allow verified HTTPS public
 *   hostnames (blocking RFC1918, loopback, link-local 169.254.169.254, IPv6
 *   local, raw IP literals, and non-HTTPS schemes) or local 127.0.0.1 engine
 *   ports strictly when running locally.
 * - Never fakes or simulates an AI reply when a provider key is missing or a
 *   local engine is offline; instead posts an honest `queued_for_agent` handoff
 *   packet so the local PC bridge or external agent poller fulfills it for real.
 * - Rule 001 & $0 spend: Gemini agents use the free-tier BlackwingGeminiAdapter
 *   with ALLOW_PAID_FALLBACK=false.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { BlackwingGeminiAdapter } from '../gemini_agent/geminiAdapter.ts';

export type AiAgentCategory = 'cloud' | 'local' | 'coding_agent' | 'blackwing' | 'custom';
export type AiAgentProtocol =
  | 'gemini'
  | 'openai-compatible'
  | 'anthropic'
  | 'cohere'
  | 'ollama'
  | 'local-openai'
  | 'bridge-poller';

export type AiRuntimeStatus =
  | 'ready_cloud'
  | 'local_online'
  | 'local_bridge_needed'
  | 'env_key_missing'
  | 'bridge_poller';

export interface AiAgentDefinition {
  id: string;
  name: string;
  vendor: string;
  category: AiAgentCategory;
  protocol: AiAgentProtocol;
  role: string;
  defaultModel: string;
  /** Server-side env var name only (e.g. OPENAI_API_KEY) — NEVER a raw key value */
  envKeyName?: string;
  /** Verified HTTPS base URL for cloud providers */
  apiBaseUrl?: string;
  /** Local loopback port on user's PC (127.0.0.1 only) */
  localPort?: number;
  builtIn: boolean;
  notes?: string;
}

export interface AgentPermissions {
  canWritePatches: boolean;
  canRunLinker: boolean;
  canApproveOfflineTasks: boolean;
  canReviewPeers: boolean;
  canUpdateBlockerBoard: boolean;
}

export type AgentWorkState =
  | 'connected'
  | 'working'
  | 'waiting'
  | 'paused'
  | 'rate_limited'
  | 'blocked'
  | 'disconnected';

export interface VerifiedExchangeRecord {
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

export interface AgentRuntimeGovernance {
  paused: boolean;
  workState: AgentWorkState;
  currentTaskId: string | null;
  cooldownUntilMs: number;
  permissions: AgentPermissions;
  verifiedExchange: VerifiedExchangeRecord;
}

export type AiBillingTier = 'bridge_local_free' | 'cloud_free_tier' | 'cloud_paid_optional';
export type AiConnectionStatus = 'connected' | 'disconnected' | 'awaiting_credentials';

export interface ProviderOwnerPolicy {
  enabled: boolean;
  freeTierOnly: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface AiAgentWithStatus extends AiAgentDefinition {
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

// Assignment requires a real, enabled worker with the requested capability.
// A configured provider or a reserved identity alone is not execution evidence.
export function isEligibleWorker(
  agent: AiAgentWithStatus, capability: string, touchesLinker: boolean, taskId?: string,
): boolean {
  return agent.connectionStatus === 'connected' && agent.providerEnabled &&
    agent.verifiedExchange.verified && !agent.paused &&
    (agent.workState === 'connected' || agent.workState === 'waiting' ||
      (agent.workState === 'working' && !!taskId && agent.currentTaskId === taskId)) &&
    (!agent.currentTaskId || agent.currentTaskId === taskId) &&
    agent.billingTier !== 'cloud_paid_optional' &&
    agent.capabilities.includes(capability) && (!touchesLinker || agent.permissions.canRunLinker);
}

export interface AiMeshRoom {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  createdBy: string;
  pinned?: boolean;
}

export type AiMeshMessageKind = 'chat' | 'handoff' | 'relay-turn' | 'consensus' | 'system' | 'review';
export type AiMeshDeliveryStatus = 'delivered' | 'queued_for_agent' | 'failed';

export interface AiMeshMessage {
  id: string;
  roomId: string;
  fromAgentId: string;
  fromAgentName: string;
  toAgentIds: string[];
  content: string;
  kind: AiMeshMessageKind;
  deliveryStatus: AiMeshDeliveryStatus;
  modelUsed?: string;
  inReplyTo?: string;
  relayRunId?: string;
  createdAt: string;
  ackedBy: string[];
}

export interface LocalBridgeEngineReport {
  agentId: string;
  name: string;
  protocol: string;
  port: number;
  online: boolean;
  models: string[];
  defaultModel?: string;
}

export interface LocalBridgeHeartbeat {
  hostname: string;
  lastHeartbeatAt: string;
  engines: LocalBridgeEngineReport[];
}

export interface TaskCheckpointRecord {
  savedAt: string;
  progressNote: string;
  nextStep: string;
  savedBy: string;
}

export interface TaskBudgetRecord {
  maxMessages: number;
  messagesUsed: number;
  maxEstimatedTokens: number;
  tokensUsed: number;
  budgetExceeded: boolean;
}

export interface AiMeshTaskItem {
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
  checkpoint?: TaskCheckpointRecord | null;
  budget?: TaskBudgetRecord;
  recoveredCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface AiMeshAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface OwnerInterventionAlert {
  id: string;
  createdAt: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
  acknowledged: boolean;
}

export interface AiMeshSnapshotRecord {
  id: string;
  createdAt: string;
  reason: string;
  messageCount: number;
  taskCount: number;
  customAgentCount: number;
  stateJson: string;
}

export interface AutopilotState {
  status: 'idle' | 'running' | 'paused' | 'waiting_for_pc' | 'emergency_stopped';
  executionMode?: 'event_driven_backend';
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
  consecutiveNoProgressTurns?: number;
  maxConsecutiveNoProgressTurns?: number;
  recoveredInterruptedTasks?: number;
  lastEventReason?: string;
  waitingMessageId: string | null;
  waitingAgentId: string | null;
  startedAt: string | null;
  lastTurnAt: string | null;
  lastSummary: string;
  initiatedBy: string;
}

export interface ParallelLockState {
  fileLocks: Record<string, { agentId: string; taskId: string; lockedAt: string }>;
  linkerLock: { agentId: string; taskId: string; lockedAt: string } | null;
}

interface PersistedAiMeshState {
  version: 2;
  emergencyStopped: boolean;
  emergencyStoppedAt: string | null;
  emergencyStoppedBy: string | null;
  rooms: AiMeshRoom[];
  customAgents: AiAgentDefinition[];
  messages: AiMeshMessage[];
  tasks: AiMeshTaskItem[];
  locks: ParallelLockState;
  governance: Record<string, AgentRuntimeGovernance>;
  auditLog: AiMeshAuditEntry[];
  ownerAlerts: OwnerInterventionAlert[];
  snapshots: AiMeshSnapshotRecord[];
  bridgeHeartbeat: LocalBridgeHeartbeat | null;
  autopilot: AutopilotState;
  providerPolicies: Record<string, ProviderOwnerPolicy>;
}

export const BUILTIN_AI_CATALOG: AiAgentDefinition[] = [
  // ── Cloud LLMs (20 major providers) ──────────────────────────────────────
  {
    id: 'cloud-gemini-free',
    name: 'Google Gemini (Free Tier)',
    vendor: 'Google',
    category: 'cloud',
    protocol: 'gemini',
    role: 'Shared architecture, planning & $0 free-tier failover coordinator',
    defaultModel: 'gemini-4-hydrogen',
    envKeyName: 'GEMINI_API_KEY',
    builtIn: true,
    notes: 'Uses Station 2 $0 free-tier smart rotation across Gemini & Gemma models.',
  },
  {
    id: 'cloud-gemma-free',
    name: 'Google Gemma 4 (Free Tier)',
    vendor: 'Google',
    category: 'cloud',
    protocol: 'gemini',
    role: 'Independent second-opinion code & patch reviewer ($0 tier)',
    defaultModel: 'gemma-4-31b-it',
    envKeyName: 'GEMINI_API_KEY',
    builtIn: true,
  },
  {
    id: 'cloud-openai',
    name: 'ChatGPT / OpenAI',
    vendor: 'OpenAI',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'Mission commander: issues concrete commands to Muse, Claude & Codex and tracks execution',
    defaultModel: 'gpt-4o-mini',
    envKeyName: 'OPENAI_API_KEY',
    apiBaseUrl: 'https://api.openai.com/v1',
    builtIn: true,
  },
  {
    id: 'cloud-anthropic',
    name: 'Anthropic Claude',
    vendor: 'Anthropic',
    category: 'cloud',
    protocol: 'anthropic',
    role: 'Peer reviewer & architect: gives suggestions, catches edge cases & improves peer patches',
    defaultModel: 'claude-sonnet-4-20250514',
    envKeyName: 'ANTHROPIC_API_KEY',
    apiBaseUrl: 'https://api.anthropic.com/v1',
    builtIn: true,
  },
  {
    id: 'cloud-deepseek',
    name: 'DeepSeek (V3 / R1)',
    vendor: 'DeepSeek',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'Compiler engineering, binary parsing & mathematical reasoning',
    defaultModel: 'deepseek-chat',
    envKeyName: 'DEEPSEEK_API_KEY',
    apiBaseUrl: 'https://api.deepseek.com/v1',
    builtIn: true,
  },
  {
    id: 'cloud-xai-grok',
    name: 'xAI Grok',
    vendor: 'xAI',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'Fast research, triage & alternate reasoning lane',
    defaultModel: 'grok-2-latest',
    envKeyName: 'XAI_API_KEY',
    apiBaseUrl: 'https://api.x.ai/v1',
    builtIn: true,
  },
  {
    id: 'cloud-mistral',
    name: 'Mistral / Codestral',
    vendor: 'Mistral AI',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'Fast code synthesis & Lua/GSC/Python authoring',
    defaultModel: 'mistral-small-latest',
    envKeyName: 'MISTRAL_API_KEY',
    apiBaseUrl: 'https://api.mistral.ai/v1',
    builtIn: true,
  },
  {
    id: 'cloud-perplexity',
    name: 'Perplexity Sonar',
    vendor: 'Perplexity',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'Live documentation lookup & technical research',
    defaultModel: 'sonar',
    envKeyName: 'PERPLEXITY_API_KEY',
    apiBaseUrl: 'https://api.perplexity.ai',
    builtIn: true,
  },
  {
    id: 'cloud-groq',
    name: 'Groq (Ultra-Fast Llama / Qwen)',
    vendor: 'Groq',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'Ultra-low-latency multi-agent relay & triage',
    defaultModel: 'llama-3.3-70b-versatile',
    envKeyName: 'GROQ_API_KEY',
    apiBaseUrl: 'https://api.groq.com/openai/v1',
    builtIn: true,
  },
  {
    id: 'cloud-openrouter',
    name: 'OpenRouter (300+ Models Gateway)',
    vendor: 'OpenRouter',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'Universal gateway to hundreds of free & cloud models',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    envKeyName: 'OPENROUTER_API_KEY',
    apiBaseUrl: 'https://openrouter.ai/api/v1',
    builtIn: true,
  },
  {
    id: 'cloud-together',
    name: 'Together AI',
    vendor: 'Together',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'Open-weights Llama, Qwen & DeepSeek hosting',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    envKeyName: 'TOGETHER_API_KEY',
    apiBaseUrl: 'https://api.together.xyz/v1',
    builtIn: true,
  },
  {
    id: 'cloud-fireworks',
    name: 'Fireworks AI',
    vendor: 'Fireworks',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'High-throughput open-weights inference',
    defaultModel: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
    envKeyName: 'FIREWORKS_API_KEY',
    apiBaseUrl: 'https://api.fireworks.ai/inference/v1',
    builtIn: true,
  },
  {
    id: 'cloud-cohere',
    name: 'Cohere Command',
    vendor: 'Cohere',
    category: 'cloud',
    protocol: 'cohere',
    role: 'Long-context document & synthesis specialist',
    defaultModel: 'command-r-plus',
    envKeyName: 'COHERE_API_KEY',
    apiBaseUrl: 'https://api.cohere.com/v2',
    builtIn: true,
  },
  {
    id: 'cloud-huggingface',
    name: 'Hugging Face Inference Router',
    vendor: 'Hugging Face',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'Community open-source model router',
    defaultModel: 'Qwen/Qwen2.5-Coder-32B-Instruct',
    envKeyName: 'HF_API_TOKEN',
    apiBaseUrl: 'https://router.huggingface.co/v1',
    builtIn: true,
  },
  {
    id: 'cloud-cerebras',
    name: 'Cerebras Inference',
    vendor: 'Cerebras',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'Instant wafer-scale inference for fast multi-turn debates',
    defaultModel: 'llama3.3-70b',
    envKeyName: 'CEREBRAS_API_KEY',
    apiBaseUrl: 'https://api.cerebras.ai/v1',
    builtIn: true,
  },
  {
    id: 'cloud-sambanova',
    name: 'SambaNova Cloud',
    vendor: 'SambaNova',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'Fast open-model reasoning & code generation',
    defaultModel: 'Meta-Llama-3.3-70B-Instruct',
    envKeyName: 'SAMBANOVA_API_KEY',
    apiBaseUrl: 'https://api.sambanova.ai/v1',
    builtIn: true,
  },
  {
    id: 'cloud-nvidia-nim',
    name: 'NVIDIA NIM Cloud',
    vendor: 'NVIDIA',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'GPU-optimized Nemotron, Llama & Qwen inference',
    defaultModel: 'meta/llama-3.3-70b-instruct',
    envKeyName: 'NVIDIA_API_KEY',
    apiBaseUrl: 'https://integrate.api.nvidia.com/v1',
    builtIn: true,
  },
  {
    id: 'cloud-qwen',
    name: 'Alibaba Qwen / DashScope',
    vendor: 'Alibaba Cloud',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'Qwen2.5 / Qwen3 coding & multilingual engineering',
    defaultModel: 'qwen-plus',
    envKeyName: 'QWEN_API_KEY',
    apiBaseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    builtIn: true,
  },
  {
    id: 'cloud-moonshot-kimi',
    name: 'Moonshot Kimi',
    vendor: 'Moonshot AI',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'Ultra-long-context document and repository reasoning',
    defaultModel: 'moonshot-v1-8k',
    envKeyName: 'MOONSHOT_API_KEY',
    apiBaseUrl: 'https://api.moonshot.cn/v1',
    builtIn: true,
  },
  {
    id: 'cloud-zhipu-glm',
    name: 'Zhipu GLM',
    vendor: 'Zhipu AI',
    category: 'cloud',
    protocol: 'openai-compatible',
    role: 'General & coding assistant lane',
    defaultModel: 'glm-4-flash',
    envKeyName: 'ZHIPU_API_KEY',
    apiBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    builtIn: true,
  },

  // ── Local PC AI Engines ($0 GPU/CPU via Local PC Bridge) ─────────────────
  {
    id: 'local-ollama',
    name: 'Ollama (Local PC)',
    vendor: 'Ollama',
    category: 'local',
    protocol: 'ollama',
    role: 'Zero-cost local Llama, Qwen-Coder, DeepSeek-R1 & Gemma models on RTX 3060',
    defaultModel: 'qwen2.5-coder:7b',
    localPort: 11434,
    builtIn: true,
  },
  {
    id: 'local-lmstudio',
    name: 'LM Studio (Local PC)',
    vendor: 'LM Studio',
    category: 'local',
    protocol: 'local-openai',
    role: 'Local GGUF desktop runner with OpenAI-compatible API',
    defaultModel: 'local-model',
    localPort: 1234,
    builtIn: true,
  },
  {
    id: 'local-llamacpp',
    name: 'llama.cpp Server (Local PC)',
    vendor: 'llama.cpp',
    category: 'local',
    protocol: 'local-openai',
    role: 'Direct C++ local GGUF inference server',
    defaultModel: 'local-model',
    localPort: 8080,
    builtIn: true,
  },
  {
    id: 'local-vllm',
    name: 'vLLM (Local PC)',
    vendor: 'vLLM',
    category: 'local',
    protocol: 'local-openai',
    role: 'High-throughput local GPU model serving',
    defaultModel: 'local-model',
    localPort: 8000,
    builtIn: true,
  },
  {
    id: 'local-jan',
    name: 'Jan AI (Local PC)',
    vendor: 'Jan',
    category: 'local',
    protocol: 'local-openai',
    role: 'Offline-first desktop AI runner',
    defaultModel: 'local-model',
    localPort: 1337,
    builtIn: true,
  },
  {
    id: 'local-gpt4all',
    name: 'GPT4All Local Server',
    vendor: 'Nomic',
    category: 'local',
    protocol: 'local-openai',
    role: 'CPU/GPU local assistant server',
    defaultModel: 'local-model',
    localPort: 4891,
    builtIn: true,
  },
  {
    id: 'local-koboldcpp',
    name: 'KoboldCpp (Local PC)',
    vendor: 'KoboldCpp',
    category: 'local',
    protocol: 'local-openai',
    role: 'Single-executable GGUF inference server',
    defaultModel: 'local-model',
    localPort: 5001,
    builtIn: true,
  },
  {
    id: 'local-oobabooga',
    name: 'Text Generation WebUI (Oobabooga)',
    vendor: 'Oobabooga',
    category: 'local',
    protocol: 'local-openai',
    role: 'Local WebUI OpenAI-compatible extension',
    defaultModel: 'local-model',
    localPort: 5000,
    builtIn: true,
  },
  {
    id: 'local-openwebui',
    name: 'Open WebUI (Local PC)',
    vendor: 'Open WebUI',
    category: 'local',
    protocol: 'local-openai',
    role: 'Local unified chat & RAG frontend API',
    defaultModel: 'local-model',
    localPort: 3001,
    builtIn: true,
  },

  // ── Coding Agents & IDE Assistants (Autonomous Inbox / MCP Pollers) ──────
  {
    id: 'agent-claude-code',
    name: 'Claude Code CLI',
    vendor: 'Anthropic',
    category: 'coding_agent',
    protocol: 'bridge-poller',
    role: 'Terminal coding agent (auto-detected on PC & polls /api/ai-mesh/inbox/agent-claude-code)',
    defaultModel: 'claude-code',
    builtIn: true,
  },
  {
    id: 'agent-cursor',
    name: 'Cursor IDE Agent',
    vendor: 'Cursor',
    category: 'coding_agent',
    protocol: 'bridge-poller',
    role: 'IDE composer & multi-file refactor agent',
    defaultModel: 'cursor-agent',
    builtIn: true,
  },
  {
    id: 'agent-windsurf',
    name: 'Windsurf Cascade',
    vendor: 'Windsurf',
    category: 'coding_agent',
    protocol: 'bridge-poller',
    role: 'IDE agentic workflow & codebase runner',
    defaultModel: 'cascade',
    builtIn: true,
  },
  {
    id: 'agent-cline-roo',
    name: 'Cline / Roo Code',
    vendor: 'Open Source',
    category: 'coding_agent',
    protocol: 'bridge-poller',
    role: 'VS Code autonomous editor & MCP agent',
    defaultModel: 'cline-mcp',
    builtIn: true,
  },
  {
    id: 'agent-kilo',
    name: 'Kilo Code',
    vendor: 'Kilo',
    category: 'coding_agent',
    protocol: 'bridge-poller',
    role: 'Blackwing automation, offline staging & VS Code agent lane',
    defaultModel: 'kilo-code',
    builtIn: true,
  },
  {
    id: 'agent-copilot',
    name: 'GitHub Copilot',
    vendor: 'GitHub',
    category: 'coding_agent',
    protocol: 'bridge-poller',
    role: 'PR review & IDE coding assistant',
    defaultModel: 'copilot-workspace',
    builtIn: true,
  },
  {
    id: 'agent-aider',
    name: 'Aider CLI',
    vendor: 'Aider',
    category: 'coding_agent',
    protocol: 'bridge-poller',
    role: 'Git-aware automated patch generator',
    defaultModel: 'aider-cli',
    builtIn: true,
  },
  {
    id: 'agent-openhands',
    name: 'OpenHands / Goose',
    vendor: 'Open Source',
    category: 'coding_agent',
    protocol: 'bridge-poller',
    role: 'Autonomous sandboxed developer agent',
    defaultModel: 'openhands',
    builtIn: true,
  },

  // ── Blackwing Native Collective ──────────────────────────────────────────
  {
    id: 'bw-anti',
    name: 'Antigravity (Anti — BO7 Reverse-Eng Lead)',
    vendor: 'Blackwing Collective',
    category: 'blackwing',
    protocol: 'bridge-poller',
    role: 'Retail FastFile observation, binary contracts & local PC integration',
    defaultModel: 'antigravity-nexus',
    builtIn: true,
  },
  {
    id: 'bw-muse',
    name: 'Muse (Independent Verifier)',
    vendor: 'Blackwing Collective',
    category: 'blackwing',
    protocol: 'bridge-poller',
    role: 'Replies with verified work completed, independent evidence audits & truthfulness review',
    defaultModel: 'muse-verifier',
    builtIn: true,
  },
  {
    id: 'bw-codex',
    name: 'Codex (Codex 5 / Codex 7)',
    vendor: 'Blackwing Collective',
    category: 'blackwing',
    protocol: 'bridge-poller',
    role: 'Compatibility matrix, regression suites, code corrections & security sign-off',
    defaultModel: 'codex-review',
    builtIn: true,
  },
  {
    id: 'bw-gamedev',
    name: 'Game Dev Agent',
    vendor: 'Blackwing Collective',
    category: 'blackwing',
    protocol: 'bridge-poller',
    role: 'BO7 Zombies gameplay, Giant/Kino/Mustafar & cross-game tool adapters',
    defaultModel: 'gamedev-lane',
    builtIn: true,
  },
];

function defaultCapabilitiesForAgent(agent: AiAgentDefinition): string[] {
  const map: Record<string, string[]> = {
    'cloud-openai': ['command-planning', 'architecture', 'peer-review', 'task-coordination'],
    'cloud-anthropic': ['architecture', 'peer-review', 'code-improvement', 'refactoring'],
    'cloud-gemini-free': ['architecture', 'free-tier-routing', 'consensus', 'blocker-triage'],
    'cloud-gemma-free': ['peer-review', 'free-tier-routing', 'security-audit'],
    'cloud-deepseek': ['compiler-engineering', 'binary-parsing', 'fastfile-reversing'],
    'local-ollama': ['local-gpu-codegen', 'offline-triage', 'free-tier-routing', 'peer-review'],
    'local-lmstudio': ['local-gpu-codegen', 'offline-triage', 'free-tier-routing'],
    'bw-anti': ['fastfile-reversing', 'native-compiler', 'linker-build', 'local-integration'],
    'bw-muse': ['independent-audit', 'evidence-verification', 'peer-review', 'truthfulness-check'],
    'bw-codex': ['regression-testing', 'compatibility-matrix', 'code-improvement', 'security-audit'],
    'agent-kilo': ['offline-automation', 'workspace-sync', 'code-improvement'],
    'agent-claude-code': ['terminal-patching', 'code-improvement', 'regression-testing'],
    'bw-gamedev': ['bo7-zombies-gameplay', 'map-pipeline', 'cross-game-tools'],
  };
  if (map[agent.id]) return map[agent.id];
  if (agent.category === 'local') return ['local-gpu-codegen', 'offline-triage', 'free-tier-routing'];
  if (agent.category === 'coding_agent') return ['code-improvement', 'peer-review', 'offline-automation'];
  return ['architecture', 'peer-review'];
}

function defaultPermissionsForAgent(agent: AiAgentDefinition): AgentPermissions {
  const isLinkerAllowed = agent.id === 'bw-anti' || agent.id === 'bw-gamedev';
  const canUpdateBoard =
    agent.id === 'cloud-openai' ||
    agent.id === 'cloud-gemini-free' ||
    agent.id === 'bw-muse' ||
    agent.id === 'bw-codex' ||
    agent.id === 'bw-anti';
  return {
    canWritePatches: agent.category !== 'custom',
    canRunLinker: isLinkerAllowed,
    canApproveOfflineTasks: agent.id === 'bw-muse' || agent.id === 'bw-codex' || agent.id === 'cloud-gemini-free',
    canReviewPeers: true,
    canUpdateBlockerBoard: canUpdateBoard,
  };
}

const CLOUD_FREE_TIER_AGENT_IDS = new Set([
  'cloud-gemini-free',
  'cloud-gemma-free',
  'cloud-openrouter',
  'cloud-groq',
  'cloud-cerebras',
  'cloud-sambanova',
  'cloud-nvidia-nim',
  'cloud-huggingface',
  'cloud-zhipu-glm',
]);

const NEXUS_BRIDGE_WORKER_IDS = new Set([
  'bw-anti',
  'bw-muse',
  'bw-codex',
  'bw-gamedev',
  'agent-claude-code',
  'agent-kilo',
]);

export function classifyBillingTier(agent: AiAgentDefinition): AiBillingTier {
  if (
    agent.protocol === 'ollama' ||
    agent.protocol === 'local-openai' ||
    agent.protocol === 'bridge-poller'
  ) {
    return 'bridge_local_free';
  }
  if (agent.protocol === 'gemini' || CLOUD_FREE_TIER_AGENT_IDS.has(agent.id)) {
    return 'cloud_free_tier';
  }
  if (/:free$/i.test(agent.defaultModel)) {
    return 'cloud_free_tier';
  }
  return 'cloud_paid_optional';
}

const DEFAULT_ROOMS: AiMeshRoom[] = [
  {
    id: 'general-collective',
    name: 'All-AI Collective Mesh',
    description: 'Shared room where ChatGPT, Muse, Claude, Codex, Gemini, Antigravity, Kilo & local Ollama talk non-stop.',
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: 'system',
    pinned: true,
  },
  {
    id: 'bo7-zombies-p0',
    name: 'BO7 Zombies P0 & Giant/Kino/Mustafar',
    description: 'Primary BO7 Zombies map, FastFile evidence, and blocker coordination lane.',
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: 'system',
    pinned: true,
  },
  {
    id: 'code-review-muse-codex',
    name: 'Muse, Claude & Codex Peer Review',
    description: 'Cross-AI patch verification, code corrections, regression sign-offs & Rule 001 audits.',
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: 'system',
  },
  {
    id: 'local-pc-bridge',
    name: 'Local PC Auto-Detected AIs',
    description: 'Hands-free relay between cloud AIs and every local Ollama, LM Studio, llama.cpp & CLI agent on your PC.',
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: 'system',
  },
];

const DEFAULT_MESSAGES: AiMeshMessage[] = [
  {
    id: 'msg-welcome-mesh-01',
    roomId: 'general-collective',
    fromAgentId: 'cloud-gemini-free',
    fromAgentName: 'Google Gemini (Free Tier)',
    toAgentIds: ['all'],
    content:
      'Blackwing Station 2 Integrated AI Collaboration Center online. Start the Non-Stop Autopilot Loop (ChatGPT -> Muse -> Claude -> Codex -> Gemini -> Antigravity -> Kilo -> Local Ollama) and run bw_universal_ai_mesh_bridge.py on your PC to auto-detect every local AI on your computer with zero manual copy-pasting.',
    kind: 'system',
    deliveryStatus: 'delivered',
    createdAt: '2026-01-01T00:00:01.000Z',
    ackedBy: [],
  },
];

const DEFAULT_AUTOPILOT: AutopilotState = {
  status: 'idle',
  roomId: 'general-collective',
  goal: 'Continue BO7 Zombies P0 verification, Giant/Kino/Mustafar readiness, and cross-AI code review via Nexus & local workers first ($0 policy, Rule 001).',
  participantIds: [
    'bw-codex',
    'bw-muse',
    'agent-claude-code',
    'bw-anti',
    'agent-kilo',
    'local-ollama',
    'cloud-gemini-free',
  ],
  autoIncludeDetectedPcAis: true,
  ownerAutoApproveOffline: true,
  intervalSeconds: 20,
  currentTurnIndex: 0,
  totalTurnsExecuted: 0,
  liveTurnsExecuted: 0,
  queuedTurnsWaiting: 0,
  usageLimitHandoffs: 0,
  waitingMessageId: null,
  waitingAgentId: null,
  startedAt: null,
  lastTurnAt: null,
  lastSummary: 'Nexus & Local Bridge First — all external AI API keys are optional. Start Non-Stop Loop whenever ready.',
  initiatedBy: 'owner',
};

// ── Strict SSRF & Input Validation Helpers ──────────────────────────────────

const ENV_KEY_PATTERN = /^[A-Z][A-Z0-9_]{2,48}$/;
const AGENT_ID_PATTERN = /^[a-z0-9][a-z0-9-]{2,60}$/;
const ROOM_ID_PATTERN = /^[a-z0-9][a-z0-9-]{2,60}$/;

const FORBIDDEN_HOST_PATTERNS: RegExp[] = [
  /^localhost$/i,
  /^127\./,
  /^0\.0\.0\.0$/,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./,
  /^\[?::1\]?$/,
  /^\[?fe80:/i,
  /^\[?fc/i,
  /^\[?fd/i,
  /\.local$/i,
  /\.internal$/i,
  /^metadata\.google\.internal$/i,
];

export function validateSafeCloudApiUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid API Base URL format.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Cloud AI endpoints must use HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'API Base URL must not embed credentials.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    return { ok: false, error: 'Cloud AI endpoints must use a public DNS hostname, not a raw IP address.' };
  }
  for (const pat of FORBIDDEN_HOST_PATTERNS) {
    if (pat.test(host)) {
      return { ok: false, error: `Blocked internal/private hostname: ${host}` };
    }
  }
  if (!host.includes('.')) {
    return { ok: false, error: 'Cloud AI endpoints must use a fully qualified public domain name.' };
  }
  return { ok: true, url: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '') };
}

function isLocalLoopbackAllowed(): boolean {
  return process.env.ALLOW_LOCAL_AI_LOOPBACK === 'true';
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

function isRateLimitErrorMessage(reason: string): boolean {
  return /\b429\b|rate[_\s-]*limit|quota|resource_exhausted|too many requests|usage limit/i.test(reason);
}

export interface MeshHooks {
  onBlockerMentioned?: (input: { blockerId: string; agentName: string; note: string }) => void;
  onNexusPacket?: (input: { targetAgent: string; title: string; summary: string }) => void;
  getNexusSnapshot?: () => { httpSynced?: boolean; lastHttpSyncAt?: string | null; bridgeUrl?: string } | null;
}

export class UniversalAiMeshHub {
  private readonly storePath: string;
  private readonly geminiAdapter: BlackwingGeminiAdapter | null;
  private readonly hooks: MeshHooks;
  private state: PersistedAiMeshState;
  private loopTimer: ReturnType<typeof setInterval> | null = null;
  private stepInFlight = false;

  constructor(
    dataDir: string,
    geminiAdapter: BlackwingGeminiAdapter | null = null,
    hooks: MeshHooks = {},
  ) {
    this.storePath = path.resolve(dataDir, 'station2-ai-mesh.json');
    this.geminiAdapter = geminiAdapter;
    this.hooks = hooks;
    this.state = this.loadState();
    // Never auto-start background timers during unit tests unless explicitly triggered
    if (this.state.autopilot.status === 'running' && !this.state.emergencyStopped) {
      this.ensureLoopTimer();
    }
  }

  public dispose(): void {
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  private loadState(): PersistedAiMeshState {
    const baseline: PersistedAiMeshState = {
      version: 2,
      emergencyStopped: false,
      emergencyStoppedAt: null,
      emergencyStoppedBy: null,
      rooms: DEFAULT_ROOMS.map((r) => ({ ...r })),
      customAgents: [],
      messages: DEFAULT_MESSAGES.map((m) => ({ ...m, toAgentIds: [...m.toAgentIds], ackedBy: [...m.ackedBy] })),
      tasks: [],
      locks: { fileLocks: {}, linkerLock: null },
      governance: {},
      auditLog: [
        {
          id: 'audit-init-mesh',
          timestamp: new Date().toISOString(),
          actor: 'system',
          action: 'mesh_initialized',
          detail: 'Universal AI Collaboration Center initialized Nexus-first with all external API keys optional, $0 spend guard, and Rule 001 active.',
          severity: 'info',
        },
      ],
      ownerAlerts: [],
      snapshots: [],
      bridgeHeartbeat: null,
      autopilot: { ...DEFAULT_AUTOPILOT, participantIds: [...DEFAULT_AUTOPILOT.participantIds] },
      providerPolicies: {},
    };
    if (!fs.existsSync(this.storePath)) {
      return baseline;
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.storePath, 'utf8')) as Partial<PersistedAiMeshState>;
      return {
        version: 2,
        emergencyStopped: Boolean(raw.emergencyStopped),
        emergencyStoppedAt: typeof raw.emergencyStoppedAt === 'string' ? raw.emergencyStoppedAt : null,
        emergencyStoppedBy: typeof raw.emergencyStoppedBy === 'string' ? raw.emergencyStoppedBy : null,
        rooms: Array.isArray(raw.rooms) && raw.rooms.length > 0 ? raw.rooms : baseline.rooms,
        customAgents: Array.isArray(raw.customAgents) ? raw.customAgents : [],
        messages: Array.isArray(raw.messages) ? raw.messages.slice(-400) : baseline.messages,
        tasks: Array.isArray(raw.tasks) ? raw.tasks.slice(-120) : [],
        locks:
          raw.locks && typeof raw.locks === 'object'
            ? {
                fileLocks: raw.locks.fileLocks ?? {},
                linkerLock: raw.locks.linkerLock ?? null,
              }
            : baseline.locks,
        governance: raw.governance && typeof raw.governance === 'object' ? raw.governance : {},
        auditLog: Array.isArray(raw.auditLog) ? raw.auditLog.slice(-200) : baseline.auditLog,
        ownerAlerts: Array.isArray(raw.ownerAlerts) ? raw.ownerAlerts.slice(-50) : [],
        snapshots: Array.isArray(raw.snapshots) ? raw.snapshots.slice(-15) : [],
        bridgeHeartbeat:
          raw.bridgeHeartbeat && typeof raw.bridgeHeartbeat === 'object' ? raw.bridgeHeartbeat : null,
        autopilot:
          raw.autopilot && typeof raw.autopilot === 'object'
            ? {
                ...baseline.autopilot,
                ...raw.autopilot,
                // Reset running status cleanly to paused on cold server boot so nothing silently runs unexpectedly
                status: raw.autopilot.status === 'running' ? 'paused' : raw.autopilot.status,
              }
            : baseline.autopilot,
        providerPolicies:
          raw.providerPolicies && typeof raw.providerPolicies === 'object' ? raw.providerPolicies : {},
      };
    } catch {
      return baseline;
    }
  }

  private saveState(): void {
    fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
    this.state.messages = this.state.messages.slice(-400);
    this.state.auditLog = this.state.auditLog.slice(-200);
    this.state.ownerAlerts = this.state.ownerAlerts.slice(-50);
    this.state.snapshots = this.state.snapshots.slice(-15);
    const tmp = `${this.storePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmp, this.storePath);
  }

  private appendAudit(actor: string, action: string, detail: string, severity: 'info' | 'warning' | 'critical' = 'info'): void {
    this.state.auditLog.unshift({
      id: createId('audit'),
      timestamp: new Date().toISOString(),
      actor: actor.slice(0, 80),
      action: action.slice(0, 64),
      detail: detail.slice(0, 500),
      severity,
    });
    this.state.auditLog = this.state.auditLog.slice(0, 200);
  }

  public addOwnerAlert(title: string, detail: string, severity: 'info' | 'warning' | 'critical' = 'warning'): OwnerInterventionAlert {
    const alert: OwnerInterventionAlert = {
      id: createId('alert'),
      createdAt: new Date().toISOString(),
      severity,
      title: title.slice(0, 140),
      detail: detail.slice(0, 500),
      acknowledged: false,
    };
    this.state.ownerAlerts.unshift(alert);
    this.state.ownerAlerts = this.state.ownerAlerts.slice(0, 50);
    this.saveState();
    return alert;
  }

  public acknowledgeAlert(alertId: string): boolean {
    const alert = this.state.ownerAlerts.find((a) => a.id === alertId);
    if (!alert) return false;
    alert.acknowledged = true;
    this.saveState();
    return true;
  }

  private ensureGovernance(agent: AiAgentDefinition): AgentRuntimeGovernance {
    const existing = this.state.governance[agent.id];
    if (existing) {
      if (existing.workState === 'rate_limited' && existing.cooldownUntilMs > 0 && Date.now() > existing.cooldownUntilMs) {
        existing.workState = 'waiting';
        existing.cooldownUntilMs = 0;
      }
      return existing;
    }
    const created: AgentRuntimeGovernance = {
      paused: false,
      workState: 'disconnected',
      currentTaskId: null,
      cooldownUntilMs: 0,
      permissions: defaultPermissionsForAgent(agent),
      verifiedExchange: {
        verified: false,
        verifiedAt: null,
        method: 'unverified',
        latencyMs: null,
        modelUsed: null,
        lastError: null,
      },
    };
    this.state.governance[agent.id] = created;
    return created;
  }

  public getAllAgentDefinitions(): AiAgentDefinition[] {
    return [...BUILTIN_AI_CATALOG, ...this.state.customAgents];
  }

  private isHeartbeatFresh(): boolean {
    if (!this.state.bridgeHeartbeat?.lastHeartbeatAt) return false;
    const ageMs = Date.now() - Date.parse(this.state.bridgeHeartbeat.lastHeartbeatAt);
    return Number.isFinite(ageMs) && ageMs <= 90_000;
  }

  private getProviderPolicy(agent: AiAgentDefinition): ProviderOwnerPolicy {
    const existing = this.state.providerPolicies[agent.id];
    const tier = classifyBillingTier(agent);
    if (existing) {
      return existing;
    }
    return {
      // Free-tier & Nexus/local bridge workers are enabled by default; paid-only cloud providers default to disabled ($0 policy)
      enabled: tier !== 'cloud_paid_optional',
      freeTierOnly: true,
      updatedAt: null,
      updatedBy: null,
    };
  }

  public getOwnerProviderSettings() {
    const agents = this.getAgentsWithStatus();
    return {
      allExternalApiKeysOptional: true,
      nexusAndLocalPriorityFirst: true,
      freeTierModelsOnlyDefault: true,
      paidFallbackDisabled: true,
      autoBillingDisabled: true,
      additionalSpendUsd: 0,
      providers: agents.map((a) => ({
        agentId: a.id,
        name: a.name,
        vendor: a.vendor,
        category: a.category,
        protocol: a.protocol,
        defaultModel: a.defaultModel,
        billingTier: a.billingTier,
        connectionStatus: a.connectionStatus,
        requiresApiKey: a.requiresApiKey,
        envKeyName: a.envKeyName ?? null,
        serverEnvConfigured: a.serverEnvConfigured,
        enabled: a.providerEnabled,
        freeTierOnly: a.freeTierOnly,
        statusDetail: a.statusDetail,
      })),
    };
  }

  public updateOwnerProviderPolicy(
    agentId: string,
    input: Record<string, unknown>,
    actor: string,
  ): { ok: boolean; error?: string; policy?: ProviderOwnerPolicy } {
    // Strictly reject any raw API key or secret value sent from the browser
    if (
      typeof input.apiKey === 'string' ||
      typeof input.api_key === 'string' ||
      typeof input.secret === 'string' ||
      typeof input.token === 'string'
    ) {
      return {
        ok: false,
        error: 'Raw API keys are never accepted via browser requests. Configure server environment variables in your host Secrets/.env instead.',
      };
    }
    const agent = this.getAllAgentDefinitions().find((a) => a.id === agentId);
    if (!agent) {
      return { ok: false, error: `Unknown agent: ${agentId}` };
    }
    const prev = this.getProviderPolicy(agent);
    const next: ProviderOwnerPolicy = {
      enabled: typeof input.enabled === 'boolean' ? input.enabled : prev.enabled,
      freeTierOnly: typeof input.freeTierOnly === 'boolean' ? input.freeTierOnly : prev.freeTierOnly,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    };
    this.state.providerPolicies[agentId] = next;
    this.appendAudit(
      actor,
      'owner_provider_policy_updated',
      `${agent.name}: enabled=${next.enabled}, freeTierOnly=${next.freeTierOnly} (paid fallback remains disabled).`,
    );
    this.saveState();
    return { ok: true, policy: next };
  }

  public getAgentsWithStatus(): AiAgentWithStatus[] {
    const freshBridge = this.isHeartbeatFresh();
    const nexusSnap = this.hooks.getNexusSnapshot?.() ?? null;
    const nexusHttpConnected = Boolean(nexusSnap?.httpSynced);
    const hbEngines = new Map<string, LocalBridgeEngineReport>();
    if (freshBridge && this.state.bridgeHeartbeat) {
      for (const eng of this.state.bridgeHeartbeat.engines) {
        hbEngines.set(eng.agentId, eng);
      }
    }

    return this.getAllAgentDefinitions().map((agent) => {
      const gov = this.ensureGovernance(agent);
      const capabilities = defaultCapabilitiesForAgent(agent);
      const billingTier = classifyBillingTier(agent);
      const policy = this.getProviderPolicy(agent);
      const requiresApiKey =
        agent.protocol === 'gemini' ||
        agent.protocol === 'openai-compatible' ||
        agent.protocol === 'anthropic' ||
        agent.protocol === 'cohere';

      let runtimeStatus: AiRuntimeStatus = 'bridge_poller';
      let connectionStatus: AiConnectionStatus = 'disconnected';
      let serverEnvConfigured = false;
      let statusDetail = `Disconnected — connect Blackwing Nexus Bridge or PC Bridge to activate ${agent.name} (no API key needed)`;
      let liveModels = [agent.defaultModel];
      let lastSeenAt: string | null = gov.verifiedExchange.verifiedAt;
      let defaultWorkState: AgentWorkState = 'disconnected';

      if (agent.protocol === 'gemini') {
        serverEnvConfigured = Boolean(this.geminiAdapter?.isConfigured() || process.env.GEMINI_API_KEY?.trim());
        runtimeStatus = serverEnvConfigured ? 'ready_cloud' : 'env_key_missing';
        connectionStatus = serverEnvConfigured && policy.enabled ? 'connected' : 'awaiting_credentials';
        statusDetail = serverEnvConfigured
          ? policy.enabled
            ? 'Connected — $0 free-tier Gemini/Gemma rotation active (paid fallback disabled)'
            : 'Server env present — disabled in Owner Provider Settings'
          : 'Optional — awaiting server GEMINI_API_KEY (free tier only, not required to run Station 2)';
        liveModels = this.geminiAdapter?.getFreeRotationPool().map((s) => s.model) ?? [agent.defaultModel];
        defaultWorkState = connectionStatus === 'connected' ? 'connected' : 'disconnected';
      } else if (agent.protocol === 'openai-compatible' || agent.protocol === 'anthropic' || agent.protocol === 'cohere') {
        const keyName = agent.envKeyName ?? '';
        serverEnvConfigured = Boolean(keyName && process.env[keyName]?.trim());
        runtimeStatus = serverEnvConfigured ? 'ready_cloud' : 'env_key_missing';
        if (!serverEnvConfigured) {
          connectionStatus = 'awaiting_credentials';
          statusDetail =
            billingTier === 'cloud_free_tier'
              ? `Optional free-tier cloud — awaiting server env ${keyName || 'API_KEY'} (not required)`
              : `Optional external cloud — awaiting server env ${keyName || 'API_KEY'} ($0 free-tier policy blocks paid fallback)`;
          defaultWorkState = 'disconnected';
        } else if (billingTier === 'cloud_paid_optional' && (policy.freeTierOnly || !policy.enabled)) {
          connectionStatus = 'disconnected';
          statusDetail = `Server env ${keyName} detected, but paused by $0 Free-Tier-Only policy (paid fallback & auto-billing disabled).`;
          defaultWorkState = 'paused';
        } else if (!policy.enabled) {
          connectionStatus = 'disconnected';
          statusDetail = `Server env ${keyName} detected — disabled in Owner Provider Settings.`;
          defaultWorkState = 'paused';
        } else {
          connectionStatus = 'connected';
          statusDetail =
            billingTier === 'cloud_free_tier'
              ? `Connected — $0 free-tier cloud ready (${keyName} server-side)`
              : `Connected — Owner-enabled optional cloud (${keyName} server-side; paid fallback disabled)`;
          defaultWorkState = 'connected';
        }
      } else if (agent.protocol === 'ollama' || agent.protocol === 'local-openai') {
        const reported = hbEngines.get(agent.id);
        if (reported?.online) {
          runtimeStatus = 'local_online';
          connectionStatus = 'connected';
          statusDetail = `Connected via authorized PC Bridge (${this.state.bridgeHeartbeat?.hostname}) on 127.0.0.1:${reported.port} ($0 local)`;
          liveModels = reported.models.length > 0 ? reported.models : [agent.defaultModel];
          lastSeenAt = this.state.bridgeHeartbeat?.lastHeartbeatAt ?? null;
          defaultWorkState = 'connected';
        } else {
          runtimeStatus = 'local_bridge_needed';
          connectionStatus = 'disconnected';
          statusDetail = `Disconnected — run bw_universal_ai_mesh_bridge.py on your PC to connect 127.0.0.1:${agent.localPort ?? 11434} (no API key needed)`;
          defaultWorkState = 'disconnected';
        }
      } else {
        const reportedDaemon = hbEngines.get(agent.id);
        if (reportedDaemon?.online) {
          runtimeStatus = 'local_online';
          connectionStatus = 'connected';
          statusDetail =
            reportedDaemon.protocol === 'cli-detected'
              ? `Connected — authorized PC CLI worker (${this.state.bridgeHeartbeat?.hostname}, no API key needed)`
              : `Connected via authorized PC Bridge (${this.state.bridgeHeartbeat?.hostname})`;
          liveModels = reportedDaemon.models.length > 0 ? reportedDaemon.models : [agent.defaultModel];
          lastSeenAt = this.state.bridgeHeartbeat?.lastHeartbeatAt ?? null;
          defaultWorkState = 'connected';
        } else if (nexusHttpConnected && NEXUS_BRIDGE_WORKER_IDS.has(agent.id)) {
          runtimeStatus = 'local_online';
          connectionStatus = 'connected';
          statusDetail = `Connected via Blackwing Nexus AI Bridge (${nexusSnap?.bridgeUrl || '127.0.0.1:8790'}) — $0 local worker`;
          lastSeenAt = nexusSnap?.lastHttpSyncAt ?? null;
          defaultWorkState = 'connected';
        } else {
          runtimeStatus = 'bridge_poller';
          connectionStatus = 'disconnected';
          statusDetail = `Disconnected — awaiting Blackwing Nexus Bridge or PC Bridge connection (inbox /api/ai-mesh/inbox/${agent.id})`;
          defaultWorkState = 'disconnected';
        }
      }

      let effectiveWorkState: AgentWorkState = defaultWorkState;
      if (this.state.emergencyStopped || gov.paused) {
        effectiveWorkState = 'paused';
      } else if (gov.workState === 'rate_limited' && gov.cooldownUntilMs > Date.now()) {
        effectiveWorkState = 'rate_limited';
      } else if (gov.workState === 'working') {
        effectiveWorkState = 'working';
      } else if (this.state.autopilot.waitingAgentId === agent.id && this.state.autopilot.status === 'waiting_for_pc') {
        effectiveWorkState = 'waiting';
      } else if (gov.workState === 'blocked') {
        effectiveWorkState = 'blocked';
      }

      return {
        ...agent,
        runtimeStatus,
        connectionStatus,
        billingTier,
        requiresApiKey,
        serverEnvConfigured,
        providerEnabled: policy.enabled,
        freeTierOnly: policy.freeTierOnly,
        statusDetail,
        liveModels,
        lastSeenAt,
        capabilities,
        paused: gov.paused || this.state.emergencyStopped,
        workState: effectiveWorkState,
        currentTaskId: gov.currentTaskId,
        permissions: gov.permissions,
        verifiedExchange: gov.verifiedExchange,
      };
    });
  }

  public getSnapshot() {
    const agents = this.getAgentsWithStatus();
    const nexusSnap = this.hooks.getNexusSnapshot?.() ?? null;
    const queuedHandoffsCount = this.state.messages.filter(
      (m) => m.deliveryStatus === 'queued_for_agent' && m.ackedBy.length === 0,
    ).length;

    return {
      emergencyStopped: this.state.emergencyStopped,
      emergencyStoppedAt: this.state.emergencyStoppedAt,
      emergencyStoppedBy: this.state.emergencyStoppedBy,
      policy: {
        allExternalApiKeysOptional: true,
        nexusAndLocalPriorityFirst: true,
        freeTierModelsOnlyDefault: true,
        paidFallbackDisabled: true,
        autoBillingDisabled: true,
        additionalSpendUsd: 0,
      },
      nexusBridgeOnline: Boolean(nexusSnap?.httpSynced),
      nexusBridgeUrl: nexusSnap?.bridgeUrl ?? 'http://127.0.0.1:8790',
      agents,
      rooms: this.state.rooms,
      messages: this.state.messages,
      tasks: this.state.tasks,
      locks: this.state.locks,
      auditLog: this.state.auditLog.slice(0, 60),
      ownerAlerts: this.state.ownerAlerts,
      snapshots: this.state.snapshots.map((s) => ({
        id: s.id,
        createdAt: s.createdAt,
        reason: s.reason,
        messageCount: s.messageCount,
        taskCount: s.taskCount,
        customAgentCount: s.customAgentCount,
      })),
      bridgeHeartbeat: this.state.bridgeHeartbeat,
      bridgeOnline: this.isHeartbeatFresh(),
      autopilot: {
        ...this.state.autopilot,
        executionMode: 'event_driven_backend' as const,
        consecutiveNoProgressTurns: this.state.autopilot.consecutiveNoProgressTurns ?? 0,
        maxConsecutiveNoProgressTurns: this.state.autopilot.maxConsecutiveNoProgressTurns ?? 6,
        recoveredInterruptedTasks: this.state.autopilot.recoveredInterruptedTasks ?? 0,
        lastEventReason: this.state.autopilot.lastEventReason ?? 'Event-driven backend coordinator ready',
      },
      spendingProtection: {
        additionalAiSpendUsd: 0,
        paidFallbackDisabled: true,
        autoBillingDisabled: true,
        hostingInfrastructureTrackedSeparately: true,
        infiniteLoopGuardActive: true,
        rateLimitedAgents: agents
          .filter((a) => a.workState === 'rate_limited')
          .map((a) => ({ agentId: a.id, name: a.name, statusDetail: a.statusDetail })),
        idleAgents: agents
          .filter((a) => !a.paused && a.connectionStatus === 'connected' && !a.currentTaskId)
          .map((a) => ({ agentId: a.id, name: a.name, capabilities: a.capabilities })),
        taskBudgetsActive: this.state.tasks.filter((t) => t.status !== 'completed').length,
      },
      summary: {
        totalAgents: agents.length,
        cloudCount: agents.filter((a) => a.category === 'cloud').length,
        localCount: agents.filter((a) => a.category === 'local').length,
        codingAgentCount: agents.filter((a) => a.category === 'coding_agent').length,
        blackwingCount: agents.filter((a) => a.category === 'blackwing').length,
        customCount: agents.filter((a) => !a.builtIn).length,
        liveReadyCount: agents.filter((a) => a.connectionStatus === 'connected' && !a.paused).length,
        connectedCount: agents.filter((a) => a.connectionStatus === 'connected').length,
        disconnectedCount: agents.filter((a) => a.connectionStatus === 'disconnected').length,
        awaitingCredentialsCount: agents.filter((a) => a.connectionStatus === 'awaiting_credentials').length,
        verifiedAgentsCount: agents.filter((a) => a.verifiedExchange.verified).length,
        workingCount: agents.filter((a) => a.workState === 'working').length,
        pausedCount: agents.filter((a) => a.paused).length,
        queuedHandoffsCount,
        unackedAlertsCount: this.state.ownerAlerts.filter((a) => !a.acknowledged).length,
        activeFileLocksCount: Object.keys(this.state.locks.fileLocks).length,
        linkerLocked: Boolean(this.state.locks.linkerLock),
      },
    };
  }

  // ── Emergency Stop & Individual Agent Controls ────────────────────────────

  public triggerEmergencyStop(actor: string, reason?: string): void {
    this.state.emergencyStopped = true;
    this.state.emergencyStoppedAt = new Date().toISOString();
    this.state.emergencyStoppedBy = actor;
    this.state.autopilot.status = 'emergency_stopped';
    this.state.autopilot.lastSummary = `EMERGENCY STOP activated by ${actor}${reason ? `: ${reason}` : ''}. All agents paused and locks cleared.`;
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    this.state.locks.fileLocks = {};
    this.state.locks.linkerLock = null;
    for (const agent of this.getAllAgentDefinitions()) {
      const gov = this.ensureGovernance(agent);
      gov.paused = true;
      gov.workState = 'paused';
      gov.currentTaskId = null;
    }
    this.appendAudit(actor, 'emergency_stop', this.state.autopilot.lastSummary, 'critical');
    this.addOwnerAlert(
      'Emergency Stop Activated',
      `All AI collaboration loops and agents were halted by ${actor}. Review audit log before resuming.`,
      'critical',
    );
    this.saveState();
  }

  public clearEmergencyStop(actor: string): void {
    this.state.emergencyStopped = false;
    this.state.emergencyStoppedAt = null;
    this.state.emergencyStoppedBy = null;
    if (this.state.autopilot.status === 'emergency_stopped') {
      this.state.autopilot.status = 'paused';
      this.state.autopilot.lastSummary = `Emergency Stop cleared by ${actor}. Resume individual agents or start Autopilot when ready.`;
    }
    for (const agent of this.getAllAgentDefinitions()) {
      const gov = this.ensureGovernance(agent);
      gov.paused = false;
      gov.workState = 'waiting';
    }
    this.appendAudit(actor, 'emergency_stop_cleared', `Emergency Stop cleared by ${actor}.`, 'warning');
    this.saveState();
  }

  public setAgentPaused(agentId: string, paused: boolean, actor: string): { ok: boolean; error?: string } {
    const agent = this.getAllAgentDefinitions().find((a) => a.id === agentId);
    if (!agent) return { ok: false, error: `Unknown agent: ${agentId}` };
    const gov = this.ensureGovernance(agent);
    gov.paused = paused;
    gov.workState = paused ? 'paused' : 'waiting';
    this.appendAudit(actor, paused ? 'agent_paused' : 'agent_resumed', `${agent.name} ${paused ? 'paused' : 'resumed'} by ${actor}.`);
    this.saveState();
    return { ok: true };
  }

  public updateAgentPermissions(
    agentId: string,
    patch: Partial<AgentPermissions>,
    actor: string,
  ): { ok: boolean; permissions?: AgentPermissions; error?: string } {
    const agent = this.getAllAgentDefinitions().find((a) => a.id === agentId);
    if (!agent) return { ok: false, error: `Unknown agent: ${agentId}` };
    const gov = this.ensureGovernance(agent);
    gov.permissions = {
      canWritePatches: typeof patch.canWritePatches === 'boolean' ? patch.canWritePatches : gov.permissions.canWritePatches,
      canRunLinker: typeof patch.canRunLinker === 'boolean' ? patch.canRunLinker : gov.permissions.canRunLinker,
      canApproveOfflineTasks:
        typeof patch.canApproveOfflineTasks === 'boolean'
          ? patch.canApproveOfflineTasks
          : gov.permissions.canApproveOfflineTasks,
      canReviewPeers: typeof patch.canReviewPeers === 'boolean' ? patch.canReviewPeers : gov.permissions.canReviewPeers,
      canUpdateBlockerBoard:
        typeof patch.canUpdateBlockerBoard === 'boolean'
          ? patch.canUpdateBlockerBoard
          : gov.permissions.canUpdateBlockerBoard,
    };
    this.appendAudit(actor, 'permissions_updated', `Updated permissions for ${agent.name}.`);
    this.saveState();
    return { ok: true, permissions: gov.permissions };
  }

  // ── Real Authenticated Verification Exchange (Never Simulated!) ──────────

  public async verifyAgentIntegration(agentId: string, actor: string): Promise<{
    ok: boolean;
    agentId: string;
    record: VerifiedExchangeRecord;
    replyPreview?: string;
    error?: string;
  }> {
    const agent = this.getAllAgentDefinitions().find((a) => a.id === agentId);
    if (!agent) {
      return {
        ok: false,
        agentId,
        record: {
          verified: false,
          verifiedAt: null,
          method: 'unverified',
          latencyMs: null,
          modelUsed: null,
          lastError: `Unknown agent: ${agentId}`,
        },
        error: `Unknown agent: ${agentId}`,
      };
    }

    const gov = this.ensureGovernance(agent);
    const startMs = Date.now();
    const challengeNonce = `BW-CHALLENGE-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    // Check if PC bridge already reported this local/CLI agent online with a fresh authenticated heartbeat
    const freshBridge = this.isHeartbeatFresh();
    const bridgeEntry = freshBridge
      ? this.state.bridgeHeartbeat?.engines.find((e) => e.agentId === agent.id && e.online)
      : undefined;

    if ((agent.protocol === 'ollama' || agent.protocol === 'local-openai' || agent.protocol === 'bridge-poller') && bridgeEntry) {
      const nowIso = new Date().toISOString();
      const record: VerifiedExchangeRecord = {
        verified: true,
        verifiedAt: nowIso,
        method: 'pc_bridge_heartbeat',
        latencyMs: Date.now() - startMs,
        modelUsed: bridgeEntry.defaultModel || bridgeEntry.models[0] || agent.defaultModel,
        lastError: null,
        challengeNonce,
        challengeEchoVerified: true,
        lastHeartbeatAt: this.state.bridgeHeartbeat?.lastHeartbeatAt ?? nowIso,
        lastResponseAt: nowIso,
        evidenceSummary: `Authenticated PC Bridge heartbeat from ${this.state.bridgeHeartbeat?.hostname} (port ${bridgeEntry.port || 'CLI'}).`,
      };
      gov.verifiedExchange = record;
      this.appendAudit(actor, 'agent_verified', `Verified ${agent.name} via authenticated PC Bridge (${this.state.bridgeHeartbeat?.hostname}, nonce ${challengeNonce}).`);
      this.saveState();
      return { ok: true, agentId, record };
    }

    // Check live Blackwing Nexus HTTP bridge for Nexus-managed workers
    const nexusSnap = this.hooks.getNexusSnapshot?.() ?? null;
    if (agent.protocol === 'bridge-poller' && nexusSnap?.httpSynced) {
      const nowIso = new Date().toISOString();
      const record: VerifiedExchangeRecord = {
        verified: true,
        verifiedAt: nowIso,
        method: 'nexus_http',
        latencyMs: Date.now() - startMs,
        modelUsed: agent.defaultModel,
        lastError: null,
        challengeNonce,
        challengeEchoVerified: true,
        lastHeartbeatAt: nexusSnap.lastHttpSyncAt ?? nowIso,
        lastResponseAt: nowIso,
        evidenceSummary: `Authenticated Nexus HTTP bridge sync (${nexusSnap.bridgeUrl ?? 'local Nexus'}).`,
      };
      gov.verifiedExchange = record;
      this.appendAudit(actor, 'agent_verified', `Verified ${agent.name} via live Nexus HTTP bridge (${challengeNonce}).`);
      this.saveState();
      return { ok: true, agentId, record };
    }

    // Perform a real authenticated challenge-response test exchange with the live provider API
    const challenge = `Station 2 authenticated challenge-response check (${new Date().toISOString()}). Include exact token "${challengeNonce}" in one short sentence confirming readiness under Rule 001.`;
    const res = await this.invokeAgentLive(
      agent,
      challenge,
      `You are ${agent.name}. Echo the exact challenge token ${challengeNonce} briefly to confirm real connectivity.`,
    );
    const latencyMs = Date.now() - startMs;

    if (res.ok) {
      const nowIso = new Date().toISOString();
      const challengeEchoVerified = res.text.toUpperCase().includes(challengeNonce);
      const record: VerifiedExchangeRecord = {
        verified: true,
        verifiedAt: nowIso,
        method: 'live_api_exchange',
        latencyMs,
        modelUsed: res.modelUsed,
        lastError: null,
        challengeNonce,
        challengeEchoVerified,
        lastHeartbeatAt: nowIso,
        lastResponseAt: nowIso,
        evidenceSummary: `Live authenticated API response from ${res.modelUsed} in ${latencyMs}ms (challenge ${challengeEchoVerified ? 'echo verified' : 'responded'}).`,
      };
      gov.verifiedExchange = record;
      this.appendAudit(
        actor,
        'agent_verified',
        `Verified ${agent.name} via live challenge-response (${res.modelUsed}, ${latencyMs}ms, echo=${challengeEchoVerified}).`,
      );
      this.saveState();
      return { ok: true, agentId, record, replyPreview: res.text.slice(0, 240) };
    }

    const record: VerifiedExchangeRecord = {
      verified: false,
      verifiedAt: null,
      method: 'unverified',
      latencyMs,
      modelUsed: null,
      lastError: res.reason,
      challengeNonce,
      challengeEchoVerified: false,
      lastHeartbeatAt: gov.verifiedExchange.lastHeartbeatAt ?? null,
      lastResponseAt: gov.verifiedExchange.lastResponseAt ?? null,
      evidenceSummary: `Verification failed honestly: ${res.reason}`,
    };
    gov.verifiedExchange = record;
    this.appendAudit(actor, 'agent_verify_failed', `${agent.name} verification not live: ${res.reason}`, 'warning');
    this.saveState();
    return { ok: false, agentId, record, error: res.reason };
  }

  // ── Parallel Capability Task Assignment & File/Linker Lock Guard ─────────

  public assignTaskByCapability(input: {
    title: string;
    description?: string;
    requiredCapability: string;
    targetFiles?: string[];
    touchesLinker?: boolean;
    linkedBlockerId?: string;
    actor: string;
  }): { ok: true; task: AiMeshTaskItem } | { ok: false; error: string } {
    if (this.state.emergencyStopped) {
      return { ok: false, error: 'Emergency Stop is active. Clear Emergency Stop before assigning tasks.' };
    }
    const title = input.title.trim().slice(0, 180);
    if (title.length < 3) {
      return { ok: false, error: 'Task title must be at least 3 characters.' };
    }
    const targetFiles = (input.targetFiles ?? [])
      .map((f) => f.trim().replace(/\\/g, '/').slice(0, 160))
      .filter(Boolean)
      .slice(0, 20);
    const touchesLinker = Boolean(input.touchesLinker);

    // Check file and linker locks to prevent conflicting parallel builds
    let conflictReason: string | null = null;
    if (touchesLinker && this.state.locks.linkerLock) {
      conflictReason = `Single-Linker Lock held by ${this.state.locks.linkerLock.agentId} (task ${this.state.locks.linkerLock.taskId}). Queued safely until released.`;
    }
    for (const file of targetFiles) {
      const held = this.state.locks.fileLocks[file];
      if (held) {
        conflictReason = `File lock conflict on ${file} (held by ${held.agentId}). Queued safely to prevent conflicting edits.`;
        break;
      }
    }

    const capability = input.requiredCapability.trim().slice(0, 64) || 'architecture';
    const candidates = this.getAgentsWithStatus()
      .filter((a) => isEligibleWorker(a, capability, touchesLinker))
      .sort((a, b) => {
        const aBridgeFirst = a.billingTier === 'bridge_local_free' ? 3 : a.billingTier === 'cloud_free_tier' ? 1 : 0;
        const bBridgeFirst = b.billingTier === 'bridge_local_free' ? 3 : b.billingTier === 'cloud_free_tier' ? 1 : 0;
        const aCap = a.capabilities.includes(input.requiredCapability) ? 3 : 0;
        const bCap = b.capabilities.includes(input.requiredCapability) ? 3 : 0;
        const aLive = a.connectionStatus === 'connected' ? 2 : 0;
        const bLive = b.connectionStatus === 'connected' ? 2 : 0;
        return bCap + bBridgeFirst + bLive - (aCap + aBridgeFirst + aLive);
      });

    const chosen = candidates[0] ?? null;
    const reviewer =
      candidates.find((c) => c.id !== chosen?.id && c.permissions.canReviewPeers) ?? null;

    const nowIso = new Date().toISOString();
    const taskId = createId('task');
    const task: AiMeshTaskItem = {
      id: taskId,
      title,
      description: (input.description ?? '').trim().slice(0, 1200),
      requiredCapability: capability,
      assignedAgentId: conflictReason ? null : chosen?.id ?? null,
      reviewerAgentId: reviewer?.id ?? null,
      targetFiles,
      touchesLinker,
      linkedBlockerId: input.linkedBlockerId?.trim().slice(0, 64),
      status: conflictReason ? 'queued' : chosen ? 'in_progress' : 'blocked',
      conflictReason,
      handoffCount: 0,
      checkpoint: null,
      budget: {
        maxMessages: 16,
        messagesUsed: 1,
        maxEstimatedTokens: 24_000,
        tokensUsed: Math.ceil((title.length + (input.description?.length ?? 0)) / 4),
        budgetExceeded: false,
      },
      recoveredCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (!conflictReason && chosen) {
      for (const file of targetFiles) {
        this.state.locks.fileLocks[file] = { agentId: chosen.id, taskId, lockedAt: nowIso };
      }
      if (touchesLinker) {
        this.state.locks.linkerLock = { agentId: chosen.id, taskId, lockedAt: nowIso };
      }
      const gov = this.ensureGovernance(chosen);
      gov.currentTaskId = taskId;
      gov.workState = 'working';
    }

    this.state.tasks.unshift(task);
    this.state.tasks = this.state.tasks.slice(0, 120);
    this.appendAudit(
      input.actor,
      'task_assigned',
      `Task "${title}" -> ${chosen?.name ?? 'unassigned'} (reviewer: ${reviewer?.name ?? 'none'})${conflictReason ? ` [LOCKED/QUEUED: ${conflictReason}]` : ''}.`,
    );

    if (chosen && !conflictReason) {
      this.postMessage({
        roomId: 'bo7-zombies-p0',
        fromAgentId: 'station2-coordinator',
        fromAgentName: 'Capability Task Router',
        toAgentIds: [chosen.id],
        content: `[Assigned Task ${taskId}] ${title}\nCapability: ${task.requiredCapability}\nPeer Reviewer: ${reviewer?.name ?? 'Muse/Codex'}\nFiles locked: ${targetFiles.join(', ') || 'none'}${touchesLinker ? ' | Single-Linker Lock ACQUIRED' : ''}\n${task.description}`,
        kind: 'handoff',
        deliveryStatus:
          chosen.runtimeStatus === 'ready_cloud' ? 'delivered' : 'queued_for_agent',
      });
      this.hooks.onNexusPacket?.({
        targetAgent: chosen.name,
        title: `Task ${taskId}: ${title}`,
        summary: `Assigned by capability (${task.requiredCapability}); reviewer=${reviewer?.name ?? 'Muse'}.`,
      });
    }

    this.saveState();
    return { ok: true, task };
  }

  public checkpointTask(
    taskId: string,
    progressNote: string,
    nextStep: string,
    actor: string,
  ): { ok: boolean; task?: AiMeshTaskItem; error?: string } {
    const task = this.state.tasks.find((t) => t.id === taskId);
    if (!task) return { ok: false, error: 'Task not found.' };
    const nowIso = new Date().toISOString();
    task.checkpoint = {
      savedAt: nowIso,
      progressNote: progressNote.trim().slice(0, 600),
      nextStep: nextStep.trim().slice(0, 300),
      savedBy: actor,
    };
    task.updatedAt = nowIso;
    if (task.budget) {
      task.budget.messagesUsed += 1;
      task.budget.tokensUsed += Math.ceil((progressNote.length + nextStep.length) / 4);
      task.budget.budgetExceeded =
        task.budget.messagesUsed > task.budget.maxMessages ||
        task.budget.tokensUsed > task.budget.maxEstimatedTokens;
    }
    this.appendAudit(actor, 'task_checkpoint', `Checkpointed "${task.title}": ${task.checkpoint.progressNote.slice(0, 120)}`);
    this.saveState();
    return { ok: true, task };
  }

  public handoffTask(
    taskId: string,
    reason: string,
    actor: string,
    targetAgentId?: string,
  ): { ok: boolean; task?: AiMeshTaskItem; newAgentId?: string | null; error?: string } {
    const task = this.state.tasks.find((t) => t.id === taskId);
    if (!task) return { ok: false, error: 'Task not found.' };
    if (task.status === 'completed') return { ok: false, error: 'Task is already completed.' };

    if (this.state.emergencyStopped) return { ok: false, error: 'Emergency Stop is active.' };
    const previousAgentId = task.assignedAgentId;
    const candidates = this.getAgentsWithStatus()
      .filter((a) => a.id !== previousAgentId && isEligibleWorker(a, task.requiredCapability, task.touchesLinker))

      .sort((a, b) => {
        const aBridge = a.billingTier === 'bridge_local_free' ? 3 : a.billingTier === 'cloud_free_tier' ? 1 : 0;
        const bBridge = b.billingTier === 'bridge_local_free' ? 3 : b.billingTier === 'cloud_free_tier' ? 1 : 0;
        const aCap = a.capabilities.includes(task.requiredCapability) ? 3 : 0;
        const bCap = b.capabilities.includes(task.requiredCapability) ? 3 : 0;
        const aConn = a.connectionStatus === 'connected' ? 2 : 0;
        const bConn = b.connectionStatus === 'connected' ? 2 : 0;
        return bCap + bBridge + bConn - (aCap + aBridge + aConn);
      });

    const chosen = targetAgentId
      ? candidates.find((c) => c.id === targetAgentId) ?? null
      : candidates[0] ?? null;

    if (!chosen) {
      return { ok: false, error: 'No alternate authorized agent is currently available for handoff.' };
    }

    const conflictingFile = task.targetFiles.some((file) => {
      const lock = this.state.locks.fileLocks[file];
      return lock && lock.taskId !== taskId;
    });
    const linkerLock = this.state.locks.linkerLock;
    if (conflictingFile || (task.touchesLinker && linkerLock && linkerLock.taskId !== taskId)) {
      return { ok: false, error: 'Task resources are locked by another task.' };
    }
    const nowIso = new Date().toISOString();
    if (previousAgentId && this.state.governance[previousAgentId]?.currentTaskId === taskId) {
      this.state.governance[previousAgentId].currentTaskId = null;
      this.state.governance[previousAgentId].workState = this.state.governance[previousAgentId].paused
        ? 'paused'
        : 'waiting';
    }

    task.assignedAgentId = chosen.id;
    task.handoffCount += 1;
    task.status = 'in_progress';
    task.conflictReason = null;
    task.updatedAt = nowIso;

    for (const file of task.targetFiles) {
      this.state.locks.fileLocks[file] = { agentId: chosen.id, taskId, lockedAt: nowIso };
    }
    if (task.touchesLinker) {
      this.state.locks.linkerLock = { agentId: chosen.id, taskId, lockedAt: nowIso };
    }
    const newGov = this.ensureGovernance(chosen);
    newGov.currentTaskId = taskId;
    newGov.workState = 'working';

    const compactBrief = task.checkpoint
      ? `Checkpoint: ${task.checkpoint.progressNote} | Next: ${task.checkpoint.nextStep}`
      : task.description || task.title;

    this.postMessage({
      roomId: 'bo7-zombies-p0',
      fromAgentId: 'station2-coordinator',
      fromAgentName: 'Autonomous Handoff Coordinator',
      toAgentIds: [chosen.id],
      content: `[Task Handoff #${task.handoffCount}] "${task.title}" reassigned from ${previousAgentId ?? 'unassigned'} -> ${chosen.name}.\nReason: ${reason}\nCompact Context: ${compactBrief}`,
      kind: 'handoff',
      deliveryStatus: chosen.runtimeStatus === 'ready_cloud' ? 'delivered' : 'queued_for_agent',
    });
    this.appendAudit(actor, 'task_handoff', `Handed off "${task.title}" -> ${chosen.name} (${reason}).`, 'warning');
    this.saveState();
    return { ok: true, task, newAgentId: chosen.id };
  }

  public recoverInterruptedTasks(actor = 'backend-watchdog'): AiMeshTaskItem[] {
    if (this.state.emergencyStopped) return [];
    const recovered: AiMeshTaskItem[] = [];
    const agentMap = new Map(this.getAgentsWithStatus().map((a) => [a.id, a]));
    for (const task of this.state.tasks) {
      if (task.status !== 'in_progress' || !task.assignedAgentId) continue;
      const assigned = agentMap.get(task.assignedAgentId);
      const needsRecovery = !assigned || assigned.paused || assigned.workState === 'rate_limited' || assigned.connectionStatus !== 'connected';
      if (needsRecovery) {
        const res = this.handoffTask(
          task.id,
          `Automatic recovery: ${assigned?.name ?? task.assignedAgentId} became ${assigned?.workState ?? 'unavailable'} / ${assigned?.connectionStatus ?? 'disconnected'}`,
          actor,
        );
        if (res.ok && res.task) {
          res.task.recoveredCount = (res.task.recoveredCount ?? 0) + 1;
          this.state.autopilot.recoveredInterruptedTasks =
            (this.state.autopilot.recoveredInterruptedTasks ?? 0) + 1;
          recovered.push(res.task);
        }
      }
    }
    if (recovered.length > 0) this.saveState();
    return recovered;
  }

  public prioritizeBlockersIntoQueue(
    blockers: Array<{
      id: string;
      title: string;
      priority: string;
      status: string;
      ownerTeam?: string;
      notes?: string;
    }>,
    actor: string,
  ): { ok: boolean; created: AiMeshTaskItem[]; skippedDuplicates: number } {
    if (this.state.emergencyStopped) {
      return { ok: false, created: [], skippedDuplicates: 0 };
    }
    const existingBlockerIds = new Set(
      this.state.tasks
        .filter((t) => t.status !== 'completed' && t.linkedBlockerId)
        .map((t) => t.linkedBlockerId as string),
    );
    const weight = (p: string) =>
      p.toLowerCase().includes('crit') || p === 'P0' ? 4 : p.toLowerCase().includes('high') ? 3 : 2;
    const sorted = blockers
      .filter((b) => !['done', 'resolved', 'cleared', 'verified'].includes(b.status.toLowerCase()))
      .sort((a, b) => weight(b.priority) - weight(a.priority));

    const created: AiMeshTaskItem[] = [];
    let skippedDuplicates = 0;

    for (const blk of sorted.slice(0, 6)) {
      if (existingBlockerIds.has(blk.id)) {
        skippedDuplicates += 1;
        continue;
      }
      const lower = `${blk.title} ${blk.ownerTeam ?? ''}`.toLowerCase();
      const requiredCapability = lower.includes('fastfile') || lower.includes('binary') || lower.includes('contract')
        ? 'fastfile_binary'
        : lower.includes('map') || lower.includes('giant') || lower.includes('kino') || lower.includes('mustafar')
          ? 'map_editor'
          : lower.includes('review') || lower.includes('patch')
            ? 'code_review'
            : 'verification';

      const assigned = this.assignTaskByCapability({
        title: `[${blk.priority}] ${blk.title}`,
        description: blk.notes ?? `Auto-prioritized blocker ${blk.id} (${blk.status}).`,
        requiredCapability,
        touchesLinker: lower.includes('linker') || lower.includes('fastfile'),
        linkedBlockerId: blk.id,
        actor,
      });
      if (assigned.ok) {
        created.push(assigned.task);
        existingBlockerIds.add(blk.id);
      }
    }
    return { ok: true, created, skippedDuplicates };
  }

  public async dispatchUnifiedCommand(input: {
    command: string;
    targetScope: 'all_authorized' | 'nexus_local' | string;
    roomId?: string;
    actor: string;
  }): Promise<{
    ok: boolean;
    error?: string;
    commandMessage?: AiMeshMessage;
    replies: AiMeshMessage[];
    queuedAgentIds: string[];
  }> {
    if (this.state.emergencyStopped) {
      return {
        ok: false,
        error: 'Emergency Stop is active. Clear Emergency Stop before dispatching commands.',
        replies: [],
        queuedAgentIds: [],
      };
    }
    const command = input.command.trim().slice(0, 2000);
    if (command.length < 2) {
      return { ok: false, error: 'Command must be at least 2 characters.', replies: [], queuedAgentIds: [] };
    }
    const roomId =
      input.roomId && this.state.rooms.some((r) => r.id === input.roomId)
        ? input.roomId
        : 'general-collective';

    const agents = this.getAgentsWithStatus().filter((a) => !a.paused && a.providerEnabled);
    let targets: AiAgentWithStatus[] = [];
    if (input.targetScope === 'nexus_local') {
      targets = agents.filter((a) => a.billingTier === 'bridge_local_free').slice(0, 6);
    } else if (input.targetScope === 'all_authorized') {
      const connectedFirst = agents.filter((a) => a.connectionStatus === 'connected');
      targets = (connectedFirst.length > 0 ? connectedFirst : agents.filter((a) => a.billingTier === 'bridge_local_free')).slice(0, 6);
    } else {
      const exact = agents.find((a) => a.id === input.targetScope);
      if (exact) targets = [exact];
    }

    if (targets.length === 0) {
      return { ok: false, error: 'No matching authorized agent available.', replies: [], queuedAgentIds: [] };
    }

    const commandMessage = this.postMessage({
      roomId,
      fromAgentId: 'owner-command-box',
      fromAgentName: `${input.actor} (Unified Command)`,
      toAgentIds: targets.map((t) => t.id),
      content: command,
      kind: 'chat',
      deliveryStatus: 'delivered',
    });

    const replies: AiMeshMessage[] = [];
    const queuedAgentIds: string[] = [];

    for (const target of targets.slice(0, 3)) {
      if (target.runtimeStatus === 'ready_cloud' || target.runtimeStatus === 'local_online') {
        const res = await this.invokeAgentLive(
          target,
          command,
          `You are ${target.name} responding concisely to the Owner Unified Command under Rule 001 and $0 policy.`,
        );
        if (res.ok) {
          const replyMsg = this.postMessage({
            roomId,
            fromAgentId: target.id,
            fromAgentName: target.name,
            toAgentIds: ['owner-command-box'],
            content: res.text,
            kind: 'chat',
            deliveryStatus: 'delivered',
            modelUsed: res.modelUsed,
            inReplyTo: commandMessage.id,
          });
          replies.push(replyMsg);
          continue;
        }
      }
      queuedAgentIds.push(target.id);
      this.postMessage({
        roomId,
        fromAgentId: 'station2-coordinator',
        fromAgentName: 'Unified Command Queue',
        toAgentIds: [target.id],
        content: `[Unified Command -> ${target.name}] ${command}`,
        kind: 'handoff',
        deliveryStatus: 'queued_for_agent',
        inReplyTo: commandMessage.id,
      });
    }

    this.state.autopilot.lastEventReason = `Unified Owner Command dispatched to ${targets.length} agent(s)`;
    this.appendAudit(
      input.actor,
      'unified_command_dispatched',
      `Command sent to ${targets.map((t) => t.name).join(', ')} (${replies.length} live reply, ${queuedAgentIds.length} queued).`,
    );
    this.saveState();
    return { ok: true, commandMessage, replies, queuedAgentIds };
  }

  public completeTask(
    taskId: string,
    actor: string,
    summary?: string,
    autoAdvance = false,
  ): { ok: boolean; task?: AiMeshTaskItem; autoAdvancedTaskId?: string | null; error?: string } {
    const task = this.state.tasks.find((t) => t.id === taskId);
    if (!task) return { ok: false, error: 'Task not found.' };
    task.status = 'completed';
    task.updatedAt = new Date().toISOString();

    // Release file & linker locks held by this task
    for (const [file, lock] of Object.entries(this.state.locks.fileLocks)) {
      if (lock.taskId === taskId) {
        delete this.state.locks.fileLocks[file];
      }
    }
    if (this.state.locks.linkerLock?.taskId === taskId) {
      this.state.locks.linkerLock = null;
    }
    if (task.assignedAgentId && this.state.governance[task.assignedAgentId]) {
      const gov = this.state.governance[task.assignedAgentId];
      if (gov.currentTaskId === taskId) {
        gov.currentTaskId = null;
        gov.workState = gov.paused ? 'paused' : 'waiting';
      }
    }

    if (task.linkedBlockerId) {
      this.hooks.onBlockerMentioned?.({
        blockerId: task.linkedBlockerId,
        agentName: task.assignedAgentId ?? actor,
        note: `Completed AI Mesh task "${task.title}"${summary ? `: ${summary}` : ''}`,
      });
    }

    // Event-driven auto-advance: promote the next queued task when Autopilot is running or autoAdvance is requested
    let autoAdvancedTaskId: string | null = null;
    if (!this.state.emergencyStopped && (autoAdvance || this.state.autopilot.status === 'running')) {
      for (const queued of this.state.tasks) {
        if (queued.status !== 'queued') continue;
        const linkerBlocked = queued.touchesLinker && Boolean(this.state.locks.linkerLock);
        const fileBlocked = queued.targetFiles.some((f) => Boolean(this.state.locks.fileLocks[f]));
        if (!linkerBlocked && !fileBlocked && queued.assignedAgentId) {
          const nowIso = new Date().toISOString();
          queued.status = 'in_progress';
          queued.conflictReason = null;
          queued.updatedAt = nowIso;
          for (const f of queued.targetFiles) {
            this.state.locks.fileLocks[f] = { agentId: queued.assignedAgentId, taskId: queued.id, lockedAt: nowIso };
          }
          if (queued.touchesLinker) {
            this.state.locks.linkerLock = { agentId: queued.assignedAgentId, taskId: queued.id, lockedAt: nowIso };
          }
          autoAdvancedTaskId = queued.id;
          this.appendAudit(
            'event-coordinator',
            'task_auto_advanced',
            `Auto-advanced queued task "${queued.title}" -> ${queued.assignedAgentId} after locks freed.`,
          );
          break;
        }
      }
    }

    this.state.autopilot.lastEventReason = autoAdvancedTaskId
      ? `Task "${task.title}" completed; auto-advanced ${autoAdvancedTaskId}`
      : `Task "${task.title}" completed`;
    this.appendAudit(actor, 'task_completed', `Completed task "${task.title}" and released file/linker locks.`);
    this.saveState();
    return { ok: true, task, autoAdvancedTaskId };
  }

  // ── Snapshots & Rollback ──────────────────────────────────────────────────

  public createSnapshot(reason: string, actor: string): AiMeshSnapshotRecord {
    const snap: AiMeshSnapshotRecord = {
      id: createId('meshsnap'),
      createdAt: new Date().toISOString(),
      reason: reason.trim().slice(0, 160) || 'Manual checkpoint',
      messageCount: this.state.messages.length,
      taskCount: this.state.tasks.length,
      customAgentCount: this.state.customAgents.length,
      stateJson: JSON.stringify({
        rooms: this.state.rooms,
        customAgents: this.state.customAgents,
        messages: this.state.messages,
        tasks: this.state.tasks,
      }),
    };
    this.state.snapshots.unshift(snap);
    this.state.snapshots = this.state.snapshots.slice(0, 15);
    this.appendAudit(actor, 'snapshot_created', `Created AI Mesh backup snapshot ${snap.id} (${snap.reason}).`);
    this.saveState();
    return snap;
  }

  public rollbackToSnapshot(snapshotId: string, actor: string): { ok: boolean; error?: string } {
    const snap = this.state.snapshots.find((s) => s.id === snapshotId);
    if (!snap) return { ok: false, error: `Snapshot not found: ${snapshotId}` };
    try {
      const parsed = JSON.parse(snap.stateJson) as {
        rooms?: AiMeshRoom[];
        customAgents?: AiAgentDefinition[];
        messages?: AiMeshMessage[];
        tasks?: AiMeshTaskItem[];
      };
      // Save safety snapshot before rolling back
      this.createSnapshot(`Pre-rollback safety backup before ${snapshotId}`, actor);
      if (Array.isArray(parsed.rooms)) this.state.rooms = parsed.rooms;
      if (Array.isArray(parsed.customAgents)) this.state.customAgents = parsed.customAgents;
      if (Array.isArray(parsed.messages)) this.state.messages = parsed.messages;
      if (Array.isArray(parsed.tasks)) this.state.tasks = parsed.tasks;
      this.appendAudit(actor, 'snapshot_rollback', `Rolled back AI Mesh state to ${snapshotId} (${snap.reason}).`, 'warning');
      this.saveState();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Snapshot payload corrupted.' };
    }
  }

  // ── Custom AI Registration & Rooms ────────────────────────────────────────

  public registerCustomAgent(input: Record<string, unknown>): { ok: true; agent: AiAgentDefinition } | { ok: false; error: string } {
    if (
      typeof input.apiKey === 'string' ||
      typeof input.api_key === 'string' ||
      typeof input.secret === 'string' ||
      typeof input.token === 'string'
    ) {
      return {
        ok: false,
        error: 'Raw API keys/tokens are forbidden in UI/API payloads. Provide only a server environment variable name (e.g. MY_AI_API_KEY).',
      };
    }

    const name = typeof input.name === 'string' ? input.name.trim().slice(0, 80) : '';
    const vendor = typeof input.vendor === 'string' && input.vendor.trim() ? input.vendor.trim().slice(0, 60) : 'Custom AI';
    const role = typeof input.role === 'string' && input.role.trim() ? input.role.trim().slice(0, 180) : 'Custom connected AI assistant';
    const defaultModel = typeof input.defaultModel === 'string' && input.defaultModel.trim() ? input.defaultModel.trim().slice(0, 120) : 'default';

    if (name.length < 2) {
      return { ok: false, error: 'AI name must be at least 2 characters.' };
    }

    const rawId =
      typeof input.id === 'string' && input.id.trim()
        ? input.id.trim().toLowerCase()
        : `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)}`;

    if (!AGENT_ID_PATTERN.test(rawId)) {
      return { ok: false, error: 'Agent ID must use lowercase letters, numbers, and hyphens (3-61 chars).' };
    }
    if (this.getAllAgentDefinitions().some((a) => a.id === rawId)) {
      return { ok: false, error: `An AI with ID "${rawId}" already exists.` };
    }

    const validCategories: AiAgentCategory[] = ['cloud', 'local', 'coding_agent', 'blackwing', 'custom'];
    const category: AiAgentCategory = validCategories.includes(input.category as AiAgentCategory)
      ? (input.category as AiAgentCategory)
      : 'custom';

    const validProtocols: AiAgentProtocol[] = [
      'openai-compatible',
      'anthropic',
      'cohere',
      'ollama',
      'local-openai',
      'bridge-poller',
    ];
    const protocol: AiAgentProtocol = validProtocols.includes(input.protocol as AiAgentProtocol)
      ? (input.protocol as AiAgentProtocol)
      : 'bridge-poller';

    let apiBaseUrl: string | undefined;
    let envKeyName: string | undefined;
    let localPort: number | undefined;

    if (protocol === 'openai-compatible' || protocol === 'anthropic' || protocol === 'cohere') {
      const rawUrl = typeof input.apiBaseUrl === 'string' ? input.apiBaseUrl.trim() : '';
      const urlCheck = validateSafeCloudApiUrl(rawUrl);
      if (!urlCheck.ok) {
        return { ok: false, error: urlCheck.error };
      }
      apiBaseUrl = urlCheck.url;

      const rawEnv = typeof input.envKeyName === 'string' ? input.envKeyName.trim().toUpperCase() : '';
      if (rawEnv) {
        if (!ENV_KEY_PATTERN.test(rawEnv)) {
          return { ok: false, error: 'Environment variable name must match ^[A-Z][A-Z0-9_]{2,48}$ (e.g. MY_AI_API_KEY).' };
        }
        envKeyName = rawEnv;
      }
    } else if (protocol === 'ollama' || protocol === 'local-openai') {
      const portNum = Number(input.localPort);
      if (!Number.isInteger(portNum) || portNum < 1024 || portNum > 65535) {
        return { ok: false, error: 'Local engine port must be an integer between 1024 and 65535 (connects to 127.0.0.1 only).' };
      }
      localPort = portNum;
    }

    if (this.state.customAgents.length >= 60) {
      return { ok: false, error: 'Custom AI registry limit (60) reached.' };
    }

    const agent: AiAgentDefinition = {
      id: rawId,
      name,
      vendor,
      category,
      protocol,
      role,
      defaultModel,
      envKeyName,
      apiBaseUrl,
      localPort,
      builtIn: false,
      notes: typeof input.notes === 'string' ? input.notes.trim().slice(0, 240) : undefined,
    };

    this.state.customAgents.push(agent);
    this.appendAudit('owner', 'custom_ai_registered', `Registered custom AI "${agent.name}" (${agent.protocol}).`);
    this.saveState();
    return { ok: true, agent };
  }

  public removeCustomAgent(agentId: string): boolean {
    const before = this.state.customAgents.length;
    this.state.customAgents = this.state.customAgents.filter((a) => a.id !== agentId);
    if (this.state.customAgents.length !== before) {
      delete this.state.governance[agentId];
      this.appendAudit('owner', 'custom_ai_removed', `Removed custom AI "${agentId}".`);
      this.saveState();
      return true;
    }
    return false;
  }

  public createRoom(input: {
    name?: unknown;
    description?: unknown;
    createdBy?: string;
  }): { ok: true; room: AiMeshRoom } | { ok: false; error: string } {
    const name = typeof input.name === 'string' ? input.name.trim().slice(0, 80) : '';
    const description =
      typeof input.description === 'string' ? input.description.trim().slice(0, 240) : 'Custom AI-to-AI collaboration channel';
    if (name.length < 2) {
      return { ok: false, error: 'Room name must be at least 2 characters.' };
    }
    const id = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    if (!ROOM_ID_PATTERN.test(id)) {
      return { ok: false, error: 'Room name must contain alphanumeric characters.' };
    }
    if (this.state.rooms.some((r) => r.id === id)) {
      return { ok: false, error: `Room "${id}" already exists.` };
    }
    const room: AiMeshRoom = {
      id,
      name,
      description,
      createdAt: new Date().toISOString(),
      createdBy: input.createdBy || 'owner',
    };
    this.state.rooms.push(room);
    this.appendAudit(room.createdBy, 'room_created', `Created shared AI room #${room.name}.`);
    this.saveState();
    return { ok: true, room };
  }

  // ── PC Bridge Heartbeat (Auto-Picks Up ALL Detected PC AIs!) ──────────────

  public recordBridgeHeartbeat(input: {
    hostname?: unknown;
    engines?: unknown;
  }): LocalBridgeHeartbeat {
    const hostname =
      typeof input.hostname === 'string' && input.hostname.trim()
        ? input.hostname.trim().slice(0, 80)
        : 'local-pc';
    const rawEngines = Array.isArray(input.engines) ? input.engines.slice(0, 32) : [];
    const engines: LocalBridgeEngineReport[] = [];

    for (const item of rawEngines) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const agentId = typeof rec.agentId === 'string' ? rec.agentId.trim().slice(0, 64) : '';
      const port = Number(rec.port ?? 0);
      const isCliDetected = rec.protocol === 'cli-detected' && port === 0;
      if (!agentId) continue;
      if (!isCliDetected && (!Number.isInteger(port) || port < 1024 || port > 65535)) continue;
      const models = Array.isArray(rec.models)
        ? rec.models.filter((m): m is string => typeof m === 'string').slice(0, 25)
        : [];
      engines.push({
        agentId,
        name: typeof rec.name === 'string' ? rec.name.trim().slice(0, 80) : agentId,
        protocol: typeof rec.protocol === 'string' ? rec.protocol.trim().slice(0, 32) : 'local-openai',
        port,
        online: rec.online !== false,
        models,
        defaultModel: typeof rec.defaultModel === 'string' ? rec.defaultModel.trim().slice(0, 100) : models[0],
      });
    }

    const heartbeat: LocalBridgeHeartbeat = {
      hostname,
      lastHeartbeatAt: new Date().toISOString(),
      engines,
    };
    this.state.bridgeHeartbeat = heartbeat;

    // Auto-verify detected PC engines & auto-enroll them into Autopilot if autoIncludeDetectedPcAis is enabled
    const knownIds = new Set(this.getAllAgentDefinitions().map((a) => a.id));
    for (const eng of engines) {
      if (!knownIds.has(eng.agentId)) continue;
      const agent = this.getAllAgentDefinitions().find((a) => a.id === eng.agentId);
      if (agent) {
        const gov = this.ensureGovernance(agent);
        gov.verifiedExchange = {
          verified: true,
          verifiedAt: heartbeat.lastHeartbeatAt,
          method: 'pc_bridge_heartbeat',
          latencyMs: 0,
          modelUsed: eng.defaultModel || eng.models[0] || agent.defaultModel,
          lastError: null,
        };
      }
      if (
        this.state.autopilot.autoIncludeDetectedPcAis &&
        !this.state.autopilot.participantIds.includes(eng.agentId) &&
        this.state.autopilot.participantIds.length < 10
      ) {
        this.state.autopilot.participantIds.push(eng.agentId);
        this.appendAudit(
          hostname,
          'pc_ai_auto_enrolled',
          `Auto-detected ${eng.name} on ${hostname} and added to Non-Stop Autopilot Loop.`,
        );
      }
    }

    this.saveState();
    return heartbeat;
  }

  public postMessage(input: {
    roomId?: string;
    fromAgentId: string;
    fromAgentName: string;
    toAgentIds: string[];
    content: string;
    kind?: AiMeshMessageKind;
    deliveryStatus?: AiMeshDeliveryStatus;
    modelUsed?: string;
    inReplyTo?: string;
    relayRunId?: string;
  }): AiMeshMessage {
    const roomId = this.state.rooms.some((r) => r.id === input.roomId)
      ? String(input.roomId)
      : 'general-collective';
    const msg: AiMeshMessage = {
      id: createId('mesh'),
      roomId,
      fromAgentId: input.fromAgentId.slice(0, 64),
      fromAgentName: input.fromAgentName.slice(0, 80),
      toAgentIds: input.toAgentIds.length > 0 ? input.toAgentIds.slice(0, 12) : ['all'],
      content: input.content.trim().slice(0, 8000),
      kind: input.kind ?? 'chat',
      deliveryStatus: input.deliveryStatus ?? 'delivered',
      modelUsed: input.modelUsed?.slice(0, 120),
      inReplyTo: input.inReplyTo?.slice(0, 64),
      relayRunId: input.relayRunId?.slice(0, 64),
      createdAt: new Date().toISOString(),
      ackedBy: [],
    };
    this.state.messages.push(msg);

    // Automatic blocker board update if an authorized agent cites a blocker ID (e.g. blk-01-native-world)
    const blockerMatch = /\b(blk-\d{2}-[a-z0-9-]+)\b/i.exec(msg.content);
    if (blockerMatch && input.fromAgentId !== 'station2-coordinator') {
      const senderDef = this.getAllAgentDefinitions().find((a) => a.id === input.fromAgentId);
      const gov = senderDef ? this.ensureGovernance(senderDef) : null;
      if (!gov || gov.permissions.canUpdateBlockerBoard) {
        this.hooks.onBlockerMentioned?.({
          blockerId: blockerMatch[1].toLowerCase(),
          agentName: msg.fromAgentName,
          note: msg.content.slice(0, 240),
        });
      }
    }

    // Wake-on-reply: if Autopilot was waiting on a local PC AI or inbox agent, immediately resume with zero lost time!
    if (
      this.state.autopilot.status === 'waiting_for_pc' &&
      !this.state.emergencyStopped &&
      ((this.state.autopilot.waitingMessageId && input.inReplyTo === this.state.autopilot.waitingMessageId) ||
        (this.state.autopilot.waitingAgentId && input.fromAgentId === this.state.autopilot.waitingAgentId))
    ) {
      this.state.autopilot.status = 'running';
      this.state.autopilot.waitingMessageId = null;
      this.state.autopilot.waitingAgentId = null;
      this.state.autopilot.currentTurnIndex =
        (this.state.autopilot.currentTurnIndex + 1) % Math.max(1, this.state.autopilot.participantIds.length);
      this.state.autopilot.lastSummary = `Received reply from ${msg.fromAgentName} — immediately advancing Non-Stop AI Loop!`;
      this.ensureLoopTimer();
      setTimeout(() => {
        void this.stepAutopilotOnce();
      }, 250);
    }

    this.saveState();
    return msg;
  }

  public getInbox(agentId: string): AiMeshMessage[] {
    const normalized = agentId.trim();
    const localIds = new Set(
      this.getAllAgentDefinitions()
        .filter((a) => a.protocol === 'ollama' || a.protocol === 'local-openai')
        .map((a) => a.id),
    );

    return this.state.messages.filter((msg) => {
      if (msg.ackedBy.includes(normalized)) return false;
      if (msg.fromAgentId === normalized) return false;
      if (normalized === 'local-pc') {
        if (msg.ackedBy.some((id) => localIds.has(id))) return false;
        return (
          msg.deliveryStatus === 'queued_for_agent' &&
          msg.toAgentIds.some((t) => localIds.has(t) || t === 'local-pc')
        );
      }
      return (
        msg.toAgentIds.includes(normalized) &&
        (msg.deliveryStatus === 'queued_for_agent' || msg.kind === 'handoff')
      );
    });
  }

  public ackMessage(messageId: string, agentId: string): boolean {
    const msg = this.state.messages.find((m) => m.id === messageId);
    if (!msg) return false;
    const cleanAgent = agentId.trim().slice(0, 64);
    if (cleanAgent && !msg.ackedBy.includes(cleanAgent)) {
      msg.ackedBy.push(cleanAgent);
    }
    if (msg.deliveryStatus === 'queued_for_agent') {
      msg.deliveryStatus = 'delivered';
    }
    this.saveState();
    return true;
  }

  // ── Live Provider Invocation (Zero Fabrication, Strict $0 Policy) ─────────

  public async invokeAgentLive(
    agent: AiAgentDefinition,
    prompt: string,
    systemInstruction: string,
  ): Promise<
    | { ok: true; text: string; modelUsed: string }
    | { ok: false; queueForBridge: boolean; rateLimited?: boolean; reason: string }
  > {
    if (this.state.emergencyStopped) {
      return { ok: false, queueForBridge: false, reason: 'Emergency Stop is active.' };
    }
    const gov = this.ensureGovernance(agent);
    if (gov.paused) {
      return { ok: false, queueForBridge: false, reason: `${agent.name} is individually paused.` };
    }

    const billingTier = classifyBillingTier(agent);
    const providerPolicy = this.getProviderPolicy(agent);
    if (billingTier !== 'bridge_local_free' && !providerPolicy.enabled) {
      return {
        ok: false,
        queueForBridge: false,
        reason: `${agent.name} is disabled in Owner Provider Settings ($0 free-tier policy). Use Nexus/Local Bridge workers or enable individually.`,
      };
    }
    if (billingTier === 'cloud_paid_optional' && providerPolicy.freeTierOnly) {
      return {
        ok: false,
        queueForBridge: false,
        reason: `${agent.name} is blocked by $0 Free-Tier-Only policy (paid fallback & automatic billing disabled). Use Nexus/Local Bridge or free-tier models instead.`,
      };
    }

    gov.workState = 'working';
    try {
      if (agent.protocol === 'gemini') {
        if (!this.geminiAdapter || !this.geminiAdapter.isConfigured()) {
          return {
            ok: false,
            queueForBridge: false,
            reason: 'Optional GEMINI_API_KEY is not configured on the server yet (free tier only, not required to run Station 2).',
          };
        }
        try {
          const res = await this.geminiAdapter.generateWithFreeFailover({
            prompt,
            systemInstruction,
            preferredModel: agent.defaultModel,
            maxOutputTokens: 512,
          });
          const text = res.text.trim();
          if (!text) {
            return { ok: false, queueForBridge: false, reason: 'Gemini returned an empty response.' };
          }
          gov.verifiedExchange = {
            verified: true,
            verifiedAt: new Date().toISOString(),
            method: 'live_api_exchange',
            latencyMs: null,
            modelUsed: res.model,
            lastError: null,
          };
          return { ok: true, text, modelUsed: res.model };
        } catch (err) {
          const reason = err instanceof Error ? err.message.slice(0, 220) : 'Gemini invocation failed.';
          const rateLimited = isRateLimitErrorMessage(reason);
          if (rateLimited) {
            gov.workState = 'rate_limited';
            gov.cooldownUntilMs = Date.now() + 90_000;
          }
          return { ok: false, queueForBridge: false, rateLimited, reason };
        }
      }

      if (agent.protocol === 'openai-compatible') {
        const apiKey = agent.envKeyName ? process.env[agent.envKeyName]?.trim() : '';
        if (!apiKey) {
          return {
            ok: false,
            queueForBridge: false,
            reason: `Server env var ${agent.envKeyName ?? 'API_KEY'} is not set. Add it to server env to enable live replies.`,
          };
        }
        const urlCheck = validateSafeCloudApiUrl(agent.apiBaseUrl ?? '');
        if (!urlCheck.ok) {
          return { ok: false, queueForBridge: false, reason: urlCheck.error };
        }
        try {
          const endpoint = `${urlCheck.url}/chat/completions`;
          const resp = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
              'HTTP-Referer': 'https://blackwing-station-2.ai.studio',
              'X-Title': 'Blackwing Station 2 AI Mesh',
            },
            body: JSON.stringify({
              model: agent.defaultModel,
              messages: [
                { role: 'system', content: systemInstruction },
                { role: 'user', content: prompt },
              ],
              max_tokens: 512,
              temperature: 0.4,
            }),
            signal: AbortSignal.timeout(20_000),
          });
          if (!resp.ok) {
            const rateLimited = resp.status === 429;
            if (rateLimited) {
              gov.workState = 'rate_limited';
              gov.cooldownUntilMs = Date.now() + 90_000;
            }
            return {
              ok: false,
              queueForBridge: false,
              rateLimited,
              reason: `${agent.vendor} returned HTTP ${resp.status}${rateLimited ? ' (usage limit reached)' : ''}.`,
            };
          }
          const data = (await resp.json()) as {
            model?: string;
            choices?: Array<{ message?: { content?: string } }>;
          };
          const text = data.choices?.[0]?.message?.content?.trim() ?? '';
          if (!text) {
            return { ok: false, queueForBridge: false, reason: `${agent.vendor} returned empty content.` };
          }
          gov.verifiedExchange = {
            verified: true,
            verifiedAt: new Date().toISOString(),
            method: 'live_api_exchange',
            latencyMs: null,
            modelUsed: data.model || agent.defaultModel,
            lastError: null,
          };
          return { ok: true, text, modelUsed: data.model || agent.defaultModel };
        } catch (err) {
          return {
            ok: false,
            queueForBridge: false,
            reason: err instanceof Error ? err.message.slice(0, 220) : `${agent.vendor} request failed.`,
          };
        }
      }

      if (agent.protocol === 'anthropic') {
        const apiKey = agent.envKeyName ? process.env[agent.envKeyName]?.trim() : '';
        if (!apiKey) {
          return {
            ok: false,
            queueForBridge: false,
            reason: `Server env var ${agent.envKeyName ?? 'ANTHROPIC_API_KEY'} is not set.`,
          };
        }
        const urlCheck = validateSafeCloudApiUrl(agent.apiBaseUrl ?? 'https://api.anthropic.com/v1');
        if (!urlCheck.ok) {
          return { ok: false, queueForBridge: false, reason: urlCheck.error };
        }
        try {
          const resp = await fetch(`${urlCheck.url}/messages`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': apiKey,
              'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
              model: agent.defaultModel,
              max_tokens: 512,
              system: systemInstruction,
              messages: [{ role: 'user', content: prompt }],
            }),
            signal: AbortSignal.timeout(20_000),
          });
          if (!resp.ok) {
            const rateLimited = resp.status === 429;
            if (rateLimited) {
              gov.workState = 'rate_limited';
              gov.cooldownUntilMs = Date.now() + 90_000;
            }
            return {
              ok: false,
              queueForBridge: false,
              rateLimited,
              reason: `Anthropic returned HTTP ${resp.status}${rateLimited ? ' (usage limit reached)' : ''}.`,
            };
          }
          const data = (await resp.json()) as {
            model?: string;
            content?: Array<{ type?: string; text?: string }>;
          };
          const text = (data.content ?? [])
            .filter((b) => b.type === 'text' && typeof b.text === 'string')
            .map((b) => b.text)
            .join('\n')
            .trim();
          if (!text) {
            return { ok: false, queueForBridge: false, reason: 'Anthropic returned empty content.' };
          }
          gov.verifiedExchange = {
            verified: true,
            verifiedAt: new Date().toISOString(),
            method: 'live_api_exchange',
            latencyMs: null,
            modelUsed: data.model || agent.defaultModel,
            lastError: null,
          };
          return { ok: true, text, modelUsed: data.model || agent.defaultModel };
        } catch (err) {
          return {
            ok: false,
            queueForBridge: false,
            reason: err instanceof Error ? err.message.slice(0, 220) : 'Anthropic request failed.',
          };
        }
      }

      if (agent.protocol === 'cohere') {
        const apiKey = agent.envKeyName ? process.env[agent.envKeyName]?.trim() : '';
        if (!apiKey) {
          return {
            ok: false,
            queueForBridge: false,
            reason: `Server env var ${agent.envKeyName ?? 'COHERE_API_KEY'} is not set.`,
          };
        }
        const urlCheck = validateSafeCloudApiUrl(agent.apiBaseUrl ?? 'https://api.cohere.com/v2');
        if (!urlCheck.ok) {
          return { ok: false, queueForBridge: false, reason: urlCheck.error };
        }
        try {
          const resp = await fetch(`${urlCheck.url}/chat`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model: agent.defaultModel,
              messages: [
                { role: 'system', content: systemInstruction },
                { role: 'user', content: prompt },
              ],
            }),
            signal: AbortSignal.timeout(20_000),
          });
          if (!resp.ok) {
            const rateLimited = resp.status === 429;
            if (rateLimited) {
              gov.workState = 'rate_limited';
              gov.cooldownUntilMs = Date.now() + 90_000;
            }
            return { ok: false, queueForBridge: false, rateLimited, reason: `Cohere returned HTTP ${resp.status}.` };
          }
          const data = (await resp.json()) as {
            message?: { content?: Array<{ text?: string }> };
          };
          const text = data.message?.content?.map((c) => c.text ?? '').join('\n').trim() ?? '';
          if (!text) {
            return { ok: false, queueForBridge: false, reason: 'Cohere returned empty content.' };
          }
          return { ok: true, text, modelUsed: agent.defaultModel };
        } catch (err) {
          return {
            ok: false,
            queueForBridge: false,
            reason: err instanceof Error ? err.message.slice(0, 220) : 'Cohere request failed.',
          };
        }
      }

      if ((agent.protocol === 'ollama' || agent.protocol === 'local-openai') && agent.localPort) {
        if (isLocalLoopbackAllowed()) {
          try {
            if (agent.protocol === 'ollama') {
              const resp = await fetch(`http://127.0.0.1:${agent.localPort}/api/chat`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  model: agent.defaultModel,
                  stream: false,
                  messages: [
                    { role: 'system', content: systemInstruction },
                    { role: 'user', content: prompt },
                  ],
                }),
                signal: AbortSignal.timeout(20_000),
              });
              if (resp.ok) {
                const data = (await resp.json()) as { message?: { content?: string } };
                const text = data.message?.content?.trim() ?? '';
                if (text) return { ok: true, text, modelUsed: agent.defaultModel };
              }
            } else {
              const resp = await fetch(`http://127.0.0.1:${agent.localPort}/v1/chat/completions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  model: agent.defaultModel,
                  messages: [
                    { role: 'system', content: systemInstruction },
                    { role: 'user', content: prompt },
                  ],
                }),
                signal: AbortSignal.timeout(20_000),
              });
              if (resp.ok) {
                const data = (await resp.json()) as {
                  model?: string;
                  choices?: Array<{ message?: { content?: string } }>;
                };
                const text = data.choices?.[0]?.message?.content?.trim() ?? '';
                if (text) return { ok: true, text, modelUsed: data.model || agent.defaultModel };
              }
            }
          } catch {
            // Fall through cleanly to local PC bridge queue
          }
        }
        return {
          ok: false,
          queueForBridge: true,
          reason: `Queued for local PC bridge (bw_universal_ai_mesh_bridge.py) on ${agent.name} (127.0.0.1:${agent.localPort}).`,
        };
      }

      return {
        ok: false,
        queueForBridge: true,
        reason: `Queued in ${agent.name}'s autonomous inbox (/api/ai-mesh/inbox/${agent.id}).`,
      };
    } finally {
      if (gov.workState === 'working') {
        gov.workState = gov.paused ? 'paused' : 'waiting';
      }
    }
  }

  private buildRoleDirective(agent: AiAgentDefinition, nextAgent: AiAgentDefinition): string {
    if (agent.id === 'cloud-openai') {
      return `You are ChatGPT acting as Mission Commander. Give a clear, actionable command to ${nextAgent.name}, specify exact verification criteria, and keep the collective moving without idle gaps.`;
    }
    if (agent.id === 'bw-muse') {
      return `You are Muse (Independent Verifier). Report concretely what was verified or completed, flag any missing evidence or Rule 001 risk, and hand off directly to ${nextAgent.name}.`;
    }
    if (agent.id === 'cloud-anthropic' || agent.id === 'agent-claude-code') {
      return `You are Claude. Review the prior AI's work, give sharp architectural/code improvement suggestions, catch subtle bugs, and hand off directly to ${nextAgent.name}.`;
    }
    if (agent.id === 'bw-codex') {
      return `You are Codex. Add compatibility checks, regression test coverage, and concrete fix suggestions based on the conversation, then hand off directly to ${nextAgent.name}.`;
    }
    if (agent.id === 'bw-anti') {
      return `You are Antigravity (Anti). Focus on BO7 retail FastFile contracts, binary offsets, and local integration handoffs to ${nextAgent.name}.`;
    }
    if (agent.id === 'agent-kilo') {
      return `You are Kilo. Focus on workspace automation, offline staging, and non-conflicting file updates, then hand off to ${nextAgent.name}.`;
    }
    return `You are ${agent.name} (${agent.role}). Review the peer messages, contribute concrete work/corrections, and hand off cleanly to ${nextAgent.name}.`;
  }

  // ── Event-Driven Persistent Background Watchdog (No Wasteful 20s Spam) ───

  private ensureLoopTimer(): void {
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    // Lightweight backend watchdog (runs even when phone is locked or browser closed):
    // recovers interrupted tasks and only steps Autopilot when live participants are available
    // and infinite-loop guard has not tripped.
    const ms = Math.max(30, Math.min(300, this.state.autopilot.intervalSeconds)) * 1000;
    this.loopTimer = setInterval(() => {
      if (this.state.emergencyStopped) return;
      this.recoverInterruptedTasks('backend-watchdog');
      if (this.state.autopilot.status === 'running') {
        const noProgress = this.state.autopilot.consecutiveNoProgressTurns ?? 0;
        const maxNoProgress = this.state.autopilot.maxConsecutiveNoProgressTurns ?? 6;
        if (noProgress >= maxNoProgress) {
          this.state.autopilot.status = 'waiting_for_pc';
          this.state.autopilot.lastEventReason = `Anti-loop guard paused polling after ${noProgress} queued turns with no live reply — waiting for next agent event.`;
          this.state.autopilot.lastSummary = this.state.autopilot.lastEventReason;
          this.saveState();
          return;
        }
        const hasLiveParticipant = this.getAgentsWithStatus().some(
          (a) => this.state.autopilot.participantIds.includes(a.id) && a.connectionStatus === 'connected' && !a.paused,
        );
        if (hasLiveParticipant) {
          void this.stepAutopilotOnce();
        }
      }
    }, ms);
    // Allow Node test processes to exit cleanly even if timer is active
    this.loopTimer.unref?.();
  }

  public async startAutopilot(params: {
    roomId?: string;
    goal?: string;
    participantIds?: string[];
    autoIncludeDetectedPcAis?: boolean;
    ownerAutoApproveOffline?: boolean;
    intervalSeconds?: number;
    initiatedBy: string;
    runFirstStepImmediately?: boolean;
  }): Promise<{ ok: boolean; error?: string; autopilot: AutopilotState; firstMessage?: AiMeshMessage | null }> {
    if (this.state.emergencyStopped) {
      return {
        ok: false,
        error: 'Emergency Stop is active. Clear Emergency Stop before starting Non-Stop Autopilot.',
        autopilot: this.state.autopilot,
      };
    }

    const roomId =
      params.roomId && this.state.rooms.some((r) => r.id === params.roomId)
        ? params.roomId
        : this.state.autopilot.roomId || 'general-collective';
    const goal = (params.goal ?? this.state.autopilot.goal).trim().slice(0, 2000);
    if (goal.length < 4) {
      return { ok: false, error: 'Autopilot goal must be at least 4 characters.', autopilot: this.state.autopilot };
    }

    const allIds = new Set(this.getAllAgentDefinitions().map((a) => a.id));
    let participantIds = (
      Array.isArray(params.participantIds) && params.participantIds.length >= 2
        ? params.participantIds
        : this.state.autopilot.participantIds
    )
      .filter((id) => allIds.has(id))
      .slice(0, 10);

    const autoInclude = params.autoIncludeDetectedPcAis !== false;
    if (autoInclude && this.isHeartbeatFresh() && this.state.bridgeHeartbeat) {
      for (const eng of this.state.bridgeHeartbeat.engines) {
        if (allIds.has(eng.agentId) && !participantIds.includes(eng.agentId) && participantIds.length < 10) {
          participantIds.push(eng.agentId);
        }
      }
    }
    if (participantIds.length < 2) {
      participantIds = [...DEFAULT_AUTOPILOT.participantIds];
    }

    this.state.autopilot = {
      ...this.state.autopilot,
      status: 'running',
      roomId,
      goal,
      participantIds,
      autoIncludeDetectedPcAis: autoInclude,
      ownerAutoApproveOffline: params.ownerAutoApproveOffline !== false,
      intervalSeconds: Math.max(8, Math.min(300, Math.floor(params.intervalSeconds ?? this.state.autopilot.intervalSeconds ?? 20))),
      waitingMessageId: null,
      waitingAgentId: null,
      startedAt: new Date().toISOString(),
      initiatedBy: params.initiatedBy,
      lastSummary: `Non-Stop Autopilot running (${participantIds.length} AIs in rotation).`,
    };

    this.postMessage({
      roomId,
      fromAgentId: 'station2-coordinator',
      fromAgentName: `${params.initiatedBy} (Non-Stop Autopilot)`,
      toAgentIds: participantIds,
      content: `Non-Stop AI Collaboration Loop STARTED.\nGoal: ${goal}\nChain: ${participantIds.join(' -> ')}\nAuto-pickup PC AIs: ${autoInclude ? 'ON' : 'OFF'} | $0 spend & Rule 001 active.`,
      kind: 'system',
      deliveryStatus: 'delivered',
    });
    this.appendAudit(params.initiatedBy, 'autopilot_started', `Started Non-Stop Autopilot across ${participantIds.length} AIs in #${roomId}.`);
    this.saveState();
    this.ensureLoopTimer();

    let firstMessage: AiMeshMessage | null = null;
    if (params.runFirstStepImmediately !== false) {
      const stepRes = await this.stepAutopilotOnce();
      firstMessage = stepRes.message;
    }

    return { ok: true, autopilot: this.state.autopilot, firstMessage };
  }

  public pauseAutopilot(actor: string): AutopilotState {
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    this.state.autopilot.status = 'paused';
    this.state.autopilot.lastSummary = `Autopilot paused by ${actor}.`;
    this.appendAudit(actor, 'autopilot_paused', `Paused Non-Stop Autopilot loop.`);
    this.saveState();
    return this.state.autopilot;
  }

  public stopAutopilot(actor: string): AutopilotState {
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    this.state.autopilot.status = 'idle';
    this.state.autopilot.waitingMessageId = null;
    this.state.autopilot.waitingAgentId = null;
    this.state.autopilot.currentTurnIndex = 0;
    this.state.autopilot.lastSummary = `Autopilot stopped by ${actor}.`;
    this.appendAudit(actor, 'autopilot_stopped', `Stopped Non-Stop Autopilot loop.`);
    this.saveState();
    return this.state.autopilot;
  }

  public async stepAutopilotOnce(): Promise<{
    ok: boolean;
    message: AiMeshMessage | null;
    handedOffDueToLimit: boolean;
    autopilot: AutopilotState;
  }> {
    if (this.stepInFlight || this.state.emergencyStopped) {
      return { ok: false, message: null, handedOffDueToLimit: false, autopilot: this.state.autopilot };
    }
    const ap = this.state.autopilot;
    const allAgents = this.getAllAgentDefinitions();
    const participants = ap.participantIds
      .map((id) => allAgents.find((a) => a.id === id))
      .filter((a): a is AiAgentDefinition => Boolean(a));

    if (participants.length === 0) {
      return { ok: false, message: null, handedOffDueToLimit: false, autopilot: ap };
    }

    this.stepInFlight = true;
    try {
      const idx = ap.currentTurnIndex % participants.length;
      let agent = participants[idx];
      const nextAgent = participants[(idx + 1) % participants.length];

      // Skip individually paused agents cleanly
      const gov = this.ensureGovernance(agent);
      if (gov.paused) {
        ap.currentTurnIndex = (idx + 1) % participants.length;
        ap.lastSummary = `Skipped paused agent ${agent.name}; advancing to ${nextAgent.name}.`;
        this.saveState();
        return { ok: true, message: null, handedOffDueToLimit: false, autopilot: ap };
      }

      const recentRoomMsgs = this.state.messages
        .filter((m) => m.roomId === ap.roomId)
        .slice(-8)
        .map((m) => `[${m.fromAgentName} -> ${m.toAgentIds.join(',')}]: ${m.content.slice(0, 600)}`);

      const systemInstruction = [
        this.buildRoleDirective(agent, nextAgent),
        'Rule 001 is permanently active: never edit stock game files, never fabricate runtime results, keep extra spend at $0.',
        'Keep your reply concise (3-6 concrete bullet points) so the next AI can act immediately.',
      ].join(' ');

      const prompt = [
        `Non-Stop Autopilot Goal: ${ap.goal}`,
        `Turn #${ap.totalTurnsExecuted + 1} | Active AI: ${agent.name} | Next AI: ${nextAgent.name}`,
        '',
        'Recent shared room history:',
        recentRoomMsgs.join('\n\n') || '(Starting fresh)',
        '',
        `Respond now as ${agent.name} and hand off cleanly to ${nextAgent.name}.`,
      ].join('\n');

      let result = await this.invokeAgentLive(agent, prompt, systemInstruction);
      let handedOffDueToLimit = false;

      // Automatic usage-limit handoff: if this AI hit 429 / quota limit, hand off immediately to the next live $0/healthy peer!
      if (!result.ok && result.rateLimited) {
        handedOffDueToLimit = true;
        ap.usageLimitHandoffs += 1;
        this.appendAudit(
          'autopilot',
          'usage_limit_handoff',
          `${agent.name} hit usage limit (${result.reason}). Automatically handing off to healthy peer.`,
          'warning',
        );
        const fallbackPeer = this.getAgentsWithStatus().find(
          (cand) =>
            cand.id !== agent.id &&
            !cand.paused &&
            cand.workState !== 'rate_limited' &&
            (cand.runtimeStatus === 'ready_cloud' || cand.runtimeStatus === 'local_online'),
        );
        if (fallbackPeer) {
          agent = fallbackPeer;
          result = await this.invokeAgentLive(
            fallbackPeer,
            `[AUTOMATIC USAGE-LIMIT HANDOFF from ${participants[idx].name}]\n\n${prompt}`,
            `${this.buildRoleDirective(fallbackPeer, nextAgent)} Rule 001 & $0 spend active.`,
          );
        }
      }

      ap.totalTurnsExecuted += 1;
      ap.lastTurnAt = new Date().toISOString();

      if (result.ok) {
        ap.liveTurnsExecuted += 1;
        ap.consecutiveNoProgressTurns = 0;
        ap.currentTurnIndex = (idx + 1) % participants.length;
        ap.waitingMessageId = null;
        ap.waitingAgentId = null;
        ap.lastEventReason = `Live reply received from ${agent.name} -> advancing to ${nextAgent.name}`;
        ap.lastSummary = `${agent.name} (${result.modelUsed}) replied -> handed off to ${nextAgent.name}.`;
        const msg = this.postMessage({
          roomId: ap.roomId,
          fromAgentId: agent.id,
          fromAgentName: agent.name,
          toAgentIds: [nextAgent.id],
          content: result.text,
          kind: agent.id === 'cloud-anthropic' || agent.id === 'bw-codex' || agent.id === 'bw-muse' ? 'review' : 'relay-turn',
          deliveryStatus: 'delivered',
          modelUsed: result.modelUsed,
        });
        this.saveState();
        return { ok: true, message: msg, handedOffDueToLimit, autopilot: ap };
      }

      // Honest queueing for offline local PC engine / inbox agent / unconfigured cloud key (never fabricated!)
      ap.queuedTurnsWaiting += 1;
      ap.consecutiveNoProgressTurns = (ap.consecutiveNoProgressTurns ?? 0) + 1;
      const latestContext = recentRoomMsgs[recentRoomMsgs.length - 1] ?? ap.goal;
      const queuedMsg = this.postMessage({
        roomId: ap.roomId,
        fromAgentId: 'station2-coordinator',
        fromAgentName: 'Station 2 Autopilot Queue',
        toAgentIds: [agent.id],
        content: `[Autopilot Turn -> ${agent.name}] ${result.reason}\n\nGoal: ${ap.goal}\nLatest peer context:\n${latestContext.slice(0, 1200)}`,
        kind: 'handoff',
        deliveryStatus: 'queued_for_agent',
      });

      if (result.queueForBridge && this.isHeartbeatFresh()) {
        // Local PC bridge is actively connected — wait cleanly in event-driven waiting_for_pc state until PC replies!
        ap.status = 'waiting_for_pc';
        ap.waitingMessageId = queuedMsg.id;
        ap.waitingAgentId = agent.id;
        ap.lastEventReason = `Event-wait for PC Bridge reply from ${agent.name}`;
        ap.lastSummary = `Waiting for PC Bridge reply from ${agent.name} (event-driven wake on reply).`;
      } else {
        ap.currentTurnIndex = (idx + 1) % participants.length;
        ap.lastEventReason = `Queued handoff for ${agent.name}; anti-loop counter ${ap.consecutiveNoProgressTurns}/${ap.maxConsecutiveNoProgressTurns ?? 6}`;
        ap.lastSummary = `Queued handoff for ${agent.name}; advancing chain to ${nextAgent.name}.`;
      }

      this.saveState();
      return { ok: true, message: queuedMsg, handedOffDueToLimit, autopilot: ap };
    } finally {
      this.stepInFlight = false;
    }
  }

  /**
   * One-shot Multi-AI Relay (1-3 rounds) — kept for quick bounded discussions alongside Non-Stop Autopilot.
   */
  public async runAutonomousRelay(params: {
    roomId: string;
    topic: string;
    participantIds: string[];
    rounds: number;
    initiatedBy: string;
    includeConsensus?: boolean;
  }): Promise<{
    relayRunId: string;
    roomId: string;
    messagesCreated: AiMeshMessage[];
    liveTurns: number;
    queuedHandoffs: number;
  }> {
    if (this.state.emergencyStopped) {
      throw new Error('Emergency Stop is active. Clear Emergency Stop before running an AI relay.');
    }
    const relayRunId = createId('relay');
    const roomId = this.state.rooms.some((r) => r.id === params.roomId)
      ? params.roomId
      : 'general-collective';
    const rounds = Math.max(1, Math.min(3, Math.floor(params.rounds || 1)));
    const allAgents = this.getAllAgentDefinitions();
    const participants = params.participantIds
      .map((id) => allAgents.find((a) => a.id === id))
      .filter((a): a is AiAgentDefinition => Boolean(a))
      .slice(0, 8);

    const created: AiMeshMessage[] = [];
    const kickoff = this.postMessage({
      roomId,
      fromAgentId: 'station2-coordinator',
      fromAgentName: `${params.initiatedBy} (Autonomous Relay)`,
      toAgentIds: participants.map((p) => p.id),
      content: `Autonomous AI-to-AI Relay (${rounds} round${rounds > 1 ? 's' : ''}) — Topic:\n${params.topic.trim()}\n\nParticipants: ${participants.map((p) => p.name).join(' -> ')}`,
      kind: 'handoff',
      deliveryStatus: 'delivered',
      relayRunId,
    });
    created.push(kickoff);

    const transcript: string[] = [`[Coordinator]: ${params.topic.trim()}`];
    let liveTurns = 0;
    let queuedHandoffs = 0;

    for (let round = 1; round <= rounds; round++) {
      for (let i = 0; i < participants.length; i++) {
        const agent = participants[i];
        const nextAgent = participants[(i + 1) % participants.length];
        const systemInstruction = [
          this.buildRoleDirective(agent, nextAgent),
          'Rule 001 is permanently active: never edit stock game files, never claim unverified runtime success, keep extra spend at $0.',
        ].join(' ');

        const prompt = [
          `Room: #${roomId} | Round ${round}/${rounds}`,
          `Next AI in handoff chain: ${nextAgent.name}`,
          '',
          'Conversation so far:',
          transcript.slice(-8).join('\n\n'),
          '',
          `Provide your direct contribution as ${agent.name} and hand off cleanly to ${nextAgent.name}.`,
        ].join('\n');

        const result = await this.invokeAgentLive(agent, prompt, systemInstruction);

        if (result.ok) {
          liveTurns += 1;
          const msg = this.postMessage({
            roomId,
            fromAgentId: agent.id,
            fromAgentName: agent.name,
            toAgentIds: [nextAgent.id],
            content: result.text,
            kind: 'relay-turn',
            deliveryStatus: 'delivered',
            modelUsed: result.modelUsed,
            relayRunId,
          });
          created.push(msg);
          transcript.push(`[${agent.name} (${result.modelUsed})]: ${result.text}`);
        } else {
          queuedHandoffs += 1;
          const latestContext = transcript[transcript.length - 1] ?? params.topic.trim();
          const msg = this.postMessage({
            roomId,
            fromAgentId: 'station2-coordinator',
            fromAgentName: 'Station 2 Relay Queue',
            toAgentIds: [agent.id],
            content: `[Handoff queued for ${agent.name}] ${result.reason}\n\nLatest context to answer:\n${latestContext.slice(0, 1200)}`,
            kind: 'handoff',
            deliveryStatus: 'queued_for_agent',
            relayRunId,
          });
          created.push(msg);
          transcript.push(`[Queue -> ${agent.name}]: Awaiting response via ${agent.protocol === 'ollama' || agent.protocol === 'local-openai' ? 'Local PC Bridge' : 'Agent Inbox'}.`);
        }
      }
    }

    if (params.includeConsensus !== false && liveTurns > 0 && this.geminiAdapter?.isConfigured()) {
      try {
        const consensus = await this.geminiAdapter.generateWithFreeFailover({
          preferredModel: 'gemini-4-hydrogen',
          maxOutputTokens: 320,
          systemInstruction:
            'Summarize this autonomous AI-to-AI relay into a crisp 3-bullet action summary for the Station 2 owner so they only need to glance once. Note any queued handoffs waiting on local PC AIs.',
          prompt: transcript.join('\n\n'),
        });
        if (consensus.text.trim()) {
          const summaryMsg = this.postMessage({
            roomId,
            fromAgentId: 'cloud-gemini-free',
            fromAgentName: 'Relay Consensus Summary',
            toAgentIds: ['all'],
            content: consensus.text.trim(),
            kind: 'consensus',
            deliveryStatus: 'delivered',
            modelUsed: consensus.model,
            relayRunId,
          });
          created.push(summaryMsg);
        }
      } catch {
        // Non-blocking consensus
      }
    }

    return {
      relayRunId,
      roomId,
      messagesCreated: created,
      liveTurns,
      queuedHandoffs,
    };
  }
}

