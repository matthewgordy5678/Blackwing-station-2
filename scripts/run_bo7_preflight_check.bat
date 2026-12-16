@echo off
setlocal
echo ====================================================================
echo  Blackwing Station 2 — BO7 Kronos Mod Preflight Scanner
echo  Read-only check: scripts/compiled, Lua dvars/mouse, GSC calls, 32-slot cap
echo ====================================================================
if "%~1"=="" (
  echo Usage:
  echo   run_bo7_preflight_check.bat "C:\BO7 Kronos\cod25\kronos\mods\blackwing_station2_tools"
  exit /b 1
)
py -3 "%~dp0bw_bo7_preflight_check.py" "%~1"
exit /b %ERRORLEVEL%
