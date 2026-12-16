@echo off
setlocal
echo ====================================================================
echo  Blackwing Station 2 - P0 Local Integration Runner (Steps 1-13)
echo  Rule 001 Active (Read-Only Stock) | $0 Spend | Zero Deletions
echo ====================================================================
echo.

set "REPO_DIR=%~dp0.."
set "BO7_ROOT=C:\BO7 Kronos"
set "STATION1_DIR=C:\BO7 Kronos\Blackwing_Station_1"
set "DRIVE_DIR=G:\My Drive\Blackwing"
set "BACKUP_ROOT=C:\BO7 Kronos\backups"
set "BO3_DIR=D:\SteamLibrary\steamapps\common\Call of Duty Black Ops III 455130"
set "PUSH_URL=http://localhost:3000"

py -3 "%REPO_DIR%\scripts\bw_p0_local_integration_orchestrator.py" ^
  --bo7-root "%BO7_ROOT%" ^
  --station1-dir "%STATION1_DIR%" ^
  --drive-dir "%DRIVE_DIR%" ^
  --backup-root "%BACKUP_ROOT%" ^
  --tools-root "%BO7_ROOT%" ^
  --bo3-dir "%BO3_DIR%" ^
  --probe ^
  --push-url "%PUSH_URL%" ^
  --out "%REPO_DIR%\p0_local_integration_report.json"

if errorlevel 1 (
  echo.
  echo [WARN] Python 'py -3' returned an error. Trying 'python'...
  python "%REPO_DIR%\scripts\bw_p0_local_integration_orchestrator.py" ^
    --bo7-root "%BO7_ROOT%" ^
    --station1-dir "%STATION1_DIR%" ^
    --drive-dir "%DRIVE_DIR%" ^
    --backup-root "%BACKUP_ROOT%" ^
    --tools-root "%BO7_ROOT%" ^
    --bo3-dir "%BO3_DIR%" ^
    --probe ^
    --push-url "%PUSH_URL%" ^
    --out "%REPO_DIR%\p0_local_integration_report.json"
)

echo.
echo Finished! Report written to p0_local_integration_report.json.
echo Any extracted 6-contract evidence can also be uploaded directly in Compiler Center.
pause
endlocal
