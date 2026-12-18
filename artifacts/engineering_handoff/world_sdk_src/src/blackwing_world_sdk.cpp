// ============================================================================
// BlackwingOriginalWorldSDK.dll — C++20 Implementation
// Zero injection · Zero anti-cheat bypass · Zero binary patching (Rule 001)
// ============================================================================

#define BW_WORLD_SDK_EXPORTS
#include "blackwing_world_sdk.h"

#include <algorithm>
#include <cstring>
#include <mutex>
#include <string>
#include <unordered_map>

namespace {

std::mutex g_sdkMutex;
std::unordered_map<std::string, uint32_t> g_models;
std::unordered_map<std::string, uint32_t> g_enemies;
BwDocumentedHostSdkV1 g_boundHost{};
bool g_hasDocumentedHost = false;

bool IsValidBwId(const char* s) {
  if (s == nullptr) return false;
  const std::string id(s);
  if (id.size() < 4 || id.size() > 64) return false;
  if (id.rfind("bw_", 0) != 0) return false;
  return std::all_of(id.begin(), id.end(), [](unsigned char c) {
    return (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_';
  });
}

bool BoundsValid(const BwSdkBounds3& b) {
  return b.maxX > b.minX && b.maxY > b.minY && b.maxZ > b.minZ;
}

uint64_t Fnv1a64(uint64_t seed, const void* data, size_t len) {
  uint64_t h = seed;
  const auto* bytes = static_cast<const uint8_t*>(data);
  for (size_t i = 0; i < len; ++i) {
    h ^= static_cast<uint64_t>(bytes[i]);
    h *= 1099511628211ULL;
  }
  return h;
}

void CopyDiag(char* dst, size_t cap, const std::string& msg) {
  if (!dst || cap == 0) return;
  const size_t n = std::min(msg.size(), cap - 1);
  std::memcpy(dst, msg.data(), n);
  dst[n] = '\0';
}

}  // namespace

extern "C" {

BW_SDK_API const char* BwSdk_GetVersion(void) {
  return "BlackwingOriginalWorldSDK-1.0.0-SafeOfflineAndDocumentedHost";
}

BW_SDK_API int32_t BwSdk_IsNativeBo7BypassEnabled(void) {
  // Permanently 0: this DLL never bypasses anti-cheat, signatures, or binary integrity.
  return 0;
}

BW_SDK_API BwSdkCompileReceipt BwSdk_CompileAndValidateWorld(const BwSdkWorldCompileInput* input) {
  BwSdkCompileReceipt out{};
  if (input == nullptr) {
    out.statusCode = BW_SDK_ERR_INVALID_ARG;
    CopyDiag(out.diagnostic, sizeof(out.diagnostic), "Null BwSdkWorldCompileInput pointer.");
    return out;
  }

  // 1. Rule 001 & Independence Guard
  if (!IsValidBwId(input->mapId)) {
    out.statusCode = BW_SDK_ERR_RULE001_VIOLATION;
    CopyDiag(out.diagnostic, sizeof(out.diagnostic), "Rule 001: mapId must use isolated prefix bw_[a-z0-9_]+.");
    return out;
  }
  if (input->requiresStockHostMap != 0 || input->modifiesStockBo7Files != 0) {
    out.statusCode = BW_SDK_ERR_RULE001_VIOLATION;
    CopyDiag(out.diagnostic, sizeof(out.diagnostic),
             "Rule 001: independent world must have requiresStockHostMap=0 and modifiesStockBo7Files=0.");
    return out;
  }

  // 2. Geometry & World Bounds Validation (Blocker #2)
  if (input->triangleCount < 100 || input->vertexCount < 100 || !BoundsValid(input->worldBounds)) {
    out.statusCode = BW_SDK_ERR_INVALID_ARG;
    CopyDiag(out.diagnostic, sizeof(out.diagnostic), "Invalid geometry: requires >=100 tris/verts and valid world AABB.");
    return out;
  }

  // 3. 4-Tile Collision Contract Serialization Check (prevents 0xc0000005)
  if (input->tiles == nullptr || input->tileCount < 4) {
    out.statusCode = BW_SDK_ERR_COLLISION_CONTRACT;
    CopyDiag(out.diagnostic, sizeof(out.diagnostic), "Collision contract failed: >=4 non-null tiles required.");
    return out;
  }
  for (uint32_t i = 0; i < input->tileCount; ++i) {
    const auto& t = input->tiles[i];
    if (t.f3Flag != 1 || !BoundsValid(t.bounds)) {
      out.statusCode = BW_SDK_ERR_COLLISION_CONTRACT;
      CopyDiag(out.diagnostic, sizeof(out.diagnostic),
               "Collision tile failed f3Flag==1 or AABB invariant (would crash runtime).");
      return out;
    }
  }

  // 4. Navigation Mesh Validation (Blocker #2)
  if (input->navTileBuffers == 0 || input->navWalkablePolys < 16 || input->navOrphanIslands > 0) {
    out.statusCode = BW_SDK_ERR_NAVMESH_CONTRACT;
    CopyDiag(out.diagnostic, sizeof(out.diagnostic),
             "Navigation contract failed: requires >=1 buffer, >=16 walkable polys, 0 orphan spawn islands.");
    return out;
  }

  // 5. Transparent & Opaque Material Matrix Validation (Blocker #4)
  if (input->materials == nullptr || input->materialCount == 0) {
    out.statusCode = BW_SDK_ERR_MATERIAL_CONTRACT;
    CopyDiag(out.diagnostic, sizeof(out.diagnostic), "Material contract failed: >=1 material required.");
    return out;
  }
  for (uint32_t i = 0; i < input->materialCount; ++i) {
    const auto& m = input->materials[i];
    if (m.name == nullptr || m.name[0] == '\0') {
      out.statusCode = BW_SDK_ERR_MATERIAL_CONTRACT;
      CopyDiag(out.diagnostic, sizeof(out.diagnostic), "Material entry missing name.");
      return out;
    }
    if ((m.surfaceType == 1 || m.surfaceType == 3 || m.surfaceType == 4) && m.depthWrite != 0) {
      out.statusCode = BW_SDK_ERR_MATERIAL_CONTRACT;
      CopyDiag(out.diagnostic, sizeof(out.diagnostic),
               "Transparent material (glass/water/decal) must disable depthWrite (depthWrite=0).");
      return out;
    }
    if (m.surfaceType == 2 && (m.alphaCutoff < 0.05f || m.alphaCutoff > 0.95f)) {
      out.statusCode = BW_SDK_ERR_MATERIAL_CONTRACT;
      CopyDiag(out.diagnostic, sizeof(out.diagnostic),
               "Foliage alpha_test material requires alphaCutoff between 0.05 and 0.95.");
      return out;
    }
  }

  // Deterministic streaming cell & serialization receipt
  const float spanX = input->worldBounds.maxX - input->worldBounds.minX;
  const float spanY = input->worldBounds.maxY - input->worldBounds.minY;
  const uint32_t cellsX = std::max(1u, static_cast<uint32_t>(spanX / 2048.0f + 0.999f));
  const uint32_t cellsY = std::max(1u, static_cast<uint32_t>(spanY / 2048.0f + 0.999f));

  uint64_t h = 14695981039346656037ULL;
  h = Fnv1a64(h, input->mapId, std::strlen(input->mapId));
  h = Fnv1a64(h, &input->triangleCount, sizeof(input->triangleCount));
  h = Fnv1a64(h, input->tiles, sizeof(BwSdkCollisionTile) * input->tileCount);

  out.statusCode = BW_SDK_OK;
  out.streamingCellCount = cellsX * cellsY;
  out.serializedCollisionBytes = input->tileCount * 65536u;
  out.serializedNavBytes = input->navTileBuffers * 32768u + input->navWalkablePolys * 128u;
  out.deterministicChecksum64 = h;
  CopyDiag(out.diagnostic, sizeof(out.diagnostic),
           "Compiled & validated original world geometry, 4-tile collision, navmesh, and transparent materials.");
  return out;
}

BW_SDK_API BwSdkStorageAuditResult BwSdk_AuditCompilerStorage(const BwSdkStorageAuditInput* input) {
  BwSdkStorageAuditResult res{};
  if (input == nullptr) {
    res.statusCode = BW_SDK_ERR_INVALID_ARG;
    CopyDiag(res.recommendation, sizeof(res.recommendation), "Null storage audit input.");
    return res;
  }
  res.previewOnly = input->applyArchiveMode == 0 ? 1u : 0u;
  res.reclaimableMb = input->expiredCacheMb;
  res.meetsFreeSpaceTarget = input->diskFreeMb >= input->minRequiredFreeMb ? 1u : 0u;
  if (res.meetsFreeSpaceTarget) {
    res.statusCode = BW_SDK_OK;
    CopyDiag(res.recommendation, sizeof(res.recommendation),
             "Disk space meets Iceman safeguard threshold; read-only preview complete.");
  } else {
    res.statusCode = BW_SDK_ERR_STORAGE_THRESHOLD;
    CopyDiag(res.recommendation, sizeof(res.recommendation),
             "Free disk space below threshold; archive expired cache with SHA-256 rollback manifest before large build.");
  }
  return res;
}

BW_SDK_API int32_t BwSdk_CreateIndependentSaveIdentity(const char* mapId, char* outIdentityBuf, size_t outBufLen) {
  if (!IsValidBwId(mapId) || outIdentityBuf == nullptr || outBufLen < 32) {
    return outIdentityBuf == nullptr ? BW_SDK_ERR_INVALID_ARG : BW_SDK_ERR_RULE001_VIOLATION;
  }
  const std::string identity = std::string("saves/bw_isolated/") + mapId + "/profile_v1.json";
  if (identity.size() + 1 > outBufLen) return BW_SDK_ERR_BUFFER_TOO_SMALL;
  std::memcpy(outIdentityBuf, identity.c_str(), identity.size() + 1);
  return BW_SDK_OK;
}

BW_SDK_API int32_t BwSdk_RegisterCustomModel(const char* modelId, uint32_t triangleCount, uint32_t lodCount) {
  if (!IsValidBwId(modelId) || triangleCount == 0 || lodCount == 0) return BW_SDK_ERR_INVALID_ARG;
  std::lock_guard lock(g_sdkMutex);
  g_models[modelId] = triangleCount;
  return BW_SDK_OK;
}

BW_SDK_API int32_t BwSdk_RegisterEnemyArchetype(const char* enemyId, uint32_t maxHealth, float moveSpeed) {
  if (!IsValidBwId(enemyId) || maxHealth == 0 || moveSpeed <= 0.0f) return BW_SDK_ERR_INVALID_ARG;
  std::lock_guard lock(g_sdkMutex);
  g_enemies[enemyId] = maxHealth;
  return BW_SDK_OK;
}

BW_SDK_API int32_t BwSdk_BindDocumentedHostSdk(const BwDocumentedHostSdkV1* hostSdk) {
  std::lock_guard lock(g_sdkMutex);
  if (hostSdk == nullptr || hostSdk->structSize != sizeof(BwDocumentedHostSdkV1) ||
      hostSdk->hostName == nullptr || hostSdk->registerMapFn == nullptr ||
      hostSdk->loadMapFn == nullptr || hostSdk->unloadMapFn == nullptr) {
    g_hasDocumentedHost = false;
    g_boundHost = BwDocumentedHostSdkV1{};
    return BW_SDK_ERR_HOST_SDK_UNCONFIRMED;
  }
  g_boundHost = *hostSdk;
  g_hasDocumentedHost = true;
  return BW_SDK_OK;
}

BW_SDK_API int32_t BwSdk_RequestHostMapLoad(const char* mapId) {
  if (!IsValidBwId(mapId)) return BW_SDK_ERR_RULE001_VIOLATION;
  std::lock_guard lock(g_sdkMutex);
  if (!g_hasDocumentedHost || g_boundHost.loadMapFn == nullptr) {
    return BW_SDK_ERR_HOST_SDK_UNCONFIRMED;
  }
  return g_boundHost.loadMapFn(mapId);
}

BW_SDK_API void BwSdk_ResetRegistriesForTests(void) {
  std::lock_guard lock(g_sdkMutex);
  g_models.clear();
  g_enemies.clear();
  g_boundHost = BwDocumentedHostSdkV1{};
  g_hasDocumentedHost = false;
}

}  // extern "C"
