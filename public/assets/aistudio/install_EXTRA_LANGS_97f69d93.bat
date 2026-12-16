
@echo off
setlocal EnableExtensions
title COD25 - Language Downloader
cd /d "%~dp0"

set "DD=%~dp0DepotDownloader.exe"
set "DOWNLOAD_DIR=%~dp0."

if not exist "%DD%" (
    echo ERROR: DepotDownloader.exe not found!
    pause
    exit /b 1
)

if not exist "%DOWNLOAD_DIR%" mkdir "%DOWNLOAD_DIR%"

echo ===================================================
echo       SCRALLY'S COD25 DOWNLOADER - LANGUAGES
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

:menu
cls
echo ==================================================
echo             COD25 - SELECT LANGUAGE
echo ==================================================
echo.
echo  1. Italian
echo  2. Spanish (European)
echo  3. Spanish (Latin American)
echo  4. French
echo  5. German
echo  6. Polish
echo  7. Portuguese (Brazil)
echo  8. Russian
echo  9. Arabic
echo 10. Korean
echo 11. Japanese
echo 12. Chinese (Simplified)
echo 13. Chinese (Traditional)
echo 14. Thai
echo.
echo  0. Exit
echo.
set /p "CHOICE=Select a language: "

if "%CHOICE%"=="0" exit /b 0
if "%CHOICE%"=="1" goto :italian
if "%CHOICE%"=="2" goto :spanish_eu
if "%CHOICE%"=="3" goto :spanish_latam
if "%CHOICE%"=="4" goto :french
if "%CHOICE%"=="5" goto :german
if "%CHOICE%"=="6" goto :polish
if "%CHOICE%"=="7" goto :portuguese
if "%CHOICE%"=="8" goto :russian
if "%CHOICE%"=="9" goto :arabic
if "%CHOICE%"=="10" goto :korean
if "%CHOICE%"=="11" goto :japanese
if "%CHOICE%"=="12" goto :chinese_s
if "%CHOICE%"=="13" goto :chinese_t
if "%CHOICE%"=="14" goto :thai

echo.
echo Invalid selection!
pause
goto :menu

:italian
call :download 4098665 3722002992346234916 || goto :failed
call :download 2278288 1856890904760248562 || goto :failed
call :download 1938096 5320454335404488233 || goto :failed
call :download 4085093 2799534235224287311 || goto :failed
call :download 4085124 7416230853127747337 || goto :failed
goto :completed

:spanish_eu
call :download 4085123 2641092487233374007 || goto :failed
call :download 4085092 1221215426539261078 || goto :failed
call :download 1938097 8538886908680449359 || goto :failed
call :download 2278289 3895107258877174280 || goto :failed
call :download 4098664 5363862101053351994 || goto :failed
goto :completed

:spanish_latam
call :download 4085119 5842699432237208389 || goto :failed
call :download 4085088 1777388116841270379 || goto :failed
call :download 1962664 2077392998675736848 || goto :failed
call :download 2228971 4048505656804721158 || goto :failed
call :download 4098661 6713210238337038157 || goto :failed
goto :completed

:french
call :download 4085126 8539228801015406691 || goto :failed
call :download 4085095 7624564147129433540 || goto :failed
call :download 1938094 5057772349641266072 || goto :failed
call :download 4098667 6747148847787052336 || goto :failed
call :download 2278286 8546673368606133484 || goto :failed
goto :completed

:polish
call :download 4085135 689875198990458448 || goto :failed
call :download 2228976 4124185823227990343 || goto :failed
call :download 1962669 4706784482187741826 || goto :failed
call :download 4085083 7995869061409690505 || goto :failed
call :download 4085114 3896098903450736410 || goto :failed
goto :completed

:portuguese
call :download 4098662 8013577166048479842 || goto :failed
call :download 2170979 1950689207524516642 || goto :failed
call :download 1938099 2136262248433500198 || goto :failed
call :download 4085089 404908195939882504 || goto :failed
call :download 4085121 3063351343753107988 || goto :failed
goto :completed

:russian
call :download 4085134 1025333522906945384 || goto :failed
call :download 2228977 7014668225878070334 || goto :failed
call :download 2014030 4575215445304222267 || goto :failed
call :download 4085082 9057670042958371301 || goto :failed
call :download 4085113 8530620462701138208 || goto :failed
goto :completed

:arabic
call :download 4085137 9058762585134471083 || goto :failed
call :download 2228974 1577392383650563229 || goto :failed
call :download 1962667 9117027541123161870 || goto :failed
call :download 4085085 9083278435625672163 || goto :failed
call :download 4085116 1878166073478063737 || goto :failed
goto :completed

:korean
call :download 4098663 1231522264909407155 || goto :failed
call :download 2316851 653532509980881731 || goto :failed
call :download 1938098 153291919543494402 || goto :failed
call :download 4085091 723768180690284635 || goto :failed
call :download 4085122 2649554885079839078 || goto :failed
goto :completed

:japanese
call :download 4085136 3795874551149663438 || goto :failed
call :download 2228975 5655387924179151451 || goto :failed
call :download 1962668 2426693068960696110 || goto :failed
call :download 4085084 5260986120888257640 || goto :failed
call :download 4085115 221600882484472751 || goto :failed
goto :completed

:chinese_s
call :download 4085138 5819704621029866221 || goto :failed
call :download 2228973 5707657203316770686 || goto :failed
call :download 1962666 8827238215976851465 || goto :failed
call :download 4085086 1522620968925805752 || goto :failed
call :download 4085117 6761532112723983381 || goto :failed
goto :completed

:chinese_t
call :download 4085139 7283474817282295065 || goto :failed
call :download 2228972 375355952300985049 || goto :failed
call :download 1962665 4186125340525914864 || goto :failed
call :download 4085087 4916489065571523663 || goto :failed
call :download 4085118 7464159696059884055 || goto :failed
goto :completed

:thai
call :download 4085133 5267611056842453913 || goto :failed
call :download 2228978 1223537520067800519 || goto :failed
call :download 2021995 907775133299320063 || goto :failed
call :download 4085081 3271257159657518469 || goto :failed
call :download 4085112 7893141386532832016 || goto :failed
goto :completed

:german
call :download 4098666 2346214869825928490 || goto :failed
call :download 2278287 3220233176011080089 || goto :failed
call :download 1938095 6524275887817180363 || goto :failed
call :download 4085094 2769827250973770951 || goto :failed
call :download 4085125 7055579467614242716 || goto :failed
goto :completed

:download
echo.
echo Downloading Depot %~1...
"%DD%" -app 1938090 -depot %~1 -manifest %~2 -dir "%DOWNLOAD_DIR%" -validate -username "%STEAM_USER%" -remember-password %AUTH_ARGS%
exit /b %errorlevel%

:completed
echo.
echo Language download completed!
echo.
pause
goto :menu

:failed
echo.
echo DOWNLOAD FAILED!
echo The language download was stopped.
echo.
pause
goto :menu
