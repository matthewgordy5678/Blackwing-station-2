import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialWorkspaceState } from '../data/blackwingData';
import {
  calculateFpsProjection,
  computeNavmeshByteCoverage,
  computeSummaryMetrics,
  filterBlockers,
  generateFullDispatchMarkdown,
  generateRulesLuaSnippet,
  generateTeamDispatchBrief,
  getUnlockedBlockers,
} from './triageLogic';

test('initial workspace state has exact reported baseline counts', () => {
  const state = createInitialWorkspaceState();
  const summary = computeSummaryMetrics(state);

  assert.equal(summary.totalBlockers, 12);
  assert.equal(summary.criticalTotal, 5);
  assert.equal(summary.criticalOpen, 5);
  assert.equal(summary.totalCodexReviews, 5);
  assert.equal(summary.pendingCodexReviews, 5);
  assert.equal(summary.totalOperatorGates, 4);
  assert.equal(summary.pendingOperatorGates, 4);
  assert.equal(summary.totalAgents, 38);
  assert.equal(summary.passingMapGates, 5);
  assert.equal(summary.totalMapGates, 14);
  assert.equal(summary.remainingContracts, 18);
});

test('blocker filtering handles priority, status, team, and text search', () => {
  const state = createInitialWorkspaceState();
  const critical = filterBlockers(state.blockers, {
    priority: 'Critical',
    status: 'All',
    team: 'All',
    query: '',
  });
  assert.equal(critical.length, 5);

  const mustafar = filterBlockers(state.blockers, {
    priority: 'All',
    status: 'All',
    team: 'Kilo',
    query: 'mustafar',
  });
  assert.equal(mustafar.length, 1);
  assert.equal(mustafar[0].rank, 9);
  assert.equal(mustafar[0].ownerTeam, 'Kilo');
});

test('dependency unlock lookup resolves downstream blockers', () => {
  const state = createInitialWorkspaceState();
  const nativeWorld = state.blockers[0];
  const unlocked = getUnlockedBlockers(nativeWorld, state.blockers);
  assert.equal(unlocked.length, 4);
  assert.ok(unlocked.some((b) => b.id === 'blk-05-havok-physics'));
});

test('FPS projection matches stock baseline and climbs past 60, 90, and 144 targets', () => {
  const state = createInitialWorkspaceState();

  const baseline = calculateFpsProjection(state.optimizationLevers);
  assert.equal(baseline.avgFps, 46.5);
  assert.equal(baseline.onePercentLowFps, 26.6);
  assert.equal(baseline.triangles, 1800000);
  assert.equal(baseline.surfaces, 3248);
  assert.equal(baseline.residentZones, 7);
  assert.equal(baseline.zoneMemoryGb, 2.7);
  assert.equal(baseline.tierReached, 'Below Minimum');

  // Enable LOD only at 80% -> should pass 60+ minimum
  const withLod = state.optimizationLevers.map((l) =>
    l.id === 'opt-lod' ? { ...l, enabled: true, intensity: 80 } : l
  );
  const lodProj = calculateFpsProjection(withLod);
  assert.ok(lodProj.avgFps >= 60);
  assert.equal(lodProj.tierReached, 'Minimum (60+)');
  assert.ok(lodProj.triangles < 1200000);

  // Enable all levers at 100% -> reaches stretch 144+ target
  const fullStack = state.optimizationLevers.map((l) => ({
    ...l,
    enabled: true,
    intensity: 100,
  }));
  const stretchProj = calculateFpsProjection(fullStack);
  assert.ok(stretchProj.avgFps >= 144);
  assert.equal(stretchProj.tierReached, 'Stretch (144+)');
  assert.ok(stretchProj.zoneMemoryGb < 1.0);
});

test('scr_parts navmesh binary sections account for over 99.9% of 1,443,280 bytes', () => {
  const cov = computeNavmeshByteCoverage();
  assert.equal(cov.totalBytes, 1443280);
  assert.ok(cov.mappedBytes <= cov.totalBytes);
  assert.ok(cov.coveragePct > 99.9);
});

test('Rules Lua snippet and Dispatch Markdown reflect live state changes', () => {
  const state = createInitialWorkspaceState();
  const lua = generateRulesLuaSnippet({
    ...state.ruleSelections,
    bw_rule_zspeed: 4,
    bw_rule_headshots: 1,
    bw_rule_start_round: 25,
  });
  assert.ok(lua.includes('Engine.ExecNow("set bw_rule_zspeed 4", 0)'));
  assert.ok(lua.includes('Engine.ExecNow("set bw_rule_headshots 1", 0)'));
  assert.ok(lua.includes('Engine.ExecNow("set bw_rule_start_round 25", 0)'));
  assert.ok(lua.includes('local BLACKWING_RULES_ROWS = {'));

  const codexBrief = generateTeamDispatchBrief('Codex 5', state);
  assert.ok(codexBrief.includes('GrayWolf clearance'));
  assert.ok(codexBrief.includes('Rev75 security review'));

  const fullDispatch = generateFullDispatchMarkdown(state);
  assert.ok(fullDispatch.includes('Critical Open: 5/5'));
  assert.ok(fullDispatch.includes('Compiler New-Map Gate: 5/14'));
});
