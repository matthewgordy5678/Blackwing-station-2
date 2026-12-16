@echo off
setlocal
echo =======================================================================
echo   Blackwing Station 2 — All 60+ Tools BO7 Scanner & Safe Upgrader
echo =======================================================================
set "TOOLS_DIR=%~1"
if "%TOOLS_DIR%"=="" set "TOOLS_DIR=C:\BO7 Kronos\tools"

set "DRIVE_OUT=G:\My Drive\Blackwing\blackwing_all_tools_manifest.json"
if not exist "G:\My Drive\Blackwing" set "DRIVE_OUT=%~dp0..\blackwing_all_tools_manifest.json"

echo Scanning: "%TOOLS_DIR%"
echo Manifest: "%DRIVE_OUT%"
echo.

if /I "%~2"=="--upgrade" (
  echo [MODE] Applying AST-verified BO7 upgrades with automatic backup + rollback .bat...
  py -3 "%~dp0bw_bo7_upgrade_all_tools.py" --tools-dir "%TOOLS_DIR%" --upgrade --manifest-out "%DRIVE_OUT%" --patch-out "%~dp0..\blackwing_all_tools_bo7_upgrades.patch"
) else (
  echo [MODE] Read-only BO7 audit + manifest export ^(pass --upgrade as 2nd arg to apply fixes^)
  py -3 "%~dp0bw_bo7_upgrade_all_tools.py" --tools-dir "%TOOLS_DIR%" --manifest-out "%DRIVE_OUT%" --patch-out "%~dp0..\blackwing_all_tools_bo7_upgrades.patch"
)
endlocal
