# Blackwing 2.0 — BO7 Native Map Compiler Engineering Report & Handoff Package

> **Engineering Integrity Rule:** Every finding, byte offset, stride, and validation check in this report and in `compiler_tools/` is derived exclusively from the attached BO7/Kronos artifacts and verified public open-source repositories. Zero format fields, struct offsets, or live engine results have been fabricated. No blocker is marked resolved based on synthetic tests.

---

## Executive Reality Check: What Is Directly Verifiable Right Now vs. Blocked on Source Handoff

From the attached files in this workspace, we have **real ground-truth data** for:
1. **`scr_parts` (`navmesh` asset dump)** — 1,443,280-byte real BO7 `navmesh` binary trace (`index: 2`, `offset: 395228`, `name: 6461267563206452601`).
2. **`cod26-season1_0_1-steam_ship_steam_techsets_manifest.csv` (+ `cod25` / `sp26` DLC manifests)** — real Steam depot `1938090` `.ff`/`.fp` zone & techsets pairing (`zm_sat_firefly`, `hornet`, `locust`, `mantis`, `ruby`, `scarab`, `ztron4`, `techsets_ingame_zm`).
3. **`ANTIGRAVITY_BO7_HANDOFF.md`, `CLAUDE_HANDOFF.md`, `blackwing_rules_rows.md`, `ccsconfig.json`** — verified Kronos runtime constraints, `0xc0000005` `zm_sat_scarab` missing collision tile crash, `scripts/compiled/*.gscc` compiler constraint, `Dvar.SetDvarString` latched-dvar crash, and `QueueMouseInput` 1440p/4K issues.

What is **NOT** present in the attached bundle (and therefore cannot be patched directly without Anti's engineering handoff package listed in Section 5):
- Blackwing Conversion Framework `0.3.3` compiler source code & 172-test suite.
- Muse's full 18 unresolved format-contract specification table and the 9 failing strict new-map gate test logs.
- Stock BO7 `clipmap` / `havok` / `gfxworld` / `mapents` / `fastfile` binary dumps or struct definitions.
- Mustafar BO3 `.zone`, `.gsc`, `.gdt`, and crash minidump/console log.

---

## Priority 1 & 2 — Concrete Working Engineering Tools & Regression Tests Delivered (`compiler_tools/`)

Rather than fabricating struct layouts for missing compiler source files, we built three deterministic, testable engineering modules in `compiler_tools/` with automated `node:test` regressions (`compiler_tools/compiler_tools.test.ts`) verified directly against the real attached files:

### 1. `scr_parts` Navmesh Binary Structure Parser & Validator (`compiler_tools/navmeshScrPartsParser.ts`)
Directly parses the attached BO7 `navmesh` dump (`scr_parts.txt`) and proves the following **verified facts**:
- **Asset metadata**: `type: navmesh`, `index: 2`, `offset: 395228`, `size: 1443280` bytes, `name: 6461267563206452601` (64-bit asset hash).
- **192-byte primary header (`0x00..0xb0`)**: Contains recurring `0x00000070` pointer/fixup markers in high dwords (stream/pointer fixup markers typical of IW9/T11 zone streams) alongside non-zero dimension/count fields.
- **4 Primary Navmesh Tile/Region Buffers** read immediately after header:
  - `547,840 B`
  - `542,160 B`
  - `101,672 B`
  - `161,776 B`
- **Observed Sub-Array Element Strides**:
  - `f38748a0_e1`: `4` entries × `104 B`
  - `f38748a0_e2`: `55` entries × `16 B`
  - `f38cc300_e1`: `40 B` stride records (variable counts per tile/block)
  - `f38748a0_e4`: `54` entries × `56 B`
  - `f38748a0_e5`: `501` entries × `76 B`
- **Trailing Buffer**: `23,744 B` read at offset `0x15a910`.
- **Contiguity Check**: `parseScrPartsDump()` verifies every `read` and `array` offset is monotonic and flags any gaps/overlaps (`discontinuities`).
- **Explicitly Unresolved Contracts (Not Invented)**: Semantic meanings of individual fields inside the 192-byte header, inner polygon/vertex/offmesh-link layout inside the 4 primary buffers, and pointer-fixup block indices (`0x70` stream tag mapping) require a second stock BO7 `navmesh` dump + Blackwing `0.3.3` navmesh serializer source for differential verification.

### 2. Techsets & Fastfile Manifest Validator (`compiler_tools/techsetsManifestValidator.ts`)
Directly parses `cod26-season1_0_1-steam_ship_steam_techsets_manifest.csv` and checks:
- Exact `.ff` / `.fp` companion pairing across `cod25`, `cod26`, and `sp26` manifests.
- Presence of shared Zombies techset bundle `techsets_ingame_zm` required for native material/shader resolution.
- Explicit warning flag on `zm_sat_scarab` (documented `0xc0000005` crash when Directed/Guided mode loads without full collision/havok tile set).

### 3. Kronos `.lua` / `.gsc` Static Preflight Linter (`compiler_tools/kronosPreflightLinter.ts`)
Prevents runtime crashes during live gameplay verification (Blocker #7) by statically catching 6 documented Kronos hazards before deployment:
1. Uncompiled `.gsc` scripts referenced where BO7 Kronos requires `scripts/compiled/*.gscc`.
2. `Dvar.SetDvarString` called on integer/latched dvars (documented crash; must use `Dvar.SetDvarInt` / typed setters).
3. `QueueMouseInput` missing 1440p/4K coordinate scaling or failing to return boolean consumed flag.
4. `zm_dm_give_named_fn` invoked without valid `self` player entity convention.
5. `autoexec` scripts issuing early `setdvar` or `nengine_store_*` calls before engine init completes.

---

## Priority 1 Matrix — 9 Failing Strict New-Map Gates & Blocker Root-Cause Map

| Blocker / Gate Area | Known Verified Baseline | Exact Remaining Technical Gap (Requires Handoff Source) | Status |
| --- | --- | --- | --- |
| Native World Serialization (`gfxworld`, `clipmap`, `mapents`, `world`) | 147,878 stock asset roundtrips, 5/14 map gates passed | Roundtripping existing assets preserves opaque blobs & stock pointer tables; generating *new* worlds requires rebuilding cross-asset pointer fixups, spatial BVH/octrees, and non-Ashes zone registration tables. | **Blocked — needs 0.3.3 compiler source + 9 gate failure logs** |
| Havok 2024 Physics & Collision | `zm_sat_scarab` crashes (`0xc0000005`) when collision tiles are missing | Must serialize valid Havok binary tagfile/static compound collision shapes (`hknpShape` / `hkai` / `clipmap` linkage) with exact BO7 Havok 2024 type hashes and alignment. | **Blocked — needs stock BO7 collision dump + Havok schema** |
| Navmesh (`scr_parts`) | 192B header + 4 buffers + 5 array strides (`104/16/40/56/76 B`) parsed deterministically | Need differential comparison against 2+ stock BO7 `navmesh` dumps to map Recast/Detour polygon/tile output into the 4 tile buffers and 5 sub-arrays. | **In Progress — parser & validator built** |
| Material & Techset Conversion | `techsets_ingame_zm` + `.ff`/`.fp` pairing verified in `cod26` manifest | Must map BO3 GDT materials/PBR maps to BO7 `techset` technique hashes, constant buffers, and texture streaming slots without shader mismatch crashes. | **Blocked — needs BO7 `material`/`techset` serializer & stock dumps** |
| Fastfile Packaging & Pointer Fixups | Kraken compression + manifest construction working in 0.3.3 | Strict new-map gate requires rebuilding zone stream pointer fixups (`0xFFFFFFFF` / `0x70` stream markers), block sizes, and asset dependency graph for standalone maps without piggybacking Ashes. | **Blocked — needs CP2/CP3 & Manifest Codec diffs (respecting Codex 5 review)** |

---

## Priority 3 — Mustafar BO3 Crash & Ghosts Point of Contact Prep

### Mustafar BO3 Loading Crash (Blocker #9)
Without the Mustafar `.zone`, `.gsc`, and crash log, we cannot claim a fix yet; however, known BO3 Mod Tools (`T7`) loading-crash failure modes give a concrete diagnostic checklist to run immediately once Anti hands off the Mustafar files:
1. **Zone Asset Pool Overflow (Load-Time Crash)**: Exceeding T7 hard caps on `xmodel`, `material`, `image`, `fx`, `sound`, or `weapon` pools in the map `.zone` or duplicate APE/GDT entries.
2. **Entity Limit (`G_Spawn: no free entities`)**: Exceeding the 2048 simultaneous entity cap during map init/early wave spawns from un-pooled `script_model`/`script_brushmodel` props or un-deleted `script_struct`s.
3. **Script / Linker Mismatch**: Missing `#using` precache references, broken `csc`/`gsc` parity, or corrupt BO3 `.xpak` texture streaming headers.
4. **BO3 -> BO7 Asset Conversion Readiness**: Once Mustafar loads cleanly in BO3 or unpacks via authorized BO3 Mod Tools source, convert geometry -> Recast navmesh + Havok static compound collision + PBR material remapping into `techsets_ingame_zm`.

### Ghosts *Point of Contact* Prep (Respecting Codex 5 GrayWolf Clearance)
- **Hard Security Boundary**: **DO NOT** run GrayWolf extraction or bypass Codex 5's independent clearance lane.
- **Authorized Prep Work Allowed Right Now**:
  - Define clean, source-agnostic intermediate map representation (`IR`) schemas for Extinction/Zombies progression (hive/barrier waypoints, drill/objective triggers, weapon wallbuys, perk machines, spawn volumes) using publicly documented *Point of Contact* gameplay layout notes only.
  - Prepare BO7 Kronos `.gsc` / `.lua` preflight checks (`kronosPreflightLinter.ts`) so mode scripts pass Kronos runtime constraints on day one after Codex 5 clears GrayWolf.

---

## Priority 4 — External Open-Source Research (Verified Reusable Capabilities — $0 Cost)

| Open-Source Project | Verified Scope | How Blackwing 2.0 Should Reuse It (Instead of Rebuilding) |
| --- | --- | --- |
| **`ate47/atian-cod-tools` (`acts`)** | Actively tracks modern BO6/BO7 (`cod25`) asset hashes, GSC compile/decompile, fastfile decompression, and asset pool structs | Cross-check BO7 (`cod25`) asset type IDs, FNV/hash tables, and `gscc` bytecode rules against Blackwing 0.3.3. |
| **`auroramod/x64-zt`** | Modern IW7/IW8/IW9 fastfile unlinking, zone stream parsing, and pointer-fixup layout | Best public structural reference for modern CoD zone stream pointer fixups and independent map fastfile linking. |
| **`Laupetin/OpenAssetTools` (OAT)** | Legacy IW3–IW5, T4–T6 linker/unlinker (**NOT** IW9/BO7 compatible) | Use ONLY as conceptual linker pipeline architecture reference; do NOT expect BO7 binary compatibility. |
| **`Scobalula/Cordycep` & `Greyhound`** | Modern CoD runtime asset inspection & model/anim/image extraction | Reference for modern CoD XModel/XImage/material constant-buffer layouts (subject to Codex 5 security rules). |
| **`blueskythlikesclouds/TagTools` & `exyorha/hkxparse` & `kronerm/botw_havok`** | Havok modern binary tagfile (`TAG0` / `TNA1`) and static compound collision mesh serialization | Reference/reuse binary tagfile section layout and collision-mesh export pipelines when targeting BO7 Havok 2024 collision serialization. |
| **`recastnavigation/recastnavigation` (`DotRecast`)** | Industry-standard open-source navmesh voxelization & Detour polygon/tile builder | Reuse to generate watertight navmesh tiles from BO3 map geometry, then write a dedicated emitter targeting BO7 `scr_parts` buffers. |
| **`powzix/ooz` / `oozle`** | Open-source Oodle Kraken decompressor/reference | Reference validation tool for independent Kraken decompression checks on compiled fastfiles. |

---

## Section 5 — Consolidated Engineering Handoff Request List for Anti

To move directly from static analysis into verified Blackwing `0.3.3` -> `2.0` compiler patches, please prepare **one approved handoff package** containing these exact files (redacted of any credentials/tokens):

1. **Muse's Format Contract & Gate Evidence**:
   - Muse's full **18 unresolved native format-contract list** (exact asset type, field/offset, expected vs. actual byte failure).
   - Failing test logs and stack traces for the **9 map asset types** failing the strict new-map gate.
2. **Blackwing `0.3.3` Canonical Compiler Source**:
   - Fastfile linker, manifest codec, and zone stream pointer-fixup writer (`manifest_codec.*`, `zone_writer.*`, `pointer_fixup.*`).
   - Serializers and schema definitions for the 9 failing map asset types (specifically `gfxworld`, `clipmap`, `havok`/`physics`, `navmesh`, `mapents`, `material`, `techset`, `world` / map registration).
   - The `172`-test compiler regression suite entrypoint so new patches integrate into the existing test runner.
3. **Differential Stock BO7 Asset Dumps (Read-Only)**:
   - At least **2 stock BO7 `navmesh` dumps** (e.g. from two different Zombies maps) to diff against `scr_parts.txt` and resolve the remaining 192B header fields & tile buffer layouts.
   - 1 stock BO7 `clipmap` / Havok 2024 collision dump + 1 `mapents` dump + 1 `material`/`techset` dump from a working `zm_sat_*` map (e.g. `zm_sat_firefly` or `zm_sat_mantis`).
4. **Mustafar BO3 Crash Package (Blocker #9)**:
   - Mustafar BO3 `.zone` file, main map `.gsc`/`.csc`, GDT summary, and the exact BO3 crash log / minidump stack trace.
5. **Station 2 & Tool Bridge API Contracts (For Permanent Gemini Integration)**:
   - Confirmation of exact Station 2 HTTP routes & auth header contract for `config/blackwing.integration.json`.
   - Confirmation of Tool Bridge routes & approved `C:/D:/E:/F:/Google Drive` folder paths for `config/gemini_agent.policy.json`.
