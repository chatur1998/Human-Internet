import type { Block, Chapter } from './catalogue';

/**
 * Lays a chapter out into pages, like a typesetter would: justified prose
 * with a first-line indent, a drop capital on the chapter's first paragraph,
 * small-caps subheadings, and verse kept line by line (long lines wrap with a
 * hanging indent).
 *
 * Pure: text is measured by the `measure` function passed in (a canvas in
 * the app, a character count in tests). Units are page pixels.
 *
 * Page 0 of every chapter is its title page (the left page of the chapter's
 * first spread); text starts on page 1.
 */

export type FontRole = 'body' | 'italic' | 'heading' | 'dropcap';

export interface PageGeometry {
  width: number;
  height: number;
  margin: { top: number; bottom: number; inner: number; outer: number };
  /** Body size and leading, in px. */
  size: number;
  leading: number;
  /** Lines a drop capital spans. */
  dropLines: number;
}

export type Measure = (text: string, role: FontRole) => number;

export interface Line {
  /** Words on the line (for justification), or a single run for verse/headings. */
  words: string[];
  x: number;
  y: number;
  width: number;
  role: FontRole;
  /** Stretch words to fill `width`. */
  justify: boolean;
  align?: 'left' | 'center';
}

export interface DropCap {
  letter: string;
  x: number;
  y: number;
  size: number;
}

export interface Page {
  lines: Line[];
  dropCap?: DropCap;
  /** True for the chapter's opening text page (no running head). */
  opener?: boolean;
}

export interface LaidOutChapter {
  title: string;
  /** pages[0] is the title page (empty of text). */
  pages: Page[];
}

export function paginateChapter(chapter: Chapter, geo: PageGeometry, measure: Measure, verse: boolean): LaidOutChapter {
  const { width, height, margin, leading } = geo;
  const textWidth = width - margin.inner - margin.outer;
  const bottom = height - margin.bottom;
  const pages: Page[] = [{ lines: [] }];
  const space = measure(' ', 'body');
  const indent = geo.size * 1.4;

  let page: Page = { lines: [], opener: true };
  // The opening text page starts lower: room for the chapter heading flourish.
  let y = margin.top + leading * 2.2;
  let first = true;

  const newPage = () => {
    pages.push(page);
    page = { lines: [] };
    y = margin.top;
  };
  const room = (lines: number) => y + leading * lines <= bottom + 0.5;

  /** Greedy line breaking; returns lines of words. `widths(i)` is the width available to line i. */
  const breakWords = (words: string[], widths: (i: number) => number, role: FontRole): string[][] => {
    const out: string[][] = [];
    let cur: string[] = [];
    let w = 0;
    for (const word of words) {
      const ww = measure(word, role);
      const avail = widths(out.length);
      if (cur.length && w + space + ww > avail) {
        out.push(cur);
        cur = [word];
        w = ww;
      } else {
        w += (cur.length ? space : 0) + ww;
        cur.push(word);
      }
    }
    if (cur.length) out.push(cur);
    return out;
  };

  const place = (blocks: Block[]) => {
    for (const block of blocks) {
      if (block.t === 'h') {
        // A subheading: never alone at the foot of a page.
        if (!room(3.2)) newPage();
        else if (page.lines.length) y += leading * 0.6;
        const rows = breakWords(block.text.split(/\s+/), () => textWidth * 0.86, 'heading');
        for (const words of rows) {
          page.lines.push({ words, x: margin.inner, y, width: textWidth, role: 'heading', justify: false, align: 'center' });
          y += leading;
        }
        y += leading * 0.4;
        continue;
      }
      if (block.t === 'v') {
        for (const raw of block.lines) {
          const rows = breakWords(raw.split(/\s+/), (i) => (i === 0 ? textWidth : textWidth - indent * 2), 'body');
          rows.forEach((words, i) => {
            if (!room(1)) newPage();
            page.lines.push({ words, x: margin.inner + (i === 0 ? 0 : indent * 2), y, width: textWidth, role: 'body', justify: false });
            y += leading;
          });
        }
        // Stanza break.
        if (page.lines.length && room(1)) y += leading * 0.5;
        continue;
      }
      // Prose paragraph.
      let words = block.text.split(/\s+/).filter(Boolean);
      if (!words.length) continue;
      let drop: DropCap | undefined;
      let dropRows = 0;
      if (first && !verse) {
        // Drop capital: the first letter set large, the next lines indented beside it.
        const word = words[0]!;
        const lead = word.match(/^[“"‘']*/)?.[0] ?? '';
        const letter = word.charAt(lead.length);
        if (/\p{L}/u.test(letter)) {
          const rest = lead + word.slice(lead.length + 1);
          words = rest ? [rest, ...words.slice(1)] : words.slice(1);
          const size = leading * geo.dropLines * 0.92;
          drop = { letter, x: margin.inner, y: y - leading * 0.78, size };
          dropRows = geo.dropLines;
        }
      }
      const dropWidth = drop ? measure(drop.letter, 'dropcap') + geo.size * 0.5 : 0;
      const rows = breakWords(words, (i) => (i < dropRows ? textWidth - dropWidth : i === 0 && !first ? textWidth - indent : textWidth), 'body');
      if (!room(Math.min(2, rows.length))) newPage(); // no orphaned first line
      if (drop) {
        drop.y = y - leading * 0.78;
        page.dropCap = drop;
      }
      rows.forEach((words, i) => {
        if (!room(1)) newPage();
        const inset = i < dropRows ? dropWidth : i === 0 && !first ? indent : 0;
        page.lines.push({
          words,
          x: margin.inner + inset,
          y,
          width: textWidth - inset,
          role: 'body',
          justify: i < rows.length - 1,
        });
        y += leading;
      });
      first = false;
    }
  };

  place(chapter.blocks);
  if (page.lines.length || pages.length === 1) pages.push(page);
  return { title: chapter.title, pages };
}

/** Number of two-page spreads a laid-out chapter fills. */
export function spreadCount(ch: LaidOutChapter): number {
  return Math.ceil(ch.pages.length / 2);
}
