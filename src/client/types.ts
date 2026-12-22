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
  // Langue du texte du livre (code comme « fr » ou « en ») : vérification orthographique, césure.
  language: string;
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

// Synchronisation des livres entre les PC (voir src/server/sync.mjs) : par le service de Lantern, avec un compte
// GitHub ou Google.
export type SyncState = {
  status: 'idle' | 'syncing' | 'ok' | 'signin' | 'offline' | 'blocked' | 'error';
  message: string;
  at: string | null;
  received: number;
  sent: number;
  // Fichiers modifiés sur deux PC à la fois (la version de l'autre PC est dans le dossier « conflits »).
  conflicts: string[];
  // Fichiers dont le nom est refusé par le service.
  skipped: string[];
  // Message à afficher une fois (passage d'un ancien dossier Google Drive au service), sinon null.
  notice: string | null;
  generation: number;
  location?: DataLocation;
};

// Compte de synchronisation de ce PC (connexion avec GitHub ou Google).
export type Provider = 'github' | 'google';
export type Device = { id: string; nom: string; cree: string; vu: string };
// Façon de se connecter au compte : un compte GitHub (login) ou un compte Google (adresse e-mail).
export type Identity = { id: string; fournisseur: Provider; nom: string; cree: string; vu: string };
export type Account = {
  connected: boolean;
  service: string;
  message?: string;
  compte?: { id: number; login: string; fournisseur?: Provider; nom?: string };
  identites?: Identity[];
  // Identifiant de ce PC parmi les appareils du compte.
  appareil?: string | { id: string; nom: string };
  depuis?: string;
  online?: boolean;
  quota?: number;
  utilise?: number;
  appareils?: Device[];
};

export type TrashEntry = { chemin: string; modifie: string; taille: number };
export type Trash = { jours: number; fichiers: TrashEntry[] };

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

// Mises à jour de l'application installée (electron-updater).
export type UpdateState = {
  state: 'idle' | 'unavailable' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'downloaded' | 'error';
  available: boolean;
  version?: string;
  percent?: number;
  message?: string;
  at?: string;
};

export type Settings = {
  autoUpdate: boolean;
  updateInterval: number;
  autoDownload: boolean;
  installOnQuit: boolean;
  showWhatsNew: boolean;
  updates: UpdateState;
  lastCheck: { at: string; state: UpdateState['state']; version?: string; message?: string } | null;
  // Nouveautés des versions installées depuis la dernière vue (Markdown, CHANGELOG.fr.md).
  whatsNew: { version: string; from: string; notes: string } | null;
  dataFolder: DataLocation;
  canPickFolder: boolean;
  sync: SyncState;
  autostart: { available: boolean; enabled: boolean; reason?: string };
  version: string;
  mode: 'desktop' | 'browser';
  canOpenInBrowser: boolean;
  // Journal d'erreurs de ce PC (%APPDATA%\\Lantern\\logs\\lantern.log).
  logFile: string;
};

// Fenêtre de l'application (src/server/placement.cjs), en pixels Windows, mise à l'échelle comprise.
export type Bounds = { x: number; y: number; width: number; height: number };
export type Display = { id: number; index: number; primary: boolean; bounds: Bounds };
export type WindowSettings = {
  mode: 'maximized' | 'custom';
  bounds: Bounds | null;
  closeToTray: boolean;
  displays: Display[];
  current: Bounds;
  min: { width: number; height: number };
  canCreateShortcuts: boolean;
};

// Bouton « Buy Me a Coffee » : masquable par le propriétaire seulement.
export type Support = { url: string; hidden: boolean; canHide: boolean };

// Texte de référence de chaque chapitre (dernière relecture), pour marquer les lignes modifiées depuis.
export type Reference = { available: boolean; chapters: { title: string; lines: string[] }[] };
