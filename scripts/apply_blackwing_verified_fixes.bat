@echo off
setlocal
set "ROOT=%~1"
if "%ROOT%"=="" set "ROOT=C:\BO7 Kronos"

echo ================================================================
echo  Blackwing Tools — Apply & Verify 3 Station 2 Python Tool Fixes
echo  Root: %ROOT%
echo ================================================================
echo.

where py >nul 2>nul
if %ERRORLEVEL%==0 (
  py -3 "%~dp0apply_blackwing_verified_fixes.py" --root "%ROOT%" %2 %3
) else (
  python "%~dp0apply_blackwing_verified_fixes.py" --root "%ROOT%" %2 %3
)

if %ERRORLEVEL% NEQ 0 (
  echo.
  echo [FAILED] Patch apply/verification did not pass. Any backups were restored.
  pause
  exit /b %ERRORLEVEL%
)

echo.
echo [SUCCESS] All 3 Blackwing tool fixes applied and verified!
pause
