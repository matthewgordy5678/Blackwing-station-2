#!/usr/bin/env python3
"""Regression tests for Evidence-Integrity Stock BO7 Extractor & Hardened 13-Step P0 Local Integration Orchestrator."""

from __future__ import annotations

import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "compiler_tools" / "python"))
sys.path.insert(0, str(ROOT / "scripts"))

import bw_bo7_stock_evidence_extractor as extractor  # noqa: E402
import bw_p0_local_integration_orchestrator as orchestrator  # noqa: E402


class TestP0LocalIntegrationAndExtractor(unittest.TestCase):
    def test_extractor_reads_havok_gsc_and_json_dumps_without_modifying_stock_files(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            ev_dir = root / "dumps"
            ev_dir.mkdir()

            # 1. Synthetic Havok 2024 TAG0/SDKV binary dump fixture (test fixture only)
            hk_bytes = b"\x00\x00TAG0\x00\x00\x00\x20SDKVhk_2024.1.0-r1\x00\x00hknpShape\x00hknpMesh\x00"
            (ev_dir / "zm_sat_firefly_collision.hkx").write_bytes(hk_bytes)

            # 2. Synthetic GSC VM header dump fixture
            gsc_hdr = b"\x80GSC" + bytes([0x39, 0, 0, 0]) + struct.pack("<H", 164) + bytes(6) + struct.pack("<III", 64, 256, 512) + bytes(32)
            (ev_dir / "zm_test.gscc").write_bytes(gsc_hdr)

            # 3. XFileBlock header JSON dump fixture
            (ev_dir / "xfileblocks.json").write_text(
                json.dumps(
                    {
                        "block_names": ["TEMP", "RUNTIME_VIRTUAL", "VIRTUAL", "PHYSICAL"],
                        "block_sizes": [1024, 4096, 65536, 131072],
                        "pointer_fixup_sentinel": "0xffffffffffffffff",
                    }
                ),
                encoding="utf-8",
            )

            # 4. Separate byte-exact LF manifest vs CRLF normalized-only manifest
            (ev_dir / "retail_manifest_lf.csv").write_bytes(
                b"asset_type,name,size\nxmodel,zm_hero_01,1024\nxmodelsurfs,zm_hero_01_s0,4096\n"
            )
            (ev_dir / "retail_manifest_crlf.csv").write_bytes(
                b"asset_type,name,size\r\nxmodel,zm_hero_01,1024\r\n"
            )

            # 5. XModelSurfs payloads covering aligned 0xFFFFFFFFFFFFFFFF AND 0x0000000000000070 sentinels
            (ev_dir / "sample_mesh_ff.xmodelsurf").write_bytes(
                b"\x01\x02\x03\x04" * 4 + (b"\xff" * 8) + b"\xaa\xbb\xcc\xdd" * 4
            )
            (ev_dir / "sample_mesh_70.xmodelsurf").write_bytes(
                b"\x10\x20\x30\x40" * 4 + struct.pack("<Q", 0x70) + b"\x55\x66\x77\x88" * 4
            )

            # 6. Stock .ff sentinel file (file count must NOT substitute for decoded payload evidence)
            stock_ff = root / "zm_sat_firefly.ff"
            original_ff_bytes = b"TAFF_STOCK_READONLY_SENTINEL"
            stock_ff.write_bytes(original_ff_bytes)

            report = extractor.extract_evidence_from_local_directories(
                bo7_dir=root,
                extra_evidence_dir=ev_dir,
            )
            self.assertTrue(report["rule_001_read_only"])
            self.assertTrue(report["zero_fabricated_hashes_policy"])
            self.assertTrue(report["file_counts_are_not_decoded_evidence"])
            self.assertEqual(report["stock_files_modified"], 0)
            self.assertEqual(stock_ff.read_bytes(), original_ff_bytes)
            self.assertEqual(report["stock_ff_discovered_count"], 1)
            self.assertEqual(report["decoded_ff_payload_count"], 0)
            self.assertEqual(len(report["decoded_ff_observations"]), 1)
            self.assertEqual(len(report["observation_tools"]), 5)
            # Raw unattested local observations MUST preserve honest 0/6 status
            self.assertEqual(report["verified_count"], 0)
            self.assertEqual(len(report["unresolved_contracts"]), 6)

            # Verify CRLF vs LF separation
            by_name = {Path(m["path"]).name: m for m in report["manifest_reports"]}
            self.assertTrue(by_name["retail_manifest_lf.csv"]["byte_exact_roundtrip_verified"])
            self.assertTrue(by_name["retail_manifest_lf.csv"]["normalized_text_roundtrip_verified"])
            self.assertFalse(by_name["retail_manifest_crlf.csv"]["byte_exact_roundtrip_verified"])
            self.assertTrue(by_name["retail_manifest_crlf.csv"]["normalized_text_roundtrip_verified"])
            self.assertEqual(by_name["retail_manifest_crlf.csv"]["roundtrip_mode"], "normalized_text_only")

            # Verify both aligned retail sentinels (0xFFFFFFFFFFFFFFFF and 0x70) were measured
            xm_obs = [o for o in report["raw_observations"] if o.get("tool") == "bo7_xmodelsurfs_sampler"]
            sentinels_seen = {o["pointer_sentinel_hex"] for o in xm_obs}
            self.assertIn("0xFFFFFFFFFFFFFFFF", sentinels_seen)
            self.assertIn("0x0000000000000070", sentinels_seen)

            # Verify zero hardcoded 0x2e4a7c91 or fabricated f3_flag or fake approved_stock_evidence=True
            serialized = json.dumps(report)
            self.assertNotIn("0x2e4a7c91", serialized.lower())
            for sub in report["evidence"]:
                payload = sub["payload"]
                self.assertFalse(payload.get("approved_stock_evidence", False))
                self.assertEqual(len(payload.get("source_sha256", "")), 64)

    def test_extractor_validates_imported_evidence_signatures_upload_auth_and_stock_output_guard(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            stock_dir = root / "cod25"
            stock_dir.mkdir()
            src_file = stock_dir / "zm_sample.bin"
            src_file.write_bytes(b"A" * 128)
            real_sha = extractor.sha256_file(src_file)

            # 1. Reject output path overwriting stock .ff or inside cod25
            with self.assertRaises(ValueError):
                extractor.validate_safe_output_path(root / "zm_sat_firefly.ff", protected_stock_roots=[stock_dir])
            with self.assertRaises(ValueError):
                extractor.validate_safe_output_path(stock_dir / "report.json", protected_stock_roots=[stock_dir])

            # 2. Reject unapproved upload destination and unauthenticated transfers
            unapproved = extractor.push_evidence_to_station2("https://evil.example.com", [{"a": 1}], write_token="tok")
            self.assertFalse(unapproved["pushed"])
            self.assertFalse(unapproved["destination_approved"])

            unauth = extractor.push_evidence_to_station2("http://127.0.0.1:3000", [{"a": 1}], write_token="")
            self.assertFalse(unauth["pushed"])
            self.assertFalse(unauth["authenticated"])

            # 3. Validate imported evidence against source hash, offsets, and independent signature
            offsets = {"type_hash": 0, "num_lods": 16}
            bad_hash_rec = {
                "contractId": "xmodel_header",
                "source_file": str(src_file),
                "payload": {
                    "approved_stock_evidence": True,
                    "source_sha256": "0" * 64,
                    "measured_offsets": offsets,
                },
            }
            ok_bad, reasons_bad = extractor.verify_imported_evidence_record(bad_hash_rec, [stock_dir])
            self.assertFalse(ok_bad)
            self.assertTrue(any("mismatch" in r.lower() for r in reasons_bad))

            # Self-signed record must be rejected
            self_sig = extractor.compute_independent_attestation_digest("xmodel_header", real_sha, offsets, "anti")
            self_signed_rec = {
                "contractId": "xmodel_header",
                "source_file": str(src_file),
                "submitted_by": "anti",
                "independent_signature": {
                    "signer": "anti",
                    "signed_at": "2026-12-15T00:00:00Z",
                    "signature_sha256": self_sig,
                },
                "payload": {
                    "approved_stock_evidence": True,
                    "source_sha256": real_sha,
                    "measured_offsets": offsets,
                },
            }
            ok_self, reasons_self = extractor.verify_imported_evidence_record(self_signed_rec, [stock_dir])
            self.assertFalse(ok_self)
            self.assertTrue(any("self-signed" in r.lower() for r in reasons_self))

            # Independently signed record (submitted by anti, signed by codex_5) passes
            good_sig = extractor.compute_independent_attestation_digest("xmodel_header", real_sha, offsets, "codex_5")
            good_rec = {
                "contractId": "xmodel_header",
                "source_file": str(src_file),
                "submitted_by": "anti",
                "independent_signature": {
                    "signer": "codex_5",
                    "signed_at": "2026-12-15T00:00:00Z",
                    "signature_sha256": good_sig,
                },
                "payload": {
                    "approved_stock_evidence": True,
                    "source_sha256": real_sha,
                    "measured_offsets": offsets,
                },
            }
            ok_good, reasons_good = extractor.verify_imported_evidence_record(good_rec, [stock_dir])
            self.assertTrue(ok_good, reasons_good)

    def test_p0_orchestrator_real_muse_nexus_ack_kino_checkpoints_and_stock_integrity(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            bo7_root = root / "bo7"
            (bo7_root / "cod25").mkdir(parents=True)
            stock_ff = bo7_root / "cod25" / "zm_sat_firefly.ff"
            stock_ff.write_bytes(b"TAFF_ORIGINAL_BYTES_12345")

            s1 = root / "Station1"
            s1.mkdir()
            (s1 / "blackwing_presets.json").write_text('{"preset":"outbreak"}', encoding="utf-8")

            tools_dir = root / "tools"
            tools_dir.mkdir()
            (tools_dir / "good.py").write_text("print('ok')\n", encoding="utf-8")
            (tools_dir / "broken.py").write_text("def broken(:\n  pass\n", encoding="utf-8")

            # Provide authorized BO3 Zombies Chronicles Kino source (zm_theater)
            bo3_dir = root / "BO3"
            (bo3_dir / "zone").mkdir(parents=True)
            (bo3_dir / "zone" / "zm_theater.ff").write_bytes(b"BO3_KINO_MARKER")

            drive_dir = root / "DriveBlackwing"
            (drive_dir / "Blackwing_Studio_Web_PWA").mkdir(parents=True)

            ckpt = root / "orchestrator_checkpoint.json"

            # 1. Offline run WITHOUT independent Muse responder must NOT claim independent_muse_verified
            report_offline = orchestrator.run_p0_local_integration(
                bo7_root=bo7_root,
                station1_dir=s1,
                drive_blackwing_dir=drive_dir,
                backup_root=root / "backups",
                tools_root=tools_dir,
                bo1_dir=None,
                bo3_dir=bo3_dir,
                evidence_dir=None,
                env_file=None,
                probe_network=False,
                checkpoint_file=ckpt,
                resume=True,
                min_backup_free_bytes=1024,
            )
            self.assertEqual(report_offline["schema_version"], "BW-P0-LOCAL-INTEGRATION/2")
            self.assertTrue(report_offline["stock_integrity"]["verified"])
            self.assertEqual(report_offline["stock_integrity"]["files_checked"], 1)
            self.assertFalse(report_offline["muse_audit"]["independent_muse_verified"])
            self.assertFalse(report_offline["muse_audit"]["all_safety_checks_passed"])
            self.assertTrue(report_offline["muse_audit"]["local_measured_safety_checks_passed"])

            # Verify genuine Drive sync manifest was written and SHA-256 verified
            sync_manifest = drive_dir / "Blackwing_Studio_Web_PWA" / "blackwing_station2_sync_manifest.json"
            self.assertTrue(sync_manifest.exists())
            self.assertEqual(len(report_offline["mobile_sync_report"]["synced_targets"]), 1)

            # Verify Kino resolved to BO3 Zombies Chronicles zm_theater and 4 readiness stages are separated
            step_9_11 = next(s for s in report_offline["steps"] if s["step"] == "9-11")
            self.assertEqual(step_9_11["kino_source_resolution"]["game_id"], "bo3")
            self.assertEqual(step_9_11["kino_source_resolution"]["map_id"], "zm_theater")
            kino = next(c for c in step_9_11["candidates"] if c["id"] == "kino")
            self.assertTrue(kino["readiness_stages"]["conversion_planning_ready"])
            self.assertFalse(kino["readiness_stages"]["native_compilation_ready"])
            self.assertFalse(kino["readiness_stages"]["deployment_ready"])
            self.assertFalse(kino["readiness_stages"]["live_gameplay_verified"])

            # Verify RED tool was NOT falsely marked acknowledged while offline
            step_5_7 = next(s for s in report_offline["steps"] if s["step"] == "5-7")
            self.assertEqual(step_5_7["repair_dispatch_summary"]["acknowledged_count"], 0)
            self.assertEqual(step_5_7["repair_dispatch_summary"]["unacknowledged_count"], 1)

            # 2. Second run with same checkpoint resumes step 1-2, plus real Nexus ack & independent Muse response
            report_live = orchestrator.run_p0_local_integration(
                bo7_root=bo7_root,
                station1_dir=s1,
                drive_blackwing_dir=drive_dir,
                backup_root=root / "backups",
                tools_root=tools_dir,
                bo1_dir=None,
                bo3_dir=bo3_dir,
                evidence_dir=None,
                env_file=None,
                probe_network=False,
                checkpoint_file=ckpt,
                resume=True,
                min_backup_free_bytes=1024,
                repair_dispatcher=lambda item: {"acknowledged": True, "ack_id": "ack-101", "acknowledged_by": item["assigned_agent"]},
                muse_responder=lambda payload: {"auditor_id": "muse-independent-v2", "ok": True, "signature_sha256": "a" * 64},
            )
            self.assertIn("1-2", report_live["resumed_steps"])
            self.assertTrue(report_live["muse_audit"]["independent_muse_verified"])
            self.assertTrue(report_live["muse_audit"]["all_safety_checks_passed"])
            step_5_7_live = next(s for s in report_live["steps"] if s["step"] == "5-7")
            self.assertTrue(step_5_7_live["repair_dispatch_summary"]["all_acknowledged"])

            # 3. Stock tampering detected by before-and-after checksums fails overall_ok
            report_tamper = orchestrator.run_p0_local_integration(
                bo7_root=bo7_root,
                station1_dir=s1,
                drive_blackwing_dir=drive_dir,
                backup_root=root / "backups",
                tools_root=tools_dir,
                bo1_dir=None,
                bo3_dir=bo3_dir,
                checkpoint_file=None,
                min_backup_free_bytes=1024,
                stock_tamper_hook=lambda: stock_ff.write_bytes(b"TAMPERED_BYTES"),
            )
            self.assertFalse(report_tamper["stock_integrity"]["verified"])
            self.assertFalse(report_tamper["overall_ok"])
            self.assertIn("13", report_tamper["failed_steps"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
