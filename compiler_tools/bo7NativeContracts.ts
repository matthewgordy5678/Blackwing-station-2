import crypto from 'node:crypto';

export type NativeContractId =
  | 'xmodel_header'
  | 'gfxworld_geometry'
  | 'material_serialization'
  | 'clipmap_havok_hknpshape'
  | 'xfileblock_stream_order'
  | 'zombies_script_vm_bytecode';

export type NativeContractStatus = 'UNVERIFIED_CONTRACT' | 'VERIFIED_FROM_EVIDENCE';

export interface NativeContractRecord {
  contractId: NativeContractId;
  label: string;
  status: NativeContractStatus;
  evidenceSha256: string | null;
  sourceRef: string;
  verifiedAt: string | null;
  verifiedFields: Record<string, unknown>;
  errors: string[];
  missingFields: string[];
}

export interface EvidenceSubmission {
  contractId: NativeContractId;
  sourceRef: string;
  payload: Record<string, unknown>;
}

export interface EvidenceEvaluationResult {
  record: NativeContractRecord;
  duplicateSkipped: boolean;
  existingRef?: string;
}

export const NATIVE_CONTRACT_ORDER: readonly NativeContractId[] = [
  'xmodel_header',
  'gfxworld_geometry',
  'material_serialization',
  'clipmap_havok_hknpshape',
  'xfileblock_stream_order',
  'zombies_script_vm_bytecode',
] as const;

export const NATIVE_CONTRACT_META: Record<
  NativeContractId,
  { label: string; missingRequirement: string }
> = {
  xmodel_header: {
    label: 'Native xmodel headers',
    missingRequirement:
      'Approved stock BO7 xmodel dump with type_hash, num_lods, num_bones, num_surfs, lod_distances, and finite bounds',
  },
  gfxworld_geometry: {
    label: 'Native gfxworld geometry layouts',
    missingRequirement:
      'Approved stock BO7 gfxworld dump with type_hash, vertex_stream_stride, vertex_count, index_count, surface_count, and cell_count',
  },
  material_serialization: {
    label: 'Material serialization',
    missingRequirement:
      'Approved stock BO7 material dump with type_hash, techset_name, texture_table_count, constant_buffer_size, and state_bits_count',
  },
  clipmap_havok_hknpshape: {
    label: 'Clipmap & Havok 2024 hknpShape layouts',
    missingRequirement:
      'Approved stock BO7 clipmap / Havok 2024 hknpShape TAG0/SDKV dump with type_hash, havok_sdk_version, tile_count, and f3_flag=1',
  },
  xfileblock_stream_order: {
    label: 'XFileBlock stream ordering',
    missingRequirement:
      'Approved decrypted stock BO7 zone header dump with ordered XFileBlock names, block_sizes, and pointer fixup sentinel',
  },
  zombies_script_vm_bytecode: {
    label: 'Zombies script VM bytecode compatibility',
    missingRequirement:
      'Approved BO7 Zombies script VM dump with magic_header, vm_version, opcode_table_count, and non-overlapping export/import/string tables',
  },
};

export function createInitialNativeContracts(): NativeContractRecord[] {
  return NATIVE_CONTRACT_ORDER.map((contractId) => ({
    contractId,
    label: NATIVE_CONTRACT_META[contractId].label,
    status: 'UNVERIFIED_CONTRACT',
    evidenceSha256: null,
    sourceRef: 'awaiting-anti-evidence',
    verifiedAt: null,
    verifiedFields: {},
    errors: [],
    missingFields: [NATIVE_CONTRACT_META[contractId].missingRequirement],
  }));
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

export function computeContractEvidenceHash(
  contractId: NativeContractId,
  payload: Record<string, unknown>,
): string {
  return crypto
    .createHash('sha256')
    .update(stableStringify({ contract_id: contractId, payload }))
    .digest('hex');
}

function parseU32(val: unknown): number | null {
  if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 0xffffffff) {
    return val;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim().toLowerCase();
    if (!trimmed) return null;
    const isHex = trimmed.startsWith('0x') || /[a-f]/.test(trimmed);
    const parsed = Number.parseInt(trimmed.replace(/^0x/, ''), isHex ? 16 : 10);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 0xffffffff) {
      return parsed;
    }
  }
  return null;
}

function isFiniteVec3(val: unknown): val is [number, number, number] {
  return (
    Array.isArray(val) &&
    val.length === 3 &&
    val.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

export function evaluateNativeFormatContract(
  submission: EvidenceSubmission,
  existingFingerprints: Record<string, string>,
): EvidenceEvaluationResult {
  const { contractId, sourceRef, payload } = submission;
  const meta = NATIVE_CONTRACT_META[contractId];
  const digest = computeContractEvidenceHash(contractId, payload);
  const now = new Date().toISOString();

  if (existingFingerprints[digest]) {
    return {
      duplicateSkipped: true,
      existingRef: existingFingerprints[digest],
      record: {
        contractId,
        label: meta.label,
        status: 'UNVERIFIED_CONTRACT',
        evidenceSha256: digest,
        sourceRef,
        verifiedAt: null,
        verifiedFields: {},
        errors: [],
        missingFields: [],
      },
    };
  }

  const errors: string[] = [];
  const missingFields: string[] = [];
  let verifiedFields: Record<string, unknown> = {};

  // Strict Evidence Integrity Guard: reject inferred, fabricated, synthetic, or observation-only payloads
  const BANNED_FABRICATED_HASHES = new Set(['0x2e4a7c91', '0xdeadbeef', '0x12345678', '0x00000000']);
  const rawTypeHash = typeof payload.type_hash === 'string' ? payload.type_hash.trim().toLowerCase() : '';
  if (BANNED_FABRICATED_HASHES.has(rawTypeHash)) {
    errors.push(`Fabricated/placeholder type_hash rejected (${rawTypeHash}); measured retail stock provenance required`);
  }
  if (
    payload.inferred === true ||
    payload.fabricated === true ||
    payload.synthetic === true ||
    payload.observation_only === true
  ) {
    errors.push('Inferred, synthetic, fabricated, or unattested observation-only payloads cannot be marked approved stock evidence');
  }
  if (payload.approved_stock_evidence !== true) {
    errors.push('Evidence packet is not marked approved_stock_evidence=true');
  }

  // Require real source SHA-256 hash, measured byte offsets, and reproducible decoder reference
  const srcSha = typeof payload.source_sha256 === 'string' ? payload.source_sha256.trim() : '';
  if (!/^[a-fA-F0-9]{64}$/.test(srcSha)) {
    missingFields.push('source_sha256 (64-char hex SHA-256 of inspected local retail file)');
  }
  const offsets = payload.measured_offsets;
  const hasValidOffsets =
    Boolean(offsets) &&
    typeof offsets === 'object' &&
    !Array.isArray(offsets) &&
    Object.keys(offsets as Record<string, unknown>).length > 0 &&
    Object.values(offsets as Record<string, unknown>).every(
      (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0,
    );
  if (!hasValidOffsets) {
    missingFields.push('measured_offsets (non-empty map of measured non-negative byte offsets)');
  }
  const decoder = typeof payload.reproducible_decoder === 'string' ? payload.reproducible_decoder.trim() : '';
  if (decoder.length < 3) {
    missingFields.push('reproducible_decoder (identifier of reproducible local decoder)');
  }

  switch (contractId) {
    case 'xmodel_header': {
      const th = parseU32(payload.type_hash);
      if (!th) missingFields.push('non-zero u32 type_hash');
      const numLods = payload.num_lods;
      const numBones = payload.num_bones;
      const numSurfs = payload.num_surfs;
      const lodDistances = payload.lod_distances;
      if (typeof numLods !== 'number' || !Number.isInteger(numLods) || numLods < 1 || numLods > 8) {
        errors.push('num_lods must be integer in [1..8]');
      }
      if (typeof numBones !== 'number' || !Number.isInteger(numBones) || numBones < 0 || numBones > 1024) {
        errors.push('num_bones must be integer in [0..1024]');
      }
      if (typeof numSurfs !== 'number' || !Number.isInteger(numSurfs) || numSurfs < 1 || numSurfs > 256) {
        errors.push('num_surfs must be integer in [1..256]');
      }
      if (!Array.isArray(lodDistances) || lodDistances.length === 0) {
        missingFields.push('lod_distances');
      } else {
        if (typeof numLods === 'number' && lodDistances.length !== numLods) {
          errors.push(`lod_distances length ${lodDistances.length} != num_lods ${numLods}`);
        }
        let prev = -1;
        for (let i = 0; i < lodDistances.length; i += 1) {
          const d = lodDistances[i];
          if (typeof d !== 'number' || !Number.isFinite(d) || d <= prev) {
            errors.push(`lod_distances[${i}] must be strictly increasing finite distance`);
            break;
          }
          prev = d;
        }
      }
      const bMin = payload.bounds_min;
      const bMax = payload.bounds_max;
      if (!isFiniteVec3(bMin) || !isFiniteVec3(bMax)) {
        missingFields.push('finite bounds_min/bounds_max');
      } else if ([0, 1, 2].some((a) => bMin[a] > bMax[a])) {
        errors.push('bounds_min exceeds bounds_max');
      }
      if (errors.length === 0 && missingFields.length === 0 && th) {
        verifiedFields = {
          type_hash: `0x${th.toString(16).padStart(8, '0')}`,
          num_lods: numLods,
          num_bones: numBones,
          num_surfs: numSurfs,
          lod_distances: lodDistances,
        };
      }
      break;
    }

    case 'gfxworld_geometry': {
      const th = parseU32(payload.type_hash);
      if (!th) missingFields.push('non-zero u32 type_hash');
      const stride = payload.vertex_stream_stride;
      const vcount = payload.vertex_count;
      const icount = payload.index_count;
      const scount = payload.surface_count;
      const ccount = payload.cell_count;
      if (typeof stride !== 'number' || !Number.isInteger(stride) || stride < 12 || stride > 256 || stride % 4 !== 0) {
        errors.push('vertex_stream_stride must be 4-byte aligned integer in [12..256]');
      }
      if (typeof vcount !== 'number' || !Number.isInteger(vcount) || vcount <= 0) {
        errors.push('vertex_count must be positive integer');
      }
      if (typeof icount !== 'number' || !Number.isInteger(icount) || icount <= 0 || icount % 3 !== 0) {
        errors.push('index_count must be positive multiple of 3');
      }
      if (typeof scount !== 'number' || !Number.isInteger(scount) || scount <= 0) {
        errors.push('surface_count must be positive integer');
      }
      if (typeof ccount !== 'number' || !Number.isInteger(ccount) || ccount <= 0) {
        errors.push('cell_count must be positive integer');
      }
      const wbMin = payload.world_bounds_min;
      const wbMax = payload.world_bounds_max;
      if (!isFiniteVec3(wbMin) || !isFiniteVec3(wbMax)) {
        missingFields.push('finite world_bounds_min/world_bounds_max');
      } else if ([0, 1, 2].some((a) => wbMin[a] > wbMax[a])) {
        errors.push('world_bounds_min exceeds world_bounds_max');
      }
      if (errors.length === 0 && missingFields.length === 0 && th && typeof icount === 'number') {
        const triCount = icount / 3;
        verifiedFields = {
          type_hash: `0x${th.toString(16).padStart(8, '0')}`,
          vertex_stream_stride: stride,
          vertex_count: vcount,
          triangle_count: triCount,
          surface_count: scount,
          cell_count: ccount,
          within_rtx3060_90fps_tri_budget: triCount <= 3_200_000,
        };
      }
      break;
    }

    case 'material_serialization': {
      const th = parseU32(payload.type_hash);
      if (!th) missingFields.push('non-zero u32 type_hash');
      const techset = payload.techset_name;
      const texCount = payload.texture_table_count;
      const cbSize = payload.constant_buffer_size;
      const stateBits = payload.state_bits_count;
      if (typeof techset !== 'string' || !techset.trim()) {
        missingFields.push('techset_name');
      }
      if (typeof texCount !== 'number' || !Number.isInteger(texCount) || texCount < 0 || texCount > 64) {
        errors.push('texture_table_count must be integer in [0..64]');
      }
      if (typeof cbSize !== 'number' || !Number.isInteger(cbSize) || cbSize < 0 || cbSize % 16 !== 0) {
        errors.push('constant_buffer_size must be 16-byte aligned non-negative integer');
      }
      if (typeof stateBits !== 'number' || !Number.isInteger(stateBits) || stateBits <= 0) {
        errors.push('state_bits_count must be positive integer');
      }
      if (errors.length === 0 && missingFields.length === 0 && th) {
        verifiedFields = {
          type_hash: `0x${th.toString(16).padStart(8, '0')}`,
          techset_name: techset,
          texture_table_count: texCount,
          constant_buffer_size: cbSize,
          state_bits_count: stateBits,
        };
      }
      break;
    }

    case 'clipmap_havok_hknpshape': {
      const th = parseU32(payload.type_hash);
      if (!th) missingFields.push('non-zero u32 type_hash');
      const sdkVer = payload.havok_sdk_version;
      const tileCount = payload.tile_count;
      const f3Flag = payload.f3_flag;
      let tag0Ok = payload.tag0_verified === true;
      if (typeof payload.tagfile_base64 === 'string' && payload.tagfile_base64.trim()) {
        const raw = Buffer.from(payload.tagfile_base64, 'base64');
        const head = raw.subarray(0, 64).toString('latin1');
        if (raw.length < 16 || !head.includes('TAG0') || !head.includes('SDKV')) {
          errors.push('Havok binary tagfile missing required TAG0/SDKV signatures');
        } else {
          tag0Ok = true;
        }
      } else if (!tag0Ok) {
        missingFields.push('tagfile_base64 (TAG0/SDKV) or tag0_verified=true');
      }
      if (typeof sdkVer !== 'string' || !sdkVer.includes('2024')) {
        errors.push('havok_sdk_version must confirm Havok 2024 runtime string');
      }
      if (typeof tileCount !== 'number' || !Number.isInteger(tileCount) || tileCount <= 0) {
        errors.push('tile_count must be positive integer');
      }
      if (f3Flag !== 1) {
        errors.push('f3_flag must be 1 for BO7 physics/collision manifest parity');
      }
      if (errors.length === 0 && missingFields.length === 0 && th) {
        verifiedFields = {
          type_hash: `0x${th.toString(16).padStart(8, '0')}`,
          havok_sdk_version: sdkVer,
          tile_count: tileCount,
          f3_flag: f3Flag,
          tag0_sdkv_verified: tag0Ok,
        };
      }
      break;
    }

    case 'xfileblock_stream_order': {
      const blockNames = payload.block_names;
      const blockSizes = payload.block_sizes;
      const sentinel = payload.pointer_sentinel;
      const rawTotal = payload.raw_stream_bytes;
      if (!Array.isArray(blockNames) || blockNames.length < 4 || !blockNames.every((b) => typeof b === 'string')) {
        missingFields.push('ordered block_names (at least 4 stream blocks)');
      } else if (new Set(blockNames).size !== blockNames.length) {
        errors.push('block_names contains duplicate block entries');
      }
      if (!Array.isArray(blockSizes) || blockSizes.length === 0) {
        missingFields.push('block_sizes');
      } else {
        if (Array.isArray(blockNames) && blockSizes.length !== blockNames.length) {
          errors.push(`block_sizes length ${blockSizes.length} != block_names length ${blockNames.length}`);
        }
        if (blockSizes.some((s) => typeof s !== 'number' || !Number.isInteger(s) || s < 0)) {
          errors.push('block_sizes must contain non-negative integers');
        } else if (typeof rawTotal === 'number' && rawTotal > 0) {
          const sum = (blockSizes as number[]).reduce((acc, n) => acc + n, 0);
          if (sum > rawTotal) errors.push(`sum(block_sizes)=${sum} exceeds raw_stream_bytes=${rawTotal}`);
        }
      }
      if (sentinel !== '0x70' && sentinel !== '0xFFFFFFFF' && sentinel !== '0xFFFFFFFFFFFFFFFF') {
        missingFields.push("pointer_sentinel ('0x70' | '0xFFFFFFFF' | '0xFFFFFFFFFFFFFFFF')");
      }
      if (errors.length === 0 && missingFields.length === 0 && Array.isArray(blockNames)) {
        const orderMap: Record<string, number> = {};
        blockNames.forEach((nm, i) => {
          orderMap[String(nm)] = i;
        });
        verifiedFields = {
          block_count: blockNames.length,
          block_order: orderMap,
          pointer_sentinel: sentinel,
        };
      }
      break;
    }

    case 'zombies_script_vm_bytecode': {
      const magic = payload.magic_header;
      const vmVer = payload.vm_version;
      const opCount = payload.opcode_table_count;
      const sections = payload.table_sections;
      const shipsRawGscc = payload.ships_raw_gscc_in_scripts_compiled === true;
      if (typeof magic !== 'string' || !magic.trim()) missingFields.push('magic_header');
      if (typeof vmVer !== 'number' || !Number.isInteger(vmVer) || vmVer <= 0) {
        errors.push('vm_version must be positive integer');
      }
      if (typeof opCount !== 'number' || !Number.isInteger(opCount) || opCount < 16) {
        errors.push('opcode_table_count must be integer >= 16');
      }
      if (shipsRawGscc) {
        errors.push('KRONOS-GSC-001 violation: cannot ship raw .gscc inside scripts/compiled/');
      }
      if (!Array.isArray(sections) || sections.length < 2) {
        missingFields.push('table_sections (export/import/string non-overlapping spans)');
      } else {
        const spans: Array<{ start: number; end: number; name: string }> = [];
        for (const sec of sections) {
          if (!sec || typeof sec !== 'object') {
            errors.push('Invalid section descriptor');
            continue;
          }
          const rec = sec as Record<string, unknown>;
          const off = rec.offset;
          const sz = rec.size;
          const nm = String(rec.name ?? 'unnamed');
          if (typeof off !== 'number' || !Number.isInteger(off) || off < 0 || typeof sz !== 'number' || !Number.isInteger(sz) || sz < 0) {
            errors.push(`section ${nm} has invalid offset/size`);
            continue;
          }
          spans.push({ start: off, end: off + sz, name: nm });
        }
        spans.sort((a, b) => a.start - b.start);
        for (let i = 1; i < spans.length; i += 1) {
          if (spans[i].start < spans[i - 1].end) {
            errors.push(`section ${spans[i].name} overlaps ${spans[i - 1].name}`);
          }
        }
      }
      if (errors.length === 0 && missingFields.length === 0) {
        verifiedFields = {
          magic_header: magic,
          vm_version: vmVer,
          opcode_table_count: opCount,
          section_count: Array.isArray(sections) ? sections.length : 0,
          kronos_gsc_001_clean: true,
        };
      }
      break;
    }
  }

  const ok = errors.length === 0 && missingFields.length === 0;
  return {
    duplicateSkipped: false,
    record: {
      contractId,
      label: meta.label,
      status: ok ? 'VERIFIED_FROM_EVIDENCE' : 'UNVERIFIED_CONTRACT',
      evidenceSha256: digest,
      sourceRef,
      verifiedAt: ok ? now : null,
      verifiedFields: ok ? verifiedFields : {},
      errors,
      missingFields,
    },
  };
}
