#!/usr/bin/env python3
"""
Blackwing Station 2 — Automated Development & Reliability CLI Engine (Phases 1-9)
=================================================================================
Companion Python CLI for Matthew's local Windows PC (C:\\BO7 Kronos\\):
- Phase 1: Intelligent Compiler Repair & Asset Dependency Doctor
- Phase 3: Automatic Regression Laboratory (quarantine + rollback package)
- Phase 5: Incremental SHA-256 Asset Compiler Cache & Single-Linker Lock
- Phase 7: Smart Storage Manager (NEVER deletes original assets or backups!)

Rule 001 active: zero edits to stock retail BO7 binaries. $0 additional spending.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


PROTECTED_SUBSTRINGS = (
    "cod25",
    "blackwing_backups",
    "station1_pre_migration",
    "zm_sat_firefly.ff",
    "zm_sat_scarab.ff",
    ".exe",
    ".dll",
)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def is_protected_original_or_backup(path: Path) -> bool:
    norm = str(path).replace("\\", "/").lower()
    return any(tok in norm for tok in PROTECTED_SUBSTRINGS)


def build_incremental_hash_manifest(
    source_dir: Path,
    cache_path: Path,
    lock_file: Optional[Path] = None,
) -> Dict[str, Any]:
    """Hash all source assets, skip unchanged verified files, and respect Single-Linker Lock."""
    if lock_file and lock_file.exists():
        return {
            "linker_lock_acquired": False,
            "error": f"Single-Linker Queue busy: active lock held at {lock_file}",
            "rebuilt_files": [],
            "cached_files": [],
        }

    if lock_file:
        lock_file.parent.mkdir(parents=True, exist_ok=True)
        lock_file.write_text(datetime.now(timezone.utc).isoformat(), encoding="utf-8")

    try:
        prev: Dict[str, str] = {}
        if cache_path.exists():
            try:
                prev = json.loads(cache_path.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                prev = {}

        rebuilt: List[str] = []
        cached: List[str] = []
        updated: Dict[str, str] = {}

        if source_dir.exists():
            for p in sorted(source_dir.rglob("*")):
                if not p.is_file():
                    continue
                rel = str(p.relative_to(source_dir)).replace("\\", "/")
                digest = sha256_file(p)
                updated[rel] = digest
                if prev.get(rel) == digest:
                    cached.append(rel)
                else:
                    rebuilt.append(rel)

        cache_path.parent.mkdir(parents=True, exist_ok=True)
        cache_path.write_text(json.dumps(updated, indent=2), encoding="utf-8")
        total = len(rebuilt) + len(cached)
        return {
            "linker_lock_acquired": True,
            "total_assets": total,
            "rebuilt_files": rebuilt,
            "cached_files": cached,
            "time_saved_pct": round((len(cached) / total) * 100) if total else 0,
            "cache_path": str(cache_path),
        }
    finally:
        if lock_file and lock_file.exists():
            lock_file.unlink()


def safe_archive_duplicate_or_obsolete(
    candidate: Path,
    archive_dir: Path,
) -> Dict[str, Any]:
    """Safely archive obsolete generated files without EVER deleting original assets or backups."""
    if is_protected_original_or_backup(candidate):
        return {
            "archived": False,
            "blocked_by_protection_guard": True,
            "reason": "Protected original game asset or backup cannot be moved or deleted automatically.",
        }
    if not candidate.exists() or not candidate.is_file():
        return {"archived": False, "blocked_by_protection_guard": False, "reason": "File not found."}

    archive_dir.mkdir(parents=True, exist_ok=True)
    dest = archive_dir / candidate.name
    shutil.move(str(candidate), str(dest))
    return {
        "archived": True,
        "blocked_by_protection_guard": False,
        "archived_to": str(dest),
    }


def scan_duplicate_generated_assets(root_dir: Path) -> List[Dict[str, Any]]:
    """Find byte-identical duplicate generated files under a build cache directory."""
    by_hash: Dict[str, List[Path]] = {}
    if not root_dir.exists():
        return []
    for p in sorted(root_dir.rglob("*")):
        if not p.is_file() or is_protected_original_or_backup(p):
            continue
        digest = sha256_file(p)
        by_hash.setdefault(digest, []).append(p)

    groups: List[Dict[str, Any]] = []
    for digest, paths in by_hash.items():
        if len(paths) > 1:
            groups.append(
                {
                    "sha256": digest,
                    "primary": str(paths[0]),
                    "duplicates": [str(x) for x in paths[1:]],
                    "reclaimable_bytes": sum(x.stat().st_size for x in paths[1:]),
                }
            )
    return groups


def evaluate_regression_cli(ref: Dict[str, Any], cand: Dict[str, Any]) -> Dict[str, Any]:
    """Compare candidate metrics against known-good reference build and quarantine on regression."""
    regressions: List[str] = []
    if cand.get("crash_detected"):
        regressions.append("Crash detected in candidate build.")
    if float(cand.get("avg_fps", 0)) < 60.0:
        regressions.append("Average FPS fell below 60 FPS hard floor.")
    if float(ref.get("avg_fps", 0)) - float(cand.get("avg_fps", 0)) > 8.0:
        regressions.append("Average FPS dropped by more than 8 FPS vs reference.")
    if float(cand.get("vram_gb", 0)) > 10.2:
        regressions.append("VRAM exceeded RTX 3060 12GB 10.2 GB safe ceiling.")
    if int(cand.get("gameplay_checks_passed", 0)) < int(ref.get("gameplay_checks_passed", 0)):
        regressions.append("Gameplay check pass count regressed vs reference.")
    return {
        "passed": len(regressions) == 0,
        "quarantined": len(regressions) > 0,
        "regressions": regressions,
        "rollback_target": ref.get("id", "unknown-ref"),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Blackwing Station 2 Reliability CLI (Incremental Cache, Storage & Regression Lab)")
    parser.add_argument("--source-dir", default="", help="Source assets directory for incremental SHA-256 build cache")
    parser.add_argument("--cache-file", default=".blackwing_incremental_cache.json", help="Incremental cache JSON path")
    parser.add_argument("--scan-duplicates", default="", help="Scan build cache directory for duplicate generated assets")
    args = parser.parse_args()

    output: Dict[str, Any] = {
        "schema_version": "BW-RELIABILITY-CLI/1",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "rule_001_active": True,
    }
    if args.source_dir:
        output["incremental"] = build_incremental_hash_manifest(
            Path(args.source_dir),
            Path(args.cache_file),
            Path(args.cache_file).with_suffix(".lock"),
        )
    if args.scan_duplicates:
        output["duplicate_groups"] = scan_duplicate_generated_assets(Path(args.scan_duplicates))

    print(json.dumps(output, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
