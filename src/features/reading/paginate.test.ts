import { describe, expect, it } from 'vitest';
import type { Chapter } from './catalogue';
import { type Measure, type PageGeometry, paginateChapter, spreadCount } from './paginate';

// 10 px per character, drop caps 30 px wide.
const measure: Measure = (text, role) => (role === 'dropcap' ? 30 : text.length * 10);
const geo: PageGeometry = {
  width: 400,
  height: 300,
  margin: { top: 20, bottom: 20, inner: 20, outer: 20 },
  size: 10,
  leading: 20,
  dropLines: 3,
};

const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(' ');

describe('paginateChapter', () => {
  it('starts with a title page and keeps every word, in order', () => {
    const chapter: Chapter = { title: 'One', blocks: [{ t: 'p', text: words(400) }, { t: 'p', text: words(50) }] };
    const out = paginateChapter(chapter, geo, measure, false);
    expect(out.pages[0]!.lines).toHaveLength(0);
    const laid = out.pages.flatMap((p) => p.lines.flatMap((l) => l.words));
    // The drop capital takes the first letter of the first word.
    expect(out.pages[1]!.dropCap?.letter).toBe('w');
    expect(['w' + laid[0]!.slice(0), ...laid.slice(1)].length).toBe(450);
    expect(laid.slice(1, 5)).toEqual(['w1', 'w2', 'w3', 'w4']);
  });

  it('never sets a line wider than the page or below the margin', () => {
    const chapter: Chapter = { title: 'Two', blocks: Array.from({ length: 12 }, () => ({ t: 'p' as const, text: words(60) })) };
    const out = paginateChapter(chapter, geo, measure, false);
    for (const page of out.pages) {
      for (const line of page.lines) {
        const w = line.words.join(' ').length * 10;
        expect(line.x + w).toBeLessThanOrEqual(geo.width - geo.margin.outer + 0.5);
        expect(line.y).toBeLessThanOrEqual(geo.height - geo.margin.bottom);
      }
    }
    expect(out.pages.length).toBeGreaterThan(3);
    expect(spreadCount(out)).toBe(Math.ceil(out.pages.length / 2));
  });

  it('keeps verse line by line, wrapping long lines with a hanging indent', () => {
    const chapter: Chapter = { title: 'Fitt I', blocks: [{ t: 'v', lines: ['short line', words(40)] }] };
    const out = paginateChapter(chapter, geo, measure, true);
    const lines = out.pages[1]!.lines;
    expect(lines[0]!.words).toEqual(['short', 'line']);
    expect(lines[2]!.x).toBeGreaterThan(lines[1]!.x);
    expect(out.pages[1]!.dropCap).toBeUndefined();
  });

  it('centres subheadings and does not strand them at the foot of a page', () => {
    const chapter: Chapter = {
      title: 'Three',
      blocks: [{ t: 'p', text: words(150) }, { t: 'h', text: 'CHAPTER II. Onwards' }, { t: 'p', text: words(30) }],
    };
    const out = paginateChapter(chapter, geo, measure, false);
    for (const page of out.pages) {
      const last = page.lines.at(-1);
      if (last) expect(last.role).not.toBe('heading');
    }
    const heading = out.pages.flatMap((p) => p.lines).find((l) => l.role === 'heading');
    expect(heading?.align).toBe('center');
  });
});
