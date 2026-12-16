
@echo off
setlocal
title COD25 - Download Everything
cd /d "%~dp0"

set "DD=%~dp0DepotDownloader.exe"
set "DOWNLOAD_DIR=%~dp0."

if not exist "%DD%" (
    echo ERROR: DepotDownloader.exe not found!
    pause
    exit /b 1
)

echo ====================================================
echo   SCRALLY'S COD25 DOWNLOADER - THE YOINKY SPLOINKY
echo ====================================================
echo.
echo You must own the game on Steam to use this tool.
echo.
echo This will download:
echo   Warzone
echo   Campaign
echo   Multiplayer
echo   Zombies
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

echo.
echo ================= WARZONE =================
call :download 2278284 4057137807799911775 || goto :failed

echo.
echo ================= CAMPAIGN =================
call :download 4098669 6526385639908902861 || goto :failed
call :download 4098668 70898899935997720 || goto :failed
call :download 4085132 2186653859153498824 || goto :failed
call :download 5092426 4988215358019026924 || goto :failed
call :download 4085129 6368288161973800695 || goto :failed

echo.
echo ================= MULTIPLAYER =================
call :download 4085128 4481592489556551884 || goto :failed
call :download 4085127 6329265834529252883 || goto :failed
call :download 4085111 7609476797596275912 || goto :failed
call :download 4085098 6211860833867871078 || goto :failed
call :download 5092425 1355830956517463092 || goto :failed

echo.
echo ================= ZOMBIES =================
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
echo ==================================================
echo             ALL DOWNLOADS COMPLETED!
echo ==================================================
echo Download directory: "%DOWNLOAD_DIR%"
pause
exit /b 0

:failed
echo.
echo ==================================================
echo                DOWNLOAD FAILED!
echo ==================================================
echo The script stopped after a depot failed.
echo Download directory: "%DOWNLOAD_DIR%"
pause
exit /b 1
