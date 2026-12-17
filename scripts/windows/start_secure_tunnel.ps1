<#
.SYNOPSIS
  Blackwing Station 2 — Secure Outbound HTTPS Tunnel ($0 Cost)
  Exposes ONLY http://127.0.0.1:3000 to your phone & remote PCs.
  Keeps Blackwing Nexus, BO7 files, and all other local PC ports 100% private (zero open router ports).
#>
param(
  [ValidateSet("cloudflare", "tailscale")]
  [string]$Mode = "cloudflare",
  [int]$LocalPort = 3000
)

$ErrorActionPreference = "Stop"

if ($Mode -eq "cloudflare") {
  $cf = Get-Command cloudflared -ErrorAction SilentlyContinue
  if (-not $cf) {
    Write-Error "cloudflared not found. Install free via: winget install Cloudflare.cloudflared"
  }
  $token = $env:BLACKWING_CF_TUNNEL_TOKEN
  if ($token) {
    Write-Host "Starting named Cloudflare Tunnel ($0 permanent HTTPS URL) -> http://127.0.0.1:$LocalPort" -ForegroundColor Green
    & cloudflared tunnel --no-autoupdate run --token $token
  } else {
    Write-Host "Starting Quick Cloudflare Tunnel ($0 temporary HTTPS URL) -> http://127.0.0.1:$LocalPort" -ForegroundColor Yellow
    Write-Host "Tip: Create a free named tunnel in Cloudflare Zero Trust & set BLACKWING_CF_TUNNEL_TOKEN for a permanent address."
    & cloudflared tunnel --no-autoupdate --url "http://127.0.0.1:$LocalPort"
  }
} else {
  $ts = Get-Command tailscale -ErrorAction SilentlyContinue
  if (-not $ts) {
    Write-Error "tailscale not found. Install free via: winget install Tailscale.Tailscale"
  }
  Write-Host "Enabling Tailscale Funnel ($0 permanent *.ts.net HTTPS URL) -> http://127.0.0.1:$LocalPort" -ForegroundColor Green
  & tailscale funnel --bg $LocalPort
}
