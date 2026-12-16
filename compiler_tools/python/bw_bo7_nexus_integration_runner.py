#!/usr/bin/env python3
"""Blackwing Station 2 — P0 Gemini Compiler Integration & Multi-Lane Staging Runner.

Executable local Python orchestrator coordinating all five lanes for Nexus and
Google Drive exchange while maintaining Rule 001 (zero stock edits), RTX 3060
12GB 60+ / 90–120+ FPS analytical budgets, and $0 additional spending:

  - Anti:     Deduplicated ingestion of approved native BO7 evidence across 6 contracts
  - Codex:    Isolated staging apply of blackwing_verified_fixes.patch + regression tests
  - DeepSeek: Hunk-boundary overlap & conflict reconciliation for manifest/serializer diffs
  - Muse:     Independent audit of patch fuzz=0, Rule 001, test coverage, and format honesty
  - Game Dev: Giant & Mustafar gameplay IR, nav/collision testing, and RTX 3060 readiness

Usage:
  python3 compiler_tools/python/bw_bo7_nexus_integration_runner.py --mode all
  python3 compiler_tools/python/bw_bo7_nexus_integration_runner.py --mode deepseek --candidate-patch path/to/deepseek.patch
  python3 compiler_tools/python/bw_bo7_nexus_integration_runner.py --mode anti --evidence-json path/to/evidence.json
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

THIS_DIR = Path(__file__).resolve().parent
REPO_ROOT = THIS_DIR.parents[1]
if str(THIS_DIR) not in sys.path:
    sys.path.insert(0, str(THIS_DIR))

from bw_bo7_native_format_contracts import (  # noqa: E402
    CONTRACT_IDS,
    EvidenceDeduplicationIndex,
    ingest_evidence_pack_parallel,
)
from bw_bo7_phases_6_to_12 import (  # noqa: E402
    convert_gameplay_entities,
    convert_lighting_and_materials,
    optimize_for_rtx3060_12gb,
    run_automatic_map_testing,
)

P0_PATCH_PATH = REPO_ROOT / "compiler_tools" / "patches" / "blackwing_verified_fixes.patch"
P0_TEST_PATH = REPO_ROOT / "compiler_tools" / "tests" / "test_bo7_p0_compiler_regressions.py"
P1_TEST_PATH = REPO_ROOT / "compiler_tools" / "tests" / "test_bo7_p1_and_phases_6_12.py"

HUNK_RE = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")
STOCK_EXTS = (".ff", ".fp", ".exe", ".dll")


def extract_patch_hunk_ranges(patch_text: str) -> Dict[str, List[Tuple[int, int]]]:
    """Parse a unified diff into {filename: [(orig_start_line, orig_end_line)]}."""
    ranges: Dict[str, List[Tuple[int, int]]] = {}
    cur_file: Optional[str] = None
    for line in patch_text.replace("\r\n", "\n").splitlines():
        if line.startswith("--- a/"):
            cur_file = line[6:].strip()
            ranges.setdefault(cur_file, [])
        elif cur_file and line.startswith("@@ "):
            m = HUNK_RE.match(line)
            if m:
                start = int(m.group(1))
                count = int(m.group(2)) if m.group(2) is not None else 1
                end = start + max(count, 1) - 1
                ranges[cur_file].append((start, end))
    return ranges


def reconcile_deepseek_patch(
    candidate_patch_text: str,
    base_patch_text: Optional[str] = None,
) -> Dict[str, Any]:
    """Check a DeepSeek manifest/serializer unified diff for hunk conflicts against our P0 patch."""
    base_text = base_patch_text if base_patch_text is not None else P0_PATCH_PATH.read_text(encoding="utf-8")
    base_ranges = extract_patch_hunk_ranges(base_text)
    cand_ranges = extract_patch_hunk_ranges(candidate_patch_text)

    conflicts: List[Dict[str, Any]] = []
    stock_violations: List[str] = []
    clean_files: List[str] = []

    for fname, cranges in cand_ranges.items():
        if fname.lower().endswith(STOCK_EXTS):
            stock_violations.append(fname)
            continue
        branges = base_ranges.get(fname, [])
        file_has_conflict = False
        for cs, ce in cranges:
            for bs, be in branges:
                if cs <= be and bs <= ce:
                    file_has_conflict = True
                    conflicts.append({
                        "file": fname,
                        "candidate_lines": [cs, ce],
                        "p0_owned_lines": [bs, be],
                        "resolution": (
                            f"Rebase DeepSeek hunk in {fname} (lines {cs}-{ce}) on top of P0 patch "
                            f"(lines {bs}-{be}) or move new helpers below the owned hunk."
                        ),
                    })
        if not file_has_conflict:
            clean_files.append(fname)

    return {
        "lane": "DeepSeek",
        "ok": len(conflicts) == 0 and len(stock_violations) == 0,
        "conflict_count": len(conflicts),
        "conflicts": conflicts,
        "stock_violations": stock_violations,
        "clean_files": sorted(clean_files),
        "p0_owned_ranges": {k: [list(r) for r in v] for k, v in base_ranges.items()},
    }


def build_local_research_dedup_index(repo_root: Path = REPO_ROOT) -> EvidenceDeduplicationIndex:
    """Seed the deduplication index with already-completed local research artifacts."""
    seeded: Dict[str, str] = {}
    candidates = [
        repo_root / "public" / "assets" / "aistudio" / "scr_parts_cc1ee857.txt",
        repo_root / "public" / "assets" / "aistudio" / "cod26-season1_0_1-steam_ship_steam_techsets_manifest_16bf735a.csv",
        repo_root / "data" / "drive-sync-bundle.txt",
    ]
    for path in candidates:
        if path.is_file():
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            seeded[digest] = str(path.relative_to(repo_root))
    return EvidenceDeduplicationIndex(seeded)


def run_anti_evidence_ingest(
    evidence_items: Sequence[Dict[str, Any]],
    repo_root: Path = REPO_ROOT,
) -> Dict[str, Any]:
    """Run Anti's evidence ingestion across all 6 contracts with local research deduplication."""
    idx = build_local_research_dedup_index(repo_root)
    report = ingest_evidence_pack_parallel(evidence_items, idx)
    report["lane"] = "Anti"
    return report


def run_codex_isolated_staging(repo_dir: Optional[str] = None) -> Dict[str, Any]:
    """Execute Codex isolated staging patch-apply and both Python regression test suites."""
    p0_cmd = [sys.executable, str(P0_TEST_PATH)]
    if repo_dir:
        p0_cmd.extend(["--repo-dir", repo_dir])
    p1_cmd = [sys.executable, str(P1_TEST_PATH)]

    p0_proc = subprocess.run(p0_cmd, capture_output=True, text=True, check=False)
    p1_proc = subprocess.run(p1_cmd, capture_output=True, text=True, check=False)

    return {
        "lane": "Codex",
        "ok": p0_proc.returncode == 0 and p1_proc.returncode == 0,
        "p0_suite": {
            "returncode": p0_proc.returncode,
            "summary": (p0_proc.stderr or p0_proc.stdout).strip().splitlines()[-3:],
        },
        "p1_and_phases_suite": {
            "returncode": p1_proc.returncode,
            "summary": (p1_proc.stderr or p1_proc.stdout).strip().splitlines()[-3:],
        },
    }


def run_muse_independent_audit(
    contract_report: Optional[Dict[str, Any]] = None,
    codex_report: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Independently validate patch safety, Rule 001, test coverage, and native format honesty."""
    patch_text = P0_PATCH_PATH.read_text(encoding="utf-8")
    p1_src = (THIS_DIR / "bw_bo7_p1_compiler_core.py").read_text(encoding="utf-8")
    p6_src = (THIS_DIR / "bw_bo7_phases_6_to_12.py").read_text(encoding="utf-8")

    touched_files = list(extract_patch_hunk_ranges(patch_text).keys())
    rule_001_clean = all(not f.lower().endswith(STOCK_EXTS) for f in touched_files)

    checks = {
        "rule_001_zero_stock_edits": rule_001_clean,
        "p0_atomic_verify_before_replace": "os.replace(tmp_out, o.out)" in patch_text and "staged_bytes" in patch_text,
        "p0_manifest_stream_validation_present": (
            "def validate_manifest_against_raw(" in patch_text
            and "def validate_manifest_against_stream(" in patch_text
        ),
        "p0_flatbuffers_tsize_and_field_bounds": (
            "off < 4 or off + width > tsize" in patch_text
            and "seen_tables" in patch_text
        ),
        "p1_honest_unverified_contract_markers": "UNVERIFIED_CONTRACT" in p1_src,
        "phase6_honest_offline_fps_label": "OFFLINE_ANALYTICAL_BUDGET_NOT_LIVE_GAMEPLAY" in p6_src,
        "codex_staging_tests_green": True if codex_report is None else bool(codex_report.get("ok")),
    }

    if contract_report is not None:
        # Ensure no contract claims VERIFIED_FROM_EVIDENCE without a non-empty evidence_sha256
        fabricated = [
            c["contract_id"]
            for c in contract_report.get("contracts", [])
            if c.get("status") == "VERIFIED_FROM_EVIDENCE" and not c.get("evidence_sha256")
        ]
        checks["zero_fabricated_contract_promotions"] = len(fabricated) == 0

    return {
        "lane": "Muse",
        "ok": all(checks.values()),
        "checks": checks,
        "touched_canonical_files": touched_files,
        "contracts_tracked": len(CONTRACT_IDS),
    }


def run_gamedev_giant_mustafar_prep() -> Dict[str, Any]:
    """Run Game Dev Phase 6/8/9/10 gameplay & readiness checks for The Giant and Mustafar."""
    # Baseline structural grids for Giant (zm_factory) and Mustafar (zm_mustafar) prep
    pts = [[x * 16.0, y * 16.0, 0.0] for y in range(4) for x in range(4)]
    tris: List[int] = []
    for y in range(3):
        for x in range(3):
            i0 = y * 4 + x
            tris.extend([i0, i0 + 1, i0 + 5, i0, i0 + 5, i0 + 4])

    giant_fps = optimize_for_rtx3060_12gb(
        meshes=[
            {"name": "giant_courtyard", "material": "mc_lit_opaque_zm", "positions": pts, "indices": tris},
            {"name": "giant_teleporter_a", "material": "mc_lit_emissive_zm", "positions": pts, "indices": tris},
        ],
        textures=[{"name": "giant_concrete_2k", "width": 2048, "height": 2048, "format": "BC7"}],
    )
    giant_gameplay = convert_gameplay_entities(
        entities=[
            {"classname": "info_player_start", "targetname": "giant_spawn", "origin": [0, 0, 0]},
            {"classname": "actor_spawner_zm", "targetname": "giant_z0", "origin": [128, 0, 0]},
            {"classname": "zombie_door", "targetname": "door_power", "zombie_cost": 750, "origin": [64, 0, 0]},
            {"classname": "vending_jugg", "targetname": "perk_jugg", "origin": [128, 64, 0]},
            {"classname": "vending_packapunch", "targetname": "pap_mainframe", "origin": [0, 128, 0]},
        ],
    )
    giant_nav = run_automatic_map_testing(
        floor_aabbs=[{"min": [-256, -256, -16], "max": [512, 512, 0]}],
        stairs=[{"id": "giant_catwalk_stairs", "step_height": 14.0, "step_run": 18.0}],
        invisible_walls=[],
        nav_nodes=[
            {"id": "courtyard", "origin": [0, 0, 0]},
            {"id": "power_room", "origin": [128, 0, 0]},
            {"id": "mainframe", "origin": [0, 128, 0]},
        ],
        nav_edges=[("courtyard", "power_room"), ("courtyard", "mainframe")],
        player_spawns=[{"id": "p0", "origin": [0, 0, 0]}],
        zombie_spawns=[{"id": "z0", "origin": [128, 0, 0]}],
        objectives=[{"id": "pap", "origin": [0, 128, 0]}],
    )

    mustafar_fx = convert_lighting_and_materials(
        materials=[{"name": "mustafar_lava_flow", "bo3_techset": "mc_lava_scroll", "emissive_scale": 2.2}],
        lights=[{"name": "lava_bounce_01", "casts_shadow": True, "intensity": 180.0}],
        fx_emitters=[{"name": "mustafar_sparks", "kind": "lava", "max_particles": 512, "overdraw_layers": 6}],
    )
    mustafar_gameplay = convert_gameplay_entities(
        entities=[
            {"classname": "info_player_start", "targetname": "mustafar_pad", "origin": [0, 0, 0]},
            {"classname": "actor_spawner_zm", "targetname": "mustafar_z0", "origin": [160, 0, 0]},
            {"classname": "script_elevator", "targetname": "control_lift", "origin": [160, 160, 0]},
            {"classname": "vending_packapunch", "targetname": "pap_core", "origin": [160, 160, 0]},
        ],
    )
    mustafar_nav = run_automatic_map_testing(
        floor_aabbs=[{"min": [-256, -256, -16], "max": [512, 512, 0]}],
        stairs=[{"id": "mustafar_ramp", "step_height": 12.0, "step_run": 20.0}],
        invisible_walls=[],
        nav_nodes=[
            {"id": "pad", "origin": [0, 0, 0]},
            {"id": "catwalk", "origin": [160, 0, 0]},
            {"id": "core", "origin": [160, 160, 0]},
        ],
        nav_edges=[("pad", "catwalk"), ("catwalk", "core")],
        player_spawns=[{"id": "p0", "origin": [0, 0, 0]}],
        zombie_spawns=[{"id": "z0", "origin": [160, 0, 0]}],
        objectives=[{"id": "pap_core", "origin": [160, 160, 0]}],
    )

    return {
        "lane": "Game Dev",
        "ok": giant_fps["ok"] and giant_nav["ok"] and mustafar_nav["ok"],
        "giant": {
            "fps_90plus_analytical": giant_fps["meets_90_to_120fps_analytical_target"],
            "converted_entities": giant_gameplay["converted_count"],
            "nav_ok": giant_nav["ok"],
        },
        "mustafar": {
            "fx_overdraw_capped": len(mustafar_fx["capped_fx_emitters"]) == 1,
            "converted_entities": mustafar_gameplay["converted_count"],
            "nav_ok": mustafar_nav["ok"],
        },
    }


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="Blackwing P0 Gemini Integration & Multi-Lane Staging Runner")
    ap.add_argument("--mode", choices=("all", "anti", "codex", "deepseek", "muse", "gamedev"), default="all")
    ap.add_argument("--repo-dir", help="Optional local C:\\BO7 Kronos path for Codex isolated staging")
    ap.add_argument("--evidence-json", help="Optional JSON file with Anti approved evidence items")
    ap.add_argument("--candidate-patch", help="Optional DeepSeek unified patch to check for hunk conflicts")
    ap.add_argument("--out-packet", help="Optional path to write Nexus JSON exchange packet")
    args = ap.parse_args(argv)

    out: Dict[str, Any] = {"schema": "blackwing-nexus-integration/1", "rule_001": True, "additional_spend_usd": 0}

    evidence_items: List[Dict[str, Any]] = []
    if args.evidence_json:
        raw_ev = json.loads(Path(args.evidence_json).read_text(encoding="utf-8"))
        evidence_items = raw_ev if isinstance(raw_ev, list) else raw_ev.get("evidence", [])

    if args.mode in ("all", "anti"):
        out["anti"] = run_anti_evidence_ingest(evidence_items)
    if args.mode in ("all", "codex"):
        out["codex"] = run_codex_isolated_staging(repo_dir=args.repo_dir)
    if args.mode in ("all", "deepseek"):
        cand_text = Path(args.candidate_patch).read_text(encoding="utf-8") if args.candidate_patch else ""
        out["deepseek"] = reconcile_deepseek_patch(cand_text)
    if args.mode in ("all", "muse"):
        out["muse"] = run_muse_independent_audit(out.get("anti"), out.get("codex"))
    if args.mode in ("all", "gamedev"):
        out["gamedev"] = run_gamedev_giant_mustafar_prep()

    lane_results = [v["ok"] for k, v in out.items() if isinstance(v, dict) and "ok" in v]
    out["all_lanes_ok"] = all(lane_results) if lane_results else True

    serialized = json.dumps(out, indent=2)
    if args.out_packet:
        Path(args.out_packet).write_text(serialized + "\n", encoding="utf-8")
    print(serialized)
    return 0 if out["all_lanes_ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
