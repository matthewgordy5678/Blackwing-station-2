#!/usr/bin/env python3
"""
Blackwing Station 2 — Comprehensive Python Regression Suite:
  - Phases 1–9 Reliability Engine (incremental SHA-256 cache, single-linker lock, duplicate scan, protected delete-lock)
  - Kronos Compatibility Checker & F7 Menu Generator
  - Combined Live In-Game Tool Bridge (COD 1 -> BO7 + Halo + other shooters)
  - Retail BO7 Field Decoder Research (79,610 / 133 / 300 baseline, manifest roundtrip, XModelSurfs boundaries)
  - Upgraded Tool Doctor AST Rule 001 indirect-write detector & static-clean != verified honesty
  - Read-Only IW6 (Ghosts) FastFile Container Reader (all 5 Extinction maps)
"""

from __future__ import annotations

import struct
import sys
import tempfile
import unittest
import zlib
from pathlib import Path

PYTHON_DIR = Path(__file__).resolve().parents[1] / "python"
if str(PYTHON_DIR) not in sys.path:
    sys.path.insert(0, str(PYTHON_DIR))

import bw_bo7_retail_field_decoders as decoders  # noqa: E402
import bw_iw6_fastfile_reader as iw6  # noqa: E402
import bw_kronos_compat_and_f7_menu as kronos_py  # noqa: E402
import bw_live_ingame_tool_bridge as live_bridge  # noqa: E402
import bw_reliability_engine as reliability  # noqa: E402
import bw_tool_doctor as doctor  # noqa: E402


class TestRetailFieldDecoders(unittest.TestCase):
    def test_manifest_roundtrip_and_xmodelsurfs_boundaries(self) -> None:
        manifest_csv = (
            "asset_type,name,offset,size\n"
            "xmodel,zm_giant_hero,1024,4096\n"
            "xmodelsurfs,zm_giant_hero_surf0,5120,16384\n"
            "material,mc_lit_zm_wall,21504,2048\n"
        )
        rt = decoders.verify_manifest_roundtrip(manifest_csv)
        self.assertTrue(rt["ok"])
        self.assertTrue(rt["roundtrip_sha256_match"])
        self.assertEqual(rt["record_count"], 3)
        self.assertEqual(rt["observed_asset_types"], 3)

        blob = struct.pack("<4I", 0x11223344, 2, 64, 128) + (b"\xff" * 8) + b"\xaa" * 32 + (b"\xff" * 8) + b"\xbb" * 16
        decoded = decoders.decode_xmodelsurfs_boundaries(blob)
        self.assertEqual(decoded["pointer_sentinel_count"], 2)
        self.assertEqual(decoded["pointer_sentinel_offsets"], [16, 56])
        self.assertFalse(decoded["fully_decoded_for_serializer"])
        self.assertTrue(any(s["status"] == "UNDECODED_BYTES" for s in decoded["spans"]))
        self.assertTrue(any(s["status"] == "MEASURED_BOUNDARY" for s in decoded["spans"]))

        summary = decoders.summarize_xmodelsurfs_corpus([blob, blob + b"\x00"])
        self.assertEqual(summary["sample_count"], 2)
        self.assertFalse(summary["serializer_ready"])
        self.assertEqual(summary["total_pointer_sentinels_measured"], 4)

        blob2 = struct.pack("<4I", 0x11223344, 5, 64, 256) + (b"\xff" * 8) + b"\xcc" * 32 + (b"\xff" * 8) + b"\xdd" * 16
        corr = decoders.correlate_xmodelsurfs_corpus([blob, blob2])
        self.assertEqual(corr["contracts_promoted"], 0)
        inv_offs = [x["offset"] for x in corr["invariant_u32_offsets"]]
        var_offs = [x["offset"] for x in corr["varying_u32_offsets"]]
        self.assertIn(0, inv_offs)
        self.assertIn(8, inv_offs)
        self.assertIn(4, var_offs)
        self.assertIn(12, var_offs)
        self.assertEqual(corr["inter_sentinel_strides"], [40])


class TestToolDoctorAstRule001(unittest.TestCase):
    def test_detects_indirect_python_writes_variables_aliases_and_constructed_paths(self) -> None:
        sneaky_python = """
import os
import shutil
from pathlib import Path

base_dir = r"C:\\BO7 Kronos\\cod25"
map_stem = "zm_sat_firefly"
ext = ".ff"
target_path = os.path.join(base_dir, map_stem + ext)
alias_path = target_path
writer_fn = open
with writer_fn(alias_path, "wb") as f:
    f.write(b"BAD")

p = Path(base_dir) / f"{map_stem}.fp"
p.write_bytes(b"ALSO_BAD")

cp = shutil.copy2
cp("staged.ff", target_path)
"""
        findings, syntax_err = doctor.detect_rule001_indirect_writes_python(sneaky_python)
        self.assertIsNone(syntax_err)
        self.assertGreaterEqual(len(findings), 3, f"Expected >=3 indirect Rule 001 hits, got {findings}")

    def test_zero_static_errors_is_yellow_static_clean_unverified_never_green(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "clean_reader.py").write_text(
                "from pathlib import Path\n\ndef read_header(p: Path) -> bytes:\n    with open(p, 'rb') as f:\n        return f.read(16)\n",
                encoding="utf-8",
            )
            (root / "sneaky_writer.py").write_text(
                "import os\nd = 'cod25'\nt = os.path.join(d, 'zm_sat_firefly.ff')\nw = open\nw(t, 'wb').write(b'x')\n",
                encoding="utf-8",
            )
            (root / "sneaky_lua.lua").write_text(
                "local target = 'cod25/zm_sat_firefly.ff'\nlocal alias = target\nlocal h = io.open(alias, 'wb')\n",
                encoding="utf-8",
            )
            report = doctor.audit_tools_directory(root)
            self.assertTrue(report["ok"])
            self.assertTrue(report["ast_indirect_write_detection"])
            self.assertEqual(report["summary"]["GREEN"], 0, "Static analysis alone must NEVER promote a tool to GREEN")

            by_name = {t["filename"]: t for t in report["tools"]}
            self.assertEqual(by_name["clean_reader.py"]["status"], "YELLOW")
            self.assertTrue(by_name["clean_reader.py"]["static_rule001_clean"])
            self.assertFalse(by_name["clean_reader.py"]["functional_runtime_verified"])
            self.assertEqual(by_name["clean_reader.py"]["verification_label"], "STATIC_CLEAN_UNVERIFIED")

            self.assertEqual(by_name["sneaky_writer.py"]["status"], "RED")
            self.assertEqual(by_name["sneaky_writer.py"]["verification_label"], "RULE_001_VIOLATION")
            self.assertFalse(by_name["sneaky_writer.py"]["static_rule001_clean"])

            self.assertEqual(by_name["sneaky_lua.lua"]["status"], "RED")
            self.assertEqual(by_name["sneaky_lua.lua"]["verification_label"], "RULE_001_VIOLATION")


class TestIw6FastFileReader(unittest.TestCase):
    def test_validates_all_five_extinction_maps_read_only_and_rejects_corrupt_or_encrypted(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            # 1. Empty dir -> 0/5 validated, conversion locked
            empty_rep = iw6.validate_all_extinction_containers(root)
            self.assertTrue(empty_rep["rule_001_read_only"])
            self.assertEqual(empty_rep["validated_count"], 0)
            self.assertFalse(empty_rep["asset_conversion_unlocked"])

            # 2. Populate all 5 Extinction containers with valid IWffu100 + zlib XFile header + asset token payload
            zone_dir = root / "zone" / "english"
            zone_dir.mkdir(parents=True)
            xfile_hdr = struct.pack("<10I", 4096, 1024, 256, 512, 128, 64, 32, 16, 0, 0)
            compressed_probe = zlib.compress(xfile_hdr + b"\x00mp_alien_town\x00alien_drill_xmodel\x00mtl_cryptid_hive\x00")
            valid_blob = b"IWffu100" + struct.pack("<I", 520) + compressed_probe
            originals = {}
            for map_id, _ in iw6.EXTINCTION_CONTAINERS:
                p = zone_dir / f"{map_id}.ff"
                p.write_bytes(valid_blob)
                originals[p] = valid_blob

            ok_rep = iw6.validate_all_extinction_containers(root)
            self.assertEqual(ok_rep["validated_count"], 5)
            self.assertTrue(ok_rep["all_five_validated"])
            self.assertTrue(ok_rep["asset_conversion_unlocked"])
            for c in ok_rep["containers"]:
                self.assertEqual(c["status"], "VALIDATED_LOCAL_CONTAINER")
                self.assertTrue(c["zlib_stream_detected"])
                self.assertGreater(c["decompressed_probe_bytes"], 0)
                self.assertEqual(len(c["xfile_block_sizes"]), 8)
                self.assertIn("mp_alien_town", c["observed_asset_tokens"])

            # Confirm strictly read-only: zero bytes modified!
            for p, orig in originals.items():
                self.assertEqual(p.read_bytes(), orig)

            # 3. Corrupt one container & encrypt another -> conversion MUST relock
            (zone_dir / "mp_alien_beacon.ff").write_bytes(b"NOT_IW6_" + struct.pack("<I", 1) + b"00000000")
            (zone_dir / "mp_alien_last.ff").write_bytes(b"IWffx100" + struct.pack("<I", 520) + b"\x00" * 32)
            mixed_rep = iw6.validate_all_extinction_containers(root)
            self.assertEqual(mixed_rep["validated_count"], 3)
            self.assertFalse(mixed_rep["asset_conversion_unlocked"])
            by_id = {c["map_id"]: c for c in mixed_rep["containers"]}
            self.assertEqual(by_id["mp_alien_beacon"]["status"], "CORRUPT_OR_INVALID_MAGIC")
            self.assertEqual(by_id["mp_alien_last"]["status"], "ENCRYPTED_REQUIRES_KEY")


class TestReliabilityKronosAndLiveBridge(unittest.TestCase):
    def test_reliability_incremental_cache_linker_lock_and_storage_protection(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src_dir = root / "staging_assets"
            src_dir.mkdir()
            a1 = src_dir / "asset_a.bin"
            a2 = src_dir / "asset_a_copy.bin"
            a1.write_bytes(b"identical-asset-payload")
            a2.write_bytes(b"identical-asset-payload")

            cache_file = root / "cache.json"
            lock_file = root / ".linker.lock"
            first = reliability.build_incremental_hash_manifest(src_dir, cache_file, lock_file)
            self.assertTrue(first["linker_lock_acquired"])
            self.assertEqual(len(first["rebuilt_files"]), 2)
            self.assertEqual(len(first["cached_files"]), 0)

            second = reliability.build_incremental_hash_manifest(src_dir, cache_file, lock_file)
            self.assertEqual(len(second["rebuilt_files"]), 0)
            self.assertEqual(len(second["cached_files"]), 2)
            self.assertEqual(second["time_saved_pct"], 100)

            dups = reliability.scan_duplicate_generated_assets(src_dir)
            self.assertEqual(len(dups), 1)

            # Protected original/backup path MUST NEVER be archived/deleted
            stock_file = root / "stock_backup" / "zm_sat_firefly.ff"
            stock_file.parent.mkdir(parents=True)
            stock_file.write_bytes(b"STOCK")
            prot = reliability.safe_archive_duplicate_or_obsolete(stock_file, root / "archive")
            self.assertFalse(prot["archived"])
            self.assertTrue(prot["blocked_by_protection_guard"])
            self.assertTrue(stock_file.exists())

            reg = reliability.evaluate_regression_cli(
                {"id": "ref-giant", "avg_fps": 112, "gameplay_checks_passed": 10},
                {"avg_fps": 52, "vram_gb": 11.1, "crash_detected": False, "gameplay_checks_passed": 8},
            )
            self.assertFalse(reg["passed"])
            self.assertTrue(reg["quarantined"])

    def test_kronos_compat_and_live_ingame_bridge(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            mods_dir = Path(tmp)
            (mods_dir / "scripts" / "compiled").mkdir(parents=True)
            (mods_dir / "scripts" / "compiled" / "bad.gscc").write_bytes(b"BAD")
            (mods_dir / "lua").mkdir()
            (mods_dir / "lua" / "bad.lua").write_text('Dvar.SetDvarString("party_maxplayers", "18")\n', encoding="utf-8")
            (mods_dir / "scripts" / "bad.gsc").write_text("[[ level.zm_dm_give_named_fn ]](p, w);\n", encoding="utf-8")

            audit = kronos_py.audit_kronos_mod_directory(mods_dir)
            self.assertGreaterEqual(audit["fail_count"], 3)
            self.assertTrue(audit["rule_001_readonly"])
            self.assertTrue(audit["auto_download_blocked"])
            self.assertFalse(audit["live_gameplay_verified"])

        self.assertGreaterEqual(len(live_bridge.SUPPORTED_ENGINES), 31)
        cod1_plan = live_bridge.build_bridge_manifest("cod1", "F7", ["rules_menu", "fps_governor"], "http://127.0.0.1:3000")
        cod3_plan = live_bridge.build_bridge_manifest("cod3", "F7", ["rules_menu"], "http://127.0.0.1:3000")
        halo_plan = live_bridge.build_bridge_manifest("halo_mcc", "F7", ["rules_menu", "collision_inspector"], "http://127.0.0.1:3000")
        bo7_plan = live_bridge.build_bridge_manifest("bo7", "F7", ["rules_menu", "asset_spawner", "collision_inspector", "fps_governor", "script_debugger", "map_hotswap"], "http://127.0.0.1:3000")
        self.assertTrue(cod1_plan["rule_001_stock_edits_blocked"])
        self.assertEqual(cod1_plan["verification_tier"], "OFFLINE_TESTED")
        self.assertNotIn("bw_live_toggle", cod1_plan["adapter_source_code"])
        self.assertEqual(cod3_plan["verification_tier"], "UNSUPPORTED")
        self.assertEqual(halo_plan["game_id"], "halo_mcc")
        self.assertEqual(halo_plan["output_ext"], ".hsc")
        self.assertIn("object_create_anew", halo_plan["adapter_source_code"])
        self.assertEqual(halo_plan["verification_tier"], "OFFLINE_TESTED")
        self.assertEqual(bo7_plan["game_id"], "bo7")
        self.assertEqual(bo7_plan["development_lane"], "BO7_ZOMBIES_PRIMARY")
        self.assertEqual(bo7_plan["verification_tier"], "OFFLINE_TESTED")
        self.assertEqual(len(bo7_plan["modules"]), 6)

        matrix = live_bridge.build_compatibility_matrix()
        self.assertEqual(len(matrix), 31)
        self.assertTrue(all(row["live_verified_green"] is False for row in matrix))

        with tempfile.TemporaryDirectory() as gtmp:
            groot = Path(gtmp)
            (groot / "cod25").mkdir()
            (groot / "Halo The Master Chief Collection").mkdir()
            detected = live_bridge.detect_installed_games([groot])
            found_ids = {d["game_id"] for d in detected if d["detected"]}
            self.assertIn("bo7", found_ids)
            self.assertIn("halo_mcc", found_ids)


if __name__ == "__main__":
    unittest.main(verbosity=2)
