; Ajouts à l'installeur NSIS d'electron-builder (voir « build » dans package.json).

; Passage depuis l'ancienne installation de Lantern (versions 0.11 et avant) : une copie Git du dépôt installée par
; Inno Setup dans %LOCALAPPDATA%\Programs\Lantern, l'emplacement de la nouvelle installation.
; - les programmes encore lancés depuis ce dossier sont fermés (Lantern, sa version navigateur) ;
; - le dossier est renommé « Lantern-ancienne-installation » : rien n'est supprimé ici, la nouvelle version le
;   supprime une fois lancée (src/desktop/main.cjs) ;
; - l'entrée d'Inno Setup (Applications installées), son désinstalleur et les anciens raccourcis sont retirés.
; Les livres (%LOCALAPPDATA%\Lantern\donnees) et les réglages (%APPDATA%\Lantern) ne sont pas touchés.
!macro customInit
  ReadEnvStr $R0 LOCALAPPDATA
  StrCpy $R1 "$R0\Programs\Lantern"
  ${If} ${FileExists} "$R1\.git\*.*"
    ; L'installeur peut avoir été lancé depuis l'ancien Lantern, dont il hérite alors le dossier courant : Windows
    ; refuse de renommer un dossier qui est le dossier courant d'un programme. Il en change d'abord.
    SetOutPath "$TEMP"
    StrCpy $R2 0
    lantern_old_rename:
    StrCpy $R3 "$R0\Programs\Lantern-ancienne-installation"
    StrCpy $R4 1
    lantern_old_name:
    ${If} ${FileExists} "$R3\*.*"
      IntOp $R4 $R4 + 1
      StrCpy $R3 "$R0\Programs\Lantern-ancienne-installation-$R4"
      Goto lantern_old_name
    ${EndIf}
    ClearErrors
    Rename "$R1" "$R3"
    ${If} ${Errors}
      ${If} $R2 == 0
        nsExec::Exec `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "$$d = Join-Path $$env:LOCALAPPDATA 'Programs\Lantern\'; Get-CimInstance Win32_Process | Where-Object { ($$_.ExecutablePath -and $$_.ExecutablePath.StartsWith($$d, [StringComparison]::OrdinalIgnoreCase)) -or ($$_.Name -eq 'node.exe' -and $$_.CommandLine -and $$_.CommandLine.IndexOf($$d, [StringComparison]::OrdinalIgnoreCase) -ge 0) } | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }"`
        Pop $R5
      ${EndIf}
      IntOp $R2 $R2 + 1
      ${If} $R2 < 20
        Sleep 500
        Goto lantern_old_rename
      ${EndIf}
      MessageBox MB_OK|MB_ICONSTOP "L'ancienne installation de Lantern ($R1) est encore utilisée et n'a pas pu être renommée.$\r$\n$\r$\nFermer Lantern (icône de la zone de notification › Quitter Lantern), puis relancer cet installeur." /SD IDOK
      Abort
    ${EndIf}
    DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\{6B0D3F4A-58C1-4E5B-9A27-4C1E0B7D2F11}_is1"
    ReadEnvStr $R5 APPDATA
    RMDir /r "$R5\Lantern\desinstallation"
    Delete "$R5\Microsoft\Windows\Start Menu\Programs\Lantern (navigateur).lnk"
    Delete "$R5\Microsoft\Windows\Start Menu\Programs\Lantern.lnk"
    SetShellVarContext current
    Delete "$DESKTOP\Lantern.lnk"
  ${EndIf}
!macroend

; Désinstallation (pas une mise à jour) : Lantern ne se lance plus avec Windows. Les livres et les réglages restent.
!macro customUnInstall
  ${IfNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Lantern"
  ${EndIf}
!macroend
