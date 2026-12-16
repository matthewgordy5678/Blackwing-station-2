import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeAndOptimizeCollisionMesh,
  classifyCollisionSurface,
  inspectHavokTagfileBuffer,
  type CollisionTriangle,
} from './havokCollisionPipeline.ts';
import {
  analyzeBo3MustafarZoneAndLog,
  auditNativeMapRegistration,
  enforceCodex5GhostsClearance,
  validateFastfilePointerFixups,
} from './mapGateAndGameplayTools.ts';

function buildSampleHavokTag0Buffer(): Buffer {
  // Construct a minimal synthetic TAG0 container containing SDKV + DATA (not claiming BO7 types)
  const sdkStr = Buffer.from('hk_2024.1.0-r1\0\0', 'ascii'); // 16 bytes
  const sdkvSec = Buffer.alloc(8 + sdkStr.length);
  sdkvSec.writeUInt32BE(sdkvSec.length | 0x40000000, 0);
  sdkvSec.write('SDKV', 4, 'ascii');
  sdkStr.copy(sdkvSec, 8);

  const dataSec = Buffer.alloc(32);
  dataSec.writeUInt32BE(dataSec.length | 0x40000000, 0);
  dataSec.write('DATA', 4, 'ascii');

  const totalLen = 8 + sdkvSec.length + dataSec.length;
  const root = Buffer.alloc(totalLen);
  root.writeUInt32BE(totalLen, 0);
  root.write('TAG0', 4, 'ascii');
  sdkvSec.copy(root, 8);
  dataSec.copy(root, 8 + sdkvSec.length);
  return root;
}

test('Havok 2024 tagfile inspector parses TAG0/SDKV/DATA sections and flags unresolved BO7 type contracts honestly', () => {
  const buf = buildSampleHavokTag0Buffer();
  const report = inspectHavokTagfileBuffer(buf);
  assert.equal(report.isBinaryTagfile, true);
  assert.equal(report.sdkVersionString, 'hk_2024.1.0-r1');
  assert.deepEqual(
    report.sections.map((s) => s.tag),
    ['TAG0', 'SDKV', 'DATA']
  );
  assert.ok(report.unresolvedBo7Contracts.length >= 2);
});

test('Collision pipeline classifies floors/stairs/walls, prunes degenerate/duplicates, and catches missing collision tiles', () => {
  const floor: CollisionTriangle = {
    v0: { x: 0, y: 0, z: 0 },
    v1: { x: 100, y: 0, z: 0 },
    v2: { x: 0, y: 100, z: 0 },
    tileId: 'tile_0_0',
    materialTag: 'floor',
  };
  const stair: CollisionTriangle = {
    v0: { x: 0, y: 0, z: 0 },
    v1: { x: 24, y: 0, z: 12 },
    v2: { x: 0, y: 40, z: 0 },
    tileId: 'tile_0_0',
  };
  const wall: CollisionTriangle = {
    v0: { x: 0, y: 0, z: 0 },
    v1: { x: 0, y: 100, z: 0 },
    v2: { x: 0, y: 0, z: 120 },
    tileId: 'tile_0_1',
  };
  const degenerate: CollisionTriangle = {
    v0: { x: 5, y: 5, z: 5 },
    v1: { x: 5, y: 5, z: 5 },
    v2: { x: 5, y: 5, z: 5 },
    tileId: 'tile_0_0',
  };

  assert.equal(classifyCollisionSurface(floor), 'FLOOR');
  assert.equal(classifyCollisionSurface(stair), 'STAIR_WALKABLE');
  assert.equal(classifyCollisionSurface(wall), 'WALL_BLOCKER');

  const res = analyzeAndOptimizeCollisionMesh({
    triangles: [floor, floor, stair, wall, degenerate],
    expectedTileIds: ['tile_0_0', 'tile_0_1', 'tile_1_0'],
  });
  assert.equal(res.removedDegenerateCount, 1);
  assert.equal(res.removedDuplicateCount, 1);
  assert.equal(res.outputTriangleCount, 3);
  assert.deepEqual(res.missingExpectedTiles, ['tile_1_0']);
  assert.equal(res.collisionTileContractPassed, false);
});

test('Fastfile pointer-fixup validator, map registration auditor, Mustafar crash analyzer, and Codex 5 clearance guard enforce strict contracts', () => {
  const fxOk = validateFastfilePointerFixups({
    totalAssetBytes: 1443280,
    fixups: [
      { headerOffset: 0x10, targetStreamOffset: 0xc0, streamBlockIndex: 0, sentinelHex: '00000070' },
      { headerOffset: 0x20, targetStreamOffset: 0x14a958, streamBlockIndex: 0, sentinelHex: '00000070' },
    ],
  });
  assert.equal(fxOk.valid, true);

  const fxBad = validateFastfilePointerFixups({
    totalAssetBytes: 256,
    fixups: [
      { headerOffset: 0x12, targetStreamOffset: 9999, streamBlockIndex: 0, sentinelHex: '00000070' },
    ],
  });
  assert.equal(fxBad.valid, false);
  assert.equal(fxBad.errors.length, 2);

  // Detect playlist row collision with blackwing_station (1000000300)
  const regBad = auditNativeMapRegistration({
    modId: 'custom_test_map',
    mapId: 'zm_custom_native',
    rowIds: [1000000300],
    hostMapFallback: 'zm_sat_scarab',
  });
  assert.equal(regBad.valid, false);
  assert.equal(regBad.isTrulyIndependent, false);
  assert.ok(regBad.warnings.some((w) => w.includes('0xc0000005')));

  // Mustafar BO3 .zone + crash log diagnosis
  const mustafar = analyzeBo3MustafarZoneAndLog({
    zoneContent: [
      'material,mustafar_lava_flow_emissive',
      'material,mustafar_lava_flow_emissive',
      'fx,mustafar/molten_ember_burst',
      'xmodel,sw_mustafar_console_01',
    ].join('\n'),
    crashLogText: 'ERROR: Exceeded limit of 1000 "xmodel" assets\nG_Spawn: no free entities',
  });
  assert.deepEqual(mustafar.duplicateZoneEntries, ['material,mustafar_lava_flow_emissive']);
  assert.equal(mustafar.lavaAndEmissiveMaterials.length, 2);
  assert.equal(mustafar.crashSignaturesDetected.length, 2);

  // Codex 5 GrayWolf clearance gate blocks unapproved Ghosts extraction
  const denied = enforceCodex5GhostsClearance({ operation: 'extract-ghosts-binaries' });
  assert.equal(denied.allowed, false);
  assert.match(denied.reason, /Codex 5 GrayWolf clearance/);

  // Authorized non-extraction IR prep is permitted
  const irAllowed = enforceCodex5GhostsClearance({ operation: 'author-agnostic-objective-ir' });
  assert.equal(irAllowed.allowed, true);
});
