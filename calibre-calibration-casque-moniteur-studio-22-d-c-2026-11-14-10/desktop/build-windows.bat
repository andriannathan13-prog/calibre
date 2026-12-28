@echo off
setlocal
echo ==========================================================
echo   Calibre Studio - Creation de l'installateur Windows .exe
echo ==========================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Node.js n'est pas installe.
  echo Installez Node.js LTS depuis https://nodejs.org puis relancez ce script.
  pause
  exit /b 1
)

echo [1/4] Compilation de l'application web (dossier dist)...
cd /d "%~dp0.."
call npm install
call npm run build
if errorlevel 1 (
  echo [ERREUR] La compilation web a echoue.
  pause
  exit /b 1
)

echo.
echo [2/4] Copie du build hors-ligne dans desktop\dist...
if exist "%~dp0dist" rmdir /s /q "%~dp0dist"
xcopy /E /I /Y "%~dp0..\dist" "%~dp0dist" >nul

echo.
echo [3/4] Installation d'Electron et Electron Builder...
cd /d "%~dp0"
call npm install
if errorlevel 1 (
  echo [ERREUR] Installation d'Electron echouee.
  pause
  exit /b 1
)

echo.
echo [4/4] Generation de l'installateur Windows (.exe NSIS + Portable)...
call npm run dist:win
if errorlevel 1 (
  echo [ERREUR] Generation du fichier .exe echouee.
  pause
  exit /b 1
)

echo.
echo ==========================================================
echo   TERMINE ! Vos fichiers .exe sont dans : desktop\release\
echo ==========================================================
explorer "%~dp0release"
pause
