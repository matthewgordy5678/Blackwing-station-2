import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialWorkspaceState } from '../src/data/blackwingData';
import {
  DEFAULT_BUILD_ARTIFACT_HASH,
  sanitizeWorkspaceClearances,
  deriveCodexReviewStatus,
  attemptCodex5SignOff,
  validateOperatorGatePermission,
} from './securityClearanceEngine';
import { evaluateNativeFormatContract } from './bo7NativeContracts';
import {
  KRONOS_F7_PRESETS,
  generateMergedF7MenuLua,
  runKronosCompatibilitySuite,
} from './kronosCompatibilityEngine';
import {
  INITIAL_COMPILER_FAILURES,
  INITIAL_REFERENCE_BUILDS,
  INITIAL_INCREMENTAL_ASSETS,
  INITIAL_AGENT_HEARTBEATS,
  INITIAL_KNOWLEDGE_BASE,
  INITIAL_STORAGE_ARTIFACTS,
  INITIAL_MAP_SCENES,
  diagnoseAndGenerateRepairCandidate,
  evaluateRegressionAgainstReference,
  analyzeSmartFpsBottlenecks,
  computeIncrementalBuild,
  safelyArchiveStorageArtifact,
  runAutonomousAiRecovery,
  checkKnowledgeBaseForRepeatedFailure,
  buildMapEditorIaExport,
} from './reliabilityEngine';
import {
  COD_GAME_PROFILES,
  getGamesByFranchise,
  buildUniversalConversionPlan,
} from './universalCodConverter';
import {
  LIVE_INGAME_TOOL_MODULES,
  generateLiveInGameToolBundle,
} from './liveInGameTools';

test('P0 Security Clearance Queue eliminates false 5/5 cleared when only 3/15 checks pass and enforces independent Codex 5 sign-off', () => {
  const state = createInitialWorkspaceState();

  // Simulate corrupted legacy state claiming 5/5 cleared despite incomplete checks & missing Codex 5 signature,
  // while preserving genuine existing operator approvals granted by the owner at 06:04 PM.
  const corrupted = {
    ...state,
    codexReviews: state.codexReviews.map((r) => ({
      ...r,
      status: 'Cleared' as const,
      codex5Signature: undefined,
      independentChecks: r.independentChecks.map((c, idx) => ({ ...c, checked: idx === 0 })),
    })),
    operatorGates: state.operatorGates.map((g) => ({
      ...g,
      authorized: true,
      authorizedAt: '2026-12-14T18:04:00.000Z',
    })),
  };

  const sanitizedRes = sanitizeWorkspaceClearances(corrupted);
  const sanitized = sanitizedRes.state;
  const clearedCount = sanitized.codexReviews.filter((r) => deriveCodexReviewStatus(r).status === 'Cleared').length;
  assert.equal(clearedCount, 0, 'False 5/5 cleared MUST be downgraded to 0/5');
  assert.equal(sanitizedRes.correctedFalseClearances.length, 5);
  assert.equal(
    sanitized.operatorGates.filter((g) => g.authorized).length,
    4,
    'All 4 genuine existing operator approvals must be preserved',
  );

  // Genuine existing operator approvals must remain valid without repeat prompting on unchanged build
  const gate = sanitized.operatorGates[0];
  const currentGateHash = gate.approvedBuildHash ?? DEFAULT_BUILD_ARTIFACT_HASH;
  const validGate = validateOperatorGatePermission(gate, currentGateHash);
  assert.equal(validGate.allowed, true);
  assert.equal(validGate.reusableWithoutReprompt, true);

  // Stale build hash MUST invalidate old operator approval
  const staleGate = validateOperatorGatePermission(gate, 'sha256:changed-unverified-build');
  assert.equal(staleGate.allowed, false);

  // Revoked operator approval MUST be blocked
  const revokedGate = validateOperatorGatePermission(
    { ...gate, revokedAt: new Date().toISOString() },
    currentGateHash,
  );
  assert.equal(revokedGate.allowed, false);

  // Prepare all non-Codex-5 checks on GrayWolf review
  const gw = sanitized.codexReviews.find((r) => r.id === 'rev-graywolf')!;
  const gwReady = {
    ...gw,
    independentChecks: gw.independentChecks.map((c) =>
      /codex 5/i.test(c.label) ? c : { ...c, checked: true, preparedBy: 'Anti', evidenceRef: 'Verified read-only' },
    ),
  };

  // Support agent CANNOT bypass Codex 5 independent sign-off
  const bypassAttempt = attemptCodex5SignOff({
    review: gwReady,
    codex5VerificationNote: 'Support agent trying to self-sign GrayWolf clearance',
    actorRole: 'Support Agent',
  });
  assert.equal(bypassAttempt.ok, false);

  // Genuine independent Codex 5 sign-off promotes GrayWolf to Cleared
  const signed = attemptCodex5SignOff({
    review: gwReady,
    codex5VerificationNote: 'Independent Codex 5 verification confirmed all read-only GrayWolf checks.',
    actorRole: 'Codex 5',
  });
  assert.equal(signed.ok, true);
  assert.equal(deriveCodexReviewStatus(signed.updated).status, 'Cleared');

  // Revoking Codex 5 signature drops status immediately
  const revokedReview = {
    ...signed.updated,
    codex5Signature: { ...signed.updated.codex5Signature!, revokedAt: new Date().toISOString() },
  };
  assert.notEqual(deriveCodexReviewStatus(revokedReview).status, 'Cleared');
});

test('Evidence Integrity rejects fabricated type hashes (0x2e4a7c91), inferred flags, and missing provenance', () => {
  const fabHavok = evaluateNativeFormatContract(
    {
      contractId: 'clipmap_havok_hknpshape',
      sourceRef: 'test:fabricated',
      payload: {
        approved_stock_evidence: true,
        source_sha256: 'a'.repeat(64),
        reproducible_decoder: 'fake_decoder',
        measured_offsets: { tag0_offset: 4 },
        type_hash: '0x2e4a7c91',
        havok_sdk_version: 'hk_2024.1.0-r1',
        tile_count: 16,
        f3_flag: 1,
        tagfile_base64: Buffer.from('\x00\x00TAG0\x00\x00SDKVhk_2024.1.0-r1DATA').toString('base64'),
      },
    },
    {},
  );
  assert.equal(fabHavok.record.status, 'UNVERIFIED_CONTRACT');
  assert.ok(
    fabHavok.record.errors.some((e: string) => e.toLowerCase().includes('0x2e4a7c91') || e.toLowerCase().includes('placeholder')),
  );

  const inferredXmodel = evaluateNativeFormatContract(
    {
      contractId: 'xmodel_header',
      sourceRef: 'test:inferred',
      payload: {
        approved_stock_evidence: true,
        inferred: true,
        source_sha256: 'b'.repeat(64),
        reproducible_decoder: 'guess',
        measured_offsets: { header: 0 },
        type_hash: '0x35c1c6ba',
        num_lods: 2,
        num_bones: 8,
        num_surfs: 2,
        lod_distances: [250, 900],
        bounds_min: [-10, -10, 0],
        bounds_max: [10, 10, 20],
      },
    },
    {},
  );
  assert.equal(inferredXmodel.record.status, 'UNVERIFIED_CONTRACT');

  const missingProvenance = evaluateNativeFormatContract(
    {
      contractId: 'xmodel_header',
      sourceRef: 'test:no_provenance',
      payload: {
        approved_stock_evidence: true,
        type_hash: '0x35c1c6ba',
        num_lods: 2,
        num_bones: 8,
        num_surfs: 2,
        lod_distances: [250, 900],
        bounds_min: [-10, -10, 0],
        bounds_max: [10, 10, 20],
      },
    },
    {},
  );
  assert.equal(missingProvenance.record.status, 'UNVERIFIED_CONTRACT');
  const reasons = [...missingProvenance.record.errors, ...missingProvenance.record.missingFields];
  assert.ok(reasons.some((e) => e.includes('source_sha256')));
});

test('Kronos Compatibility Engine runs all executable checks and merges 7 RULES settings with F7 presets', () => {
  const suite = runKronosCompatibilitySuite({ hostMap: 'zm_sat_firefly' });
  assert.ok(suite.checks.length >= 10);
  assert.equal(suite.autoDownloadBlocked, true);
  assert.equal(suite.liveGameplayVerified, false);
  assert.equal(KRONOS_F7_PRESETS.length, 4);

  const lua = generateMergedF7MenuLua({ bw_rule_zspeed: 2, bw_rule_drops: 1 });
  assert.ok(lua.includes('bw_rule_zspeed'));
  assert.ok(lua.includes('bw_rule_drops'));
  assert.ok(lua.includes('314') || lua.includes('pixelsTo1080p'));
});

test('Reliability Engine Phases 1-9: Auto-Repair, Regression Lab, RTX 3060 FPS, Incremental Build, Storage Protection, AI Self-Healing, Visual Preview', () => {
  const repair = diagnoseAndGenerateRepairCandidate(INITIAL_COMPILER_FAILURES[0]);
  assert.equal(repair.knownGoodPreserved, true);
  assert.ok(repair.isolatedPatchSummary.length > 10);

  const reg = evaluateRegressionAgainstReference(INITIAL_REFERENCE_BUILDS[0], {
    candidateId: 'cand-01',
    mapId: INITIAL_REFERENCE_BUILDS[0].mapId,
    version: 'v0.9-test',
    avgFps: 52,
    onePercentLowFps: 41,
    vramGb: 11.4,
    drawCalls: 3600,
    gameplayChecksPassed: 4,
    visualHash: 'sha256:cand-hash',
    crashDetected: false,
  });
  assert.equal(reg.passed, false);
  assert.equal(reg.quarantined, true);

  const fpsAnalysis = analyzeSmartFpsBottlenecks({
    mapId: 'mustafar',
    avgFps: 74,
    onePercentLowFps: 55,
    frameTimeMs: 13.5,
    cpuUtilPct: 68,
    gpuUtilPct: 96,
    vramUsedGb: 10.6,
    ramUsedGb: 18.2,
    drawCalls: 4200,
    triangles: 1_850_000,
    expensiveMaterials: 24,
    activeScriptsMs: 1.8,
    source: 'analytical_estimate',
  });
  assert.equal(fpsAnalysis.primaryBottleneck, 'VRAM_PRESSURE');
  assert.ok(fpsAnalysis.recommendations.length >= 2);

  const incFirst = computeIncrementalBuild({
    mapId: 'giant',
    assets: INITIAL_INCREMENTAL_ASSETS,
    previousCache: {},
  });
  assert.equal(incFirst.rebuiltAssets.length, INITIAL_INCREMENTAL_ASSETS.length);
  const incSecond = computeIncrementalBuild({
    mapId: 'giant',
    assets: INITIAL_INCREMENTAL_ASSETS,
    previousCache: incFirst.updatedCache,
  });
  assert.equal(incSecond.rebuiltAssets.length, 0);
  assert.equal(incSecond.cachedSkippedAssets.length, INITIAL_INCREMENTAL_ASSETS.length);

  // Storage protection guard blocks archiving original assets/backups
  const protectedOriginal = INITIAL_STORAGE_ARTIFACTS.find((a) => a.protectedOriginalOrBackup)!;
  const blockedArchive = safelyArchiveStorageArtifact(protectedOriginal);
  assert.equal(blockedArchive.ok, false);

  const recovery = runAutonomousAiRecovery(INITIAL_AGENT_HEARTBEATS, true);
  assert.equal(recovery.paidFallbackDisabled, true);

  const failedKb = INITIAL_KNOWLEDGE_BASE.find((k) => k.outcome === 'failed_approach_do_not_repeat')!;
  const kbCheck = checkKnowledgeBaseForRepeatedFailure(INITIAL_KNOWLEDGE_BASE, failedKb.summary);
  assert.equal(kbCheck.blocked, true);

  const editorExport = buildMapEditorIaExport(INITIAL_MAP_SCENES.zm_factory);
  assert.equal(editorExport.previewOnlyNotNativeVerified, true);
});

test('Universal Converter covers all 22 CODs (COD 1 2003 -> BO7 2025) + Halo + Shooters and Combined Live Tool Suite works across engines', () => {
  assert.equal(COD_GAME_PROFILES.length, 31);
  assert.equal(getGamesByFranchise('cod').length, 22);
  assert.equal(getGamesByFranchise('halo').length, 2);
  assert.equal(getGamesByFranchise('shooter').length, 9);

  assert.ok(COD_GAME_PROFILES.some((g) => g.gameId === 'cod1' && g.releaseYear === 2003));
  assert.ok(COD_GAME_PROFILES.some((g) => g.gameId === 'bo7' && g.releaseYear === 2025));
  assert.ok(COD_GAME_PROFILES.some((g) => g.gameId === 'halo_mcc'));
  assert.ok(COD_GAME_PROFILES.some((g) => g.gameId === 'halo_infinite'));

  const haloPlan = buildUniversalConversionPlan({
    gameId: 'halo_mcc',
    mapId: 'blood_gulch',
    mode: 'Multiplayer',
    fpsPreset: 'preferred_90_120',
  });
  assert.equal(haloPlan.schemaVersion, 'BW-IAF/1');
  assert.equal(haloPlan.stages.length, 14);
  assert.equal(haloPlan.rule001StockEditsBlocked, true);

  assert.equal(LIVE_INGAME_TOOL_MODULES.length, 6);
  const haloLive = generateLiveInGameToolBundle({ gameId: 'halo_mcc' });
  const cod1Live = generateLiveInGameToolBundle({
    gameId: 'cod1',
    enabledModules: ['rules_menu', 'fps_governor'],
  });
  assert.equal(haloLive.gameId, 'halo_mcc');
  assert.equal(haloLive.rule001Safe, true);
  assert.ok(haloLive.primaryScriptContent.length > 100);
  assert.equal(cod1Live.gameId, 'cod1');
  assert.equal(cod1Live.enabledModules.length, 2);
});
