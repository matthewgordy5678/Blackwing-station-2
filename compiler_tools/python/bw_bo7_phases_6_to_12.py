#!/usr/bin/env python3
"""Blackwing Station 2 — Phases 6–12 Executable Compiler Modules (Python 3).

Delivers executable, regression-tested compiler passes for Phases 6–12 without
fabricating native retail BO7 binary format support or live GPU gameplay results:

  - Phase 6:  Automatic FPS Optimization (`optimize_for_rtx3060_12gb`)
  - Phase 7:  Universal Map Conversion (`build_universal_conversion_plan`)
  - Phase 8:  Lighting and Materials (`convert_lighting_and_materials`)
  - Phase 9:  Gameplay Conversion (`convert_gameplay_entities`)
  - Phase 10: Automatic Map Testing (`run_automatic_map_testing`)
  - Phase 11: Memory and Streaming (`plan_memory_and_streaming`)
  - Phase 12: Compiler Self-Repair (`generate_compiler_self_repair`)

Governance:
  - Rule 001 active: no stock edits, $0 additional spending.
  - RTX 3060 12GB budgets are explicitly labeled as OFFLINE ANALYTICAL TARGETS
    (minimum 60 FPS floor / 90–120+ FPS headroom), never fabricated runtime captures.
"""
from __future__ import annotations

import math
import re
from collections import defaultdict, deque
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

from bw_bo7_p1_compiler_core import (
    BO7_MAX_CUSTOM_SLOTS,
    BO7_MAX_ZONE_SLOTS,
    BO7_STOCK_RESERVED_SLOTS,
    MAX_U16_VERTS,
    STOCK_HOST_ZONES,
    AssetDependencyRegistry,
    AssetNode,
)

# ── Phase 6: Automatic FPS Optimization (RTX 3060 12GB Target) ───────────

RTX3060_VRAM_TOTAL_MB = 12288.0
RTX3060_VRAM_SAFE_BUDGET_MB = 9216.0  # Reserve 3 GB for OS/DX12/driver/framebuffers
RTX3060_MAX_DRAW_CALLS_90FPS = 1800
RTX3060_MAX_DRAW_CALLS_60FPS = 2800
RTX3060_MAX_TRIANGLES_90FPS = 3_200_000


def generate_lod_mesh_vertex_clustering(
    positions: Sequence[Sequence[float]],
    indices: Sequence[int],
    cell_size: float,
) -> Dict[str, Any]:
    """Real geometric LOD decimation via 3D vertex clustering on a uniform voxel grid."""
    if cell_size <= 0 or not math.isfinite(cell_size):
        raise ValueError("cell_size must be finite and > 0")
    if not positions or not indices or len(indices) % 3 != 0:
        raise ValueError("positions and triangle indices must be non-empty")

    clusters: Dict[Tuple[int, int, int], List[int]] = defaultdict(list)
    vert_to_cluster: List[Tuple[int, int, int]] = []
    for idx, p in enumerate(positions):
        x, y, z = float(p[0]), float(p[1]), float(p[2])
        if not (math.isfinite(x) and math.isfinite(y) and math.isfinite(z)):
            raise ValueError(f"Non-finite vertex at index {idx}")
        key = (math.floor(x / cell_size), math.floor(y / cell_size), math.floor(z / cell_size))
        clusters[key].append(idx)
        vert_to_cluster.append(key)

    new_positions: List[List[float]] = []
    cluster_to_new_idx: Dict[Tuple[int, int, int], int] = {}
    for key, members in sorted(clusters.items()):
        inv = 1.0 / len(members)
        cx = sum(float(positions[m][0]) for m in members) * inv
        cy = sum(float(positions[m][1]) for m in members) * inv
        cz = sum(float(positions[m][2]) for m in members) * inv
        cluster_to_new_idx[key] = len(new_positions)
        new_positions.append([cx, cy, cz])

    new_indices: List[int] = []
    seen_tris: Set[Tuple[int, int, int]] = set()
    for i in range(0, len(indices), 3):
        a = cluster_to_new_idx[vert_to_cluster[indices[i]]]
        b = cluster_to_new_idx[vert_to_cluster[indices[i + 1]]]
        c = cluster_to_new_idx[vert_to_cluster[indices[i + 2]]]
        if a == b or b == c or c == a:
            continue
        tri_key = (a, b, c)
        if tri_key in seen_tris:
            continue
        seen_tris.add(tri_key)
        new_indices.extend((a, b, c))

    orig_tris = len(indices) // 3
    lod_tris = len(new_indices) // 3
    return {
        "cell_size": cell_size,
        "original_vertices": len(positions),
        "lod_vertices": len(new_positions),
        "original_triangles": orig_tris,
        "lod_triangles": lod_tris,
        "reduction_ratio": round(1.0 - (lod_tris / orig_tris), 4) if orig_tris else 0.0,
        "positions": new_positions,
        "indices": new_indices,
    }


def optimize_for_rtx3060_12gb(
    meshes: Sequence[Dict[str, Any]],
    textures: Sequence[Dict[str, Any]],
    *,
    occlusion_cell_size: float = 1024.0,
) -> Dict[str, Any]:
    """Run Phase 6 automatic FPS optimization: LODs, material batching, occlusion cells, and VRAM clamp."""
    # 1. Material batching & draw-call reduction (respecting 65,535 vert limit per batch)
    by_mat: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for m in meshes:
        by_mat[str(m.get("material", "mc_lit_opaque_zm"))].append(m)

    batches: List[Dict[str, Any]] = []
    original_draw_calls = len(meshes)
    total_lod0_tris = 0
    lod_summaries: List[Dict[str, Any]] = []
    occlusion_cells: Dict[Tuple[int, int], List[str]] = defaultdict(list)

    for mat, group in sorted(by_mat.items()):
        cur_verts = 0
        cur_tris = 0
        cur_names: List[str] = []
        for m in group:
            pos = m.get("positions", [])
            idx = m.get("indices", [])
            vc = len(pos)
            tc = len(idx) // 3
            total_lod0_tris += tc
            if pos:
                cx = sum(float(p[0]) for p in pos) / len(pos)
                cy = sum(float(p[1]) for p in pos) / len(pos)
                cell = (math.floor(cx / occlusion_cell_size), math.floor(cy / occlusion_cell_size))
                occlusion_cells[cell].append(str(m.get("name", "unnamed")))
                # Generate LOD1/LOD2/LOD3 summaries for real mesh buffers
                if tc > 0:
                    lod1 = generate_lod_mesh_vertex_clustering(pos, idx, 8.0)
                    lod2 = generate_lod_mesh_vertex_clustering(pos, idx, 24.0)
                    lod3 = generate_lod_mesh_vertex_clustering(pos, idx, 64.0)
                    lod_summaries.append({
                        "mesh": str(m.get("name", "unnamed")),
                        "lod0_tris": tc,
                        "lod1_tris": lod1["lod_triangles"],
                        "lod2_tris": lod2["lod_triangles"],
                        "lod3_tris": lod3["lod_triangles"],
                    })

            if cur_names and cur_verts + vc > MAX_U16_VERTS:
                batches.append({"material": mat, "meshes": list(cur_names), "verts": cur_verts, "tris": cur_tris})
                cur_verts, cur_tris, cur_names = 0, 0, []
            cur_verts += vc
            cur_tris += tc
            cur_names.append(str(m.get("name", "unnamed")))
        if cur_names:
            batches.append({"material": mat, "meshes": list(cur_names), "verts": cur_verts, "tris": cur_tris})

    # 2. Texture & VRAM optimization (BC7 = 1 byte/px + 1.33x mip chain, BC1 = 0.5 byte/px + 1.33x)
    raw_vram_mb = 0.0
    optimized_vram_mb = 0.0
    clamped_textures: List[Dict[str, Any]] = []
    for t in textures:
        name = str(t.get("name", "tex"))
        w = int(t.get("width", 1024))
        h = int(t.get("height", 1024))
        bpp = 0.5 if str(t.get("format", "BC7")).upper() == "BC1" else 1.0
        mb_raw = (w * h * bpp * 1.3333) / (1024.0 * 1024.0)
        raw_vram_mb += mb_raw

        # Clamp oversized 4K+ non-hero textures to 2048 max for 12GB VRAM safety
        is_hero = bool(t.get("hero", False))
        max_dim = 2048 if not is_hero else 4096
        ow = min(w, max_dim)
        oh = min(h, max_dim)
        mb_opt = (ow * oh * bpp * 1.3333) / (1024.0 * 1024.0)
        optimized_vram_mb += mb_opt
        if ow != w or oh != h:
            clamped_textures.append({"name": name, "from": [w, h], "to": [ow, oh], "saved_mb": round(mb_raw - mb_opt, 2)})

    batched_draw_calls = len(batches)
    draw_call_reduction_pct = (
        round((1.0 - batched_draw_calls / original_draw_calls) * 100.0, 2) if original_draw_calls else 0.0
    )

    within_90fps_budget = (
        batched_draw_calls <= RTX3060_MAX_DRAW_CALLS_90FPS
        and total_lod0_tris <= RTX3060_MAX_TRIANGLES_90FPS
        and optimized_vram_mb <= RTX3060_VRAM_SAFE_BUDGET_MB
    )
    within_60fps_floor = (
        batched_draw_calls <= RTX3060_MAX_DRAW_CALLS_60FPS
        and optimized_vram_mb <= RTX3060_VRAM_SAFE_BUDGET_MB
    )

    return {
        "ok": within_60fps_floor,
        "measurement_type": "OFFLINE_ANALYTICAL_BUDGET_NOT_LIVE_GAMEPLAY",
        "target_gpu": "NVIDIA RTX 3060 12GB",
        "original_draw_calls": original_draw_calls,
        "batched_draw_calls": batched_draw_calls,
        "draw_call_reduction_pct": draw_call_reduction_pct,
        "total_lod0_triangles": total_lod0_tris,
        "lod_summaries": lod_summaries,
        "occlusion_cell_count": len(occlusion_cells),
        "raw_vram_mb": round(raw_vram_mb, 2),
        "optimized_vram_mb": round(optimized_vram_mb, 2),
        "vram_safe_budget_mb": RTX3060_VRAM_SAFE_BUDGET_MB,
        "clamped_textures": clamped_textures,
        "meets_60fps_analytical_floor": within_60fps_floor,
        "meets_90_to_120fps_analytical_target": within_90fps_budget,
        "batches": batches,
    }


# ── Phase 7: Universal Map Conversion (BO3 -> BO7) ───────────────────────


def build_universal_conversion_plan(
    map_name: str,
    bo3_assets: Sequence[Dict[str, Any]],
) -> Dict[str, Any]:
    """Build reusable BO3-to-BO7 conversion plan with dependency registration and host-map elimination."""
    target_zone = f"zm_{map_name}" if not map_name.startswith("zm_") else map_name
    reg = AssetDependencyRegistry(target_zone)
    rehomed_from_host: List[str] = []

    for idx, a in enumerate(bo3_assets):
        name = str(a["name"])
        owner = str(a.get("owner_zone", target_zone))
        if owner in STOCK_HOST_ZONES and a.get("auto_rehome", True):
            rehomed_from_host.append(name)
            owner = target_zone
        aid = int(a.get("asset_id", 0x5000000000000000 + idx + 1))
        reg.register(AssetNode(
            asset_id=aid,
            name=name,
            asset_type=str(a.get("type", "xmodel")),
            owner_zone=owner,
            dependencies=tuple(a.get("dependencies", ())),
            resident_bytes=int(a.get("bytes", 0)),
        ))

    plan = reg.build_registration_plan()
    plan["rehomed_from_stock_host"] = rehomed_from_host
    plan["native_asset_binary_status"] = "UNVERIFIED_CONTRACT"
    plan["missing_dependencies_for_retail_compile"] = [
        "Stock BO7 native XModel / GfxWorld / Material XAsset type hashes and binary headers",
        "Stock BO7 Havok 2024 clipmap / hknpShape binary payload schema",
    ]
    return plan


# ── Phase 8: Lighting and Materials ──────────────────────────────────────

BO3_TO_BO7_TECHSET_MAP: Dict[str, str] = {
    "mc_lit_sm_b0c0n0s0": "mc_lit_opaque_zm",
    "mc_lit_sm_b0c0n0": "mc_lit_opaque_zm",
    "mc_lit_emissive": "mc_lit_emissive_zm",
    "mc_unlit_add": "mc_effect_unlit_add_zm",
    "mc_unlit_blend": "mc_effect_unlit_blend_zm",
    "mc_lava_scroll": "mc_lit_emissive_scroll_zm",
    "mc_fog_vol": "mc_volumetric_fog_zm",
}

MAX_FX_PARTICLES_PER_EMITTER = 256
MAX_OVERDRAW_LAYERS = 4


def convert_lighting_and_materials(
    materials: Sequence[Dict[str, Any]],
    lights: Sequence[Dict[str, Any]],
    fx_emitters: Sequence[Dict[str, Any]],
) -> Dict[str, Any]:
    """Convert BO3 GDT materials/lighting/FX into BO7 techsets_ingame_zm IR while capping overdraw."""
    converted_mats: List[Dict[str, Any]] = []
    unmapped_techsets: List[str] = []

    for m in materials:
        src_ts = str(m.get("bo3_techset", "mc_lit_sm_b0c0n0s0")).lower()
        dst_ts = BO3_TO_BO7_TECHSET_MAP.get(src_ts)
        if dst_ts is None:
            unmapped_techsets.append(src_ts)
            dst_ts = "mc_lit_opaque_zm"
        converted_mats.append({
            "name": str(m.get("name", "mat_unnamed")),
            "bo3_techset": src_ts,
            "bo7_techset": dst_ts,
            "techset_library": "techsets_ingame_zm",
            "albedo_tint": list(m.get("albedo_tint", [1.0, 1.0, 1.0])),
            "emissive_scale": float(m.get("emissive_scale", 0.0)),
            "roughness_preserved": True,
        })

    # Preserve lighting appearance ratios while enforcing shadow-casting light budget
    converted_lights: List[Dict[str, Any]] = []
    shadow_casters = 0
    downgraded_shadow_lights: List[str] = []
    for l in lights:
        casts = bool(l.get("casts_shadow", False))
        if casts and shadow_casters >= 16:
            casts = False
            downgraded_shadow_lights.append(str(l.get("name", "light")))
        if casts:
            shadow_casters += 1
        converted_lights.append({
            "name": str(l.get("name", "light")),
            "color_rgb": list(l.get("color_rgb", [1.0, 1.0, 1.0])),
            "intensity_candela": float(l.get("intensity", 100.0)),
            "radius": float(l.get("radius", 256.0)),
            "casts_shadow": casts,
        })

    # Optimize lava, fire, fog, and particle effects (cap density & overdraw layers)
    optimized_fx: List[Dict[str, Any]] = []
    capped_fx: List[str] = []
    for fx in fx_emitters:
        name = str(fx.get("name", "fx"))
        kind = str(fx.get("kind", "particle")).lower()
        orig_count = int(fx.get("max_particles", 64))
        orig_layers = int(fx.get("overdraw_layers", 2))
        new_count = min(orig_count, MAX_FX_PARTICLES_PER_EMITTER)
        new_layers = min(orig_layers, MAX_OVERDRAW_LAYERS)
        if new_count != orig_count or new_layers != orig_layers:
            capped_fx.append(name)
        optimized_fx.append({
            "name": name,
            "kind": kind,
            "max_particles": new_count,
            "overdraw_layers": new_layers,
            "cull_distance": float(fx.get("cull_distance", 1800.0 if kind in ("fire", "lava") else 2400.0)),
        })

    return {
        "ok": True,
        "materials": converted_mats,
        "unmapped_bo3_techsets": sorted(set(unmapped_techsets)),
        "lights": converted_lights,
        "shadow_casting_lights": shadow_casters,
        "downgraded_shadow_lights": downgraded_shadow_lights,
        "fx_emitters": optimized_fx,
        "capped_fx_emitters": capped_fx,
    }


# ── Phase 9: Gameplay Conversion ─────────────────────────────────────────

SUPPORTED_ENTITY_MAP: Dict[str, str] = {
    "zombie_door": "bw_bo7_door_buyable",
    "zombie_debris": "bw_bo7_debris_buyable",
    "vending_jugg": "bw_bo7_perk_juggernog",
    "vending_sleight": "bw_bo7_perk_speedcola",
    "vending_revive": "bw_bo7_perk_quickrevive",
    "vending_doubletap": "bw_bo7_perk_doubletap",
    "vending_packapunch": "bw_bo7_pack_a_punch",
    "zombie_trap": "bw_bo7_trap_controller",
    "script_elevator": "bw_bo7_elevator_rig",
    "weapon_upgrade": "bw_bo7_wallbuy_weapon",
    "info_player_start": "bw_bo7_player_spawn",
    "actor_spawner_zm": "bw_bo7_zombie_spawner",
}

INCOMPATIBLE_BO3_GSC_PATTERNS: List[Tuple[str, str]] = [
    (r"\bzm_utility::", "BO3 T7 zm_utility namespace is absent in BO7"),
    (r"\bclientfield::register\b", "BO3 clientfield registration differs from BO7 DVar/netfield pipeline"),
    (r"\badd_zombie_weapon\b", "BO3 legacy weapon registration call requires BO7 weapon table conversion"),
    (r"\blevel\._effect\b", "BO3 legacy level._effect table requires BO7 FX asset registry binding"),
    (r"\bGetEntArray\s*\(", "Verify targetname migration from BO3 entity KVPs to BO7 Gameplay IR"),
]


def convert_gameplay_entities(
    entities: Sequence[Dict[str, Any]],
    gsc_scripts: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    """Convert BO3 Zombies gameplay entities to BO7 Gameplay IR and flag incompatible scripts."""
    converted: List[Dict[str, Any]] = []
    unsupported_entities: List[Dict[str, Any]] = []

    for ent in entities:
        cls = str(ent.get("classname", "")).lower()
        target_cls = SUPPORTED_ENTITY_MAP.get(cls)
        if target_cls is None:
            unsupported_entities.append({"classname": cls, "targetname": ent.get("targetname", "")})
            continue
        converted.append({
            "source_classname": cls,
            "bo7_ir_type": target_cls,
            "targetname": str(ent.get("targetname", "")),
            "origin": list(ent.get("origin", [0.0, 0.0, 0.0])),
            "cost": int(ent.get("zombie_cost", 0)),
            "zone": str(ent.get("script_flag", "start_zone")),
        })

    incompatible_scripts: List[Dict[str, Any]] = []
    for filename, code in (gsc_scripts or {}).items():
        for pattern, reason in INCOMPATIBLE_BO3_GSC_PATTERNS:
            for match in re.finditer(pattern, code):
                line_no = code.count("\n", 0, match.start()) + 1
                incompatible_scripts.append({
                    "script": filename,
                    "line": line_no,
                    "token": match.group(0),
                    "reason": reason,
                })

    return {
        "ok": len(unsupported_entities) == 0 and len(incompatible_scripts) == 0,
        "converted_count": len(converted),
        "converted_entities": converted,
        "unsupported_entities": unsupported_entities,
        "incompatible_scripts": incompatible_scripts,
        "native_script_vm_status": "UNVERIFIED_CONTRACT",
    }


# ── Phase 10: Automatic Map Testing ──────────────────────────────────────


def _segments_intersect_2d(
    a1: Tuple[float, float],
    a2: Tuple[float, float],
    b1: Tuple[float, float],
    b2: Tuple[float, float],
) -> bool:
    def ccw(p1: Tuple[float, float], p2: Tuple[float, float], p3: Tuple[float, float]) -> float:
        return (p3[1] - p1[1]) * (p2[0] - p1[0]) - (p2[1] - p1[1]) * (p3[0] - p1[0])

    d1, d2 = ccw(a1, a2, b1), ccw(a1, a2, b2)
    d3, d4 = ccw(b1, b2, a1), ccw(b1, b2, a2)
    return ((d1 > 0 and d2 < 0) or (d1 < 0 and d2 > 0)) and ((d3 > 0 and d4 < 0) or (d3 < 0 and d4 > 0))


def run_automatic_map_testing(
    *,
    floor_aabbs: Sequence[Dict[str, Any]],
    stairs: Sequence[Dict[str, Any]],
    invisible_walls: Sequence[Dict[str, Any]],
    nav_nodes: Sequence[Dict[str, Any]],
    nav_edges: Sequence[Tuple[str, str]],
    player_spawns: Sequence[Dict[str, Any]],
    zombie_spawns: Sequence[Dict[str, Any]],
    objectives: Sequence[Dict[str, Any]] = (),
) -> Dict[str, Any]:
    """Detect missing floors, broken stairs, invisible blocking walls, and unreachable areas."""
    def has_floor_under(x: float, y: float, z: float) -> bool:
        for f in floor_aabbs:
            bmin, bmax = f["min"], f["max"]
            if bmin[0] <= x <= bmax[0] and bmin[1] <= y <= bmax[1] and (bmin[2] - 8.0) <= z <= (bmax[2] + 64.0):
                return True
        return False

    repairs: List[Dict[str, Any]] = []

    # 1. Missing floors under spawns, objectives, and nav nodes
    for group_name, items in (("player_spawn", player_spawns), ("zombie_spawn", zombie_spawns), ("objective", objectives), ("nav_node", nav_nodes)):
        for item in items:
            ox, oy, oz = [float(c) for c in item["origin"]]
            if not has_floor_under(ox, oy, oz):
                repairs.append({
                    "severity": "CRITICAL",
                    "issue": "MISSING_FLOOR",
                    "target": f"{group_name}:{item.get('id', 'unnamed')}",
                    "origin": [ox, oy, oz],
                    "action": "Add walkable Havok collision floor brush beneath origin before baking.",
                })

    # 2. Broken stairs (step height > 24 units or slope > 50 degrees)
    for st in stairs:
        step_z = float(st.get("step_height", 0.0))
        run_xy = float(st.get("step_run", 16.0))
        slope_deg = math.degrees(math.atan2(step_z, max(run_xy, 1e-6)))
        if step_z > 24.0 or slope_deg > 50.0:
            repairs.append({
                "severity": "HIGH",
                "issue": "BROKEN_STAIRS",
                "target": str(st.get("id", "stair")),
                "detail": f"step_height={step_z:.1f}u, slope={slope_deg:.1f}deg (limits: <=24u, <=50deg)",
                "action": "Add smooth clip ramp or split risers so step_height <= 18u and slope <= 45deg.",
            })

    # 3. Build adjacency graph while flagging invisible blocking walls crossing nav edges
    node_pos: Dict[str, Tuple[float, float, float]] = {
        str(n["id"]): (float(n["origin"][0]), float(n["origin"][1]), float(n["origin"][2]))
        for n in nav_nodes
    }
    adj: Dict[str, List[str]] = defaultdict(list)
    for u, v in nav_edges:
        if u not in node_pos or v not in node_pos:
            continue
        p1, p2 = node_pos[u], node_pos[v]
        blocked_by = None
        for w in invisible_walls:
            if not w.get("blocks_players", True):
                continue
            w1 = (float(w["p1"][0]), float(w["p1"][1]))
            w2 = (float(w["p2"][0]), float(w["p2"][1]))
            if _segments_intersect_2d((p1[0], p1[1]), (p2[0], p2[1]), w1, w2):
                blocked_by = str(w.get("id", "invisible_wall"))
                break
        if blocked_by is not None:
            repairs.append({
                "severity": "CRITICAL",
                "issue": "INVISIBLE_WALL_BLOCKS_NAV",
                "target": f"edge:{u}->{v}",
                "detail": f"Blocked by invisible wall '{blocked_by}'",
                "action": f"Remove or relocate player-clip '{blocked_by}' or reroute nav edge {u}<->{v}.",
            })
        else:
            adj[u].append(v)
            adj[v].append(u)

    # 4. BFS reachability from player spawns to zombie spawns & objectives
    def nearest_node(origin: Sequence[float]) -> Optional[str]:
        ox, oy, oz = float(origin[0]), float(origin[1]), float(origin[2])
        best_id, best_d2 = None, float("inf")
        for nid, (nx, ny, nz) in node_pos.items():
            d2 = (ox - nx) ** 2 + (oy - ny) ** 2 + (oz - nz) ** 2
            if d2 < best_d2:
                best_d2, best_id = d2, nid
        return best_id

    reachable: Set[str] = set()
    q: deque[str] = deque()
    for ps in player_spawns:
        start = nearest_node(ps["origin"])
        if start and start not in reachable:
            reachable.add(start)
            q.append(start)
    while q:
        cur = q.popleft()
        for nxt in adj[cur]:
            if nxt not in reachable:
                reachable.add(nxt)
                q.append(nxt)

    for group_name, items in (("zombie_spawn", zombie_spawns), ("objective", objectives)):
        for item in items:
            nid = nearest_node(item["origin"])
            if nid is None or nid not in reachable:
                repairs.append({
                    "severity": "CRITICAL",
                    "issue": "UNREACHABLE_AREA",
                    "target": f"{group_name}:{item.get('id', 'unnamed')}",
                    "origin": list(item["origin"]),
                    "action": "Connect navmesh bridge/door traversal from player spawn zone to this area.",
                })

    return {
        "ok": len(repairs) == 0,
        "reachable_nav_nodes": len(reachable),
        "total_nav_nodes": len(nav_nodes),
        "repair_count": len(repairs),
        "repairs": repairs,
    }


# ── Phase 11: Memory and Streaming ───────────────────────────────────────


def plan_memory_and_streaming(
    zones: Sequence[Dict[str, Any]],
    *,
    vram_budget_mb: float = RTX3060_VRAM_SAFE_BUDGET_MB,
    ram_budget_mb: float = 10240.0,
) -> Dict[str, Any]:
    """Optimize resident vs streamed assets and zone load/unload schedule within 32-slot & VRAM caps."""
    always_resident_vram = 0.0
    always_resident_ram = 0.0
    demoted_to_streamed: List[str] = []
    zone_schedules: List[Dict[str, Any]] = []

    for z in zones:
        zname = str(z["name"])
        assets = z.get("assets", [])
        z_vram = 0.0
        z_ram = 0.0
        for a in assets:
            vmb = float(a.get("vram_mb", 0.0))
            rmb = float(a.get("ram_mb", 0.0))
            used_zones = int(a.get("used_in_zone_count", 1))
            if a.get("resident", False) and used_zones <= 1 and not a.get("pinned", False):
                demoted_to_streamed.append(f"{zname}:{a.get('name', 'asset')}")
                z_vram += vmb
                z_ram += rmb
            elif a.get("resident", False):
                always_resident_vram += vmb
                always_resident_ram += rmb
            else:
                z_vram += vmb
                z_ram += rmb

        zone_schedules.append({
            "zone": zname,
            "adjacent_preload": list(z.get("adjacent", [])),
            "streamed_vram_mb": round(z_vram, 2),
            "streamed_ram_mb": round(z_ram, 2),
        })

    # Worst-case active window: current zone + adjacent preload zones + always-resident
    by_zone = {zs["zone"]: zs for zs in zone_schedules}
    peak_vram = always_resident_vram
    peak_ram = always_resident_ram
    peak_zone = ""
    for zs in zone_schedules:
        win_v = always_resident_vram + zs["streamed_vram_mb"]
        win_r = always_resident_ram + zs["streamed_ram_mb"]
        for adj_name in zs["adjacent_preload"]:
            if adj_name in by_zone:
                win_v += by_zone[adj_name]["streamed_vram_mb"]
                win_r += by_zone[adj_name]["streamed_ram_mb"]
        if win_v > peak_vram:
            peak_vram = win_v
            peak_ram = win_r
            peak_zone = zs["zone"]

    slot_count = BO7_STOCK_RESERVED_SLOTS + len(zones)
    ok = (
        slot_count <= BO7_MAX_ZONE_SLOTS
        and peak_vram <= vram_budget_mb
        and peak_ram <= ram_budget_mb
    )
    return {
        "ok": ok,
        "zone_slots_used": slot_count,
        "zone_slots_max": BO7_MAX_ZONE_SLOTS,
        "always_resident_vram_mb": round(always_resident_vram, 2),
        "peak_vram_mb": round(peak_vram, 2),
        "peak_ram_mb": round(peak_ram, 2),
        "peak_window_zone": peak_zone,
        "vram_budget_mb": vram_budget_mb,
        "ram_budget_mb": ram_budget_mb,
        "demoted_to_streamed": demoted_to_streamed,
        "zone_schedules": zone_schedules,
    }


# ── Phase 12: Compiler Self-Repair ───────────────────────────────────────

REPAIR_PLAYBOOK: Dict[str, Dict[str, str]] = {
    "FLATBUFFERS_BOUNDARY": {
        "target_file": "tools/re/bo7_ff_writer.py",
        "owner": "DeepSeek",
        "strategy": "Enforce table_meta(vsize, tsize) and field_pos(4 <= off, off + width <= tsize) fail-closed guards.",
    },
    "MANIFEST_STREAM_MISMATCH": {
        "target_file": "staged/native_compiler_rev80_1214/bw_bo7_manifest_codec.py",
        "owner": "DeepSeek",
        "strategy": "Rebuild manifest records from actual raw payload offsets/sizes and re-run validate_manifest_against_stream().",
    },
    "CAST_BOUNDS_OR_NAN": {
        "target_file": "staged/native_compiler_rev80_1214/bw_cast_contract_validator.py",
        "owner": "Codex",
        "strategy": "Reject non-finite bounds_tolerance and flat position buffers before index range checks.",
    },
    "HAVOK_MISSING_TILE": {
        "target_file": "compiler_tools/python/bw_bo7_p1_compiler_core.py",
        "owner": "Codex",
        "strategy": "Synthesize walkable collision floor tile for missing spawn cell before clipmap serialization.",
    },
    "VRAM_BUDGET_OVERFLOW": {
        "target_file": "compiler_tools/python/bw_bo7_phases_6_to_12.py",
        "owner": "Codex",
        "strategy": "Clamp non-hero 4K textures to 1024/2048 and demote single-zone resident assets to streamed.",
    },
    "ZONE_SLOT_OVERFLOW": {
        "target_file": "compiler_tools/python/bw_bo7_p1_compiler_core.py",
        "owner": "Codex",
        "strategy": "Merge sub-zones so total custom zones <= 23 (32 total including 9 stock slots).",
    },
}


def generate_compiler_self_repair(
    failed_contracts: Sequence[Dict[str, Any]],
) -> Dict[str, Any]:
    """Analyze failed compiler contracts, generate Rule-001-safe patch scaffolds, and coordinate Codex/DeepSeek/Muse."""
    plans: List[Dict[str, Any]] = []
    for fc in failed_contracts:
        code = str(fc.get("code", "UNKNOWN")).upper()
        detail = str(fc.get("detail", ""))
        pb = REPAIR_PLAYBOOK.get(code)
        target = pb["target_file"] if pb else str(fc.get("target_file", "UNASSIGNED"))
        if target.lower().endswith((".ff", ".fp", ".exe", ".dll")):
            raise ValueError(f"Rule 001 violation: self-repair refused stock binary target {target!r}")
        plans.append({
            "contract_code": code,
            "detail": detail,
            "target_file": target,
            "assigned_integrator": pb["owner"] if pb else "Codex",
            "repair_strategy": pb["strategy"] if pb else "Manual root-cause diagnosis required.",
            "rule_001_compliant": True,
        })

    return {
        "ok": True,
        "repair_count": len(plans),
        "repairs": plans,
        "coordination": {
            "DeepSeek": "Integrate manifest & FlatBuffers hunks without overlapping bo7_ff_writer.py lines 141-265 / 599-632.",
            "Codex": "Execute python3 compiler_tools/tests/test_bo7_p0_compiler_regressions.py and test_bo7_p1_and_phases_6_12.py.",
            "Muse": "Independently verify exit codes, patch fuzz=0, atomic preservation of known-good outputs, and zero fabricated native claims.",
        },
    }
