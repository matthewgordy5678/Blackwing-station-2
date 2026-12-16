
@echo off
setlocal
title COD25 - Zombies
cd /d "%~dp0"

set "DD=%~dp0DepotDownloader.exe"
set "DOWNLOAD_DIR=%~dp0."

if not exist "%DD%" (
    echo ERROR: DepotDownloader.exe not found!
    pause
    exit /b 1
)

echo ===================================================
echo        SCRALLY'S COD25 DOWNLOADER - ZOMBIES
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

call :download 4085097 8274763178703616603 || goto :failed
call :download 4085096 5321560636191814492 || goto :failed
call :download 4085079 3873151052960831502 || goto :failed
call :download 4085077 7779915912462183087 || goto :failed
call :download 5092424 4535629253245344069 || goto :failed

goto :success

:download
echo Downloading Depot %~1...
"%DD%" -app 1938090 -depot %~1 -manifest %~2 -dir "%DOWNLOAD_DIR%" -validate -username "%STEAM_USER%" -remember-password %AUTH_ARGS%
exit /b %errorlevel%

:success
echo.
echo ZOMBIES COMPLETED!
echo Download directory: "%DOWNLOAD_DIR%"
pause
exit /b 0

:failed
echo.
echo ZOMBIES DOWNLOAD FAILED!
echo Download directory: "%DOWNLOAD_DIR%"
pause
exit /b 1
