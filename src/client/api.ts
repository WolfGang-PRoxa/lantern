import type {
  BibleEntry,
  Book,
  BookDetails,
  ImportedFile,
  Account,
  BookStyle,
  BookSummary,
  LicenseOption,
  Reference,
  Settings,
  Storyboard,
  Provider,
  Support,
  SyncState,
  Trash,
  WindowSettings,
} from './types';
import { noteFailure } from './errors';
import { t, type Language } from './i18n';
import type { Theme } from './theme';

// Version des données des livres vue par l'interface (elle change quand des livres arrivent d'un autre PC).
// Envoyée avec chaque écriture : le serveur refuse d'écrire par-dessus des données plus récentes.
let dataGeneration = 0;
export const setDataGeneration = (n: number) => {
  dataGeneration = n;
};
export const DATA_CHANGED_EVENT = 'lantern:data-changed';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const method = (init?.method || 'GET').toUpperCase();
  if (dataGeneration && method !== 'GET')
    init = {
      ...init,
      headers: { ...(init?.headers as Record<string, string>), 'X-Lantern-Data': String(dataGeneration) },
    };
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (e) {
    // Serveur local arrêté (Lantern fermé pendant que la page reste ouverte dans le navigateur, par exemple).
    const message = t('errors.notResponding');
    noteFailure(message, `${method} ${url} : ${(e as Error).message}`);
    throw new Error(message, { cause: e });
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 409 && data.code === 'DATA_CHANGED') window.dispatchEvent(new Event(DATA_CHANGED_EVENT));
  if (!res.ok) {
    const message = data.error || t('errors.refused', { status: res.status });
    noteFailure(
      message,
      data.details || `${method} ${url.split('?')[0]} : ${res.status}${data.code ? ` ${data.code}` : ''}`,
    );
    throw Object.assign(new Error(message), { code: data.code as string | undefined });
  }
  return data as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const api = {
  books: () => request<BookSummary[]>('/api/books'),
  book: (slug: string) => request<Book>(`/api/books/${slug}`),
  createBook: (data: { title: string; author: string; details: BookDetails; text?: string; language?: string }) =>
    request<Book>('/api/books', json('POST', data)),
  readImport: (file: File) =>
    request<ImportedFile>('/api/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': encodeURIComponent(file.name) },
      body: file,
    }),
  saveDetails: (slug: string, data: { title: string; author: string; details: BookDetails }) =>
    request<Book>(`/api/books/${slug}/details`, json('PUT', data)),
  addChapter: (slug: string) => request<Book>(`/api/books/${slug}/chapters`, json('POST', {})),
  licenses: () => request<LicenseOption[]>('/api/licenses'),
  saveLicense: (slug: string, license: { id: string; holder: string; year: string }) =>
    request<Book>(`/api/books/${slug}/license`, json('PUT', license)),
  renameChapter: (slug: string, index: number, original: string, title: string) =>
    request<Book>(`/api/books/${slug}/chapters/${index}/title`, json('PUT', { original, title })),
  saveChapter: (slug: string, index: number, original: string, text: string) =>
    request<Book>(`/api/books/${slug}/chapters/${index}`, json('PUT', { original, text })),
  saveStyle: (slug: string, style: BookStyle) =>
    request<{ style: BookStyle }>(`/api/books/${slug}/style`, json('PUT', style)),
  uploadDecor: (slug: string, file: File) =>
    request<{ style: BookStyle }>(`/api/books/${slug}/style/image`, {
      method: 'POST',
      headers: { 'Content-Type': file.type, 'X-Filename': encodeURIComponent(file.name) },
      body: file,
    }),
  bible: (slug: string) => request<BibleEntry[]>(`/api/books/${slug}/bible`),
  storyboard: (slug: string) => request<Storyboard>(`/api/books/${slug}/storyboard`),
  saveStoryboard: (slug: string, board: Storyboard) =>
    request<Storyboard>(`/api/books/${slug}/storyboard`, json('PUT', board)),
  uploadImage: (slug: string, shotId: string, file: File) =>
    request<Storyboard>(`/api/books/${slug}/shots/${shotId}/images`, {
      method: 'POST',
      headers: { 'Content-Type': file.type, 'X-Filename': encodeURIComponent(file.name) },
      body: file,
    }),
  deleteImage: (slug: string, shotId: string, file: string) =>
    request<Storyboard>(`/api/books/${slug}/shots/${shotId}/images`, json('DELETE', { file })),
  reference: (slug: string) => request<Reference>(`/api/books/${slug}/reference`),
  markReviewed: (slug: string) => request<Reference>(`/api/books/${slug}/reference`, json('POST', {})),
  settings: () => request<Settings>('/api/settings'),
  // Langue de l'interface : chosen est faux tant qu'elle n'a pas été choisie (nouvelle installation).
  language: () => request<{ language: Language; chosen: boolean }>('/api/language'),
  setLanguage: (language: Language) =>
    request<{ language: Language; chosen: boolean }>('/api/language', json('PUT', { language })),
  // Thème de l'interface (Paramètres › Général › Thème).
  theme: () => request<{ theme: Theme }>('/api/theme'),
  setTheme: (theme: Theme) => request<{ theme: Theme }>('/api/theme', json('PUT', { theme })),
  // Fenêtre de l'application (Paramètres › Fenêtre) ; null dans la version navigateur.
  window: () => request<WindowSettings | null>('/api/window'),
  saveWindow: (patch: Partial<Pick<WindowSettings, 'mode' | 'bounds' | 'closeToTray'>>) =>
    request<WindowSettings>('/api/window', json('PUT', patch)),
  createShortcut: (place: 'desktop' | 'startMenu') =>
    request<{ ok: boolean }>('/api/shortcut', json('POST', { place })),
  report: () => request<{ text: string; issueUrl: string; logFile: string }>('/api/report'),
  saveSettings: (patch: {
    autoUpdate?: boolean;
    updateInterval?: number;
    autoDownload?: boolean;
    installOnQuit?: boolean;
    showWhatsNew?: boolean;
    autostart?: boolean;
  }) => request<Settings>('/api/settings', json('PUT', patch)),
  syncState: () => request<SyncState>('/api/sync'),
  sync: () => request<SyncState>('/api/sync', json('POST', {})),
  account: () => request<Account>('/api/compte'),
  dismissSyncNotice: () => request<SyncState>('/api/sync/notice', { method: 'DELETE' }),
  signIn: (provider: Provider, choose = false) =>
    request<{ url: string }>('/api/compte/connexion', json('POST', { provider, choose })),
  // « Ajouter un compte Google/GitHub » : page de connexion qui rattache ce compte à celui de ce PC.
  link: (provider: Provider) => request<{ url: string }>('/api/compte/lien', json('POST', { provider })),
  removeIdentity: (id: string) =>
    request<Account>(`/api/compte/identites/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  signOut: () => request<Account>('/api/compte/deconnexion', json('POST', {})),
  removeDevice: (id: string) =>
    request<Account>(`/api/compte/appareils/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  trash: () => request<Trash>('/api/corbeille'),
  restore: (chemin: string) => request<Trash>('/api/corbeille', json('POST', { chemin })),
  pickFolder: () => request<{ folder: string | null }>('/api/folder/pick', json('POST', {})),
  // Déplace les livres vers un autre dossier des données (null : dossier par défaut, %LOCALAPPDATA%\Lantern\donnees).
  setDataFolder: (folder: string | null) => request<Settings>('/api/data-folder', json('PUT', { folder })),
  // Ouvre le dossier des données dans l'explorateur de fichiers.
  openDataFolder: () => request<{ folder: string }>('/api/data-folder/open', json('POST', {})),
  // Mises à jour (application installée) : chaque appel renvoie les paramètres à jour.
  checkUpdate: () => request<Settings>('/api/update/check', json('POST', {})),
  downloadUpdate: () => request<Settings>('/api/update/download', json('POST', {})),
  installUpdate: () => request<{ installing: boolean }>('/api/update/install', json('POST', {})),
  whatsNewSeen: () => request<{ seen: string }>('/api/whats-new/seen', json('POST', {})),
  support: () => request<Support>('/api/support'),
  setSupportHidden: (hidden: boolean) => request<Support>('/api/support', json('PUT', { hidden })),
  openInBrowser: () => request<{ opened: boolean }>('/api/open-in-browser', json('POST', {})),
};

export const mediaUrl = (slug: string, file: string) => `/media/${slug}/${file}`;
export const decorUrl = (slug: string, file: string) => `/decor/${slug}/${file.replace(/^decor\//, '')}`;
