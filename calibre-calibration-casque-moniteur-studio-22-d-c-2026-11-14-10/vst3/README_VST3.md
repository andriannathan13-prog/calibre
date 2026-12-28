# Installateur Windows Hors-Ligne — `Calibre.vst3` + `Calibre Studio`

Ce projet contient tout le nécessaire pour générer un **installateur Windows unique hors-ligne (`Calibre-Setup-x64.exe`)** qui installe :
- Le plugin 64 bits **`Calibre.vst3`** (`C:\Program Files\Common Files\VST3\Calibre.vst3`)
- L'application autonome **`Calibre.exe`** (avec raccourci Bureau & Menu Démarrer)
- Les **51 profils intégrés** (dont **Prodipe Pro 580**, **Edifier R1080BT**, casques rares studio, moniteurs Hi-Fi & studio) + les **7 simulations d'enceintes** directement compilés hors-ligne dans le binaire.

## Option A — Compilation automatique dans le cloud (Recommandée, zéro installation)
1. Exportez ce projet vers **GitHub**.
2. GitHub Actions lance automatiquement `.github/workflows/build-windows.yml` sur un serveur Windows 64 bits.
3. Ouvrez l'onglet **Actions** → dernier build → téléchargez **`Calibre-Setup-x64-Windows`** contenant **`Calibre-Setup-x64.exe`**.

## Option B — Compilation locale sur votre PC Windows
1. Installez **Visual Studio 2022 Build Tools** (« Développement Desktop en C++ »), **CMake**, **Git**, **Node.js LTS** et **Inno Setup 6**.
2. Double-cliquez sur **`vst3\build-vst3-windows.bat`**.
3. Récupérez **`installer\output\Calibre-Setup-x64.exe`**.

## Transférer vos profils & réglages personnalisés dans le VST3
Dans l'application web Calibre, allez dans **Export → Télécharger mon pack complet (.json)**, puis cliquez sur **Importer Pack .json / .txt** dans la barre supérieure du plugin `Calibre.vst3`. Vos profils personnalisés sont sauvegardés hors-ligne dans `%APPDATA%\Calibre Audio\Profiles\custom_profiles.json`.
