; Compile with Inno Setup 6.3+ and /DReleaseDir=<absolute release.py output>.
#ifndef ReleaseDir
  #error ReleaseDir is required
#endif
#define GameDir ReleaseDir + "\夜光花园"
#define Version "0.6.1"

[Setup]
AppId=NightGarden.Windows.x64
AppName=夜光花园
AppVersion={#Version}
VersionInfoVersion={#Version}.0
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\夜光花园
DisableDirPage=no
DefaultGroupName=夜光花园
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\夜光花园.exe
WizardStyle=modern
OutputDir={#ReleaseDir}
OutputBaseFilename=NightGarden-{#Version}-windows-x64-setup
Compression=lzma2
SolidCompression=yes
RestartApplications=no

[Files]
Source: "{#GameDir}\夜光花园.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#GameDir}\*.txt"; DestDir: "{app}"; Excludes: "balance.txt"; Flags: ignoreversion
Source: "{#GameDir}\data\*"; DestDir: "{app}\data"; Flags: ignoreversion recursesubdirs
Source: "{#GameDir}\管理中心\管理中心.exe"; DestDir: "{app}\管理中心"; Flags: ignoreversion
Source: "{#GameDir}\管理中心\*"; DestDir: "{app}\管理中心"; Excludes: "管理中心.exe"; Flags: ignoreversion recursesubdirs

; Seed editable files once. Never package or remove the sibling 管理数据 directory.
Source: "{#GameDir}\garden.json"; DestDir: "{app}"; Flags: onlyifdoesntexist uninsneveruninstall
Source: "{#GameDir}\skins.json"; DestDir: "{app}"; Flags: onlyifdoesntexist uninsneveruninstall
Source: "{#GameDir}\balance.txt"; DestDir: "{app}"; Flags: onlyifdoesntexist uninsneveruninstall

[Icons]
Name: "{group}\夜光花园"; Filename: "{app}\夜光花园.exe"; WorkingDir: "{app}"
Name: "{group}\管理中心"; Filename: "{app}\管理中心\管理中心.exe"; WorkingDir: "{app}\管理中心"
Name: "{group}\使用指南"; Filename: "{app}\使用指南.txt"
