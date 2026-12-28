; Installateur Windows Hors-Ligne — Calibre Studio (VST3 + Standalone + 51 profils)
; Compile avec Inno Setup 6 : ISCC.exe installer\CalibreInstaller.iss

#define MyAppName "Calibre Studio"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "Calibre Audio"
#define MyAppExeName "Calibre.exe"

[Setup]
AppId={{8F9B3C4E-52E1-4F2C-9E71-C41B3E001000}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=output
OutputBaseFilename=Calibre-Setup-x64
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
UninstallDisplayIcon={app}\{#MyAppExeName}

[Languages]
Name: "french"; MessagesFile: "compiler:Languages\French.isl"

[Types]
Name: "full"; Description: "Installation complète (Plugin VST3 + Application autonome + Profils)"
Name: "vst3only"; Description: "Plugin VST3 uniquement (64 bits)"
Name: "standaloneonly"; Description: "Application autonome uniquement"

[Components]
Name: "vst3"; Description: "Plugin VST3 64 bits (C:\Program Files\Common Files\VST3\Calibre.vst3)"; Types: full vst3only
Name: "standalone"; Description: "Application autonome Calibre.exe (Bureau + Menu Démarrer)"; Types: full standaloneonly
Name: "profiles"; Description: "Bibliothèque hors-ligne des 51 profils & simulations (JSON)"; Types: full vst3only standaloneonly; Flags: fixed

[Files]
Source: "..\vst3\build\CalibreVST3_artefacts\Release\VST3\Calibre.vst3\*"; DestDir: "{commoncf}\VST3\Calibre.vst3"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: vst3
Source: "..\vst3\build\CalibreVST3_artefacts\Release\Standalone\Calibre.exe"; DestDir: "{app}"; Flags: ignoreversion; Components: standalone
Source: "..\public\calibre-builtin-pack.json"; DestDir: "{userappdata}\Calibre Audio\Profiles"; Flags: ignoreversion; Components: profiles

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Components: standalone
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon; Components: standalone

[Tasks]
Name: "desktopicon"; Description: "Créer un raccourci sur le Bureau"; GroupDescription: "Raccourcis supplémentaires :"; Components: standalone

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Lancer {#MyAppName}"; Flags: nowait postinstall skipifsilent; Components: standalone
