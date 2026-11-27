export type LicenseOption = { id: string; name: string; short: string; url: string; summary: string };

export type BookLicense = LicenseOption & { holder: string; year: string; file: string };

export type BookSummary = {
  slug: string;
  title: string;
  untitled?: boolean;
  author?: string;
  license: BookLicense | null;
};

// Fiche du livre : champs libres, tous facultatifs (book.json, « details »).
export type BookDetails = Partial<
  Record<'genre' | 'pitch' | 'synopsis' | 'univers' | 'personnages' | 'themes' | 'ton' | 'public' | 'notes', string>
>;

// Fichier importé, lu par Lantern : texte repris tel quel, titre et auteur s'ils figurent dans le document.
export type ImportedFile = { text: string; title: string; author: string };

export type Chapter = {
  index: number;
  title: string;
  headingLine: number;
  startLine: number;
  endLine: number;
  // Texte sans titre de chapitre : tout le texte forme un seul bloc (headingLine vaut alors 0).
  implicit?: boolean;
};

// Style visuel d'un livre : décor et couleurs autour du texte (book.json, « style »).
// Chaque réglage absent suit le thème de lecture choisi sur ce PC.
export type BookStyle = {
  background?: string;
  page?: string;
  text?: string;
  titles?: string;
  accent?: string;
  marks?: string;
  decor?: 'aucun' | 'vignette' | 'brume' | 'grain' | 'rayures' | 'image';
  image?: string;
  imageDim?: number;
  imageBlur?: boolean;
  frame?: 'aucun' | 'filet' | 'double' | 'coins';
  titleFont?: 'texte' | 'classique' | 'capitales' | 'moderne';
  ornament?: '❦' | '❧' | '✦' | '⁂' | '◆' | '☾' | 'aucun';
  dropCap?: boolean;
};

export type Book = BookSummary & {
  licenseText: string;
  lines: string[];
  chapters: Chapter[];
  style: BookStyle;
  details: BookDetails;
};

export type ImageStatus = 'a-trier' | 'gardee' | 'favorite' | 'rejetee';

export type ShotImage = { file: string; status: ImageStatus; addedAt?: string };

export type Shot = {
  id: string;
  number: number;
  framing: string;
  description: string;
  textLines: [number, number] | null;
  prompt: string;
  characters: string[];
  note: string;
  images: ShotImage[];
};

export type Scene = {
  id: string;
  title: string;
  place: string;
  moment: string;
  lines: [number, number];
  note: string;
  shots: Shot[];
};

export type Storyboard = { version: number; scenes: Scene[]; remarks: string[] };

export type BibleEntry = {
  id: string;
  type: string;
  name: string;
  token: string;
  file: string;
  markdown: string;
  promptBlock: string;
};

export type GitFile = { path: string; code: string; label: string };

// Synchronisation des livres entre les PC (voir src/server/sync.mjs) : par GitHub, par un dossier Google Drive, ou aucune.
export type SyncMode = 'git' | 'drive' | 'off';

export type SyncState = {
  status: 'idle' | 'ok' | 'off' | 'drive' | 'offline' | 'auth' | 'blocked' | 'conflict' | 'error' | 'skipped';
  message: string;
  at: string | null;
  received: number;
  conflicts: string[];
  synced: boolean;
  // Dossier Google Drive où sont les livres (mode Google Drive), sinon null.
  drive: string | null;
  generation: number;
  location?: DataLocation;
};

// Dossier des données (copie des livres), hors du dossier de l'installation.
export type DataLocation = {
  // Dossier choisi (%LOCALAPPDATA%\Lantern\donnees par défaut) et dossier réellement utilisé (différent si le déplacement a échoué).
  folder: string | null;
  defaultFolder: string | null;
  active: string | null;
  error: string | null;
  notice: string | null;
  conflicts: string[];
};

export type GitStatus = { sync?: SyncState } & (
  | { available: false; reason: 'no-git' | 'no-repo' | 'drive' }
  | {
      available: true;
      branch: string | null;
      head: string | null;
      remote: string | null;
      identity: { name: string; email: string } | null;
      files: GitFile[];
      ignored: number;
      ahead: number;
      blocked: 'conflicts' | null;
    }
);

export type GitPushResult = {
  committed: string | null;
  pushed: number;
  received: number;
  restartNeeded: boolean;
  reloadNeeded: boolean;
  branch: string;
};

export type UpdateStatus = 'updated' | 'up-to-date' | 'offline' | 'auth' | 'skipped' | 'error';

export type Settings = {
  autoUpdate: boolean;
  syncBooks: boolean;
  syncMode: SyncMode;
  driveFolder: string | null;
  driveSuggestions: string[];
  dataFolder: DataLocation;
  canPickFolder: boolean;
  sync: SyncState;
  lastCheck: { at: string; status: UpdateStatus; message: string } | null;
  lastUpdate: { at: string; commits: { hash: string; subject: string }[] } | null;
  autostart: { available: boolean; enabled: boolean; reason?: string };
  version: { app: string; commit: string | null; date: string | null; branch: string | null };
  mode: 'desktop' | 'browser';
  canRestart: boolean;
};

export type UpdateResult = {
  status: UpdateStatus;
  message: string;
  commits: { hash: string; subject: string }[];
  restartNeeded: boolean;
  reloadNeeded: boolean;
};

export type GithubAccess = {
  ok: boolean;
  connected?: boolean;
  canSignIn?: boolean;
  reason?: string;
  message: string;
  remote?: string;
  login?: string | null;
};

// Texte de chaque chapitre au dernier commit (pour marquer les lignes modifiées depuis).
export type Committed = { available: boolean; chapters: { title: string; lines: string[] }[] };

export type ChangeSummary = { subject: string; body: string };
