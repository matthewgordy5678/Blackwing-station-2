# Blackwing Station 2 — DeepSeek / Codex / Muse Coordination & Handoff

## Rule 001 & Honesty Status
- **Rule 001**: Active (zero stock `.ff`/`.fp`/`.exe`/`.dll` edits).
- **Additional Spend**: `$0`.
- **Target GPU / FPS**: NVIDIA RTX 3060 12GB — 60+ FPS analytical floor, 90–120+ FPS analytical headroom (offline budget only; **no fabricated live gameplay FPS claims**).
- **Unverified Native Retail BO7 Contracts** (`UNVERIFIED_CONTRACT`, explicitly gated in code):
  1. Decrypted stock BO7 `xmodel`, `gfxworld`, and `material` XAsset type hashes and binary header layouts.
  2. Decrypted stock BO7 `clipmap` / Havok 2024 `hknpShape` type hashes and collision-tile lookup struct.
  3. Exact retail BO7 `XFileBlock` stream-block index ordering (`TEMP`/`VIRTUAL`/`PHYSICAL`/`RUNTIME`) for pointer relocations.
  4. Retail BO7 Zombies script VM bytecode format (Phase 9 emits Gameplay IR + BO3 incompatibility diagnostics only).

---

## 1. DeepSeek — Non-Conflicting Manifest Integration Boundaries
To avoid merge conflicts with `compiler_tools/patches/blackwing_verified_fixes.patch`, DeepSeek should treat the following line ranges in canonical files as **owned by this P0 patch**:

| Canonical File | Owned Patch Hunks (Original Line Ranges) | What Was Added |
|---|---|---|
| `tools/re/bo7_ff_writer.py` | `@@ -141,26 +141,120 @@` | Complete FlatBuffers `table_meta` (`vsize`, `tsize`) + `field_pos` (`4 <= off`, `off + width <= tsize`) + duplicate table rejection in `manifest_records()`, plus `validate_manifest_against_raw(raw, blob, strict_types=False)`. |
| `tools/re/bo7_ff_writer.py` | `@@ -374,7 +468,8 @@` | Allow changed-size rebuilt manifest blobs when `TAFA_BLOB` entry is present. |
| `tools/re/bo7_ff_writer.py` | `@@ -429,16 +524,19 @@` | `rebuild(..., blob=None, strict_types=False)` calls `validate_manifest_against_raw()` before writing. |
| `tools/re/bo7_ff_writer.py` | `@@ -456,6 +554,8 @@` and `@@ -499,17 +599,34 @@` | `--manifest` & `--force` flags; verify-before-replace (`verify(nb)` -> temp file -> `fsync()` -> `verify(staged_bytes)` -> `os.replace()`), preserving existing known-good `--out` on any failure. |
| `staged/native_compiler_rev80_1214/bw_bo7_manifest_codec.py` | `@@ -33,39 +33,93 @@`, `@@ -76,6 +130,70 @@`, `@@ -85,9 +203,20 @@` | Complete FlatBuffers table-boundary checks in `parse_manifest_full()`, new `validate_manifest_against_stream()`, strict integer bounds in `build_manifest_blob()`. |
| `staged/native_compiler_rev80_1214/bw_cast_contract_validator.py` | `@@ -67,30 +67,30 @@`, `@@ -118,27 +118,34 @@`, `@@ -186,8 +193,8 @@` | Flat-buffer early check, `verts == 0` index guard, duplicate mesh totals preservation, `math.isfinite()` on `bounds_tolerance`. |

**Safe extension points for DeepSeek**:
- Add new manifest asset builders or stock type-hash tables at the bottom of `bw_bo7_manifest_codec.py` (after `build_manifest_blob`) or in a sibling module importing `validate_manifest_against_stream`.

---

## 2. Codex — Executable Commands to Run
Run these exact commands from the repo root (or pass `--repo-dir "C:\BO7 Kronos"` on Windows PC):

```bash
# 1. P0 unified patch dry-run, strict apply, atomic verify-before-replace,
#    FlatBuffers table-boundary, manifest-vs-raw, malformed FastFile, and CAST tests
python3 compiler_tools/tests/test_bo7_p0_compiler_regressions.py

# On Windows PC against live C:\BO7 Kronos canonical files:
py -3 compiler_tools/tests/test_bo7_p0_compiler_regressions.py --repo-dir "C:\BO7 Kronos"

# 2. P1 compiler core + Phases 6-12 executable regression suite
python3 compiler_tools/tests/test_bo7_p1_and_phases_6_12.py

# 3. Node/TypeScript patch-review gate + integration package tests
npm test
```

---

## 3. Muse — Independent Verification Checklist
1. Confirm `scripts/apply_blackwing_verified_fixes.py --dry-run` exits `0` with **zero fuzz** against untouched canonical files.
2. Confirm `test_repack_preserves_known_good_output_on_verify_failure` passes BOTH pre-write and post-write failure paths with existing `--out` bytes untouched and zero leftover `*.tmp` files.
3. Confirm BOTH `bo7_ff_writer.manifest_records()` and `bw_bo7_manifest_codec.parse_manifest_full()` reject every malformed FlatBuffers case (especially field offset `< 4` and field escaping `tsize` while remaining inside the blob).
4. Confirm `validate_manifest_against_raw()` and `validate_manifest_against_stream()` reject swapped ordering, corrupted leading `u64`, boundary overflow, zero/unknown `type_hash`, duplicates, and `ROOT.f1` mismatch.
5. Confirm every unverified retail BO7 binary struct reports `UNVERIFIED_CONTRACT` and Phase 6 explicitly reports `OFFLINE_ANALYTICAL_BUDGET_NOT_LIVE_GAMEPLAY`.
