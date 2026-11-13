# Installation de Lantern sur un PC Windows (ou remise à jour d'une installation existante).
# Lancement : double-clic sur « Installer Lantern.bat », dans le même dossier.
#
# Étapes : Git et Node.js (installés avec winget s'ils manquent), connexion à GitHub, copie du dépôt dans
# %LOCALAPPDATA%\Programs\Lantern, installation des composants, raccourcis Bureau et menu Démarrer,
# démarrage avec Windows (au choix).
#
# -FromSetup : lancé par Lantern-Setup.exe, qui crée lui-même les raccourcis et propose l'ouverture de Lantern.
# -Autostart on|off : démarrage avec Windows choisi d'avance (sinon la question est posée).

param(
  [switch]$FromSetup,
  [ValidateSet('ask', 'on', 'off')][string]$Autostart = 'ask'
)

$ErrorActionPreference = 'Stop'
$Repo = 'WolfGang-PRoxa/lantern'
$Branch = 'main'
$InstallDir = Join-Path $env:LOCALAPPDATA 'Programs\Lantern'
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'

# Connexion à GitHub par le navigateur (Git Credential Manager, fourni avec Git pour Windows) : pas de jeton à créer.
$env:GCM_INTERACTIVE = 'auto'
$env:GCM_GITHUB_AUTHMODES = 'browser'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

function Step($text) { Write-Host ''; Write-Host "== $text" -ForegroundColor Yellow }
function Info($text) { Write-Host "   $text" }
function Warn($text) { Write-Host "   $text" -ForegroundColor DarkYellow }
function Has($cmd) { [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function RefreshPath { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') }
function Ask($question, $default) {
  $suffix = if ($default) { '(O/n)' } else { '(o/N)' }
  $answer = Read-Host "   $question $suffix"
  if ([string]::IsNullOrWhiteSpace($answer)) { return $default }
  return $answer.Trim().ToLower().StartsWith('o') -or $answer.Trim().ToLower().StartsWith('y')
}
function RunGit { & git @args; if ($LASTEXITCODE -ne 0) { throw "La commande « git $($args -join ' ') » a échoué." } }
# Git sans afficher ses erreurs ; renvoie sa sortie (le code de retour reste dans $LASTEXITCODE).
# Windows PowerShell transforme les erreurs redirigées en exceptions si $ErrorActionPreference vaut Stop : on l'assouplit ici.
function GitQuiet { $ErrorActionPreference = 'Continue'; $input | & git @args 2>$null }

function EnsureTool($cmd, $wingetId, $label, $url) {
  if (Has $cmd) { Info "$label : déjà installé."; return }
  if (-not (Has 'winget')) { throw "$label n'est pas installé. L'installer depuis $url, puis relancer l'installeur." }
  Info "Installation de $label (une fenêtre de confirmation de Windows peut s'ouvrir)…"
  & winget install --id $wingetId -e --silent --accept-package-agreements --accept-source-agreements | Out-Host
  RefreshPath
  if (-not (Has $cmd)) { throw "$label n'a pas pu être installé automatiquement. L'installer depuis $url, puis relancer l'installeur." }
}

# Accès au dépôt avec les identifiants déjà enregistrés, sans ouvrir de fenêtre de connexion.
function TestAccess($dir) {
  $env:GCM_INTERACTIVE = 'never'
  try { GitQuiet -C $dir ls-remote --heads origin | Out-Null; return $LASTEXITCODE -eq 0 }
  finally { $env:GCM_INTERACTIVE = 'auto' }
}

# Compte GitHub enregistré pour Git (sans ouvrir de fenêtre).
function StoredLogin {
  $env:GCM_INTERACTIVE = 'never'
  $env:GIT_TERMINAL_PROMPT = '0'
  try {
    $out = "protocol=https`nhost=github.com`n`n" | GitQuiet credential fill
    $line = $out | Where-Object { $_ -like 'username=*' } | Select-Object -First 1
    if ($line) { return $line.Substring(9) }
    return $null
  } finally { $env:GCM_INTERACTIVE = 'auto'; Remove-Item Env:GIT_TERMINAL_PROMPT -ErrorAction SilentlyContinue }
}

function ForgetLogin($dir) {
  $ErrorActionPreference = 'Continue'
  $user = GitQuiet -C $dir config --get credential.https://github.com.username
  $cred = "protocol=https`nhost=github.com`n"
  if ($user) { $cred += "username=$user`n" }
  $cred + "`n" | & git -C $dir credential reject 2>$null
  GitQuiet -C $dir config --unset credential.https://github.com.username | Out-Null
}

# Dernière version publiée (release) : le tag « vX.Y.Z » le plus récent. Lantern n'installe que des releases.
# Seul un tag posé sur la branche principale compte : un tag isolé n'est jamais installé.
function LatestRelease($dir) {
  GitQuiet -C $dir fetch --quiet --force --no-tags origin '+refs/tags/v*:refs/tags/v*' "+refs/heads/${Branch}:refs/remotes/origin/${Branch}" | Out-Null
  $tags = GitQuiet -C $dir tag --list 'v*' --sort=-v:refname | Where-Object { $_ -match '^v\d+\.\d+\.\d+$' }
  foreach ($tag in $tags) {
    GitQuiet -C $dir merge-base --is-ancestor "refs/tags/$tag^{commit}" "refs/remotes/origin/$Branch" | Out-Null
    if ($LASTEXITCODE -eq 0) { return $tag }
  }
  return $null
}

function SignInNotice {
  Info 'Une page GitHub va s''ouvrir dans le navigateur : se connecter si besoin, puis cliquer sur « Authorize ».'
  Info 'L''installation continue ensuite toute seule.'
}

function NewShortcut($path, $target, $arguments, $icon) {
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut($path)
  $link.TargetPath = $target
  $link.Arguments = $arguments
  $link.WorkingDirectory = $InstallDir
  $link.IconLocation = "$icon,0"
  $link.Description = 'Lantern : du roman au storyboard'
  $link.Save()
}

try {
  Write-Host ''
  Write-Host '  Lantern : installation' -ForegroundColor Yellow
  Write-Host "  Dossier d'installation : $InstallDir"

  Step 'Outils nécessaires'
  EnsureTool 'git' 'Git.Git' 'Git' 'https://git-scm.com/download/win'
  EnsureTool 'node' 'OpenJS.NodeJS.LTS' 'Node.js' 'https://nodejs.org'

  $isInstalled = Test-Path (Join-Path $InstallDir '.git')

  # La connexion à GitHub passe par Git Credential Manager.
  GitQuiet credential-manager --version | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Git Credential Manager est introuvable : réinstaller Git pour Windows (options par défaut), puis relancer l''installeur.' }
  $helper = GitQuiet config --get-all credential.helper
  $extra = @()
  if (-not ($helper -match 'manager')) { $extra = @('-c', 'credential.helper=manager') }

  Step 'Connexion à GitHub et récupération de Lantern'
  if ($isInstalled) {
    if (-not ((GitQuiet -C $InstallDir config --get-all credential.helper) -match 'manager')) { RunGit -C $InstallDir config --add credential.helper manager }
    if (TestAccess $InstallDir) {
      $who = StoredLogin
      Info "Déjà connecté à GitHub$(if ($who) { " ($who)" })."
      if (Ask 'Se connecter avec un autre compte GitHub ?' $false) { ForgetLogin $InstallDir; SignInNotice }
    } else {
      SignInNotice
    }
    & git -C $InstallDir fetch --quiet origin $Branch
    if ($LASTEXITCODE -ne 0) { throw 'Impossible de récupérer Lantern sur GitHub (connexion refusée, ou compte sans accès au dépôt).' }
    $release = LatestRelease $InstallDir
    if (-not $release) { Warn 'Aucune version publiée trouvée sur GitHub : la version installée est conservée.' }
    else {
      GitQuiet -C $InstallDir merge --ff-only --quiet "refs/tags/$release" | Out-Null
      if ($LASTEXITCODE -ne 0) { Warn 'Mise à jour impossible pour l''instant (modifications locales en conflit) : la version installée est conservée.' }
      else { Info "Installation existante mise à jour (version $($release.TrimStart('v')))." }
    }
  } else {
    if ((Test-Path $InstallDir) -and (Get-ChildItem -Force $InstallDir | Select-Object -First 1)) {
      throw "Le dossier $InstallDir existe déjà et n'est pas une installation de Lantern. Le renommer ou le supprimer, puis relancer l'installeur."
    }
    New-Item -ItemType Directory -Force -Path (Split-Path $InstallDir) | Out-Null
    SignInNotice
    $cloneArgs = $extra + @('clone', '--branch', $Branch, "https://github.com/$Repo.git", $InstallDir)
    & git @cloneArgs
    if ($LASTEXITCODE -ne 0) { throw 'Impossible de récupérer Lantern sur GitHub (connexion refusée, ou compte sans accès au dépôt).' }
    if ($extra.Count) { RunGit -C $InstallDir config --add credential.helper manager }
    # Le clone arrive sur le dernier commit de main : on se place sur la dernière version publiée.
    $release = LatestRelease $InstallDir
    if ($release) { RunGit -C $InstallDir reset --quiet --hard "refs/tags/$release"; Info "Lantern $($release.TrimStart('v')) est copié." }
    else { Info 'Lantern est copié.' }
  }
  $login = StoredLogin
  if ($login) { RunGit -C $InstallDir config credential.https://github.com.username $login; Info "Compte GitHub : $login." }

  # Ancienne copie de Lantern (celle d'où l'installeur est lancé) : récupère les images et l'identité Git.
  $source = Split-Path $PSScriptRoot
  if ((Test-Path (Join-Path $source 'package.json')) -and ((Resolve-Path $source).Path -ne (Resolve-Path $InstallDir).Path)) {
    Step 'Reprise de l''ancienne copie'
    Info "Ancienne copie : $source"
    foreach ($images in Get-ChildItem -Directory -Path (Join-Path $source 'books\*\images') -ErrorAction SilentlyContinue) {
      $book = $images.Parent.Name
      $target = Join-Path $InstallDir "books\$book\images"
      & robocopy $images.FullName $target /E /XC /XN /XO /NFL /NDL /NJH /NJS /NP | Out-Null
      Info "Images de « $book » copiées (les images déjà présentes sont gardées)."
    }
    if (Test-Path (Join-Path $source '.git')) {
      $changed = GitQuiet -C $source status --porcelain --untracked-files=all -- books | Where-Object { $_ -notmatch '/images/' }
      if ($changed) {
        Warn 'Des fichiers de livres de l''ancienne copie n''ont pas été envoyés sur GitHub :'
        $changed | ForEach-Object { Warn "  $_" }
        Warn 'Les envoyer avec le bouton « Commit et push » de l''ancienne copie, puis relancer l''installeur (ou les copier à la main).'
      }
      foreach ($key in 'user.name', 'user.email') {
        $value = GitQuiet -C $source config $key
        if ($value -and -not (GitQuiet -C $InstallDir config --local $key)) { RunGit -C $InstallDir config $key $value }
      }
    } else {
      Warn 'L''ancienne copie ne vient pas de Git : si des textes y ont été modifiés sans être envoyés sur GitHub, les recopier à la main dans la nouvelle installation.'
    }
  }

  Step 'Installation des composants (une à deux minutes)'
  Push-Location $InstallDir
  try {
    & node 'src/server/finish-update.mjs'
    if ($LASTEXITCODE -ne 0) { throw 'L''installation des composants a échoué (voir les messages ci-dessus).' }
  } finally { Pop-Location }

  $electron = Join-Path $InstallDir 'node_modules\electron\dist\electron.exe'
  if (-not $FromSetup) {
    Step 'Raccourcis'
    $icon = Join-Path $InstallDir 'src\desktop\lantern.ico'
    $programs = [Environment]::GetFolderPath('Programs')
    $desktop = [Environment]::GetFolderPath('Desktop')
    NewShortcut (Join-Path $desktop 'Lantern.lnk') $electron "`"$InstallDir`"" $icon
    NewShortcut (Join-Path $programs 'Lantern.lnk') $electron "`"$InstallDir`"" $icon
    NewShortcut (Join-Path $programs 'Lantern (navigateur).lnk') (Join-Path $InstallDir 'Lantern.bat') '' $icon
    Info 'Raccourcis « Lantern » créés sur le Bureau et dans le menu Démarrer.'
  }

  Step 'Démarrage avec Windows'
  $current = (Get-ItemProperty -Path $RunKey -Name 'Lantern' -ErrorAction SilentlyContinue).Lantern
  $enable = if ($Autostart -eq 'ask') { Ask 'Lancer Lantern automatiquement au démarrage de Windows ?' ([bool]$current) } else { $Autostart -eq 'on' }
  if ($enable) {
    Set-ItemProperty -Path $RunKey -Name 'Lantern' -Value "`"$electron`" `"$InstallDir`" --autostart"
    Info 'Activé (modifiable dans Lantern, Paramètres).'
  } elseif ($current) {
    Remove-ItemProperty -Path $RunKey -Name 'Lantern'
    Info 'Désactivé.'
  } else {
    Info 'Non activé (modifiable dans Lantern, Paramètres).'
  }

  Write-Host ''
  Write-Host '  Lantern est installé.' -ForegroundColor Green
  if ($FromSetup) { Start-Sleep -Seconds 2 }
  elseif (Ask 'Ouvrir Lantern maintenant ?' $true) { Start-Process -FilePath $electron -ArgumentList "`"$InstallDir`"", '--skip-update' -WorkingDirectory $InstallDir }
} catch {
  Write-Host ''
  Write-Host "  Erreur : $($_.Exception.Message)" -ForegroundColor Red
  if ($FromSetup) { Read-Host '  Appuyer sur Entrée pour fermer cette fenêtre' | Out-Null }
  exit 1
}
