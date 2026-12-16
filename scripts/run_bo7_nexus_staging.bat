@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
set "REPO_DIR=C:\BO7 Kronos"
if not "%~1"=="" set "REPO_DIR=%~1"

echo [Blackwing] Running P0 Isolated Staging, DeepSeek Reconciler, Muse Audit, and Giant/Mustafar Prep...
py -3 "%SCRIPT_DIR%..\compiler_tools\python\bw_bo7_nexus_integration_runner.py" --mode all --repo-dir "%REPO_DIR%" --out-packet "%SCRIPT_DIR%blackwing_nexus_packet.json"
if errorlevel 1 (
  echo [Blackwing] One or more integration checks failed. Review output above.
  exit /b 1
)
echo [Blackwing] All integration checks passed. Nexus packet saved to "%SCRIPT_DIR%blackwing_nexus_packet.json"
endlocal
