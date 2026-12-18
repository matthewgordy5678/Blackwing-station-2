#pragma once
/* ============================================================================
 * BlackwingOriginalWorldSDK.dll — Safe C-ABI Native Library (v1.0.0)
 *
 * SECURITY BOUNDARY (ENFORCED BY DESIGN):
 *   - NO anti-cheat bypass, NO binary patching, NO process injection,
 *     NO FastFile signature bypass, NO encrypted Ghosts decryption.
 *   - Offline world compilation, 4-tile collision/navmesh serialization,
 *     transparent material validation, Iceman storage safeguards, isolated
 *     custom model/AI/save-identity registry, and a fail-closed adapter for
 *     official documented host SDKs only.
 * ============================================================================ */

#include <stddef.h>
#include <stdint.h>

#if defined(_WIN32)
  #if defined(BW_WORLD_SDK_EXPORTS)
    #define BW_SDK_API __declspec(dllexport)
  #else
    #define BW_SDK_API __declspec(dllimport)
  #endif
#else
  #define BW_SDK_API __attribute__((visibility("default")))
#endif

#ifdef __cplusplus
extern "C" {
#endif

typedef enum BwSdkStatus {
  BW_SDK_OK = 0,
  BW_SDK_ERR_INVALID_ARG = -1,
  BW_SDK_ERR_RULE001_VIOLATION = -2,
  BW_SDK_ERR_COLLISION_CONTRACT = -3,
  BW_SDK_ERR_NAVMESH_CONTRACT = -4,
  BW_SDK_ERR_MATERIAL_CONTRACT = -5,
  BW_SDK_ERR_STORAGE_THRESHOLD = -6,
  BW_SDK_ERR_HOST_SDK_UNCONFIRMED = -7,
  BW_SDK_ERR_BUFFER_TOO_SMALL = -8,
} BwSdkStatus;

typedef struct BwSdkBounds3 {
  float minX, minY, minZ;
  float maxX, maxY, maxZ;
} BwSdkBounds3;

typedef struct BwSdkCollisionTile {
  uint32_t tileIndex;
  uint32_t f3Flag;       /* Must be 1 to prevent 0xc0000005 missing-tile crash */
  BwSdkBounds3 bounds;
} BwSdkCollisionTile;

typedef struct BwSdkMaterialDesc {
  const char* name;
  uint32_t surfaceType;  /* 0=opaque, 1=glass, 2=foliage, 3=water, 4=decal */
  uint32_t depthWrite;   /* glass/water/decal MUST be 0; foliage=1 */
  uint32_t twoSided;
  float alphaCutoff;     /* foliage alpha_test requires (0.05..0.95) */
} BwSdkMaterialDesc;

typedef struct BwSdkWorldCompileInput {
  const char* mapId;                  /* Must start with "bw_" (Rule 001) */
  uint32_t requiresStockHostMap;      /* Must be 0 for independent original worlds */
  uint32_t modifiesStockBo7Files;     /* Must be 0 (Rule 001) */
  uint32_t triangleCount;
  uint32_t vertexCount;
  BwSdkBounds3 worldBounds;
  const BwSdkCollisionTile* tiles;
  uint32_t tileCount;                 /* Must be >= 4 */
  uint32_t navTileBuffers;            /* Must be >= 1 */
  uint32_t navWalkablePolys;          /* Must be >= 16 */
  uint32_t navOrphanIslands;          /* Must be 0 */
  const BwSdkMaterialDesc* materials;
  uint32_t materialCount;             /* Must be >= 1 */
} BwSdkWorldCompileInput;

typedef struct BwSdkCompileReceipt {
  int32_t statusCode;
  uint32_t streamingCellCount;
  uint32_t serializedCollisionBytes;
  uint32_t serializedNavBytes;
  uint64_t deterministicChecksum64;
  char diagnostic[256];
} BwSdkCompileReceipt;

typedef struct BwSdkStorageAuditInput {
  uint64_t diskFreeMb;
  uint64_t minRequiredFreeMb;
  uint64_t expiredCacheMb;
  uint32_t applyArchiveMode;          /* 0 = read-only preview (default safe mode) */
} BwSdkStorageAuditInput;

typedef struct BwSdkStorageAuditResult {
  int32_t statusCode;
  uint32_t previewOnly;
  uint32_t meetsFreeSpaceTarget;
  uint64_t reclaimableMb;
  char recommendation[256];
} BwSdkStorageAuditResult;

/* Official documented host SDK callback table (populated ONLY by a supported
 * engine host such as Godot GDExtension or a future documented Kronos SDK).
 * Passing NULL keeps native host dispatch safely disabled. */
typedef struct BwDocumentedHostSdkV1 {
  uint32_t structSize;
  const char* hostName;
  int (*registerMapFn)(const char* mapId, const char* packagePathUtf8);
  int (*loadMapFn)(const char* mapId);
  int (*unloadMapFn)(const char* mapId);
} BwDocumentedHostSdkV1;

BW_SDK_API const char* BwSdk_GetVersion(void);
BW_SDK_API int32_t BwSdk_IsNativeBo7BypassEnabled(void); /* Always returns 0 */
BW_SDK_API BwSdkCompileReceipt BwSdk_CompileAndValidateWorld(const BwSdkWorldCompileInput* input);
BW_SDK_API BwSdkStorageAuditResult BwSdk_AuditCompilerStorage(const BwSdkStorageAuditInput* input);
BW_SDK_API int32_t BwSdk_CreateIndependentSaveIdentity(const char* mapId, char* outIdentityBuf, size_t outBufLen);
BW_SDK_API int32_t BwSdk_RegisterCustomModel(const char* modelId, uint32_t triangleCount, uint32_t lodCount);
BW_SDK_API int32_t BwSdk_RegisterEnemyArchetype(const char* enemyId, uint32_t maxHealth, float moveSpeed);
BW_SDK_API int32_t BwSdk_BindDocumentedHostSdk(const BwDocumentedHostSdkV1* hostSdk);
BW_SDK_API int32_t BwSdk_RequestHostMapLoad(const char* mapId);
BW_SDK_API void BwSdk_ResetRegistriesForTests(void);

#ifdef __cplusplus
}
#endif
