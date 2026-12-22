[Français](CHANGELOG.fr.md)

# Changelog

All notable changes to Lantern are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- The icon as a 1024 px PNG (`build/icon.png`), rendered from `build/icon.svg`. The application keeps its current icon.

## [0.17.0] - 2026-12-22

Choose how the window opens, and the keyboard shortcuts shared with the other applications.

### Added

- **Window at launch**, in Settings › Window: **Large window** (maximized on the main screen) or **Custom size and position**, placed on a plan of the screens with the mouse, the arrow keys or exact values. If the chosen screen is no longer connected, Lantern opens as a large window.
- **Keep Lantern in the notification area when its window is closed**, in Settings › Window. Off in a new installation: closing the window quits Lantern. On in an existing one, which keeps working as before.
- **Keyboard shortcuts**: `Ctrl+,` opens the settings and goes back, `F1` opens the help, `Ctrl+W` closes the window, `Ctrl+=`, `Ctrl+-` and `Ctrl+0` change the size of the interface. Settings › Help lists them all, with a link to the user guide.
- Desktop and Start menu shortcuts can be created or repaired from Settings › Window.
- Vector source of the icon (`build/icon.svg`).

### Changed

- Lantern now opens as a large window by default, instead of 1440 × 900 in the middle of the screen.
- The notification area icon only appears when it is needed: option above, or launch with Windows.

### Fixed

- Text typed in the last second before quitting is saved and sent before Lantern closes.

## [0.16.1] - 2026-12-22

Rounded drop-down menus and a classic settings gear.

### Changed

- **Drop-down menus** have rounded lists in the colours of the interface, exactly as wide as their box, with the arrow at a steady distance from the edge. Escape closes the list without closing the dialog around it.
- The settings button shows a classic gear, drawn like the other icons.

### Fixed

- In a small window, the top bar moves to two lines instead of overlapping its buttons when there are several books, and the two sign-in buttons no longer stick out of their card in French.

## [0.16.0] - 2026-12-22

A light interface, and a theme that follows Windows.

### Added

- **Interface theme**: **Match Windows**, **Light** or **Dark**, in Settings › General › Theme. Match Windows, the default of a new installation, follows Windows' light or dark mode without a restart. An existing installation stays dark until another theme is chosen. Reading mode keeps its own themes.
- A light version of the whole interface, warm paper style: cream background, white panels, slate text and a deeper amber.
- Theme tests: readable contrast (WCAG AA) in both themes, theme chosen in the real window, and layout tests run in light and in dark.

### Changed

- The window's title bar, the startup window and the page shown after signing in follow the chosen theme.
- The two buttons of the first-launch language choice have the same look as the rest of the interface.

## [0.15.1] - 2026-12-13

Settings and side columns that fit the window, from a small window to a large screen.

### Changed

- **Settings fit the window**: the cards flow into as many columns as the width allows (two in a small window, three or more on a large screen) instead of one narrow centred column; buttons move under their text when space runs short.
- The side columns of Edit (chapters, chapter scenes) and of the Bible (sheet list) widen with the window, at about the same width as before around 1440 px.

### Added

- Layout tests in the real window (`npm run test:layout`, Electron + Playwright): every screen at 960, 1100, 1600 and 2560 px, with no horizontal scrolling, content using the full width and side columns that grow; run by CI under xvfb.

## [0.15.0] - 2026-12-12

The interface in English by default, French still available.

### Added

- **Interface language**: English or French. A new installation asks on first launch, with the system's language preselected; the choice can be changed in Settings › General › Language and applies right away to the window, the tray menu, update messages, the startup screen and the error log. A Lantern installed before 0.15 stays in French without asking.
- English chapter headings ("Chapter 3") are recognised like French ones. A new book takes the interface's language, which sets the word used for new chapters ("Chapter 2" or "Chapitre 2"); the text of books is never translated.

### Changed

- Dates and sizes follow the interface language (British format in English). "What's new" reads `CHANGELOG.md` in English, `CHANGELOG.fr.md` in French.
- The sync service (1.2.0) speaks English: home page and privacy policy in English, with a French version at `/fr` and `/fr/privacy`; sign-in pages and error messages in English. Lantern shows sync errors in the interface language.
- Interface texts move to `src/locales/en.json` and `src/locales/fr.json`, shared by the window, the local server and the desktop app.

## [0.14.0] - 2026-12-06

An error log, understandable error messages and a way to report a problem.

### Added

- **Error log** `%APPDATA%\Lantern\logs\lantern.log`: date, level, version and message, about 1 MB × 3 files in rotation; `journal.json` keeps the last 100 entries. It records unexpected errors (application, local server, window), failed syncs and updates, and each launch. Keys, tokens, codes, email addresses and the Windows account name are masked.
- **Understandable error messages**: what happened and what to do, with "Copier les détails" and "Ouvrir le journal". A display error shows a fallback page with "Recharger" instead of an empty window.
- **Settings › Aide**: "Signaler un problème" copies the version, the system and the end of the log, then opens a new issue on GitHub; "Ouvrir le journal".

### Changed

- The repository no longer contains any book: books live in each PC's data folder and on the sync service.

## [0.13.0] - 2026-12-06

A single way to sync books, Lantern's service, with a GitHub or Google account.

### Added

- **Sign-in with Google** besides GitHub (Settings › Book sync): "Se connecter avec GitHub" or "Se connecter avec Google". The service only reads the account's identity (email address for Google) and revokes the access obtained right away.
- **Sign-in accounts**: one Lantern account can be reached with a GitHub account and a Google account. "Ajouter un compte Google" (or GitHub) links it from a signed-in PC, "Retirer" removes one (never the last). No automatic merge by email address.
- **"Soutenir" button** (Buy Me a Coffee) at the top right. Only the owner can hide it (Settings › Soutien): the GitHub account WolfGang-PRoxa signed in to the sync service, checked by the service; the choice is kept in `%APPDATA%\WolfGang-PRoxa\soutien.json`, shared by all of WolfGang-PRoxa's applications on the PC (`src/server/support.mjs`).

### Changed

- The "With a Google Drive folder" and "None" settings are removed: books always sync through Lantern's service, and nothing is sent until the PC is signed in. On the first launch, the books of a Google Drive folder are copied into the data folder and checked (this PC's previous version is set aside in `conflits\avant-google-drive-<date>\`); the Google Drive folder is not touched. A notification explains it.
- Requires version 1.1.0 of the sync service (`cloudflare/`): `identites` table, Google sign-in, `/privacy` page.
- Lantern's code is now under the MIT licence (`LICENSE`). The books keep their own licences.

## [0.12.1] - 2026-12-05

### Fixed

- Moving from version 0.11: the installer could not rename the old installation ("encore utilisée et n'a pas pu être renommée") because, launched from the old Lantern with "Installer maintenant", it inherited the old folder as its working directory. The installer now leaves that folder first, and Lantern launches it from its own folder.

## [0.12.0] - 2026-12-05

Lantern becomes an ordinary Windows application: an installer built with electron-builder, and updates downloaded in the background from GitHub releases. Git and Node.js are no longer needed on the PC.

### Added

- **Windows installer** (`Lantern-Setup-X.Y.Z.exe`, NSIS, electron-builder): installs for the current user without administrator rights, in `%LOCALAPPDATA%\Programs\Lantern`, with Desktop and Start menu shortcuts. The application ships ready to run (interface already built, no `npm install`).
- **Updates with electron-updater**, all options on by default (Settings › Updates): check 15 seconds after launch, then every 6 hours (1, 3, 6, 12 or 24) and when the PC wakes up; background download of only the changed parts (`.blockmap`); install when Lantern closes; **Rechercher maintenant**, **Télécharger** (when background download is off) and **Redémarrer pour installer**, also in the notification area menu. While the repository is private, releases are read with the GitHub token Git already keeps on the PC.
- **What's new after an update**: a window shows the `CHANGELOG.fr.md` sections of the versions installed since the last one seen (can be turned off in Settings).
- **Open in the browser** (notification area icon, Settings › Startup): the installed application's interface in the usual browser, on the same local server.
- **Move from version 0.11 or earlier**: run from the old installation (Git copy), Lantern downloads the new installer, checks its checksum against the release's `latest.yml`, and offers "Installer maintenant". The installer closes the old Lantern, renames its folder to `Lantern-ancienne-installation`, removes the Inno Setup entry, its uninstaller and the "Lantern (navigateur)" shortcut; the new version then deletes that folder and moves launch with Windows over to `Lantern.exe`. Books and settings do not move.
- Release workflow on the cv model: build and checks without write access, then a separate job publishes the release as a draft and makes it visible only once the installer, its `.blockmap` and `latest.yml` are uploaded and checked. Unticking "publish" builds the installer only, as a trial.
- Tests: what's new between two versions (`test/changelog.test.mjs`), reading `latest.yml` and the Git credential (`test/desktop.test.mjs`).

### Changed

- Launch with Windows starts `Lantern.exe --autostart` (a development copy still starts Electron with its folder).
- Uninstalling (not an update) removes launch with Windows; books and settings are kept as before.

### Removed

- The Inno Setup installer and its script (`installer/`), the Git updater (`src/server/update.mjs`, `src/server/finish-update.mjs`), `Lantern.bat` and `Lantern (application).bat`.
- Settings › "Compte GitHub pour les mises à jour" (Git Credential Manager sign-in): updates no longer go through Git.

## [0.11.0] - 2026-11-29

Books no longer go through Git: Lantern's own sync service carries them from one PC to another, with a sign-in using the GitHub account.

### Added

- **Lantern's sync service** (`cloudflare/`): a Cloudflare Worker on `lantern.romainpiau.dev`, with R2 for the files and D1 for accounts, devices and the file index. 1 GB per account, 30-day trash, accounts that can be blocked. Deployment steps in `cloudflare/README.md`.
- **Sign in with GitHub** for book sync (Settings › Book sync): the browser opens GitHub's page, Lantern only reads the account name (no access to repositories). Each PC signed in to the same account shares the same books. The PC's key is kept in `%APPDATA%\Lantern\compte.json`, encrypted by Windows in the desktop application.
- **Automatic sync**: each save leaves a few seconds later; changes from the other PCs arrive at launch, every five minutes, when the PC wakes up, or with "Synchroniser maintenant". Before quitting, Lantern sends the last changes (ten seconds at most).
- **Conflicts without loss**: a file modified on two PCs at once keeps this PC's version, and the other PC's version is saved in `conflits\<date>\` of the data folder, with a notification and the list in Settings.
- **Trash** (Settings › Book sync › Corbeille): files deleted less than 30 days ago, with "Récupérer".
- **Connected PCs** (Settings): list of the PCs signed in to the account, "Déconnecter" for each, space used.
- **Sync status** at the top right ("Synchronisé", "Synchronisation…", "Hors ligne", "Se connecter"…); a click opens Settings.
- **"Marquer comme relu"** (Édition): the current text of the book becomes the reference for the marks of added, modified or removed lines.
- Tests: sync engine (`test/cloudsync.test.mjs`), end-to-end against a local service (`test/cloudsync-service.test.mjs`), takeover of a Git copy (`test/datafolder.test.mjs`), review (`test/review.test.mjs`), service tools (`cloudflare/test/`); continuous integration also checks `cloudflare/`.

### Changed

- **Takeover of the 0.10 data folder**: the Git copy of the books is kept as it is (no file moves); the text of each book at the last commit becomes its review reference, and the hidden `.git` folder is deleted after the first complete sync.
- **Édition marks lines changed since the last review** instead of since the last commit. The reference is kept on each PC (`.lantern\relecture\` in the data folder) and is never synced.
- The "Avec GitHub" sync setting becomes "Avec le service de Lantern (compte GitHub)"; Google Drive and "Aucune" stay.
- Settings › GitHub account becomes "GitHub account for updates": Git Credential Manager is now only used for Lantern's updates.

### Removed

- The **Commit et push** button, its dialog and the suggested commit messages: books are no longer committed or pushed to GitHub.
- Fallback that read missing shot images from GitHub's branch.

## [0.10.0] - 2026-11-27

The books leave the Documents folder: the data folder is now `%LOCALAPPDATA%\Lantern\donnees`.

### Changed

- **New default data folder**: `%LOCALAPPDATA%\Lantern\donnees` (`~/.local/share/lantern/donnees` outside Windows) instead of `Documents\Lantern`. It holds the Git copy of the books (`books\`, `conflits\`, `.git`). Settings stay in `%APPDATA%\Lantern` and the application in `%LOCALAPPDATA%\Programs\Lantern`; uninstalling still keeps the books.
- **Automatic move on first launch**: if no folder was chosen by hand in Settings and `Documents\Lantern` is Lantern's copy of the books, it is moved to the new folder with everything not yet pushed (commits, modified files, `conflits\`), with the same method as in 0.8: renamed when possible, otherwise copied, verified (same file list, same sizes) and only then deleted. If the move fails, nothing is deleted and Lantern keeps using `Documents\Lantern`, with a message also shown in Settings. A folder chosen by hand is never moved.

### Added

- **Open folder** (Settings › Books folder): opens the data folder in File Explorer.
- Tests for the move out of Documents (`test/datafolder.test.mjs`).

## [0.9.0] - 2026-11-25

Chapters can be renamed freely, and scenes can be added to a chapter's breakdown from Édition.

### Added

- **Rename a chapter** (Édition): the "Renommer" button next to the chapter title, or a double-click on it, gives the chapter any title, "Chapitre 1" included. Only the title line changes: the chapter's text and the line numbers of the storyboard stay the same. A title that is not a usual chapter heading ("Prologue", "Chapitre 3"…) is written on a line starting with `# `.
- **Chapters with a free title**: any line starting with `# ` begins a chapter (`# The departure`), in Édition, in reading mode and in imported files.
- **Add a scene** (Édition › Scènes du chapitre): "+ Ajouter une scène" opens a form (title, place, moment, first and last lines, note). A passage selected in the text fills in the lines; the scene gets the next number (S41, S42…) and takes its place in reading order in the storyboard. Its shots are then added in the storyboard.
- **Edit or delete a scene**: "Modifier" on the open scene changes its title, place, moment, lines or note, or deletes it. A scene whose shots have images cannot be deleted.
- Continuous integration (`.github/workflows/ci.yml`): `npm run check` and `npm test` on every push and pull request.
- Formatting with Prettier and linting with ESLint (`npm run format`, `npm run lint`), combined with type checking in `npm run check`.
- First automated tests (`npm test`, with `node --test`), including chapter renaming and commit message summaries.
- `CHANGELOG.md` (English) and `CHANGELOG.fr.md` (French) gather the notes of every version.

### Changed

- **Commit message suggested by "Commit et push"**: a renamed chapter is named under its former name ("texte (chapitre 1 renommé)", with "renommé en « … »" in the body), even when its text also changed. Added, modified or removed scenes are named with their number and title, the chapter they are in, and the fields that changed ("storyboard (scène S41 ajoutée)").
- A new chapter is numbered after the highest "Chapitre N", even when other chapters were renamed.
- Scenes with no place or moment show their lines instead; a scene with no shot says so in the storyboard.
- `README.md` in English, translated into French in `README.fr.md`, with Development and License sections.
- A release's notes come from its version's section in `CHANGELOG.md`.
- `package.json` declares the licence (`UNLICENSED`, private repository) and the display name (`productName`).

### Removed

- `docs/releases/` folder (one note per version), replaced by the changelog.

## [0.8.0] - 2026-11-21

Books leave the installation folder: they are stored in `Documents\Lantern`, and uninstalling or reinstalling no longer erases them.

### Added

- **Settings › Books folder**: shows the folder in use; "Change folder" moves the books there (copied, verified, then deleted from the old folder, with no duplicate). The path is saved in `%APPDATA%\Lantern\settings.json`.

### Changed

- **Books folder**: this PC's books (texts, storyboard, images, bible, commits not yet pushed) now live in `Documents\Lantern`, outside `%LOCALAPPDATA%\Programs\Lantern`. This folder contains `books\` (the books), `conflits\` (versions set aside during a disagreement) and a hidden Git copy (`.git`).
- **Automatic move on first launch**: the old copy (`.lantern-livres`, in the installation folder) is recreated in `Documents\Lantern` with its commits not yet pushed and its files not yet committed. The copy is verified (same file list, same sizes, same last commit) before the old location is deleted. If it fails, nothing is deleted: Lantern carries on with the old location and shows a message, also in Settings.
- **Uninstalling**: only the application files are deleted. The books folder and the settings are kept, and a reinstall finds the books again. The uninstaller warns if books are still in the old location.
- Google Drive mode is unchanged: it still uses the chosen Google Drive folder.

## [0.7.1] - 2026-11-20

Once launched, Lantern stays open in the background.

### Added

- **Settings**: warning about conflicts decided by Google Drive, shown when choosing the sync tool.

### Changed

- **Lantern stays open in the background**: whatever the launch mode, closing the window only hides it. The Lantern icon stays in the notification area: a click reopens the window, the menu (right click) offers "Ouvrir Lantern" and "Quitter Lantern". The application only stops through "Quitter Lantern" or the Task Manager.
- Started with Windows, Lantern still opens directly in the background, with no window.
- A relaunch after an update stays in the background if the window was hidden.

## [0.7.0] - 2026-11-20

Books can also travel from one PC to another through a Google Drive folder, instead of GitHub.

### Added

- **Sync through Google Drive**: Settings › Book sync now offers three choices: "With GitHub" (as in 0.6.0, default), "With a Google Drive folder" and "None".
- **Google Drive folder**: chosen with "Browse…" or by typing its path; the "My Drive" folders found on the PC are suggested (for example `G:\Mon Drive\Lantern`). Choose the same folder on each PC, with Google Drive for desktop installed and signed in.
- On activation, this PC's books missing from the folder are copied there; those already there (from another PC) are kept as they are. Nothing is deleted from the GitHub copy.
- When Google Drive brings changes from another PC, Lantern reloads the books (checked every ten seconds).

### Changed

- In Google Drive mode, the "Commit et push" button is hidden. When switching back to GitHub, the Drive folder's books are copied back into the Git copy: their changes appear in "Commit et push".

## [0.6.0] - 2026-11-20

Books travel from one PC to another without waiting for a new version.

### Added

- **Book sync between PCs** (Settings › Book sync, on by default): what is pushed with "Commit et push" on one PC (text, storyboard, images, bible, style…) reaches the others when Lantern launches, then every five minutes, without a release. The interface reloads the books when changes arrive. Lantern's code still only changes with releases.
- **Sync now**: button in Settings, with the status of the last sync.
- **Same passage modified on two PCs**: when pushing, the notification asks which version to keep for that passage ("Garder celle de ce PC" or "Garder celle de l'autre PC"). Everything else on both sides is kept, and the discarded version stays in the Git history.

### Changed

- **Nothing is overwritten**: a file modified on this PC and not yet pushed stays as it is; if another PC changed that same file, sync waits until it is pushed with "Commit et push".
- **Setup on first launch**: books move to a separate copy (`.lantern-livres`, in the Lantern folder) that follows GitHub. Book changes made on the PC and not yet pushed are carried over to it and merged with GitHub's; they then appear in "Commit et push". If there is a disagreement on the same passage, GitHub's version is kept and the PC's is set aside in `.lantern-conflits/` (Settings reports it).
- Setting turned off: books from the other PCs only arrive during a "Commit et push".

## [0.5.0] - 2026-11-20

Shot images travel from one PC to another, and an image can be deleted for good.

### Added

- **Permanent image deletion**: 🗑 button on each image, with confirmation. The image leaves the storyboard and its file is erased (it can still be found in the Git history). Rejecting an image (✕) only keeps and hides it, as before.
- **Delete rejected images**: button in the storyboard bar, with confirmation, to erase all rejected images at once.
- **Undoing a sort**: a second click on the active status (★, ✓ or ✕) puts the image back to "À trier" (to sort). A rejected image can thus come back.

### Changed

- **Images synced between PCs**: images dropped on storyboard shots (`books/<book>/images/`) are now part of the book's data. They appear in "Commit et push" like the text or the storyboard, and go to GitHub with them. After the update, on the PC where the images were dropped, open "Commit et push", keep the `images/…` files ticked and push: that is what makes them visible on the other PCs.
- **Images from another PC shown right away**: an image pushed from another PC but not yet arrived on this one (it arrives with the next version) is read directly from GitHub, without changing anything in the Lantern folder.
- The suggested commit message counts the image files added or deleted.

### Fixed

- Images stayed on the PC where they had been dropped: another PC saw where the images were without being able to display them.

## [0.4.1] - 2026-11-20

Launched when Windows starts, Lantern now opens in the background.

### Added

- **Notification area icon**: a click opens the window; the menu (right click) offers "Ouvrir Lantern" and "Quitter Lantern". Launching Lantern again from its shortcut also opens the window.

### Changed

- **Background start with Windows**: when the "Launch Lantern when Windows starts" setting is on, no window shows when the session opens. The update check and startup happen silently, and a Lantern icon appears in the notification area.
- In this mode, closing the window puts it back in the background; "Quitter Lantern" closes the application. A normal launch (shortcut) behaves as before.
- A relaunch after an update stays in the background as long as the window has not been opened.

## [0.4.0] - 2026-11-13

Move to Electron 45, a maintained version of the desktop application's engine.

### Changed

- **Electron 33 → 45**: Electron 33 was no longer maintained; version 45 brings more than two years of Chromium and Electron security fixes. `npm audit` no longer reports any vulnerability.
- On first launch, Lantern closes, downloads the new Electron version (one to two minutes), then reopens on its own.

## [0.3.1] - 2026-11-13

Preparing the move to a recent Electron version.

### Changed

- Electron's download accepts the new format of its download tool (`@electron/get` 5).

### Fixed

- **Updates**: when a new version changes the Electron version, installing the components always waits for the window to close, then Lantern relaunches on its own. Previously, the desktop application could try to replace Electron while it was running.

## [0.3.0] - 2026-11-13

Security fixes from the 13 November 2026 audit.

### Fixed

- **Bible and licence**: Markdown is sanitized before display. A sheet or licence holder containing HTML or a `javascript:` link can no longer run code in Lantern. Links in a sheet open in the usual browser.
- **Desktop application**: only `https:`, `http:` and `mailto:` links open externally; the window no longer leaves Lantern's interface; camera, microphone, location and notifications are denied (clipboard and full screen remain allowed).
- **Local server**: requests that do not arrive under the name `localhost` or `127.0.0.1` are refused, as are writes coming from another site (protection against "DNS rebinding"). A content security policy (CSP) forbids any external or inline script.
- **Updates**: only a version whose tag is on the main branch can be installed, by the application as well as by the installer. Components are installed without running npm package scripts.
- **Commit et push**: a code file moved into `books/` is now caught by the safeguard.
- Robustness: capped decompression of Word and LibreOffice documents, commit summary paths limited to book folders, shape checks on the licence and the storyboard.

## [0.2.8] - 2026-11-04

Adding books from the application: import a file or start a new book, with a book sheet to fill in freely.

### Added

- **Add a book**: **+** button next to the title, at the top. Two choices:
  - **Import a file**: Word (`.docx`), LibreOffice (`.odt`), text (`.txt`) or Markdown (`.md`), dropped or picked. The text is kept word for word, italics become `*text*`, and lines such as "Prologue", "Chapitre 1"… become chapters. The document's title and author are suggested when present.
  - **Start a new book**: a blank page with a first empty chapter, opened right away in Édition.
- **Book sheet**: title, author, genre, target audience, one-sentence idea, synopsis, world, main characters, themes, tone and notes. No field is mandatory. The sheet is filled in at creation or later (button next to the title) and saves itself.
- **Add a chapter** in Édition: adds an empty chapter at the end of the book. A text with no chapter title forms a single "Texte" block.
- The new book is pushed to GitHub with **Commit et push** (suggested message: "nouveau livre"). Its licence is chosen from the badge next to the title.

## [0.2.7] - 2026-11-04

The first book's storyboard broken down to the end of chapter 4, and new characters in the bible.

### Added

- **Storyboard**: 33 new scenes and 163 shots for chapters 2, 3, 4 and the first line of chapter 5.
- **Bible**: 14 new character sheets, each with what the book says, appearance proposals to validate and the block to paste into prompts.

### Fixed

- Chapter 1 storyboard line numbers are realigned with the current text.

## [0.2.6] - 2026-11-03

Change markers in Édition, more telling commit messages, pushes that no longer need redoing after an update.

### Added

- **Édition**: as in VS Code, lines added (green), modified (blue) or removed (red triangle) since the last commit are marked in the gutter and on a strip on the right; a click on the strip goes to the change. Chapters modified since the last commit have a blue line in the list.
- **Commit et push**: Ctrl+Enter starts the push.

### Changed

- **Commit et push**: the suggested message says what changed (for example "Livre : texte (chapitres 1 et 2) · storyboard (notes)", with per-chapter details below).
- **Édition**: the tools are in a full-width bar.

### Fixed

- **Commit et push after an update**: pushes already done no longer reappear as "to push". The update now also fetches the branch state on GitHub (without changing the PC's files), and a release's commits are no longer counted as the PC's commits.
- **Édition**: the text width slider no longer moves while adjusting it.

## [0.2.5] - 2026-11-03

Reading mode display fixes, adjustable text width in Édition.

### Added

- **Édition**: a slider sets the text width, hence the side margins; the setting is kept on the PC (double-click: default width).

### Fixed

- **Reading mode**: all paragraphs have the same width, font and size. Some of them used to take a style from the Édition tab (fixed width, font and size), in page as well as scroll display.
- **Reading mode**: the title at the top of the screen is centred.

## [0.2.4] - 2026-11-03

Fix for the desktop application install (electron.exe not found).

### Fixed

- **electron.exe not found**: with recent Node versions, Electron's download stopped after the archive's first file without reporting an error. Lantern now unpacks Electron itself (with the `tar` tool shipped with Windows), then checks that `electron.exe` is present. Running the installer again repairs an existing installation without touching the books.

## [0.2.3] - 2026-11-03

Background push to GitHub, more reliable links to the text.

### Changed

- **Commit et push in the background**: the window closes on click, the push continues while Lantern stays usable. The button shows "Envoi en cours…" (pushing), then a notification at the bottom right gives the result (or the error, with "Réessayer", retry).
- **Links of points raised**: a passage moved far from its original line, even into another chapter, is found; a passage that no longer exists in the text (probably already corrected) appears dotted grey in the list, and a click opens the given line and says so clearly.

### Fixed

- **Links of points raised**: arriving in Édition from a link, the page now scrolls to the passage (it sometimes stayed at the top of the chapter).
- **Édition**: the page no longer jumps up suddenly while typing.

## [0.2.2] - 2026-11-03

Automatic saving of the text in Édition.

### Changed

- **Édition**: the text saves itself to the book's file, less than a second after the last keystroke, and also when switching tabs or opening Commit et push. All that remains is to push with Commit et push. An indicator shows "Enregistrement…" (saving), "Enregistré" (saved) or any failure.
- **Commit et push**: after a push, the window has a single "Fermer" (close) button.

### Removed

- **Édition**: "Enregistrer" (save) and "Annuler" (cancel) buttons, no longer needed.

## [0.2.1] - 2026-11-03

Display settings are kept from one launch to the next.

### Changed

- Closing Lantern directly from reading mode resumes reading at the same place on the next launch.

### Fixed

- **Settings kept on the PC**: reading mode settings (display, theme, size, font…), reading position, the open tab and chapter, and unsaved changes in the Édition tab are saved in `affichage.json` in the settings folder (`%APPDATA%\Lantern`). The desktop application used to lose them at each launch.

## [0.2.0] - 2026-11-03

A visual style for each book, an always-editable Édition tab, reworked scrollbars.

### Added

- **Book style** (button in reading mode): for each book, the appearance of what surrounds the text, without ever touching the novel's text.
  - Ready-made moods: Moonlit night, Parchment, Forest, Embers.
  - Colours of the background, page, text, titles, accent and markers (running heads, page numbers).
  - Decor around the pages: vignette, mist, grain, stripes or image (darkened, blurred as desired).
  - Page frame, title font, ornament, drop cap.
  - Saved with the book (`book.json`, image in `decor/`), pushed with Commit et push; a switch shows only the reading theme.

### Changed

- **Édition**: the open chapter is always editable.
  - Line numbers, start and extent of scenes shown next to the text.
  - Ctrl+S saves the chapter; "Annuler" (cancel) goes back to the saved text.
  - Unsaved changes are kept on the PC when switching chapters or tabs (orange dot in the chapter list).
  - Search (Ctrl+F) still covers the whole book, unsaved changes included.
- **Commit et push**: the button glows softly while changes are waiting to be pushed, and jumps at each new change.
- **Scrollbars** thin and rounded throughout the application, in the theme's colours in reading mode.

### Removed

- **Édition**: "Modifier le texte" (edit text) button.

## [0.1.0] - 2026-11-03

Reading mode, search in the text, and updates limited to published versions.

### Added

- **Reading mode** (button at the top, or the L key): the book alone, full screen if desired, with pages to turn.
  - Single page, double page (the sheet turns around the spine) or continuous scroll display.
  - Paper, Sepia, Night and Lantern themes; size, font, line spacing, justification.
  - Adjustable text width in single page and scroll: 60% of the screen by default, or Auto for the full width.
  - Storyboard illustrations (each shot's favourite image) placed in the text.
  - Table of contents, progress bar, resuming at the last reading position.
- **Search** (Ctrl+F) in Édition, in the chapter editor and in reading mode, ignoring case, accents and apostrophe variants.
- **Points raised in the text**: each quoted passage is a link that opens Édition at the line and highlights the passage.

### Changed

- The "Lecture" tab is now called **Édition**.
- **Updates**: Lantern now only installs from published versions (releases). Code pushed to `main` without a release no longer reaches the PC.
- **Commit et push**: if GitHub has moved on, the commit is merged with the branch without fetching code onto the PC (Git 2.38 or later).

## [0.0.3] - 2026-11-02

New Lantern icon.

### Changed

- Application icon (lantern with rounded corners): window, shortcuts, installer, browser tab, top bar and splash screen.

## [0.0.2] - 2026-11-02

GitHub sign-in through the browser: no more token to create.

### Added

- Sign-in to the GitHub account through the browser (Git Credential Manager), in the installer and in Settings: sign in, switch account, sign out. A 0.0.1 installation updates itself on the next launch.

### Removed

- The GitHub token is no longer requested.

## [0.0.1] - 2026-11-02

First installable version of Lantern.

### Added

- Windows installer (`Lantern-Setup-0.0.1.exe`): installs Git and Node.js if missing, copies Lantern to `%LOCALAPPDATA%\Programs\Lantern`, creates shortcuts on the Desktop and in the Start menu, and offers to launch it when Windows starts. Lantern then appears in Windows' installed apps, from which it can be uninstalled.
- Novel reading, storyboard (shots, prompts, sorting generated images) and character bible.
- Licence per book.
- "Commit et push" button to push book data to GitHub.
- Automatic update at each launch, from the `main` branch.
- Settings: automatic update, launch with Windows, GitHub token.
