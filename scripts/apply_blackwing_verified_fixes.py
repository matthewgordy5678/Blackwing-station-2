#!/usr/bin/env python3
"""Safe, atomic, rollback-protected installer & verifier for Blackwing Station 2 verified fixes.

Applies the 3 verified fixes from `compiler_tools/patches/blackwing_verified_fixes.patch` to:
  1. tools/re/bo7_ff_writer.py
  2. staged/native_compiler_rev80_1214/bw_bo7_manifest_codec.py
  3. staged/native_compiler_rev80_1214/bw_cast_contract_validator.py

Governance & safety guarantees:
  - Never touches stock game files (.ff/.fp/.exe/.dll) or Codex 5 clearance gates.
  - Creates timestamped rollback backups before modifying any file.
  - Verifies every patch hunk cleanly before writing (zero fuzz, fail-closed).
  - Runs an offline Python 3 self-test on all 3 patched modules and auto-rolls back on failure.
  - Supports `--dry-run` for non-destructive preview and `--rollback <backup_dir>` to restore.
"""
from __future__ import annotations

import argparse
import datetime
import hashlib
import importlib.util
import os
import re
import shutil
import struct
import sys
import types
from pathlib import Path
from typing import Dict, List, Tuple

TARGET_REL_PATHS: Dict[str, List[str]] = {
    "bo7_ff_writer.py": [
        "tools/re/bo7_ff_writer.py",
        "bo7_ff_writer.py",
    ],
    "bw_bo7_manifest_codec.py": [
        "staged/native_compiler_rev80_1214/bw_bo7_manifest_codec.py",
        "tools/re/bw_bo7_manifest_codec.py",
        "bw_bo7_manifest_codec.py",
    ],
    "bw_cast_contract_validator.py": [
        "staged/native_compiler_rev80_1214/bw_cast_contract_validator.py",
        "tools/bw_cast_contract_validator.py",
        "bw_cast_contract_validator.py",
    ],
}

HUNK_RE = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")


def parse_unified_patch(patch_text: str) -> Dict[str, List[Tuple[int, List[str]]]]:
    """Parse a multi-file unified diff into {filename: [(old_start_1idx, hunk_lines)]}."""
    files: Dict[str, List[Tuple[int, List[str]]]] = {}
    current_file: str | None = None
    lines = patch_text.replace("\r\n", "\n").split("\n")
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.startswith("--- a/"):
            old_name = line[6:].strip()
            if i + 1 < len(lines) and lines[i + 1].startswith("+++ b/"):
                new_name = lines[i + 1][6:].strip()
                if old_name != new_name or "/" in new_name or "\\" in new_name or ".." in new_name:
                    raise ValueError(f"Unsafe or mismatched patch target: {old_name!r} -> {new_name!r}")
                current_file = new_name
                files.setdefault(current_file, [])
                i += 2
                continue
        if current_file and line.startswith("@@ "):
            m = HUNK_RE.match(line)
            if not m:
                raise ValueError(f"Malformed hunk header: {line!r}")
            old_start = int(m.group(1))
            old_count = int(m.group(2)) if m.group(2) is not None else 1
            new_count = int(m.group(4)) if m.group(4) is not None else 1
            hunk_lines: List[str] = []
            seen_old = 0
            seen_new = 0
            i += 1
            while i < len(lines) and (seen_old < old_count or seen_new < new_count):
                hl = lines[i]
                if not hl:
                    raise ValueError(f"Unexpected empty line inside hunk for {current_file}")
                prefix = hl[0]
                if prefix == " ":
                    seen_old += 1
                    seen_new += 1
                elif prefix == "-":
                    seen_old += 1
                elif prefix == "+":
                    seen_new += 1
                else:
                    raise ValueError(f"Unexpected hunk prefix {prefix!r} in {current_file}")
                hunk_lines.append(hl)
                i += 1
            if seen_old != old_count or seen_new != new_count:
                raise ValueError(
                    f"Hunk line count mismatch in {current_file}: expected -{old_count}/+{new_count}, got -{seen_old}/+{seen_new}"
                )
            files[current_file].append((old_start, hunk_lines))
            continue
        i += 1
    return files


def apply_hunks_strict(original_text: str, hunks: List[Tuple[int, List[str]]], filename: str) -> str:
    """Apply parsed hunks with strict exact line matching (zero fuzz)."""
    had_crlf = "\r\n" in original_text
    norm = original_text.replace("\r\n", "\n")
    had_trailing_nl = norm.endswith("\n")
    src_lines = norm.split("\n")
    if had_trailing_nl and src_lines and src_lines[-1] == "":
        src_lines.pop()

    out_lines: List[str] = []
    cursor = 0  # 0-based index into src_lines

    for old_start_1idx, hunk_lines in hunks:
        start_idx = old_start_1idx - 1
        if start_idx < cursor or start_idx > len(src_lines):
            raise ValueError(f"{filename}: hunk start {old_start_1idx} out of order/range (cursor={cursor + 1})")
        out_lines.extend(src_lines[cursor:start_idx])
        cursor = start_idx

        for hl in hunk_lines:
            op, payload = hl[0], hl[1:]
            if op == " ":
                if cursor >= len(src_lines) or src_lines[cursor] != payload:
                    got = src_lines[cursor] if cursor < len(src_lines) else "<EOF>"
                    raise ValueError(f"{filename}: context mismatch at line {cursor + 1}: expected {payload!r}, got {got!r}")
                out_lines.append(src_lines[cursor])
                cursor += 1
            elif op == "-":
                if cursor >= len(src_lines) or src_lines[cursor] != payload:
                    got = src_lines[cursor] if cursor < len(src_lines) else "<EOF>"
                    raise ValueError(f"{filename}: deletion mismatch at line {cursor + 1}: expected {payload!r}, got {got!r}")
                cursor += 1
            elif op == "+":
                out_lines.append(payload)

    out_lines.extend(src_lines[cursor:])
    joined = "\n".join(out_lines) + ("\n" if had_trailing_nl else "")
    return joined.replace("\n", "\r\n") if had_crlf else joined


def find_target_file(root: Path, filename: str) -> Path | None:
    for rel in TARGET_REL_PATHS.get(filename, [filename]):
        candidate = (root / rel).resolve()
        if candidate.is_file():
            return candidate
    return None


def load_module_from_path(mod_name: str, file_path: Path):
    spec = importlib.util.spec_from_file_location(mod_name, str(file_path))
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Could not load module spec for {file_path}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[mod_name] = mod
    spec.loader.exec_module(mod)
    return mod


def verify_patched_files(resolved_paths: Dict[str, Path]) -> None:
    """Run real Python 3 regression checks against the 3 patched Blackwing tools."""
    for name, path in resolved_paths.items():
        compile(path.read_text(encoding="utf-8"), str(path), "exec")

    if "bw_cast_contract_validator.py" in resolved_paths:
        cast = load_module_from_path("_bw_verify_cast", resolved_paths["bw_cast_contract_validator.py"])
        src = [{"name": "m0", "positions": [[0, 0, 0], [1, 0, 0], [0, 1, 0]], "indices": [0, 1, 2]}]
        dst_bad = [{"name": "m0", "positions": [[999, 0, 0], [1000, 0, 0], [999, 1, 0]], "indices": [0, 1, 2]}]
        res_nan = cast.validate_cast_conversion_manifest({
            "units": "inches", "coordinate_axes": "z_up_right_handed", "uv_orientation": "v_down",
            "preserve_vertex_colours": True, "unresolved_material_dependencies": [],
            "bounds_tolerance": float("nan"), "source_meshes": src, "output_meshes": dst_bad,
        })
        assert res_nan["ok"] is False and any("finite" in e for e in res_nan["errors"])
        res_flat = cast.recompute_mesh_geometry({"name": "m0", "positions": [0.0] * 300, "indices": [0, 1, 2]})
        assert len(res_flat["errors"]) <= 2
        res_zero = cast.recompute_mesh_geometry({"name": "m0", "positions": [], "indices": [0, 1, 2]})
        assert res_zero["faces"] == 0 and any("out of range" in e for e in res_zero["errors"])

    if "bw_bo7_manifest_codec.py" in resolved_paths:
        mc = load_module_from_path("_bw_verify_mc", resolved_paths["bw_bo7_manifest_codec.py"])
        recs = [
            mc.ManifestRecord(0x1122334455667788, 0xAABBCCDD, 32, f3_flag=0, f5_val=0),
            mc.ManifestRecord(0x9988776655443322, 0x12345678, 64, f3_flag=1, f5_val=7),
        ]
        blob = mc.build_manifest_blob(recs, root_f3=16, root_f4=288)
        parsed = mc.parse_manifest_full(blob)
        assert parsed.root_f1_flagged_count == 1 and parsed.records == recs
        try:
            mc.parse_manifest_full(blob[:68] + struct.pack("<I", 0x0FFFFFFF) + blob[72:])
            raise AssertionError("Expected ValueError on count-DoS manifest")
        except ValueError:
            pass

    if "bo7_ff_writer.py" in resolved_paths and "bw_bo7_manifest_codec.py" in resolved_paths:
        mc = sys.modules["_bw_verify_mc"]
        saved_reader = sys.modules.get("bo7_ff_reader")
        saved_xxhash = sys.modules.get("xxhash")
        try:
            if "bo7_ff_reader" not in sys.modules:
                stub_reader = types.ModuleType("bo7_ff_reader")
                stub_reader.IWC = 0x43574902
                stub_reader.parse_header = lambda b: {
                    "file_size": struct.unpack_from("<I", b, 0x14)[0],
                    "size": struct.unpack_from("<Q", b, 0x38)[0],
                }
                stub_reader.decoder = lambda comp, oodle=None: (lambda data, us: data)
                sys.modules["bo7_ff_reader"] = stub_reader
            try:
                import xxhash  # noqa: F401
            except ImportError:
                stub_xx = types.ModuleType("xxhash")
                stub_xx.xxh3_64_intdigest = lambda data, seed=0: int.from_bytes(
                    hashlib.blake2b(data, digest_size=8).digest(), "little"
                )
                sys.modules["xxhash"] = stub_xx

            writer = load_module_from_path("_bw_verify_writer", resolved_paths["bo7_ff_writer.py"])
            aid1, aid2 = 0x0102030405060708, 0x1122334455667788
            raw1 = b"\xAA" * 16 + struct.pack("<Q", aid1) + b"\x11" * 24
            blob1 = mc.build_manifest_blob([mc.ManifestRecord(aid1, 0x11112222, 32)])
            hdr0, fs_tpl = bytearray(0xE0), bytearray(0x4000)
            fs_tpl[:8] = b"IWffs100"
            ff1 = writer.write(raw1, "zm_bw_test", bytes(hdr0), [(writer.TAFA_BLOB, writer.manifest_entry(blob1))], b"\x00" * 256, blob1, bytes(fs_tpl))
            raw2 = raw1 + struct.pack("<Q", aid2) + b"\x22" * 56
            blob2 = mc.build_manifest_blob([
                mc.ManifestRecord(aid1, 0x11112222, 32),
                mc.ManifestRecord(aid2, 0x33334444, 64, f3_flag=1, f5_val=9),
            ])
            ff2 = writer.rebuild(ff1, "zm_bw_rebuilt", raw=raw2, blob=blob2)
            checks2, _facts2 = writer.verify(ff2)
            assert all(checks2.values()), f"verify() failed: {checks2}"
        finally:
            if saved_reader is None:
                sys.modules.pop("bo7_ff_reader", None)
            else:
                sys.modules["bo7_ff_reader"] = saved_reader
            if saved_xxhash is None and "_bw_verify_writer" in sys.modules:
                if getattr(sys.modules.get("xxhash"), "__file__", None) is None:
                    sys.modules.pop("xxhash", None)


def main(argv: List[str] | None = None) -> int:
    script_dir = Path(__file__).resolve().parent
    default_patch = script_dir.parent / "compiler_tools" / "patches" / "blackwing_verified_fixes.patch"

    ap = argparse.ArgumentParser(description="Apply & verify Blackwing Station 2 verified Python tool fixes.")
    ap.add_argument("--root", default=r"C:\BO7 Kronos", help="Blackwing workspace root containing tools/ and staged/")
    ap.add_argument("--patch", default=str(default_patch), help="Path to blackwing_verified_fixes.patch")
    ap.add_argument("--dry-run", action="store_true", help="Verify patch cleanly without modifying any files")
    ap.add_argument("--rollback", metavar="BACKUP_DIR", help="Restore files from a previous backup folder")
    args = ap.parse_args(argv)

    root = Path(args.root).resolve()

    if args.rollback:
        backup_dir = Path(args.rollback).resolve()
        manifest_path = backup_dir / "rollback_manifest.txt"
        if not manifest_path.is_file():
            print(f"[ERROR] Rollback manifest not found at {manifest_path}", file=sys.stderr)
            return 2
        for line in manifest_path.read_text(encoding="utf-8").splitlines():
            if " -> " not in line:
                continue
            bak_name, orig_path = line.split(" -> ", 1)
            src_bak = backup_dir / bak_name.strip()
            dst_orig = Path(orig_path.strip())
            if src_bak.is_file():
                shutil.copy2(src_bak, dst_orig)
                print(f"[ROLLBACK] Restored {dst_orig}")
        return 0

    patch_path = Path(args.patch).resolve()
    if not patch_path.is_file():
        print(f"[ERROR] Patch file not found: {patch_path}", file=sys.stderr)
        return 2

    parsed_files = parse_unified_patch(patch_path.read_text(encoding="utf-8"))
    resolved: Dict[str, Path] = {}
    planned_contents: Dict[str, str] = {}

    for fname, hunks in parsed_files.items():
        if fname not in TARGET_REL_PATHS:
            print(f"[ERROR] Refusing unexpected patch target outside allowlist: {fname}", file=sys.stderr)
            return 2
        target = find_target_file(root, fname)
        if target is None:
            print(f"[ERROR] Could not locate {fname} under {root}", file=sys.stderr)
            return 2
        original = target.read_text(encoding="utf-8")
        updated = apply_hunks_strict(original, hunks, fname)
        resolved[fname] = target
        planned_contents[fname] = updated
        print(f"[CHECK OK] {fname} -> {target}")

    if args.dry_run:
        print(f"[DRY RUN] All {len(resolved)} target files matched cleanly. Zero files modified.")
        return 0

    stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_dir = root / "backups" / f"blackwing_verified_fixes_{stamp}"
    backup_dir.mkdir(parents=True, exist_ok=True)
    manifest_lines: List[str] = []

    for fname, target in resolved.items():
        bak_path = backup_dir / f"{fname}.bak"
        shutil.copy2(target, bak_path)
        manifest_lines.append(f"{bak_path.name} -> {target}")
    (backup_dir / "rollback_manifest.txt").write_text("\n".join(manifest_lines) + "\n", encoding="utf-8")
    print(f"[BACKUP] Saved untouched copies to {backup_dir}")

    try:
        for fname, target in resolved.items():
            tmp = target.with_suffix(target.suffix + f".{os.getpid()}.tmp")
            tmp.write_text(planned_contents[fname], encoding="utf-8")
            os.replace(tmp, target)
            print(f"[APPLIED] {target}")

        verify_patched_files(resolved)
        print("[VERIFIED] All 3 patched Blackwing tools passed Python 3 regression tests!")
        print(f"[ROLLBACK CMD] py -3 \"{Path(__file__).resolve()}\" --root \"{root}\" --rollback \"{backup_dir}\"")
        return 0
    except Exception as exc:
        print(f"[FAIL] Verification failed ({exc}); rolling back automatically...", file=sys.stderr)
        for fname, target in resolved.items():
            bak_path = backup_dir / f"{fname}.bak"
            if bak_path.is_file():
                shutil.copy2(bak_path, target)
                print(f"[ROLLBACK] Restored {target}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
