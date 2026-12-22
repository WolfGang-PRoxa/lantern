[Français](README.fr.md)

# Lantern

Lantern turns a novel into film pre-production: reading the text, breaking it down into scenes and shots, a character bible, then sorting the images generated for each shot. Eventually, shots will be exportable to a video generation model.

## Installation (Windows)

The installer (`Lantern-Setup-<version>.exe`, built with electron-builder) installs Lantern for the current user, without administrator rights, in `%LOCALAPPDATA%\Programs\Lantern`, creates "Lantern" shortcuts on the Desktop and in the Start menu, then opens Lantern. It needs neither Git nor Node.js. Lantern then appears in Windows' installed apps, from which it can be uninstalled.

1. Download `Lantern-Setup-<version>.exe` from the repository's [Releases](https://github.com/WolfGang-PRoxa/lantern/releases) page (while the repository is private: be signed in to GitHub in the browser), then run it. The executable is not signed: if Windows shows "Windows protected your PC", click "More info", then "Run anyway".
2. Launch with Windows is turned on in **Settings › Startup**.

Running the installer again repairs or updates the existing installation, without touching the books.

**Moving from version 0.11 or earlier** (Lantern installed as a Git copy of the repository, Inno Setup installer): the old installation updates itself to 0.12 as before, then 0.12 downloads the new installer (its checksum checked against the release's `latest.yml`) and offers **Install now**. The installer closes the old Lantern, renames its folder to `Lantern-ancienne-installation` (nothing is deleted at that point), removes the old entry from installed apps and the "Lantern (navigateur)" shortcut, then installs Lantern. Once launched, the new version deletes `Lantern-ancienne-installation` and moves launch with Windows over to `Lantern.exe`. Books (`%LOCALAPPDATA%\Lantern\donnees`) and settings (`%APPDATA%\Lantern`) do not move. If that folder still holds books from version 0.7 or earlier (`.lantern-livres`), it is kept. A development copy elsewhere (`npm run desktop`) is never affected.

### Language

Lantern's interface is in English or French. On the first launch of a new installation, Lantern asks which one to use, with the system's language preselected; it can be changed at any time in **Settings › General › Language** (saved as `language` in `%APPDATA%\Lantern\settings.json`). A Lantern installed before version 0.15 stays in French without asking. The text of books is never translated; a new book takes the interface's language, which sets the word used for new chapters ("Chapter 2" or "Chapitre 2"), and headings in both languages are recognised. Interface texts live in `src/locales/en.json` (reference) and `src/locales/fr.json`.

### Theme

The interface follows Windows' light or dark mode, or stays light or dark: **Settings › General › Theme** (**Match Windows**, **Light**, **Dark**; saved as `theme` in `%APPDATA%\Lantern\settings.json`). With **Match Windows**, the default of a new installation, Lantern changes as soon as Windows does, title bar included. A Lantern installed before version 0.16 stays dark until another theme is chosen. Reading mode keeps its own themes (see "Reading mode"). Both sets of colours are variables at the top of `src/client/styles.css`.

### Books folder

This PC's books (texts, bible, storyboard, images dropped on shots) are not stored with the application but in the **data folder**, `%LOCALAPPDATA%\Lantern\donnees` by default (next to the application, `%LOCALAPPDATA%\Programs\Lantern`, but outside it; settings stay in `%APPDATA%\Lantern`):

| Location                      | Contents                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| `<data folder>\books\<book>\` | The books                                                                                |
| `<data folder>\conflits\`     | Versions set aside when a file was modified on two PCs at once (see "Book sync")         |
| `<data folder>\.lantern\`     | Folder marker, sync state and review references of this PC (hidden folder, never synced) |

Uninstalling or reinstalling Lantern therefore does not touch the books. **Settings › Books folder › Open folder** opens it in File Explorer. The folder is changed in **Settings › Books folder**: the books are moved there (copied, verified, then deleted from the old folder; nothing is left duplicated). The new folder must be empty or not exist yet. The chosen path is saved in `%APPDATA%\Lantern\settings.json` (key `dataFolder`).

Up to version 0.7, books were in the installation folder (`.lantern-livres`). On the first launch of version 0.8, Lantern moves them to the data folder along with everything not yet pushed to GitHub (commits and modified files), verifies the copy (same file list, same sizes, same last commit), and only then deletes the old location. If the move fails (data folder already used by something else, for example), nothing is deleted: Lantern carries on with the old location and shows the problem, also in Settings, where another folder can be chosen.

Versions 0.8 and 0.9 kept the data folder in `Documents\Lantern`. On the first launch of version 0.10, if no folder was chosen by hand in Settings and `Documents\Lantern` is Lantern's copy of the books, Lantern moves it to `%LOCALAPPDATA%\Lantern\donnees` with everything not yet pushed (commits, modified files, `conflits\`): renamed in one go when possible, otherwise copied, verified (same file list, same sizes), and only then deleted. If the move fails, nothing is deleted and Lantern keeps using `Documents\Lantern`. A folder chosen by hand in Settings, even `Documents\Lantern`, is never moved.

Up to version 0.10, the data folder was a Git copy of the books, pushed from Lantern with Git. On the first launch of version 0.11, Lantern takes it over as it is: no file moves, the text of each book at the last commit becomes its review reference (see "Edit"), and the hidden `.git` folder is deleted after the first complete sync with Lantern's service.

### Signing in with GitHub

**Book sync** (Settings › Book sync): "Sign in with GitHub" or "Sign in with Google" opens the sign-in page in the browser; Lantern only asks for the account's identity (GitHub name or Google email address), with no access to repositories, emails or files. Each PC signed in to the same account shares the same books. The PC's key is kept in `%APPDATA%\Lantern\compte.json`, encrypted by Windows for the user's session.

### Updates

The installed Lantern looks for a new version on the repository's Releases page (electron-updater reads the latest release's `latest.yml`): 15 seconds after launch, then every 6 hours (adjustable), and when the PC wakes up. A version found is downloaded in the background, only the changed parts of the application (differential download, `.blockmap` file), then installed when Lantern closes, or straight away with **Restart to install** (Settings, or the notification area icon). After an update, Lantern shows what's new in that version (taken from `CHANGELOG.md`, or `CHANGELOG.fr.md` when the interface is in French). Code pushed to `main` without a release is never installed. Books are not part of updates: they live in the data folder and go from one PC to another through book sync.

While the repository is private, the GitHub token Git already keeps on the PC (Git Credential Manager) is used to read the releases; without it, updates find no version. Once the repository is public, no token is needed.

### Settings

The gear button at the top right opens the PC's own settings:

| Setting                            | Effect                                                                                                                                                           |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| General                            | Interface language (English or French), theme (Match Windows, Light, Dark)                                                                                       |
| Updates                            | Automatic check and its frequency, background download, install when closing, what's new; "Check now", "Restart to install"                                      |
| Launch Lantern when Windows starts | Starts Lantern in the background when the session opens; "Open in the browser" shows the same books in the usual browser                                         |
| Window                             | At launch: large window, or custom size and position; keep Lantern in the notification area when its window is closed; Desktop and Start menu shortcuts          |
| Book sync                          | Through Lantern's service, with a GitHub or Google account (both can lead to the same account); connected PCs, trash                                             |
| Books folder                       | This PC's data folder (`%LOCALAPPDATA%\Lantern\donnees` by default); "Open the folder" shows it, "Change folder" moves the books there                           |
| Help                               | User guide and keyboard shortcuts; "Report a problem" copies the version, the system and the end of the error log, then opens a new GitHub issue; "Open the log" |

Settings are saved in `%APPDATA%\Lantern\settings.json`.

### Keyboard shortcuts

| Keys                         | Effect                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------ |
| `Ctrl+,`                     | Open the settings; again, go back to the previous view                                           |
| `F1`                         | Open the help (Settings › Help)                                                                  |
| `Ctrl+F`                     | Search the book                                                                                  |
| `L`, `Esc`                   | Open, leave reading mode                                                                         |
| Arrows, `Space`, `F`         | In reading mode: turn the pages, full screen                                                     |
| `Ctrl+=`, `Ctrl+-`, `Ctrl+0` | Enlarge, shrink or reset the size of the interface                                               |
| `Ctrl+W`                     | Close the window (quits Lantern, or keeps it in the notification area, depending on the setting) |

### Error log

Lantern writes its errors to `%APPDATA%\Lantern\logs\lantern.log`: date, level (ERROR, WARNING, INFO; ERREUR, AVERTISSEMENT, INFO when the interface is in French), version and message, about 1 MB per file, three files in rotation (`lantern.log`, `lantern.1.log`, `lantern.2.log`). `%APPDATA%\Lantern\journal.json` keeps the last 100 entries. It records unexpected errors of the application, the local server and the window, failed syncs and updates, and the start of each launch. Keys, tokens, sign-in codes, email addresses and the Windows account name are masked before writing (`src/server/journal.cjs`).

When something fails, the message says what happened and what to do; "Copy details" copies the technical detail and "Open the log" opens the log. To report a problem: Settings › Help › "Report a problem" (a GitHub account is needed; check the pasted text before sending, the issue is public).

### Uninstalling

From Windows' installed apps (Settings › Apps), entry "Lantern". Uninstalling removes the application files (`%LOCALAPPDATA%\Programs\Lantern`), the shortcuts and the launch with Windows. The books folder (`%LOCALAPPDATA%\Lantern\donnees` by default) and the settings (`%APPDATA%\Lantern`) are kept: after a reinstall, Lantern finds the books as they were, including what had not yet been synced. To erase everything, delete these two folders by hand afterwards.

## Running without installing

Requirement: [Node.js](https://nodejs.org), LTS version. `npm install` once, then `npm run desktop` (application, Electron) or `npm start` (browser, http://localhost:4317). A copy run this way does not update itself: `git pull` brings the code.

The installed application also opens in the browser: Settings › Startup › **Open in the browser** (or the notification area icon, when it is shown), on the same local server as its window.

## Features

| View         | Features                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Books        | **+** button next to the title: import a file (Word `.docx`, LibreOffice `.odt`, text `.txt`, Markdown `.md`) or start a new book. Imported text is kept word for word (italics become `*text*`) and lines such as "Prologue", "Chapter 1", "Chapitre 1"… or "# Any title" become chapters. A book sheet (title, author, genre, audience, one-sentence idea, synopsis, world, characters, themes, tone, notes) is filled in at creation or later with the button next to the title; no field is mandatory and it saves itself (`details` in `book.json`). The menu at the top switches between books                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Edit         | The novel's text chapter by chapter, always editable and saved automatically to the book's file shortly after the last keystroke, then synced to the other PCs, with line numbers, the start and extent of scenes, and shots shown alongside; search (Ctrl+F) across the whole book; "+ Add a chapter" adds an empty chapter at the end (a text with no chapter title forms a single "Text" block, which then becomes chapter 1); "Rename" (or a double-click on the title) gives a chapter any title, "Chapter 1" included (only its title line changes, written as "# Title" when it is not a usual chapter heading); "+ Add a scene" adds a scene to the chapter's breakdown (title, place, moment, first and last lines, note; a passage selected in the text fills the lines), and "Edit" on a scene edits or deletes it (a scene with images cannot be deleted). If a save fails, the chapter draft stays kept on the PC (orange dot in the chapter list). A slider at the top sets the text width, hence the side margins (double-click: default width). As in VS Code, lines added (green), modified (blue) or removed (red triangle) since the last review are marked in the gutter and on a strip on the right (a click goes there); a blue line flags chapters modified since the last review in the list; "Mark as reviewed" makes the current text of the whole book the new reference (kept on each PC, in `.lantern\relecture\`) |
| Reading mode | "Reading mode" button at the top (or the L key): the book alone, full screen if desired, with pages to turn (see below)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Storyboard   | List of shots, copy of the full prompt, dropping generated images, sorting as favourite, kept or rejected, directing notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Bible        | Sheets for characters, creatures and the visual style, copy of the reference sheet prompts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Settings     | Updates, book sync, launch with Windows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Sync status  | Indicator at the top right ("Synced", "Syncing…", "Offline", "Sign in"…), with the last sync in its tooltip; a click opens Settings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

Generating images from Lantern is not available yet. Meanwhile, a shot's prompt is copied, the image is generated in an external service, then dropped on the shot.

### Reading mode

Reading mode hides everything but the book and resumes where reading stopped (or at the start of the chapter open in Edit). The **Aa** button adjusts the display. Settings, reading position, the open tab and chapter, and unsaved changes are kept on the PC, in `affichage.json` in the settings folder (`%APPDATA%\Lantern` on Windows), and restored at each launch.

| Setting                  | Choices                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Display                  | Page (one page at a time), Double page (open book, from a wide enough window), Scroll (the whole book continuously) |
| Theme                    | Paper, Sepia, Night, Lantern                                                                                        |
| Text                     | Size, font (Palatino, Georgia, sans-serif), line spacing, justification                                             |
| Text width               | In Page and Scroll: share of the screen width taken by the text (60% by default), or Auto for the full width        |
| Storyboard illustrations | Shows each shot's favourite (or kept) image at the start of its passage                                             |
| Page animation           | In double page, the sheet turns around the spine; in single page, the page slides                                   |

### Book style

The **Book style** button in reading mode sets, for each book, the appearance of what surrounds the text. The novel's text itself is never modified. The style is saved with the book (`style` in `book.json`, decor image in `decor/`) and is synced with the book; each setting left empty follows the reading theme chosen on the PC, and a switch shows only the reading theme.

| Setting                | Choices                                                                                                               |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Mood                   | Moonlit night, Parchment, Forest, Embers: a starting point, each setting stays editable                               |
| Colours                | Background around the pages, page, text, titles, accent (drop caps, ornaments), markers (running heads, page numbers) |
| Decor around the pages | Plain, vignette, mist, grain, stripes, or an image (darkened and blurred as desired)                                  |
| Page frame             | None, rule, double rule, corners                                                                                      |
| Titles                 | Text font, classic, capitals, modern                                                                                  |
| Ornament               | Sign on the title page and at the end of the book (❦, ❧, ✦, ⁂, ◆, ☾ or none)                                          |
| Drop cap               | Large initial at the start of each chapter, or not                                                                    |

Turning pages: keyboard arrows, Space, Page Up / Page Down, mouse wheel, click on the left or right edge of the page, or a finger swipe on a touch screen. A click in the centre shows or hides the bars, which also fade on their own while reading. **Contents** goes to a chapter, the bottom bar to any page, **Search** (Ctrl+F) to each occurrence of a word in the book. F toggles full screen, Escape leaves reading mode.

### Search

Ctrl+F opens search in Edit and in reading mode, across the whole book (in Edit, unsaved changes included). It ignores case, accents and apostrophe variants. Enter goes to the next result, Shift+Enter to the previous one, Escape closes the bar.

### Points raised in the text

Storyboard remarks (`remarks` in `storyboard.json`) can point to the text: `[displayed text](L15)` opens Edit at line 15 and highlights "displayed text"; `[displayed text](L20 "passage")` highlights "passage". If lines have been added or removed since, the passage is searched for in neighbouring lines, then in the whole book. A passage that no longer exists (probably already corrected) appears dotted grey in the list; a click then opens the given line and says so.

## Book sync

Setting **Settings › Book sync**. A PC's books live in its data folder (`%LOCALAPPDATA%\Lantern\donnees` by default, see "Books folder"). They travel from one PC to another through Lantern's sync service:

- **Sign-in** with a GitHub account or a Google account, the same on each PC. "Add a Google account" (or GitHub) links the other kind of account to the same Lantern account: you can then sign in with either; "Remove" removes one (never the last). No automatic merge by email address: a GitHub account and a Google account only lead to the same books once linked.
- **How it works**: once signed in, every save (text, storyboard, images, bible, style…) leaves a few seconds later for Lantern's sync service (`lantern.romainpiau.dev`, a Cloudflare Worker, code in `cloudflare/`), and the other PCs signed in to the same account receive it when Lantern launches, every five minutes, when the PC wakes up, or with "Sync now". The interface then reloads the books. Before quitting, Lantern sends the last changes (ten seconds at most). The service keeps 1 GB per account.
  - Files go one by one: only what changed travels.
  - **Conflicts**: if the same file was modified on two PCs before either had synced, nothing is lost: this PC's version is kept and sent, the other PC's version is saved in the data folder's `conflits\<date>\` folder, and Lantern says so (notification, and the list in Settings).
  - **Deletion**: a file deleted on one PC is deleted on the others; a file modified on one PC and deleted on another is kept. Deleted files stay 30 days in the **trash** (Settings › Book sync › Bin), from which "Restore" puts them back on every PC.
  - **Connected PCs**: Settings lists the PCs signed in to the account; "Disconnect" removes one (its books stay on it, without sync). "Disconnect this PC" signs this PC out.
- **Up to version 0.12**, Settings also offered "With a Google Drive folder" and "None". On the first launch of 0.13, the books of a Google Drive folder are copied into the data folder (this PC's previous version is set aside in `conflits\avant-google-drive-<date>\`), then sent to the service on sign-in; the Google Drive folder is neither modified nor deleted. Without sign-in, nothing is sent.

## Rules

- **Each book has its own licence**, chosen from the badge next to the title in the application. It is saved in `book.json` and written out in the book's `LICENSE.md` file.
- **The novel's text is only modified by its author**, from the Édition view. Lantern never rewrites the novel by itself.
- Images dropped on shots (`books/<book>/images/`) are part of the book's data: they are synced with the rest of the book and so appear on the other PCs. An image can be rejected (hidden, but kept) or permanently deleted (with Lantern's service, it stays 30 days in the trash).

## Development

Requirements: [Node.js](https://nodejs.org) 22 (the version used by continuous integration) and Git.

```sh
npm ci                # installs dependencies
npm run dev:server    # local server (port 4317), restarted on every change
npm run dev           # interface with hot reload (Vite), in a second terminal
```

| Command               | Effect                                                                      |
| --------------------- | --------------------------------------------------------------------------- |
| `npm start`           | Builds the interface and opens Lantern in the browser                       |
| `npm run desktop`     | Builds the interface and launches the desktop application (Electron)        |
| `npm run serve`       | Starts the local server without rebuilding the interface                    |
| `npm run build`       | Builds the interface into `dist/`                                           |
| `npm run format`      | Formats all code with Prettier                                              |
| `npm run lint`        | Checks the code with ESLint                                                 |
| `npm run typecheck`   | Checks the interface's TypeScript types                                     |
| `npm run check`       | Formatting (Prettier), ESLint and types: must pass before each push         |
| `npm test`            | Runs the tests (`node --test`)                                              |
| `npm run test:layout` | Layout and theme tests in the real window (Electron), after `npm run build` |

On every push, continuous integration (`.github/workflows/ci.yml`) runs `npm run check` and `npm test`, and the layout tests under xvfb. Prettier leaves the `books/` folder alone: book text is never reformatted.

### Publishing a version

The version has a single source, `version` in `package.json` (format `X.Y.Z`). To publish: update this version, move the entries under `## [Unreleased]` to a `## [X.Y.Z] - YYYY-MM-DD` section in `CHANGELOG.md` and `CHANGELOG.fr.md`, push to `main`, then run the "Release" workflow from `main` (Actions tab, version `X.Y.Z`). The workflow checks the code, builds `Lantern-Setup-X.Y.Z.exe`, its `.blockmap` and `latest.yml` (`npm run dist`, electron-builder) without write access, then a separate job creates the `vX.Y.Z` release as a draft and publishes it once the three files are uploaded, with this version's section of `CHANGELOG.md` as its notes. Unticking "publish" only builds the installer, attached to the workflow run (a trial without a release).

## Repository layout

| Folder                            | Contents                                                                                                              |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `src/client/`                     | The interface (React)                                                                                                 |
| `src/server/`                     | The local server: reading and writing books, book sync, settings, error log (`journal.cjs`)                           |
| `cloudflare/`                     | Lantern's sync service (Cloudflare Worker, D1, R2): see [cloudflare/README.md](cloudflare/README.md)                  |
| `src/desktop/`                    | The desktop application (Electron): window, notification area, updates (`updater.cjs`), move from 0.11 (`bridge.cjs`) |
| `build/`                          | Additions to the Windows installer (`installer.nsh`: moving from the old installation, uninstalling)                  |
| `scripts/`                        | Maintenance scripts (`release-notes.mjs`: release notes taken from `CHANGELOG.md`)                                    |
| `test/`, `test-ui/`               | Automated tests (`npm test`), layout and theme tests (`npm run test:layout`)                                          |
| `.github/workflows/`              | Continuous integration (`ci.yml`) and version publishing (`release.yml`)                                              |
| `CHANGELOG.md`, `CHANGELOG.fr.md` | Version history (English, French)                                                                                     |
| `%LOCALAPPDATA%\Lantern\donnees\` | On each PC (outside the repository and the installation): data folder, the books synced between the user's PCs        |

Adding a book: **+** button at the top of the application, which creates `books/<name>/` in the data folder with `book.json` (title, author, book sheet, text file) and the text; the folder name stays the same if the title changes later. The licence is then chosen from the badge next to the title.

## License

Lantern's code is under the [MIT licence](LICENSE) (`"license": "MIT"` in `package.json`). The books are not covered by it: each book has its own licence (see "Rules").

## Documents

- [Framing document](https://claude.ai/artifact/G8AU52nRAeS1BYExwsi77h)
