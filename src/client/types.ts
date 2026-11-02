export type BookSummary = { slug: string; title: string; author?: string };

export type Chapter = {
  index: number;
  title: string;
  headingLine: number;
  startLine: number;
  endLine: number;
};

export type Book = BookSummary & { lines: string[]; chapters: Chapter[] };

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
