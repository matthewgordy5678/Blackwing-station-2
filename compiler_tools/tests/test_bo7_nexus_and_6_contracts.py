#!/usr/bin/env python3
"""Blackwing Station 2 — Six BO7 Format Contracts & Multi-Lane Integration Regression Suite.

Exercises:
  - All 6 parallel BO7 native format contract parsers (approved evidence promotion,
    unapproved/malformed rejection, and zero fabrication guarantees)
  - SHA-256 research deduplication index (never duplicates completed research)
  - DeepSeek manifest/serializer hunk-overlap conflict detection & Rule 001 stock-edit guard
  - Muse independent verification audit (zero-fuzz, honesty markers, test integrity)
  - Game Dev Giant & Mustafar gameplay/nav/RTX 3060 readiness checks
"""
from __future__ import annotations

import base64
import sys
import unittest
from pathlib import Path

PYTHON_DIR = Path(__file__).resolve().parents[1] / "python"
if str(PYTHON_DIR) not in sys.path:
    sys.path.insert(0, str(PYTHON_DIR))

from bw_bo7_native_format_contracts import (  # noqa: E402
    CONTRACT_IDS,
    EvidenceDeduplicationIndex,
    ingest_evidence_pack_parallel,
)
from bw_bo7_nexus_integration_runner import (  # noqa: E402
    reconcile_deepseek_patch,
    run_anti_evidence_ingest,
    run_gamedev_giant_mustafar_prep,
    run_muse_independent_audit,
)


def _sample_valid_6_evidence() -> list[dict]:
    valid_havok_tag = base64.b64encode(b"\x00\x00\x00\x20TAG0\x00\x00\x00\x10SDKVhk_2024.1.0-r1DATA").decode("ascii")
    return [
        {
            "contract_id": "xmodel_header",
            "source_ref": "anti:stock_dump_xmodel_01",
            "payload": {
                "approved_stock_evidence": True,
                "source_sha256": "a" * 64,
                "reproducible_decoder": "bo7_xmodel_header_decoder_v1",
                "measured_offsets": {"type_hash": 0, "num_lods": 16, "bounds_min": 64},
                "type_hash": "0x35c1c6ba",
                "num_lods": 3,
                "num_bones": 12,
                "num_surfs": 4,
                "lod_distances": [250.0, 900.0, 2400.0],
                "bounds_min": [-64.0, -64.0, 0.0],
                "bounds_max": [64.0, 64.0, 128.0],
                "header_size_bytes": 192,
            },
        },
        {
            "contract_id": "gfxworld_geometry",
            "source_ref": "anti:stock_dump_gfxworld_01",
            "payload": {
                "approved_stock_evidence": True,
                "source_sha256": "b" * 64,
                "reproducible_decoder": "bo7_gfxworld_decoder_v1",
                "measured_offsets": {"type_hash": 0, "vertex_stream": 128, "cell_table": 4096},
                "type_hash": "0x42d2e101",
                "vertex_stream_stride": 32,
                "vertex_count": 48000,
                "index_count": 96000,
                "surface_count": 140,
                "cell_count": 24,
                "world_bounds_min": [-4096.0, -4096.0, -512.0],
                "world_bounds_max": [4096.0, 4096.0, 2048.0],
            },
        },
        {
            "contract_id": "material_serialization",
            "source_ref": "anti:stock_dump_material_01",
            "payload": {
                "approved_stock_evidence": True,
                "source_sha256": "c" * 64,
                "reproducible_decoder": "bo7_material_decoder_v1",
                "measured_offsets": {"type_hash": 0, "techset_ptr": 24, "texture_table": 48},
                "type_hash": "0x778899aa",
                "techset_name": "mc_lit_opaque_zm",
                "texture_table_count": 4,
                "constant_buffer_size": 64,
                "state_bits_count": 12,
            },
        },
        {
            "contract_id": "clipmap_havok_hknpshape",
            "source_ref": "anti:stock_dump_clipmap_01",
            "payload": {
                "approved_stock_evidence": True,
                "source_sha256": "d" * 64,
                "reproducible_decoder": "bo7_havok_tag0_observer",
                "measured_offsets": {"tag0_offset": 4, "sdkv_offset": 12, "f3_flag_offset": 40},
                "type_hash": "0x99887766",
                "havok_sdk_version": "hk_2024.1.0-r1",
                "tile_count": 36,
                "f3_flag": 1,
                "tagfile_base64": valid_havok_tag,
            },
        },
        {
            "contract_id": "xfileblock_stream_order",
            "source_ref": "anti:stock_dump_xfileblocks_01",
            "payload": {
                "approved_stock_evidence": True,
                "source_sha256": "e" * 64,
                "reproducible_decoder": "bo7_xfileblock_observer",
                "measured_offsets": {"block_table_start": 32, "pointer_sentinel": 192},
                "block_names": ["TEMP", "RUNTIME_VIRTUAL", "VIRTUAL", "PHYSICAL"],
                "block_sizes": [65536, 131072, 2097152, 4194304],
                "raw_stream_bytes": 8000000,
                "pointer_sentinel": "0x70",
            },
        },
        {
            "contract_id": "zombies_script_vm_bytecode",
            "source_ref": "anti:stock_dump_scriptvm_01",
            "payload": {
                "approved_stock_evidence": True,
                "source_sha256": "f" * 64,
                "reproducible_decoder": "bo7_gsc_vm_observer",
                "measured_offsets": {"magic_offset": 0, "exports_offset": 64, "imports_offset": 576},
                "magic_header": "GSC_BO7_VM",
                "vm_version": 26,
                "opcode_table_count": 142,
                "table_sections": [
                    {"name": "exports", "offset": 64, "size": 512},
                    {"name": "imports", "offset": 576, "size": 256},
                    {"name": "strings", "offset": 832, "size": 1024},
                ],
                "ships_raw_gscc_in_scripts_compiled": False,
            },
        },
    ]


class SixNativeFormatContractsTests(unittest.TestCase):
    def test_empty_evidence_keeps_all_6_contracts_unverified(self) -> None:
        res = ingest_evidence_pack_parallel([])
        self.assertEqual(res["total_contracts"], 6)
        self.assertEqual(res["verified_count"], 0)
        self.assertEqual(res["unverified_count"], 6)
        self.assertFalse(res["all_verified"])
        for row in res["contracts"]:
            self.assertEqual(row["status"], "UNVERIFIED_CONTRACT")
            self.assertTrue(len(row["missing_fields"]) >= 1)

    def test_all_6_contracts_verify_from_approved_evidence_and_deduplicate_resubmissions(self) -> None:
        idx = EvidenceDeduplicationIndex()
        pack = _sample_valid_6_evidence()
        first = ingest_evidence_pack_parallel(pack, idx)
        self.assertTrue(first["all_verified"])
        self.assertEqual(first["verified_count"], 6)
        self.assertEqual(len(first["duplicates_skipped"]), 0)

        # Re-submitting identical evidence must be deduplicated without re-parsing
        second = ingest_evidence_pack_parallel(pack, idx)
        self.assertEqual(len(second["duplicates_skipped"]), 6)

    def test_unapproved_and_corrupted_evidence_never_promotes(self) -> None:
        bad_pack = [
            {
                "contract_id": "xmodel_header",
                "payload": {
                    "approved_stock_evidence": False,  # unapproved!
                    "type_hash": "0x35c1c6ba",
                    "num_lods": 2,
                    "num_bones": 4,
                    "num_surfs": 2,
                    "lod_distances": [500.0, 200.0],  # non-monotonic!
                    "bounds_min": [0, 0, 0],
                    "bounds_max": [10, 10, 10],
                },
            },
            {
                "contract_id": "clipmap_havok_hknpshape",
                "payload": {
                    "approved_stock_evidence": True,
                    "type_hash": "0x99887766",
                    "havok_sdk_version": "hk_2024.1.0-r1",
                    "tile_count": 0,  # null tiles!
                    "f3_flag": 0,  # missing ROOT.f1 parity!
                    "tagfile_base64": base64.b64encode(b"NOT_A_HAVOK_FILE_0000").decode("ascii"),
                },
            },
            {
                "contract_id": "zombies_script_vm_bytecode",
                "payload": {
                    "approved_stock_evidence": True,
                    "magic_header": "GSC_BO7_VM",
                    "vm_version": 26,
                    "opcode_table_count": 100,
                    "ships_raw_gscc_in_scripts_compiled": True,  # KRONOS-GSC-001 violation!
                    "table_sections": [
                        {"name": "exports", "offset": 64, "size": 512},
                        {"name": "imports", "offset": 100, "size": 256},  # overlaps exports!
                    ],
                },
            },
        ]
        res = ingest_evidence_pack_parallel(bad_pack)
        self.assertEqual(res["verified_count"], 0)
        by_id = {c["contract_id"]: c for c in res["contracts"]}
        self.assertTrue(len(by_id["xmodel_header"]["errors"]) >= 2)
        self.assertTrue(len(by_id["clipmap_havok_hknpshape"]["errors"]) >= 3)
        self.assertTrue(len(by_id["zombies_script_vm_bytecode"]["errors"]) >= 2)

    def test_fabricated_inferred_and_missing_provenance_evidence_strictly_rejected(self) -> None:
        valid_havok_tag = base64.b64encode(b"\x00\x00\x00\x20TAG0\x00\x00\x00\x10SDKVhk_2024.1.0-r1DATA").decode("ascii")
        fabricated_pack = [
            {
                "contract_id": "clipmap_havok_hknpshape",
                "payload": {
                    "approved_stock_evidence": True,
                    "source_sha256": "1" * 64,
                    "reproducible_decoder": "fake_extractor",
                    "measured_offsets": {"tag0_offset": 4},
                    "type_hash": "0x2e4a7c91",  # known hardcoded placeholder hash!
                    "havok_sdk_version": "hk_2024.1.0-r1",
                    "tile_count": 12,
                    "f3_flag": 1,
                    "tagfile_base64": valid_havok_tag,
                },
            },
            {
                "contract_id": "xmodel_header",
                "payload": {
                    "approved_stock_evidence": True,
                    "inferred": True,  # inferred evidence must be rejected!
                    "source_sha256": "2" * 64,
                    "reproducible_decoder": "guess_decoder",
                    "measured_offsets": {"header": 0},
                    "type_hash": "0x35c1c6ba",
                    "num_lods": 2,
                    "num_bones": 4,
                    "num_surfs": 2,
                    "lod_distances": [200.0, 500.0],
                    "bounds_min": [0, 0, 0],
                    "bounds_max": [10, 10, 10],
                },
            },
            {
                "contract_id": "xfileblock_stream_order",
                "payload": {
                    "approved_stock_evidence": True,
                    # Missing source_sha256, measured_offsets, and reproducible_decoder!
                    "block_names": ["TEMP", "RUNTIME_VIRTUAL", "VIRTUAL", "PHYSICAL"],
                    "block_sizes": [65536, 131072, 2097152, 4194304],
                    "pointer_sentinel": "0x70",
                },
            },
        ]
        res = ingest_evidence_pack_parallel(fabricated_pack)
        self.assertEqual(res["verified_count"], 0)
        by_id = {c["contract_id"]: c for c in res["contracts"]}
        self.assertEqual(by_id["clipmap_havok_hknpshape"]["status"], "UNVERIFIED_CONTRACT")
        self.assertTrue(any("0x2e4a7c91" in e.lower() or "placeholder" in e.lower() or "fabricated" in e.lower() for e in by_id["clipmap_havok_hknpshape"]["errors"]))
        self.assertEqual(by_id["xmodel_header"]["status"], "UNVERIFIED_CONTRACT")
        self.assertTrue(any("inferred" in e.lower() or "fabricated" in e.lower() for e in by_id["xmodel_header"]["errors"]))
        self.assertEqual(by_id["xfileblock_stream_order"]["status"], "UNVERIFIED_CONTRACT")
        xf_reasons = by_id["xfileblock_stream_order"]["errors"] + by_id["xfileblock_stream_order"]["missing_fields"]
        self.assertTrue(any("source_sha256" in e for e in xf_reasons))
        self.assertTrue(any("measured_offsets" in e for e in xf_reasons))


class MultiLaneOrchestratorTests(unittest.TestCase):
    def test_deepseek_reconciler_detects_overlap_and_allows_clean_hunks(self) -> None:
        overlapping_diff = "\n".join([
            "--- a/bo7_ff_writer.py",
            "+++ b/bo7_ff_writer.py",
            "@@ -150,5 +150,8 @@",
            "+# conflicting manifest edit",
        ])
        bad = reconcile_deepseek_patch(overlapping_diff)
        self.assertFalse(bad["ok"])
        self.assertEqual(bad["conflict_count"], 1)
        self.assertEqual(bad["conflicts"][0]["file"], "bo7_ff_writer.py")

        clean_diff = "\n".join([
            "--- a/bw_bo7_manifest_codec.py",
            "+++ b/bw_bo7_manifest_codec.py",
            "@@ -140,4 +140,10 @@",
            "+def build_custom_manifest_helper(): pass",
        ])
        good = reconcile_deepseek_patch(clean_diff)
        self.assertTrue(good["ok"])
        self.assertEqual(good["conflict_count"], 0)

        # Rule 001 stock binary rejection
        stock_diff = "--- a/zm_sat_firefly.ff\n+++ b/zm_sat_firefly.ff\n@@ -1,1 +1,1 @@\n"
        stock_res = reconcile_deepseek_patch(stock_diff)
        self.assertFalse(stock_res["ok"])
        self.assertEqual(stock_res["stock_violations"], ["zm_sat_firefly.ff"])

    def test_muse_audit_and_anti_and_gamedev_lanes(self) -> None:
        anti = run_anti_evidence_ingest([])
        self.assertEqual(anti["lane"], "Anti")
        self.assertGreaterEqual(anti["dedup_index_size"], 1)

        muse = run_muse_independent_audit(contract_report=anti)
        self.assertTrue(muse["ok"], f"Muse audit failed: {muse}")
        self.assertEqual(muse["contracts_tracked"], len(CONTRACT_IDS))

        gamedev = run_gamedev_giant_mustafar_prep()
        self.assertTrue(gamedev["ok"])
        self.assertTrue(gamedev["giant"]["fps_90plus_analytical"])
        self.assertTrue(gamedev["mustafar"]["fx_overdraw_capped"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
