@echo off
setlocal
echo ================================================================
echo  Blackwing Station 2 — BO7 Zone Builder & Kronos Mod CLI
echo ================================================================
echo.
if "%~1"=="" (
  echo Examples:
  echo   run_bo7_zone_builder.bat inspect "C:\BO7 Kronos\cod25\zm_sat_firefly.ff"
  echo   run_bo7_zone_builder.bat check-32-slot "C:\BO7 Kronos\cod25"
  echo   run_bo7_zone_builder.bat build-kronos-mod --out "C:\BO7 Kronos\staged\blackwing_station2_tools" --map zm_sat_firefly --max-players 18
  echo   run_bo7_zone_builder.bat replace-asset "C:\BO7 Kronos\cod25\zm_sat_firefly.ff" --name zm_bw_custom --replace 0102030405060708=payload.bin --oodle "C:\BO7 Kronos\cod25\oo2core_8_win64.dll" --compress 6 --out "C:\BO7 Kronos\staged\zm_bw_custom.ff"
  echo.
  pause
  exit /b 0
)

where py >nul 2>nul
if %ERRORLEVEL%==0 (
  py -3.15 "%~dp0bw_bo7_zone_builder.py" %*
  if %ERRORLEVEL% NEQ 0 py -3 "%~dp0bw_bo7_zone_builder.py" %*
) else (
  python "%~dp0bw_bo7_zone_builder.py" %*
)
