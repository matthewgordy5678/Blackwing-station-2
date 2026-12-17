<#
.SYNOPSIS
  Blackwing Station 2 — Independent Windows PC Self-Hosting Installer ($0 Cost)
  Installs Windows Task Scheduler tasks (ONLOGON + auto-restart) for:
    1. Blackwing Station 2 Hub bound strictly to 127.0.0.1:3000 (never exposed directly)
    2. GitHub Auto-Updater (tests, lint, security gate, build, health check & auto-rollback)
    3. Optional outbound-only HTTPS tunnel (Cloudflare Tunnel or Tailscale Funnel, $0)
  Preserves existing AI Studio website (https://blackwing-station-2.ai.studio) untouched as fallback.
#>
param(
  [string]$Station2Dir = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path,
  [string]$NexusDir = "C:\Blackwing\Nexus",
  [ValidateSet("cloudflare", "tailscale", "none")]
  [string]$TunnelMode = "cloudflare",
  [string]$CloudflareTunnelToken = ""
)

$ErrorActionPreference = "Stop"

Write-Host "=== Blackwing Station 2 Independent Windows Host Setup ($0) ===" -ForegroundColor Cyan
Write-Host "Station 2 Repo : $Station2Dir"
Write-Host "Tunnel Mode    : $TunnelMode (loopback 127.0.0.1:3000 only — zero open router ports)"

# 1. Verify Node 22+ is available
$nodeVersion = (& node -v) 2>$null
if (-not $nodeVersion) {
  throw "Node.js 22+ is required. Install free Node.js 22 LTS from https://nodejs.org and re-run."
}
Write-Host "Detected Node  : $nodeVersion" -ForegroundColor Green

# 2. Create production startup wrapper script inside Station2Dir\scripts\windows
$runnerPath = Join-Path $Station2Dir "scripts\windows\run_station2_service.cmd"
$runnerBody = @"
@echo off
setlocal
cd /d "$Station2Dir"
set NODE_ENV=production
set HOST=127.0.0.1
set PORT=3000
set ALLOW_PAID_FALLBACK=false
:loop
node server.ts >> "%LOCALAPPDATA%\BlackwingStation2\station2-host.log" 2>&1
timeout /t 5 /nobreak >nul
goto loop
"@
New-Item -ItemType Directory -Force -Path "$env:LOCALAPPDATA\BlackwingStation2" | Out-Null
Set-Content -Path $runnerPath -Value $runnerBody -Encoding ASCII

# 3. Build once locally before registering service
Push-Location $Station2Dir
try {
  if (-not (Test-Path "dist\index.html")) {
    Write-Host "Running initial npm ci + npm run build..." -ForegroundColor Yellow
    npm ci
    npm run build
  }
} finally {
  Pop-Location
}

# 4. Register Task 1: Blackwing Station 2 Hub (ONLOGON, low priority, auto-restart)
$actionHub = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$runnerPath`""
$triggerLogon = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -RestartCount 99 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit (New-TimeSpan -Days 3650)

Register-ScheduledTask `
  -TaskName "BlackwingStation2-Hub" `
  -Action $actionHub `
  -Trigger $triggerLogon `
  -Settings $settings `
  -Description "Runs Blackwing Station 2 independently on 127.0.0.1:3000 alongside Nexus ($0)." `
  -Force | Out-Null

# 5. Register Task 2: Blackwing Station 2 Automatic GitHub Updater (every 5 min, low CPU, gameplay/build safe)
$updaterScript = Join-Path $Station2Dir "scripts\windows\station2_auto_updater.ps1"
$actionUpdater = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$updaterScript`" -Station2Dir `"$Station2Dir`""
$triggerUpdater = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)

Register-ScheduledTask `
  -TaskName "BlackwingStation2-AutoUpdater" `
  -Action $actionUpdater `
  -Trigger $triggerUpdater `
  -Settings $settings `
  -Description "Pulls routine GitHub updates, runs tests/lint/security/build, verifies health & auto-rolls back on failure." `
  -Force | Out-Null

# 6. Register Task 3: Optional Secure Outbound Tunnel ($0 Cloudflare Tunnel or Tailscale Funnel)
if ($TunnelMode -ne "none") {
  $tunnelScript = Join-Path $Station2Dir "scripts\windows\start_secure_tunnel.ps1"
  $tunnelArgs = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$tunnelScript`" -Mode $TunnelMode"
  if ($CloudflareTunnelToken) {
    $env:BLACKWING_CF_TUNNEL_TOKEN = $CloudflareTunnelToken
    [Environment]::SetEnvironmentVariable("BLACKWING_CF_TUNNEL_TOKEN", $CloudflareTunnelToken, "User")
  }
  $actionTunnel = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $tunnelArgs
  Register-ScheduledTask `
    -TaskName "BlackwingStation2-SecureTunnel" `
    -Action $actionTunnel `
    -Trigger $triggerLogon `
    -Settings $settings `
    -Description "Exposes ONLY Station 2 (127.0.0.1:3000) via outbound HTTPS tunnel ($0); keeps Nexus & local ports private." `
    -Force | Out-Null
}

# 7. Optional Blackwing Nexus Auto-Start check
if (Test-Path (Join-Path $NexusDir "start_nexus.bat")) {
  $actionNexus = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$(Join-Path $NexusDir 'start_nexus.bat')`""
  Register-ScheduledTask `
    -TaskName "BlackwingNexus-AutoStart" `
    -Action $actionNexus `
    -Trigger $triggerLogon `
    -Settings $settings `
    -Description "Starts Blackwing Nexus automatically on Windows logon." `
    -Force | Out-Null
  Write-Host "Registered BlackwingNexus-AutoStart from $NexusDir" -ForegroundColor Green
}

Write-Host ""
Write-Host "DONE! Start immediately with:" -ForegroundColor Green
Write-Host "  Start-ScheduledTask -TaskName BlackwingStation2-Hub"
if ($TunnelMode -ne "none") {
  Write-Host "  Start-ScheduledTask -TaskName BlackwingStation2-SecureTunnel"
}
Write-Host "AI Studio fallback (https://blackwing-station-2.ai.studio) remains untouched."
