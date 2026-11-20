import type { BibleEntry, Book, BookDetails, ImportedFile, ChangeSummary, Committed, BookStyle, BookSummary, GithubAccess, GitPushResult, GitStatus, LicenseOption, Settings, Storyboard, UpdateResult } from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Erreur ${res.status}`), { code: data.code as string | undefined });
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
  createBook: (data: { title: string; author: string; details: BookDetails; text?: string }) => request<Book>('/api/books', json('POST', data)),
  readImport: (file: File) =>
    request<ImportedFile>('/api/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': encodeURIComponent(file.name) },
      body: file,
    }),
  saveDetails: (slug: string, data: { title: string; author: string; details: BookDetails }) => request<Book>(`/api/books/${slug}/details`, json('PUT', data)),
  addChapter: (slug: string) => request<Book>(`/api/books/${slug}/chapters`, json('POST', {})),
  licenses: () => request<LicenseOption[]>('/api/licenses'),
  saveLicense: (slug: string, license: { id: string; holder: string; year: string }) =>
    request<Book>(`/api/books/${slug}/license`, json('PUT', license)),
  saveChapter: (slug: string, index: number, original: string, text: string) =>
    request<Book>(`/api/books/${slug}/chapters/${index}`, json('PUT', { original, text })),
  saveStyle: (slug: string, style: BookStyle) => request<{ style: BookStyle }>(`/api/books/${slug}/style`, json('PUT', style)),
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
  gitStatus: () => request<GitStatus>('/api/git/status'),
  gitIdentity: (identity: { name: string; email: string }) => request<{ name: string; email: string }>('/api/git/identity', json('PUT', identity)),
  gitSummary: (paths: string[]) => request<ChangeSummary>('/api/git/summary', json('POST', { paths })),
  committed: (slug: string) => request<Committed>(`/api/books/${slug}/committed`),
  gitPush: (message: string, paths: string[]) => request<GitPushResult>('/api/git/push', json('POST', { message, paths })),
  settings: () => request<Settings>('/api/settings'),
  saveSettings: (patch: { autoUpdate?: boolean; autostart?: boolean }) => request<Settings>('/api/settings', json('PUT', patch)),
  update: () => request<UpdateResult>('/api/update', json('POST', {})),
  restart: () => request<{ restarting: boolean }>('/api/restart', json('POST', {})),
  github: () => request<GithubAccess>('/api/github'),
  githubSignIn: () => request<GithubAccess>('/api/github/signin', json('POST', {})),
  githubSignOut: () => request<GithubAccess>('/api/github/signout', json('POST', {})),
};

export const mediaUrl = (slug: string, file: string) => `/media/${slug}/${file}`;
export const decorUrl = (slug: string, file: string) => `/decor/${slug}/${file.replace(/^decor\//, '')}`;
