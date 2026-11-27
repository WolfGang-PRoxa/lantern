[Français](README.fr.md)

# Lantern

Lantern turns a novel into film pre-production: reading the text, breaking it down into scenes and shots, a character bible, then sorting the images generated for each shot. Eventually, shots will be exportable to a video generation model.

The first book worked on is _Livre_.

## Installation (Windows)

The installer copies the application to `%LOCALAPPDATA%\Programs\Lantern`, creates "Lantern" shortcuts on the Desktop and in the Start menu, and offers to launch it when Windows starts. Lantern then appears in Windows' installed apps, from which it can be uninstalled.

1. Download `Lantern-Setup-<version>.exe` from the repository's [Releases](https://github.com/WolfGang-PRoxa/lantern/releases) page (the repository is private: be signed in to GitHub in the browser), then run it. The executable is not signed: if Windows shows "Windows protected your PC", click "More info", then "Run anyway".
2. During installation, a command window opens and installs Git and Node.js if they are missing (with winget).
3. A GitHub page then opens in the browser: sign in if needed, then click **Authorize** to authorize Git Credential Manager. Installation continues on its own.

Running the installer again later repairs or updates the existing installation, without touching the books.

### Books folder

This PC's books (texts, bible, storyboard, images dropped on shots, commits not yet pushed) are not stored with the application but in the **data folder**, `%LOCALAPPDATA%\Lantern\donnees` by default (next to the application, `%LOCALAPPDATA%\Programs\Lantern`, but outside it; settings stay in `%APPDATA%\Lantern`):

| Location                      | Contents                                                               |
| ----------------------------- | ---------------------------------------------------------------------- |
| `<data folder>\books\<book>\` | The books                                                              |
| `<data folder>\conflits\`     | Versions set aside during a disagreement with GitHub (see "Book sync") |
| `<data folder>\.git\`         | Git copy of the books (hidden folder): history, commits not yet pushed |

Uninstalling or reinstalling Lantern therefore does not touch the books. **Settings › Books folder › Open folder** opens it in File Explorer. The folder is changed in **Settings › Books folder**: the books are moved there (copied, verified, then deleted from the old folder; nothing is left duplicated). The new folder must be empty or not exist yet. The chosen path is saved in `%APPDATA%\Lantern\settings.json` (key `dataFolder`).

Up to version 0.7, books were in the installation folder (`.lantern-livres`). On the first launch of version 0.8, Lantern moves them to the data folder along with everything not yet pushed to GitHub (commits and modified files), verifies the copy (same file list, same sizes, same last commit), and only then deletes the old location. If the move fails (data folder already used by something else, for example), nothing is deleted: Lantern carries on with the old location and shows the problem, also in Settings, where another folder can be chosen.

Versions 0.8 and 0.9 kept the data folder in `Documents\Lantern`. On the first launch of version 0.10, if no folder was chosen by hand in Settings and `Documents\Lantern` is Lantern's copy of the books, Lantern moves it to `%LOCALAPPDATA%\Lantern\donnees` with everything not yet pushed (commits, modified files, `conflits\`): renamed in one go when possible, otherwise copied, verified (same file list, same sizes), and only then deleted. If the move fails, nothing is deleted and Lantern keeps using `Documents\Lantern`. A folder chosen by hand in Settings, even `Documents\Lantern`, is never moved.

Without the executable, the repository's `installer/` folder contains the same installer as a script: double-click `Installer Lantern.bat`. Run from an old copy of Lantern, this script also carries over the images dropped on shots and reports texts modified but not yet pushed to GitHub.

### GitHub sign-in

Lantern uses the GitHub account signed in to the browser, with no token to create: Git Credential Manager (shipped with Git for Windows) opens GitHub's authorization page, then Windows keeps the access in its Credential Manager, never in the repository. This sign-in is used for updates and for the "Commit et push" button. It can be redone or changed from Lantern, Settings › GitHub account.

### Updates

At each launch, Lantern moves to the latest version published on GitHub (Releases page, tag `vX.Y.Z`), reinstalls its components if needed, then opens. Code pushed to `main` without a release is never installed: a version only reaches the PC once published. Books, on the other hand, follow `main` without waiting for a release (see "Book sync"). Offline, the installed version opens directly. Book changes made on the PC are kept, and those already pushed are not offered for pushing again; if an update touches a file modified on the PC and not yet saved, it waits until that file is pushed with "Commit et push".

### Settings

The ⚙ button at the top right opens the PC's own settings:

| Setting                            | Effect                                                                                                                             |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Update Lantern at each launch      | Turns automatic updates on or off; the "Check for updates" button runs one on demand                                               |
| Launch Lantern when Windows starts | Opens Lantern when the session opens                                                                                               |
| Book sync                          | With GitHub (default), with a Google Drive folder, or none                                                                         |
| Books folder                       | This PC's data folder (`%LOCALAPPDATA%\Lantern\donnees` by default); "Open folder" shows it, "Change folder" moves the books there |
| GitHub account                     | Browser sign-in, account switch, sign-out                                                                                          |

Settings are saved in `%APPDATA%\Lantern\settings.json`.

### Uninstalling

From Windows' installed apps (Settings › Apps), entry "Lantern". Uninstalling removes the application files (`%LOCALAPPDATA%\Programs\Lantern`), the shortcuts and the launch with Windows. The books folder (`%LOCALAPPDATA%\Lantern\donnees` by default) and the settings (`%APPDATA%\Lantern`) are kept: after a reinstall, Lantern finds the books as they were, including what had not yet been pushed to GitHub. To erase everything, delete these two folders by hand afterwards.

If books are still in the old location, in the application folder (Lantern 0.7 or earlier, or a move that did not complete), the uninstaller warns before deleting them.

## Running without installing

Requirement: [Node.js](https://nodejs.org), LTS version.

- **Browser**: double-click `Lantern.bat`. Lantern opens at http://localhost:4317. The command window must stay open while in use.
- **Application**: double-click `Lantern (application).bat`. Lantern opens in its own window.

The first launch installs the dependencies (one to two minutes).

From the command line, or on macOS and Linux: `npm install` once, then `npm start` (browser) or `npm run desktop` (application).

## Features

| View              | Features                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Books             | **+** button next to the title: import a file (Word `.docx`, LibreOffice `.odt`, text `.txt`, Markdown `.md`) or start a new book. Imported text is kept word for word (italics become `*text*`) and lines such as "Prologue", "Chapitre 1"… or "# Any title" become chapters. A book sheet (title, author, genre, audience, one-sentence idea, synopsis, world, characters, themes, tone, notes) is filled in at creation or later with the button next to the title; no field is mandatory and it saves itself (`details` in `book.json`). The menu at the top switches between books                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Édition (editing) | The novel's text chapter by chapter, always editable and saved automatically to the book's file shortly after the last keystroke (all that remains is to push it with "Commit et push"), with line numbers, the start and extent of scenes, and shots shown alongside; search (Ctrl+F) across the whole book; "+ Ajouter un chapitre" adds an empty chapter at the end (a text with no chapter title forms a single "Texte" block, which then becomes chapter 1); "Renommer" (or a double-click on the title) gives a chapter any title, "Chapitre 1" included (only its title line changes, written as "# Title" when it is not a usual chapter heading); "+ Ajouter une scène" adds a scene to the chapter's breakdown (title, place, moment, first and last lines, note; a passage selected in the text fills the lines), and "Modifier" on a scene edits or deletes it (a scene with images cannot be deleted). If a save fails, the chapter draft stays kept on the PC (orange dot in the chapter list). A slider at the top sets the text width, hence the side margins (double-click: default width). As in VS Code, lines added (green), modified (blue) or removed (red triangle) since the last commit are marked in the gutter and on a strip on the right (a click goes there); a blue line flags chapters modified since the last commit in the list |
| Reading mode      | "Mode lecture" button at the top (or the L key): the book alone, full screen if desired, with pages to turn (see below)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Storyboard        | List of shots, copy of the full prompt, dropping generated images, sorting as favourite, kept or rejected, directing notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Bible             | Sheets for characters, creatures and the visual style, copy of the reference sheet prompts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Settings          | Updates, book sync, launch with Windows, GitHub account                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Commit et push    | Button at the top right: list of modified data files (books only), choice of files, commit message suggested from what changed (chapters edited and number of paragraphs, chapters renamed, scenes added, modified or removed, notes, prompts, image sorting, points raised, bible sheets, style…), then push to GitHub. The button glows softly while changes are waiting to be pushed, and jumps at each new change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

Generating images from Lantern is not available yet. Meanwhile, a shot's prompt is copied, the image is generated in an external service, then dropped on the shot.

### Reading mode

Reading mode hides everything but the book and resumes where reading stopped (or at the start of the chapter open in Édition). The **Aa** button adjusts the display. Settings, reading position, the open tab and chapter, and unsaved changes are kept on the PC, in `affichage.json` in the settings folder (`%APPDATA%\Lantern` on Windows), and restored at each launch.

| Setting                  | Choices                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Display                  | Page (one page at a time), Double page (open book, from a wide enough window), Scroll (the whole book continuously) |
| Theme                    | Paper, Sepia, Night, Lantern                                                                                        |
| Text                     | Size, font (Palatino, Georgia, sans-serif), line spacing, justification                                             |
| Text width               | In Page and Scroll: share of the screen width taken by the text (60% by default), or Auto for the full width        |
| Storyboard illustrations | Shows each shot's favourite (or kept) image at the start of its passage                                             |
| Page animation           | In double page, the sheet turns around the spine; in single page, the page slides                                   |

### Book style

The **Style du livre** button in reading mode sets, for each book, the appearance of what surrounds the text. The novel's text itself is never modified. The style is saved with the book (`style` in `book.json`, decor image in `decor/`) and is pushed with "Commit et push"; each setting left empty follows the reading theme chosen on the PC, and a switch shows only the reading theme.

| Setting                | Choices                                                                                                               |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Mood                   | Moonlit night, Parchment, Forest, Embers: a starting point, each setting stays editable                               |
| Colours                | Background around the pages, page, text, titles, accent (drop caps, ornaments), markers (running heads, page numbers) |
| Decor around the pages | Plain, vignette, mist, grain, stripes, or an image (darkened and blurred as desired)                                  |
| Page frame             | None, rule, double rule, corners                                                                                      |
| Titles                 | Text font, classic, capitals, modern                                                                                  |
| Ornament               | Sign on the title page and at the end of the book (❦, ❧, ✦, ⁂, ◆, ☾ or none)                                          |
| Drop cap               | Large initial at the start of each chapter, or not                                                                    |

Turning pages: keyboard arrows, Space, Page Up / Page Down, mouse wheel, click on the left or right edge of the page, or a finger swipe on a touch screen. A click in the centre shows or hides the bars, which also fade on their own while reading. **Sommaire** goes to a chapter, the bottom bar to any page, **Rechercher** (Ctrl+F) to each occurrence of a word in the book. F toggles full screen, Escape leaves reading mode.

### Search

Ctrl+F opens search in Édition and in reading mode, across the whole book (in Édition, unsaved changes included). It ignores case, accents and apostrophe variants. Enter goes to the next result, Shift+Enter to the previous one, Escape closes the bar.

### Points raised in the text

Storyboard remarks (`remarks` in `storyboard.json`) can point to the text: `[displayed text](L15)` opens Édition at line 15 and highlights "displayed text"; `[displayed text](L20 "passage")` highlights "passage". If lines have been added or removed since, the passage is searched for in neighbouring lines, then in the whole book. A passage that no longer exists (probably already corrected) appears dotted grey in the list; a click then opens the given line and says so.

## Pushing changes to GitHub

The **Commit et push** button is for book data (text, bible, storyboard, images, licence, style, in `books/`): Lantern's code is never pushed by this button. It records the modified files in a commit, first fetches the books pushed from the other PCs, then pushes everything to `main`. The number shown on the button is the number of files modified since the last commit. Once "Commit et push" is started, the window closes: the push runs in the background (the button shows "Envoi en cours…") and Lantern stays usable; a notification at the bottom right gives the result.

Requirements:

- [Git](https://git-scm.com/download/win) installed, and the Lantern folder obtained with `git clone` (a copy downloaded as a ZIP cannot be pushed): Lantern creates the books' Git copy, in the data folder, from it;
- GitHub access already configured for Git on the PC (Git for Windows' credential manager opens a sign-in window on the first push);
- a Git name and e-mail; if they are missing, Lantern asks for them and saves them in the books' copy.

If the same passage was modified on this PC and on another one, the notification asks which version to keep for that passage ("Garder celle de ce PC" or "Garder celle de l'autre PC"); everything else on both sides is kept, and the discarded version stays in the Git history.

## Book sync

Setting **Settings › Book sync**, on by default. A PC's books do not live in the code folder but in a separate Git copy, in the data folder (`%LOCALAPPDATA%\Lantern\donnees` by default, see "Books folder"), which follows GitHub's `main` branch. This copy contains only the books (`books/`), with its own history. What is pushed with "Commit et push" from one PC reaches the others when Lantern launches, then every five minutes (or with "Synchroniser maintenant"), without a release; the interface then reloads the books. Lantern's code, on the other hand, only changes with releases.

- A file modified on this PC and not yet pushed is never overwritten: if another PC changed that same file, sync waits until it is pushed with "Commit et push".
- Setup (on first launch, if there is no copy yet): the copy is created from the installation's repository, then the book changes made on this PC and not yet pushed are carried over to it, merged with GitHub's. If there is a disagreement on the same passage, GitHub's version is kept and the PC's version is set aside in the data folder's `conflits` folder. The installation's `books/` folder then returns to the release state (its changes stay in a `git stash` of the installation).
- "None" setting: nothing arrives on its own; books from the other PCs only arrive during a "Commit et push". Books stay in the data folder.
- **With a Google Drive folder** (alternative to GitHub, unchanged by the data folder): books are read and written directly in a Google Drive folder chosen in Settings (for example `G:\Mon Drive\Lantern`, the same on each PC); Google Drive for desktop, installed on each PC, carries them from one to the other. This PC's books missing from the folder are copied there, those already there are kept as they are. Lantern reloads the books when Drive brings changes (checked every ten seconds). Warning: Lantern merges nothing in this mode; if the same book is modified on two PCs before Drive has carried the changes, Google Drive decides (usually, the last save wins), which Settings points out when choosing. "Commit et push" is not used in this mode; when switching back to GitHub, the folder's books are copied back into the Git copy and their changes appear in "Commit et push".
- Without the copy (Git missing, or data folder impossible to create), Lantern falls back on the books in the installation folder and says so; pushing then merges the commit with GitHub without modifying the PC's files (Git 2.38 or later). In that case, push the books to GitHub before any uninstall.

## Rules

- **Each book has its own licence**, chosen from the badge next to the title in the application. It is saved in `book.json` and written out in the book's `LICENSE.md` file. _Livre_ is under an **all rights reserved** licence ([books/livre/LICENSE.md](books/livre/LICENSE.md)).
- **The novel's text is only modified by its author**, from the Édition view. Lantern never rewrites the novel by itself.
- Images dropped on shots (`books/<book>/images/`) are part of the book's data: they go to GitHub with "Commit et push" and so appear on the other PCs. An image can be rejected (hidden, but kept) or permanently deleted (it stays in the Git history).

## Development

Requirements: [Node.js](https://nodejs.org) 22 (the version used by continuous integration) and Git.

```sh
npm ci                # installs dependencies
npm run dev:server    # local server (port 4317), restarted on every change
npm run dev           # interface with hot reload (Vite), in a second terminal
```

| Command             | Effect                                                               |
| ------------------- | -------------------------------------------------------------------- |
| `npm start`         | Builds the interface and opens Lantern in the browser                |
| `npm run desktop`   | Builds the interface and launches the desktop application (Electron) |
| `npm run serve`     | Starts the local server without rebuilding the interface             |
| `npm run build`     | Builds the interface into `dist/`                                    |
| `npm run format`    | Formats all code with Prettier                                       |
| `npm run lint`      | Checks the code with ESLint                                          |
| `npm run typecheck` | Checks the interface's TypeScript types                              |
| `npm run check`     | Formatting (Prettier), ESLint and types: must pass before each push  |
| `npm test`          | Runs the tests (`node --test`)                                       |

On every push, continuous integration (`.github/workflows/ci.yml`) runs `npm run check` and `npm test`. Prettier leaves the `books/` folder alone: book text is never reformatted.

### Publishing a version

The version has a single source, `version` in `package.json` (format `X.Y.Z`). To publish: update this version, move the entries under `## [Unreleased]` to a `## [X.Y.Z] - YYYY-MM-DD` section in `CHANGELOG.md` and `CHANGELOG.fr.md`, push to `main`, then run the "Release" workflow (Actions tab, version `X.Y.Z`) or push the tag `vX.Y.Z`. The workflow builds `Lantern-Setup-X.Y.Z.exe` and creates the `vX.Y.Z` release, with this version's section of `CHANGELOG.md` as its notes.

## Repository layout

| Folder                            | Contents                                                                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `books/livre/`               | The novel (`livre.txt`), its licence (`LICENSE.md`), its bible (`bible/`) and its storyboard (`storyboard.json`)          |
| `src/client/`                     | The interface (React)                                                                                                          |
| `src/server/`                     | The local server: reading and writing books, commits and push, updates, settings                                               |
| `src/desktop/`                    | The desktop application version (Electron) and its icon                                                                        |
| `installer/`                      | The Windows installer: `install.ps1` (steps), `lantern.iss` (Inno Setup executable), `Installer Lantern.bat` (script launcher) |
| `scripts/`                        | Maintenance scripts (`release-notes.mjs`: release notes taken from `CHANGELOG.md`)                                             |
| `test/`                           | Automated tests (`npm test`)                                                                                                   |
| `.github/workflows/`              | Continuous integration (`ci.yml`) and version publishing (`release.yml`)                                                       |
| `CHANGELOG.md`, `CHANGELOG.fr.md` | Version history (English, French)                                                                                              |
| `%LOCALAPPDATA%\Lantern\donnees\` | On each PC (outside the repository and the installation): data folder, copy of the books synced with `main`                    |
| `docs/`                           | Design notes                                                                                                                   |

Adding a book: **+** button at the top of the application, which creates `books/<name>/` with `book.json` (title, author, book sheet, text file) and the text; the folder name stays the same if the title changes later. The licence is then chosen from the badge next to the title.

## License

Lantern's code is not open source: private repository, all rights reserved (`"license": "UNLICENSED"` in `package.json`). Each book has its own licence (see "Rules"); _Livre_ is under an all rights reserved licence.

## Documents

- [Framing document](https://claude.ai/artifact/G8AU52nRAeS1BYExwsi77h)
- [Phase 0: character consistency test](docs/phase-0.md)
