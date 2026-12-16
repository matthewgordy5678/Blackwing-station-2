import fs from 'node:fs';
import path from 'node:path';
import { createInitialWorkspaceState } from '../src/data/blackwingData.ts';
import type { WorkspaceState } from '../src/types/blackwing.ts';
import { sanitizeWorkspaceClearances } from '../compiler_tools/securityClearanceEngine.ts';

const ALLOWED_PRIORITIES = new Set(['Critical', 'High', 'Medium']);
const ALLOWED_BLOCKER_STATUSES = new Set(['Blocked', 'In Progress', 'In Review', 'Cleared']);
const ALLOWED_REVIEW_STATUSES = new Set(['Pending Review', 'Support Assigned', 'Cleared', 'Hold']);
const ALLOWED_AGENT_AUTH = new Set(['Verified', 'Auth Expired', 'Unverified']);

export interface PersistedPayload {
  updatedAt: string;
  source: 'local-store' | 'blackwing-api';
  state: WorkspaceState;
}

export function validateWorkspaceState(candidate: unknown): { ok: true; state: WorkspaceState } | { ok: false; error: string } {
  if (!candidate || typeof candidate !== 'object') {
    return { ok: false, error: 'State payload must be a JSON object.' };
  }
  const obj = candidate as Partial<WorkspaceState>;

  if (!Array.isArray(obj.blockers) || obj.blockers.length === 0 || obj.blockers.length > 100) {
    return { ok: false, error: 'blockers must be a non-empty array (max 100 items).' };
  }
  for (const b of obj.blockers) {
    if (!b || typeof b !== 'object' || typeof b.id !== 'string' || typeof b.title !== 'string') {
      return { ok: false, error: 'Invalid blocker entry.' };
    }
    if (!ALLOWED_PRIORITIES.has(b.priority) || !ALLOWED_BLOCKER_STATUSES.has(b.status)) {
      return { ok: false, error: `Invalid priority or status on blocker ${b.id}.` };
    }
    if (!Array.isArray(b.subtasks)) {
      return { ok: false, error: `Invalid subtasks on blocker ${b.id}.` };
    }
  }

  if (!Array.isArray(obj.codexReviews)) {
    return { ok: false, error: 'codexReviews must be an array.' };
  }
  for (const r of obj.codexReviews) {
    if (!r || typeof r.id !== 'string' || !ALLOWED_REVIEW_STATUSES.has(r.status)) {
      return { ok: false, error: 'Invalid codexReviews entry.' };
    }
  }

  if (!Array.isArray(obj.operatorGates)) {
    return { ok: false, error: 'operatorGates must be an array.' };
  }
  if (!Array.isArray(obj.mapAssetGates)) {
    return { ok: false, error: 'mapAssetGates must be an array.' };
  }
  if (!Array.isArray(obj.optimizationLevers)) {
    return { ok: false, error: 'optimizationLevers must be an array.' };
  }
  if (!Array.isArray(obj.agents)) {
    return { ok: false, error: 'agents must be an array.' };
  }
  for (const a of obj.agents) {
    if (!a || typeof a.id !== 'string' || !ALLOWED_AGENT_AUTH.has(a.authState)) {
      return { ok: false, error: 'Invalid agent roster entry.' };
    }
  }

  if (!Array.isArray(obj.station2Capabilities)) {
    return { ok: false, error: 'station2Capabilities must be an array.' };
  }
  if (!obj.ruleSelections || typeof obj.ruleSelections !== 'object' || Array.isArray(obj.ruleSelections)) {
    return { ok: false, error: 'ruleSelections must be a key-value map.' };
  }

  return { ok: true, state: obj as WorkspaceState };
}

export class ConfinedStateStore {
  private readonly baseDir: string;
  private readonly filePath: string;

  constructor(baseDir: string, filename = 'command-center-state.json') {
    const resolvedBase = path.resolve(baseDir);
    const resolvedFile = path.resolve(resolvedBase, filename);
    if (!resolvedFile.startsWith(resolvedBase + path.sep)) {
      throw new Error('State file path escapes confined storage directory.');
    }
    this.baseDir = resolvedBase;
    this.filePath = resolvedFile;
  }

  read(): PersistedPayload {
    try {
      if (!fs.existsSync(this.filePath)) {
        return {
          updatedAt: new Date().toISOString(),
          source: 'local-store',
          state: createInitialWorkspaceState(),
        };
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedPayload>;
      const checked = validateWorkspaceState(parsed.state);
      if (!checked.ok) {
        return {
          updatedAt: new Date().toISOString(),
          source: 'local-store',
          state: createInitialWorkspaceState(),
        };
      }
      const defaults = createInitialWorkspaceState();
      const existingAgentIds = new Set(checked.state.agents.map((a) => a.id));
      const missingAgents = defaults.agents.filter((a) => !existingAgentIds.has(a.id));
      const mergedState =
        missingAgents.length > 0
          ? { ...checked.state, agents: [...checked.state.agents, ...missingAgents] }
          : checked.state;
      const sanitized = sanitizeWorkspaceClearances(mergedState);

      return {
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        source: parsed.source === 'blackwing-api' ? 'blackwing-api' : 'local-store',
        state: sanitized.state,
      };
    } catch {
      return {
        updatedAt: new Date().toISOString(),
        source: 'local-store',
        state: sanitizeWorkspaceClearances(createInitialWorkspaceState()).state,
      };
    }
  }

  write(state: WorkspaceState, source: 'local-store' | 'blackwing-api' = 'local-store'): PersistedPayload {
    const checked = validateWorkspaceState(state);
    if (!checked.ok) {
      throw new Error(checked.error);
    }
    const sanitized = sanitizeWorkspaceClearances(checked.state);
    fs.mkdirSync(this.baseDir, { recursive: true });
    const payload: PersistedPayload = {
      updatedAt: new Date().toISOString(),
      source,
      state: sanitized.state,
    };
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
    return payload;
  }

  reset(): PersistedPayload {
    return this.write(createInitialWorkspaceState(), 'local-store');
  }
}
