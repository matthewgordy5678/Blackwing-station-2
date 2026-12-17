<#
.SYNOPSIS
  Blackwing Station 2 — Automatic GitHub Updater with Safety Gates & Auto-Rollback ($0)
  - Never interrupts active BO7 gameplay (bo7Running) or PC compilation jobs (linkerLock).
  - Blocks security-sensitive commits (auth, Firestore rules, permissions, workflows) until explicitly Owner-approved.
  - Runs npm ci, npm run lint, npm test, npm run build, restarts local hub, verifies live health, and auto-rolls back on failure.
  - Keeps CPU/RAM minimal (exits in <2 seconds when no new GitHub commits exist).
#>
param(
  [string]$Station2Dir = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path,
  [string]$Branch = "main",
  [string]$LocalHubUrl = "http://127.0.0.1:3000"
)

$ErrorActionPreference = "Stop"
$logFile = Join-Path "$env:LOCALAPPDATA\BlackwingStation2" "auto-updater.log"
New-Item -ItemType Directory -Force -Path (Split-Path $logFile) | Out-Null

function Write-Log([string]$msg) {
  $line = "$(Get-Date -Format o) [Station2-AutoUpdater] $msg"
  Add-Content -Path $logFile -Value $line
  Write-Host $line
}

# 1. Check active BO7 gameplay & PC compilation lock before touching anything
try {
  $status = Invoke-RestMethod -Uri "$LocalHubUrl/api/command-center/cicd/status" -TimeoutSec 5
  if ($status.activeSessionGuard.activeGameplayRunning -or $status.activeSessionGuard.activeBuildRunning) {
    Write-Log "DEFERRED: Active BO7 gameplay or PC linker compilation detected. Skipping update cleanly."
    exit 0
  }
} catch {
  Write-Log "Local hub health check unreachable before pull (continuing to verify git state)."
}

Push-Location $Station2Dir
try {
  git fetch origin $Branch --quiet
  $localSha = (git rev-parse HEAD).Trim()
  $remoteSha = (git rev-parse "origin/$Branch").Trim()

  if ($localSha -eq $remoteSha) {
    exit 0
  }

  Write-Log "New GitHub commit detected: $localSha -> $remoteSha"

  # 2. Check for security-sensitive file changes (require individual Owner approval)
  $changedFiles = git diff --name-only "$localSha..$remoteSha"
  $securitySensitivePattern = '^(firestore\.rules|firebase-applet-config\.json|server/firebaseAuthVerifier\.ts|server/collaboratorStore\.ts|\.github/workflows/|security_spec\.md)'
  $sensitiveHits = $changedFiles | Where-Object { $_ -match $securitySensitivePattern }

  if ($sensitiveHits -and $env:BLACKWING_OWNER_SECURITY_APPROVAL_SHA -ne $remoteSha) {
    Write-Log "HELD FOR OWNER APPROVAL: Security-sensitive files changed ($($sensitiveHits -join ', ')). Set BLACKWING_OWNER_SECURITY_APPROVAL_SHA=$remoteSha after reviewing."
    exit 0
  }

  # 3. Preserve rollback checkpoint & apply routine update
  $prevSha = $localSha
  git checkout $Branch --quiet
  git merge --ff-only "origin/$Branch"

  $env:ALLOW_PAID_FALLBACK = "false"
  Write-Log "Running npm ci, lint, test & production build..."
  npm ci --prefer-offline --no-audit
  npm run lint
  npm test
  npm run build

  # 4. Restart local Station 2 Windows Scheduled Task cleanly
  Write-Log "Restarting BlackwingStation2-Hub service..."
  try {
    Stop-ScheduledTask -TaskName "BlackwingStation2-Hub" -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    Start-ScheduledTask -TaskName "BlackwingStation2-Hub"
    Start-Sleep -Seconds 4
  } catch {
    Write-Log "Scheduled task restart notice: $($_.Exception.Message)"
  }

  # 5. Live health verification
  node (Join-Path $Station2Dir "scripts\verify_deployment_health.mjs") --url "$LocalHubUrl"
  Write-Log "SUCCESS: Automatically updated and verified Blackwing Station 2 at $remoteSha ($0 spend)."
} catch {
  Write-Log "FAILURE: $($_.Exception.Message) — Triggering AUTOMATIC ROLLBACK to $prevSha!"
  if ($prevSha) {
    git reset --hard $prevSha
    npm run build
    try {
      Stop-ScheduledTask -TaskName "BlackwingStation2-Hub" -ErrorAction SilentlyContinue
      Start-Sleep -Seconds 2
      Start-ScheduledTask -TaskName "BlackwingStation2-Hub"
    } catch {}
    Write-Log "ROLLBACK COMPLETE: Restored previous healthy commit $prevSha."
  }
  exit 1
} finally {
  Pop-Location
}
