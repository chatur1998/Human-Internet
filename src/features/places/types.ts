/**
 * What a playable place (the town, or a building interior) tells the React
 * HUD around it. Shared so one page can host any place.
 */
export interface PlacePrompt {
  /** What E will act on, e.g. a building id, "exit" or "lectern". */
  id: string;
  /** Finishes "Press E to …", e.g. "enter the Library". */
  action: string;
}

export interface PlaceHooks {
  /** Asset download progress, 0..1. */
  onProgress?: (progress: number) => void;
  /** The thing the avatar can interact with right now, or null. */
  onPromptChange?: (prompt: PlacePrompt | null) => void;
  /** Player pressed E at a prompt. */
  onInteract?: (id: string) => void;
  /** Always-run was toggled with R. */
  onRunModeChange?: (alwaysRun: boolean) => void;
  /** Browsing a shelf, carrying a book or reading; null for plain walking. */
  onModeChange?: (mode: PlaceMode | null) => void;
}

/** A book as the HUD shows it. */
export interface PlaceBook {
  id: string;
  title: string;
  author: string;
  translator: string | null;
  year: number;
  blurb: string;
}

/**
 * Modes where the place takes over the HUD: looking along a shelf, walking
 * about with a book, or reading one.
 */
export type PlaceMode =
  | {
      kind: 'browse';
      book: PlaceBook;
      /** Where you left off in this book, if anywhere. */
      bookmark: string | null;
      index: number;
      count: number;
      prev(): void;
      next(): void;
      take(): void;
      leave(): void;
    }
  | { kind: 'carrying'; book: PlaceBook }
  | {
      kind: 'reading';
      book: PlaceBook;
      /** Null while the book is still being fetched and opened. */
      page: { chapter: number; chapterTitle: string; spread: number; spreads: number } | null;
      chapters: string[];
      /** Shown briefly when a book reopens at a bookmark, e.g. "You left off here, in Chapter Three". */
      resume: string | null;
      prev(): void;
      next(): void;
      goToChapter(i: number): void;
      close(): void;
    }
  | {
      /** Choosing a song from a troupe's songbook (the music room). */
      kind: 'songbook';
      troupe: PlaceTroupe;
      songs: string[];
      play(i: number): void;
      leave(): void;
    }
  | {
      /** A troupe is playing; you may be sitting and listening. */
      kind: 'performing';
      troupe: PlaceTroupe;
      song: string;
      /** True until the band reaches the stage and starts. */
      starting: boolean;
      seated: boolean;
      stop(): void;
    };

/** A band of musicians as the HUD shows it. */
export interface PlaceTroupe {
  name: string;
  style: string;
  blurb: string;
  colour: string;
}
