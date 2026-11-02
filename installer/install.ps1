# Installation de Lantern sur un PC Windows (ou remise à jour d'une installation existante).
# Lancement : double-clic sur « Installer Lantern.bat », dans le même dossier.
#
# Étapes : Git et Node.js (installés avec winget s'ils manquent), jeton GitHub, copie du dépôt dans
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

# Git ne doit jamais attendre une réponse au clavier : sans accès, il échoue et l'installeur l'explique.
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'never'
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
function GitQuiet { $ErrorActionPreference = 'Continue'; & git @args 2>$null }

function EnsureTool($cmd, $wingetId, $label, $url) {
  if (Has $cmd) { Info "$label : déjà installé."; return }
  if (-not (Has 'winget')) { throw "$label n'est pas installé. L'installer depuis $url, puis relancer l'installeur." }
  Info "Installation de $label (une fenêtre de confirmation de Windows peut s'ouvrir)…"
  & winget install --id $wingetId -e --silent --accept-package-agreements --accept-source-agreements | Out-Host
  RefreshPath
  if (-not (Has $cmd)) { throw "$label n'a pas pu être installé automatiquement. L'installer depuis $url, puis relancer l'installeur." }
}

function TestAccess($dir) {
  GitQuiet -C $dir ls-remote --heads origin | Out-Null
  return $LASTEXITCODE -eq 0
}

function ReadToken {
  while ($true) {
    $secure = Read-Host '   Coller le jeton GitHub (clic droit pour coller, rien ne s''affiche), puis Entrée' -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    if (-not $token) { continue }
    $headers = @{ Authorization = "Bearer $token"; 'User-Agent' = 'Lantern'; Accept = 'application/vnd.github+json' }
    try {
      $user = Invoke-RestMethod -Uri 'https://api.github.com/user' -Headers $headers
    } catch {
      Warn 'GitHub ne reconnaît pas ce jeton (mal copié ou expiré). Réessayer.'
      continue
    }
    try {
      Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo" -Headers $headers | Out-Null
    } catch {
      Warn "Ce jeton n'a pas accès au dépôt $Repo : dans « Repository access », choisir le dépôt lantern. Réessayer avec un autre jeton."
      continue
    }
    Info "Jeton valide (compte $($user.login))."
    return @{ Token = $token; Login = $user.login }
  }
}

function SaveCredential($login, $token, $extra) {
  $ErrorActionPreference = 'Continue'
  $cred = "protocol=https`nhost=github.com`nusername=$login`n"
  $cred + "`n" | & git @extra credential reject 2>$null
  $cred + "password=$token`n`n" | & git @extra credential approve
  if ($LASTEXITCODE -ne 0) { throw "Le jeton n'a pas pu être enregistré pour Git." }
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

  # Sans gestionnaire d'identifiants configuré pour Git, le jeton est gardé dans un fichier du profil utilisateur.
  $helper = GitQuiet config --get credential.helper
  $extra = @()
  if (-not $helper) { $extra = @('-c', 'credential.helper=store') }

  Step 'Accès à GitHub'
  $login = $null
  if ($isInstalled -and (TestAccess $InstallDir)) {
    Info 'Lantern a déjà accès au dépôt sur GitHub.'
    if (Ask 'Remplacer le jeton GitHub ?' $false) { $access = ReadToken; $login = $access.Login; SaveCredential $access.Login $access.Token $extra }
  } else {
    Info 'Le dépôt est privé : Lantern a besoin d''un jeton GitHub (voir le README, section « Créer le jeton GitHub »).'
    $access = ReadToken
    $login = $access.Login
    SaveCredential $access.Login $access.Token $extra
  }

  Step 'Récupération de Lantern'
  if ($isInstalled) {
    if ($login) { RunGit -C $InstallDir config credential.https://github.com.username $login }
    if ($extra.Count) { RunGit -C $InstallDir config credential.helper store }
    & git -C $InstallDir fetch --quiet origin $Branch
    if ($LASTEXITCODE -ne 0) { throw 'Impossible de récupérer Lantern sur GitHub (connexion ou jeton).' }
    GitQuiet -C $InstallDir merge --ff-only --quiet "origin/$Branch" | Out-Null
    if ($LASTEXITCODE -ne 0) { Warn 'Mise à jour impossible pour l''instant (modifications locales en conflit) : la version installée est conservée.' }
    else { Info 'Installation existante mise à jour.' }
  } else {
    if ((Test-Path $InstallDir) -and (Get-ChildItem -Force $InstallDir | Select-Object -First 1)) {
      throw "Le dossier $InstallDir existe déjà et n'est pas une installation de Lantern. Le renommer ou le supprimer, puis relancer l'installeur."
    }
    New-Item -ItemType Directory -Force -Path (Split-Path $InstallDir) | Out-Null
    $cloneArgs = $extra + @('-c', "credential.https://github.com.username=$login", 'clone', '--branch', $Branch, "https://github.com/$Repo.git", $InstallDir)
    RunGit @cloneArgs
    RunGit -C $InstallDir config credential.https://github.com.username $login
    if ($extra.Count) { RunGit -C $InstallDir config credential.helper store }
    Info 'Lantern est copié.'
  }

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
