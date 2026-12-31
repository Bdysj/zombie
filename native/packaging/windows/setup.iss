; Compile through build_installer.py (Inno Setup 6.3+). It builds SkinDll and measures NeedMB.
#ifndef ReleaseDir
  #error ReleaseDir is required
#endif
#ifndef SkinDll
  #error SkinDll is required
#endif
#ifndef NeedMB
  #error NeedMB is required
#endif
#define GameDir ReleaseDir + "\夜光花园"
#define Version "0.6.2"
; test_installer.py overrides these so that it never touches a real installation.
#ifndef Id
  #define Id "NightGarden.Windows.x64"
#endif
#ifndef MenuDir
  #define MenuDir "{group}"
#endif
#ifndef DesktopDir
  #define DesktopDir "{autodesktop}"
#endif

[Setup]
AppId={#Id}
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
SetupIconFile=skin\art\setup.ico
WizardStyle=modern
OutputDir={#ReleaseDir}
OutputBaseFilename=NightGarden-{#Version}-windows-x64-setup
Compression=lzma2
SolidCompression=yes
RestartApplications=no

; Only the plain wizard offers these; the shaped window asks after installing.
[Tasks]
Name: "desktopgame"; Description: "把「夜光花园」放到桌面"; Check: not WizardSilent
Name: "desktopconsole"; Description: "把「管理中心」放到桌面"; Flags: unchecked; Check: not WizardSilent

[Files]
; First, in its own block, so that the window opens without unpacking the game.
Source: "{#SkinDll}"; DestName: "skin.dll"; Flags: dontcopy
Source: "{#GameDir}\夜光花园.exe"; DestDir: "{app}"; Flags: ignoreversion solidbreak
Source: "{#GameDir}\*.txt"; DestDir: "{app}"; Excludes: "balance.txt"; Flags: ignoreversion
Source: "{#GameDir}\data\*"; DestDir: "{app}\data"; Flags: ignoreversion recursesubdirs
Source: "{#GameDir}\管理中心\管理中心.exe"; DestDir: "{app}\管理中心"; Flags: ignoreversion
Source: "{#GameDir}\管理中心\*"; DestDir: "{app}\管理中心"; Excludes: "管理中心.exe"; Flags: ignoreversion recursesubdirs

; Seed editable files once. Never package or remove the sibling 管理数据 directory.
Source: "{#GameDir}\garden.json"; DestDir: "{app}"; Flags: onlyifdoesntexist uninsneveruninstall
Source: "{#GameDir}\skins.json"; DestDir: "{app}"; Flags: onlyifdoesntexist uninsneveruninstall
Source: "{#GameDir}\balance.txt"; DestDir: "{app}"; Flags: onlyifdoesntexist uninsneveruninstall

[Icons]
Name: "{#MenuDir}\夜光花园"; Filename: "{app}\夜光花园.exe"; WorkingDir: "{app}"
Name: "{#MenuDir}\管理中心"; Filename: "{app}\管理中心\管理中心.exe"; WorkingDir: "{app}\管理中心"
Name: "{#MenuDir}\使用指南"; Filename: "{app}\使用指南.txt"
Name: "{#DesktopDir}\夜光花园"; Filename: "{app}\夜光花园.exe"; WorkingDir: "{app}"; Tasks: desktopgame
Name: "{#DesktopDir}\管理中心"; Filename: "{app}\管理中心\管理中心.exe"; WorkingDir: "{app}\管理中心"; Tasks: desktopconsole

[Code]
const
  SkinProgress = $8001; { WM_APP + 1 in skin/src/lib.rs }

var
  SkinWnd: Integer;

function SkinRun(Setup, Dir, Version: String; NeedMB: Integer; OutDir: String; Cap: Integer): Integer;
  external 'SkinRun@files:skin.dll stdcall delayload setuponly';
function SendMessageTimeout(Wnd, Msg, WParam, LParam, Flags, Timeout: Integer; var Reply: Integer): Integer;
  external 'SendMessageTimeoutW@user32.dll stdcall setuponly';
function SetWindowLong(Wnd, Index, Value: Integer): Integer;
  external 'SetWindowLongW@user32.dll stdcall setuponly';
function SetLayeredWindowAttributes(Wnd, Color, Alpha, Flags: Integer): Integer;
  external 'SetLayeredWindowAttributes@user32.dll stdcall setuponly';

function DefaultDir: String;
begin
  Result := ExpandConstant('{param:DIR|}');
  if Result = '' then
    if not RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{#Id}_is1',
      'Inno Setup: App Path', Result) then
      Result := ExpandConstant('{localappdata}\Programs\夜光花园');
end;

procedure DesktopLink(Name, Target: String);
begin
  try
    CreateShellLink(ExpandConstant('{#DesktopDir}\') + Name + '.lnk', '', Target, '',
      ExtractFileDir(Target), '', 0, SW_SHOWNORMAL);
  except
    MsgBox('游戏已经装好，但没能把「' + Name + '」放到桌面。可以从开始菜单打开。', mbInformation, MB_OK);
  end;
end;

{ The shaped window installs by running this EXE silently, so this instance always
  stops here. If the window cannot be shown, the plain wizard continues instead.
  /CLASSIC=1 asks for the plain wizard, for example with a screen reader. }
function InitializeSetup: Boolean;
var
  Code, Reply: Integer;
  Dir: String;
begin
  Result := True;
  SkinWnd := StrToIntDef(ExpandConstant('{param:SKINWND|0}'), 0);
  if WizardSilent or (ExpandConstant('{param:CLASSIC|0}') = '1') then
    Exit;
  SetLength(Dir, 2048);
  try
    Code := SkinRun(ExpandConstant('{srcexe}'), DefaultDir, '{#Version}', {#NeedMB}, Dir, 2048);
  except
    Log('Shaped window unavailable: ' + GetExceptionMessage);
    Code := -1;
  end;
  if Code < 0 then
    Exit;
  Result := False;
  if Code = 0 then
    Exit;
  Dir := Copy(Dir, 1, Pos(#0, Dir) - 1);
  if Code and 4 <> 0 then
    DesktopLink('夜光花园', Dir + '\夜光花园.exe');
  if Code and 8 <> 0 then
    DesktopLink('管理中心', Dir + '\管理中心\管理中心.exe');
  if Code and 2 <> 0 then
    Exec(Dir + '\夜光花园.exe', '', Dir, SW_SHOWNORMAL, ewNoWait, Reply);
end;

{ Inno Setup only accepts a cancel while the wizard is visible, which a silent setup
  never is. Show it fully transparent, off screen and without a taskbar button. }
procedure StopInstall;
begin
  SetWindowLong(WizardForm.Handle, -20, $08080080); { layered, tool window, no activation }
  SetLayeredWindowAttributes(WizardForm.Handle, 0, 0, 2);
  WizardForm.Position := poDesigned;
  WizardForm.Left := -32000;
  WizardForm.Visible := True;
  WizardForm.CancelButton.OnClick(WizardForm.CancelButton);
end;

procedure CurInstallProgressChanged(CurProgress, MaxProgress: Integer);
var
  Reply: Integer;
begin
  if SkinWnd = 0 then
    Exit;
  Reply := 0;
  SendMessageTimeout(SkinWnd, SkinProgress, CurProgress, MaxProgress, 2, 500, Reply);
  if Reply = 1 then
    StopInstall;
end;

procedure CancelButtonClick(CurPageID: Integer; var Cancel, Confirm: Boolean);
begin
  if SkinWnd <> 0 then
    Confirm := False;
end;

{ Shortcuts made by the shaped window are not in the uninstall log. Remove them only
  when they point here, so that a portable copy keeps its own. }
procedure RemoveLink(Name, Target: String);
var
  Shell, Folder, Item: Variant;
begin
  if not FileExists(ExpandConstant('{#DesktopDir}\') + Name) then
    Exit;
  try
    Shell := CreateOleObject('Shell.Application');
    Folder := Shell.NameSpace(ExpandConstant('{#DesktopDir}'));
    Item := Folder.ParseName(Name);
    Item := Item.GetLink;
    if CompareText(Item.Path, ExpandConstant('{app}\') + Target) = 0 then
      DeleteFile(ExpandConstant('{#DesktopDir}\') + Name);
  except
    Log('Shortcut kept: ' + GetExceptionMessage);
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
  begin
    RemoveLink('夜光花园.lnk', '夜光花园.exe');
    RemoveLink('管理中心.lnk', '管理中心\管理中心.exe');
  end;
end;
