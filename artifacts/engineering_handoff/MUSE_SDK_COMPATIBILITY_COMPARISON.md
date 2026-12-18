# Blackwing SDK Compatibility & De-Duplication Matrix
## Muse Standalone SDK (Godot 4.3+) vs. BlackwingOriginalWorldSDK (C++20 C-ABI) vs. Kronos BO7 SDK

**Purpose:** Prevent duplicate implementations across Muse's game runtime, Blackwing's offline C++20 compiler/validator library, and future documented BO7 Kronos SDK integration.

## Ownership Boundaries (Zero Overlap)

| Capability | Muse Standalone SDK (Godot 4.3+) | BlackwingOriginalWorldSDK (C++20 C-ABI) | Kronos BO7 SDK (`IKronosMapRegistryV1`) | De-Duplication Rule |
| --- | --- | --- | --- | --- |
| **Scene & Gameplay Runtime** (weapons, Extinction waves, cryptid AI, HUD, main menu) | **OWNER** (GDScript/Godot 4.3+ M9/M10) | Not implemented (intentionally omitted) | Hosted GSC / future documented BO7 runtime | Never duplicate gameplay or scene-tree logic inside the C++20 SDK. |
| **Standalone Original Map Loading** (`ProjectSettings.load_resource_pack`, transitions, player persistence) | **OWNER** (Muse World Registry + Godot ResourceLoader) | Provides fail-closed `BwDocumentedHostSdkV1` adapter bridge only | **DISABLED** until `Kronos_RegisterCustomMapV1` / `Kronos_LoadRegisteredMapV1` exist | Muse remains the sole active standalone map loader; C++20 SDK never replaces Godot's loader. |
| **Offline 5-Domain Map Package Validation** (geometry, 4-tile collision `f3=1`, NavMesh, transparent materials, Rule 001 deps) | Consumes validation receipts / JSON contract | **OWNER** (`BwSdk_CompileAndValidateWorld`) | Consumes validated SHA-256 package manifest | Single shared validation contract (`BW-NATIVE-WORLD/1` + `BwSdkWorldCompileInput`) used by both Muse & BO7 candidate maps. |
| **Collision & NavMesh Offline Serialization** | Exports Recast/Godot mesh inputs | **OWNER** (4-tile `f3=1` collision + NavMesh buffer checks) | Must mount serialized collision/navmesh via documented API | Shared C-ABI struct layout prevents separate BO7 vs. standalone collision validators. |
| **Transparent Material Matrix** (glass, foliage, water, decals) | Renders materials in Godot for visual capture | **OWNER** (enforces `depthWrite=0`, `alphaCutoff`, `BC5_RG` packing offline) | Visual verification pending live BO7 runtime | Material rules live in one validator; visual screenshots come from live RTX 3060 runs. |
| **Iceman Compiler Storage Safeguards** | None | **OWNER** (`BwSdk_AuditCompilerStorage` + PowerShell SHA-256 rollback script) | None | Single storage guard across all map builds. |
| **Isolated Model / Enemy / Save-Identity Naming** (`bw_*`, `saves/bw_isolated/<mapId>/`) | Consumes `bw_*` namespace & save-path contract | **OWNER** (`BwSdk_CreateIndependentSaveIdentity`, `BwSdk_RegisterCustomModel`, `BwSdk_RegisterEnemyArchetype`) | Requires documented BO7 save-identity API | Prevents stock BO7 profile/save collisions (Rule 001). |
| **Security Red Lines** (anti-cheat, binary integrity, FastFile signatures, encrypted Ghosts containers) | Untouched | **STRICTLY REFUSED** (`BwSdk_IsNativeBo7BypassEnabled() == 0`) | Must use documented Kronos interfaces only | Zero bypass code anywhere in the repository. |

## Integration Flow (Zero Duplication)
1. **Muse builds M9/M10** in Godot 4.3+ and exports map package manifests.
2. **`BlackwingOriginalWorldSDK`** validates geometry, 4-tile collision, NavMesh, transparent materials, and storage budgets offline and emits deterministic SHA-256 receipts.
3. **Station 2 Hub** records real compiler logs, SHA-256 hashes, and measured RTX 3060 PresentMon telemetry—keeping Standalone Verification, Hosted BO7 Loading, and Independent Native BO7 Loading (disabled) strictly separated.
4. **Kronos Maintainers** receive `Blackwing_Kronos_Developer_Request_Blocker1.zip` (`IKronosMapRegistryV1` + minimal validated map `bw_minimal_original_test_01`) so BO7 native support is added only through an official, documented interface.
