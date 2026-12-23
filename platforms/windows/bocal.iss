; Bocal's Windows installer (Inno Setup 6). For one person, without
; administrator rights. Unsigned: Windows will say the publisher is unknown.
;   iscc /DVersion=1.0.0 /DVersionName=1.0.0-rc.1 /DAppFiles=<build output> platforms\windows\bocal.iss
[Setup]
AppId=com.asoc.bocal
AppName=Bocal
AppVersion={#VersionName}
AppPublisher=A System of Cells
AppPublisherURL=https://asystemofcells.com
VersionInfoVersion={#Version}
DefaultDirName={autopf}\Bocal
DisableProgramGroupPage=yes
DisableDirPage=auto
PrivilegesRequired=lowest
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputBaseFilename=Bocal-{#VersionName}-windows-unsigned
SetupIconFile=bocal.ico
UninstallDisplayIcon={app}\Bocal.exe
UninstallDisplayName=Bocal
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
CloseApplications=yes

[Files]
Source: "{#AppFiles}\*"; DestDir: "{app}"; Excludes: "*.Wpf.dll"; Flags: recursesubdirs ignoreversion

[InstallDelete]
; A new version's web files have new names; leave no old ones behind.
Type: filesandordirs; Name: "{app}\web"

[Icons]
Name: "{autoprograms}\Bocal"; Filename: "{app}\Bocal.exe"

[Run]
Filename: "{app}\Bocal.exe"; Description: "Open Bocal"; Flags: nowait postinstall skipifsilent

[Code]
// Practice history is the person's own: ask before removing it.
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if (CurUninstallStep = usPostUninstall) and not UninstallSilent then
    if MsgBox('Also delete your practice history and recordings?', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
      DelTree(ExpandConstant('{localappdata}\Bocal'), True, True, True);
end;
