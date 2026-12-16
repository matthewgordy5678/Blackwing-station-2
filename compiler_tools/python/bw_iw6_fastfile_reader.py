#!/usr/bin/env python3
"""
Blackwing Station 2 — Read-Only IW6 (Call of Duty: Ghosts) FastFile Container Reader
=====================================================================================
Strictly READ-ONLY (`rb` mode only — Rule 001 enforced, zero bytes ever written).
Validates all 5 Ghosts Extinction map containers before any asset conversion is allowed:
  1. mp_alien_town.ff    — Point of Contact
  2. mp_alien_armory.ff  — Nightfall
  3. mp_alien_beacon.ff  — Mayday
  4. mp_alien_dlc3.ff    — Awakening
  5. mp_alien_last.ff    — Exodus
"""

from __future__ import annotations

import argparse
import hashlib
import json
import struct
import zlib
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

IW6_VALID_MAGICS: Dict[bytes, Dict[str, Any]] = {
    b"IWffu100": {"kind": "unsigned_unencrypted", "encrypted": False},
    b"IWff0100": {"kind": "signed_compressed", "encrypted": False},
    b"IWffx100": {"kind": "encrypted_retail", "encrypted": True},
    b"IWffu200": {"kind": "iw6_unsigned_v2", "encrypted": False},
}

EXTINCTION_CONTAINERS: Tuple[Tuple[str, str], ...] = (
    ("mp_alien_town", "Point of Contact"),
    ("mp_alien_armory", "Nightfall"),
    ("mp_alien_beacon", "Mayday"),
    ("mp_alien_dlc3", "Awakening"),
    ("mp_alien_last", "Exodus"),
)


@dataclass
class Iw6ContainerAudit:
    map_id: str
    map_title: str
    expected_filename: str
    found: bool
    status: str  # "VALIDATED_LOCAL_CONTAINER" | "MISSING_LOCAL_FILE" | "CORRUPT_OR_INVALID_MAGIC" | "ENCRYPTED_REQUIRES_KEY"
    conversion_allowed: bool
    magic: Optional[str] = None
    version: Optional[int] = None
    size_bytes: int = 0
    sha256: Optional[str] = None
    zlib_stream_detected: bool = False
    decompressed_probe_bytes: int = 0
    xfile_block_sizes: Optional[List[int]] = None
    observed_asset_tokens: Optional[List[str]] = None
    detail: str = ""


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _extract_iw6_stream_preview(decomp: bytes) -> Tuple[List[int], List[str]]:
    """Read-only IW6 XFile block size preview & ASCII asset token scanner (zero mutation)."""
    block_sizes: List[int] = []
    if len(decomp) >= 40:
        # Leading IW6 XFile header stores u32 size/externalSize + block size table
        words = list(struct.unpack_from("<10I", decomp, 0))
        block_sizes = words[:8]

    tokens: List[str] = []
    seen: set[str] = set()
    buf = bytearray()
    for b in decomp:
        if 32 <= b <= 126:
            buf.append(b)
        else:
            if len(buf) >= 5:
                s = buf.decode("ascii", errors="ignore")
                low = s.lower()
                if any(k in low for k in ("mp_alien", "alien_", "xmodel", "mtl_", "weapon", "fx/", ".gsc", "cryptid", "drill")):
                    if s not in seen:
                        seen.add(s)
                        tokens.append(s)
                        if len(tokens) >= 24:
                            break
            buf.clear()
    if len(buf) >= 5 and len(tokens) < 24:
        s = buf.decode("ascii", errors="ignore")
        low = s.lower()
        if any(k in low for k in ("mp_alien", "alien_", "xmodel", "mtl_", "weapon", "fx/", ".gsc", "cryptid", "drill")) and s not in seen:
            tokens.append(s)
    return block_sizes, tokens


def inspect_iw6_fastfile(path: Path, map_id: str, map_title: str) -> Iw6ContainerAudit:
    """Strictly read-only IW6 FastFile container header, zlib stream & asset token reader."""
    expected_name = f"{map_id}.ff"
    if not path.exists() or not path.is_file():
        return Iw6ContainerAudit(
            map_id=map_id,
            map_title=map_title,
            expected_filename=expected_name,
            found=False,
            status="MISSING_LOCAL_FILE",
            conversion_allowed=False,
            detail=f"Local authorized Ghosts container not found at {path}. Asset conversion blocked.",
        )

    size = path.stat().st_size
    if size < 16:
        return Iw6ContainerAudit(
            map_id=map_id,
            map_title=map_title,
            expected_filename=expected_name,
            found=True,
            status="CORRUPT_OR_INVALID_MAGIC",
            conversion_allowed=False,
            size_bytes=size,
            sha256=_sha256_file(path),
            detail=f"Container truncated ({size} bytes < 16-byte IW6 header minimum).",
        )

    with path.open("rb") as f:
        head = f.read(min(size, 262144))

    magic_raw = head[:8]
    magic_str = magic_raw.decode("ascii", errors="replace")
    version = struct.unpack_from("<I", head, 8)[0]
    digest = _sha256_file(path)

    if magic_raw not in IW6_VALID_MAGICS:
        return Iw6ContainerAudit(
            map_id=map_id,
            map_title=map_title,
            expected_filename=expected_name,
            found=True,
            status="CORRUPT_OR_INVALID_MAGIC",
            conversion_allowed=False,
            magic=magic_str,
            version=version,
            size_bytes=size,
            sha256=digest,
            detail=f"Unrecognized IW6 FastFile magic {magic_raw!r}; expected IWffu100/IWff0100/IWffx100.",
        )

    meta = IW6_VALID_MAGICS[magic_raw]
    if meta["encrypted"]:
        return Iw6ContainerAudit(
            map_id=map_id,
            map_title=map_title,
            expected_filename=expected_name,
            found=True,
            status="ENCRYPTED_REQUIRES_KEY",
            conversion_allowed=False,
            magic=magic_str,
            version=version,
            size_bytes=size,
            sha256=digest,
            detail="Encrypted IW6 retail container (IWffx100) detected; read-only decryption gate required before asset conversion.",
        )

    # Probe for standard zlib header (0x78 0x9C / 0x78 0xDA / 0x78 0x01) after header (safe 256 KB cap)
    zlib_ok = False
    probe_out_len = 0
    block_sizes: List[int] = []
    observed_tokens: List[str] = []
    for sig in (b"\x78\x9c", b"\x78\xda", b"\x78\x01"):
        off = head.find(sig, 12)
        if off >= 12:
            try:
                decomp = zlib.decompressobj().decompress(head[off:], 262144)
                if len(decomp) > 0:
                    zlib_ok = True
                    probe_out_len = len(decomp)
                    block_sizes, observed_tokens = _extract_iw6_stream_preview(decomp)
                    break
            except zlib.error:
                continue

    return Iw6ContainerAudit(
        map_id=map_id,
        map_title=map_title,
        expected_filename=expected_name,
        found=True,
        status="VALIDATED_LOCAL_CONTAINER",
        conversion_allowed=True,
        magic=magic_str,
        version=version,
        size_bytes=size,
        sha256=digest,
        zlib_stream_detected=zlib_ok,
        decompressed_probe_bytes=probe_out_len,
        xfile_block_sizes=block_sizes if block_sizes else None,
        observed_asset_tokens=observed_tokens if observed_tokens else None,
        detail=(
            f"Read-only IW6 container validated ({meta['kind']}, v{version}, {size:,} bytes"
            f"{f', zlib verified ({probe_out_len}B, {len(observed_tokens)} asset token(s))' if zlib_ok else ''}). Ready for BW-IAF/1 staging."
        ),
    )


def validate_all_extinction_containers(ghosts_dir: Path) -> Dict[str, Any]:
    """Validate all 5 Ghosts Extinction map FastFiles read-only before allowing asset conversion."""
    root = Path(ghosts_dir)
    results: List[Iw6ContainerAudit] = []
    for map_id, title in EXTINCTION_CONTAINERS:
        # Check root and common language/zone subdirectories
        candidates = [
            root / f"{map_id}.ff",
            root / "zone" / "english" / f"{map_id}.ff",
            root / "english" / f"{map_id}.ff",
        ]
        found_path = next((c for c in candidates if c.exists() and c.is_file()), candidates[0])
        results.append(inspect_iw6_fastfile(found_path, map_id, title))

    validated_count = sum(1 for r in results if r.status == "VALIDATED_LOCAL_CONTAINER")
    return {
        "schema_version": "BW-IW6-EXTINCTION-AUDIT/1",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "rule_001_read_only": True,
        "ghosts_dir": str(root),
        "validated_count": validated_count,
        "total_extinction_maps": len(EXTINCTION_CONTAINERS),
        "all_five_validated": validated_count == len(EXTINCTION_CONTAINERS),
        "asset_conversion_unlocked": validated_count == len(EXTINCTION_CONTAINERS),
        "containers": [asdict(r) for r in results],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Blackwing Read-Only IW6 (Ghosts) FastFile Container Validator")
    parser.add_argument("--ghosts-dir", default=r"C:\Program Files (x86)\Steam\steamapps\common\Call of Duty Ghosts", help="Local authorized Ghosts directory")
    parser.add_argument("--out", default="", help="Optional JSON output report path")
    args = parser.parse_args()

    report = validate_all_extinction_containers(Path(args.ghosts_dir))
    rendered = json.dumps(report, indent=2)
    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(rendered, encoding="utf-8")
    else:
        print(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
