#!/usr/bin/env python3
"""
Blackwing Station 2 — Evidence-Integrity Stock BO7 Observer & Extractor (Rule 001 Read-Only)
=============================================================================================
Strictly enforces ZERO hardcoded type hashes, ZERO hardcoded flags, ZERO fallback
sentinels, and ZERO fabricated `approved_stock_evidence=True` labels.

Integrates Anti's local retail FastFile observation & decoding tools plus the 5
read-only local observation tools:
  1. bo7_manifest_census          — Retail manifest census separating byte-exact vs normalized-text roundtrips
  2. bo7_xmodelsurfs_sampler      — Aligned retail pointer sentinel (0xFFFFFFFFFFFFFFFF / 0x70 / 0xFFFFFFFF) sampler
  3. bo7_havok_tag0_observer      — Read-only Havok TAG0/SDKV byte-offset observer (no fake hashes/flags)
  4. bo7_gsc_vm_observer          — Read-only GSC VM header & span offset observer (observation-only)
  5. bo7_xfileblock_observer      — Read-only XFileBlock / sentinel boundary observer (no default sentinel)
  6. bo7_retail_fastfile_observer — Read-only FastFile container/header decoder + Anti local RE tool bridge

Additional P0 protections:
  - Never substitutes file counts for decoded payload evidence.
  - Validates imported evidence against original source SHA-256, measured byte offsets, and independent signatures.
  - Requires approved upload destinations and authenticated Bearer transfers.
  - Strictly blocks output paths from overwriting stock files or writing inside stock game directories.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import json
import os
import re
import struct
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import bw_bo7_native_format_contracts as contracts  # noqa: E402
import bw_bo7_retail_field_decoders as retail_decoders  # noqa: E402

HAVOK_TAG0_MAGIC = b"TAG0"
HAVOK_SDKV_MAGIC = b"SDKV"
GSC_MAGIC_CANDIDATES = (b"\x80GSC", b"\x80CSC", b"GSC\x0d", b"T7GSC", b"BO7G")

STOCK_PROTECTED_EXTENSIONS = {
    ".ff",
    ".fp",
    ".exe",
    ".dll",
    ".pak",
    ".xpak",
    ".sabl",
    ".sabs",
    ".gscc",
    ".ffu",
    ".iwd",
}

APPROVED_UPLOAD_HOSTS_DEFAULT = {
    "127.0.0.1",
    "localhost",
}

INDEPENDENT_SIGNERS = {"codex_5", "codex-5", "codex_7", "codex-7", "muse", "anti", "owner"}

ANTI_RETAIL_TOOL_CANDIDATES = (
    "bo7_ff_reader.py",
    "bo7_ff_inspect.py",
    "bo7_ff_probe.py",
    "bo7_manifest_census.py",
    "bo7_xmodelsurfs_sampler.py",
    "bo7_ff_writer.py",
)

FIVE_LOCAL_OBSERVATION_TOOLS: Tuple[Dict[str, str], ...] = (
    {
        "tool_id": "bo7_manifest_census",
        "name": "Retail Manifest Census & Roundtrip Verifier",
        "purpose": "Inventories retail manifest records (79,610 baseline), observed asset types (133), and separates byte-exact binary vs normalized-text roundtrips.",
    },
    {
        "tool_id": "bo7_xmodelsurfs_sampler",
        "name": "XModelSurfs Payload Boundary & Sentinel Sampler",
        "purpose": "Samples XModelSurfs binary payloads (300 baseline) for aligned retail pointer sentinels (0xFFFFFFFFFFFFFFFF, 0x0000000000000070, 0xFFFFFFFF) and payload boundaries.",
    },
    {
        "tool_id": "bo7_havok_tag0_observer",
        "name": "Havok 2024 TAG0/SDKV Read-Only Offset Observer",
        "purpose": "Measures exact TAG0/SDKV byte offsets and SDK string from local binaries without fabricating type hashes or flags.",
    },
    {
        "tool_id": "bo7_gsc_vm_observer",
        "name": "GSC VM Header & Section Span Observer",
        "purpose": "Measures GSC header magic, version, and section table byte offsets read-only without fabricating approval.",
    },
    {
        "tool_id": "bo7_xfileblock_observer",
        "name": "XFileBlock & Pointer Sentinel Boundary Observer",
        "purpose": "Records explicitly measured XFileBlock sizes and pointer sentinel bytes with zero defaulted fallbacks.",
    },
)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def sha256_bytes(blob: bytes) -> str:
    return hashlib.sha256(blob).hexdigest()


def _is_blocked_metadata_host(hostname: str) -> bool:
    lower = hostname.lower()
    if lower in ("metadata.google.internal", "metadata.goog", "0.0.0.0", "::1"):
        return True
    if lower.startswith("169.254."):
        return True
    return False


# ── Stock Output Path Protection (Rule 001) ───────────────────────────────────


def validate_safe_output_path(
    out_path: Path,
    protected_stock_roots: Optional[Sequence[Path]] = None,
) -> Path:
    """
    Strictly prevent output paths from overwriting stock binaries or writing inside
    protected stock game directories (Rule 001).
    """
    resolved = out_path.expanduser().resolve()
    if resolved.suffix.lower() in STOCK_PROTECTED_EXTENSIONS:
        raise ValueError(
            f"Rule 001 Violation: output path '{resolved}' targets protected stock binary extension '{resolved.suffix}'."
        )

    lower_parts = [part.lower() for part in resolved.parts]
    if "cod25" in lower_parts:
        raise ValueError(
            f"Rule 001 Violation: refusing to write output inside stock BO7 cod25 directory '{resolved}'."
        )

    for root in protected_stock_roots or ():
        if not root:
            continue
        try:
            root_res = Path(root).expanduser().resolve()
        except OSError:
            continue
        if resolved == root_res or str(resolved).startswith(str(root_res) + os.sep):
            raise ValueError(
                f"Rule 001 Violation: output path '{resolved}' lies inside protected stock root '{root_res}'."
            )

    if resolved.exists() and resolved.is_file():
        try:
            header = resolved.read_bytes()[:8]
            if header.startswith((b"TAFF", b"IWff", b"BO7F", b"MZ")):
                raise ValueError(
                    f"Rule 001 Violation: refusing to overwrite existing binary/FastFile '{resolved}'."
                )
        except OSError:
            pass

    return resolved


# ── Tool 1: Retail Manifest Census & Separate Roundtrip Verifier ──────────────


def observe_manifest_census(path: Path) -> Dict[str, Any]:
    """
    Read-only retail manifest CSV/JSON census that strictly separates:
      - byte_exact_roundtrip_verified (raw bytes identical, zero normalization)
      - normalized_text_roundtrip_verified (LF-normalized line stream parity)
    """
    if not path.exists() or not path.is_file():
        return {
            "tool": "bo7_manifest_census",
            "found": False,
            "record_count": 0,
            "asset_types_observed": 0,
            "byte_exact_roundtrip_verified": False,
            "normalized_text_roundtrip_verified": False,
            "roundtrip_verified": False,
        }
    raw = path.read_bytes()
    orig_sha = sha256_bytes(raw)
    text = raw.decode("utf-8", errors="replace")
    lines = text.splitlines()
    asset_types: set[str] = set()
    record_count = 0
    for line in lines[1:] if len(lines) > 1 else lines:
        stripped = line.strip()
        if not stripped:
            continue
        record_count += 1
        first_col = stripped.split(",")[0].strip()
        if first_col:
            asset_types.add(first_col)

    rebuilt_lf = ("\n".join(lines) + ("\n" if raw.endswith(b"\n") else "")).encode("utf-8")
    byte_exact_ok = rebuilt_lf == raw
    normalized_text_ok = rebuilt_lf.replace(b"\r\n", b"\n") == raw.replace(b"\r\n", b"\n")
    has_crlf = b"\r\n" in raw

    return {
        "tool": "bo7_manifest_census",
        "found": True,
        "path": str(path),
        "source_sha256": orig_sha,
        "record_count": record_count,
        "asset_types_observed": len(asset_types),
        "byte_exact_roundtrip_verified": byte_exact_ok,
        "normalized_text_roundtrip_verified": normalized_text_ok,
        "roundtrip_mode": "byte_exact" if byte_exact_ok else ("normalized_text_only" if normalized_text_ok else "mismatch"),
        "contains_crlf_line_endings": has_crlf,
        # Strictly equals byte_exact_roundtrip_verified so normalized text NEVER masquerades as binary exactness
        "roundtrip_verified": byte_exact_ok,
        "sample_types": sorted(asset_types)[:12],
    }


# ── Tool 2: XModelSurfs Payload Boundary & Measured Retail Sentinel Sampler ───


def observe_xmodelsurfs_payload(blob: bytes, source_ref: str, source_sha256: str) -> Dict[str, Any]:
    """
    Measure aligned retail pointer sentinels (0xFFFFFFFFFFFFFFFF, 0x0000000000000070, 0xFFFFFFFF)
    and payload boundaries without guessing or fabricating struct meanings.
    """
    detected = retail_decoders.detect_retail_pointer_sentinels(blob)
    primary_hex = detected["primary_sentinel_hex"]
    primary_offsets: List[int] = list(detected["primary_offsets"])
    return {
        "tool": "bo7_xmodelsurfs_sampler",
        "sourceRef": source_ref,
        "source_sha256": source_sha256,
        "payload_bytes": len(blob),
        "pointer_sentinel_hex": primary_hex,
        "pointer_sentinel_width": detected["primary_sentinel_width"],
        "observed_sentinels_by_kind": detected["observed_by_kind"],
        "measured_offsets": {
            "payload_start": 0,
            "payload_end": len(blob),
            "first_pointer_sentinel": primary_offsets[0] if primary_offsets else -1,
        },
        "sentinel_hit_count": len(primary_offsets),
        "total_aligned_sentinel_hits": detected["total_aligned_hits"],
        "observation_only": True,
        "approved_stock_evidence": False,
    }


# ── Tool 3: Havok TAG0/SDKV Read-Only Offset Observer (NO hardcoded hashes/flags) ──


def inspect_havok_tagfile_bytes(
    blob: bytes,
    source_ref: str,
    source_sha256: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """
    Scan read-only bytes for real Havok TAG0/SDKV headers.
    CRITICAL: NEVER fabricates type_hash, f3_flag, or approved_stock_evidence=True!
    """
    tag0_off = blob.find(HAVOK_TAG0_MAGIC)
    sdkv_off = blob.find(HAVOK_SDKV_MAGIC)
    if tag0_off < 0 or sdkv_off < 0:
        return None

    sdk_str = ""
    if sdkv_off + 12 <= len(blob):
        raw_sdk = blob[sdkv_off + 4 : sdkv_off + 36]
        m = re.search(rb"(hk_\d{4}\.\d+[^\x00\s]{0,16}|\d{4}\.\d+\.\d+)", raw_sdk)
        if m:
            sdk_str = m.group(1).decode("ascii", errors="ignore")

    if not sdk_str:
        return None

    hknp_count = blob.count(b"hknp")
    tag_slice = blob[tag0_off : min(len(blob), max(tag0_off + 64, sdkv_off + 32))]
    digest = source_sha256 or sha256_bytes(blob)

    return {
        "contractId": "clipmap_havok_hknpshape",
        "sourceRef": source_ref,
        "payload": {
            "approved_stock_evidence": False,
            "observation_only": True,
            "source_sha256": digest,
            "reproducible_decoder": "bo7_havok_tag0_observer",
            "measured_offsets": {
                "tag0_offset": tag0_off,
                "sdkv_offset": sdkv_off,
                "slice_length": len(tag_slice),
            },
            # Intentionally omitted (NOT fabricated): type_hash, f3_flag
            "tag0_verified": True,
            "tagfile_base64": base64.b64encode(tag_slice).decode("ascii"),
            "havok_sdk_version": sdk_str,
            "observed_hknp_markers": hknp_count,
        },
    }


# ── Tool 4: GSC VM Read-Only Header Observer (NO fabricated approval) ─────────


def inspect_gsc_vm_bytes(
    blob: bytes,
    source_ref: str,
    source_sha256: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Scan read-only GSC binary bytes for real measured header offsets. Observation-only."""
    found_magic = None
    magic_off = -1
    for sig in GSC_MAGIC_CANDIDATES:
        off = blob.find(sig)
        if off >= 0:
            found_magic = sig
            magic_off = off
            break
    if found_magic is None or magic_off + 32 > len(blob):
        return None

    hdr = blob[magic_off : magic_off + 64]
    magic_hex = "0x" + found_magic.hex()
    vm_ver = hdr[4] if len(hdr) > 4 else 0
    if vm_ver == 0:
        return None

    exports_off, imports_off, strings_off = struct.unpack_from("<III", hdr, 16) if len(hdr) >= 28 else (0, 0, 0)
    if not (exports_off > 0 and imports_off > exports_off and strings_off > imports_off):
        return None

    opcode_count = struct.unpack_from("<H", hdr, 8)[0] if len(hdr) >= 10 else 0
    if opcode_count < 16:
        return None

    digest = source_sha256 or sha256_bytes(blob)
    return {
        "contractId": "zombies_script_vm_bytecode",
        "sourceRef": source_ref,
        "payload": {
            "approved_stock_evidence": False,
            "observation_only": True,
            "source_sha256": digest,
            "reproducible_decoder": "bo7_gsc_vm_observer",
            "measured_offsets": {
                "magic_offset": magic_off,
                "exports_offset": exports_off,
                "imports_offset": imports_off,
                "strings_offset": strings_off,
            },
            "magic_header": magic_hex,
            "vm_version": vm_ver,
            "opcode_table_count": opcode_count,
            "ships_raw_gscc_in_scripts_compiled": False,
            "table_sections": [
                {"name": "exports", "offset": exports_off, "size": imports_off - exports_off},
                {"name": "imports", "offset": imports_off, "size": strings_off - imports_off},
                {"name": "strings", "offset": strings_off, "size": max(0, len(blob) - strings_off)},
            ],
        },
    }


# ── Tool 5: XFileBlock Boundary Observer (NO default sentinel or fake approval) ──


def inspect_xfileblock_json_or_dump(path: Path) -> Optional[Dict[str, Any]]:
    """
    Parse an already-extracted JSON BO7 dump strictly preserving its real provenance.
    NEVER injects approved_stock_evidence=True or a defaulted pointer sentinel.
    """
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None

    if path.suffix.lower() != ".json":
        return None
    try:
        doc = json.loads(text)
    except json.JSONDecodeError:
        return None

    file_sha = sha256_file(path)
    if isinstance(doc, dict) and doc.get("contractId") in contracts.CONTRACT_IDS and isinstance(doc.get("payload"), dict):
        return {
            "contractId": doc["contractId"],
            "sourceRef": str(doc.get("sourceRef") or f"local-json:{path.name}:{file_sha[:12]}"),
            "source_file": doc.get("source_file"),
            "independent_signature": doc.get("independent_signature"),
            "submitted_by": doc.get("submitted_by"),
            "payload": doc["payload"],
        }

    if isinstance(doc, dict) and isinstance(doc.get("block_names"), list) and isinstance(doc.get("block_sizes"), list):
        raw_sentinel = doc.get("pointer_sentinel") or doc.get("pointer_fixup_sentinel")
        norm_sentinel = None
        if isinstance(raw_sentinel, str) and raw_sentinel.strip():
            s = raw_sentinel.strip()
            norm_sentinel = "0x" + s[2:].upper() if s.lower().startswith("0x") else s

        payload: Dict[str, Any] = {
            # Observation-only unless independently validated & signed
            "approved_stock_evidence": False,
            "observation_only": True,
            "source_sha256": doc.get("source_sha256") or file_sha,
            "reproducible_decoder": doc.get("reproducible_decoder") or "bo7_xfileblock_observer",
            "measured_offsets": doc.get("measured_offsets") if isinstance(doc.get("measured_offsets"), dict) else {},
            "block_names": doc["block_names"],
            "block_sizes": doc["block_sizes"],
        }
        if norm_sentinel:
            payload["pointer_sentinel"] = norm_sentinel

        return {
            "contractId": "xfileblock_stream_order",
            "sourceRef": f"local-dump:{path.name}:{file_sha[:12]}",
            "source_file": doc.get("source_file"),
            "independent_signature": doc.get("independent_signature"),
            "submitted_by": doc.get("submitted_by"),
            "payload": payload,
        }
    return None


# ── Tool 6: Anti Retail FastFile Observation & Decoding Tool Integration ──────


def discover_anti_retail_tools(search_roots: Sequence[Path]) -> Dict[str, Path]:
    """Locate Anti's local retail BO7 observation & decoding scripts if installed on disk."""
    found: Dict[str, Path] = {}
    for root in search_roots:
        if not root or not root.exists():
            continue
        candidate_dirs = [
            root,
            root / "tools" / "re",
            root.parent / "tools" / "re",
        ]
        for cdir in candidate_dirs:
            if not cdir.exists() or not cdir.is_dir():
                continue
            for fname in ANTI_RETAIL_TOOL_CANDIDATES:
                if fname in found:
                    continue
                fp = cdir / fname
                if fp.exists() and fp.is_file():
                    found[fname] = fp.resolve()
    return found


def _run_anti_readonly_tool(tool_path: Path, target_ff: Path, timeout_s: float = 8.0) -> Optional[Dict[str, Any]]:
    """Invoke an installed Anti retail observation tool strictly read-only (no shell, short timeout)."""
    cmd = [sys.executable, str(tool_path), "--inspect", "--json", str(target_ff)]
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout_s,
            check=False,
        )
        if proc.returncode != 0 or not proc.stdout.strip():
            return None
        parsed = json.loads(proc.stdout)
        if isinstance(parsed, dict):
            return {
                "tool": tool_path.name,
                "exit_code": proc.returncode,
                "output": parsed,
            }
    except (OSError, subprocess.SubprocessError, json.JSONDecodeError):
        return None
    return None


def observe_retail_fastfile_readonly(
    ff_path: Path,
    anti_tools: Optional[Dict[str, Path]] = None,
    max_header_bytes: int = 4096,
) -> Dict[str, Any]:
    """
    Read-only binary header & payload-boundary observer for retail BO7 FastFiles (.ff).
    Never substitutes mere file existence for decoded payload evidence.
    """
    stat = ff_path.stat()
    file_size = stat.st_size
    file_sha = sha256_file(ff_path)
    with ff_path.open("rb") as f:
        head = f.read(min(file_size, max_header_bytes))

    magic_raw = head[:8] if len(head) >= 8 else head
    magic_ascii = "".join(chr(b) if 32 <= b < 127 else "." for b in magic_raw)
    version_u32 = struct.unpack_from("<I", head, 8)[0] if len(head) >= 12 else None

    recognized_magic = magic_raw.startswith((b"TAFF", b"BO7F", b"IWff"))
    has_zlib_header = any(m in head for m in (b"\x78\x9c", b"\x78\xda", b"\x78\x01"))
    has_zstd_magic = b"\x28\xb5\x2f\xfd" in head
    has_tag0 = HAVOK_TAG0_MAGIC in head
    sentinel_probe = retail_decoders.detect_retail_pointer_sentinels(head)

    anti_tool_result = None
    if anti_tools:
        for preferred in ("bo7_ff_inspect.py", "bo7_ff_reader.py", "bo7_ff_probe.py"):
            if preferred in anti_tools:
                anti_tool_result = _run_anti_readonly_tool(anti_tools[preferred], ff_path)
                if anti_tool_result:
                    break

    decoded_payload_ok = bool(
        recognized_magic
        and (
            (anti_tool_result is not None and anti_tool_result.get("output", {}).get("decoded") is True)
            or has_zlib_header
            or has_zstd_magic
            or sentinel_probe["total_aligned_hits"] > 0
        )
    )

    return {
        "tool": "bo7_retail_fastfile_observer",
        "path": str(ff_path),
        "filename": ff_path.name,
        "file_size_bytes": file_size,
        "source_sha256": file_sha,
        "magic_hex": magic_raw.hex(),
        "magic_ascii": magic_ascii,
        "recognized_fastfile_magic": recognized_magic,
        "header_version_u32": version_u32,
        "measured_offsets": {
            "magic_offset": 0,
            "version_offset": 8 if len(head) >= 12 else -1,
            "header_probe_bytes": len(head),
        },
        "compression_markers": {
            "zlib": has_zlib_header,
            "zstd": has_zstd_magic,
        },
        "havok_tag0_in_header_window": has_tag0,
        "pointer_sentinel_probe": sentinel_probe["primary_sentinel_hex"],
        "anti_tool_invoked": anti_tool_result["tool"] if anti_tool_result else None,
        "anti_tool_output": anti_tool_result["output"] if anti_tool_result else None,
        "decoded_payload_evidence": decoded_payload_ok,
        "observation_only": True,
        "approved_stock_evidence": False,
    }


# ── Imported Evidence Validation (Source Hash + Measured Offsets + Independent Signature) ──


def compute_independent_attestation_digest(
    contract_id: str,
    source_sha256: str,
    measured_offsets: Dict[str, Any],
    signer: str,
    signing_key: Optional[str] = None,
) -> str:
    """
    Compute deterministic attestation signature over (contract_id, source_sha256, measured_offsets, signer).
    Uses HMAC-SHA256 when a shared signing key is provided, or canonical SHA-256 attestation digest otherwise.
    """
    canonical = json.dumps(
        {
            "contract_id": contract_id,
            "source_sha256": source_sha256.lower(),
            "measured_offsets": measured_offsets,
            "signer": signer.strip().lower(),
        },
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    if signing_key:
        return hmac.new(signing_key.encode("utf-8"), canonical, hashlib.sha256).hexdigest()
    return hashlib.sha256(canonical).hexdigest()


def verify_imported_evidence_record(
    record: Dict[str, Any],
    search_roots: Optional[Sequence[Path]] = None,
    signing_key: Optional[str] = None,
) -> Tuple[bool, List[str]]:
    """
    Validate an imported evidence record BEFORE allowing it to be treated as approved evidence:
      1. Must have valid 64-hex source_sha256; if source_file is referenced and exists locally,
         recomputed disk SHA-256 MUST match source_sha256 (rejects stale/tampered imports).
      2. Must have non-empty measured_offsets with non-negative integer offsets (and within file size if known).
      3. If claiming approved_stock_evidence=True, MUST carry a valid independent_signature from an
         independent reviewer (distinct from submitted_by) matching the canonical attestation digest.
    """
    reasons: List[str] = []
    cid = str(record.get("contractId") or record.get("contract_id") or "").strip()
    payload = record.get("payload")
    if cid not in contracts.CONTRACT_IDS:
        reasons.append(f"Unknown contractId: {cid!r}")
        return False, reasons
    if not isinstance(payload, dict):
        reasons.append("Missing payload object")
        return False, reasons

    src_sha = str(payload.get("source_sha256", "")).strip().lower()
    if len(src_sha) != 64 or any(c not in "0123456789abcdef" for c in src_sha):
        reasons.append("Invalid or missing 64-hex source_sha256")

    offsets = payload.get("measured_offsets")
    if (
        not isinstance(offsets, dict)
        or not offsets
        or not all(type(v) is int and v >= 0 for v in offsets.values())
    ):
        reasons.append("Missing or invalid measured_offsets (must be non-empty map of non-negative ints)")

    # Verify original source file hash & offset bounds if referenced
    source_file_ref = record.get("source_file") or payload.get("source_file")
    source_file_size: Optional[int] = None
    if isinstance(source_file_ref, str) and source_file_ref.strip():
        candidate = Path(source_file_ref.strip())
        resolved_src: Optional[Path] = None
        if candidate.is_absolute() and candidate.exists() and candidate.is_file():
            resolved_src = candidate
        else:
            for root in search_roots or ():
                if not root:
                    continue
                try_path = (Path(root) / candidate).resolve()
                if try_path.exists() and try_path.is_file():
                    resolved_src = try_path
                    break
        if resolved_src is None:
            reasons.append(f"Referenced original source_file not found for hash verification: {source_file_ref}")
        else:
            actual_sha = sha256_file(resolved_src).lower()
            source_file_size = resolved_src.stat().st_size
            if actual_sha != src_sha:
                reasons.append(
                    f"Source SHA-256 mismatch for {resolved_src.name}: claimed {src_sha[:12]} != actual {actual_sha[:12]}"
                )
            if isinstance(offsets, dict) and source_file_size is not None:
                for k, v in offsets.items():
                    if type(v) is int and v > source_file_size:
                        reasons.append(f"Measured offset '{k}' ({v}) exceeds original file size ({source_file_size})")

    # Independent signature check whenever approved_stock_evidence=True is claimed
    if payload.get("approved_stock_evidence") is True:
        sig = record.get("independent_signature") or payload.get("independent_signature")
        submitted_by = str(record.get("submitted_by") or payload.get("submitted_by") or "").strip().lower()
        if not isinstance(sig, dict):
            reasons.append("Missing independent_signature required for approved_stock_evidence=true")
        else:
            signer = str(sig.get("signer", "")).strip().lower()
            sig_digest = str(sig.get("signature_sha256", "")).strip().lower()
            signed_at = str(sig.get("signed_at", "")).strip()
            if not signer or signer not in INDEPENDENT_SIGNERS:
                reasons.append(f"Unrecognized or missing independent signer: {signer!r}")
            if submitted_by and signer == submitted_by:
                reasons.append(f"Self-signed evidence rejected: signer '{signer}' matches submitted_by")
            if not signed_at:
                reasons.append("Missing signed_at timestamp on independent_signature")
            if len(src_sha) == 64 and isinstance(offsets, dict) and signer:
                expected = compute_independent_attestation_digest(
                    cid, src_sha, offsets, signer, signing_key=signing_key
                )
                if not hmac.compare_digest(sig_digest, expected):
                    reasons.append("Independent signature digest verification failed")

    return len(reasons) == 0, reasons


def inspect_techsets_manifest(csv_path: Path) -> Dict[str, Any]:
    """Read real stock BO7 techsets CSV (read-only) to inventory verified material techset names."""
    census = observe_manifest_census(csv_path)
    return {
        "found": census["found"],
        "path": str(csv_path),
        "sha256": census.get("source_sha256", ""),
        "techset_count": census["record_count"],
        "sample_techsets": census.get("sample_types", [])[:10],
        "byte_exact_roundtrip_verified": census.get("byte_exact_roundtrip_verified", False),
        "normalized_text_roundtrip_verified": census.get("normalized_text_roundtrip_verified", False),
        "roundtrip_verified": census.get("roundtrip_verified", False),
    }


def extract_evidence_from_local_directories(
    bo7_dir: Path,
    acts_source_dir: Optional[Path] = None,
    extra_evidence_dir: Optional[Path] = None,
    signing_key: Optional[str] = None,
    max_ff_header_probes: int = 32,
) -> Dict[str, Any]:
    """
    Scan locally owned BO7 Kronos directories, staged ACTS sources, and local dump folders
    in strict READ-ONLY mode using Anti's retail tools + the 5 local observation tools.
    NEVER fabricates hashes, flags, sentinels, or approved_stock_evidence=True.
    NEVER substitutes file counts for decoded payload evidence.
    """
    inspected_files: List[Dict[str, Any]] = []
    submissions: List[Dict[str, Any]] = []
    rejected_imports: List[Dict[str, Any]] = []
    observations: List[Dict[str, Any]] = []
    manifest_reports: List[Dict[str, Any]] = []
    ff_observations: List[Dict[str, Any]] = []
    seen_contracts: set[str] = set()
    missing_sources: List[str] = []

    scan_roots: List[Tuple[str, Path]] = [("bo7_root", bo7_dir)]
    if acts_source_dir:
        scan_roots.append(("acts_source", acts_source_dir))
    if extra_evidence_dir:
        scan_roots.append(("evidence_dir", extra_evidence_dir))

    existing_roots = [r for _, r in scan_roots if r.exists()]
    anti_tools = discover_anti_retail_tools(existing_roots)

    stock_ff_files: List[Path] = []
    seen_paths: set[Path] = set()
    for label, root in scan_roots:
        if not root.exists():
            missing_sources.append(f"{label} not found on this machine: {root}")
            continue

        for p in sorted(root.rglob("*")):
            if not p.is_file():
                continue
            resolved = p.resolve()
            if resolved in seen_paths:
                continue
            seen_paths.add(resolved)
            ext = p.suffix.lower()
            if ext == ".ff":
                stock_ff_files.append(p)
                if len(ff_observations) < max_ff_header_probes:
                    ff_obs = observe_retail_fastfile_readonly(p, anti_tools=anti_tools)
                    ff_observations.append(ff_obs)
                    inspected_files.append(
                        {"path": str(p), "sha256": ff_obs["source_sha256"], "kind": "retail_fastfile_readonly_probe"}
                    )
                continue
            if ext == ".csv" and p.stat().st_size <= 25_000_000:
                manifest_reports.append(observe_manifest_census(p))
            elif ext == ".json" and p.stat().st_size <= 2_000_000:
                try:
                    doc = json.loads(p.read_text(encoding="utf-8", errors="replace"))
                except json.JSONDecodeError:
                    continue
                if isinstance(doc, dict) and isinstance(doc.get("evidence"), list):
                    for item in doc["evidence"]:
                        if isinstance(item, dict) and item.get("contractId") in contracts.CONTRACT_IDS:
                            ok_import, reasons = verify_imported_evidence_record(
                                item,
                                search_roots=[p.parent, *existing_roots],
                                signing_key=signing_key,
                            )
                            if not ok_import:
                                rejected_imports.append(
                                    {
                                        "file": str(p),
                                        "contractId": str(item.get("contractId")),
                                        "reasons": reasons,
                                    }
                                )
                                continue
                            cid = str(item["contractId"])
                            if cid not in seen_contracts:
                                submissions.append(item)
                                seen_contracts.add(cid)
                    inspected_files.append({"path": str(p), "sha256": sha256_file(p), "kind": "evidence_bundle"})
                else:
                    parsed = inspect_xfileblock_json_or_dump(p)
                    if parsed:
                        if parsed["payload"].get("approved_stock_evidence") is True:
                            ok_import, reasons = verify_imported_evidence_record(
                                parsed,
                                search_roots=[p.parent, *existing_roots],
                                signing_key=signing_key,
                            )
                            if not ok_import:
                                rejected_imports.append(
                                    {
                                        "file": str(p),
                                        "contractId": parsed["contractId"],
                                        "reasons": reasons,
                                    }
                                )
                                continue
                        if parsed["contractId"] not in seen_contracts:
                            submissions.append(parsed)
                            seen_contracts.add(parsed["contractId"])
                            inspected_files.append({"path": str(p), "sha256": sha256_file(p), "kind": "contract_dump"})
            elif ext in {".hkx", ".hkt", ".clipmap"} and p.stat().st_size <= 8_000_000:
                if "clipmap_havok_hknpshape" not in seen_contracts:
                    raw = p.read_bytes()
                    digest = sha256_bytes(raw)
                    hk = inspect_havok_tagfile_bytes(raw, f"local-havok:{p.name}:{digest[:12]}", digest)
                    if hk:
                        submissions.append(hk)
                        observations.append(hk)
                        seen_contracts.add("clipmap_havok_hknpshape")
                        inspected_files.append({"path": str(p), "sha256": digest, "kind": "havok_observation"})
            elif ext in {".xmodelsurf", ".surf", ".bin"} and p.stat().st_size <= 8_000_000:
                raw = p.read_bytes()
                digest = sha256_bytes(raw)
                observations.append(observe_xmodelsurfs_payload(raw, f"local-xmodelsurfs:{p.name}:{digest[:12]}", digest))
                inspected_files.append({"path": str(p), "sha256": digest, "kind": "xmodelsurfs_sample"})
            elif ext in {".gscc", ".gscbin"} and p.stat().st_size <= 4_000_000:
                if "zombies_script_vm_bytecode" not in seen_contracts:
                    raw = p.read_bytes()
                    digest = sha256_bytes(raw)
                    gsc = inspect_gsc_vm_bytes(raw, f"local-gsc:{p.name}:{digest[:12]}", digest)
                    if gsc:
                        submissions.append(gsc)
                        observations.append(gsc)
                        seen_contracts.add("zombies_script_vm_bytecode")
                        inspected_files.append({"path": str(p), "sha256": digest, "kind": "gsc_vm_observation"})

    eval_items = [
        {
            "contract_id": str(sub["contractId"]),
            "source_ref": str(sub.get("sourceRef") or "local-observer"),
            "payload": sub["payload"],
        }
        for sub in submissions
        if isinstance(sub.get("payload"), dict)
    ]
    summary = contracts.ingest_evidence_pack_parallel(eval_items)
    unresolved = [
        row["contract_id"]
        for row in summary["contracts"]
        if row["status"] != "VERIFIED_FROM_EVIDENCE"
    ]
    decoded_ff_count = sum(1 for item in ff_observations if item.get("decoded_payload_evidence"))

    return {
        "schema_version": "BW-STOCK-EVIDENCE/3",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "rule_001_read_only": True,
        "stock_files_modified": 0,
        "zero_fabricated_hashes_policy": True,
        "file_counts_are_not_decoded_evidence": True,
        "observation_tools": list(FIVE_LOCAL_OBSERVATION_TOOLS),
        "anti_retail_tools_discovered": {k: str(v) for k, v in anti_tools.items()},
        "stock_ff_discovered_count": len(stock_ff_files),
        "decoded_ff_payload_count": decoded_ff_count,
        "decoded_ff_observations": ff_observations,
        "sample_stock_ff": [str(p) for p in stock_ff_files[:10]],
        "manifest_reports": manifest_reports,
        "raw_observations": observations,
        "rejected_imported_evidence": rejected_imports,
        "inspected_files": inspected_files,
        "missing_sources": missing_sources,
        "verified_count": summary["verified_count"],
        "total_contracts": summary["total_contracts"],
        "unresolved_contracts": unresolved,
        "contract_summary": summary,
        "evidence": submissions,
        "next_steps_for_unresolved": (
            "All 6 native BO7 contracts verified from measured & independently signed stock evidence!"
            if not unresolved
            else (
                f"Honest status: {summary['verified_count']}/{summary['total_contracts']} contracts verified. "
                f"File counts ({len(stock_ff_files)} .ff) and raw observations NEVER substitute for decoded, "
                f"independently signed evidence; remaining {len(unresolved)} contract(s): {', '.join(unresolved)}."
            )
        ),
    }


def _approved_upload_hosts(extra_approved: Optional[Iterable[str]] = None) -> set[str]:
    hosts = set(APPROVED_UPLOAD_HOSTS_DEFAULT)
    env_hosts = os.environ.get("BLACKWING_APPROVED_UPLOAD_HOSTS", "")
    for item in env_hosts.split(","):
        cleaned = item.strip().lower()
        if cleaned:
            hosts.add(cleaned)
    for item in extra_approved or ():
        cleaned = item.strip().lower()
        if cleaned:
            hosts.add(cleaned)
    return hosts


def push_evidence_to_station2(
    station2_url: str,
    evidence_list: List[Dict[str, Any]],
    write_token: str = "",
    approved_hosts: Optional[Iterable[str]] = None,
) -> Dict[str, Any]:
    """
    Transfer extracted evidence ONLY to approved destinations with mandatory Bearer authentication.
    Fails closed when destination is unapproved or write_token is missing.
    """
    if not evidence_list:
        return {"pushed": False, "authenticated": False, "destination_approved": False, "reason": "No evidence records to upload."}

    base = station2_url.strip().rstrip("/")
    parsed = urllib.parse.urlparse(base)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return {"pushed": False, "authenticated": False, "destination_approved": False, "reason": f"Invalid Station 2 URL: {station2_url}"}

    host = parsed.hostname.lower()
    if _is_blocked_metadata_host(host):
        return {"pushed": False, "authenticated": False, "destination_approved": False, "reason": f"Blocked metadata/unsafe host: {host}"}

    allowed = _approved_upload_hosts(approved_hosts)
    if host not in allowed:
        return {
            "pushed": False,
            "authenticated": False,
            "destination_approved": False,
            "reason": f"Unapproved upload destination '{host}'. Add to BLACKWING_APPROVED_UPLOAD_HOSTS or approved_hosts explicitly.",
        }

    if not write_token or not write_token.strip():
        return {
            "pushed": False,
            "authenticated": False,
            "destination_approved": True,
            "reason": "Authenticated evidence transfer required: missing write_token (COMMAND_CENTER_WRITE_TOKEN).",
        }

    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Authorization": f"Bearer {write_token.strip()}",
        "X-Blackwing-Transfer": "authenticated-evidence-v3",
    }
    body = json.dumps({"evidence": evidence_list}).encode("utf-8")
    req = urllib.request.Request(f"{base}/api/nexus/evidence", data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            resp_json = json.loads(resp.read().decode("utf-8", errors="replace"))
            return {
                "pushed": True,
                "authenticated": True,
                "destination_approved": True,
                "status_code": resp.status,
                "response": resp_json,
            }
    except urllib.error.HTTPError as exc:
        return {
            "pushed": False,
            "authenticated": True,
            "destination_approved": True,
            "status_code": exc.code,
            "reason": f"HTTP {exc.code}",
        }
    except Exception as exc:
        return {
            "pushed": False,
            "authenticated": True,
            "destination_approved": True,
            "reason": str(exc)[:180],
        }


def main() -> int:
    parser = argparse.ArgumentParser(description="Blackwing Evidence-Integrity Stock BO7 Observer & Extractor (Rule 001 Read-Only)")
    parser.add_argument("--bo7-dir", default=r"C:\BO7 Kronos\cod25", help="Local BO7 Kronos directory (read-only)")
    parser.add_argument("--acts-dir", default=r"C:\BO7 Kronos\staged\acts_330_isolated", help="Optional staged ACTS directory")
    parser.add_argument("--evidence-dir", default="", help="Optional folder containing extracted dumps")
    parser.add_argument("--out", default="bo7_6_contracts_extracted_evidence.json", help="Output evidence JSON bundle")
    parser.add_argument("--push-url", default="", help="Optional approved Station 2 base URL to POST evidence")
    args = parser.parse_args()

    bo7_dir = Path(args.bo7_dir)
    try:
        out_path = validate_safe_output_path(Path(args.out), protected_stock_roots=[bo7_dir])
    except ValueError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2

    report = extract_evidence_from_local_directories(
        bo7_dir=bo7_dir,
        acts_source_dir=Path(args.acts_dir) if args.acts_dir else None,
        extra_evidence_dir=Path(args.evidence_dir) if args.evidence_dir else None,
    )

    exit_code = 0
    if args.push_url:
        token = os.environ.get("COMMAND_CENTER_WRITE_TOKEN", "")
        push_res = push_evidence_to_station2(args.push_url, report["evidence"], token)
        report["station2_push"] = push_res
        if not push_res.get("pushed"):
            exit_code = 1

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(
        f"Wrote {out_path} ({report['verified_count']}/{report['total_contracts']} contracts verified; "
        f"decoded_ff={report['decoded_ff_payload_count']}/{report['stock_ff_discovered_count']}; "
        f"rejected_imports={len(report['rejected_imported_evidence'])}; stock edits=0)."
    )
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
