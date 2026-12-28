# Installateur Windows hors-ligne — Calibre Studio

Ce dossier permet de générer un véritable **installateur Windows `.exe` (NSIS)** ainsi qu'une **version portable `.exe`**, 100 % hors-ligne.

## Prérequis
- Windows 10 ou Windows 11 (64 bits)
- [Node.js LTS](https://nodejs.org/) installé

## Compilation en 1 clic
1. Double-cliquez sur **`desktop\build-windows.bat`**.
2. Attendez la fin de la compilation (1 à 2 minutes la première fois).
3. Le dossier **`desktop\release\`** s'ouvre automatiquement avec :
   - **`Calibre Studio-1.0.0-Setup.exe`** (installateur Windows avec raccourci bureau et menu Démarrer)
   - La version **Portable `.exe`** sans installation.

## Alternative immédiate sans compilation
Ouvrez Calibre dans **Microsoft Edge** ou **Google Chrome** sous Windows, puis cliquez sur **« Installer sur Windows »** dans l'onglet **Export** (ou menu `⋮` → **Installer ce site en tant qu'application**). Le Service Worker intégré met tout en cache pour une utilisation 100 % hors-ligne.
