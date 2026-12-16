#!/usr/bin/env python3
"""Regression tests for Universal COD Converter, Tool Doctor, Station 1 Migration & Env Verifier."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "compiler_tools" / "python"))
sys.path.insert(0, str(ROOT / "scripts"))

import bw_universal_cod_converter as conv  # noqa: E402
import bw_tool_doctor as td  # noqa: E402
import bw_station1_migrate_and_backup as mig  # noqa: E402
import bw_configure_station2_env as envcfg  # noqa: E402


class TestUniversalConverterAndToolDoctor(unittest.TestCase):
    def test_universal_converter_all_priority_games_and_14_stages(self) -> None:
        for gid in ("bo3", "ghosts", "bo1", "bo2", "waw", "iw", "aw", "wwii"):
            self.assertIn(gid, conv.COD_GAME_CATALOG)

        plan = conv.build_iaf_manifest(
            game_id="ghosts",
            map_id="mp_alien_town",
            mode="Extinction",
            fps_preset="preferred_90_120",
            extraction_clearance_granted=False,
        )
        self.assertEqual(plan["schema_version"], "BW-IAF/1")
        self.assertEqual(len(plan["stages"]), 14)
        self.assertTrue(plan["target"]["rule_001_stock_edits_blocked"])
        self.assertFalse(plan["target"]["native_emission_ready"])
        self.assertEqual(len(plan["target"]["unresolved_contracts"]), 6)
        self.assertEqual(plan["hardware_budget"]["target_fps"], 120)
        self.assertEqual(plan["hardware_budget"]["telemetry_mode"], "analytical_offline_budget")

        stage10 = next(s for s in plan["stages"] if s["stage_number"] == 10)
        self.assertEqual(stage10["status"], "gated_unverified_contract")

    def test_universal_converter_unlocks_stage10_only_when_all_6_contracts_verified(self) -> None:
        all_true = {
            "xmodel_headers": True,
            "gfxworld_geometry": True,
            "material_serialization": True,
            "clipmap_havok_2024": True,
            "xfileblock_ordering": True,
            "zombies_script_vm": True,
        }
        plan = conv.build_iaf_manifest(
            game_id="bo3",
            map_id="zm_factory",
            mode="Zombies",
            fps_preset="stretch_144",
            extraction_clearance_granted=True,
            verify_native_contracts=all_true,
        )
        self.assertTrue(plan["target"]["native_emission_ready"])
        self.assertEqual(plan["hardware_budget"]["target_fps"], 144)

    def test_tool_doctor_detects_duplicates_syntax_errors_and_never_deletes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "good_tool.py").write_text("print('hello blackwing')\n", encoding="utf-8")
            (root / "dup_tool.py").write_text("print('hello blackwing')\n", encoding="utf-8")
            (root / "broken_tool.py").write_text("def bad(:\n  pass\n", encoding="utf-8")
            (root / "legacy.lua").write_text("local p = C:\\BO7 Kronos\\mods\nlocal m = 'zm_sat_scarab'\n", encoding="utf-8")

            report = td.audit_tools_directory(root, archive_duplicates=True)
            self.assertTrue(report["ok"])
            self.assertEqual(report["summary"]["total"], 4)
            # Offline scan must never fabricate GREEN
            self.assertEqual(report["summary"]["GREEN"], 0)
            self.assertEqual(report["summary"]["RED"], 1)
            self.assertEqual(report["summary"]["GRAY"], 1)
            self.assertEqual(report["summary"]["YELLOW"], 2)
            # Duplicate archived without deleting original
            self.assertTrue((root / "dup_tool.py").exists())
            self.assertEqual(len(report["archived_copies"]), 1)

    def test_station1_migration_creates_backup_and_reports_missing_honestly(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            s1 = root / "Station1"
            s1.mkdir()
            (s1 / "presets.json").write_text(json.dumps({"relics": ["mortal"]}), encoding="utf-8")
            drive = root / "DriveBlackwing"
            (drive / "Blackwing_Studio_Web_PWA").mkdir(parents=True)
            (drive / "Blackwing_Studio_Web_PWA" / "manifest.json").write_text("{}", encoding="utf-8")
            backups = root / "Backups"

            report = mig.run_station1_inventory_and_backup(s1, drive, backups, create_backup=True)
            self.assertTrue(report["ok"])
            self.assertFalse(report["station1_deleted"])
            self.assertEqual(report["imported_config_count"], 1)
            self.assertTrue(Path(report["backup_path"]).exists())
            self.assertTrue(report["studio_app_folders"]["Blackwing_Studio_Web_PWA"]["found"])
            self.assertFalse(report["studio_app_folders"]["Blackwing_Studio_Mobile_APK"]["found"])
            self.assertGreaterEqual(len(report["missing_sources"]), 2)

    def test_env_verifier_never_exposes_secret_values(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env_file = Path(tmp) / ".env"
            secret = "SUPER_SECRET_TOKEN_DO_NOT_LEAK_999"
            env_file.write_text(
                f'BLACKWING_API_BASE_URL="http://127.0.0.1:8770"\n'
                f'NEXUS_API_BASE_URL="http://127.0.0.1:8790"\n'
                f'BLACKWING_TOOL_BRIDGE_URL="http://127.0.0.1:8791"\n'
                f'BLACKWING_API_TOKEN="{secret}"\n'
                f'NEXUS_AUTH_TOKEN="{secret}"\n'
                f'COMMAND_CENTER_WRITE_TOKEN="{secret}"\n'
                f'BLACKWING_TOOL_BRIDGE_TOKEN="{secret}"\n'
                f'ALLOW_PAID_FALLBACK="false"\n',
                encoding="utf-8",
            )
            report = envcfg.build_sanitized_connectivity_report(env_file, probe_live=False)
            dumped = json.dumps(report)
            self.assertNotIn(secret, dumped)
            self.assertTrue(report["secrets_redacted"])
            self.assertTrue(report["safety_locks"]["allow_paid_fallback_disabled"])
            self.assertTrue(report["safety_locks"]["remote_write_token_configured"])
            self.assertEqual(report["safety_locks"]["scoped_tokens_configured"], 4)
            self.assertEqual(report["safety_locks"]["scoped_tokens_total"], 4)
            self.assertTrue(report["required_env_summary"]["all_eight_configured"])
            self.assertEqual(report["required_env_summary"]["configured_count"], 8)
            self.assertEqual(report["required_env_summary"]["total_required"], 8)
            self.assertTrue(report["endpoints"]["nexus_bridge"]["token_configured"])
            self.assertTrue(report["endpoints"]["tool_bridge"]["token_configured"])
            self.assertTrue(report["rev75_funnel_gate"]["local_only_until_codex_accept"])

            # Paid fallback enabled MUST fail ok=False
            bad_env = Path(tmp) / ".env.paid"
            bad_env.write_text('ALLOW_PAID_FALLBACK="true"\n', encoding="utf-8")
            bad_report = envcfg.build_sanitized_connectivity_report(bad_env, probe_live=False)
            self.assertFalse(bad_report["ok"])
            self.assertFalse(bad_report["safety_locks"]["allow_paid_fallback_disabled"])

            tpl_path = Path(tmp) / ".env.local.template"
            envcfg.write_safe_local_template(tpl_path)
            tpl_text = tpl_path.read_text(encoding="utf-8")
            self.assertIn("ALLOW_PAID_FALLBACK=false", tpl_text)
            self.assertIn("BLACKWING_API_BASE_URL=http://127.0.0.1:8770", tpl_text)
            self.assertIn("NEXUS_API_BASE_URL=http://127.0.0.1:8790", tpl_text)
            self.assertIn("BLACKWING_TOOL_BRIDGE_URL=http://127.0.0.1:8791", tpl_text)
            self.assertNotIn(secret, tpl_text)


if __name__ == "__main__":
    unittest.main(verbosity=2)
