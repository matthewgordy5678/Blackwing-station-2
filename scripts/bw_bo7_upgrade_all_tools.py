#!/usr/bin/env python3
"""
Blackwing Station 2 — All-Tools BO7 Scanner, Safe Bulk Upgrader & Catalog Exporter
===================================================================================
Scans EVERY Blackwing tool (.py, .lua, .gsc, .bat, .ps1) in your PC workspace
(all 60+ scripts under C:\\BO7 Kronos\\tools, staged\\, scripts\\, etc.), audits
BO7 / Kronos compatibility, optionally applies AST-verified safe BO7 upgrades
with automatic timestamped backups + one-click rollback, and exports
`blackwing_all_tools_manifest.json` so every tool loads into the Station 2 UI.

Safety Guarantees:
  - Read-only dry-run by default (pass --upgrade to apply safe fixes).
  - Stock .ff / .fp game files are NEVER modified or deleted.
  - Every modified Python file is parsed with `ast.parse()` BEFORE writing;
    if syntax validation fails, the edit is aborted cleanly.
  - Every --upgrade run creates a timestamped backup directory plus a
    one-click `rollback_upgrades.bat` script.
  - Atomic writes (.tmp -> os.replace) protect against partial file writes.

Usage:
  py -3 scripts\\bw_bo7_upgrade_all_tools.py --tools-dir "C:\\BO7 Kronos\\tools"
  py -3 scripts\\bw_bo7_upgrade_all_tools.py --tools-dir "C:\\BO7 Kronos\\tools" --upgrade
  py -3 scripts\\bw_bo7_upgrade_all_tools.py --tools-dir "C:\\BO7 Kronos\\tools" --manifest-out "G:\\My Drive\\Blackwing\\blackwing_all_tools_manifest.json"
"""

from __future__ import annotations

import argparse
import ast
import datetime
import difflib
import hashlib
import json
import os
import re
import shutil
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

SUPPORTED_EXTS = {".py", ".lua", ".gsc", ".bat", ".ps1"}
SKIP_DIRS = {
    ".git",
    "__pycache__",
    "node_modules",
    ".venv",
    "venv",
    "dist",
    "build",
    ".playwright-cli",
}
SKIP_DIR_PREFIXES = (".blackwing_upgrade_backup_",)

CATEGORY_RULES: List[Tuple[str, Tuple[str, ...]]] = [
    ("Fastfile & Manifest", ("ff_", "fastfile", "manifest", "oodle", "kraken", "zone", "tafa", "linker")),
    ("Navmesh & Pathing", ("nav", "pathsim", "reach", "waypoint", "bfs", "scr_parts")),
    ("Havok & Collision", ("havok", "collision", "clipmap", "physics", "cast_")),
    ("Conversion & Map Pipeline", ("own_map", "convert", "pipeline", "bo3_", "mustafar", "native_map", "uce", "map")),
    ("Kronos Runtime & Modding", ("kronos", "lui", "dvar", "rules", "mod", "preflight", "gsc", "lua")),
    ("Extraction & Clearance Gates", ("poc_", "graywolf", "clearance", "gate", "audit", "attestation")),
    ("Verification & Performance", ("test_", "perf", "certify", "verify", "check", "bench", "fps")),
]


def classify_tool(rel_path: str, content: str) -> str:
    hay = f"{rel_path.lower()} {content[:600].lower()}"
    for category, keywords in CATEGORY_RULES:
        if any(k in hay for k in keywords):
            return category
    return "General Blackwing Utilities"


def extract_summary(path: Path, content: str) -> str:
    if path.suffix.lower() == ".py":
        try:
            tree = ast.parse(content)
            doc = ast.get_docstring(tree)
            if doc:
                first_line = doc.strip().splitlines()[0].strip()
                if first_line:
                    return first_line[:160]
        except SyntaxError:
            pass
    for line in content.splitlines()[:15]:
        cleaned = line.strip().lstrip("#/;-@REMrem ").strip()
        if len(cleaned) >= 12 and not cleaned.startswith("!") and not cleaned.startswith("=="):
            return cleaned[:160]
    return f"Blackwing {path.suffix.lstrip('.').upper()} tool ({path.name})"


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8", errors="replace")).hexdigest()


def atomic_write_text(dest: Path, text: str) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(f".{dest.name}.bw_tmp_{os.getpid()}")
    try:
        with open(tmp, "w", encoding="utf-8", newline="") as fh:
            fh.write(text)
        os.replace(tmp, dest)
    finally:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass


def audit_and_upgrade_content(rel_path: str, ext: str, content: str) -> Dict[str, Any]:
    """Audit a single Blackwing tool for BO7 / Kronos issues and compute safe upgrades."""
    findings: List[Dict[str, Any]] = []
    upgrades_applied: List[str] = []
    updated = content
    ext_l = ext.lower()

    # 1. Lua / Kronos latched dvar crash: Dvar.SetDvarString("party_maxplayers"|"sv_maxclients"|int dvar)
    if ext_l == ".lua":
        latched_pattern = re.compile(
            r'Dvar\.SetDvarString\(\s*"(party_maxplayers|sv_maxclients|com_maxclients|bw_rule_[a-z0-9_]+)"\s*,\s*"([^"]+)"\s*\)'
        )
        for m in latched_pattern.finditer(content):
            line_no = content.count("\n", 0, m.start()) + 1
            dvar_name, val = m.group(1), m.group(2)
            findings.append(
                {
                    "ruleId": "BO7-LUA-LATCHED-DVAR",
                    "severity": "error",
                    "line": line_no,
                    "autoFixable": True,
                    "message": f'Dvar.SetDvarString("{dvar_name}", "{val}") crashes BO7 Kronos on latched/int dvars.',
                    "fix": f'Upgrade to Engine.ExecNow(0, "set {dvar_name} {val}") or Dvar.SetDvarInt.',
                }
            )
        if latched_pattern.search(updated):
            def _fix_dvar(match: re.Match[str]) -> str:
                dvar, val = match.group(1), match.group(2)
                if dvar in ("party_maxplayers", "sv_maxclients", "com_maxclients"):
                    return f'Engine.ExecNow(0, "set {dvar} {val}")'
                if val.isdigit():
                    return f'Dvar.SetDvarInt("{dvar}", {val})'
                return match.group(0)

            new_text = latched_pattern.sub(_fix_dvar, updated)
            if new_text != updated:
                updated = new_text
                upgrades_applied.append("Upgraded latched/int Dvar.SetDvarString calls to BO7-safe Engine.ExecNow / Dvar.SetDvarInt")

        # QueueMouseInput 1440p/4K scaling check
        if "QueueMouseInput" in updated and not re.search(r"RootPixelsToUnits|pixelsTo1080p", updated):
            line_no = content.count("\n", 0, content.index("QueueMouseInput")) + 1
            findings.append(
                {
                    "ruleId": "BO7-LUA-MOUSE-1080P",
                    "severity": "warning",
                    "line": line_no,
                    "autoFixable": True,
                    "message": "QueueMouseInput handler missing 1080p coordinate scaling (breaks at 1440p/4K).",
                    "fix": "Inject pixelsTo1080p scaling guard at top of QueueMouseInput.",
                }
            )
            qmi_pat = re.compile(r"(function\s+LUI\.UIRoot\.QueueMouseInput\s*\([^)]*\)\s*\r?\n)")
            if qmi_pat.search(updated):
                updated = qmi_pat.sub(
                    r"\1  local pixelsTo1080p = (Engine.GetScreenHeight and Engine.GetScreenHeight() > 0) and (1080 / Engine.GetScreenHeight()) or 1\n",
                    updated,
                    count=1,
                )
                upgrades_applied.append("Injected BO7 1080p mouse coordinate scaling guard in QueueMouseInput")

    # 2. GSC Kronos calling convention & uncompiled .gsc reference
    if ext_l == ".gsc":
        give_pat = re.compile(
            r"(^|[;{]\s*)\[\[\s*level\.zm_dm_give_named_fn\s*\]\]\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*,",
            re.MULTILINE,
        )
        for m in give_pat.finditer(content):
            line_no = content.count("\n", 0, m.start()) + 1
            findings.append(
                {
                    "ruleId": "BO7-GSC-GIVE-SELF",
                    "severity": "error",
                    "line": line_no,
                    "autoFixable": True,
                    "message": "zm_dm_give_named_fn called without player `self` receiver (crashes BO7 GSC VM).",
                    "fix": "Rewrite as `player [[ level.zm_dm_give_named_fn ]](weapon)`.",
                }
            )
        if give_pat.search(updated):
            updated = give_pat.sub(r"\1\2 [[ level.zm_dm_give_named_fn ]](", updated)
            upgrades_applied.append("Fixed BO7 GSC zm_dm_give_named_fn player `self` calling convention")

    # 3. Python BO7 engineering script checks & safe upgrades
    if ext_l == ".py":
        # Check for zm_sat_scarab default host (known 0xc0000005 crash risk in Guided)
        scarab_default = re.compile(r'(default\s*=\s*["\']zm_sat_scarab["\'])')
        for m in scarab_default.finditer(content):
            line_no = content.count("\n", 0, m.start()) + 1
            findings.append(
                {
                    "ruleId": "BO7-PY-SCARAB-DEFAULT",
                    "severity": "warning",
                    "line": line_no,
                    "autoFixable": True,
                    "message": "CLI defaults to `zm_sat_scarab` (confirmed 0xc0000005 collision tile crash risk).",
                    "fix": "Switch default host map to `zm_sat_firefly` (safe Survival host).",
                }
            )
        if scarab_default.search(updated):
            updated = scarab_default.sub('default="zm_sat_firefly"', updated)
            upgrades_applied.append("Upgraded default BO7 host map from zm_sat_scarab -> zm_sat_firefly")

        # Check for bare float NaN/Inf bypass (isinstance(x, (int, float)) without isfinite) in validators
        if ("cast" in rel_path.lower() or "collision" in rel_path.lower() or "havok" in rel_path.lower()) and "isinstance(" in content:
            if "isfinite" not in content and "isnan" not in content:
                findings.append(
                    {
                        "ruleId": "BO7-PY-NAN-INF-GUARD",
                        "severity": "warning",
                        "line": 1,
                        "autoFixable": False,
                        "message": "Numeric validator checks isinstance(..., float) without math.isfinite() guard against NaN/Inf.",
                        "fix": "Ensure math.isfinite(val) is enforced on vertex/bone/collision floats (see blackwing_verified_fixes.patch).",
                    }
                )

        # Check for shell=True subprocess risk in Windows tooling
        for m in re.finditer(r"subprocess\.\w+\([^)]*shell\s*=\s*True", content):
            line_no = content.count("\n", 0, m.start()) + 1
            findings.append(
                {
                    "ruleId": "BO7-PY-SHELL-TRUE",
                    "severity": "warning",
                    "line": line_no,
                    "autoFixable": False,
                    "message": "subprocess invoked with shell=True (breaks on spaces in `C:\\BO7 Kronos` and risks command injection).",
                    "fix": "Pass an explicit argv list with shell=False.",
                }
            )

        # Check for stock .ff overwrite hazard
        if re.search(r'open\([^)]*zm_sat_[a-z0-9_]+\.ff[^)]*,\s*["\']wb["\']', content):
            findings.append(
                {
                    "ruleId": "BO7-PY-STOCK-FF-WRITE",
                    "severity": "error",
                    "line": 1,
                    "autoFixable": False,
                    "message": "Direct binary write targeting a stock `zm_sat_*.ff` filename detected.",
                    "fix": "Write only to a staged custom zone path using atomic temp+replace.",
                }
            )

        # Check for Python 3.12+ / 3.15 compatibility (deprecated distutils or imp)
        for m in re.finditer(r"^\s*(?:import|from)\s+(distutils|imp)\b", content, re.MULTILINE):
            line_no = content.count("\n", 0, m.start()) + 1
            findings.append(
                {
                    "ruleId": "BO7-PY-LEGACY-IMPORT",
                    "severity": "error",
                    "line": line_no,
                    "autoFixable": False,
                    "message": f"Removed stdlib module `{m.group(1)}` fails on Python 3.12+/3.15.",
                    "fix": "Replace with `importlib.util` / `packaging` / `shutil`.",
                }
            )

        # Check for bare `.gsc` reference in Kronos loaders instead of `scripts/compiled/*.gscc`
        if "kronos" in rel_path.lower() or "mod" in rel_path.lower():
            if "scripts/" in content and ".gsc" in content and ".gscc" not in content and "compiled" not in content:
                findings.append(
                    {
                        "ruleId": "BO7-PY-GSCC-HINT",
                        "severity": "info",
                        "line": 1,
                        "autoFixable": False,
                        "message": "References raw `.gsc` scripts; BO7 Kronos runtime requires compiled `scripts/compiled/*.gscc`.",
                        "fix": "Run `scripts/bw_bo7_preflight_check.py` before launching Kronos.",
                    }
                )

    # 4. Batch / PowerShell scripts — unquoted BO7 Kronos path
    if ext_l in (".bat", ".ps1"):
        unquoted_pat = re.compile(r'(?<!")([A-Za-z]:\\BO7 Kronos\\[^\s"]+)')
        for m in unquoted_pat.finditer(content):
            line_no = content.count("\n", 0, m.start()) + 1
            findings.append(
                {
                    "ruleId": "BO7-BAT-UNQUOTED-PATH",
                    "severity": "warning",
                    "line": line_no,
                    "autoFixable": True,
                    "message": f"Unquoted path with space `{m.group(1)}` breaks Windows batch execution.",
                    "fix": "Wrap path containing spaces in double quotes.",
                }
            )
        if unquoted_pat.search(updated):
            updated = unquoted_pat.sub(r'"\1"', updated)
            upgrades_applied.append("Quoted `BO7 Kronos` Windows paths containing spaces")

    # Validate Python AST before accepting upgraded Python content
    ast_valid = True
    if ext_l == ".py" and updated != content:
        try:
            ast.parse(updated)
        except SyntaxError as exc:
            ast_valid = False
            updated = content
            upgrades_applied = []
            findings.append(
                {
                    "ruleId": "BO7-PY-AST-GUARD",
                    "severity": "error",
                    "line": exc.lineno or 1,
                    "autoFixable": False,
                    "message": f"Skipped auto-upgrade because AST check failed: {exc.msg}",
                    "fix": "Inspect file manually before patching.",
                }
            )

    diff_text = ""
    if updated != content:
        diff_lines = difflib.unified_diff(
            content.splitlines(keepends=True),
            updated.splitlines(keepends=True),
            fromfile=f"a/{rel_path}",
            tofile=f"b/{rel_path}",
        )
        diff_text = "".join(diff_lines)

    errors = sum(1 for f in findings if f["severity"] == "error")
    warnings = sum(1 for f in findings if f["severity"] == "warning")
    readiness = max(0, 100 - errors * 25 - warnings * 10)
    if updated != content:
        status = "upgraded"
    elif errors > 0:
        status = "needs-manual-upgrade"
    elif warnings > 0:
        status = "ready-with-warnings"
    else:
        status = "bo7-ready"

    return {
        "relPath": rel_path,
        "ext": ext_l,
        "status": status,
        "readinessScore": readiness,
        "findings": findings,
        "upgradesApplied": upgrades_applied,
        "changed": updated != content,
        "astValid": ast_valid,
        "updatedContent": updated,
        "unifiedDiff": diff_text,
    }


def discover_tools(roots: List[Path]) -> List[Tuple[Path, Path]]:
    found: List[Tuple[Path, Path]] = []
    seen: set[Path] = set()
    for root in roots:
        if not root.exists():
            continue
        if root.is_file() and root.suffix.lower() in SUPPORTED_EXTS:
            rp = root.resolve()
            if rp not in seen:
                seen.add(rp)
                found.append((root.parent, root))
            continue
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [
                d
                for d in sorted(dirnames)
                if d not in SKIP_DIRS and not any(d.startswith(p) for p in SKIP_DIR_PREFIXES)
            ]
            for fn in sorted(filenames):
                p = Path(dirpath) / fn
                if p.suffix.lower() not in SUPPORTED_EXTS:
                    continue
                rp = p.resolve()
                if rp not in seen:
                    seen.add(rp)
                    found.append((root, p))
    return found


def write_rollback_bat(backup_dir: Path, entries: List[Tuple[Path, Path]]) -> Path:
    bat_path = backup_dir / "rollback_upgrades.bat"
    lines = [
        "@echo off",
        "setlocal",
        "echo Rolling back Blackwing BO7 tool upgrades...",
    ]
    for orig, bak in entries:
        lines.append(f'copy /Y "{bak}" "{orig}" >nul')
    lines.append("echo Rollback complete. All original tool files restored.")
    lines.append("endlocal")
    atomic_write_text(bat_path, "\r\n".join(lines) + "\r\n")
    return bat_path


def run_scan_or_upgrade(
    roots: List[Path],
    apply_upgrades: bool,
    manifest_out: Path,
    patch_out: Path | None,
) -> Dict[str, Any]:
    discovered = discover_tools(roots)
    ts = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_root = (roots[0] if roots and roots[0].is_dir() else Path.cwd()) / f".blackwing_upgrade_backup_{ts}"
    backed_up: List[Tuple[Path, Path]] = []

    catalog_entries: List[Dict[str, Any]] = []
    combined_diffs: List[str] = []
    upgraded_count = 0

    for root, file_path in discovered:
        try:
            rel_path = file_path.relative_to(root).as_posix()
        except ValueError:
            rel_path = file_path.name
        try:
            content = file_path.read_text(encoding="utf-8", errors="replace")
        except OSError as exc:
            catalog_entries.append(
                {
                    "name": file_path.name,
                    "relPath": rel_path,
                    "category": "Unreadable",
                    "ext": file_path.suffix.lower(),
                    "bytes": 0,
                    "lines": 0,
                    "summary": f"Could not read file: {exc}",
                    "status": "error",
                    "readinessScore": 0,
                    "findings": [],
                    "upgradesApplied": [],
                    "sha256": "",
                }
            )
            continue

        result = audit_and_upgrade_content(rel_path, file_path.suffix, content)
        category = classify_tool(rel_path, content)
        summary = extract_summary(file_path, content)

        if result["changed"] and result["unifiedDiff"]:
            combined_diffs.append(result["unifiedDiff"])

        if apply_upgrades and result["changed"]:
            bak_path = backup_root / rel_path
            bak_path.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(file_path, bak_path)
            backed_up.append((file_path.resolve(), bak_path.resolve()))
            atomic_write_text(file_path, result["updatedContent"])
            upgraded_count += 1
            final_text = result["updatedContent"]
        else:
            final_text = content

        catalog_entries.append(
            {
                "name": file_path.name,
                "relPath": rel_path,
                "category": category,
                "ext": file_path.suffix.lower(),
                "bytes": len(final_text.encode("utf-8")),
                "lines": final_text.count("\n") + 1,
                "summary": summary,
                "status": result["status"] if (apply_upgrades or not result["changed"]) else "upgrade-available",
                "readinessScore": 100 if (apply_upgrades and result["changed"] and not any(f["severity"] == "error" and not f["autoFixable"] for f in result["findings"])) else result["readinessScore"],
                "findings": result["findings"],
                "upgradesApplied": result["upgradesApplied"] if apply_upgrades else [],
                "pendingUpgrades": [] if apply_upgrades else result["upgradesApplied"],
                "sha256": sha256_text(final_text),
            }
        )

    rollback_bat: str | None = None
    if apply_upgrades and backed_up:
        rollback_bat = str(write_rollback_bat(backup_root, backed_up))

    manifest = {
        "schemaVersion": "blackwing-all-tools-manifest/1",
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "mode": "upgraded" if apply_upgrades else "dry-run-audit",
        "rootsScanned": [str(r) for r in roots],
        "totalTools": len(catalog_entries),
        "upgradedTools": upgraded_count,
        "readyTools": sum(1 for t in catalog_entries if t["status"] in ("bo7-ready", "upgraded")),
        "toolsWithFindings": sum(1 for t in catalog_entries if t["findings"]),
        "backupDir": str(backup_root) if backed_up else None,
        "rollbackScript": rollback_bat,
        "tools": catalog_entries,
    }

    atomic_write_text(manifest_out, json.dumps(manifest, indent=2) + "\n")
    if patch_out is not None and combined_diffs:
        atomic_write_text(patch_out, "\n".join(combined_diffs))

    return manifest


def main(argv: List[str] | None = None) -> int:
    ap = argparse.ArgumentParser(
        description="Blackwing BO7 All-Tools Scanner, Safe Bulk Upgrader & Catalog Exporter"
    )
    ap.add_argument(
        "--tools-dir",
        action="append",
        required=True,
        help="Path to your Blackwing tools folder (may be repeated for multiple folders).",
    )
    ap.add_argument(
        "--upgrade",
        action="store_true",
        help="Apply AST-verified safe BO7 upgrades in-place (creates timestamped backup + rollback .bat).",
    )
    ap.add_argument(
        "--manifest-out",
        default="blackwing_all_tools_manifest.json",
        help="Output JSON catalog path to import into Station 2 UI (or save to My Drive\\Blackwing).",
    )
    ap.add_argument(
        "--patch-out",
        default="blackwing_all_tools_bo7_upgrades.patch",
        help="Output unified diff .patch of all proposed/applied upgrades.",
    )
    args = ap.parse_args(argv)

    roots = [Path(p) for p in args.tools_dir]
    manifest = run_scan_or_upgrade(
        roots=roots,
        apply_upgrades=bool(args.upgrade),
        manifest_out=Path(args.manifest_out),
        patch_out=Path(args.patch_out) if args.patch_out else None,
    )

    print(
        f"[Blackwing BO7 Upgrader] Scanned {manifest['totalTools']} tools "
        f"| BO7-ready/upgraded: {manifest['readyTools']} "
        f"| Upgraded this run: {manifest['upgradedTools']} "
        f"| With findings: {manifest['toolsWithFindings']}"
    )
    print(f"[Manifest] {args.manifest_out}")
    if manifest["rollbackScript"]:
        print(f"[Rollback] {manifest['rollbackScript']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
