import { FPS_BASELINE, TEAM_ASSIGNMENTS } from '../data/blackwingData.ts';
import { BLACKWING_RULE_ROWS, NAVMESH_DUMP_META, NAVMESH_SECTIONS } from '../data/kronosArtifacts.ts';
import type {
  BlockerItem,
  BlockerStatus,
  OptimizationLever,
  Priority,
  WorkspaceState,
} from '../types/blackwing.ts';

export interface BlockerFilters {
  priority: Priority | 'All';
  status: BlockerStatus | 'All';
  team: string;
  query: string;
}

export interface SummaryMetrics {
  totalBlockers: number;
  clearedBlockers: number;
  criticalOpen: number;
  criticalTotal: number;
  pendingCodexReviews: number;
  totalCodexReviews: number;
  pendingOperatorGates: number;
  totalOperatorGates: number;
  verifiedAgents: number;
  totalAgents: number;
  nexusVerifiedAgents: number;
  passingMapGates: number;
  totalMapGates: number;
  remainingContracts: number;
}

export interface FpsProjection {
  avgFps: number;
  onePercentLowFps: number;
  triangles: number;
  surfaces: number;
  residentZones: number;
  zoneMemoryGb: number;
  tierReached: 'Below Minimum' | 'Minimum (60+)' | 'Preferred (90-120)' | 'Stretch (144+)';
}

export function filterBlockers(blockers: BlockerItem[], filters: BlockerFilters): BlockerItem[] {
  const q = filters.query.trim().toLowerCase();
  return blockers.filter((b) => {
    if (filters.priority !== 'All' && b.priority !== filters.priority) return false;
    if (filters.status !== 'All' && b.status !== filters.status) return false;
    if (filters.team !== 'All' && b.ownerTeam !== filters.team) return false;
    if (q) {
      const hay = `${b.rank} ${b.title} ${b.heldUp} ${b.ownerTeam} ${b.summary} ${b.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function getUnlockedBlockers(blocker: BlockerItem, allBlockers: BlockerItem[]): BlockerItem[] {
  const byId = new Map(allBlockers.map((b) => [b.id, b]));
  return blocker.unlocksIds
    .map((id) => byId.get(id))
    .filter((item): item is BlockerItem => Boolean(item));
}

export function computeSummaryMetrics(state: WorkspaceState): SummaryMetrics {
  const criticalAll = state.blockers.filter((b) => b.priority === 'Critical');
  const criticalOpen = criticalAll.filter((b) => b.status !== 'Cleared').length;
  const clearedBlockers = state.blockers.filter((b) => b.status === 'Cleared').length;

  const pendingCodexReviews = state.codexReviews.filter((r) => r.status !== 'Cleared').length;
  const pendingOperatorGates = state.operatorGates.filter((g) => !g.authorized).length;

  const verifiedAgents = state.agents.filter((a) => a.authState === 'Verified').length;
  const nexusVerifiedAgents = state.agents.filter((a) => a.nexusVerified).length;

  const passingMapGates = state.mapAssetGates.filter((m) => m.newMapGatePassed).length;
  const remainingContracts = state.mapAssetGates.reduce(
    (sum, m) => sum + (m.newMapGatePassed ? 0 : m.unresolvedContracts),
    0
  );

  return {
    totalBlockers: state.blockers.length,
    clearedBlockers,
    criticalOpen,
    criticalTotal: criticalAll.length,
    pendingCodexReviews,
    totalCodexReviews: state.codexReviews.length,
    pendingOperatorGates,
    totalOperatorGates: state.operatorGates.length,
    verifiedAgents,
    totalAgents: state.agents.length,
    nexusVerifiedAgents,
    passingMapGates,
    totalMapGates: state.mapAssetGates.length,
    remainingContracts,
  };
}

export function calculateFpsProjection(levers: OptimizationLever[]): FpsProjection {
  let avgGain = 0;
  let lowGain = 0;
  let triFactor = 1;
  let surfFactor = 1;
  let zoneReduction = 0;
  let memReduction = 0;

  for (const lever of levers) {
    if (!lever.enabled || lever.intensity <= 0) continue;
    const scale = Math.max(0, Math.min(100, lever.intensity)) / 100;
    avgGain += lever.maxFpsGain * scale;
    lowGain += lever.maxLowFpsGain * scale;
    triFactor *= 1 - (lever.triangleReductionPct / 100) * scale;
    surfFactor *= 1 - (lever.surfaceReductionPct / 100) * scale;
    zoneReduction += lever.zoneReduction * scale;
    memReduction += lever.memoryReductionGb * scale;
  }

  const avgFps = Math.round((FPS_BASELINE.avgFps + avgGain) * 10) / 10;
  const onePercentLowFps = Math.round((FPS_BASELINE.onePercentLowFps + lowGain) * 10) / 10;
  const triangles = Math.max(150000, Math.round(FPS_BASELINE.customMapTriangles * triFactor));
  const surfaces = Math.max(320, Math.round(FPS_BASELINE.surfaces * surfFactor));
  const residentZones = Math.max(2, Math.round(FPS_BASELINE.residentZones - zoneReduction));
  const zoneMemoryGb = Math.max(0.6, Math.round((FPS_BASELINE.zoneMemoryGb - memReduction) * 100) / 100);

  let tierReached: FpsProjection['tierReached'] = 'Below Minimum';
  if (avgFps >= FPS_BASELINE.targets.stretch) {
    tierReached = 'Stretch (144+)';
  } else if (avgFps >= FPS_BASELINE.targets.preferredMin) {
    tierReached = 'Preferred (90-120)';
  } else if (avgFps >= FPS_BASELINE.targets.minimum) {
    tierReached = 'Minimum (60+)';
  }

  return {
    avgFps,
    onePercentLowFps,
    triangles,
    surfaces,
    residentZones,
    zoneMemoryGb,
    tierReached,
  };
}

export function computeNavmeshByteCoverage() {
  const mappedBytes = NAVMESH_SECTIONS.reduce((sum, s) => sum + s.bytes, 0);
  const pct = Math.round((mappedBytes / NAVMESH_DUMP_META.totalBytes) * 10000) / 100;
  return {
    mappedBytes,
    totalBytes: NAVMESH_DUMP_META.totalBytes,
    deltaBytes: NAVMESH_DUMP_META.totalBytes - mappedBytes,
    coveragePct: pct,
  };
}

export function generateRulesLuaSnippet(selections: Record<string, number>): string {
  const execLines = BLACKWING_RULE_ROWS.map((row) => {
    const val = selections[row.dvar] ?? 0;
    const opt = row.opts.find((o) => o.value === val) ?? row.opts[0];
    return `Engine.ExecNow("set ${row.dvar} ${val}", 0) -- ${row.label}: ${opt.label}`;
  });

  const rowsTable = BLACKWING_RULE_ROWS.map((row) => {
    const optsLua = row.opts.map((o) => `{ label = "${o.label}", value = ${o.value} }`).join(', ');
    return `  { name = "${row.label}", dvar = "${row.dvar}", desc = "${row.desc}", opts = { ${optsLua} } },`;
  });

  return [
    '-- F7 Blackwing Menu: Merged RULES Dvar Commands (safe post-load execution)',
    ...execLines,
    '',
    '-- Lua ROWS table block for blackwing_menu_post.lua',
    'local BLACKWING_RULES_ROWS = {',
    ...rowsTable,
    '}',
  ].join('\n');
}

export function generateTeamDispatchBrief(teamName: string, state: WorkspaceState): string {
  const team = TEAM_ASSIGNMENTS.find((t) => t.team === teamName);
  const relatedBlockers = state.blockers.filter((b) =>
    team ? team.blockerIds.includes(b.id) || b.ownerTeam === teamName : b.ownerTeam === teamName
  );
  const lines = [
    `# Blackwing Station 2 — Team Dispatch: ${teamName}`,
    `Priority Tonight: ${team ? team.assignment : 'Clear assigned technical blockers'}`,
    '',
    '## Active Blockers & Open Subtasks',
  ];

  for (const b of relatedBlockers) {
    lines.push(`- [#${b.rank} ${b.priority}] ${b.title} (${b.status}) — Unblocks: ${b.heldUp}`);
    for (const s of b.subtasks.filter((st) => !st.done)) {
      lines.push(`  - [ ] ${s.label}`);
    }
  }

  if (teamName === 'Codex 5') {
    lines.push('', '## Pending Independent Clearance Reviews');
    for (const r of state.codexReviews.filter((rev) => rev.status !== 'Cleared')) {
      lines.push(`- ${r.title} (${r.status}) -> Unlocks: ${r.unlocks}`);
    }
  }

  lines.push('', 'Constraint: Do not expand the 20,000-hour backlog. Focus strictly on clearing these blockers.');
  return lines.join('\n');
}

export function generateFullDispatchMarkdown(state: WorkspaceState): string {
  const metrics = computeSummaryMetrics(state);
  const fps = calculateFpsProjection(state.optimizationLevers);

  const openCritical = state.blockers.filter(
    (b) => b.priority === 'Critical' && b.status !== 'Cleared'
  );
  const pendingReviews = state.codexReviews.filter((r) => r.status !== 'Cleared');
  const pendingGates = state.operatorGates.filter((g) => !g.authorized);

  const lines = [
    '# Blackwing Station 2 — Nightly Blocker Clearance Dispatch',
    `Blockers Cleared: ${metrics.clearedBlockers}/${metrics.totalBlockers} | Critical Open: ${metrics.criticalOpen}/${metrics.criticalTotal} | Pending Codex 5 Reviews: ${metrics.pendingCodexReviews}`,
    `Compiler New-Map Gate: ${metrics.passingMapGates}/${metrics.totalMapGates} asset types (${metrics.remainingContracts} format-contract blockers remaining)`,
    `Performance Target Profile: ${fps.avgFps} avg FPS / ${fps.onePercentLowFps} 1% low (${fps.tierReached})`,
    '',
    '## Open Critical Blockers',
    ...(openCritical.length > 0
      ? openCritical.map((b) => `- #${b.rank} ${b.title} [${b.status}] (${b.ownerTeam}) — Holds up: ${b.heldUp}`)
      : ['- All Critical blockers marked Cleared.']),
    '',
    '## Codex 5 Security Clearance Queue',
    ...(pendingReviews.length > 0
      ? pendingReviews.map((r) => `- ${r.title} [${r.status}] -> Unlocks: ${r.unlocks}`)
      : ['- All Codex 5 reviews cleared.']),
    '',
    '## Personal Operator Approvals Remaining',
    ...(pendingGates.length > 0
      ? pendingGates.map((g) => `- ${g.order}. ${g.title}`)
      : ['- All 4 personal operator gates authorized.']),
    '',
    '## Tonight Team Assignments',
    ...TEAM_ASSIGNMENTS.map((t) => `- ${t.team}: ${t.assignment}`),
  ];

  return lines.join('\n');
}
