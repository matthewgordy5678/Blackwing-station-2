@echo off
setlocal

echo ============================================================================
echo  Starting Blackwing Station 2 — Blocker Command Center (http://localhost:3000)
echo ============================================================================

if not exist "node_modules" (
  echo [INFO] node_modules missing. Running scripts\install_windows.bat first...
  call "%~dp0install_windows.bat"
  if errorlevel 1 exit /b 1
)

set PORT=3000
set ALLOW_PAID_FALLBACK=false
echo [INFO] Paid Gemini fallback is strictly DISABLED ($0 spend policy).
echo [INFO] Press Ctrl+C to stop the server.
call npm run dev
endlocal
