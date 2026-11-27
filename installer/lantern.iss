; Installeur Windows de Lantern (Inno Setup 6) : produit Lantern-Setup-<version>.exe.
; Construit par .github/workflows/release.yml :  ISCC.exe /DAppVersion=0.0.1 installer\lantern.iss
;
; L'installeur ne contient que install.ps1 : ce script installe Git et Node.js si besoin, connecte GitHub par le navigateur,
; télécharge Lantern depuis le dépôt privé et prépare l'application. Les mises à jour se font ensuite au lancement.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
AppId={{6B0D3F4A-58C1-4E5B-9A27-4C1E0B7D2F11}
AppName=Lantern
AppVersion={#AppVersion}
AppVerName=Lantern {#AppVersion}
AppPublisher=Lantern
DefaultDirName={localappdata}\Programs\Lantern
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
PrivilegesRequired=lowest
; Le dossier de Lantern doit rester vide pour le téléchargement : le désinstalleur est rangé à part.
UninstallFilesDir={userappdata}\Lantern\desinstallation
UninstallDisplayName=Lantern
UninstallDisplayIcon={app}\src\desktop\lantern.ico
SetupIconFile=..\src\desktop\lantern.ico
OutputDir=..\out
OutputBaseFilename=Lantern-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=no

[Languages]
Name: "fr"; MessagesFile: "compiler:Languages\French.isl"

[Messages]
fr.FinishedLabel=Lantern est installé. Il se met à jour tout seul à chaque lancement.

[Tasks]
Name: "desktopicon"; Description: "Créer un raccourci sur le Bureau"
Name: "autostart"; Description: "Lancer Lantern au démarrage de Windows"

[Files]
Source: "install.ps1"; DestDir: "{tmp}"; Flags: deleteafterinstall

[Icons]
Name: "{userprograms}\Lantern"; Filename: "{app}\node_modules\electron\dist\electron.exe"; Parameters: """{app}"""; WorkingDir: "{app}"; IconFilename: "{app}\src\desktop\lantern.ico"; Comment: "Lantern : du roman au storyboard"
Name: "{userprograms}\Lantern (navigateur)"; Filename: "{app}\Lantern.bat"; WorkingDir: "{app}"; IconFilename: "{app}\src\desktop\lantern.ico"
Name: "{userdesktop}\Lantern"; Filename: "{app}\node_modules\electron\dist\electron.exe"; Parameters: """{app}"""; WorkingDir: "{app}"; IconFilename: "{app}\src\desktop\lantern.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\node_modules\electron\dist\electron.exe"; Parameters: """{app}"" --skip-update"; WorkingDir: "{app}"; Description: "Ouvrir Lantern"; Flags: postinstall nowait skipifsilent skipifdoesntexist

[UninstallDelete]
; Les fichiers de l'application seulement. Les livres vivent dans le dossier des données (%LOCALAPPDATA%\Lantern\donnees par défaut,
; choisi dans Paramètres), en dehors de {app} : il est conservé, comme les réglages (%APPDATA%\Lantern\settings.json).
Type: filesandordirs; Name: "{app}"

[Code]
var
  InstallFailed: Boolean;

// Le script d'installation s'ouvre dans une fenêtre de commande : il affiche sa progression, et la connexion à GitHub s'ouvre dans le navigateur.
procedure CurStepChanged(CurStep: TSetupStep);
var
  Params: String;
  ResultCode: Integer;
begin
  if CurStep = ssPostInstall then
  begin
    Params := '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{tmp}\install.ps1') + '" -FromSetup -Autostart ';
    if WizardIsTaskSelected('autostart') then
      Params := Params + 'on'
    else
      Params := Params + 'off';
    WizardForm.StatusLabel.Caption := 'Installation de Lantern dans la fenêtre de commande…';
    if not Exec('powershell.exe', Params, '', SW_SHOW, ewWaitUntilTerminated, ResultCode) or (ResultCode <> 0) then
    begin
      InstallFailed := True;
      MsgBox('L''installation de Lantern n''a pas abouti (voir le message dans la fenêtre de commande). Relancer l''installeur pour réessayer.', mbError, MB_OK);
    end;
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID = wpFinished) and InstallFailed then
    WizardForm.FinishedLabel.Caption := 'L''installation de Lantern n''a pas abouti. Relancer l''installeur pour réessayer.';
end;

function InitializeUninstall(): Boolean;
var
  Msg: String;
begin
  Msg := 'Désinstaller Lantern supprime l''application de ce PC.' + #13#10 +
    'Les livres (textes, storyboard, images…) sont conservés : ils sont rangés à part, dans le dossier des données de Lantern (%LOCALAPPDATA%\Lantern\donnees par défaut, voir Paramètres). Une réinstallation les retrouve.';
  // Ancien emplacement (Lantern 0.7 ou avant, ou déplacement qui n'a pas abouti) : ces livres-là sont dans le dossier de l'application.
  if DirExists(ExpandConstant('{app}\.lantern-livres')) then
    Msg := Msg + #13#10#13#10 + 'Attention : des livres sont encore dans le dossier de l''application (' + ExpandConstant('{app}\.lantern-livres') +
      ') et seraient supprimés. Ouvrir d''abord Lantern 0.8 ou plus récent pour les déplacer, ou les envoyer sur GitHub avec « Commit et push ».';
  Result := MsgBox(Msg + #13#10#13#10 + 'Continuer ?', mbConfirmation, MB_YESNO) = IDYES;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
    RegDeleteValue(HKEY_CURRENT_USER, 'Software\Microsoft\Windows\CurrentVersion\Run', 'Lantern');
end;
