#!/usr/bin/env python3
"""Blackwing Station 2 — BO7 Kronos Mod & 32-Slot Preflight Scanner (Local PC CLI).

Scans a local BO7 Kronos mod folder (e.g. C:\\BO7 Kronos\\cod25\\kronos\\mods\\<mod>)
for every documented BO7 blocker before launch:
  1. KRONOS-GSC-001: Non-empty scripts/compiled/ (causes Kronos linker error -2)
  2. KRONOS-LUA-002: Dvar.SetDvarString on latched integer lobby dvars
  3. KRONOS-LUA-003: QueueMouseInput without 1080p screen scaling
  4. KRONOS-LUA-004: QueueMouseInput without explicit boolean return
  5. KRONOS-GSC-005: Unbound [[ level.zm_dm_give_named_fn ]](player, weapon) calls
  6. BO7-CAP-006:    More than 23 bw_own_* / overlay .ff packs (32-slot zone cap overflow)
  7. BO7-HOST-007:   zm_sat_scarab host reference (0xc0000005 missing collision tile crash)

Read-only tool: never edits stock files or mod files. Exits 0 if clean, 2 if errors found.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Dict, List

MAX_SAFE_OVERLAY_PACKS = 23
LATCHED_INT_DVARS = re.compile(
    r'Dvar\.SetDvarString\(\s*["\'](?:party_maxplayers|sv_maxclients|com_maxclients|lobby_maxplayers)["\']',
    re.IGNORECASE,
)
UNBOUND_GIVE_FN = re.compile(r'(?:^|[;{])\s*\[\[\s*level\.zm_dm_give_named_fn\s*\]\]\s*\(', re.MULTILINE)


def scan_mod_folder(mod_dir: Path) -> Dict[str, object]:
    findings: List[Dict[str, str]] = []

    if not mod_dir.is_dir():
        raise FileNotFoundError(f"Mod directory does not exist: {mod_dir}")

    # 1. scripts/compiled/ check
    compiled_dir = mod_dir / "scripts" / "compiled"
    if compiled_dir.is_dir():
        compiled_files = [p for p in compiled_dir.rglob("*") if p.is_file()]
        if compiled_files:
            findings.append({
                "rule": "KRONOS-GSC-001",
                "severity": "error",
                "file": str(compiled_dir.relative_to(mod_dir)),
                "message": f"Found {len(compiled_files)} file(s) inside scripts/compiled/ (causes Kronos linker error -2).",
                "fix": "Delete or move scripts/compiled/ so Kronos compiles and hashes .gscc natively via acts.exe.",
            })

    # 2. Scan Lua / GSC / JSON files
    lua_count = 0
    gsc_count = 0
    for file_path in sorted(mod_dir.rglob("*")):
        if not file_path.is_file():
            continue
        rel = file_path.relative_to(mod_dir).as_posix()
        ext = file_path.suffix.lower()

        if ext == ".lua":
            lua_count += 1
            text = file_path.read_text(encoding="utf-8", errors="replace")
            if LATCHED_INT_DVARS.search(text):
                findings.append({
                    "rule": "KRONOS-LUA-002",
                    "severity": "error",
                    "file": rel,
                    "message": "Uses Dvar.SetDvarString on latched integer lobby dvar.",
                    "fix": 'Use Engine.ExecNow("set party_maxplayers 18", 0) instead.',
                })
            if "QueueMouseInput" in text:
                if not re.search(r"1920|1080|pixelsTo1080p|GetScreenWidth", text, re.IGNORECASE):
                    findings.append({
                        "rule": "KRONOS-LUA-003",
                        "severity": "error",
                        "file": rel,
                        "message": "QueueMouseInput hook missing 1080p screen-space scaling.",
                        "fix": "Scale raw mouse coordinates to 1920x1080 virtual LUI space.",
                    })
                if not re.search(r"return\s+(?:true|false|\w+\s*==\s*true)\b", text):
                    findings.append({
                        "rule": "KRONOS-LUA-004",
                        "severity": "error",
                        "file": rel,
                        "message": "QueueMouseInput hook missing explicit boolean return.",
                        "fix": "Return true when consumed or false to pass through.",
                    })

        elif ext in (".gsc", ".csc"):
            gsc_count += 1
            text = file_path.read_text(encoding="utf-8", errors="replace")
            stripped = re.sub(r"//[^\n]*", "", text)
            if UNBOUND_GIVE_FN.search(stripped):
                findings.append({
                    "rule": "KRONOS-GSC-005",
                    "severity": "error",
                    "file": rel,
                    "message": "Unbound [[ level.zm_dm_give_named_fn ]](...) call without entity receiver.",
                    "fix": "Bind receiver: player [[ level.zm_dm_give_named_fn ]](weapon_name);",
                })

        elif ext == ".json" and file_path.name.lower() == "mod.json":
            text = file_path.read_text(encoding="utf-8", errors="replace")
            if "zm_sat_scarab" in text.lower():
                findings.append({
                    "rule": "BO7-HOST-007",
                    "severity": "warning",
                    "file": rel,
                    "message": "mod.json targets zm_sat_scarab (confirmed 0xc0000005 missing collision tile crash).",
                    "fix": "Switch host_map to zm_sat_firefly for safe Survival testing.",
                })

    # 3. 32-slot .ff overlay pack audit
    ff_packs = sorted(p.stem for p in mod_dir.rglob("*.ff") if p.stem.lower().startswith("bw_own_"))
    if len(ff_packs) > MAX_SAFE_OVERLAY_PACKS:
        overflow = len(ff_packs) - MAX_SAFE_OVERLAY_PACKS
        findings.append({
            "rule": "BO7-CAP-006",
            "severity": "error",
            "file": "(fastfiles)",
            "message": f"Detected {len(ff_packs)} bw_own_* packs; exceeds BO7 23-overlay cap by {overflow}.",
            "fix": "Consolidate packs into a single native own_map zone using bw_bo7_zone_builder.py replace-asset --compress 6.",
        })

    errors = [f for f in findings if f["severity"] == "error"]
    warnings = [f for f in findings if f["severity"] == "warning"]
    return {
        "mod_dir": str(mod_dir.resolve()),
        "lua_files_scanned": lua_count,
        "gsc_files_scanned": gsc_count,
        "overlay_ff_packs": len(ff_packs),
        "passed": len(errors) == 0,
        "error_count": len(errors),
        "warning_count": len(warnings),
        "findings": findings,
    }


def main(argv: List[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Blackwing Station 2 — BO7 Kronos Mod Preflight Scanner")
    ap.add_argument("mod_dir", help=r"Path to BO7 Kronos mod folder (e.g. C:\BO7 Kronos\cod25\kronos\mods\my_mod)")
    args = ap.parse_args(argv)
    report = scan_mod_folder(Path(args.mod_dir))
    print(json.dumps(report, indent=2))
    return 0 if report["passed"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
