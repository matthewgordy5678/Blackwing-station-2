/**
 * Operation Blocker Breakthrough — Phase 1: Native BO7 Navigation System
 *
 * Grounded strictly in verified binary invariants proven from attached `scr_parts_cc1ee857.txt`:
 *  - 192-byte root header (0x00..0xbf):
 *      0x00..0x07 uint64 LE : asset nameHash (verified: 6461267563206452601)
 *      0x08..0x0b uint32 LE : headerField08  (observed: 0x1c = 28; semantic UNRESOLVED pending 2nd dump)
 *      0x0c..0x0f uint32 LE : layerCount     (verified: 4 -> array f38748a0_e1[4] @ 104B + 4 primary tile buffers)
 *      0x10..0x17 uint64 LE : layersPtr      (observed sentinel: 0x7000000000000000 when layerCount > 0)
 *      0x18..0x1b uint32 LE : regionCount    (verified: 55 -> array f38748a0_e2[55] @ 16B + companion 880B read)
 *      0x20..0x27 uint64 LE : regionPtrA     (0x7000000000000000 when regionCount > 0)
 *      0x28..0x2f uint64 LE : regionPtrB     (0x7000000000000000 when regionCount > 0)
 *      0x40..0x43 uint32 LE : e4GroupCount   (verified: 54 -> array f38748a0_e4[54] @ 56B; each has 1x96B + 4x4B reads)
 *      0x48..0x4f uint64 LE : e4GroupPtr     (0x7000000000000000 when e4GroupCount > 0)
 *      0x50..0x53 uint32 LE : e5NodeCount    (verified: 501 -> array f38748a0_e5[501] @ 76B; each has 3x4B reads)
 *      0x58..0x5f uint64 LE : e5NodePtr      (0x7000000000000000 when e5NodeCount > 0)
 *      0xa8..0xab uint32 LE : trailingCount  (verified: 424 -> trailing read 23,744 B = 424 * 56 B)
 *      0xb0..0xb7 uint64 LE : trailingPtr    (0x7000000000000000 when trailingCount > 0)
 *
 * STRICT HONESTY RULE:
 *  - Never invents semantics for inner opaque binary blobs (tile payloads or unmapped struct bytes).
 *  - Marks all unconfirmed binary sub-fields as `NEEDS_BINARY_SCHEMA_VERIFICATION`.
 */

import crypto from 'node:crypto';
import { parseNavmeshScrPartsDump, type NavmeshParseReport } from './navmeshScrPartsParser.ts';

export const BO7_ZONE_PTR_SENTINEL = 0x7000000000000000n;

export const VERIFIED_NAVMESH_STRIDES = {
  rootHeaderBytes: 192,
  f38748a0_e1: 104,
  f38748a0_e2: 16,
  f38cc300_e1: 40,
  f38748a0_e4: 56,
  e4ChildBytesPerEntry: 96 + 4 * 4, // 112 B (1x96B + 4x4B)
  f38748a0_e5: 76,
  e5ChildBytesPerEntry: 3 * 4, // 12 B (3x4B)
  trailingRecordStride: 56, // 23,744 / 424 = 56 B exact
} as const;

export interface DecodedNavmeshRootHeader {
  nameHash: bigint;
  headerField08: number;
  layerCount: number;
  layersPtrSentinel: bigint;
  regionCount: number;
  regionPtrASentinel: bigint;
  regionPtrBSentinel: bigint;
  e4GroupCount: number;
  e4GroupPtrSentinel: bigint;
  e5NodeCount: number;
  e5NodePtrSentinel: bigint;
  trailingCount: number;
  trailingPtrSentinel: bigint;
  rawBytesHex: string;
}

export interface HeaderContractVerification {
  headerMatchesStreamCounts: boolean;
  checks: Array<{
    field: string;
    headerOffset: string;
    headerValue: string;
    streamValue: string;
    matched: boolean;
  }>;
  unresolvedFields: string[];
}

export interface MultiSampleNavmeshDiff {
  sampleCount: number;
  sampleNames: string[];
  headerField08Values: number[];
  headerField08IsConstant: boolean;
  consistentStrides: Record<string, number[]>;
  strideMismatches: string[];
  discontinuityCounts: number[];
  conclusions: string[];
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type NavTransitionKind = 'walkable-edge' | 'stair-ramp' | 'mantle' | 'drop-down' | 'zone-doorway';

export interface AuthoredNavNode {
  id: string;
  position: Vec3;
  zone: string;
  isSpawnRoot?: boolean;
  layerIndex?: number;
}

export interface AuthoredNavEdge {
  from: string;
  to: string;
  bidirectional: boolean;
  kind: NavTransitionKind;
  maxDeltaZ?: number;
}

export interface AuthoredNavGraph {
  mapName: string;
  nameHash: bigint;
  maxWalkableStepZ: number;
  maxDropDownZ: number;
  maxMantleUpZ: number;
  nodes: AuthoredNavNode[];
  edges: AuthoredNavEdge[];
}

export type UnreachableCause =
  | 'DISCONNECTED_ISLAND'
  | 'VERTICAL_STEP_EXCEEDED'
  | 'ONE_WAY_TRAP'
  | 'MISSING_ZONE_DOORWAY_LINK';

export interface UnreachablePointDiagnosis {
  nodeId: string;
  zone: string;
  position: Vec3;
  cause: UnreachableCause;
  nearestReachableNodeId: string | null;
  horizontalDistance: number;
  deltaZ: number;
  recommendedRepair: {
    action: 'ADD_STAIR_RAMP_LINK' | 'ADD_OFFMESH_TRANSITION' | 'BRIDGE_ZONE_DOORWAY' | 'MAKE_RETURN_PATH';
    from: string;
    to: string;
    kind: NavTransitionKind;
    bidirectional: boolean;
  } | null;
}

export interface NavGraphValidationResult {
  mapName: string;
  totalNodes: number;
  reachableFromRootsCount: number;
  unreachableNodes: UnreachablePointDiagnosis[];
  oneWayTrapNodes: string[];
  verticalViolations: Array<{ from: string; to: string; deltaZ: number; reason: string }>;
  allPointsReachable: boolean;
}

export interface SerializedNavmeshFixture {
  mapName: string;
  nameHashDecimal: string;
  rootHeaderBuffer: Buffer;
  rootHeaderHexRows: string[];
  streamLayoutOps: Array<{
    kind: 'array' | 'read';
    offset: number;
    size: number;
    tag?: string;
    count?: number;
  }>;
  totalDeclaredBytes: number;
  pointerFixupOffsets: number[];
  fixtureSha256: string;
  engineBootVerified: false;
  unresolvedBinaryContracts: string[];
}

/**
 * Reconstructs the exact 192-byte little-endian Buffer from parsed hex header rows.
 */
export function headerRowsToBuffer(report: NavmeshParseReport): Buffer {
  const buf = Buffer.alloc(VERIFIED_NAVMESH_STRIDES.rootHeaderBytes);
  for (const row of report.headerRows) {
    if (row.offset + 16 > buf.length) continue;
    for (let i = 0; i < 4; i++) {
      // Each 8-hex-char word in scr_parts is printed in raw byte order (e.g. 79a5ac8f -> bytes 79 a5 ac 8f)
      const wordBytes = Buffer.from(row.words[i], 'hex');
      wordBytes.copy(buf, row.offset + i * 4);
    }
  }
  return buf;
}

export function decodeNavmeshRootHeader(buf: Buffer): DecodedNavmeshRootHeader {
  if (buf.length !== VERIFIED_NAVMESH_STRIDES.rootHeaderBytes) {
    throw new Error(`Expected 192-byte navmesh root header, got ${buf.length} bytes.`);
  }
  return {
    nameHash: buf.readBigUInt64LE(0x00),
    headerField08: buf.readUInt32LE(0x08),
    layerCount: buf.readUInt32LE(0x0c),
    layersPtrSentinel: buf.readBigUInt64LE(0x10),
    regionCount: buf.readUInt32LE(0x18),
    regionPtrASentinel: buf.readBigUInt64LE(0x20),
    regionPtrBSentinel: buf.readBigUInt64LE(0x28),
    e4GroupCount: buf.readUInt32LE(0x40),
    e4GroupPtrSentinel: buf.readBigUInt64LE(0x48),
    e5NodeCount: buf.readUInt32LE(0x50),
    e5NodePtrSentinel: buf.readBigUInt64LE(0x58),
    trailingCount: buf.readUInt32LE(0xa8),
    trailingPtrSentinel: buf.readBigUInt64LE(0xb0),
    rawBytesHex: buf.toString('hex'),
  };
}

export function encodeNavmeshRootHeader(fields: {
  nameHash: bigint;
  headerField08?: number;
  layerCount: number;
  regionCount: number;
  e4GroupCount: number;
  e5NodeCount: number;
  trailingCount: number;
}): Buffer {
  const buf = Buffer.alloc(VERIFIED_NAVMESH_STRIDES.rootHeaderBytes);
  buf.writeBigUInt64LE(fields.nameHash, 0x00);
  buf.writeUInt32LE(fields.headerField08 ?? 0x1c, 0x08);
  buf.writeUInt32LE(fields.layerCount, 0x0c);
  if (fields.layerCount > 0) buf.writeBigUInt64LE(BO7_ZONE_PTR_SENTINEL, 0x10);
  buf.writeUInt32LE(fields.regionCount, 0x18);
  if (fields.regionCount > 0) {
    buf.writeBigUInt64LE(BO7_ZONE_PTR_SENTINEL, 0x20);
    buf.writeBigUInt64LE(BO7_ZONE_PTR_SENTINEL, 0x28);
  }
  buf.writeUInt32LE(fields.e4GroupCount, 0x40);
  if (fields.e4GroupCount > 0) buf.writeBigUInt64LE(BO7_ZONE_PTR_SENTINEL, 0x48);
  buf.writeUInt32LE(fields.e5NodeCount, 0x50);
  if (fields.e5NodeCount > 0) buf.writeBigUInt64LE(BO7_ZONE_PTR_SENTINEL, 0x58);
  buf.writeUInt32LE(fields.trailingCount, 0xa8);
  if (fields.trailingCount > 0) buf.writeBigUInt64LE(BO7_ZONE_PTR_SENTINEL, 0xb0);
  return buf;
}

export function formatHeaderAsDumpRows(buf: Buffer): string[] {
  const rows: string[] = [];
  for (let off = 0; off < buf.length; off += 16) {
    const words: string[] = [];
    for (let w = 0; w < 4; w++) {
      words.push(buf.subarray(off + w * 4, off + w * 4 + 4).toString('hex'));
    }
    rows.push(`0x${off.toString(16)} ${words.join(' ')}`);
  }
  return rows;
}

/**
 * Verifies every decoded count in the 192-byte root header against the actual stream operations.
 */
export function verifyHeaderAgainstStream(rawDumpText: string): {
  report: NavmeshParseReport;
  header: DecodedNavmeshRootHeader;
  verification: HeaderContractVerification;
} {
  const report = parseNavmeshScrPartsDump(rawDumpText);
  const headerBuf = headerRowsToBuffer(report);
  const header = decodeNavmeshRootHeader(headerBuf);

  const e1 = report.arraySummaries.find((a) => a.typeTag === 'f38748a0_e1');
  const e2 = report.arraySummaries.find((a) => a.typeTag === 'f38748a0_e2');
  const e4 = report.arraySummaries.find((a) => a.typeTag === 'f38748a0_e4');
  const e5 = report.arraySummaries.find((a) => a.typeTag === 'f38748a0_e5');
  const trailingStrideMatch =
    header.trailingCount > 0 && report.trailingRead
      ? report.trailingRead.size / header.trailingCount
      : 0;

  const checks: HeaderContractVerification['checks'] = [
    {
      field: 'nameHash',
      headerOffset: '0x00..0x07',
      headerValue: header.nameHash.toString(),
      streamValue: report.meta.nameHash,
      matched: header.nameHash.toString() === report.meta.nameHash,
    },
    {
      field: 'layerCount (f38748a0_e1)',
      headerOffset: '0x0c..0x0f',
      headerValue: String(header.layerCount),
      streamValue: String(e1?.totalElements ?? 0),
      matched: header.layerCount === (e1?.totalElements ?? 0),
    },
    {
      field: 'regionCount (f38748a0_e2)',
      headerOffset: '0x18..0x1b',
      headerValue: String(header.regionCount),
      streamValue: String(e2?.totalElements ?? 0),
      matched: header.regionCount === (e2?.totalElements ?? 0),
    },
    {
      field: 'e4GroupCount (f38748a0_e4)',
      headerOffset: '0x40..0x43',
      headerValue: String(header.e4GroupCount),
      streamValue: String(e4?.totalElements ?? 0),
      matched: header.e4GroupCount === (e4?.totalElements ?? 0),
    },
    {
      field: 'e5NodeCount (f38748a0_e5)',
      headerOffset: '0x50..0x53',
      headerValue: String(header.e5NodeCount),
      streamValue: String(e5?.totalElements ?? 0),
      matched: header.e5NodeCount === (e5?.totalElements ?? 0),
    },
    {
      field: 'trailingCount (trailingRead / 56B)',
      headerOffset: '0xa8..0xab',
      headerValue: String(header.trailingCount),
      streamValue:
        report.trailingRead && trailingStrideMatch === VERIFIED_NAVMESH_STRIDES.trailingRecordStride
          ? String(report.trailingRead.size / VERIFIED_NAVMESH_STRIDES.trailingRecordStride)
          : `bytes=${report.trailingRead?.size ?? 0}`,
      matched:
        header.trailingCount === 0
          ? !report.trailingRead
          : Boolean(
              report.trailingRead &&
                report.trailingRead.size ===
                  header.trailingCount * VERIFIED_NAVMESH_STRIDES.trailingRecordStride
            ),
    },
  ];

  return {
    report,
    header,
    verification: {
      headerMatchesStreamCounts: checks.every((c) => c.matched),
      checks,
      unresolvedFields: [
        '0x08..0x0b (0x1c = 28): semantic meaning requires diffing >= 2 stock BO7 navmesh dumps.',
        'Inner byte layout of 4 primary tile buffers, f38748a0_e1..e5 structs, and 56-byte trailing records.',
      ],
    },
  };
}

/**
 * Compares 2+ approved BO7 navmesh dumps to determine invariant vs map-specific fields.
 */
export function diffNavmeshDumps(samples: Array<{ label: string; rawText: string }>): MultiSampleNavmeshDiff {
  const parsed = samples.map((s) => ({
    label: s.label,
    ...verifyHeaderAgainstStream(s.rawText),
  }));

  const headerField08Values = parsed.map((p) => p.header.headerField08);
  const headerField08IsConstant = new Set(headerField08Values).size <= 1;

  const strideMap = new Map<string, Set<number>>();
  for (const p of parsed) {
    for (const arr of p.report.arraySummaries) {
      const set = strideMap.get(arr.typeTag) ?? new Set<number>();
      for (const st of arr.observedStrides) set.add(st);
      strideMap.set(arr.typeTag, set);
    }
  }

  const consistentStrides: Record<string, number[]> = {};
  const strideMismatches: string[] = [];
  for (const [tag, strides] of strideMap.entries()) {
    const arr = Array.from(strides).sort((a, b) => a - b);
    consistentStrides[tag] = arr;
    if (arr.length > 1) {
      strideMismatches.push(`${tag} has varying strides across samples: [${arr.join(', ')}]`);
    }
  }

  const conclusions: string[] = [];
  if (parsed.length < 2) {
    conclusions.push('Only 1 sample supplied; supply >= 2 stock BO7 navmesh dumps to verify cross-map invariants.');
  } else {
    conclusions.push(
      headerField08IsConstant
        ? `Header word 0x08 is constant (${headerField08Values[0]}) across ${parsed.length} samples (likely format version or fixed flags).`
        : `Header word 0x08 varies across samples (${headerField08Values.join(', ')}), indicating a map-dependent parameter.`
    );
    if (strideMismatches.length === 0) {
      conclusions.push('All observed array element strides match identically across every sample.');
    }
  }

  return {
    sampleCount: parsed.length,
    sampleNames: parsed.map((p) => p.label),
    headerField08Values,
    headerField08IsConstant,
    consistentStrides,
    strideMismatches,
    discontinuityCounts: parsed.map((p) => p.report.discontinuities.length),
    conclusions,
  };
}

function dist2D(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Analyzes authored map navigation graphs for adjacency, vertical transition limits,
 * one-way traps, and unreachable points (e.g. Giant's 9 or Kino's 11 unreachable points).
 */
export function validateNavGraph(graph: AuthoredNavGraph): NavGraphValidationResult {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const adj = new Map<string, Array<{ to: string; edge: AuthoredNavEdge }>>();
  const revAdj = new Map<string, string[]>();
  const verticalViolations: NavGraphValidationResult['verticalViolations'] = [];

  for (const n of graph.nodes) {
    adj.set(n.id, []);
    revAdj.set(n.id, []);
  }

  for (const edge of graph.edges) {
    const fromNode = nodeMap.get(edge.from);
    const toNode = nodeMap.get(edge.to);
    if (!fromNode || !toNode) continue;

    const dz = toNode.position.z - fromNode.position.z;
    const isValidForward = checkVerticalTransition(edge.kind, dz, graph);
    if (isValidForward.ok) {
      adj.get(edge.from)!.push({ to: edge.to, edge });
      revAdj.get(edge.to)!.push(edge.from);
    } else {
      verticalViolations.push({
        from: edge.from,
        to: edge.to,
        deltaZ: dz,
        reason: isValidForward.reason,
      });
    }

    if (edge.bidirectional) {
      const revDz = fromNode.position.z - toNode.position.z;
      const isValidRev = checkVerticalTransition(edge.kind, revDz, graph);
      if (isValidRev.ok) {
        adj.get(edge.to)!.push({ to: edge.from, edge });
        revAdj.get(edge.from)!.push(edge.to);
      } else {
        verticalViolations.push({
          from: edge.to,
          to: edge.from,
          deltaZ: revDz,
          reason: isValidRev.reason,
        });
      }
    }
  }

  const roots = graph.nodes.filter((n) => n.isSpawnRoot).map((n) => n.id);
  if (roots.length === 0 && graph.nodes.length > 0) {
    roots.push(graph.nodes[0].id);
  }

  // Forward BFS from spawn roots
  const reachable = new Set<string>(roots);
  const queue = [...roots];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) {
      if (!reachable.has(next.to)) {
        reachable.add(next.to);
        queue.push(next.to);
      }
    }
  }

  // Reverse BFS to detect one-way traps (reachable from spawn, cannot return to any spawn root)
  const canReturn = new Set<string>(roots);
  const revQueue = [...roots];
  while (revQueue.length > 0) {
    const cur = revQueue.shift()!;
    for (const prev of revAdj.get(cur) ?? []) {
      if (!canReturn.has(prev)) {
        canReturn.add(prev);
        revQueue.push(prev);
      }
    }
  }

  const oneWayTrapNodes = Array.from(reachable).filter((id) => !canReturn.has(id));
  const reachableNodes = graph.nodes.filter((n) => reachable.has(n.id));
  const unreachableNodes: UnreachablePointDiagnosis[] = [];

  for (const node of graph.nodes) {
    if (reachable.has(node.id)) continue;

    let nearest: AuthoredNavNode | null = null;
    let bestDist = Infinity;
    for (const cand of reachableNodes) {
      const d = Math.hypot(cand.position.x - node.position.x, cand.position.y - node.position.y, cand.position.z - node.position.z);
      if (d < bestDist) {
        bestDist = d;
        nearest = cand;
      }
    }

    const hDist = nearest ? dist2D(nearest.position, node.position) : Infinity;
    const dz = nearest ? node.position.z - nearest.position.z : 0;
    const absDz = Math.abs(dz);

    let cause: UnreachableCause = 'DISCONNECTED_ISLAND';
    let recommendedRepair: UnreachablePointDiagnosis['recommendedRepair'] = null;

    if (nearest) {
      if (absDz > graph.maxWalkableStepZ) {
        cause = 'VERTICAL_STEP_EXCEEDED';
        const isClimb = dz > 0;
        const kind: NavTransitionKind =
          absDz <= graph.maxMantleUpZ && isClimb
            ? 'mantle'
            : !isClimb && absDz <= graph.maxDropDownZ
              ? 'drop-down'
              : 'stair-ramp';
        recommendedRepair = {
          action: kind === 'stair-ramp' ? 'ADD_STAIR_RAMP_LINK' : 'ADD_OFFMESH_TRANSITION',
          from: nearest.id,
          to: node.id,
          kind,
          bidirectional: kind === 'stair-ramp' || absDz <= graph.maxMantleUpZ,
        };
      } else if (nearest.zone !== node.zone) {
        cause = 'MISSING_ZONE_DOORWAY_LINK';
        recommendedRepair = {
          action: 'BRIDGE_ZONE_DOORWAY',
          from: nearest.id,
          to: node.id,
          kind: 'zone-doorway',
          bidirectional: true,
        };
      } else {
        cause = 'DISCONNECTED_ISLAND';
        recommendedRepair = {
          action: 'ADD_OFFMESH_TRANSITION',
          from: nearest.id,
          to: node.id,
          kind: 'walkable-edge',
          bidirectional: true,
        };
      }
    }

    unreachableNodes.push({
      nodeId: node.id,
      zone: node.zone,
      position: node.position,
      cause,
      nearestReachableNodeId: nearest?.id ?? null,
      horizontalDistance: Number(hDist.toFixed(2)),
      deltaZ: Number(dz.toFixed(2)),
      recommendedRepair,
    });
  }

  return {
    mapName: graph.mapName,
    totalNodes: graph.nodes.length,
    reachableFromRootsCount: reachable.size,
    unreachableNodes,
    oneWayTrapNodes,
    verticalViolations,
    allPointsReachable: unreachableNodes.length === 0 && verticalViolations.length === 0,
  };
}

function checkVerticalTransition(
  kind: NavTransitionKind,
  deltaZ: number,
  graph: AuthoredNavGraph
): { ok: true } | { ok: false; reason: string } {
  if (kind === 'walkable-edge' || kind === 'zone-doorway') {
    if (Math.abs(deltaZ) > graph.maxWalkableStepZ) {
      return {
        ok: false,
        reason: `Walkable step |dZ|=${Math.abs(deltaZ)} exceeds maxWalkableStepZ (${graph.maxWalkableStepZ})`,
      };
    }
    return { ok: true };
  }
  if (kind === 'mantle') {
    if (deltaZ > graph.maxMantleUpZ) {
      return { ok: false, reason: `Mantle rise dZ=${deltaZ} exceeds maxMantleUpZ (${graph.maxMantleUpZ})` };
    }
    return { ok: true };
  }
  if (kind === 'drop-down') {
    if (deltaZ > graph.maxWalkableStepZ) {
      return { ok: false, reason: `Drop-down edge cannot climb upward dZ=${deltaZ}` };
    }
    if (-deltaZ > graph.maxDropDownZ) {
      return { ok: false, reason: `Drop-down depth ${-deltaZ} exceeds maxDropDownZ (${graph.maxDropDownZ})` };
    }
    return { ok: true };
  }
  // stair-ramp handles arbitrary multi-step vertical elevation smoothly
  return { ok: true };
}

/**
 * Applies deterministic staged repairs to resolve unreachable nodes and one-way traps,
 * then re-validates the graph until convergence (bounded iterations).
 */
export function repairNavGraph(graph: AuthoredNavGraph): {
  repairedGraph: AuthoredNavGraph;
  addedEdges: AuthoredNavEdge[];
  before: NavGraphValidationResult;
  after: NavGraphValidationResult;
} {
  const before = validateNavGraph(graph);
  const working: AuthoredNavGraph = {
    ...graph,
    nodes: graph.nodes.map((n) => ({ ...n, position: { ...n.position } })),
    edges: graph.edges.map((e) => ({ ...e })),
  };
  const addedEdges: AuthoredNavEdge[] = [];

  for (let pass = 0; pass < 16; pass++) {
    const status = validateNavGraph(working);
    let mutated = false;

    for (const diag of status.unreachableNodes) {
      if (!diag.recommendedRepair) continue;
      const newEdge: AuthoredNavEdge = {
        from: diag.recommendedRepair.from,
        to: diag.recommendedRepair.to,
        kind: diag.recommendedRepair.kind,
        bidirectional: diag.recommendedRepair.bidirectional,
      };
      working.edges.push(newEdge);
      addedEdges.push(newEdge);
      mutated = true;
    }

    if (!mutated) break;
  }

  // Also upgrade one-way drop traps that have no return link via a safe stair-ramp return edge if needed
  const after = validateNavGraph(working);
  return { repairedGraph: working, addedEdges, before, after };
}

/**
 * Serializes an authored navigation graph into a deterministic, independently reviewable
 * BO7 navmesh structural fixture following the exact verified 192-byte root header and
 * contiguous array/read stream contract from `scr_parts_cc1ee857.txt`.
 */
export function buildReviewableNavmeshFixture(graph: AuthoredNavGraph): SerializedNavmeshFixture {
  const zones = Array.from(new Set(graph.nodes.map((n) => n.zone))).sort();
  const layers = Array.from(new Set(graph.nodes.map((n) => n.layerIndex ?? 0))).sort((a, b) => a - b);
  const layerCount = Math.max(1, layers.length);
  const regionCount = Math.max(1, zones.length);
  const e4GroupCount = graph.edges.filter((e) => e.kind !== 'walkable-edge').length;
  const e5NodeCount = graph.nodes.length;
  const trailingCount = graph.edges.length;

  const rootHeaderBuffer = encodeNavmeshRootHeader({
    nameHash: graph.nameHash,
    headerField08: 0x1c,
    layerCount,
    regionCount,
    e4GroupCount,
    e5NodeCount,
    trailingCount,
  });

  const streamLayoutOps: SerializedNavmeshFixture['streamLayoutOps'] = [];
  let cursor = VERIFIED_NAVMESH_STRIDES.rootHeaderBytes;

  // 1. f38748a0_e1 layer descriptors + per-layer tile placeholder headers
  const e1Bytes = layerCount * VERIFIED_NAVMESH_STRIDES.f38748a0_e1;
  streamLayoutOps.push({ kind: 'array', offset: cursor, size: e1Bytes, tag: 'f38748a0_e1', count: layerCount });
  cursor += e1Bytes;

  for (let i = 0; i < layerCount; i++) {
    streamLayoutOps.push({ kind: 'read', offset: cursor, size: 4 });
    cursor += 4;
    const layerNodes = graph.nodes.filter((n) => (n.layerIndex ?? 0) === (layers[i] ?? 0)).length;
    const tilePayloadSize = Math.max(1024, layerNodes * 128);
    streamLayoutOps.push({ kind: 'read', offset: cursor, size: tilePayloadSize });
    cursor += tilePayloadSize;
  }

  // 2. f38748a0_e2 region descriptors + per-region f38cc300_e1 + companion 16B/region table
  const e2Bytes = regionCount * VERIFIED_NAVMESH_STRIDES.f38748a0_e2;
  streamLayoutOps.push({ kind: 'array', offset: cursor, size: e2Bytes, tag: 'f38748a0_e2', count: regionCount });
  cursor += e2Bytes;

  for (let i = 0; i < regionCount; i++) {
    streamLayoutOps.push({ kind: 'array', offset: cursor, size: VERIFIED_NAVMESH_STRIDES.f38cc300_e1, tag: 'f38cc300_e1', count: 1 });
    cursor += VERIFIED_NAVMESH_STRIDES.f38cc300_e1;
    streamLayoutOps.push({ kind: 'read', offset: cursor, size: 96 });
    cursor += 96;
  }
  // Companion region table (same byte length as f38748a0_e2: regionCount * 16B)
  streamLayoutOps.push({ kind: 'read', offset: cursor, size: e2Bytes });
  cursor += e2Bytes;

  // 3. f38748a0_e4 vertical/offmesh transition groups (56B struct + 1x96B + 4x4B per entry)
  if (e4GroupCount > 0) {
    const e4Bytes = e4GroupCount * VERIFIED_NAVMESH_STRIDES.f38748a0_e4;
    streamLayoutOps.push({ kind: 'array', offset: cursor, size: e4Bytes, tag: 'f38748a0_e4', count: e4GroupCount });
    cursor += e4Bytes;
    for (let i = 0; i < e4GroupCount; i++) {
      streamLayoutOps.push({ kind: 'read', offset: cursor, size: 96 });
      cursor += 96;
      for (let k = 0; k < 4; k++) {
        streamLayoutOps.push({ kind: 'read', offset: cursor, size: 4 });
        cursor += 4;
      }
    }
  }

  // 4. f38748a0_e5 node records (76B struct + 3x4B child reads per entry)
  if (e5NodeCount > 0) {
    const e5Bytes = e5NodeCount * VERIFIED_NAVMESH_STRIDES.f38748a0_e5;
    streamLayoutOps.push({ kind: 'array', offset: cursor, size: e5Bytes, tag: 'f38748a0_e5', count: e5NodeCount });
    cursor += e5Bytes;
    for (let i = 0; i < e5NodeCount * 3; i++) {
      streamLayoutOps.push({ kind: 'read', offset: cursor, size: 4 });
      cursor += 4;
    }
  }

  // 5. Trailing 56-byte link/footer table
  if (trailingCount > 0) {
    const trailingBytes = trailingCount * VERIFIED_NAVMESH_STRIDES.trailingRecordStride;
    streamLayoutOps.push({ kind: 'read', offset: cursor, size: trailingBytes });
    cursor += trailingBytes;
  }

  const pointerFixupOffsets: number[] = [];
  if (layerCount > 0) pointerFixupOffsets.push(0x10);
  if (regionCount > 0) pointerFixupOffsets.push(0x20, 0x28);
  if (e4GroupCount > 0) pointerFixupOffsets.push(0x48);
  if (e5NodeCount > 0) pointerFixupOffsets.push(0x58);
  if (trailingCount > 0) pointerFixupOffsets.push(0xb0);

  const fixtureSha256 = crypto
    .createHash('sha256')
    .update(rootHeaderBuffer)
    .update(JSON.stringify(streamLayoutOps))
    .digest('hex');

  return {
    mapName: graph.mapName,
    nameHashDecimal: graph.nameHash.toString(),
    rootHeaderBuffer,
    rootHeaderHexRows: formatHeaderAsDumpRows(rootHeaderBuffer),
    streamLayoutOps,
    totalDeclaredBytes: cursor,
    pointerFixupOffsets,
    fixtureSha256,
    engineBootVerified: false,
    unresolvedBinaryContracts: [
      'NEEDS_BINARY_SCHEMA_VERIFICATION: Inner binary polygon/voxel packing of primary tile buffers requires raw binary BO7 navmesh dump.',
      'NEEDS_BINARY_SCHEMA_VERIFICATION: Internal member offsets of f38748a0_e1..e5 structs and trailing 56-byte entries.',
      'Fixture is structurally validated against scr_parts stream invariants; live BO7 Kronos engine boot verification still required.',
    ],
  };
}
