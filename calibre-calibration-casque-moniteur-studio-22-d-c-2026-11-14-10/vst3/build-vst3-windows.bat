@echo off
setlocal
echo =================================================================
echo   Calibre Audio - Installateur Windows Offline (VST3 + Standalone)
echo =================================================================
echo.

where cmake >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] CMake n'est pas installe.
  echo Installez CMake (https://cmake.org/download/) et Visual Studio Build Tools C++.
  pause
  exit /b 1
)

cd /d "%~dp0.."
if exist package.json (
  where npx >nul 2>nul
  if not errorlevel 1 (
    echo [1/4] Synchronisation des 51 profils et simulations...
    call npx tsx scripts/generate-vst3-profiles.ts
  )
)

cd /d "%~dp0"
echo [2/4] Configuration CMake + telechargement JUCE 8...
cmake -B build -G "Visual Studio 17 2022" -A x64
if errorlevel 1 (
  echo [ERREUR] Configuration CMake echouee.
  pause
  exit /b 1
)

echo.
echo [3/4] Compilation de Calibre.vst3 et Calibre.exe (Release x64)...
cmake --build build --config Release --target CalibreVST3_VST3 CalibreVST3_Standalone -- /m
if errorlevel 1 (
  echo [ERREUR] Compilation VST3/Standalone echouee.
  pause
  exit /b 1
)

echo.
set "ISCC=C:\Program Files (x86)\Inno Setup 6\ISCC.exe"
if exist "%ISCC%" (
  echo [4/4] Creation de l'installateur unique Calibre-Setup-x64.exe...
  cd /d "%~dp0.."
  "%ISCC%" "installer\CalibreInstaller.iss"
  if not errorlevel 1 (
    echo.
    echo =================================================================
    echo   TERMINE ! Installateur offline pret :
    echo   installer\output\Calibre-Setup-x64.exe
    echo =================================================================
    explorer "%~dp0..\installer\output"
    pause
    exit /b 0
  )
) else (
  echo [INFO] Inno Setup 6 non detecte. Les binaires compiles sont prets :
  echo   VST3       : %~dp0build\CalibreVST3_artefacts\Release\VST3\Calibre.vst3
  echo   Standalone : %~dp0build\CalibreVST3_artefacts\Release\Standalone\Calibre.exe
  echo Pour generer l'installateur unique .exe, installez Inno Setup 6 puis relancez.
)
pause
