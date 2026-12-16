@echo off
setlocal enabledelayedexpansion

echo ============================================================================
echo  Blackwing Station 2 — Blocker Command Center (Non-Destructive Installer)
echo  Target: C:\BO7 Kronos\integrations\blackwing-blocker-command-center\
echo ============================================================================

REM Guard: Never run inside stock BO7 game directory or overwrite Station 2 core
if exist "cod25.exe" (
  echo [BLOCKED] Stock BO7 executable detected in current folder.
  echo Extract this package into C:\BO7 Kronos\integrations\blackwing-blocker-command-center\ instead.
  exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 20+ is required. Install Node.js LTS and re-run this script.
  exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Detected Node.js %NODE_VER%

if not exist ".env" (
  if exist ".env.example" (
    copy ".env.example" ".env" >nul
    echo [OK] Created local .env from .env.example (edit locally; never commit).
  )
) else (
  echo [OK] Preserved existing local .env file.
)

echo [INFO] Installing npm dependencies (zero paid services)...
call npm install
if errorlevel 1 (
  echo [ERROR] npm install failed.
  exit /b 1
)

echo [INFO] Running offline automated test suite...
call npm test
if errorlevel 1 (
  echo [WARN] Some tests failed. Review output above before starting.
  exit /b 1
)

echo [INFO] Verifying production build...
call npm run build
if errorlevel 1 (
  echo [ERROR] Production build failed.
  exit /b 1
)

echo ============================================================================
echo  Installation complete. Run scripts\start_command_center.bat to launch.
echo ============================================================================
endlocal
