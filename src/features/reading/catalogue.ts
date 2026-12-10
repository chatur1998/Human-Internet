/**
 * The Library's classics: what is on the shelf, how to load a book, and
 * where each reader left off.
 *
 * Books are built from public-domain texts by `scripts/build-books.mjs`
 * into `public/books/`. Each is fetched only when someone takes it down.
 */

export type Emblem = 'crown' | 'snowflake' | 'sword' | 'dragon' | 'lamp' | 'tree' | 'mountain' | 'key';

export interface BookMeta {
  id: string;
  title: string;
  author: string;
  translator: string | null;
  year: number;
  blurb: string;
  cover: { leather: `#${string}`; emblem: Emblem };
  verse: boolean;
  licence: string;
  chapters: number;
  words: number;
}

export type Block = { t: 'p'; text: string } | { t: 'h'; text: string } | { t: 'v'; lines: string[] };

export interface Chapter {
  title: string;
  blocks: Block[];
}

export interface Book extends Omit<BookMeta, 'chapters'> {
  chapters: Chapter[];
}

let catalogue: Promise<BookMeta[]> | null = null;
const books = new Map<string, Promise<Book>>();

export function loadCatalogue(): Promise<BookMeta[]> {
  catalogue ??= fetch('/books/catalogue.json').then((r) => {
    if (!r.ok) throw new Error(`catalogue: ${r.status}`);
    return r.json() as Promise<BookMeta[]>;
  });
  return catalogue;
}

export function loadBook(id: string): Promise<Book> {
  let p = books.get(id);
  if (!p) {
    p = fetch(`/books/${id}.json`).then((r) => {
      if (!r.ok) throw new Error(`book ${id}: ${r.status}`);
      return r.json() as Promise<Book>;
    });
    books.set(id, p);
  }
  return p;
}

/** Where a reader left off: chapter and spread within it. Kept in this browser's storage, per book. */
export interface Bookmark {
  chapter: number;
  spread: number;
  /** For showing on the shelf: where you are. */
  chapterTitle?: string;
  spreads?: number;
}

const KEY = 'human-internet:bookmarks';

/** The saved place in a book, or null if it has never been opened (or was left at the start). */
export function savedBookmark(id: string): Bookmark | null {
  const b = readBookmark(id);
  return b.chapter === 0 && b.spread === 0 ? null : b;
}

export function readBookmark(id: string): Bookmark {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Bookmark>;
    const b = all[id];
    if (b && Number.isInteger(b.chapter) && Number.isInteger(b.spread)) return b;
  } catch {
    // Storage unavailable or corrupt: start at the beginning.
  }
  return { chapter: 0, spread: 0 };
}

export function saveBookmark(id: string, mark: Bookmark): void {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Bookmark>;
    all[id] = mark;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Not fatal: the book just opens at the start next time.
  }
}
