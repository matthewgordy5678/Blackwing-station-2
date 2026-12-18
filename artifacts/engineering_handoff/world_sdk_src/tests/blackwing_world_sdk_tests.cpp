// ============================================================================
// BlackwingOriginalWorldSDK.dll — Standalone C++20 Verification Tests
// ============================================================================

#include "blackwing_world_sdk.h"

#include <cassert>
#include <cstring>
#include <iostream>

static int g_mockHostLoads = 0;
static int MockRegister(const char*, const char*) { return 0; }
static int MockLoad(const char*) { ++g_mockHostLoads; return 0; }
static int MockUnload(const char*) { return 0; }

int main() {
  BwSdk_ResetRegistriesForTests();
  assert(BwSdk_IsNativeBo7BypassEnabled() == 0);
  assert(std::strstr(BwSdk_GetVersion(), "BlackwingOriginalWorldSDK") != nullptr);

  BwSdkCollisionTile tiles[4] = {
      {0, 1, {-2048.f, -2048.f, -256.f, 0.f, 0.f, 1024.f}},
      {1, 1, {0.f, -2048.f, -256.f, 2048.f, 0.f, 1024.f}},
      {2, 1, {-2048.f, 0.f, -256.f, 0.f, 2048.f, 1024.f}},
      {3, 1, {0.f, 0.f, -256.f, 2048.f, 2048.f, 1024.f}},
  };
  BwSdkMaterialDesc mats[3] = {
      {"bw_concrete", 0, 1, 0, 0.0f},
      {"bw_glass_window", 1, 0, 1, 0.0f},
      {"bw_foliage_vine", 2, 1, 1, 0.45f},
  };

  BwSdkWorldCompileInput valid{};
  valid.mapId = "bw_extinction_outpost";
  valid.requiresStockHostMap = 0;
  valid.modifiesStockBo7Files = 0;
  valid.triangleCount = 240000;
  valid.vertexCount = 150000;
  valid.worldBounds = {-2048.f, -2048.f, -256.f, 2048.f, 2048.f, 1024.f};
  valid.tiles = tiles;
  valid.tileCount = 4;
  valid.navTileBuffers = 4;
  valid.navWalkablePolys = 1280;
  valid.navOrphanIslands = 0;
  valid.materials = mats;
  valid.materialCount = 3;

  // 1. Valid original world compiles cleanly
  auto okReceipt = BwSdk_CompileAndValidateWorld(&valid);
  assert(okReceipt.statusCode == BW_SDK_OK);
  assert(okReceipt.streamingCellCount == 4);
  assert(okReceipt.deterministicChecksum64 != 0);

  // 2. Bad glass depthWrite=1 is rejected (Blocker #4)
  BwSdkMaterialDesc badGlass[1] = {{"bw_bad_glass", 1, 1, 1, 0.0f}};
  auto badMat = valid;
  badMat.materials = badGlass;
  badMat.materialCount = 1;
  assert(BwSdk_CompileAndValidateWorld(&badMat).statusCode == BW_SDK_ERR_MATERIAL_CONTRACT);

  // 3. Stock map ID rejected by Rule 001
  auto badRule001 = valid;
  badRule001.mapId = "zm_factory";
  assert(BwSdk_CompileAndValidateWorld(&badRule001).statusCode == BW_SDK_ERR_RULE001_VIOLATION);

  // 4. Iceman Storage Safeguard flags low disk space & stays preview-only by default
  BwSdkStorageAuditInput lowDisk{12000, 25600, 9400, 0};
  auto diskRes = BwSdk_AuditCompilerStorage(&lowDisk);
  assert(diskRes.statusCode == BW_SDK_ERR_STORAGE_THRESHOLD);
  assert(diskRes.previewOnly == 1);

  // 5. Custom models, enemy archetypes & isolated save identities
  assert(BwSdk_RegisterCustomModel("bw_model_hive_drill", 14500, 3) == BW_SDK_OK);
  assert(BwSdk_RegisterEnemyArchetype("bw_enemy_cryptid_stalker", 350, 240.0f) == BW_SDK_OK);
  char saveId[128]{};
  assert(BwSdk_CreateIndependentSaveIdentity("bw_extinction_outpost", saveId, sizeof(saveId)) == BW_SDK_OK);
  assert(std::strstr(saveId, "saves/bw_isolated/bw_extinction_outpost/") != nullptr);

  // 6. Fail-closed host SDK: refuses map load until an official documented host SDK is bound
  assert(BwSdk_RequestHostMapLoad("bw_extinction_outpost") == BW_SDK_ERR_HOST_SDK_UNCONFIRMED);
  BwDocumentedHostSdkV1 documentedHost{
      sizeof(BwDocumentedHostSdkV1), "GodotStandaloneHost", MockRegister, MockLoad, MockUnload};
  assert(BwSdk_BindDocumentedHostSdk(&documentedHost) == BW_SDK_OK);
  assert(BwSdk_RequestHostMapLoad("bw_extinction_outpost") == BW_SDK_OK);
  assert(g_mockHostLoads == 1);

  std::cout << "[PASS] BlackwingOriginalWorldSDK.dll C++20 suite passed (6/6 assertions).\n";
  return 0;
}
