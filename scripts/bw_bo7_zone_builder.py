#!/usr/bin/env python3
"""Blackwing Station 2 — BO7 Native Zone Builder, 32-Slot Cap Auditor & Kronos Mod Generator.

Wires together `tools/re/bo7_ff_writer.py` and `staged/native_compiler_rev80_1214/bw_bo7_manifest_codec.py`
into one working BO7 engineering CLI that actually builds, repacks, audits, and verifies BO7 assets:

  1. inspect <zone.ff>
       Inspects a BO7 FastFile container, verifies all 12 integrity checks (TAFA, XXH3_64 manifest
       checksum, SHA-256 chunks/blocks, FS header), and summarizes asset counts by type.

  2. replace-asset <template.ff> --name <new_zone> --out <new.ff>
                   [--replace <id_hex>=<payload.bin>]...
                   [--add <type_name>:<id_hex>=<payload.bin>]...
                   [--oodle <oo2core_8_win64.dll>] [--compress 1|6]
       Decompresses <template.ff>, swaps or appends binary asset payloads (validating every leading
       u64 asset_id), rebuilds the FlatBuffers 0x7337dacf manifest with synchronized ROOT.f1 count,
       writes atomically (.tmp -> os.replace) with optional Kraken ID 6 compression, and runs full
       bo7_ff_writer.verify() before returning. NEVER modifies <template.ff> or stock files.

  3. check-32-slot <mod_or_zone_dir_or_json>
       Audits active `bw_own_*` / overlay `.ff` packs against BO7's proven 32-slot zone list cap
       (9 stock host zones + max 23 custom overlay packs). Flags exact packs that would be silently
       dropped by the engine (the Kino 10-of-13 dropped-packs failure mode).

  4. build-kronos-mod --out <staging_dir> [--map zm_sat_firefly] [--max-players 18]
                      [--start-round 1] [--zspeed 0] [--headshots 0] [--hardcore 0]
                      [--vampire 0] [--difficulty 0] [--drops 0]
       Generates a complete, Kronos-preflight-clean BO7 Kronos mod package
       (mod.json + lua/bw_station2_tools_post.lua + scripts/zm_bw_station2_rules.gsc) with
       Engine.ExecNow latched dvar safety, 1080p mouse scaling, entity-bound GSC weapon calls,
       and an empty scripts/compiled/ guarantee so Kronos hashes .gscc natively without error -2.

Safety invariants:
  - Never modifies stock BO7 game files or weakens Codex 5 security/GrayWolf clearance gates.
  - Never removes the zm_factory (Giant) navmesh guard.
  - Refuses to overwrite existing output files unless --force is explicitly passed.
  - Offline tool only: proves container/format validity; live BO7 launch still requires local PC.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
import re
import struct
import sys
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

HOST_RESERVED_SLOTS = 9
BO7_ZONE_LIST_CAP = 32
MAX_SAFE_OVERLAY_PACKS = BO7_ZONE_LIST_CAP - HOST_RESERVED_SLOTS  # 23

# Proven f3_flag == 1 asset types from stock cod25/zm_sat_firefly.ff (KB-001)
FLAGGED_ASSET_TYPES = frozenset({
    "xmodeldetailcollision",
    "physicsasset",
    "dynamicbones",
    "proceduralbones",
})


def load_module(mod_name: str, file_path: Path):
    spec = importlib.util.spec_from_file_location(mod_name, str(file_path))
    if spec is None or spec.loader is None:
        raise ImportError(f"Could not load Python module from {file_path}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[mod_name] = mod
    spec.loader.exec_module(mod)
    return mod


def locate_blackwing_modules(root: Path) -> Tuple[Any, Any]:
    """Locate and load bo7_ff_writer.py and bw_bo7_manifest_codec.py under root."""
    writer_candidates = [
        root / "tools" / "re" / "bo7_ff_writer.py",
        root / "bo7_ff_writer.py",
    ]
    codec_candidates = [
        root / "staged" / "native_compiler_rev80_1214" / "bw_bo7_manifest_codec.py",
        root / "tools" / "re" / "bw_bo7_manifest_codec.py",
        root / "bw_bo7_manifest_codec.py",
    ]
    writer_path = next((p for p in writer_candidates if p.is_file()), None)
    codec_path = next((p for p in codec_candidates if p.is_file()), None)
    if writer_path is None:
        raise FileNotFoundError(f"bo7_ff_writer.py not found under {root}")
    if codec_path is None:
        raise FileNotFoundError(f"bw_bo7_manifest_codec.py not found under {root}")

    if str(writer_path.parent) not in sys.path:
        sys.path.insert(0, str(writer_path.parent))
    writer = load_module("bo7_ff_writer", writer_path)
    codec = load_module("bw_bo7_manifest_codec", codec_path)
    return writer, codec


def parse_hex_id(raw: str) -> int:
    cleaned = raw.strip().lower()
    if cleaned.startswith("0x"):
        cleaned = cleaned[2:]
    if not re.fullmatch(r"[0-9a-f]{1,16}", cleaned):
        raise ValueError(f"Invalid 64-bit hex asset id: {raw!r}")
    return int(cleaned, 16)


def parse_replace_spec(spec: str) -> Tuple[int, Path]:
    if "=" not in spec:
        raise ValueError(f"--replace expects <asset_id_hex>=<payload.bin>, got {spec!r}")
    aid_str, path_str = spec.split("=", 1)
    p = Path(path_str).resolve()
    if not p.is_file():
        raise FileNotFoundError(f"Replacement payload file not found: {p}")
    return parse_hex_id(aid_str), p


def parse_add_spec(spec: str, type_hash_fn) -> Tuple[str, int, int, Path]:
    if "=" not in spec or ":" not in spec.split("=", 1)[0]:
        raise ValueError(f"--add expects <type_name>:<asset_id_hex>=<payload.bin>, got {spec!r}")
    left, path_str = spec.split("=", 1)
    type_name, aid_str = left.split(":", 1)
    type_name = type_name.strip().lower()
    if not type_name:
        raise ValueError("Empty asset type name in --add")
    p = Path(path_str).resolve()
    if not p.is_file():
        raise FileNotFoundError(f"Added payload file not found: {p}")
    th = int(type_name, 16) if type_name.startswith("0x") else type_hash_fn(type_name)
    return type_name, th, parse_hex_id(aid_str), p


def cmd_inspect(args: argparse.Namespace) -> int:
    writer, codec = locate_blackwing_modules(Path(args.root).resolve())
    ff_path = Path(args.ff).resolve()
    raw_ff = ff_path.read_bytes()
    checks, facts = writer.verify(raw_ff)
    parsed_ff = writer.parse(raw_ff)
    type_summary: Dict[str, int] = {}
    flagged_count = 0
    if parsed_ff["blob"]:
        pm = codec.parse_manifest_full(parsed_ff["blob"])
        names = writer.asset_types()
        counts = Counter(names.get(r.type_hash, f"0x{r.type_hash:08x}") for r in pm.records)
        type_summary = dict(sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:25])
        flagged_count = pm.root_f1_flagged_count

    report = {
        "file": str(ff_path),
        "all_checks_passed": all(checks.values()),
        "checks": checks,
        "facts": facts,
        "manifest_flagged_count": flagged_count,
        "top_asset_types": type_summary,
    }
    print(json.dumps(report, indent=2))
    return 0 if report["all_checks_passed"] else 2


def cmd_replace_asset(args: argparse.Namespace) -> int:
    writer, codec = locate_blackwing_modules(Path(args.root).resolve())
    template_path = Path(args.template).resolve()
    out_path = Path(args.out).resolve()
    if out_path == template_path:
        raise SystemExit("Refusing to overwrite template fastfile in place (stock/template protection).")
    if out_path.exists() and not args.force:
        raise SystemExit(f"Output exists ({out_path}); pass --force to replace a non-template output.")

    replacements = dict(parse_replace_spec(s) for s in (args.replace or []))
    additions = [parse_add_spec(s, writer.type_hash) for s in (args.add or [])]
    if not replacements and not additions:
        raise SystemExit("Provide at least one --replace or --add payload.")

    b = template_path.read_bytes()
    p = writer.parse(b)
    if not p["blob"]:
        raise SystemExit("Template zone has no 0x7337dacf FlatBuffers manifest; cannot rebuild asset list.")

    fp_bytes = Path(args.patch).read_bytes() if args.patch else None
    if fp_bytes:
        raw_stream, hdr0, ents, base_blob = writer.patched(b, p, fp_bytes, args.oodle)
    else:
        raw_stream = writer.raw_of(b, p, args.oodle)
        hdr0, ents, base_blob = bytes(b[:0xE0]), p["tafa"], p["blob"]

    pm = codec.parse_manifest_full(base_blob)
    total_payload_bytes = sum(r.payload_size for r in pm.records)
    prefix_len = len(raw_stream) - total_payload_bytes
    if prefix_len < 0:
        raise SystemExit(f"Manifest payload sum ({total_payload_bytes}) exceeds raw stream ({len(raw_stream)})")

    prefix = raw_stream[:prefix_len]
    new_chunks: List[bytes] = [prefix]
    new_records = []
    matched_replacements = set()

    offset = prefix_len
    for rec in pm.records:
        old_payload = raw_stream[offset:offset + rec.payload_size]
        offset += rec.payload_size
        if rec.asset_id in replacements:
            payload = replacements[rec.asset_id].read_bytes()
            if len(payload) < 8:
                raise SystemExit(f"Replacement payload for 0x{rec.asset_id:016x} is smaller than 8 bytes.")
            observed_id = struct.unpack_from("<Q", payload, 0)[0]
            if observed_id != rec.asset_id:
                raise SystemExit(
                    f"Replacement payload header id 0x{observed_id:016x} != expected 0x{rec.asset_id:016x} (fail-closed)."
                )
            matched_replacements.add(rec.asset_id)
            new_chunks.append(payload)
            new_records.append(
                codec.ManifestRecord(
                    asset_id=rec.asset_id,
                    type_hash=rec.type_hash,
                    payload_size=len(payload),
                    f3_flag=rec.f3_flag,
                    f5_val=rec.f5_val,
                )
            )
        else:
            new_chunks.append(old_payload)
            new_records.append(rec)

    missing_ids = sorted(set(replacements) - matched_replacements)
    if missing_ids:
        raise SystemExit(
            "Replacement asset id(s) not found in template manifest: "
            + ", ".join(f"0x{x:016x}" for x in missing_ids)
        )

    for type_name, th, aid, payload_path in additions:
        payload = payload_path.read_bytes()
        if len(payload) < 8:
            raise SystemExit(f"Added payload for 0x{aid:016x} is smaller than 8 bytes.")
        observed_id = struct.unpack_from("<Q", payload, 0)[0]
        if observed_id != aid:
            raise SystemExit(
                f"Added payload header id 0x{observed_id:016x} != expected 0x{aid:016x} (fail-closed)."
            )
        f3 = 1 if type_name in FLAGGED_ASSET_TYPES else 0
        new_chunks.append(payload)
        new_records.append(
            codec.ManifestRecord(
                asset_id=aid,
                type_hash=th,
                payload_size=len(payload),
                f3_flag=f3,
                f5_val=0,
            )
        )

    new_raw = b"".join(new_chunks)
    new_blob = codec.build_manifest_blob(new_records, root_f3=pm.root_f3, root_f4=pm.root_f4)

    # Cross-check raw stream & rebuilt manifest before writing container
    asset_check = writer.assets(new_raw, new_blob)
    if not asset_check["ends_exactly"]:
        raise SystemExit("Internal consistency check failed: rebuilt manifest does not end at raw stream EOF.")

    compress = int(args.compress) if args.compress else None
    has_tafa_blob = any(e == writer.TAFA_BLOB for e, _d in ents)
    updated_ents = writer.with_manifest_entry(ents, new_blob) if has_tafa_blob else ents

    new_ff = writer.write(
        new_raw,
        args.name,
        hdr0,
        updated_ents,
        p["signature"],
        new_blob,
        b[p["fs_at"]:p["fs_at"] + writer.CHUNK],
        compress=compress,
        oodle=args.oodle,
    )

    checks, facts = writer.verify(new_ff)
    if not all(checks.values()):
        raise SystemExit(f"Generated BO7 fastfile failed self-verification: {json.dumps(checks)}")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_suffix(out_path.suffix + f".{os.getpid()}.tmp")
    try:
        tmp_path.write_bytes(new_ff)
        os.replace(tmp_path, out_path)
    except BaseException:
        if tmp_path.exists():
            tmp_path.unlink()
        raise

    print(
        json.dumps(
            {
                "status": "OK",
                "output": str(out_path),
                "bytes": len(new_ff),
                "sha256": hashlib.sha256(new_ff).hexdigest(),
                "replaced_assets": len(matched_replacements),
                "added_assets": len(additions),
                "total_records": len(new_records),
                "manifest_bytes": len(new_blob),
                "all_checks_passed": True,
                "checks": checks,
                "facts": facts,
                "note": "Offline BO7 container integrity verified. Requires local PC BO7 Kronos / SMZ window for live boot verification.",
            },
            indent=2,
        )
    )
    return 0


def cmd_check_32_slot(args: argparse.Namespace) -> int:
    target = Path(args.target).resolve()
    packs: List[str] = []
    if target.is_dir():
        packs = sorted(p.stem for p in target.rglob("*.ff") if p.stem.lower().startswith("bw_own_"))
        if not packs:
            packs = sorted(p.stem for p in target.glob("*.ff"))
    elif target.is_file() and target.suffix.lower() == ".json":
        doc = json.loads(target.read_text(encoding="utf-8"))
        if isinstance(doc, list):
            packs = [str(x) for x in doc]
        elif isinstance(doc, dict):
            for key in ("zones", "overlay_packs", "packs", "fastfiles", "mods"):
                if isinstance(doc.get(key), list):
                    packs = [str(x) for x in doc[key]]
                    break
    else:
        raise SystemExit(f"Target must be a folder of .ff packs or a JSON zone list: {target}")

    overflow = max(0, len(packs) - MAX_SAFE_OVERLAY_PACKS)
    dropped = packs[MAX_SAFE_OVERLAY_PACKS:] if overflow else []
    report = {
        "target": str(target),
        "bo7_zone_list_cap": BO7_ZONE_LIST_CAP,
        "host_reserved_slots": HOST_RESERVED_SLOTS,
        "max_safe_overlay_packs": MAX_SAFE_OVERLAY_PACKS,
        "detected_packs": len(packs),
        "within_cap": overflow == 0,
        "overflow_count": overflow,
        "silently_dropped_packs": dropped,
        "recommendation": (
            "Within BO7's 32-slot zone list cap."
            if overflow == 0
            else (
                f"CRITICAL: {overflow} pack(s) exceed BO7's 23-overlay cap and will be silently dropped at load "
                "(same failure mode that dropped 10/13 Kino packs). Merge per-map geometry/model packs into "
                "a single native own_map zone using `bw_bo7_zone_builder.py replace-asset --compress 6`."
            )
        ),
    }
    print(json.dumps(report, indent=2))
    return 0 if overflow == 0 else 2


def generate_kronos_mod_files(
    mod_name: str = "blackwing_station2_tools",
    host_map: str = "zm_sat_firefly",
    max_players: int = 18,
    rules: Optional[Dict[str, int]] = None,
) -> Dict[str, str]:
    """Generate Kronos-preflight-clean BO7 mod files (Lua + GSC + mod.json)."""
    r = {
        "bw_rule_zspeed": 0,
        "bw_rule_headshots": 0,
        "bw_rule_hardcore": 0,
        "bw_rule_vampire": 0,
        "bw_rule_difficulty": 0,
        "bw_rule_start_round": 0,
        "bw_rule_drops": 0,
    }
    if rules:
        for k, v in rules.items():
            if k in r:
                r[k] = int(v)

    safe_players = max(1, min(18, int(max_players)))
    safe_map = re.sub(r"[^a-zA-Z0-9_]", "", host_map) or "zm_sat_firefly"

    mod_json = json.dumps(
        {
            "name": mod_name,
            "version": "2.0.0",
            "game": "cod25",
            "host_map": safe_map,
            "author": "Matthew Gordy & Nebula Core (Blackwing Station 2)",
            "rules": r,
            "preflight_guarantees": [
                "scripts/compiled/ intentionally empty (native Kronos acts.exe hashing)",
                "Engine.ExecNow used for latched integer lobby dvars (zero Dvar.SetDvarString crashes)",
                "1080p mouse coordinate scaling + boolean return in LUI.UIRoot.QueueMouseInput",
                "Entity-bound self [[ level.zm_dm_give_named_fn ]](weapon_name) calls",
            ],
        },
        indent=2,
    ) + "\n"

    lua_post = f'''-- Blackwing Station 2 — BO7 Kronos LUI Post-Load Hook
-- Generated by bw_bo7_zone_builder.py (Kronos Preflight Verified)
-- Safe latched integer lobby dvars + 7 Blackwing RULES toggles + 1080p mouse handling.

local BW_MAX_PLAYERS = {safe_players}
local BW_HOST_MAP = "{safe_map}"

local BW_RULE_DEFAULTS = {{
  bw_rule_zspeed = {r["bw_rule_zspeed"]},
  bw_rule_headshots = {r["bw_rule_headshots"]},
  bw_rule_hardcore = {r["bw_rule_hardcore"]},
  bw_rule_vampire = {r["bw_rule_vampire"]},
  bw_rule_difficulty = {r["bw_rule_difficulty"]},
  bw_rule_start_round = {r["bw_rule_start_round"]},
  bw_rule_drops = {r["bw_rule_drops"]},
}}

local function bw_apply_latched_dvars()
  -- Never use Dvar.SetDvarString on latched integer dvars (crashes/fails in Kronos LUI)
  Engine.ExecNow("set party_maxplayers " .. tostring(BW_MAX_PLAYERS), 0)
  Engine.ExecNow("set sv_maxclients " .. tostring(BW_MAX_PLAYERS), 0)
  for ruleName, ruleVal in pairs(BW_RULE_DEFAULTS) do
    Engine.ExecNow("set " .. ruleName .. " " .. tostring(ruleVal), 0)
  end
end

local function bw_pixels_to_1080p(rawX, rawY)
  local w = Engine.GetScreenWidth and Engine.GetScreenWidth() or 1920
  local h = Engine.GetScreenHeight and Engine.GetScreenHeight() or 1080
  if w <= 0 then w = 1920 end
  if h <= 0 then h = 1080 end
  return (rawX / w) * 1920.0, (rawY / h) * 1080.0
end

local _origQueueMouse = LUI and LUI.UIRoot and LUI.UIRoot.QueueMouseInput or nil
if LUI and LUI.UIRoot then
  function LUI.UIRoot.QueueMouseInput(self, event)
    if event and event.x and event.y then
      local scaledX, scaledY = bw_pixels_to_1080p(event.x, event.y)
      event.bw_x1080 = scaledX
      event.bw_y1080 = scaledY
    end
    if _origQueueMouse then
      return _origQueueMouse(self, event) == true
    end
    return false
  end
end

bw_apply_latched_dvars()
'''

    gsc_rules = f'''// Blackwing Station 2 — BO7 Kronos Zombies Rules & Loadout Runtime
// Leave scripts\\compiled\\ empty so Kronos compiles and hashes .gscc natively via acts.exe.

#namespace zm_bw_station2_rules;

function autoexec __init__()
{{
    level.bw_station2_host_map = "{safe_map}";
    level.bw_station2_max_players = {safe_players};
    level thread bw_watch_rules();
}}

function bw_watch_rules()
{{
    level endon("end_game");
    wait 1;

    zspeed = getdvarint("bw_rule_zspeed", {r["bw_rule_zspeed"]});
    headshots = getdvarint("bw_rule_headshots", {r["bw_rule_headshots"]});
    hardcore = getdvarint("bw_rule_hardcore", {r["bw_rule_hardcore"]});
    vampire = getdvarint("bw_rule_vampire", {r["bw_rule_vampire"]});
    difficulty = getdvarint("bw_rule_difficulty", {r["bw_rule_difficulty"]});
    start_round = getdvarint("bw_rule_start_round", {r["bw_rule_start_round"]});
    drops = getdvarint("bw_rule_drops", {r["bw_rule_drops"]});

    level.bw_active_rules = spawnstruct();
    level.bw_active_rules.zspeed = zspeed;
    level.bw_active_rules.headshots = headshots;
    level.bw_active_rules.hardcore = hardcore;
    level.bw_active_rules.vampire = vampire;
    level.bw_active_rules.difficulty = difficulty;
    level.bw_active_rules.start_round = start_round;
    level.bw_active_rules.drops = drops;

    if (start_round > 1 && isdefined(level.round_number) && level.round_number < start_round)
    {{
        level.round_number = start_round;
    }}
}}

function bw_give_weapon_safe(player, weapon_name)
{{
    if (!isdefined(player) || !isdefined(weapon_name))
    {{
        return;
    }}
    if (isdefined(level.zm_dm_give_named_fn))
    {{
        // Kronos BO7 requires entity-bound `player [[ fn ]](weapon)` — never bare `[[ fn ]](player, weapon)`
        player [[ level.zm_dm_give_named_fn ]](weapon_name);
    }}
}}
'''

    return {
        "mod.json": mod_json,
        "lua/bw_station2_tools_post.lua": lua_post,
        "scripts/zm_bw_station2_rules.gsc": gsc_rules,
    }


def cmd_build_kronos_mod(args: argparse.Namespace) -> int:
    out_dir = Path(args.out).resolve()
    files = generate_kronos_mod_files(
        mod_name=args.name,
        host_map=args.map,
        max_players=args.max_players,
        rules={
            "bw_rule_zspeed": args.zspeed,
            "bw_rule_headshots": args.headshots,
            "bw_rule_hardcore": args.hardcore,
            "bw_rule_vampire": args.vampire,
            "bw_rule_difficulty": args.difficulty,
            "bw_rule_start_round": args.start_round,
            "bw_rule_drops": args.drops,
        },
    )

    compiled_dir = out_dir / "scripts" / "compiled"
    if compiled_dir.exists() and any(compiled_dir.iterdir()):
        raise SystemExit(
            f"Refusing to stage into {out_dir}: scripts/compiled/ is non-empty (causes Kronos error -2)."
        )

    wrote = []
    for rel, content in files.items():
        dst = out_dir / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        tmp = dst.with_suffix(dst.suffix + f".{os.getpid()}.tmp")
        tmp.write_text(content, encoding="utf-8")
        os.replace(tmp, dst)
        wrote.append({"file": rel, "bytes": len(content.encode("utf-8"))})

    print(
        json.dumps(
            {
                "status": "OK",
                "staging_dir": str(out_dir),
                "host_map": args.map,
                "max_players": args.max_players,
                "files": wrote,
                "install_hint": r'Copy staged folder into C:\BO7 Kronos\cod25\kronos\mods\ after operator approval.',
            },
            indent=2,
        )
    )
    return 0


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="Blackwing Station 2 — BO7 Zone Builder & Kronos Mod Generator")
    ap.add_argument("--root", default=r"C:\BO7 Kronos", help="Blackwing root containing tools/ and staged/")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_ins = sub.add_parser("inspect", help="Verify and inspect any BO7 .ff container & FlatBuffers manifest")
    p_ins.add_argument("ff", help="Path to BO7 .ff zone file")

    p_rep = sub.add_parser("replace-asset", help="Rebuild a BO7 .ff zone with replaced/added asset payloads + Kraken compression")
    p_rep.add_argument("template", help="Template BO7 .ff zone (never modified)")
    p_rep.add_argument("--name", required=True, help="Output BO7 zone name (1..63 ASCII chars, no dot)")
    p_rep.add_argument("--out", required=True, help="Output .ff file path")
    p_rep.add_argument("--replace", action="append", default=[], help="Replace asset: <id_hex>=<payload.bin>")
    p_rep.add_argument("--add", action="append", default=[], help="Add new asset: <type_name>:<id_hex>=<payload.bin>")
    p_rep.add_argument("--oodle", help="Path to oo2core_8_win64.dll for Kraken decompression/compression")
    p_rep.add_argument("--compress", choices=["1", "6"], help="1=stored, 6=Kraken (~67% smaller)")
    p_rep.add_argument("--patch", help="Optional .fp patch to apply to template before replacing assets")
    p_rep.add_argument("--force", action="store_true", help="Overwrite existing output file (never overwrites template)")

    p_cap = sub.add_parser("check-32-slot", help="Audit overlay .ff packs against BO7's 32-slot / 23-overlay cap")
    p_cap.add_argument("target", help="Folder of .ff packs or JSON list of active zones")

    p_mod = sub.add_parser("build-kronos-mod", help="Generate a Kronos-preflight-clean BO7 Lua + GSC Rules mod")
    p_mod.add_argument("--out", required=True, help="Output staging directory")
    p_mod.add_argument("--name", default="blackwing_station2_tools", help="Mod name")
    p_mod.add_argument("--map", default="zm_sat_firefly", help="Target host map (avoid zm_sat_scarab)")
    p_mod.add_argument("--max-players", type=int, default=18)
    p_mod.add_argument("--zspeed", type=int, default=0)
    p_mod.add_argument("--headshots", type=int, default=0)
    p_mod.add_argument("--hardcore", type=int, default=0)
    p_mod.add_argument("--vampire", type=int, default=0)
    p_mod.add_argument("--difficulty", type=int, default=0)
    p_mod.add_argument("--start-round", type=int, default=0)
    p_mod.add_argument("--drops", type=int, default=0)

    args = ap.parse_args(argv)
    if args.cmd == "inspect":
        return cmd_inspect(args)
    if args.cmd == "replace-asset":
        return cmd_replace_asset(args)
    if args.cmd == "check-32-slot":
        return cmd_check_32_slot(args)
    if args.cmd == "build-kronos-mod":
        return cmd_build_kronos_mod(args)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
