#!/usr/bin/env python3
"""Blackwing Station 2 — P1 Compiler Core & Phases 6–12 Regression Test Suite.

Exercises every P1 compiler module (`bw_bo7_p1_compiler_core.py`) and every
Phase 6–12 module (`bw_bo7_phases_6_to_12.py`) including negative/failure cases,
Rule 001 stock-edit refusal, and explicit `UNVERIFIED_CONTRACT` honesty markers.

Usage:
  python3 compiler_tools/tests/test_bo7_p1_and_phases_6_12.py
"""
from __future__ import annotations

import math
import struct
import sys
import unittest
from pathlib import Path

PYTHON_MOD_DIR = Path(__file__).resolve().parents[1] / "python"
if str(PYTHON_MOD_DIR) not in sys.path:
    sys.path.insert(0, str(PYTHON_MOD_DIR))

from bw_bo7_p1_compiler_core import (  # noqa: E402
    AssetDependencyRegistry,
    AssetNode,
    PointerRelocationEntry,
    PointerRelocationTable,
    author_havok_collision_ir,
    diagnose_mustafar_crash,
    serialize_ir_geometry_checked,
)
from bw_bo7_phases_6_to_12 import (  # noqa: E402
    build_universal_conversion_plan,
    convert_gameplay_entities,
    convert_lighting_and_materials,
    generate_compiler_self_repair,
    generate_lod_mesh_vertex_clustering,
    optimize_for_rtx3060_12gb,
    plan_memory_and_streaming,
    run_automatic_map_testing,
)


class P1CompilerCoreTests(unittest.TestCase):
    def test_geometry_serialization_partitioning_and_nan_rejection(self) -> None:
        # 2 valid tris + 1 degenerate tri, force surface split at max_verts_per_surface=4
        pos = [
            [0, 0, 0], [10, 0, 0], [0, 10, 0],
            [20, 0, 0], [30, 0, 0], [20, 10, 0],
        ]
        idx = [0, 1, 2, 0, 0, 1, 3, 4, 5]
        res = serialize_ir_geometry_checked("mustafar_bridge", pos, idx, max_verts_per_surface=4)
        self.assertEqual(res.dropped_degenerate_triangles, 1)
        self.assertEqual(len(res.surfaces), 2)
        self.assertEqual(res.total_triangles, 2)
        self.assertEqual(res.surfaces[0].index_format, "u16")
        self.assertEqual(len(res.surfaces[0].vertex_bytes), 3 * 32)
        self.assertEqual(res.native_binary_header_status, "UNVERIFIED_CONTRACT")

        # Non-finite coordinate must fail closed
        with self.assertRaises(ValueError):
            serialize_ir_geometry_checked("bad_nan", [[float("nan"), 0, 0], [1, 0, 0], [0, 1, 0]], [0, 1, 2])

    def test_pointer_relocation_table_bounds_alignment_and_encoding(self) -> None:
        tbl = PointerRelocationTable({0: 64, 1: 128})
        tbl.add_relocation(PointerRelocationEntry(0, 8, 1, 32, "ptr64_ff", alignment=8, symbol="xmodel_surfs"))
        tbl.add_relocation(PointerRelocationEntry(0, 24, 1, 64, "block_tag_0x70", alignment=8, symbol="mat_ptr"))
        tbl.add_relocation(PointerRelocationEntry(1, 4, 0, 16, "ptr32_ff", alignment=4, symbol="rel32"))

        # Unaligned site rejected
        with self.assertRaises(ValueError):
            tbl.add_relocation(PointerRelocationEntry(0, 10, 1, 16, "ptr64_ff", alignment=8))
        # Out-of-bounds target rejected
        with self.assertRaises(ValueError):
            tbl.add_relocation(PointerRelocationEntry(0, 32, 1, 999, "ptr64_ff", alignment=8))
        # Duplicate site rejected
        with self.assertRaises(ValueError):
            tbl.add_relocation(PointerRelocationEntry(0, 8, 1, 16, "ptr64_ff", alignment=8))

        bufs = {0: bytearray(64), 1: bytearray(128)}
        rep = tbl.encode_stream_markers(bufs)
        self.assertTrue(rep["ok"])
        self.assertEqual(rep["applied_count"], 3)
        self.assertEqual(struct.unpack_from("<Q", bufs[0], 8)[0], 0xFFFFFFFFFFFFFFFF)
        self.assertEqual(struct.unpack_from("<Q", bufs[0], 24)[0] >> 56, 0x70)
        self.assertEqual(struct.unpack_from("<I", bufs[1], 4)[0], 0xFFFFFFFF)
        self.assertEqual(rep["native_stream_block_contract"], "UNVERIFIED_CONTRACT")

    def test_asset_dependency_registry_topo_cycle_host_and_32_slot_cap(self) -> None:
        reg = AssetDependencyRegistry("zm_mustafar")
        reg.register(AssetNode(1, "mat_lava", "material", "zm_mustafar"))
        reg.register(AssetNode(2, "mdl_catwalk", "xmodel", "zm_mustafar", dependencies=("mat_lava",)))
        plan = reg.build_registration_plan()
        self.assertTrue(plan["ok"])
        self.assertEqual(plan["topological_order"], ["mat_lava", "mdl_catwalk"])
        self.assertTrue(plan["host_dependency_eliminated"])

        # Cycle + permanent host dependency + 32-slot overflow detection
        bad = AssetDependencyRegistry("zm_mustafar")
        bad.register(AssetNode(1, "a", "xmodel", "zm_sat_scarab", dependencies=("b",)))
        bad.register(AssetNode(2, "b", "xmodel", "zm_mustafar", dependencies=("a",)))
        bad_plan = bad.build_registration_plan(active_custom_zones=[f"zm_extra_{i}" for i in range(25)])
        self.assertFalse(bad_plan["ok"])
        self.assertEqual(set(bad_plan["cycle_nodes"]), {"a", "b"})
        self.assertFalse(bad_plan["host_dependency_eliminated"])
        self.assertTrue(bad_plan["slot_overflow"])

    def test_havok_collision_authoring_classification_and_missing_tile_guard(self) -> None:
        pos = [
            # Floor triangle in tile (0, 0)
            [0, 0, 0], [100, 0, 0], [0, 100, 0],
            # Stair ramp (~35 deg slope)
            [100, 0, 0], [200, 0, 70], [100, 100, 0],
            # Vertical wall
            [0, 0, 0], [0, 100, 0], [0, 0, 100],
        ]
        idx = [0, 1, 2, 0, 1, 2, 3, 4, 5, 6, 7, 8]  # includes 1 duplicate floor tri
        rep = author_havok_collision_ir(pos, idx, tile_size=512.0, required_walk_points=[[25, 25, 0]])
        self.assertTrue(rep.ok)
        self.assertEqual(rep.walkable_floor_triangles, 1)
        self.assertEqual(rep.stair_triangles, 1)
        self.assertEqual(rep.wall_triangles, 1)
        self.assertEqual(rep.dropped_duplicates, 1)
        self.assertEqual(rep.manifest_f3_flag, 1)
        self.assertEqual(rep.native_havok_contract_status, "UNVERIFIED_CONTRACT")

        # Missing tile around spawn point triggers zm_sat_scarab crash guard
        gap_rep = author_havok_collision_ir(pos, idx, tile_size=512.0, required_walk_points=[[2048, 2048, 0]])
        self.assertFalse(gap_rep.ok)
        self.assertEqual(gap_rep.missing_tile_gaps, [(4, 4)])

        # NaN fails closed
        with self.assertRaises(ValueError):
            author_havok_collision_ir([[float("inf"), 0, 0], [1, 0, 0], [0, 1, 0]], [0, 1, 2])

    def test_mustafar_bo3_crash_diagnosis(self) -> None:
        zone_txt = "\n".join(
            [f"fx,custom/lava_fx_{i}" for i in range(1605)]
            + [
                "xpak,zm_mustafar_images.xpak",
                "scriptparsetree,scripts/zm/zm_mustafar.gsc",
            ]
        )
        gsc = {"zm_mustafar.gsc": "#using scripts\\zm\\zm_mustafar_traps;\nvoid main() {}"}
        log = "ERROR: G_Spawn: no free entities\nException 0xc0000005 at 0x00007FF7"
        diag = diagnose_mustafar_crash(
            zone_text=zone_txt,
            gsc_sources=gsc,
            crash_log=log,
            entity_count=2140,
            xpak_files_present=[],
        )
        self.assertFalse(diag["ok"])
        codes = {f["code"] for f in diag["findings"]}
        self.assertIn("BO3_POOL_OVERFLOW", codes)
        self.assertIn("BO3_ENTITY_CAP_EXCEEDED", codes)
        self.assertIn("BO3_MISSING_ZONE_SCRIPT", codes)
        self.assertIn("BO3_MISSING_XPAK", codes)
        self.assertIn("BO3_G_SPAWN_NO_FREE_ENTITIES", codes)


class Phases6To12Tests(unittest.TestCase):
    def test_phase6_rtx3060_lod_batching_and_vram_optimization(self) -> None:
        # Dense 4x4 grid mesh (18 quads = 32 tris) for real LOD vertex clustering
        pts = [[x * 4.0, y * 4.0, 0.0] for y in range(5) for x in range(5)]
        tris: list[int] = []
        for y in range(4):
            for x in range(4):
                i0 = y * 5 + x
                tris.extend([i0, i0 + 1, i0 + 6, i0, i0 + 6, i0 + 5])

        lod = generate_lod_mesh_vertex_clustering(pts, tris, cell_size=10.0)
        self.assertLess(lod["lod_triangles"], lod["original_triangles"])

        meshes = [
            {"name": f"panel_{i}", "material": "mc_lit_opaque_zm", "positions": pts, "indices": tris}
            for i in range(6)
        ]
        textures = [
            {"name": "lava_diffuse_4k", "width": 4096, "height": 4096, "format": "BC7", "hero": False},
            {"name": "hero_skybox_4k", "width": 4096, "height": 4096, "format": "BC7", "hero": True},
        ]
        opt = optimize_for_rtx3060_12gb(meshes, textures)
        self.assertTrue(opt["ok"])
        self.assertEqual(opt["measurement_type"], "OFFLINE_ANALYTICAL_BUDGET_NOT_LIVE_GAMEPLAY")
        self.assertEqual(opt["original_draw_calls"], 6)
        self.assertEqual(opt["batched_draw_calls"], 1)
        self.assertGreater(opt["draw_call_reduction_pct"], 80.0)
        self.assertLess(opt["optimized_vram_mb"], opt["raw_vram_mb"])
        self.assertEqual(len(opt["clamped_textures"]), 1)
        self.assertTrue(opt["meets_90_to_120fps_analytical_target"])

    def test_phase7_universal_conversion_eliminates_host_dependencies(self) -> None:
        plan = build_universal_conversion_plan("mustafar", [
            {"name": "mat_rock", "type": "material", "owner_zone": "zm_sat_scarab"},
            {"name": "mdl_bridge", "type": "xmodel", "owner_zone": "zm_mustafar", "dependencies": ["mat_rock"]},
        ])
        self.assertTrue(plan["ok"])
        self.assertTrue(plan["host_dependency_eliminated"])
        self.assertEqual(plan["rehomed_from_stock_host"], ["mat_rock"])
        self.assertEqual(plan["native_asset_binary_status"], "UNVERIFIED_CONTRACT")

    def test_phase8_lighting_materials_and_fx_capping(self) -> None:
        res = convert_lighting_and_materials(
            materials=[
                {"name": "mustafar_lava", "bo3_techset": "mc_lava_scroll", "emissive_scale": 2.5},
                {"name": "weird_shader", "bo3_techset": "mc_custom_unknown"},
            ],
            lights=[{"name": f"l_{i}", "casts_shadow": True, "intensity": 150.0} for i in range(20)],
            fx_emitters=[{"name": "lava_plume", "kind": "lava", "max_particles": 1200, "overdraw_layers": 9}],
        )
        self.assertEqual(res["materials"][0]["bo7_techset"], "mc_lit_emissive_scroll_zm")
        self.assertEqual(res["unmapped_bo3_techsets"], ["mc_custom_unknown"])
        self.assertEqual(res["shadow_casting_lights"], 16)
        self.assertEqual(len(res["downgraded_shadow_lights"]), 4)
        self.assertEqual(res["fx_emitters"][0]["max_particles"], 256)
        self.assertEqual(res["fx_emitters"][0]["overdraw_layers"], 4)

    def test_phase9_gameplay_conversion_and_incompatible_gsc_detection(self) -> None:
        res = convert_gameplay_entities(
            entities=[
                {"classname": "zombie_door", "targetname": "door_bridge", "zombie_cost": 1250},
                {"classname": "vending_packapunch", "targetname": "pap_core", "origin": [100, 200, 0]},
                {"classname": "info_player_start", "targetname": "spawn_0", "origin": [0, 0, 0]},
                {"classname": "actor_spawner_zm", "targetname": "z_spawn_0", "origin": [200, 0, 0]},
                {"classname": "legacy_unknown_trigger", "targetname": "bad_trig"},
            ],
            gsc_scripts={
                "zm_mustafar.gsc": "void init() {\n  zm_utility::wait_network_frame();\n  add_zombie_weapon(\"ray_gun\");\n}\n"
            },
        )
        self.assertFalse(res["ok"])
        self.assertEqual(res["converted_count"], 4)
        self.assertEqual(len(res["unsupported_entities"]), 1)
        self.assertGreaterEqual(len(res["incompatible_scripts"]), 2)

    def test_phase10_automatic_map_testing_detects_all_four_defects(self) -> None:
        report = run_automatic_map_testing(
            floor_aabbs=[{"min": [-200, -200, -16], "max": [200, 200, 0]}],
            stairs=[{"id": "stair_steep", "step_height": 34.0, "step_run": 12.0}],
            invisible_walls=[{"id": "bad_clip_1", "p1": [50, -50], "p2": [50, 50], "blocks_players": True}],
            nav_nodes=[
                {"id": "n0", "origin": [0, 0, 0]},
                {"id": "n1", "origin": [100, 0, 0]},
                {"id": "n2", "origin": [800, 800, 0]},  # missing floor + disconnected
            ],
            nav_edges=[("n0", "n1")],  # cut by bad_clip_1!
            player_spawns=[{"id": "p0", "origin": [0, 0, 0]}],
            zombie_spawns=[{"id": "z0", "origin": [100, 0, 0]}],
            objectives=[{"id": "pap", "origin": [800, 800, 0]}],
        )
        self.assertFalse(report["ok"])
        issues = {r["issue"] for r in report["repairs"]}
        self.assertEqual(
            issues,
            {"MISSING_FLOOR", "BROKEN_STAIRS", "INVISIBLE_WALL_BLOCKS_NAV", "UNREACHABLE_AREA"},
        )

    def test_phase11_memory_and_streaming_demotion_and_peak_window(self) -> None:
        zones = [
            {
                "name": "zm_start",
                "adjacent": ["zm_bridge"],
                "assets": [
                    {"name": "shared_hud", "vram_mb": 200, "ram_mb": 100, "resident": True, "used_in_zone_count": 3},
                    {"name": "start_only_statue", "vram_mb": 500, "ram_mb": 250, "resident": True, "used_in_zone_count": 1},
                ],
            },
            {
                "name": "zm_bridge",
                "adjacent": ["zm_start"],
                "assets": [
                    {"name": "bridge_lava", "vram_mb": 900, "ram_mb": 400, "resident": False, "used_in_zone_count": 1},
                ],
            },
        ]
        plan = plan_memory_and_streaming(zones)
        self.assertTrue(plan["ok"])
        self.assertEqual(plan["demoted_to_streamed"], ["zm_start:start_only_statue"])
        self.assertEqual(plan["always_resident_vram_mb"], 200.0)
        self.assertEqual(plan["peak_vram_mb"], 1600.0)

    def test_phase12_compiler_self_repair_and_rule001_stock_guard(self) -> None:
        res = generate_compiler_self_repair([
            {"code": "FLATBUFFERS_BOUNDARY", "detail": "field offset escaped tsize"},
            {"code": "HAVOK_MISSING_TILE", "detail": "spawn cell (4,4) missing"},
        ])
        self.assertTrue(res["ok"])
        self.assertEqual(res["repair_count"], 2)
        self.assertIn("DeepSeek", res["coordination"])
        self.assertIn("Codex", res["coordination"])
        self.assertIn("Muse", res["coordination"])

        # Rule 001: self-repair must refuse any stock binary target
        with self.assertRaises(ValueError):
            generate_compiler_self_repair([{"code": "CUSTOM", "target_file": "zm_sat_scarab.ff"}])


if __name__ == "__main__":
    unittest.main(verbosity=2)
