/**
 * Operation Blocker Breakthrough — Phase 2: Native Havok 2024 Collision & Physics Pipeline
 *
 * Concrete capabilities:
 *  - Inspects Havok binary tagfile framing (TAG0 / SDKV / TYPE / DATA / INDX / ITEM / PTCH)
 *    and validates 16-byte SIMD alignment + section bounds without fabricating BO7 type hashes.
 *  - Classifies authored world collision triangles into FLOOR, STAIR_WALKABLE, WALL_BLOCKER,
 *    CEILING, or SLOPE_UNWALKABLE.
 *  - Detects degenerate/NaN triangles, inverted floor normals, and missing collision tiles
 *    (preventing the documented zm_sat_scarab 0xc0000005 missing-collision-tile crash).
 *  - Deterministic quantized vertex-welding & duplicate-triangle reduction to lower physics cost.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CollisionTriangle {
  v0: Vec3;
  v1: Vec3;
  v2: Vec3;
  tileId: string;
  materialTag?: string;
}

export type CollisionSurfaceClass =
  | 'FLOOR'
  | 'STAIR_WALKABLE'
  | 'WALL_BLOCKER'
  | 'CEILING'
  | 'SLOPE_UNWALKABLE';

export interface HavokTagSection {
  tag: string;
  offset: number;
  declaredSize: number;
  aligned16: boolean;
}

export interface HavokTagfileInspection {
  isBinaryTagfile: boolean;
  totalBytes: number;
  sdkVersionString: string | null;
  sections: HavokTagSection[];
  alignmentWarnings: string[];
  unresolvedBo7Contracts: string[];
}

export interface CollisionAuditAndOptimizationResult {
  inputTriangleCount: number;
  outputTriangleCount: number;
  removedDegenerateCount: number;
  removedDuplicateCount: number;
  weldedVertexCount: number;
  complexityReductionPct: number;
  surfaceBreakdown: Record<CollisionSurfaceClass, number>;
  missingExpectedTiles: string[];
  invertedFloorWarnings: number;
  nanVertexWarnings: number;
  optimizedTriangles: CollisionTriangle[];
  collisionTileContractPassed: boolean;
}

/**
 * Inspects a binary buffer for Havok Tagfile (TAG0) section framing (standard Havok 2015–2024
 * binary tagfile container layout: big-endian 32-bit size/flags + 4-char ASCII FourCC).
 * Never fabricates BO7-specific Havok 2024 class/type hashes.
 */
export function inspectHavokTagfileBuffer(buf: Buffer): HavokTagfileInspection {
  const sections: HavokTagSection[] = [];
  const alignmentWarnings: string[] = [];
  let sdkVersionString: string | null = null;

  if (buf.length < 8) {
    return {
      isBinaryTagfile: false,
      totalBytes: buf.length,
      sdkVersionString: null,
      sections: [],
      alignmentWarnings: ['Buffer smaller than 8-byte Havok TAG0 header.'],
      unresolvedBo7Contracts: [
        'NEEDS_BO7_HAVOK_DUMP: Supply a stock BO7 clipmap/havok binary dump to verify exact BO7 Havok 2024 type hashes and clipmap tile bindings.',
      ],
    };
  }

  const rootTag = buf.subarray(4, 8).toString('ascii');
  const isBinaryTagfile = rootTag === 'TAG0';
  const rootWord = buf.readUInt32BE(0);
  const rootSize = rootWord & 0x3fffffff;

  if (isBinaryTagfile) {
    sections.push({
      tag: rootTag,
      offset: 0,
      declaredSize: rootSize,
      aligned16: true,
    });

    let cursor = 8;
    const limit = Math.min(buf.length, rootSize > 8 ? rootSize : buf.length);
    while (cursor + 8 <= limit) {
      const word = buf.readUInt32BE(cursor);
      const secSize = word & 0x3fffffff;
      const tag = buf.subarray(cursor + 4, cursor + 8).toString('ascii');
      if (!/^[A-Z0-9_]{4}$/.test(tag) || secSize < 8 || cursor + secSize > buf.length) {
        break;
      }
      const aligned16 = cursor % 16 === 0 || tag === 'SDKV';
      if (tag === 'DATA' && cursor % 16 !== 0) {
        alignmentWarnings.push(`Havok DATA section at offset 0x${cursor.toString(16)} is not 16-byte SIMD aligned.`);
      }
      if (tag === 'SDKV') {
        sdkVersionString = buf
          .subarray(cursor + 8, cursor + secSize)
          .toString('ascii')
          .replace(/\0+$/, '')
          .trim();
      }
      sections.push({ tag, offset: cursor, declaredSize: secSize, aligned16 });
      cursor += secSize;
    }
  }

  return {
    isBinaryTagfile,
    totalBytes: buf.length,
    sdkVersionString,
    sections,
    alignmentWarnings,
    unresolvedBo7Contracts: [
      'NEEDS_BO7_HAVOK_DUMP: Exact BO7 Havok 2024 hknpStaticCompoundShape / hknpCompressedMeshShape type hashes require inspecting a stock BO7 clipmap binary.',
      'NEEDS_BO7_HAVOK_DUMP: Clipmap-to-Havok tile index mapping required to verify live BO7 engine collision loading.',
    ],
  };
}

function isFiniteVec3(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function computeTriangleNormalAndArea(tri: CollisionTriangle): {
  normal: Vec3;
  area: number;
  riseZ: number;
  runXY: number;
} {
  const e1x = tri.v1.x - tri.v0.x;
  const e1y = tri.v1.y - tri.v0.y;
  const e1z = tri.v1.z - tri.v0.z;
  const e2x = tri.v2.x - tri.v0.x;
  const e2y = tri.v2.y - tri.v0.y;
  const e2z = tri.v2.z - tri.v0.z;

  const cx = e1y * e2z - e1z * e2y;
  const cy = e1z * e2x - e1x * e2z;
  const cz = e1x * e2y - e1y * e2x;
  const len = Math.hypot(cx, cy, cz);

  const minZ = Math.min(tri.v0.z, tri.v1.z, tri.v2.z);
  const maxZ = Math.max(tri.v0.z, tri.v1.z, tri.v2.z);
  const minX = Math.min(tri.v0.x, tri.v1.x, tri.v2.x);
  const maxX = Math.max(tri.v0.x, tri.v1.x, tri.v2.x);
  const minY = Math.min(tri.v0.y, tri.v1.y, tri.v2.y);
  const maxY = Math.max(tri.v0.y, tri.v1.y, tri.v2.y);

  if (len < 1e-6) {
    return {
      normal: { x: 0, y: 0, z: 0 },
      area: 0,
      riseZ: maxZ - minZ,
      runXY: Math.hypot(maxX - minX, maxY - minY),
    };
  }
  return {
    normal: { x: cx / len, y: cy / len, z: cz / len },
    area: len * 0.5,
    riseZ: maxZ - minZ,
    runXY: Math.hypot(maxX - minX, maxY - minY),
  };
}

export function classifyCollisionSurface(tri: CollisionTriangle): CollisionSurfaceClass {
  const { normal, riseZ, runXY } = computeTriangleNormalAndArea(tri);
  if (normal.z >= 0.96) return 'FLOOR';
  if (normal.z >= 0.65 && normal.z < 0.96) {
    return riseZ <= 18 || (runXY > 0 && riseZ / runXY <= 1.0) ? 'STAIR_WALKABLE' : 'SLOPE_UNWALKABLE';
  }
  if (normal.z <= -0.7) return 'CEILING';
  if (Math.abs(normal.z) < 0.25) return 'WALL_BLOCKER';
  return 'SLOPE_UNWALKABLE';
}

function quantizeCoord(val: number, grid = 0.25): number {
  return Math.round(val / grid) * grid;
}

function quantizeVec(v: Vec3, grid = 0.25): Vec3 {
  return {
    x: quantizeCoord(v.x, grid),
    y: quantizeCoord(v.y, grid),
    z: quantizeCoord(v.z, grid),
  };
}

function vecKey(v: Vec3): string {
  return `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`;
}

/**
 * Validates world collision geometry (floors, stairs, walls, ceilings), checks every expected
 * world collision tile is populated (catching the zm_sat_scarab 0xc0000005 missing-tile crash),
 * and performs deterministic vertex-welding & degenerate/duplicate pruning.
 */
export function analyzeAndOptimizeCollisionMesh(params: {
  triangles: CollisionTriangle[];
  expectedTileIds: string[];
  weldGridUnits?: number;
}): CollisionAuditAndOptimizationResult {
  const grid = params.weldGridUnits ?? 0.25;
  const surfaceBreakdown: Record<CollisionSurfaceClass, number> = {
    FLOOR: 0,
    STAIR_WALKABLE: 0,
    WALL_BLOCKER: 0,
    CEILING: 0,
    SLOPE_UNWALKABLE: 0,
  };

  let removedDegenerateCount = 0;
  let removedDuplicateCount = 0;
  let invertedFloorWarnings = 0;
  let nanVertexWarnings = 0;

  const uniqueVertices = new Set<string>();
  const seenTriSignatures = new Set<string>();
  const presentTiles = new Set<string>();
  const optimizedTriangles: CollisionTriangle[] = [];

  for (const rawTri of params.triangles) {
    if (!isFiniteVec3(rawTri.v0) || !isFiniteVec3(rawTri.v1) || !isFiniteVec3(rawTri.v2)) {
      nanVertexWarnings += 1;
      removedDegenerateCount += 1;
      continue;
    }

    const tri: CollisionTriangle = {
      ...rawTri,
      v0: quantizeVec(rawTri.v0, grid),
      v1: quantizeVec(rawTri.v1, grid),
      v2: quantizeVec(rawTri.v2, grid),
    };

    const { area, normal } = computeTriangleNormalAndArea(tri);
    if (area < 0.05) {
      removedDegenerateCount += 1;
      continue;
    }

    if (tri.materialTag === 'floor' && normal.z < -0.5) {
      invertedFloorWarnings += 1;
    }

    const keys = [vecKey(tri.v0), vecKey(tri.v1), vecKey(tri.v2)];
    const sig = `${tri.tileId}|${[...keys].sort().join('|')}`;
    if (seenTriSignatures.has(sig)) {
      removedDuplicateCount += 1;
      continue;
    }
    seenTriSignatures.add(sig);

    for (const k of keys) uniqueVertices.add(k);
    presentTiles.add(tri.tileId);

    const cls = classifyCollisionSurface(tri);
    surfaceBreakdown[cls] += 1;
    optimizedTriangles.push(tri);
  }

  const missingExpectedTiles = params.expectedTileIds.filter((id) => !presentTiles.has(id));
  const inputCount = params.triangles.length;
  const outputCount = optimizedTriangles.length;
  const complexityReductionPct =
    inputCount > 0 ? Number((((inputCount - outputCount) / inputCount) * 100).toFixed(2)) : 0;

  return {
    inputTriangleCount: inputCount,
    outputTriangleCount: outputCount,
    removedDegenerateCount,
    removedDuplicateCount,
    weldedVertexCount: uniqueVertices.size,
    complexityReductionPct,
    surfaceBreakdown,
    missingExpectedTiles,
    invertedFloorWarnings,
    nanVertexWarnings,
    optimizedTriangles,
    collisionTileContractPassed:
      missingExpectedTiles.length === 0 && nanVertexWarnings === 0 && invertedFloorWarnings === 0,
  };
}
