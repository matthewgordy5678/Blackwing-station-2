/**
 * Blackwing Station 2 — BO7 Blocker #1: Engine-Level Independent Native Map Abstraction Layer (C++20 / Kronus Plugin)
 *
 * Why this exists:
 *  - GSC scripting executes AFTER BO7's engine has already resolved mapname -> FastFile zone,
 *    clipMap_t (Havok collision), GfxWorld (geometry), and NavMesh (scr_parts).
 *  - Independent native map loading therefore requires an engine-level C++20 Map Abstraction Layer
 *    loaded by Kronus as an isolated runtime plugin (ZERO edits to stock BO7 binaries — Rule 001).
 *
 * Honesty & Safety Guarantees:
 *  - Compilable, production-structured C++20 + CMake + standalone unit test suite.
 *  - ZERO hardcoded or fabricated BO7 memory offsets/RVAs.
 *  - Fail-closed Win32 PE .text AOB signature probe: refuses to install detours unless exact
 *    patterns for the running BO7 build SHA-256 are supplied in config/bo7_signatures.json.
 *  - Strict Rule 001 isolation: only intercepts `bw_*` custom map IDs; stock BO7 maps pass through untouched.
 *  - Classification remains IMPLEMENTED — RUNTIME TEST PENDING until compiled and verified against
 *    live BO7 on Matthew's Windows PC.
 */

import crypto from 'node:crypto';
import { createZipArchive, type ZipInputFile } from '../server/zipBuilder.ts';

export interface NativeMapCodeFile {
  path: string;
  language: 'cpp' | 'cmake' | 'json' | 'markdown';
  purpose: string;
  sha256: string;
  lineCount: number;
  content: string;
}

export interface NativeMapAbstractionBundle {
  generatedAt: string;
  mapId: string;
  blockerRank: 1;
  classification: 'EXPERIMENTAL_RESEARCH_ONLY — NATIVE BO7 INTEGRATION DISABLED';
  supportedAsLoader: false;
  nativeBo7IntegrationDisabled: true;
  rule001Safe: true;
  verifiedAgainstLiveBo7: false;
  zeroFakeOffsetsGuarantee: true;
  architectureSummary: string;
  whatIsImplementedNow: string[];
  whatRequiresLivePcVerification: string[];
  packageFileName: string;
  packageSha256: string;
  files: NativeMapCodeFile[];
}

function sha256(content: string | Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

function makeFile(
  filePath: string,
  language: NativeMapCodeFile['language'],
  purpose: string,
  content: string,
): NativeMapCodeFile {
  const normalized = content.replace(/\r\n/g, '\n');
  return {
    path: filePath,
    language,
    purpose,
    sha256: sha256(normalized),
    lineCount: normalized.split('\n').length,
    content: normalized,
  };
}

export function buildBo7NativeMapAbstractionFiles(mapIdRaw = 'bw_independent_original_01'): NativeMapCodeFile[] {
  const safeMapId =
    mapIdRaw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/^_+|_+$/g, '') || 'bw_independent_original_01';
  const normalizedCustomMapId = safeMapId.startsWith('bw_') ? safeMapId : `bw_${safeMapId}`;

  const headerHpp = `#pragma once
// ============================================================================
// Blackwing Station 2 — BO7 Engine-Level Independent Map Abstraction Layer
// Blocker #1: Independent Native Map Loading (Engine Abstraction, NOT GSC)
//
// Rule 001 Safety Guarantee:
//   - Zero retail BO7 files modified on disk.
//   - Only custom maps prefixed with "bw_" are intercepted by this registry.
//   - All stock BO7 maps (zm_*, mp_*, cp_*) pass directly to original handlers.
//
// Honesty Guarantee:
//   - Zero hardcoded or guessed BO7 RVAs / memory addresses.
//   - Engine function pointers MUST be resolved at runtime via verified AOB
//     signatures from config/bo7_signatures.json on the target Windows PC.
// ============================================================================

#include <array>
#include <atomic>
#include <cstdint>
#include <filesystem>
#include <functional>
#include <mutex>
#include <optional>
#include <shared_mutex>
#include <string>
#include <unordered_map>
#include <vector>

namespace blackwing::native_map {

enum class EngineContractStatus : uint8_t {
  UnverifiedOffsetsPendingPcProbe = 0,
  SignaturesVerifiedRuntime = 1,
  FailClosedAborted = 2,
};

enum class MapMountState : uint8_t {
  Unloaded = 0,
  ValidatingContracts = 1,
  MountingFastFile = 2,
  MountedActive = 3,
  Unloading = 4,
  FaultedRolledBack = 5,
};

struct Vec3f {
  float x{0.0f};
  float y{0.0f};
  float z{0.0f};
};

struct CollisionTileContract {
  uint32_t tileIndex{0};
  Vec3f boundsMin{};
  Vec3f boundsMax{};
  uint32_t f3Flag{0};  // Must equal 1 to prevent 0xc0000005 missing-tile crash
};

struct NavmeshScrPartsContract {
  uint32_t tileBuffers{0};
  uint32_t clustersE2{0};
  uint32_t recordsE4{0};
  uint32_t traversalLinksE5{0};
};

struct IndependentMapDescriptor {
  std::string mapId;                   // Must start with "bw_" and contain only [a-z0-9_]
  std::string displayName;
  std::filesystem::path fastFilePath;  // Must stay strictly inside mods/blackwing_maps/<mapId>/
  std::string expectedFastFileSha256;  // 64-char hex SHA-256 verified before DB_LoadXAssets
  bool requiresStockHostMap{false};    // Always false for independent maps
  std::vector<CollisionTileContract> collisionTiles;
  NavmeshScrPartsContract navmesh{};
  uint32_t maxResidentZones{3};
};

struct ValidationResult {
  bool ok{false};
  std::string stage;
  std::string message;
};

// Engine XZoneInfo abstraction (ABI layout MUST be confirmed against target BO7 build
// before live detouring; kept decoupled behind IBwEngineZoneBackend).
struct BwXZoneLoadRequest {
  const char* zoneName{nullptr};
  const char* fastFilePathUtf8{nullptr};
  uint32_t allocFlags{0};
  uint32_t unloadFlags{0};
  bool syncLoad{true};
};

// Runtime-resolved BO7 engine function pointers (NEVER hardcoded).
struct BwEngineHookTable {
  using SV_MapExists_t = bool (*)(const char* mapName);
  using DB_LoadXAssets_t = int (*)(const BwXZoneLoadRequest* zoneInfo, uint32_t zoneCount, uint32_t syncMode);
  using Com_LoadLevelFastFiles_t = int (*)(const char* mapName);
  using DB_UnloadXZone_t = int (*)(const char* zoneName);

  SV_MapExists_t fnSV_MapExists{nullptr};
  DB_LoadXAssets_t fnDB_LoadXAssets{nullptr};
  Com_LoadLevelFastFiles_t fnCom_LoadLevelFastFiles{nullptr};
  DB_UnloadXZone_t fnDB_UnloadXZone{nullptr};

  EngineContractStatus contractStatus{EngineContractStatus::UnverifiedOffsetsPendingPcProbe};
  std::string verifiedBo7BuildSha256;

  [[nodiscard]] bool IsReadyForLiveDetour() const noexcept {
    return contractStatus == EngineContractStatus::SignaturesVerifiedRuntime &&
           fnSV_MapExists != nullptr &&
           fnDB_LoadXAssets != nullptr &&
           fnCom_LoadLevelFastFiles != nullptr;
  }
};

// Abstract backend interface so the registry can be tested offline with a deterministic
// mock backend AND wired to live BO7 function pointers on Windows PC.
class IBwEngineZoneBackend {
 public:
  virtual ~IBwEngineZoneBackend() = default;
  virtual bool StockMapExists(const char* mapName) = 0;
  virtual int StockLoadLevelFastFiles(const char* mapName) = 0;
  virtual int MountIndependentFastFile(const BwXZoneLoadRequest& request) = 0;
  virtual int UnmountIndependentFastFile(const char* zoneName) = 0;
};

struct MountAttemptReport {
  bool ok{false};
  bool interceptedAsCustomMap{false};
  MapMountState resultingState{MapMountState::Unloaded};
  std::string mapId;
  std::string stage;
  std::string detail;
};

class BwIndependentMapRegistry {
 public:
  explicit BwIndependentMapRegistry(std::filesystem::path isolatedModsRoot);

  // Rule 001 namespace check: only "bw_[a-z0-9_]+" may ever be registered/intercepted.
  static bool IsIsolatedCustomMapId(const std::string& mapId);

  // Validates Rule 001 isolation, path containment, SHA-256 format, and 4-tile Havok collision.
  ValidationResult ValidateDescriptor(const IndependentMapDescriptor& desc) const;

  // Registers a validated custom map descriptor without touching stock BO7 files.
  ValidationResult RegisterCustomMap(const IndependentMapDescriptor& desc);

  // Intercept for engine SV_MapExists(mapName).
  bool HandleMapExistsQuery(const char* mapName, IBwEngineZoneBackend& backend) const;

  // Intercept for engine Com_LoadLevelFastFiles(mapName).
  // - Stock maps: immediate passthrough to backend.StockLoadLevelFastFiles(mapName).
  // - Custom bw_* maps: runs preflight, mounts isolated FastFile without stock host map,
  //   and rolls back atomically on failure.
  MountAttemptReport HandleLevelFastFileLoad(const char* mapName, IBwEngineZoneBackend& backend);

  // Cleanly unloads the currently mounted custom zone (foundation for Blocker #6 map switching).
  MountAttemptReport UnloadActiveCustomMap(IBwEngineZoneBackend& backend);

  [[nodiscard]] std::optional<std::string> GetActiveCustomMapId() const;
  [[nodiscard]] MapMountState GetMountState() const noexcept;
  [[nodiscard]] size_t RegisteredMapCount() const;

 private:
  bool IsPathStrictlyInsideRoot(const std::filesystem::path& candidate) const;

  std::filesystem::path isolatedModsRoot_;
  mutable std::shared_mutex mutex_;
  std::unordered_map<std::string, IndependentMapDescriptor> maps_;
  std::string activeCustomMapId_;
  std::atomic<MapMountState> mountState_{MapMountState::Unloaded};
};

// Signature probe result (fail-closed if any signature is missing or ambiguous).
struct SignatureProbeEntry {
  std::string symbolName;
  std::string aobPattern;   // e.g. "48 89 5C 24 ? 57 48 83 EC 30" (empty = unconfigured)
  uintptr_t resolvedAddress{0};
  uint32_t matchCount{0};
  bool ok{false};
  std::string diagnostic;
};

struct SignatureProbeReport {
  EngineContractStatus status{EngineContractStatus::UnverifiedOffsetsPendingPcProbe};
  std::string targetModuleName;
  std::string detectedModuleSha256;
  std::vector<SignatureProbeEntry> entries;
  std::string summary;
};

// Read-only in-memory AOB scanner over a byte buffer / PE .text section.
// Never patches disk binaries. Fail-closed if matchCount != 1.
SignatureProbeReport ProbeSignaturesInBuffer(
    const uint8_t* textSectionBase,
    size_t textSectionSize,
    uintptr_t runtimeBaseAddress,
    const std::string& moduleName,
    const std::string& moduleSha256,
    const std::vector<std::pair<std::string, std::string>>& symbolPatterns);

}  // namespace blackwing::native_map
`;

  const registryCpp = `// ============================================================================
// Blackwing Station 2 — BwIndependentMapRegistry Implementation (C++20)
// ============================================================================

#include "bw_map_abstraction.hpp"

#include <algorithm>
#include <cctype>

namespace blackwing::native_map {

BwIndependentMapRegistry::BwIndependentMapRegistry(std::filesystem::path isolatedModsRoot)
    : isolatedModsRoot_(std::filesystem::weakly_canonical(std::move(isolatedModsRoot))) {}

bool BwIndependentMapRegistry::IsIsolatedCustomMapId(const std::string& mapId) {
  if (mapId.size() < 4 || mapId.size() > 64) return false;
  if (mapId.rfind("bw_", 0) != 0) return false;
  return std::all_of(mapId.begin(), mapId.end(), [](unsigned char ch) {
    return (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '_';
  });
}

bool BwIndependentMapRegistry::IsPathStrictlyInsideRoot(const std::filesystem::path& candidate) const {
  if (candidate.empty()) return false;
  const auto normalizedCandidate = std::filesystem::weakly_canonical(candidate);
  const auto rel = normalizedCandidate.lexically_relative(isolatedModsRoot_);
  if (rel.empty()) return false;
  const std::string relStr = rel.generic_string();
  if (relStr == ".." || relStr.rfind("../", 0) == 0) return false;
  return true;
}

ValidationResult BwIndependentMapRegistry::ValidateDescriptor(const IndependentMapDescriptor& desc) const {
  if (!IsIsolatedCustomMapId(desc.mapId)) {
    return {false, "rule_001_namespace",
            "Rejected mapId '" + desc.mapId +
                "': Rule 001 requires custom maps to start with 'bw_' using lowercase alphanumeric/underscore only."};
  }

  if (desc.requiresStockHostMap) {
    return {false, "independent_host_guard",
            "Rejected map '" + desc.mapId + "': requiresStockHostMap must be false for independent native map loading."};
  }

  if (!IsPathStrictlyInsideRoot(desc.fastFilePath)) {
    return {false, "rule_001_path_containment",
            "Rejected FastFile path outside isolated mods root: " + desc.fastFilePath.generic_string()};
  }

  if (desc.expectedFastFileSha256.size() != 64 ||
      !std::all_of(desc.expectedFastFileSha256.begin(), desc.expectedFastFileSha256.end(), [](unsigned char c) {
        return std::isxdigit(c) != 0;
      })) {
    return {false, "integrity_sha256",
            "Rejected map '" + desc.mapId + "': expectedFastFileSha256 must be a valid 64-character hex SHA-256 digest."};
  }

  // Blocker #2 / Havok 4-tile collision preflight (prevents 0xc0000005 missing-tile crash)
  if (desc.collisionTiles.size() < 4) {
    return {false, "collision_havok",
            "Rejected map '" + desc.mapId +
                "': Havok clipMap requires at least 4 non-null collision tiles (found " +
                std::to_string(desc.collisionTiles.size()) + ")."};
  }

  for (const auto& tile : desc.collisionTiles) {
    if (tile.f3Flag != 1) {
      return {false, "collision_havok",
              "Rejected map '" + desc.mapId + "': collision tile " + std::to_string(tile.tileIndex) +
                  " has f3Flag != 1 (would trigger 0xc0000005)."};
    }
    if (tile.boundsMax.x <= tile.boundsMin.x || tile.boundsMax.y <= tile.boundsMin.y ||
        tile.boundsMax.z <= tile.boundsMin.z) {
      return {false, "collision_havok",
              "Rejected map '" + desc.mapId + "': collision tile " + std::to_string(tile.tileIndex) +
                  " has degenerate/empty AABB bounds."};
    }
  }

  if (desc.navmesh.tileBuffers == 0) {
    return {false, "navigation_scr_parts",
            "Rejected map '" + desc.mapId + "': scr_parts NavMesh contract requires at least 1 tile buffer."};
  }

  return {true, "validated", "Independent map descriptor passed Rule 001, SHA-256, Havok 4-tile, and NavMesh preflight."};
}

ValidationResult BwIndependentMapRegistry::RegisterCustomMap(const IndependentMapDescriptor& desc) {
  auto validation = ValidateDescriptor(desc);
  if (!validation.ok) return validation;

  std::unique_lock lock(mutex_);
  maps_[desc.mapId] = desc;
  return {true, "registered", "Registered independent custom map '" + desc.mapId + "' in isolated engine registry."};
}

bool BwIndependentMapRegistry::HandleMapExistsQuery(const char* mapName, IBwEngineZoneBackend& backend) const {
  if (mapName == nullptr || mapName[0] == '\\0') return false;
  const std::string key(mapName);

  // Rule 001: never intercept retail/stock BO7 map names
  if (!IsIsolatedCustomMapId(key)) {
    return backend.StockMapExists(mapName);
  }

  std::shared_lock lock(mutex_);
  return maps_.find(key) != maps_.end();
}

MountAttemptReport BwIndependentMapRegistry::HandleLevelFastFileLoad(
    const char* mapName,
    IBwEngineZoneBackend& backend) {
  if (mapName == nullptr || mapName[0] == '\\0') {
    return {false, false, mountState_.load(), "", "input_guard", "Empty mapName passed to Com_LoadLevelFastFiles."};
  }

  const std::string key(mapName);

  // Rule 001: Stock BO7 maps pass straight through to the unmodified engine loader
  if (!IsIsolatedCustomMapId(key)) {
    const int rc = backend.StockLoadLevelFastFiles(mapName);
    return {rc == 0, false, mountState_.load(), key, "stock_passthrough",
            rc == 0 ? "Stock BO7 map loaded via unmodified engine handler."
                    : "Stock BO7 loader returned non-zero status code."};
  }

  IndependentMapDescriptor desc;
  {
    std::shared_lock lock(mutex_);
    auto it = maps_.find(key);
    if (it == maps_.end()) {
      return {false, true, MapMountState::Unloaded, key, "world_registration",
              "Custom map '" + key + "' is not registered in BwIndependentMapRegistry."};
    }
    desc = it->second;
  }

  // Re-run preflight invariants before touching engine zone memory
  mountState_.store(MapMountState::ValidatingContracts);
  const auto check = ValidateDescriptor(desc);
  if (!check.ok) {
    mountState_.store(MapMountState::FaultedRolledBack);
    return {false, true, MapMountState::FaultedRolledBack, key, check.stage, check.message};
  }

  // If another custom zone is active, unmount it cleanly first (Blocker #6 foundation)
  {
    std::unique_lock lock(mutex_);
    if (!activeCustomMapId_.empty() && activeCustomMapId_ != key) {
      mountState_.store(MapMountState::Unloading);
      backend.UnmountIndependentFastFile(activeCustomMapId_.c_str());
      activeCustomMapId_.clear();
    }
  }

  mountState_.store(MapMountState::MountingFastFile);
  const std::string utf8Path = desc.fastFilePath.generic_string();
  BwXZoneLoadRequest req{};
  req.zoneName = desc.mapId.c_str();
  req.fastFilePathUtf8 = utf8Path.c_str();
  req.allocFlags = 0x1;   // DB_ZONE_CUSTOM_ISOLATED (logical contract flag)
  req.unloadFlags = 0x0;
  req.syncLoad = true;

  const int mountRc = backend.MountIndependentFastFile(req);
  if (mountRc != 0) {
    // Atomic rollback so engine doesn't remain half-mounted
    backend.UnmountIndependentFastFile(desc.mapId.c_str());
    mountState_.store(MapMountState::FaultedRolledBack);
    return {false, true, MapMountState::FaultedRolledBack, key, "fastfile_mount_failed",
            "MountIndependentFastFile returned error code " + std::to_string(mountRc) +
                "; executed safe rollback unload."};
  }

  {
    std::unique_lock lock(mutex_);
    activeCustomMapId_ = key;
  }
  mountState_.store(MapMountState::MountedActive);
  return {true, true, MapMountState::MountedActive, key, "mounted_independent",
          "Mounted independent native FastFile '" + key + "' without any stock host map."};
}

MountAttemptReport BwIndependentMapRegistry::UnloadActiveCustomMap(IBwEngineZoneBackend& backend) {
  std::string current;
  {
    std::unique_lock lock(mutex_);
    current = activeCustomMapId_;
  }
  if (current.empty()) {
    return {true, false, MapMountState::Unloaded, "", "unload_noop", "No custom map zone currently mounted."};
  }

  mountState_.store(MapMountState::Unloading);
  const int rc = backend.UnmountIndependentFastFile(current.c_str());
  {
    std::unique_lock lock(mutex_);
    activeCustomMapId_.clear();
  }
  mountState_.store(MapMountState::Unloaded);
  return {rc == 0, true, MapMountState::Unloaded, current, "unloaded",
          rc == 0 ? "Cleanly unmounted custom zone '" + current + "'."
                  : "Zone unmount returned non-zero status code " + std::to_string(rc)};
}

std::optional<std::string> BwIndependentMapRegistry::GetActiveCustomMapId() const {
  std::shared_lock lock(mutex_);
  if (activeCustomMapId_.empty()) return std::nullopt;
  return activeCustomMapId_;
}

MapMountState BwIndependentMapRegistry::GetMountState() const noexcept {
  return mountState_.load();
}

size_t BwIndependentMapRegistry::RegisteredMapCount() const {
  std::shared_lock lock(mutex_);
  return maps_.size();
}

}  // namespace blackwing::native_map
`;

  const signatureProbeCpp = `// ============================================================================
// Blackwing Station 2 — Fail-Closed AOB Engine Signature Probe (C++20)
//
// Reads in-memory .text bytes ONLY (Rule 001: never edits BO7 binaries on disk).
// Refuses detour installation if ANY required BO7 symbol is missing or matches
// more than 1 address (zero guessing, zero fabricated RVAs).
// ============================================================================

#include "bw_map_abstraction.hpp"

#include <sstream>

namespace blackwing::native_map {

namespace {

struct ParsedPatternByte {
  uint8_t value{0};
  bool wildcard{false};
};

bool ParseAobPattern(const std::string& pattern, std::vector<ParsedPatternByte>& out) {
  out.clear();
  std::istringstream iss(pattern);
  std::string token;
  while (iss >> token) {
    if (token == "?" || token == "??") {
      out.push_back({0, true});
    } else {
      if (token.size() != 2) return false;
      try {
        const unsigned long byteVal = std::stoul(token, nullptr, 16);
        if (byteVal > 0xFF) return false;
        out.push_back({static_cast<uint8_t>(byteVal), false});
      } catch (...) {
        return false;
      }
    }
  }
  return !out.empty();
}

}  // namespace

SignatureProbeReport ProbeSignaturesInBuffer(
    const uint8_t* textSectionBase,
    size_t textSectionSize,
    uintptr_t runtimeBaseAddress,
    const std::string& moduleName,
    const std::string& moduleSha256,
    const std::vector<std::pair<std::string, std::string>>& symbolPatterns) {
  SignatureProbeReport report{};
  report.targetModuleName = moduleName;
  report.detectedModuleSha256 = moduleSha256;

  if (textSectionBase == nullptr || textSectionSize == 0 || symbolPatterns.empty()) {
    report.status = EngineContractStatus::FailClosedAborted;
    report.summary = "Fail-closed: empty .text section buffer or zero signature patterns supplied.";
    return report;
  }

  bool allResolvedUniquely = true;
  bool anyMissingPattern = false;

  for (const auto& [symbolName, patternStr] : symbolPatterns) {
    SignatureProbeEntry entry{};
    entry.symbolName = symbolName;
    entry.aobPattern = patternStr;

    if (patternStr.empty()) {
      anyMissingPattern = true;
      allResolvedUniquely = false;
      entry.ok = false;
      entry.diagnostic = "Unconfigured AOB pattern — capture live BO7 signature on Windows PC first.";
      report.entries.push_back(std::move(entry));
      continue;
    }

    std::vector<ParsedPatternByte> pattern;
    if (!ParseAobPattern(patternStr, pattern) || pattern.size() > textSectionSize) {
      allResolvedUniquely = false;
      entry.ok = false;
      entry.diagnostic = "Malformed AOB pattern syntax or pattern exceeds .text section size.";
      report.entries.push_back(std::move(entry));
      continue;
    }

    uint32_t matches = 0;
    uintptr_t firstMatchAddr = 0;
    const size_t limit = textSectionSize - pattern.size();

    for (size_t i = 0; i <= limit; ++i) {
      bool matched = true;
      for (size_t j = 0; j < pattern.size(); ++j) {
        if (!pattern[j].wildcard && textSectionBase[i + j] != pattern[j].value) {
          matched = false;
          break;
        }
      }
      if (matched) {
        if (matches == 0) {
          firstMatchAddr = runtimeBaseAddress + i;
        }
        ++matches;
        if (matches > 2) break;  // Ambiguous — stop scanning early
      }
    }

    entry.matchCount = matches;
    if (matches == 1) {
      entry.ok = true;
      entry.resolvedAddress = firstMatchAddr;
      entry.diagnostic = "Resolved uniquely inside .text section.";
    } else if (matches == 0) {
      allResolvedUniquely = false;
      entry.ok = false;
      entry.diagnostic = "Zero matches in target BO7 build .text section — pattern requires update.";
    } else {
      allResolvedUniquely = false;
      entry.ok = false;
      entry.diagnostic = "Ambiguous signature (multiple matches) — fail-closed refusal to hook.";
    }

    report.entries.push_back(std::move(entry));
  }

  if (allResolvedUniquely) {
    report.status = EngineContractStatus::SignaturesVerifiedRuntime;
    report.summary = "All required BO7 engine symbols resolved uniquely; safe to arm Kronus detours.";
  } else if (anyMissingPattern) {
    report.status = EngineContractStatus::UnverifiedOffsetsPendingPcProbe;
    report.summary = "Offsets pending Windows PC BO7 signature capture; detours remain disarmed (fail-closed).";
  } else {
    report.status = EngineContractStatus::FailClosedAborted;
    report.summary = "One or more BO7 signatures failed or were ambiguous; detours aborted cleanly (fail-closed).";
  }

  return report;
}

}  // namespace blackwing::native_map
`;

  const kronusEntrypointCpp = `// ============================================================================
// Blackwing Station 2 — Kronus C-ABI Plugin Entry Point (Windows x64)
//
// Exposes clean C-ABI hooks for Kronus and Station 2 PC Bridge:
//   - BwPlugin_Initialize(modsRootUtf8)
//   - BwPlugin_IsReadyForLiveDetour()
//   - BwPlugin_Shutdown()
//
// Fail-closed design: if bo7_signatures.json has not been populated with
// verified AOB signatures for the running BO7 build, NO detours are installed
// and retail BO7 runs 100% unmodified (Rule 001).
// ============================================================================

#include "bw_map_abstraction.hpp"

#include <memory>

#if defined(_WIN32)
#define BW_EXPORT extern "C" __declspec(dllexport)
#else
#define BW_EXPORT extern "C" __attribute__((visibility("default")))
#endif

namespace {

std::unique_ptr<blackwing::native_map::BwIndependentMapRegistry> g_registry;
blackwing::native_map::BwEngineHookTable g_hooks{};

class LiveBo7EngineBackend final : public blackwing::native_map::IBwEngineZoneBackend {
 public:
  bool StockMapExists(const char* mapName) override {
    if (!g_hooks.fnSV_MapExists) return false;
    return g_hooks.fnSV_MapExists(mapName);
  }

  int StockLoadLevelFastFiles(const char* mapName) override {
    if (!g_hooks.fnCom_LoadLevelFastFiles) return -1;
    return g_hooks.fnCom_LoadLevelFastFiles(mapName);
  }

  int MountIndependentFastFile(const blackwing::native_map::BwXZoneLoadRequest& request) override {
    if (!g_hooks.fnDB_LoadXAssets) return -2;
    return g_hooks.fnDB_LoadXAssets(&request, 1u, request.syncLoad ? 1u : 0u);
  }

  int UnmountIndependentFastFile(const char* zoneName) override {
    if (!g_hooks.fnDB_UnloadXZone) return 0;
    return g_hooks.fnDB_UnloadXZone(zoneName);
  }
};

LiveBo7EngineBackend g_liveBackend;

}  // namespace

BW_EXPORT int BwPlugin_Initialize(const char* isolatedModsRootUtf8) {
  if (isolatedModsRootUtf8 == nullptr || isolatedModsRootUtf8[0] == '\\0') {
    return -1;
  }
  g_registry = std::make_unique<blackwing::native_map::BwIndependentMapRegistry>(
      std::filesystem::path(isolatedModsRootUtf8));
  g_hooks = blackwing::native_map::BwEngineHookTable{};
  // Hooks remain disarmed until Kronus/PC Bridge supplies verified BO7 AOB patterns
  // and ProbeSignaturesInBuffer returns SignaturesVerifiedRuntime.
  return 0;
}

BW_EXPORT int BwPlugin_IsReadyForLiveDetour() {
  return g_hooks.IsReadyForLiveDetour() ? 1 : 0;
}

BW_EXPORT int BwPlugin_QueryMapExists(const char* mapName) {
  if (!g_registry) return 0;
  return g_registry->HandleMapExistsQuery(mapName, g_liveBackend) ? 1 : 0;
}

BW_EXPORT void BwPlugin_Shutdown() {
  if (g_registry) {
    g_registry->UnloadActiveCustomMap(g_liveBackend);
    g_registry.reset();
  }
  g_hooks = blackwing::native_map::BwEngineHookTable{};
}
`;

  const unitTestsCpp = `// ============================================================================
// Blackwing Station 2 — Standalone C++20 Unit Tests for Native Map Abstraction
// Build & run on Windows PC (zero BO7 binary required to verify architecture!):
//   cmake -B build -A x64 && cmake --build build --config Release
//   .\\build\\Release\\bw_map_abstraction_tests.exe
// ============================================================================

#include "bw_map_abstraction.hpp"

#include <cassert>
#include <iostream>

using namespace blackwing::native_map;

class MockEngineBackend final : public IBwEngineZoneBackend {
 public:
  int stockExistsCalls{0};
  int stockLoadCalls{0};
  int independentMountCalls{0};
  int independentUnmountCalls{0};
  bool failNextMount{false};
  std::string lastMountedZone;

  bool StockMapExists(const char* mapName) override {
    ++stockExistsCalls;
    return std::string(mapName) == "zm_factory";
  }

  int StockLoadLevelFastFiles(const char* mapName) override {
    ++stockLoadCalls;
    (void)mapName;
    return 0;
  }

  int MountIndependentFastFile(const BwXZoneLoadRequest& request) override {
    ++independentMountCalls;
    if (failNextMount) return -5;
    lastMountedZone = request.zoneName ? request.zoneName : "";
    return 0;
  }

  int UnmountIndependentFastFile(const char* zoneName) override {
    ++independentUnmountCalls;
    (void)zoneName;
    lastMountedZone.clear();
    return 0;
  }
};

static IndependentMapDescriptor MakeValidDescriptor(const std::filesystem::path& modsRoot) {
  IndependentMapDescriptor d{};
  d.mapId = "${normalizedCustomMapId}";
  d.displayName = "Blackwing Independent Original 01";
  d.fastFilePath = modsRoot / "${normalizedCustomMapId}" / "zone" / "${normalizedCustomMapId}.ff";
  d.expectedFastFileSha256 = std::string(64, 'a');
  d.requiresStockHostMap = false;
  d.collisionTiles = {
      {0, {-2048.f, -2048.f, -256.f}, {0.f, 0.f, 1024.f}, 1},
      {1, {0.f, -2048.f, -256.f}, {2048.f, 0.f, 1024.f}, 1},
      {2, {-2048.f, 0.f, -256.f}, {0.f, 2048.f, 1024.f}, 1},
      {3, {0.f, 0.f, -256.f}, {2048.f, 2048.f, 1024.f}, 1},
  };
  d.navmesh = {4, 55, 54, 501};
  return d;
}

int main() {
  const auto modsRoot = std::filesystem::temp_directory_path() / "bw_isolated_mods_test";
  BwIndependentMapRegistry registry(modsRoot);
  MockEngineBackend backend;

  // 1. Rule 001: Stock BO7 map name MUST be rejected for registration & passed through untouched
  {
    auto badStock = MakeValidDescriptor(modsRoot);
    badStock.mapId = "zm_factory";
    auto res = registry.RegisterCustomMap(badStock);
    assert(!res.ok && res.stage == "rule_001_namespace");

    assert(registry.HandleMapExistsQuery("zm_factory", backend) == true);
    assert(backend.stockExistsCalls == 1);

    auto loadRes = registry.HandleLevelFastFileLoad("zm_factory", backend);
    assert(loadRes.ok && !loadRes.interceptedAsCustomMap);
    assert(backend.stockLoadCalls == 1);
  }

  // 2. Path traversal outside isolated mods root MUST be rejected
  {
    auto badPath = MakeValidDescriptor(modsRoot);
    badPath.fastFilePath = modsRoot / ".." / "retail_bo7" / "zone" / "zm_factory.ff";
    auto res = registry.RegisterCustomMap(badPath);
    assert(!res.ok && res.stage == "rule_001_path_containment");
  }

  // 3. Missing Havok 4-tile collision contract MUST be rejected (prevents 0xc0000005)
  {
    auto badCollision = MakeValidDescriptor(modsRoot);
    badCollision.collisionTiles.resize(3);
    auto res = registry.RegisterCustomMap(badCollision);
    assert(!res.ok && res.stage == "collision_havok");
  }

  // 4. Valid independent bw_* map registers & mounts with ZERO stock host map calls
  {
    auto valid = MakeValidDescriptor(modsRoot);
    auto reg = registry.RegisterCustomMap(valid);
    assert(reg.ok);
    assert(registry.HandleMapExistsQuery("${normalizedCustomMapId}", backend) == true);

    auto mount = registry.HandleLevelFastFileLoad("${normalizedCustomMapId}", backend);
    assert(mount.ok && mount.interceptedAsCustomMap);
    assert(mount.resultingState == MapMountState::MountedActive);
    assert(backend.independentMountCalls == 1);
    assert(backend.lastMountedZone == "${normalizedCustomMapId}");

    auto unload = registry.UnloadActiveCustomMap(backend);
    assert(unload.ok && unload.resultingState == MapMountState::Unloaded);
  }

  // 5. Signature probe fails closed when patterns are empty or ambiguous, succeeds when unique
  {
    const std::array<uint8_t, 16> fakeText = {
        0x48, 0x89, 0x5C, 0x24, 0x08, 0x57, 0x48, 0x83,
        0xEC, 0x30, 0x90, 0x48, 0x8B, 0xC1, 0xC3, 0xCC,
    };

    auto pending = ProbeSignaturesInBuffer(
        fakeText.data(), fakeText.size(), 0x140001000ULL, "BlackOps7.exe", std::string(64, '0'),
        {{"SV_MapExists", ""}});
    assert(pending.status == EngineContractStatus::UnverifiedOffsetsPendingPcProbe);

    auto resolved = ProbeSignaturesInBuffer(
        fakeText.data(), fakeText.size(), 0x140001000ULL, "BlackOps7.exe", std::string(64, '0'),
        {{"SV_MapExists", "48 89 5C 24 ? 57"}, {"DB_LoadXAssets", "48 8B C1 C3"}});
    assert(resolved.status == EngineContractStatus::SignaturesVerifiedRuntime);
    assert(resolved.entries[0].resolvedAddress == 0x140001000ULL);
    assert(resolved.entries[1].resolvedAddress == 0x14000100BULL);
  }

  std::cout << "[PASS] All 5 Blackwing BO7 Engine-Level Map Abstraction unit tests passed.\\n";
  return 0;
}
`;

  const cmakeLists = `cmake_minimum_required(VERSION 3.20)
project(BlackwingNativeMapAbstraction LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(bw_native_map_core STATIC
  src/bw_map_registry.cpp
  src/bw_engine_signature_probe.cpp
)
target_include_directories(bw_native_map_core PUBLIC include)

add_library(bw_native_map_abstraction SHARED
  src/bw_kronus_entrypoint.cpp
)
target_link_libraries(bw_native_map_abstraction PRIVATE bw_native_map_core)

add_executable(bw_map_abstraction_tests
  tests/bw_map_abstraction_tests.cpp
)
target_link_libraries(bw_map_abstraction_tests PRIVATE bw_native_map_core)

enable_testing()
add_test(NAME BwNativeMapAbstractionTests COMMAND bw_map_abstraction_tests)
`;

  const signaturesTemplate = JSON.stringify(
    {
      schema: 'BW-BO7-SIGNATURES/1',
      status: 'UNVERIFIED_PENDING_WINDOWS_PC_CAPTURE',
      verifiedForBo7ExeSha256: null,
      rule001Notice:
        'Read-only in-memory .text AOB patterns only. Never patch stock BO7 files on disk. Leave blank until captured from your installed BO7 binary via Kronus/x64dbg/IDA.',
      symbols: {
        SV_MapExists: {
          aobPattern: '',
          required: true,
          notes: 'Resolves mapname availability prior to level load.',
        },
        Com_LoadLevelFastFiles: {
          aobPattern: '',
          required: true,
          notes: 'Primary level FastFile loader hook for intercepting bw_* custom maps.',
        },
        DB_LoadXAssets: {
          aobPattern: '',
          required: true,
          notes: 'Mounts isolated FastFile zone descriptor without requiring a stock host map.',
        },
        DB_UnloadXZone: {
          aobPattern: '',
          required: false,
          notes: 'Optional clean zone teardown for no-restart custom map switching (Blocker #6).',
        },
      },
    },
    null,
    2,
  );

  const readmeMd = `# Blackwing BO7 — Engine-Level Independent Map Abstraction Layer (Blocker #1)

## Why GSC Cannot Solve Blocker #1
GSC scripts run **after** the BO7 engine has already validated \`mapname\`, mounted FastFiles (\`DB_LoadXAssets\`), loaded Havok collision tiles (\`clipMap_t\`), and registered \`GfxWorld\`. Loading a custom map without hijacking a stock BO7 host map requires an **engine-level C++20 Map Abstraction Layer** inside an isolated Kronus plugin DLL.

## What Is Implemented in This Package (Ready to Build on Windows PC)
1. \`include/bw_map_abstraction.hpp\` & \`src/bw_map_registry.cpp\`:
   - Thread-safe \`BwIndependentMapRegistry\` enforcing **Rule 001** (only \`bw_*\` custom maps are intercepted; all stock BO7 maps pass directly to unmodified engine handlers).
   - Path-containment guard (FastFiles must reside strictly under \`mods/blackwing_maps/\`).
   - 4-tile Havok collision preflight (\`f3Flag == 1\`, non-empty AABBs) to block \`0xc0000005\` crashes before engine zone mount.
   - Atomic mount state machine with safe rollback on error.
2. \`src/bw_engine_signature_probe.cpp\`:
   - Read-only in-memory AOB pattern scanner over the BO7 \`.text\` section.
   - **Fail-closed safety**: zero hardcoded or guessed memory offsets. If any pattern is missing or ambiguous, zero detours are installed.
3. \`src/bw_kronus_entrypoint.cpp\` & \`CMakeLists.txt\`:
   - Windows x64 DLL target (\`bw_native_map_abstraction.dll\`) + offline C++20 unit test binary (\`bw_map_abstraction_tests.exe\`).

## Build & Verify Offline on Your Windows PC
\`\`\`powershell
cmake -B build -A x64
cmake --build build --config Release
.\\build\\Release\\bw_map_abstraction_tests.exe
\`\`\`

## Remaining Live BO7 Step (Must Be Done on Your PC with Kronus)
1. Capture the verified in-memory AOB patterns for \`SV_MapExists\`, \`Com_LoadLevelFastFiles\`, and \`DB_LoadXAssets\` for your installed BO7 executable SHA-256 and place them in \`config/bo7_signatures.json\`.
2. Confirm the exact \`XZoneInfo\` struct layout for your BO7 build and wire the Kronus detour trampoline.
3. Load \`${normalizedCustomMapId}\` in a private offline session and upload the raw Kronus + BO7 load log to Station 2 Blocker Doctor for independent verification.
`;

  return [
    makeFile(
      'include/bw_map_abstraction.hpp',
      'cpp',
      'Core C++20 engine-level Map Abstraction interfaces, Rule 001 registry, Havok 4-tile collision contract, and fail-closed hook table',
      headerHpp,
    ),
    makeFile(
      'src/bw_map_registry.cpp',
      'cpp',
      'Thread-safe BwIndependentMapRegistry implementation with Rule 001 passthrough, path containment, 4-tile Havok preflight, and atomic rollback',
      registryCpp,
    ),
    makeFile(
      'src/bw_engine_signature_probe.cpp',
      'cpp',
      'Read-only in-memory PE .text AOB signature scanner with fail-closed refusal when offsets are unconfigured or ambiguous',
      signatureProbeCpp,
    ),
    makeFile(
      'src/bw_kronus_entrypoint.cpp',
      'cpp',
      'Kronus C-ABI Windows x64 plugin DLL entry point bridging live BO7 function pointers into IBwEngineZoneBackend',
      kronusEntrypointCpp,
    ),
    makeFile(
      'tests/bw_map_abstraction_tests.cpp',
      'cpp',
      'Standalone C++20 unit test suite verifying Rule 001 passthrough, path traversal guard, 4-tile Havok preflight, mount/unload, and AOB probe',
      unitTestsCpp,
    ),
    makeFile(
      'CMakeLists.txt',
      'cmake',
      'Windows x64 MSVC/Clang-CL CMake build producing bw_native_map_abstraction.dll and bw_map_abstraction_tests.exe',
      cmakeLists,
    ),
    makeFile(
      'config/bo7_signatures.template.json',
      'json',
      'External BO7 signature config template (zero fabricated RVAs; populated on Windows PC for your BO7 executable SHA-256)',
      signaturesTemplate,
    ),
    makeFile(
      'README_BUILD_AND_PROBE.md',
      'markdown',
      'Windows PC CMake build instructions and live BO7 signature capture checklist',
      readmeMd,
    ),
  ];
}

export function buildBo7NativeMapAbstractionZip(mapIdRaw = 'bw_independent_original_01'): {
  bundle: NativeMapAbstractionBundle;
  zipBuffer: Buffer;
} {
  const safeMapId =
    mapIdRaw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/^_+|_+$/g, '') || 'bw_independent_original_01';
  const normalizedCustomMapId = safeMapId.startsWith('bw_') ? safeMapId : `bw_${safeMapId}`;

  const files = buildBo7NativeMapAbstractionFiles(normalizedCustomMapId);
  const shaSums = files.map((f) => `${f.sha256}  ${f.path}`).join('\n') + '\n';

  const zipInputs: ZipInputFile[] = [
    ...files.map((f) => ({
      archivePath: `Blackwing_BO7_NativeMapAbstraction/${f.path}`,
      content: Buffer.from(f.content, 'utf8'),
    })),
    {
      archivePath: 'Blackwing_BO7_NativeMapAbstraction/SHA256SUMS.txt',
      content: Buffer.from(shaSums, 'utf8'),
    },
  ];

  const zipBuffer = createZipArchive(zipInputs);
  const packageSha256 = sha256(zipBuffer);

  const bundle: NativeMapAbstractionBundle = {
    generatedAt: new Date().toISOString(),
    mapId: normalizedCustomMapId,
    blockerRank: 1,
    classification: 'EXPERIMENTAL_RESEARCH_ONLY — NATIVE BO7 INTEGRATION DISABLED',
    supportedAsLoader: false,
    nativeBo7IntegrationDisabled: true,
    rule001Safe: true,
    verifiedAgainstLiveBo7: false,
    zeroFakeOffsetsGuarantee: true,
    architectureSummary:
      'RESEARCH PROTOTYPE ONLY (NOT A SUPPORTED LOADER). Native BO7 integration remains hard-disabled until Kronos confirms a documented IKronosMapRegistryV1 SDK interface. Use the supported Muse World Registry (Standalone) for active original map verification and the Kronos Developer Request package for official BO7 SDK support.',
    whatIsImplementedNow: [
      'Complete C++20 Map Abstraction Layer (include/bw_map_abstraction.hpp + src/bw_map_registry.cpp) with Rule 001 passthrough for all stock BO7 maps.',
      'Pre-mount 4-tile Havok collision invariant validator (f3Flag == 1, non-empty AABBs) to prevent 0xc0000005 missing-tile crashes.',
      'Fail-closed in-memory .text AOB signature probe (src/bw_engine_signature_probe.cpp) with zero fabricated BO7 memory offsets.',
      'Kronus C-ABI Windows x64 DLL entry point (src/bw_kronus_entrypoint.cpp), CMakeLists.txt, and 5-case C++20 unit test binary.',
    ],
    whatRequiresLivePcVerification: [
      'Compile bw_native_map_abstraction.dll and run bw_map_abstraction_tests.exe on your Windows PC via CMake/MSVC.',
      'Capture the real AOB byte patterns for SV_MapExists, Com_LoadLevelFastFiles, and DB_LoadXAssets from your installed BO7 binary into config/bo7_signatures.json.',
      'Verify exact BO7 XZoneInfo struct layout against live Kronus runtime and upload the private-match load log to Blocker Doctor.',
    ],
    packageFileName: 'Blackwing_BO7_NativeMapAbstraction_Cpp20.zip',
    packageSha256,
    files,
  };

  return { bundle, zipBuffer };
}
