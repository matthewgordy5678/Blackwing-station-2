import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COD_GAME_PROFILES,
  buildUniversalConversionPlan,
} from './universalCodConverter';
import {
  INITIAL_INGAME_VERIFICATION_ITEMS,
  INITIAL_TOOL_DOCTOR_ENTRIES,
  summarizeToolStatuses,
  validateInGameVerificationPromotion,
} from './toolDoctorEngine';
import {
  DRIVE_APP_TARGETS,
  EXTINCTION_MAPS,
  STATION_MIGRATION_COMPARISON,
} from './station2MigrationData';

test('Universal COD Converter covers all 8 priority games and builds 14 stages', () => {
  const priorityIds = COD_GAME_PROFILES.filter((g) => g.tier === 'priority').map((g) => g.gameId);
  for (const id of ['bo3', 'ghosts', 'bo1', 'bo2', 'waw', 'iw', 'aw', 'wwii']) {
    assert.ok(priorityIds.includes(id), `Missing priority game: ${id}`);
  }

  const plan = buildUniversalConversionPlan({
    gameId: 'ghosts',
    mapId: 'mp_alien_town',
    mode: 'Extinction',
    fpsPreset: 'preferred_90_120',
  });
  assert.equal(plan.schemaVersion, 'BW-IAF/1');
  assert.equal(plan.stages.length, 14);
  assert.equal(plan.rule001StockEditsBlocked, true);
  assert.equal(plan.nativeEmissionReady, false);
  assert.equal(plan.unresolvedContracts.length, 6);
  assert.equal(plan.hardwareBudget.targetFps, 120);
  assert.equal(plan.stages[9].status, 'gated_unverified_contract');
});

test('Playtest Center honesty guard blocks offline GREEN promotions without owner + live evidence', () => {
  assert.equal(INITIAL_INGAME_VERIFICATION_ITEMS.length, 14);
  for (const item of INITIAL_INGAME_VERIFICATION_ITEMS) {
    assert.equal(item.status, 'YELLOW', `Item ${item.id} must default to YELLOW`);
  }

  const noOwner = validateInGameVerificationPromotion({
    targetStatus: 'GREEN',
    ownerConfirmed: false,
    runtimeEvidenceNote: 'Verified on The Giant round 10 at 112 FPS',
  });
  assert.equal(noOwner.ok, false);

  const shortNote = validateInGameVerificationPromotion({
    targetStatus: 'GREEN',
    ownerConfirmed: true,
    runtimeEvidenceNote: 'ok',
  });
  assert.equal(shortNote.ok, false);

  const validLive = validateInGameVerificationPromotion({
    targetStatus: 'GREEN',
    ownerConfirmed: true,
    runtimeEvidenceNote: 'Live private match on The Giant round 12 — 114 FPS avg on RTX 3060',
  });
  assert.equal(validLive.ok, true);
});

test('Tool Doctor summarizes GREEN/YELLOW/RED/GRAY cleanly and Extinction covers all 5 Ghosts maps', () => {
  const summary = summarizeToolStatuses(INITIAL_TOOL_DOCTOR_ENTRIES);
  assert.equal(summary.total, INITIAL_TOOL_DOCTOR_ENTRIES.length);
  assert.ok(summary.YELLOW > 0);
  assert.ok(summary.RED >= 1);
  assert.ok(summary.GRAY >= 1);

  assert.equal(EXTINCTION_MAPS.length, 5);
  assert.deepEqual(
    EXTINCTION_MAPS.map((m) => m.title),
    ['Point of Contact', 'Nightfall', 'Mayday', 'Awakening', 'Exodus'],
  );
  assert.equal(DRIVE_APP_TARGETS.length, 3);
  assert.ok(STATION_MIGRATION_COMPARISON.length >= 6);
});
