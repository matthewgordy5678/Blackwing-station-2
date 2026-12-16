
@echo off
setlocal
title COD25 - Warzone
cd /d "%~dp0"

set "DD=%~dp0DepotDownloader.exe"
set "DOWNLOAD_DIR=%~dp0."

if not exist "%DD%" (
    echo ERROR: DepotDownloader.exe not found!
    pause
    exit /b 1
)

echo ===================================================
echo        SCRALLY'S COD25 DOWNLOADER - WARZONE
echo ===================================================
echo.
echo You must own the game on Steam to use this tool.
echo.
:auth_choice
echo Choose Steam Guard authentication:
echo   1. Approve on the Steam mobile app
echo   2. Enter a code manually
set /p "AUTH_CHOICE=Select 1 or 2: "
if "%AUTH_CHOICE%"=="1" set "AUTH_ARGS="
if "%AUTH_CHOICE%"=="2" set "AUTH_ARGS=-no-mobile"
if not defined AUTH_CHOICE goto :auth_choice
if not "%AUTH_CHOICE%"=="1" if not "%AUTH_CHOICE%"=="2" goto :auth_choice
echo.
set /p "STEAM_USER=Steam username: "
if not defined STEAM_USER exit /b 1

if not exist "%DOWNLOAD_DIR%" mkdir "%DOWNLOAD_DIR%"

call :download 2278284 4057137807799911775 || goto :failed

goto :success

:download
echo Downloading Depot %~1...
"%DD%" -app 1938090 -depot %~1 -manifest %~2 -dir "%DOWNLOAD_DIR%" -validate -username "%STEAM_USER%" -remember-password %AUTH_ARGS%
exit /b %errorlevel%

:success
echo.
echo WARZONE COMPLETED!
echo Download directory: "%DOWNLOAD_DIR%"
pause
exit /b 0

:failed
echo.
echo WARZONE DOWNLOAD FAILED!
echo Download directory: "%DOWNLOAD_DIR%"
pause
exit /b 1
