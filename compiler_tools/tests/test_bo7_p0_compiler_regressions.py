#!/usr/bin/env python3
"""Blackwing Station 2 — P0 Compiler Regression & Malformed Binary Test Suite.

Exercises every P0 requirement from the ChatGPT patch review against the canonical
compiler files (`bo7_ff_writer.py`, `bw_bo7_manifest_codec.py`, `bw_cast_contract_validator.py`)
after applying `compiler_tools/patches/blackwing_verified_fixes.patch`:

  1. Clean zero-fuzz patch application & AST syntax validation.
  2. Atomic verify-before-replace in `bo7_ff_writer.py repack` (preserves existing
     known-good destination untouched on verification failure and cleans up `.tmp`).
  3. Manifest asset ID, record ordering, payload boundary, duplicate, and type hash
     validation against the raw zone stream.
  4. Complete FlatBuffers table-boundary validation (root, vtable header, vsize, tsize,
     per-field [4..tsize-width] containment, vector count cap, duplicate table rejection)
     in BOTH `bo7_ff_writer.manifest_records` and `bw_bo7_manifest_codec.parse_manifest_full`.
  5. Malformed FastFile binary container checks (TAFA, IWC, IWffs100, SHA-256, XXH3).
  6. CAST geometry/bounds contract validator regressions.

Usage:
  python3 compiler_tools/tests/test_bo7_p0_compiler_regressions.py
  python3 compiler_tools/tests/test_bo7_p0_compiler_regressions.py --repo-dir "C:\\BO7 Kronos"
"""
from __future__ import annotations

import argparse
import ast
import contextlib
import hashlib
import importlib.util
import io
import os
import re
import shutil
import struct
import sys
import tempfile
import types
import unittest
from pathlib import Path
from typing import Dict, List, Tuple

REPO_ROOT = Path(__file__).resolve().parents[2]
PATCH_PATH = REPO_ROOT / "compiler_tools" / "patches" / "blackwing_verified_fixes.patch"
APPLY_SCRIPT = REPO_ROOT / "scripts" / "apply_blackwing_verified_fixes.py"
BUNDLE_PATH = REPO_ROOT / "data" / "drive-sync-bundle.txt"

TARGET_FILES = (
    "bo7_ff_writer.py",
    "bw_bo7_manifest_codec.py",
    "bw_cast_contract_validator.py",
)

# Optional external repo path injected via CLI --repo-dir
CLI_REPO_DIR: Path | None = None


def extract_canonical_from_bundle(bundle_path: Path) -> Dict[str, str]:
    """Extract canonical compiler Python files from data/drive-sync-bundle.txt."""
    text = bundle_path.read_text(encoding="utf-8")
    sections = re.split(r"^={20,}\r?\nFILE:\s*([^\r\n]+)\r?\n={20,}\r?\n", text, flags=re.M)
    found: Dict[str, str] = {}
    for i in range(1, len(sections), 2):
        fname = sections[i].strip()
        body = sections[i + 1]
        if fname in TARGET_FILES:
            found[fname] = body.rstrip("\r\n") + "\n"
    missing = [f for f in TARGET_FILES if f not in found]
    if missing:
        raise RuntimeError(f"Canonical files missing from {bundle_path}: {missing}")
    return found


def load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, str(path))
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load {path}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def build_valid_minimal_fb(
    records: List[Tuple[int, int, int, int, int]],
    *,
    root_f1: int | None = None,
) -> bytes:
    """Helper using patched bw_bo7_manifest_codec.build_manifest_blob."""
    raise NotImplementedError  # bound via loaded codec module


class P0CompilerRegressionSuite(unittest.TestCase):
    """End-to-end P0 verification against patched canonical Blackwing compiler files."""

    temp_dir: tempfile.TemporaryDirectory[str]
    work_root: Path
    writer = None
    codec = None
    cast = None
    _saved_reader = None
    _saved_xxhash = None

    @classmethod
    def setUpClass(cls) -> None:
        cls.temp_dir = tempfile.TemporaryDirectory(prefix="bw_p0_test_")
        cls.work_root = Path(cls.temp_dir.name)

        # Stage untouched canonical files into temp workspace matching C:\BO7 Kronos layout
        (cls.work_root / "tools" / "re").mkdir(parents=True, exist_ok=True)
        (cls.work_root / "staged" / "native_compiler_rev80_1214").mkdir(parents=True, exist_ok=True)

        if CLI_REPO_DIR is not None:
            src_map = {
                "bo7_ff_writer.py": CLI_REPO_DIR / "tools" / "re" / "bo7_ff_writer.py",
                "bw_bo7_manifest_codec.py": CLI_REPO_DIR / "staged" / "native_compiler_rev80_1214" / "bw_bo7_manifest_codec.py",
                "bw_cast_contract_validator.py": CLI_REPO_DIR / "staged" / "native_compiler_rev80_1214" / "bw_cast_contract_validator.py",
            }
            missing_src = [str(p) for p in src_map.values() if not p.exists()]
            if missing_src:
                cls.temp_dir.cleanup()
                raise unittest.SkipTest(
                    f"Canonical compiler sources not found under --repo-dir: {missing_src}"
                )
            canonical = {k: p.read_text(encoding="utf-8") for k, p in src_map.items()}
        else:
            if not BUNDLE_PATH.exists():
                cls.temp_dir.cleanup()
                raise unittest.SkipTest(
                    "Local canonical bundle data/drive-sync-bundle.txt not present in this environment; "
                    "pass --repo-dir on local PC to run full canonical patch regression tests."
                )
            canonical = extract_canonical_from_bundle(BUNDLE_PATH)

        dst_map = {
            "bo7_ff_writer.py": cls.work_root / "tools" / "re" / "bo7_ff_writer.py",
            "bw_bo7_manifest_codec.py": cls.work_root / "staged" / "native_compiler_rev80_1214" / "bw_bo7_manifest_codec.py",
            "bw_cast_contract_validator.py": cls.work_root / "staged" / "native_compiler_rev80_1214" / "bw_cast_contract_validator.py",
        }
        for name, content in canonical.items():
            dst_map[name].write_text(content, encoding="utf-8")

        # Load apply_blackwing_verified_fixes.py and run --dry-run then real apply
        applier = load_module("_bw_p0_applier", APPLY_SCRIPT)
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc_dry = applier.main(["--root", str(cls.work_root), "--patch", str(PATCH_PATH), "--dry-run"])
        if rc_dry != 0:
            raise AssertionError(f"Patch dry-run failed (rc={rc_dry}):\n{buf.getvalue()}")

        buf2 = io.StringIO()
        with contextlib.redirect_stdout(buf2):
            rc_apply = applier.main(["--root", str(cls.work_root), "--patch", str(PATCH_PATH)])
        if rc_apply != 0:
            raise AssertionError(f"Patch apply failed (rc={rc_apply}):\n{buf2.getvalue()}")

        # Parse AST of all 3 patched modules
        for fname, fpath in dst_map.items():
            ast.parse(fpath.read_text(encoding="utf-8"), filename=str(fpath))

        # Provide minimal reader + deterministic xxhash fallback ONLY if absent in test container
        cls._saved_reader = sys.modules.get("bo7_ff_reader")
        cls._saved_xxhash = sys.modules.get("xxhash")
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

        cls.codec = load_module("_bw_p0_codec", dst_map["bw_bo7_manifest_codec.py"])
        cls.writer = load_module("_bw_p0_writer", dst_map["bo7_ff_writer.py"])
        cls.cast = load_module("_bw_p0_cast", dst_map["bw_cast_contract_validator.py"])

    @classmethod
    def tearDownClass(cls) -> None:
        if cls._saved_reader is None:
            sys.modules.pop("bo7_ff_reader", None)
        else:
            sys.modules["bo7_ff_reader"] = cls._saved_reader
        if cls._saved_xxhash is None and getattr(sys.modules.get("xxhash"), "__file__", None) is None:
            sys.modules.pop("xxhash", None)
        cls.temp_dir.cleanup()

    # ── Helper builders ────────────────────────────────────────────────────

    def _make_sample_zone(self, zone_name: str = "zm_bw_p0") -> Tuple[bytes, bytes, bytes]:
        aid1 = 0x0102030405060708
        aid2 = 0x1122334455667788
        raw = (
            b"\xAA" * 16
            + struct.pack("<Q", aid1) + b"\x11" * 24
            + struct.pack("<Q", aid2) + b"\x22" * 56
        )
        blob = self.codec.build_manifest_blob([
            self.codec.ManifestRecord(aid1, 0x35C1C6BA, 32, f3_flag=0, f5_val=0),
            self.codec.ManifestRecord(aid2, 0x42D2E101, 64, f3_flag=1, f5_val=9),
        ])
        hdr = bytearray(0xE0)
        fs_tpl = bytearray(0x4000)
        fs_tpl[:8] = b"IWffs100"
        ff = self.writer.write(
            raw,
            zone_name,
            bytes(hdr),
            [(self.writer.TAFA_BLOB, self.writer.manifest_entry(blob))],
            b"\x00" * 256,
            blob,
            bytes(fs_tpl),
        )
        return ff, raw, blob

    def _assert_both_parsers_reject(self, bad_blob: bytes, label: str) -> None:
        with self.assertRaises(self.writer.BadZone, msg=f"bo7_ff_writer.manifest_records accepted {label}"):
            self.writer.manifest_records(bad_blob)
        with self.assertRaises(ValueError, msg=f"bw_bo7_manifest_codec.parse_manifest_full accepted {label}"):
            self.codec.parse_manifest_full(bad_blob)

    # ── 1. Happy-path round-trip & changed-size manifest rebuild ──────────

    def test_valid_fastfile_write_verify_and_changed_size_rebuild(self) -> None:
        ff1, raw1, blob1 = self._make_sample_zone("zm_bw_base")
        checks1, facts1 = self.writer.verify(ff1)
        self.assertTrue(all(checks1.values()), f"verify(ff1) failed: {checks1}")
        self.assertEqual(facts1["name"], "zm_bw_base")

        # Rebuild with a 3rd asset (different manifest blob size & raw size)
        aid1 = 0x0102030405060708
        aid2 = 0x1122334455667788
        aid3 = 0xCAFEBABE12345678
        raw2 = raw1 + struct.pack("<Q", aid3) + b"\x33" * 40
        blob2 = self.codec.build_manifest_blob([
            self.codec.ManifestRecord(aid1, 0x35C1C6BA, 32, f3_flag=0, f5_val=0),
            self.codec.ManifestRecord(aid2, 0x42D2E101, 64, f3_flag=1, f5_val=9),
            self.codec.ManifestRecord(aid3, 0x778899AA, 48, f3_flag=1, f5_val=12),
        ])
        ff2 = self.writer.rebuild(ff1, "zm_bw_grown", raw=raw2, blob=blob2)
        checks2, facts2 = self.writer.verify(ff2)
        self.assertTrue(all(checks2.values()), f"verify(ff2) failed: {checks2}")
        self.assertEqual(facts2["name"], "zm_bw_grown")

        val = self.writer.validate_manifest_against_raw(raw2, blob2)
        self.assertTrue(val["ends_exactly"])
        self.assertEqual(len(val["assets"]), 3)

        stream_val = self.codec.validate_manifest_against_stream(blob2, raw2)
        self.assertTrue(stream_val["ok"], f"stream validation failed: {stream_val}")
        self.assertEqual(stream_val["flagged_count"], 2)

    # ── 2. Atomic verify-before-replace & preserve existing known-good ────

    def test_repack_refuses_overwrite_without_force(self) -> None:
        ff, _raw, _blob = self._make_sample_zone()
        with tempfile.TemporaryDirectory() as td:
            src_ff = Path(td) / "in.ff"
            out_ff = Path(td) / "out.ff"
            src_ff.write_bytes(ff)
            known_good = b"KNOWN_GOOD_SENTINEL_BYTES_v1"
            out_ff.write_bytes(known_good)

            with self.assertRaises(SystemExit):
                self.writer.main(["repack", str(src_ff), "--name", "zm_bw_out", "--out", str(out_ff)])
            self.assertEqual(out_ff.read_bytes(), known_good)

    def test_repack_preserves_known_good_output_on_verify_failure(self) -> None:
        ff, _raw, _blob = self._make_sample_zone()
        with tempfile.TemporaryDirectory() as td:
            src_ff = Path(td) / "in.ff"
            out_ff = Path(td) / "out.ff"
            src_ff.write_bytes(ff)
            known_good = b"EXISTING_KNOWN_GOOD_FASTFILE_DO_NOT_DESTROY"
            out_ff.write_bytes(known_good)

            orig_verify = self.writer.verify
            try:
                # Case A: pre-write verify fails -> exit code 2, destination untouched, zero .tmp left
                self.writer.verify = lambda _b: ({"blocks_sha": False, "tafa_sha": True}, {"zone": "zm_bad"})
                buf = io.StringIO()
                with contextlib.redirect_stdout(buf):
                    rc = self.writer.main([
                        "repack", str(src_ff), "--name", "zm_bw_out", "--out", str(out_ff), "--force"
                    ])
                self.assertEqual(rc, 2)
                self.assertEqual(out_ff.read_bytes(), known_good)
                self.assertEqual([p.name for p in Path(td).glob("*.tmp")], [])

                # Case B: pre-write passes, post-write staged verify fails -> raises BadZone, dest untouched, .tmp removed
                calls = {"n": 0}
                def fail_on_second(b):
                    calls["n"] += 1
                    if calls["n"] == 1:
                        return orig_verify(b)
                    return ({"blocks_sha": False}, {"zone": "zm_disk_corrupt"})

                self.writer.verify = fail_on_second
                with self.assertRaises(self.writer.BadZone):
                    self.writer.main([
                        "repack", str(src_ff), "--name", "zm_bw_out", "--out", str(out_ff), "--force"
                    ])
                self.assertEqual(out_ff.read_bytes(), known_good)
                self.assertEqual([p.name for p in Path(td).glob("*.tmp")], [])
            finally:
                self.writer.verify = orig_verify

    def test_repack_force_replaces_atomically_when_verified(self) -> None:
        ff, _raw, _blob = self._make_sample_zone()
        with tempfile.TemporaryDirectory() as td:
            src_ff = Path(td) / "in.ff"
            out_ff = Path(td) / "out.ff"
            src_ff.write_bytes(ff)
            out_ff.write_bytes(b"OLD_KNOWN_GOOD")

            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                rc = self.writer.main([
                    "repack", str(src_ff), "--name", "zm_bw_new", "--out", str(out_ff), "--force"
                ])
            self.assertEqual(rc, 0)
            self.assertEqual([p.name for p in Path(td).glob("*.tmp")], [])
            checks, facts = self.writer.verify(out_ff.read_bytes())
            self.assertTrue(all(checks.values()))
            self.assertEqual(facts["name"], "zm_bw_new")

    # ── 3. Complete FlatBuffers table-boundary validation ─────────────────

    def test_flatbuffers_table_boundary_validation_both_parsers(self) -> None:
        valid_blob = self.codec.build_manifest_blob([
            self.codec.ManifestRecord(0x1122334455667788, 0xAABBCCDD, 32, f3_flag=0, f5_val=0),
            self.codec.ManifestRecord(0x9988776655443322, 0x12345678, 64, f3_flag=1, f5_val=7),
        ])

        # (a) Truncated / < 8 bytes
        self._assert_both_parsers_reject(b"", "empty blob")
        self._assert_both_parsers_reject(b"\x04\x00\x00\x00", "4-byte truncated blob")

        # (b) Root offset < 4 (overlaps root offset header)
        b_root_low = bytearray(valid_blob)
        struct.pack_into("<I", b_root_low, 0, 2)
        self._assert_both_parsers_reject(bytes(b_root_low), "root offset < 4")

        # (c) Root offset out of bounds
        b_root_oob = bytearray(valid_blob)
        struct.pack_into("<I", b_root_oob, 0, len(valid_blob) + 64)
        self._assert_both_parsers_reject(bytes(b_root_oob), "root offset OOB")

        # Locate root table and its vtable
        root = struct.unpack_from("<I", valid_blob, 0)[0]
        root_soff = struct.unpack_from("<i", valid_blob, root)[0]
        root_vt = root - root_soff

        # (d) Corrupt root soffset so vtable is negative / OOB
        b_vt_neg = bytearray(valid_blob)
        struct.pack_into("<i", b_vt_neg, root, root + 64)
        self._assert_both_parsers_reject(bytes(b_vt_neg), "negative vtable offset")

        # (e) Odd vsize and vsize < 4
        b_vsize_odd = bytearray(valid_blob)
        struct.pack_into("<H", b_vsize_odd, root_vt, 7)
        self._assert_both_parsers_reject(bytes(b_vsize_odd), "odd vtable vsize")

        b_vsize_small = bytearray(valid_blob)
        struct.pack_into("<H", b_vsize_small, root_vt, 2)
        self._assert_both_parsers_reject(bytes(b_vsize_small), "vtable vsize < 4")

        # (f) tsize < 4
        b_tsize_small = bytearray(valid_blob)
        struct.pack_into("<H", b_tsize_small, root_vt + 2, 2)
        self._assert_both_parsers_reject(bytes(b_tsize_small), "table tsize < 4")

        # (g) Table body t + tsize > len(blob)
        b_tsize_oob = bytearray(valid_blob)
        struct.pack_into("<H", b_tsize_oob, root_vt + 2, 0xFF00)
        self._assert_both_parsers_reject(bytes(b_tsize_oob), "table body escapes blob")

        # (h) Field offset < 4 (overlaps table soffset!)
        b_field_low = bytearray(valid_blob)
        struct.pack_into("<H", b_field_low, root_vt + 4, 2)
        self._assert_both_parsers_reject(bytes(b_field_low), "root.f0 offset < 4")

        # (i) Field offset escapes tsize WHILE staying inside overall blob!
        b_field_escape = bytearray(valid_blob)
        orig_tsize = struct.unpack_from("<H", valid_blob, root_vt + 2)[0]
        # Shrink tsize to 4 so root.f0 (which sits at offset >= 4) escapes tsize while remaining inside blob
        struct.pack_into("<H", b_field_escape, root_vt + 2, 4)
        self._assert_both_parsers_reject(bytes(b_field_escape), f"root.f0 escapes tsize (orig {orig_tsize} -> 4)")

        # (j) Vector count DoS overflow
        f0_off = struct.unpack_from("<H", valid_blob, root_vt + 4)[0]
        vec_pos = (root + f0_off) + struct.unpack_from("<I", valid_blob, root + f0_off)[0]
        b_dos = bytearray(valid_blob)
        struct.pack_into("<I", b_dos, vec_pos, 0x0FFFFFFF)
        self._assert_both_parsers_reject(bytes(b_dos), "vector count DoS")

        # (k) Duplicate record table offset in vector (record[1] points to record[0])
        b_dup_tbl = bytearray(valid_blob)
        slot0 = vec_pos + 4
        slot1 = vec_pos + 8
        t0 = slot0 + struct.unpack_from("<I", valid_blob, slot0)[0]
        # Make slot1 resolve to t0
        struct.pack_into("<I", b_dup_tbl, slot1, (t0 - slot1) & 0xFFFFFFFF)
        self._assert_both_parsers_reject(bytes(b_dup_tbl), "duplicate record table pointer")

        # (l) Record field (u64 asset_id) escapes record tsize while staying inside blob
        rec0_soff = struct.unpack_from("<i", valid_blob, t0)[0]
        rec0_vt = t0 - rec0_soff
        b_rec_escape = bytearray(valid_blob)
        rec0_aid_off = struct.unpack_from("<H", valid_blob, rec0_vt + 4)[0]
        # Set record tsize to rec0_aid_off + 4 (too short for 8-byte u64 asset_id)
        struct.pack_into("<H", b_rec_escape, rec0_vt + 2, rec0_aid_off + 4)
        self._assert_both_parsers_reject(bytes(b_rec_escape), "record[0].asset_id escapes record tsize")

    # ── 4. Manifest-vs-raw stream validation ──────────────────────────────

    def test_manifest_against_raw_rejects_ordering_id_boundary_and_type_errors(self) -> None:
        ff, raw, _blob = self._make_sample_zone()
        aid1 = 0x0102030405060708
        aid2 = 0x1122334455667788

        # (a) Swapped ordering in manifest (asset IDs no longer align with raw stream)
        swapped_blob = self.codec.build_manifest_blob([
            self.codec.ManifestRecord(aid2, 0x42D2E101, 64, f3_flag=1, f5_val=9),
            self.codec.ManifestRecord(aid1, 0x35C1C6BA, 32, f3_flag=0, f5_val=0),
        ])
        with self.assertRaises(self.writer.BadZone):
            self.writer.validate_manifest_against_raw(raw, swapped_blob)
        res_swap = self.codec.validate_manifest_against_stream(swapped_blob, raw)
        self.assertFalse(res_swap["ok"])

        # (b) Corrupted leading u64 in raw payload
        raw_bad_id = bytearray(raw)
        struct.pack_into("<Q", raw_bad_id, 16, 0xDEADBEEFDEADBEEF)
        good_blob = self.codec.build_manifest_blob([
            self.codec.ManifestRecord(aid1, 0x35C1C6BA, 32),
            self.codec.ManifestRecord(aid2, 0x42D2E101, 64),
        ])
        with self.assertRaises(self.writer.BadZone):
            self.writer.validate_manifest_against_raw(bytes(raw_bad_id), good_blob)
        self.assertFalse(self.codec.validate_manifest_against_stream(good_blob, bytes(raw_bad_id))["ok"])

        # (c) Payload total exceeds raw length
        oversized_blob = self.codec.build_manifest_blob([
            self.codec.ManifestRecord(aid1, 0x35C1C6BA, 32),
            self.codec.ManifestRecord(aid2, 0x42D2E101, len(raw) + 100),
        ])
        with self.assertRaises(self.writer.BadZone):
            self.writer.validate_manifest_against_raw(raw, oversized_blob)
        self.assertFalse(self.codec.validate_manifest_against_stream(oversized_blob, raw)["ok"])

        # (d) Zero type_hash rejected
        zero_type_blob = self.codec.build_manifest_blob([
            self.codec.ManifestRecord(aid1, 0, 32),
            self.codec.ManifestRecord(aid2, 0x42D2E101, 64),
        ])
        with self.assertRaises(self.writer.BadZone):
            self.writer.validate_manifest_against_raw(raw, zero_type_blob)
        self.assertFalse(self.codec.validate_manifest_against_stream(zero_type_blob, raw)["ok"])

        # (e) Unknown type_hash rejected when strict_types / known_type_hashes supplied
        res_unknown = self.codec.validate_manifest_against_stream(
            good_blob, raw, known_type_hashes={0x35C1C6BA}
        )
        self.assertFalse(res_unknown["ok"])
        self.assertTrue(any("unknown type_hash" in e for e in res_unknown["errors"]))

        # (f) Duplicate (asset_id, type_hash) rejected
        raw_dup = b"\xAA" * 16 + (struct.pack("<Q", aid1) + b"\x11" * 24) * 2
        dup_blob = self.codec.build_manifest_blob([
            self.codec.ManifestRecord(aid1, 0x35C1C6BA, 32),
            self.codec.ManifestRecord(aid1, 0x35C1C6BA, 32),
        ])
        with self.assertRaises(self.writer.BadZone):
            self.writer.validate_manifest_against_raw(raw_dup, dup_blob)
        self.assertFalse(self.codec.validate_manifest_against_stream(dup_blob, raw_dup)["ok"])

        # (g) rebuild() itself fails closed when passed a mismatched manifest
        with self.assertRaises(self.writer.BadZone):
            self.writer.rebuild(ff, "zm_bw_bad", raw=raw, blob=swapped_blob)

        # (h) ROOT.f1 mismatch detected by validate_manifest_against_stream
        bad_f1 = bytearray(good_blob)
        root = struct.unpack_from("<I", bad_f1, 0)[0]
        root_vt = root - struct.unpack_from("<i", bad_f1, root)[0]
        f1_off = struct.unpack_from("<H", bad_f1, root_vt + 6)[0]
        if f1_off:
            struct.pack_into("<I", bad_f1, root + f1_off, 99)
            res_f1 = self.codec.validate_manifest_against_stream(bytes(bad_f1), raw)
            self.assertFalse(res_f1["ok"])
            self.assertTrue(any("ROOT.f1" in e for e in res_f1["errors"]))

    # ── 5. Malformed FastFile binary containers ───────────────────────────

    def test_malformed_fastfile_binaries_fail_closed(self) -> None:
        ff, _raw, _blob = self._make_sample_zone()
        p = self.writer.parse(ff)

        # (a) Missing TAFA
        with self.assertRaises(self.writer.BadZone):
            self.writer.parse(b"\x00" * 0x200)

        # (b) Flip a byte inside a compressed block -> block_hashes MUST fail
        bad_blk = bytearray(ff)
        bad_blk[p["blocks"][0][0] + 4] ^= 0xFF
        checks_blk, _ = self.writer.verify(bytes(bad_blk))
        self.assertFalse(checks_blk["block_hashes"])

        # (c) Flip a byte inside the TAFA manifest blob -> manifest_checksum MUST fail
        bad_blob = bytearray(ff)
        blob_pos = ff.find(_blob)
        self.assertGreater(blob_pos, 0)
        bad_blob[blob_pos + 1] ^= 0x55
        checks_blob, _ = self.writer.verify(bytes(bad_blob))
        self.assertFalse(checks_blob["manifest_checksum"])

        # (d) Flip a byte in the trailing TAFA hash -> tafa_hash MUST fail
        bad_tafa = bytearray(ff)
        bad_tafa[p["tafa_trail"] + 8] ^= 0xAA
        checks_tafa, _ = self.writer.verify(bytes(bad_tafa))
        self.assertFalse(checks_tafa["tafa_hash"])

        # (e) Flip a byte in the IWffs100 hashed section (past the ASCII zone name) -> fs_sha MUST fail
        bad_fs = bytearray(ff)
        bad_fs[p["fs_at"] + self.writer.FS_HASHED[0] + 0x50] ^= 0xFF
        checks_fs, _ = self.writer.verify(bytes(bad_fs))
        self.assertFalse(checks_fs["fs_sha"])

    # ── 6. CAST validator P0 regressions ──────────────────────────────────

    def test_cast_validator_regressions(self) -> None:
        src = [{"name": "m0", "positions": [[0, 0, 0], [1, 0, 0], [0, 1, 0]], "indices": [0, 1, 2]}]
        dst_shifted = [{"name": "m0", "positions": [[50, 0, 0], [51, 0, 0], [50, 1, 0]], "indices": [0, 1, 2]}]

        # Non-finite bounds_tolerance (NaN, Inf, -1, True)
        for bad_tol in (float("nan"), float("inf"), -1.0, True):
            res = self.cast.validate_cast_conversion_manifest({
                "units": "inches", "coordinate_axes": "z_up_right_handed", "uv_orientation": "v_down",
                "preserve_vertex_colours": True, "unresolved_material_dependencies": [],
                "bounds_tolerance": bad_tol, "source_meshes": src, "output_meshes": dst_shifted,
            })
            self.assertFalse(res["ok"], f"Accepted bad bounds_tolerance={bad_tol!r}")

        # Flat buffer rejected early without flooding errors
        res_flat = self.cast.recompute_mesh_geometry({"name": "m0", "positions": [0.0] * 600, "indices": [0, 1, 2]})
        self.assertLessEqual(len(res_flat["errors"]), 2)

        # verts == 0 with indices still flags out-of-range and sets faces == 0
        res_zero = self.cast.recompute_mesh_geometry({"name": "m0", "positions": [], "indices": [0, 1, 2]})
        self.assertEqual(res_zero["faces"], 0)
        self.assertTrue(any("out of range" in e for e in res_zero["errors"]))

        # Duplicate mesh names keep totals across all records
        dup_out = src + [{"name": "m0", "positions": [[0, 0, 0], [2, 0, 0], [0, 2, 0]], "indices": [0, 1, 2]}]
        res_dup = self.cast.validate_geometry_recompute(src, dup_out, bounds_tolerance=0.0)
        self.assertFalse(res_dup["ok"])
        self.assertEqual(res_dup["recomputed"]["output"]["verts"], 6)
        self.assertEqual(res_dup["checked_meshes"], 2)


class PatchIntegritySmokeSuite(unittest.TestCase):
    """Always-on verification that the verified patch and applier script are intact."""

    def test_patch_and_applier_exist_and_parse(self) -> None:
        self.assertTrue(PATCH_PATH.exists(), f"Missing patch file: {PATCH_PATH}")
        self.assertTrue(APPLY_SCRIPT.exists(), f"Missing applier script: {APPLY_SCRIPT}")
        ast.parse(APPLY_SCRIPT.read_text(encoding="utf-8"), filename=str(APPLY_SCRIPT))
        patch_text = PATCH_PATH.read_text(encoding="utf-8")
        for target in TARGET_FILES:
            self.assertIn(target, patch_text, f"Patch missing target file {target}")
        self.assertIn("@@ ", patch_text, "Patch contains no unified diff hunks")


def main(argv: List[str] | None = None) -> int:
    global CLI_REPO_DIR
    ap = argparse.ArgumentParser(description="Run Blackwing P0 compiler regression tests.")
    ap.add_argument("--repo-dir", help="Optional path to local C:\\BO7 Kronos repo containing canonical compiler files")
    args, remaining = ap.parse_known_args(argv)
    if args.repo_dir:
        CLI_REPO_DIR = Path(args.repo_dir).resolve()
    suite = unittest.TestSuite([
        unittest.defaultTestLoader.loadTestsFromTestCase(PatchIntegritySmokeSuite),
        unittest.defaultTestLoader.loadTestsFromTestCase(P0CompilerRegressionSuite),
    ])
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    raise SystemExit(main())
