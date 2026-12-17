/**
 * Blackwing Independent Original Map & Game Blocker Solver Kit Generator.
 *
 * Produces concrete, Rule-001-safe, $0-spend candidate/experimental artifacts for
 * Matthew's Windows PC (C:\BO7 Kronos) targeting:
 *  - Blocker #1 & #2: Experimental independent original map scaffold + native world compiler contracts
 *  - Blocker #4: Experimental transparent materials probe matrix (glass, foliage, water, decals)
 *  - Blocker #5: Read-only preview-by-default compiler storage guard with SHA-256 rollback manifest
 *  - Blocker #6: Experimental map-switcher Lua harness (no invented/unverified engine console commands)
 *  - Blocker #8: Experimental RTX 3060 12GB (60–120 FPS) LOD & draw-call budget config
 *  - Blocker #10: Codex 1–30 & Collective connectivity audit script (PowerShell)
 *
 * Honesty & safety guarantee:
 *  - Never claims independent native map loading is verified without live BO7 runtime evidence.
 *  - Never uses destructive or filename-flattening `-Force` overwrites when archiving cache files.
 *  - Never emits unverified/invented BO7 engine console commands (such as `unload_custom_zone`).
 *  - Never fakes live BO7 gameplay verification (#9) or bypasses Ghosts security clearance (#3).
 */

export interface SolverKitArtifact {
  path: string;
  blockerRanks: number[];
  contractStatus: 'EXPERIMENTAL_UNVERIFIED_CONTRACT' | 'READ_ONLY_AUDIT_SCRIPT' | 'SAFE_PREVIEW_AND_ROLLBACK_SCRIPT';
  verifiedAgainstLiveBo7: boolean;
  purpose: string;
  content: string;
}

export interface GameBlockerSolverKit {
  generatedAt: string;
  mapId: string;
  rule001Verified: boolean;
  zeroSpendLocked: boolean;
  independentNativeLoadVerified: false;
  verifiedAgainstLiveBo7: false;
  experimentalContractsNotice: string;
  honestyNotice: string;
  addressedBlockers: number[];
  requiresPcOrReviewBlockers: number[];
  artifacts: SolverKitArtifact[];
}

export function buildIndependentMapSolverKit(mapIdRaw = 'bw_independent_original_01'): GameBlockerSolverKit {
  const safeMapId =
    mapIdRaw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/^_+|_+$/g, '') || 'bw_independent_original_01';

  const zoneManifest = {
    schema: 'BW-NATIVE-WORLD/1',
    contractStatus: 'EXPERIMENTAL_UNVERIFIED_CONTRACT',
    verifiedAgainstLiveBo7: false,
    independentNativeLoadVerified: false,
    requiresLiveBo7RuntimeEvidence: true,
    targetGoal: 'independent_native_load_pending_runtime_evidence',
    mapId: safeMapId,
    hostMapFallback: null,
    rule001StockEditsAllowed: false,
    compression: 'Kraken',
    collisionContract: {
      contractStatus: 'EXPERIMENTAL_UNVERIFIED_CONTRACT',
      verifiedAgainstLiveBo7: false,
      tileCount: 4,
      f3Flag: 1,
      forbidNullTiles: true,
      preventsCrashSignature: '0xc0000005 (collision: 4 tiles were missing from built worlds)',
      tiles: [
        { tileIndex: 0, boundsMin: [-2048, -2048, -256], boundsMax: [0, 0, 1024], flags: 1 },
        { tileIndex: 1, boundsMin: [0, -2048, -256], boundsMax: [2048, 0, 1024], flags: 1 },
        { tileIndex: 2, boundsMin: [-2048, 0, -256], boundsMax: [0, 2048, 1024], flags: 1 },
        { tileIndex: 3, boundsMin: [0, 0, -256], boundsMax: [2048, 2048, 1024], flags: 1 },
      ],
    },
    navmeshContract: {
      contractStatus: 'EXPERIMENTAL_UNVERIFIED_CONTRACT',
      verifiedAgainstLiveBo7: false,
      format: 'scr_parts_v1',
      tileBuffers: 4,
      clustersE2: 55,
      recordsE4: 54,
      traversalLinksE5: 501,
      minWalkableSlopeDeg: 45,
      agentRadiusUnits: 16,
      agentHeightUnits: 72,
    },
    streamingContract: {
      contractStatus: 'EXPERIMENTAL_UNVERIFIED_CONTRACT',
      verifiedAgainstLiveBo7: false,
      maxResidentZones: 3,
      maxZoneMemoryGb: 1.6,
      asyncStreamRadiusUnits: 3200,
    },
  };

  const transparentMaterialsProbe = {
    schema: 'BW-MAT-PROBE/1',
    contractStatus: 'EXPERIMENTAL_UNVERIFIED_CONTRACT',
    verifiedAgainstLiveBo7: false,
    blockerRank: 4,
    targetCompiler: 'BO7 Native Material Compiler',
    probes: [
      {
        surface: 'glass',
        blendMode: 'alpha_blend',
        depthWrite: false,
        twoSided: true,
        normalMapPacking: 'BC5_RG',
        specularEnvProbe: true,
      },
      {
        surface: 'foliage',
        blendMode: 'alpha_test',
        alphaCutoff: 0.45,
        depthWrite: true,
        twoSided: true,
        normalMapPacking: 'BC5_RG',
      },
      {
        surface: 'water',
        blendMode: 'refraction_alpha_blend',
        depthWrite: false,
        twoSided: false,
        animatedNormalScroll: [0.02, -0.015],
        normalMapPacking: 'BC5_RG',
      },
      {
        surface: 'decals',
        blendMode: 'deferred_decal_blend',
        depthWrite: false,
        polygonOffsetBias: -1,
        normalMapPacking: 'BC5_RG',
      },
    ],
  };

  const fpsBudgetConfig = {
    schema: 'BW-RTX3060-FPS-BUDGET/1',
    contractStatus: 'EXPERIMENTAL_UNVERIFIED_CONTRACT',
    verifiedAgainstLiveBo7: false,
    blockerRank: 8,
    hardwareProfile: {
      gpu: 'NVIDIA RTX 3060 12GB',
      cpu: 'Intel Core i7-12700F',
      ramGb: 48,
    },
    targets: {
      minimumFps: 60,
      targetMinFps: 90,
      targetMaxFps: 120,
      onePercentLowMinFps: 55,
    },
    budgets: {
      maxActiveTriangles: 950000,
      maxDrawCalls: 1650,
      maxVramGb: 8.5,
      maxResidentZones: 3,
      lodDistancesUnits: { lod0: 750, lod1: 1800, lod2: 3600 },
      enableMaterialBatching: true,
      enableOcclusionCulling: true,
    },
  };

  const mapSwitcherLua = `-- Blackwing Station 2 — Experimental Custom Map Switcher Harness (Blocker #6)
-- CONTRACT STATUS: EXPERIMENTAL_UNVERIFIED_CONTRACT (verifiedAgainstLiveBo7 = false)
-- Rule 001 Safe: Lives strictly under mods/blackwing_menu/lua/ (never modifies stock BO7 files).
-- HONESTY NOTE: Unverified BO7 console commands have been intentionally removed.
-- Do NOT invoke undocumented engine zone-unload commands until verified against live BO7 Kronos runtime APIs.
local BWMapSwitcher = {}
BWMapSwitcher.contractStatus = "EXPERIMENTAL_UNVERIFIED_CONTRACT"
BWMapSwitcher.verifiedAgainstLiveBo7 = false
BWMapSwitcher.currentCustomMap = nil
BWMapSwitcher.lastRequestedMap = nil
BWMapSwitcher.busy = false

function BWMapSwitcher.ValidateMapId(targetMapId)
  if type(targetMapId) ~= "string" or not targetMapId:match("^[a-zA-Z0-9_]+$") then
    return false, "Invalid custom map identifier (alphanumeric and underscore only)"
  end
  return true, nil
end

function BWMapSwitcher.StageSwitchRequest(targetMapId)
  if BWMapSwitcher.busy then
    return false, "Map transition already in progress"
  end
  local valid, err = BWMapSwitcher.ValidateMapId(targetMapId)
  if not valid then
    return false, err
  end
  BWMapSwitcher.busy = true
  BWMapSwitcher.lastRequestedMap = targetMapId
  -- Intentionally does NOT execute unverified zone-unload or map-switch console commands.
  -- Wire only verified BO7 Kronos runtime transition APIs after live private-match validation.
  BWMapSwitcher.busy = false
  return false, "EXPERIMENTAL_UNVERIFIED: Verified BO7 Kronos no-restart zone transition API required before live execution (staged target: " .. targetMapId .. ")"
end

return BWMapSwitcher
`;

  const independentMapGsc = `// Blackwing Station 2 — Experimental Standalone Original Map Gameplay Scaffold (${safeMapId})
// CONTRACT STATUS: EXPERIMENTAL_UNVERIFIED_CONTRACT (verifiedAgainstLiveBo7 = false)
// Keep scripts/compiled/ EMPTY so BO7 Kronos hashes .gsc natively without stock overrides (Rule 001).
// NOTE: This scaffold has NOT been verified in a live BO7 private match yet.
#using scripts\\core_common\\callbacks_shared;
#using scripts\\core_common\\flag_shared;

#namespace ${safeMapId};

function autoexec init()
{
    level.bw_independent_map = "${safeMapId}";
    level.bw_independent_load_verified = false;
    level.bw_round_number = 1;
    level.bw_coop_enabled = true;
    callback::on_spawned(&on_player_spawned);
    level thread bw_round_loop();
}

function private on_player_spawned()
{
    self endon(#"disconnect");
    self.bw_experimental_spawn = true;
}

function private bw_round_loop()
{
    level endon(#"end_game");
    while (true)
    {
        level flag::wait_till("bw_round_cleared");
        level.bw_round_number++;
        level flag::clear("bw_round_cleared");
        wait(4);
    }
}
`;

  const storageGuardPs1 = `# Blackwing Station 2 — Safe Compiler Storage Guard & SHA-256 Rollback Utility (Blocker #5)
# Rule 001 Safe: Never touches stock BO7 files, originals, or backups.
# Safety guarantees:
#   1) Defaults to READ-ONLY preview mode (-PreviewOnly is active unless -ApplyArchive is passed).
#   2) Never flattens filenames and NEVER overwrites existing files (zero Move-Item -Force overwrites).
#   3) Preserves full relative directory structure inside a unique timestamped archive run folder.
#   4) Writes a SHA-256 rollback_manifest.json and supports verified restoration via -RollbackFromManifest.
param(
  [string]$CacheRoot = "C:\\BO7 Kronos\\blackwing_cache",
  [string]$ArchiveRoot = "C:\\BO7 Kronos\\blackwing_cache_archive",
  [int]$MaxAgeDays = 7,
  [double]$MinFreeGb = 25.0,
  [switch]$PreviewOnly,
  [switch]$ApplyArchive,
  [string]$RollbackFromManifest = ""
)

$ErrorActionPreference = "Stop"

# --- Verified SHA-256 Rollback Mode ---
if (-not [string]::IsNullOrWhiteSpace($RollbackFromManifest)) {
  if (-not (Test-Path -LiteralPath $RollbackFromManifest)) {
    throw "Rollback manifest not found: $RollbackFromManifest"
  }
  $manifest = Get-Content -LiteralPath $RollbackFromManifest -Raw | ConvertFrom-Json
  $restored = 0
  $skipped = 0
  foreach ($entry in $manifest.entries) {
    if (-not (Test-Path -LiteralPath $entry.archivedPath)) {
      Write-Warning "[Rollback] Missing archived file: $($entry.archivedPath)"
      $skipped++
      continue
    }
    $actualHash = (Get-FileHash -LiteralPath $entry.archivedPath -Algorithm SHA256).Hash
    if ($actualHash -ne $entry.sha256) {
      throw "[Rollback ABORTED] SHA-256 mismatch for $($entry.archivedPath). Expected $($entry.sha256), got $actualHash."
    }
    if (Test-Path -LiteralPath $entry.originalPath) {
      Write-Warning "[Rollback] Destination already exists (refusing overwrite): $($entry.originalPath)"
      $skipped++
      continue
    }
    $origDir = Split-Path -Parent $entry.originalPath
    if (-not (Test-Path -LiteralPath $origDir)) {
      New-Item -ItemType Directory -Path $origDir | Out-Null
    }
    Move-Item -LiteralPath $entry.archivedPath -Destination $entry.originalPath
    $restored++
  }
  Write-Host "[Blackwing Storage Guard] SHA-256 verified rollback complete: restored $restored file(s), skipped $skipped."
  exit 0
}

$drive = Get-PSDrive -Name C
$freeGb = [math]::Round($drive.Free / 1GB, 2)
Write-Host "[Blackwing Storage Guard] C: free space = $freeGb GB (target >= $MinFreeGb GB)"

if (-not (Test-Path -LiteralPath $CacheRoot)) {
  Write-Host "[Blackwing Storage Guard] Cache directory not present yet: $CacheRoot"
  exit 0
}

$resolvedCacheRoot = (Resolve-Path -LiteralPath $CacheRoot).Path
$cutoff = (Get-Date).AddDays(-$MaxAgeDays)
$candidates = @(Get-ChildItem -LiteralPath $resolvedCacheRoot -File -Recurse | Where-Object {
  $_.LastWriteTime -lt $cutoff -and $_.Extension -in @(".tmp", ".objcache", ".log", ".bakbuild")
})

$totalBytes = ($candidates | Measure-Object -Property Length -Sum).Sum
if ($null -eq $totalBytes) { $totalBytes = 0 }
$totalMb = [math]::Round($totalBytes / 1MB, 2)

# Default to READ-ONLY preview unless -ApplyArchive is explicitly requested
$isPreview = $PreviewOnly.IsPresent -or (-not $ApplyArchive.IsPresent)
if ($isPreview) {
  Write-Host "[READ-ONLY PREVIEW] Found $($candidates.Count) expired cache file(s) totaling $totalMb MB. No files were moved."
  foreach ($file in $candidates) {
    $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
    $rel = $file.FullName.Substring($resolvedCacheRoot.Length).TrimStart('\\')
    Write-Host ("  [PREVIEW] {0} | {1:N0} bytes | SHA256:{2}" -f $rel, $file.Length, $hash.Substring(0, 16))
  }
  Write-Host "[READ-ONLY PREVIEW] Re-run with -ApplyArchive to safely archive into a timestamped folder with SHA-256 rollback manifest."
  exit 0
}

$runStamp = Get-Date -Format "yyyyMMdd_HHmmss"
$runArchiveDir = Join-Path $ArchiveRoot ("run_" + $runStamp)
if (Test-Path -LiteralPath $runArchiveDir) {
  throw "Archive run directory already exists (refusing overwrite): $runArchiveDir"
}
New-Item -ItemType Directory -Path $runArchiveDir | Out-Null

$manifestEntries = @()
$moved = 0
$skippedExisting = 0

foreach ($file in $candidates) {
  $rel = $file.FullName.Substring($resolvedCacheRoot.Length).TrimStart('\\')
  $dest = Join-Path $runArchiveDir $rel
  if (Test-Path -LiteralPath $dest) {
    Write-Warning "[Skip] Destination already exists (no overwrite allowed): $dest"
    $skippedExisting++
    continue
  }
  $destDir = Split-Path -Parent $dest
  if (-not (Test-Path -LiteralPath $destDir)) {
    New-Item -ItemType Directory -Path $destDir | Out-Null
  }
  $sha256 = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
  Move-Item -LiteralPath $file.FullName -Destination $dest
  $manifestEntries += [PSCustomObject]@{
    relativePath = $rel
    originalPath = $file.FullName
    archivedPath = $dest
    sizeBytes    = $file.Length
    sha256       = $sha256
    archivedAt   = (Get-Date).ToString("o")
  }
  $moved++
}

$manifestPath = Join-Path $runArchiveDir "rollback_manifest.json"
$manifestPayload = [PSCustomObject]@{
  schema       = "BW-STORAGE-ROLLBACK/1"
  createdAt    = (Get-Date).ToString("o")
  cacheRoot    = $resolvedCacheRoot
  archiveRunDir = $runArchiveDir
  fileCount    = $moved
  totalBytes   = $totalBytes
  entries      = $manifestEntries
}
$manifestPayload | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $manifestPath -Encoding UTF8

Write-Host "[Blackwing Storage Guard] Safely archived $moved file(s) ($totalMb MB), skipped $skippedExisting."
Write-Host "[Blackwing Storage Guard] Rollback manifest written to: $manifestPath"
Write-Host "[Blackwing Storage Guard] To restore with SHA-256 verification: .\\bw_compiler_storage_guard.ps1 -RollbackFromManifest '$manifestPath'"
`;

  const codex30AuditPs1 = `# Blackwing Station 2 — AI Workforce Connectivity Audit (Blocker #10)
# Read-only audit: Checks local Nexus, Station 2 Hub, and Codex 1-30 + Collective agent heartbeats ($0 spend).
# Ollama is explicitly excluded from active development assignments.
param(
  [string]$NexusUrl = "http://127.0.0.1:8778/health",
  [string]$HubUrl = "http://127.0.0.1:3000/api/ai-mesh/snapshot"
)

Write-Host "=== Blackwing AI Workforce Connectivity Audit (Read-Only) ==="
try {
  $nexus = Invoke-RestMethod -Uri $NexusUrl -TimeoutSec 4
  Write-Host "[OK] Local Nexus reachable:" ($nexus | ConvertTo-Json -Compress)
} catch {
  Write-Host "[OFFLINE] Local Nexus not reachable at $NexusUrl — start Blackwing Nexus first."
}

try {
  $mesh = Invoke-RestMethod -Uri $HubUrl -TimeoutSec 6
  $activeAgents = $mesh.agents | Where-Object { $_.id -ne "local-ollama" -and $_.excludedFromDevAssignments -ne $true }
  $online = ($activeAgents | Where-Object { $_.connectionStatus -eq "connected" }).Count
  $total = $activeAgents.Count
  Write-Host "[OK] Station 2 AI Mesh (Ollama excluded): $online / $total active agent(s) connected."
  $offlineAgents = $activeAgents | Where-Object { $_.connectionStatus -ne "connected" }
  Write-Host "Disconnected active agents needing heartbeat reconnect:" $offlineAgents.Count
} catch {
  Write-Host "[WARN] Station 2 Hub not reachable at $HubUrl."
}
`;

  return {
    generatedAt: new Date().toISOString(),
    mapId: safeMapId,
    rule001Verified: true,
    zeroSpendLocked: true,
    independentNativeLoadVerified: false,
    verifiedAgainstLiveBo7: false,
    experimentalContractsNotice:
      'All compiler schemas, material probes, FPS budgets, GSC scaffolds, and Lua harnesses in this kit are EXPERIMENTAL_UNVERIFIED_CONTRACT prototypes (verifiedAgainstLiveBo7: false). Independent native map loading is NOT verified until proven with live BO7 runtime evidence on your Windows PC.',
    honestyNotice:
      'Generated Rule-001-safe experimental compiler contracts, read-only preview storage guard with SHA-256 rollback, and connectivity audit tools for your PC. Independent native map loading (#1), live BO7 gameplay verification (#9), and Ghosts security clearance (#3) remain unverified until completed with real PC/runtime evidence.',
    addressedBlockers: [1, 2, 4, 5, 6, 7, 8, 10, 11],
    requiresPcOrReviewBlockers: [1, 2, 3, 6, 9, 12],
    artifacts: [
      {
        path: `maps/${safeMapId}/${safeMapId}.zone.json`,
        blockerRanks: [1, 2],
        contractStatus: 'EXPERIMENTAL_UNVERIFIED_CONTRACT',
        verifiedAgainstLiveBo7: false,
        purpose:
          'EXPERIMENTAL (unverified against live BO7): Candidate native zone manifest (independentNativeLoadVerified: false, 4-tile Havok collision f3=1, scr_parts navmesh, streaming budgets)',
        content: JSON.stringify(zoneManifest, null, 2),
      },
      {
        path: `maps/${safeMapId}/scripts/zm_${safeMapId}.gsc`,
        blockerRanks: [1, 7],
        contractStatus: 'EXPERIMENTAL_UNVERIFIED_CONTRACT',
        verifiedAgainstLiveBo7: false,
        purpose:
          'EXPERIMENTAL (unverified against live BO7): Candidate Zombies/Extinction round & co-op gameplay script scaffold (Rule 001 safe, scripts/compiled/ stays empty)',
        content: independentMapGsc,
      },
      {
        path: 'tools/bw_transparent_material_probe.json',
        blockerRanks: [4],
        contractStatus: 'EXPERIMENTAL_UNVERIFIED_CONTRACT',
        verifiedAgainstLiveBo7: false,
        purpose:
          'EXPERIMENTAL (unverified against live BO7): Transparent material shader/blend-state probe matrix for glass, foliage, water, and decals',
        content: JSON.stringify(transparentMaterialsProbe, null, 2),
      },
      {
        path: 'scripts/bw_compiler_storage_guard.ps1',
        blockerRanks: [5],
        contractStatus: 'SAFE_PREVIEW_AND_ROLLBACK_SCRIPT',
        verifiedAgainstLiveBo7: false,
        purpose:
          'Read-only preview-by-default compiler cache guard (-PreviewOnly default, collision-safe timestamped archiving with -ApplyArchive, zero -Force overwrite, verified SHA-256 -RollbackFromManifest)',
        content: storageGuardPs1,
      },
      {
        path: 'mods/blackwing_menu/lua/bw_map_switcher_hook.lua',
        blockerRanks: [6],
        contractStatus: 'EXPERIMENTAL_UNVERIFIED_CONTRACT',
        verifiedAgainstLiveBo7: false,
        purpose:
          'EXPERIMENTAL (unverified against live BO7): Safe custom map switcher validation harness — unverified console commands intentionally omitted until BO7 runtime APIs are confirmed',
        content: mapSwitcherLua,
      },
      {
        path: 'tools/bw_rtx3060_fps_budget.json',
        blockerRanks: [8],
        contractStatus: 'EXPERIMENTAL_UNVERIFIED_CONTRACT',
        verifiedAgainstLiveBo7: false,
        purpose:
          'EXPERIMENTAL (unverified against live BO7): RTX 3060 12GB (60–120 FPS) triangle, draw-call, VRAM, and 3-tier LOD budget profile',
        content: JSON.stringify(fpsBudgetConfig, null, 2),
      },
      {
        path: 'scripts/bw_codex30_connectivity_audit.ps1',
        blockerRanks: [10, 11],
        contractStatus: 'READ_ONLY_AUDIT_SCRIPT',
        verifiedAgainstLiveBo7: false,
        purpose:
          'Read-only live Nexus + Station 2 + Codex 1–30 workforce connectivity audit script (Ollama excluded)',
        content: codex30AuditPs1,
      },
    ],
  };
}
