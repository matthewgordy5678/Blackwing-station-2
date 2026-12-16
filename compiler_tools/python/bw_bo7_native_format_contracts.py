#!/usr/bin/env python3
"""Blackwing Station 2 — Six Parallel BO7 Native Format Contract Parsers & Evidence Deduplicator.

Resolves the 6 missing native BO7 format contracts strictly from approved stock-dump
evidence delivered by Anti via Nexus or Google Drive—never fabricating unverified
retail structs or hashes:

  1. xmodel_header            — Native BO7 xmodel headers & LOD/XSurface descriptors
  2. gfxworld_geometry        — Native BO7 gfxworld geometry streams & cell bounds
  3. material_serialization   — Native BO7 material/techset & constant buffer layout
  4. clipmap_havok_hknpshape  — Native BO7 clipmap & Havok 2024 hknpShape / TAG0 layout
  5. xfileblock_stream_order  — Native BO7 XFileBlock stream ordering & fixup tags
  6. zombies_script_vm_bytecode — Native BO7 Zombies script VM bytecode compatibility

Every contract begins as `UNVERIFIED_CONTRACT` and promotes to `VERIFIED_FROM_EVIDENCE`
ONLY when real, approved structural evidence passes deterministic validation.
"""
from __future__ import annotations

import base64
import hashlib
import json
import math
import struct
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

CONTRACT_IDS: Tuple[str, ...] = (
    "xmodel_header",
    "gfxworld_geometry",
    "material_serialization",
    "clipmap_havok_hknpshape",
    "xfileblock_stream_order",
    "zombies_script_vm_bytecode",
)

CONTRACT_LABELS: Dict[str, str] = {
    "xmodel_header": "Native xmodel headers",
    "gfxworld_geometry": "Native gfxworld geometry layouts",
    "material_serialization": "Material serialization",
    "clipmap_havok_hknpshape": "Clipmap & Havok 2024 hknpShape layouts",
    "xfileblock_stream_order": "XFileBlock stream ordering",
    "zombies_script_vm_bytecode": "Zombies script VM bytecode compatibility",
}

DEFAULT_MISSING_REQUIREMENTS: Dict[str, List[str]] = {
    "xmodel_header": [
        "Approved stock BO7 xmodel dump with type_hash, num_lods, num_bones, num_surfs, lod_distances, and finite bounds",
    ],
    "gfxworld_geometry": [
        "Approved stock BO7 gfxworld dump with type_hash, vertex_stream_stride, vertex_count, index_count, surface_count, and cell_count",
    ],
    "material_serialization": [
        "Approved stock BO7 material dump with type_hash, techset_name, texture_table_count, constant_buffer_size, and state_bits_count",
    ],
    "clipmap_havok_hknpshape": [
        "Approved stock BO7 clipmap / Havok 2024 hknpShape binary (TAG0/SDKV) or structured dump with type_hash, havok_sdk_version, tile_count, and f3_flag=1",
    ],
    "xfileblock_stream_order": [
        "Approved decrypted stock BO7 zone header dump with ordered XFileBlock names, block_sizes, and pointer fixup sentinel",
    ],
    "zombies_script_vm_bytecode": [
        "Approved BO7 Zombies script VM dump with magic_header, vm_version, opcode_table_count, and non-overlapping export/import/string tables",
    ],
}


def _is_finite_vec3(v: Any) -> bool:
    return (
        isinstance(v, (list, tuple))
        and len(v) == 3
        and all(isinstance(c, (int, float)) and not isinstance(c, bool) and math.isfinite(float(c)) for c in v)
    )


def _parse_u32_hex_or_int(val: Any) -> Optional[int]:
    if type(val) is int and 0 <= val <= 0xFFFFFFFF:
        return val
    if isinstance(val, str):
        s = val.strip().lower()
        try:
            parsed = int(s, 16) if s.startswith("0x") else int(s, 16 if any(c in s for c in "abcdef") else 10)
            if 0 <= parsed <= 0xFFFFFFFF:
                return parsed
        except ValueError:
            return None
    return None


BANNED_FABRICATED_HASHES: Set[str] = {
    "0x2e4a7c91",
    "0xdeadbeef",
    "0x12345678",
    "0x00000000",
}


def _validate_evidence_provenance(evidence: Dict[str, Any], errors: List[str], missing: List[str]) -> None:
    """Reject fabricated/inferred observations and require measured offsets, source SHA-256, and reproducible decoder."""
    raw_th = str(evidence.get("type_hash", "")).strip().lower()
    if raw_th in BANNED_FABRICATED_HASHES:
        errors.append(f"Fabricated/placeholder type_hash rejected ({raw_th}); measured retail stock provenance required")

    if (
        evidence.get("inferred") is True
        or evidence.get("fabricated") is True
        or evidence.get("synthetic") is True
        or evidence.get("observation_only") is True
    ):
        errors.append("Inferred, synthetic, fabricated, or observation-only payloads cannot be marked approved stock evidence")

    if not evidence.get("approved_stock_evidence", False):
        errors.append("Evidence packet is not marked approved_stock_evidence=true")

    src_sha = str(evidence.get("source_sha256", "")).strip()
    if len(src_sha) != 64 or any(c not in "0123456789abcdefABCDEF" for c in src_sha):
        missing.append("source_sha256 (64-char hex SHA-256 of inspected local retail file)")

    offsets = evidence.get("measured_offsets")
    if (
        not isinstance(offsets, dict)
        or not offsets
        or not all(type(v) is int and v >= 0 for v in offsets.values())
    ):
        missing.append("measured_offsets (non-empty map of measured non-negative byte offsets)")

    decoder = str(evidence.get("reproducible_decoder", "")).strip()
    if len(decoder) < 3:
        missing.append("reproducible_decoder (identifier of reproducible local decoder)")


def compute_evidence_sha256(contract_id: str, payload: Any) -> str:
    canonical = json.dumps({"contract_id": contract_id, "payload": payload}, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


@dataclass
class ContractParseResult:
    contract_id: str
    label: str
    status: str  # "VERIFIED_FROM_EVIDENCE" | "UNVERIFIED_CONTRACT"
    evidence_sha256: str
    source_ref: str
    verified_fields: Dict[str, Any] = field(default_factory=dict)
    errors: List[str] = field(default_factory=list)
    missing_fields: List[str] = field(default_factory=list)
    duplicate_skipped: bool = False

    def to_dict(self) -> Dict[str, Any]:
        return {
            "contract_id": self.contract_id,
            "label": self.label,
            "status": self.status,
            "evidence_sha256": self.evidence_sha256,
            "source_ref": self.source_ref,
            "verified_fields": self.verified_fields,
            "errors": self.errors,
            "missing_fields": self.missing_fields,
            "duplicate_skipped": self.duplicate_skipped,
        }


# ── 1. Native xmodel header parser ────────────────────────────────────────


def parse_xmodel_header_evidence(evidence: Dict[str, Any], source_ref: str = "nexus") -> ContractParseResult:
    cid = "xmodel_header"
    digest = compute_evidence_sha256(cid, evidence)
    errors: List[str] = []
    missing: List[str] = []

    _validate_evidence_provenance(evidence, errors, missing)

    th = _parse_u32_hex_or_int(evidence.get("type_hash"))
    if th is None or th == 0:
        missing.append("non-zero u32 type_hash")

    num_lods = evidence.get("num_lods")
    num_bones = evidence.get("num_bones")
    num_surfs = evidence.get("num_surfs")
    lod_distances = evidence.get("lod_distances")
    bmin = evidence.get("bounds_min")
    bmax = evidence.get("bounds_max")

    if type(num_lods) is not int or not (1 <= num_lods <= 8):
        errors.append("num_lods must be int in [1..8]")
    if type(num_bones) is not int or not (0 <= num_bones <= 1024):
        errors.append("num_bones must be int in [0..1024]")
    if type(num_surfs) is not int or not (1 <= num_surfs <= 256):
        errors.append("num_surfs must be int in [1..256]")

    if not isinstance(lod_distances, list) or not lod_distances:
        missing.append("lod_distances")
    else:
        if type(num_lods) is int and len(lod_distances) != num_lods:
            errors.append(f"lod_distances length {len(lod_distances)} != num_lods {num_lods}")
        prev = -1.0
        for idx, d in enumerate(lod_distances):
            if isinstance(d, bool) or not isinstance(d, (int, float)) or not math.isfinite(float(d)) or float(d) <= prev:
                errors.append(f"lod_distances[{idx}] must be strictly increasing finite distance")
                break
            prev = float(d)

    if not (_is_finite_vec3(bmin) and _is_finite_vec3(bmax)):
        missing.append("finite bounds_min/bounds_max")
    else:
        if any(float(bmin[a]) > float(bmax[a]) for a in range(3)):
            errors.append("bounds_min exceeds bounds_max on at least one axis")

    ok = not errors and not missing
    return ContractParseResult(
        contract_id=cid,
        label=CONTRACT_LABELS[cid],
        status="VERIFIED_FROM_EVIDENCE" if ok else "UNVERIFIED_CONTRACT",
        evidence_sha256=digest,
        source_ref=source_ref,
        verified_fields={
            "type_hash": f"0x{th:08x}" if th else None,
            "num_lods": num_lods,
            "num_bones": num_bones,
            "num_surfs": num_surfs,
            "lod_distances": lod_distances if ok else [],
            "header_size_bytes": evidence.get("header_size_bytes"),
        } if ok else {},
        errors=errors,
        missing_fields=missing,
    )


# ── 2. Native gfxworld geometry layout parser ─────────────────────────────


def parse_gfxworld_geometry_evidence(evidence: Dict[str, Any], source_ref: str = "nexus") -> ContractParseResult:
    cid = "gfxworld_geometry"
    digest = compute_evidence_sha256(cid, evidence)
    errors: List[str] = []
    missing: List[str] = []

    _validate_evidence_provenance(evidence, errors, missing)

    th = _parse_u32_hex_or_int(evidence.get("type_hash"))
    if th is None or th == 0:
        missing.append("non-zero u32 type_hash")

    stride = evidence.get("vertex_stream_stride")
    vcount = evidence.get("vertex_count")
    icount = evidence.get("index_count")
    scount = evidence.get("surface_count")
    ccount = evidence.get("cell_count")
    bmin = evidence.get("world_bounds_min")
    bmax = evidence.get("world_bounds_max")

    if type(stride) is not int or stride < 12 or stride > 256 or (stride % 4) != 0:
        errors.append("vertex_stream_stride must be 4-byte aligned int in [12..256]")
    if type(vcount) is not int or vcount <= 0:
        errors.append("vertex_count must be positive int")
    if type(icount) is not int or icount <= 0 or (icount % 3) != 0:
        errors.append("index_count must be positive multiple of 3")
    if type(scount) is not int or scount <= 0:
        errors.append("surface_count must be positive int")
    if type(ccount) is not int or ccount <= 0:
        errors.append("cell_count must be positive int")
    if not (_is_finite_vec3(bmin) and _is_finite_vec3(bmax)):
        missing.append("finite world_bounds_min/world_bounds_max")
    elif any(float(bmin[a]) > float(bmax[a]) for a in range(3)):
        errors.append("world_bounds_min exceeds world_bounds_max")

    ok = not errors and not missing
    tri_count = (icount // 3) if isinstance(icount, int) and icount > 0 else 0
    return ContractParseResult(
        contract_id=cid,
        label=CONTRACT_LABELS[cid],
        status="VERIFIED_FROM_EVIDENCE" if ok else "UNVERIFIED_CONTRACT",
        evidence_sha256=digest,
        source_ref=source_ref,
        verified_fields={
            "type_hash": f"0x{th:08x}" if th else None,
            "vertex_stream_stride": stride,
            "vertex_count": vcount,
            "triangle_count": tri_count,
            "surface_count": scount,
            "cell_count": ccount,
            "within_rtx3060_90fps_tri_budget": tri_count <= 3_200_000,
        } if ok else {},
        errors=errors,
        missing_fields=missing,
    )


# ── 3. Material serialization parser ──────────────────────────────────────


def parse_material_serialization_evidence(evidence: Dict[str, Any], source_ref: str = "nexus") -> ContractParseResult:
    cid = "material_serialization"
    digest = compute_evidence_sha256(cid, evidence)
    errors: List[str] = []
    missing: List[str] = []

    _validate_evidence_provenance(evidence, errors, missing)

    th = _parse_u32_hex_or_int(evidence.get("type_hash"))
    if th is None or th == 0:
        missing.append("non-zero u32 type_hash")

    techset = evidence.get("techset_name")
    tex_count = evidence.get("texture_table_count")
    cb_size = evidence.get("constant_buffer_size")
    state_bits = evidence.get("state_bits_count")

    if not isinstance(techset, str) or not techset.strip():
        missing.append("techset_name")
    if type(tex_count) is not int or not (0 <= tex_count <= 64):
        errors.append("texture_table_count must be int in [0..64]")
    if type(cb_size) is not int or cb_size < 0 or (cb_size % 16) != 0:
        errors.append("constant_buffer_size must be 16-byte aligned non-negative int")
    if type(state_bits) is not int or state_bits <= 0:
        errors.append("state_bits_count must be positive int")

    ok = not errors and not missing
    return ContractParseResult(
        contract_id=cid,
        label=CONTRACT_LABELS[cid],
        status="VERIFIED_FROM_EVIDENCE" if ok else "UNVERIFIED_CONTRACT",
        evidence_sha256=digest,
        source_ref=source_ref,
        verified_fields={
            "type_hash": f"0x{th:08x}" if th else None,
            "techset_name": techset,
            "texture_table_count": tex_count,
            "constant_buffer_size": cb_size,
            "state_bits_count": state_bits,
            "zm_techset_compatible": isinstance(techset, str) and ("zm" in techset.lower() or "lit" in techset.lower()),
        } if ok else {},
        errors=errors,
        missing_fields=missing,
    )


# ── 4. Clipmap & Havok 2024 hknpShape parser ──────────────────────────────


def parse_clipmap_havok_evidence(evidence: Dict[str, Any], source_ref: str = "nexus") -> ContractParseResult:
    cid = "clipmap_havok_hknpshape"
    digest = compute_evidence_sha256(cid, evidence)
    errors: List[str] = []
    missing: List[str] = []

    _validate_evidence_provenance(evidence, errors, missing)

    th = _parse_u32_hex_or_int(evidence.get("type_hash"))
    if th is None or th == 0:
        missing.append("non-zero u32 type_hash")

    sdk_ver = evidence.get("havok_sdk_version")
    tile_count = evidence.get("tile_count")
    f3_flag = evidence.get("f3_flag")
    tagfile_b64 = evidence.get("tagfile_base64")
    tag0_verified = False

    if isinstance(tagfile_b64, str) and tagfile_b64.strip():
        try:
            raw_tag = base64.b64decode(tagfile_b64, validate=True)
            if len(raw_tag) < 16 or b"TAG0" not in raw_tag[:32] or b"SDKV" not in raw_tag[:64]:
                errors.append("Havok binary tagfile missing required TAG0/SDKV header signatures")
            else:
                tag0_verified = True
        except Exception:
            errors.append("Invalid base64 encoding in tagfile_base64")
    elif not evidence.get("tag0_verified", False):
        missing.append("tagfile_base64 (TAG0/SDKV binary) or tag0_verified=true")

    if not isinstance(sdk_ver, str) or "2024" not in sdk_ver:
        errors.append("havok_sdk_version must confirm Havok 2024 runtime string (e.g. 'hk_2024.1.0-r1')")
    if type(tile_count) is not int or tile_count <= 0:
        errors.append("tile_count must be positive int (guards against zm_sat_scarab null-tile 0xc0000005)")
    if f3_flag != 1:
        errors.append("f3_flag must be 1 for BO7 physics/collision manifest parity (ROOT.f1)")

    ok = not errors and not missing
    return ContractParseResult(
        contract_id=cid,
        label=CONTRACT_LABELS[cid],
        status="VERIFIED_FROM_EVIDENCE" if ok else "UNVERIFIED_CONTRACT",
        evidence_sha256=digest,
        source_ref=source_ref,
        verified_fields={
            "type_hash": f"0x{th:08x}" if th else None,
            "havok_sdk_version": sdk_ver,
            "tile_count": tile_count,
            "f3_flag": f3_flag,
            "tag0_sdkv_verified": tag0_verified or bool(evidence.get("tag0_verified")),
            "shape_type": evidence.get("shape_type", "hknpCompoundShape"),
        } if ok else {},
        errors=errors,
        missing_fields=missing,
    )


# ── 5. XFileBlock stream ordering parser ──────────────────────────────────


def parse_xfileblock_order_evidence(evidence: Dict[str, Any], source_ref: str = "nexus") -> ContractParseResult:
    cid = "xfileblock_stream_order"
    digest = compute_evidence_sha256(cid, evidence)
    errors: List[str] = []
    missing: List[str] = []

    _validate_evidence_provenance(evidence, errors, missing)

    block_names = evidence.get("block_names")
    block_sizes = evidence.get("block_sizes")
    raw_total = evidence.get("raw_stream_bytes")
    sentinel = evidence.get("pointer_sentinel")

    if not isinstance(block_names, list) or len(block_names) < 4:
        missing.append("ordered block_names (at least 4 stream blocks)")
    elif len(set(block_names)) != len(block_names):
        errors.append("block_names contains duplicate block entries")

    if not isinstance(block_sizes, list) or not block_sizes:
        missing.append("block_sizes")
    else:
        if isinstance(block_names, list) and len(block_sizes) != len(block_names):
            errors.append(f"block_sizes length {len(block_sizes)} != block_names length {len(block_names)}")
        if any(type(sz) is not int or sz < 0 for sz in block_sizes):
            errors.append("block_sizes must contain non-negative ints")
        elif type(raw_total) is int and raw_total > 0 and sum(block_sizes) > raw_total:
            errors.append(f"sum(block_sizes)={sum(block_sizes)} exceeds raw_stream_bytes={raw_total}")

    if sentinel not in ("0x70", "0xFFFFFFFF", "0xFFFFFFFFFFFFFFFF"):
        missing.append("pointer_sentinel ('0x70' | '0xFFFFFFFF' | '0xFFFFFFFFFFFFFFFF')")

    ok = not errors and not missing
    return ContractParseResult(
        contract_id=cid,
        label=CONTRACT_LABELS[cid],
        status="VERIFIED_FROM_EVIDENCE" if ok else "UNVERIFIED_CONTRACT",
        evidence_sha256=digest,
        source_ref=source_ref,
        verified_fields={
            "block_count": len(block_names) if isinstance(block_names, list) else 0,
            "block_order": {name: i for i, name in enumerate(block_names)} if ok else {},
            "pointer_sentinel": sentinel,
            "total_declared_block_bytes": sum(block_sizes) if ok else 0,
        } if ok else {},
        errors=errors,
        missing_fields=missing,
    )


# ── 6. Zombies script VM bytecode compatibility parser ────────────────────


def parse_zombies_script_vm_evidence(evidence: Dict[str, Any], source_ref: str = "nexus") -> ContractParseResult:
    cid = "zombies_script_vm_bytecode"
    digest = compute_evidence_sha256(cid, evidence)
    errors: List[str] = []
    missing: List[str] = []

    _validate_evidence_provenance(evidence, errors, missing)

    magic = evidence.get("magic_header")
    vm_version = evidence.get("vm_version")
    opcode_count = evidence.get("opcode_table_count")
    sections = evidence.get("table_sections")  # list of {name, offset, size}
    uses_raw_gscc_in_compiled = bool(evidence.get("ships_raw_gscc_in_scripts_compiled", False))

    if not isinstance(magic, str) or not magic.strip():
        missing.append("magic_header")
    if type(vm_version) is not int or vm_version <= 0:
        errors.append("vm_version must be positive int")
    if type(opcode_count) is not int or opcode_count < 16:
        errors.append("opcode_table_count must be int >= 16")
    if uses_raw_gscc_in_compiled:
        errors.append("KRONOS-GSC-001 violation: cannot ship raw .gscc inside scripts/compiled/")

    if not isinstance(sections, list) or len(sections) < 2:
        missing.append("table_sections (export/import/string non-overlapping spans)")
    else:
        spans: List[Tuple[int, int, str]] = []
        for s in sections:
            nm = str(s.get("name", "unnamed"))
            off = s.get("offset")
            sz = s.get("size")
            if type(off) is not int or type(sz) is not int or off < 0 or sz < 0:
                errors.append(f"section {nm!r} has invalid offset/size")
                continue
            spans.append((off, off + sz, nm))
        spans.sort()
        for i in range(1, len(spans)):
            prev_start, prev_end, prev_nm = spans[i - 1]
            cur_start, _cur_end, cur_nm = spans[i]
            if cur_start < prev_end:
                errors.append(f"section {cur_nm!r} ({cur_start}) overlaps {prev_nm!r} ({prev_start}..{prev_end})")

    ok = not errors and not missing
    return ContractParseResult(
        contract_id=cid,
        label=CONTRACT_LABELS[cid],
        status="VERIFIED_FROM_EVIDENCE" if ok else "UNVERIFIED_CONTRACT",
        evidence_sha256=digest,
        source_ref=source_ref,
        verified_fields={
            "magic_header": magic,
            "vm_version": vm_version,
            "opcode_table_count": opcode_count,
            "section_count": len(sections) if isinstance(sections, list) else 0,
            "kronos_gsc_001_clean": not uses_raw_gscc_in_compiled,
        } if ok else {},
        errors=errors,
        missing_fields=missing,
    )


PARSER_DISPATCH = {
    "xmodel_header": parse_xmodel_header_evidence,
    "gfxworld_geometry": parse_gfxworld_geometry_evidence,
    "material_serialization": parse_material_serialization_evidence,
    "clipmap_havok_hknpshape": parse_clipmap_havok_evidence,
    "xfileblock_stream_order": parse_xfileblock_order_evidence,
    "zombies_script_vm_bytecode": parse_zombies_script_vm_evidence,
}


class EvidenceDeduplicationIndex:
    """Tracks SHA-256 fingerprints of completed local research so work is never duplicated."""

    def __init__(self, preseeded_hashes: Optional[Dict[str, str]] = None) -> None:
        self._seen: Dict[str, str] = dict(preseeded_hashes or {})

    def has_fingerprint(self, digest: str) -> bool:
        return digest in self._seen

    def record(self, digest: str, reference: str) -> None:
        self._seen[digest] = reference

    def reference_for(self, digest: str) -> Optional[str]:
        return self._seen.get(digest)

    def count(self) -> int:
        return len(self._seen)


def ingest_evidence_pack_parallel(
    evidence_items: Sequence[Dict[str, Any]],
    dedup_index: Optional[EvidenceDeduplicationIndex] = None,
) -> Dict[str, Any]:
    """Evaluate incoming Anti/Nexus/Drive evidence across all 6 contracts with deduplication."""
    idx = dedup_index if dedup_index is not None else EvidenceDeduplicationIndex()
    results_by_contract: Dict[str, ContractParseResult] = {}
    duplicates_skipped: List[Dict[str, str]] = []
    unknown_contracts: List[str] = []

    for item in evidence_items:
        cid = str(item.get("contract_id", "")).strip()
        payload = item.get("payload")
        src = str(item.get("source_ref", "nexus"))
        if cid not in PARSER_DISPATCH:
            unknown_contracts.append(cid)
            continue
        if not isinstance(payload, dict):
            results_by_contract[cid] = ContractParseResult(
                contract_id=cid,
                label=CONTRACT_LABELS[cid],
                status="UNVERIFIED_CONTRACT",
                evidence_sha256="",
                source_ref=src,
                errors=["Evidence payload must be a JSON object"],
                missing_fields=list(DEFAULT_MISSING_REQUIREMENTS[cid]),
            )
            continue

        digest = compute_evidence_sha256(cid, payload)
        if idx.has_fingerprint(digest):
            duplicates_skipped.append({
                "contract_id": cid,
                "evidence_sha256": digest,
                "existing_ref": idx.reference_for(digest) or "prior-research",
            })
            if cid not in results_by_contract:
                results_by_contract[cid] = ContractParseResult(
                    contract_id=cid,
                    label=CONTRACT_LABELS[cid],
                    status="UNVERIFIED_CONTRACT",
                    evidence_sha256=digest,
                    source_ref=src,
                    duplicate_skipped=True,
                )
            continue

        parsed = PARSER_DISPATCH[cid](payload, source_ref=src)
        idx.record(digest, f"{cid}@{src}")
        results_by_contract[cid] = parsed

    # Fill any contracts with no submitted evidence yet as explicit UNVERIFIED_CONTRACT
    matrix: List[Dict[str, Any]] = []
    for cid in CONTRACT_IDS:
        if cid in results_by_contract:
            matrix.append(results_by_contract[cid].to_dict())
        else:
            matrix.append({
                "contract_id": cid,
                "label": CONTRACT_LABELS[cid],
                "status": "UNVERIFIED_CONTRACT",
                "evidence_sha256": "",
                "source_ref": "awaiting-anti-evidence",
                "verified_fields": {},
                "errors": [],
                "missing_fields": list(DEFAULT_MISSING_REQUIREMENTS[cid]),
                "duplicate_skipped": False,
            })

    verified_count = sum(1 for row in matrix if row["status"] == "VERIFIED_FROM_EVIDENCE")
    return {
        "total_contracts": len(CONTRACT_IDS),
        "verified_count": verified_count,
        "unverified_count": len(CONTRACT_IDS) - verified_count,
        "all_verified": verified_count == len(CONTRACT_IDS),
        "duplicates_skipped": duplicates_skipped,
        "unknown_contracts": unknown_contracts,
        "dedup_index_size": idx.count(),
        "contracts": matrix,
    }
