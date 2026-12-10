#!/usr/bin/env node
/**
 * Builds the Library's classics from public-domain plain-text editions.
 *
 *   node scripts/build-books.mjs [rawDir]
 *
 * rawDir (default assets-src/books) holds the plain-text files named below.
 * Output: public/books/<id>.json (chapters of paragraphs, headings and verse)
 * and public/books/catalogue.json (what the shelf shows).
 *
 * The source files are public-domain works; the transcriber's boilerplate
 * (header, footer, licence) is removed, leaving only the work itself.
 * Where each text came from is recorded in docs/CONTENT_SOURCES.md.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RAW = process.argv[2] ?? 'assets-src/books';
const OUT = 'public/books';

const BOOKS = [
  {
    id: 'grimm',
    file: 'Grimms-Fairy-Tales_2591.txt',
    title: "Grimms' Fairy Tales",
    author: 'Jacob & Wilhelm Grimm',
    translator: 'Edgar Taylor and Marian Edwardes',
    year: 1812,
    blurb: 'Golden birds, dancing princesses and clever tailors: the household tales the brothers gathered from the German countryside.',
    cover: { leather: '#6b1f24', emblem: 'crown' },
    heading: (line) => isCaps(line) && !/^(FAIRY TALES|THE BROTHERS GRIMM FAIRY TALES|CONTENTS:?|PREPARER’S NOTE)$/.test(line),
  },
  {
    id: 'andersen',
    file: 'Andersen-s-Fairy-Tales_1597.txt',
    title: "Andersen's Fairy Tales",
    author: 'Hans Christian Andersen',
    translator: 'H. P. Paull and others',
    year: 1835,
    blurb: 'The Snow Queen, the Emperor’s new clothes and the real princess: tales of frost, vanity and quiet wonder.',
    cover: { leather: '#1f3a5c', emblem: 'snowflake' },
    heading: (line) => isCaps(line) && !/^(ANDERSEN'S FAIRY TALES|CONTENTS|THE END\.?)$/.test(line),
    sub: (p) => /^[IVX]+\. [A-Z]/.test(p) && p.length < 90,
  },
  {
    id: 'morte',
    file: 'Le-Morte-d-Arthur--Volume-1_1251.txt',
    title: "Le Morte d'Arthur",
    author: 'Sir Thomas Malory',
    year: 1485,
    blurb: 'Merlin, the sword in the stone and the knights of the Round Table, as Caxton printed them (Books I–IX).',
    cover: { leather: '#2f4a2a', emblem: 'sword' },
    heading: (line) => /^BOOK [IVXL]+\.?$/.test(line),
    startAt: /^BOOK I$/,
    sub: (p) => /^CHAPTER [IVXL]+\./.test(p),
  },
  {
    id: 'beowulf',
    file: 'Beowulf_981.txt',
    title: 'Beowulf',
    author: 'Anonymous',
    translator: 'Francis B. Gummere',
    year: 1910,
    verse: true,
    blurb: 'The hero who tore the arm from Grendel and fought the dragon: the oldest epic in English, in alliterative verse.',
    cover: { leather: '#4a3a22', emblem: 'dragon' },
    heading: (line) => /^(PRELUDE OF THE FOUNDER OF THE DANISH HOUSE|[IVXL]+)$/.test(line),
    chapterTitle: (h) => (/^[IVXL]+$/.test(h) ? `Fitt ${h}` : titleCase(h)),
  },
  {
    id: 'arabian-nights',
    file: 'The-Arabian-Nights-Entertainments_128.txt',
    title: 'The Arabian Nights',
    author: 'Andrew Lang (ed.)',
    year: 1898,
    blurb: 'Scheherazade’s thousand stories: Aladdin’s lamp, the voyages of Sindbad, the enchanted horse.',
    cover: { leather: '#5a2a5e', emblem: 'lamp' },
    contents: true,
  },
  {
    id: 'wood-beyond',
    file: 'The-Wood-Beyond-the-World_3055.txt',
    title: 'The Wood Beyond the World',
    author: 'William Morris',
    year: 1894,
    blurb: 'Golden Walter sails beyond the edge of the map to a wood ruled by an enchantress: the first great quest fantasy.',
    cover: { leather: '#1f4a44', emblem: 'tree' },
    heading: (line) => /^CHAPTER [IVXL]+:/.test(line),
    continues: true,
  },
  {
    id: 'princess-goblin',
    file: 'The-Princess-and-the-Goblin_708.txt',
    title: 'The Princess and the Goblin',
    author: 'George MacDonald',
    year: 1872,
    blurb: 'Princess Irene, the miner’s boy Curdie, and the goblins tunnelling under the mountain. A book Tolkien loved.',
    cover: { leather: '#7a4a1e', emblem: 'mountain' },
    heading: (line) => /^CHAPTER \d+$/.test(line),
    titleNextLine: true,
  },
  {
    id: 'alice',
    file: 'Alice-s-Adventures-in-Wonderland_11.txt',
    title: "Alice's Adventures in Wonderland",
    author: 'Lewis Carroll',
    year: 1865,
    blurb: 'Down the rabbit-hole to the Mad Tea-Party and the Queen’s croquet-ground.',
    cover: { leather: '#2a3f7a', emblem: 'key' },
    heading: (line) => /^CHAPTER [IVXL]+\./.test(line),
  },
];

function isCaps(line) {
  return line.length >= 3 && line.length < 70 && /[A-Z]{2}/.test(line) && !/[a-z]/.test(line) && !/^[IVXL]+\.?$/.test(line);
}

const SMALL = new Set(['a', 'an', 'and', 'the', 'of', 'in', 'on', 'to', 'for', 'at', 'by', 'or', 'with', 'from', 'his', 'her']);
function titleCase(s) {
  return s
    .toLowerCase()
    .split(/(\s+)/)
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.replace(/^(['‘“]?)(\p{L})/u, (_, q, c) => q + c.toUpperCase())))
    .join('')
    .replace(/\bi\b/g, 'I')
    .replace(/\b([ivxl]+)\b/gi, (m) => (/^[ivxl]+$/i.test(m) && m.length > 1 ? m.toUpperCase() : m))
    .replace(/\.$/, '');
}

function chapterTitle(book, raw) {
  if (book.chapterTitle) return book.chapterTitle(raw);
  // "CHAPTER IV: STORM BEFALLS…" / "CHAPTER I. Down the Rabbit-Hole" → just the title.
  const t = clean(raw).replace(/^CHAPTER [IVXL\d]+[.:]\s*/i, '');
  const cased = /[a-z]/.test(t) ? t : titleCase(t);
  return cased.charAt(0).toUpperCase() + cased.slice(1);
}

function clean(text) {
  return text
    .replace(/\{\w+\}/g, '')
    .replace(/\[Illustration[^\]]*\]/gi, '')
    .replace(/_/g, '')
    .replace(/--/g, '—')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function body(raw) {
  const lines = raw.replace(/\r/g, '').split('\n');
  const start = lines.findIndex((l) => /\*\*\* ?START OF (THE|THIS) PROJECT/.test(l));
  const end = lines.findIndex((l) => /\*\*\* ?END OF (THE|THIS) PROJECT/.test(l));
  return lines.slice(start + 1, end < 0 ? undefined : end);
}

/** Split lines into sections at heading lines; drops "sections" that are only a contents listing. */
function sections(lines, book) {
  const found = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const prevBlank = i === 0 || !lines[i - 1].trim();
    if (!prevBlank) continue;
    if (!book.heading(line)) continue;
    let title = line;
    let next = i + 1;
    if (book.continues && lines[i + 1]?.trim() && !/[a-z]/.test(lines[i + 1])) {
      title += ' ' + lines[i + 1].trim();
      next = i + 2;
    }
    if (book.titleNextLine) {
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      title = lines[j].trim();
      next = j + 1;
    }
    found.push({ at: i, next, title });
  }
  const out = [];
  for (let k = 0; k < found.length; k++) {
    const s = found[k];
    const stop = k + 1 < found.length ? found[k + 1].at : lines.length;
    const content = lines.slice(s.next, stop);
    if (content.join('').replace(/\s/g, '').length < 300) continue; // a contents entry, not a chapter
    // A contents list: mostly short capitalised lines.
    const filled = content.map((l) => l.trim()).filter(Boolean);
    if (filled.length && filled.filter((l) => !/[a-z]/.test(l) && l.length < 70).length / filled.length > 0.5) continue;
    out.push({ title: s.title, lines: content });
  }
  return out;
}

/** The Arabian Nights: chapter titles are the top-level lines of its contents. */
function contentsSections(lines) {
  const ci = lines.findIndex((l) => l.trim() === 'Contents');
  const top = [];
  const sub = new Set();
  let i = ci + 1;
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim()) {
      if (top.length) break;
      continue;
    }
    if (/^ {4}/.test(l)) {
      // a continuation of the previous title, or a sub-entry
      if (/^[a-z]|^and /.test(l.trim())) top[top.length - 1] += ' ' + l.trim();
      else sub.add(l.trim());
    } else if (/^ {2}/.test(l)) top.push(l.trim());
  }
  const wanted = top.map((t) => t.split(',')[0]);
  const found = [];
  for (let j = i; j < lines.length; j++) {
    const l = lines[j].trim();
    if (!l || (j > 0 && lines[j - 1].trim())) continue;
    const k = wanted.findIndex((w, n) => l.startsWith(w) && !found.some((f) => f.n === n));
    if (k >= 0 && l.length < 90) {
      let next = j + 1;
      while (lines[next]?.trim() && !/[.!?]$/.test(lines[next - 1].trim()) && lines[next].trim().length < 60 && /^[a-z]|^and /.test(lines[next].trim())) next++;
      found.push({ at: j, next, title: top[k], n: k });
    }
  }
  return {
    sections: found.map((s, k) => ({ title: s.title, lines: lines.slice(s.next, k + 1 < found.length ? found[k + 1].at : lines.length) })),
    sub,
  };
}

function blocks(lines, book, subTitles) {
  const paras = [];
  let cur = [];
  for (const l of lines) {
    if (!l.trim()) {
      if (cur.length) paras.push(cur);
      cur = [];
    } else cur.push(l);
  }
  if (cur.length) paras.push(cur);
  const out = [];
  for (const p of paras) {
    const joined = clean(p.join(' '));
    if (!joined || /^THE END\.?$/i.test(joined) || /^\*( \*)+$/.test(joined)) continue;
    if (book.sub?.(joined) || subTitles?.has(joined)) {
      out.push({ t: 'h', text: joined });
    } else if (book.verse) {
      out.push({ t: 'v', lines: p.map((l) => clean(l)).filter(Boolean) });
    } else {
      out.push({ t: 'p', text: joined });
    }
  }
  return out;
}

mkdirSync(OUT, { recursive: true });
const catalogue = [];
for (const book of BOOKS) {
  const lines = body(readFileSync(join(RAW, book.file), 'utf8'));
  let secs;
  let subTitles = null;
  if (book.contents) {
    const r = contentsSections(lines);
    secs = r.sections;
    subTitles = r.sub;
  } else {
    const from = book.startAt ? lines.findIndex((l) => book.startAt.test(l.trim())) : 0;
    secs = sections(lines.slice(Math.max(0, from)), book);
  }
  const chapters = secs
    .map((s) => ({
      title: chapterTitle(book, s.title),
      blocks: blocks(s.lines, book, subTitles),
    }))
    .filter((c) => c.blocks.length > 0);
  const words = chapters.reduce((n, c) => n + c.blocks.reduce((m, b) => m + (b.text ?? b.lines.join(' ')).split(/\s+/).length, 0), 0);
  const meta = {
    id: book.id,
    title: book.title,
    author: book.author,
    translator: book.translator ?? null,
    year: book.year,
    blurb: book.blurb,
    cover: book.cover,
    verse: !!book.verse,
    licence: 'Public domain',
    chapters: chapters.length,
    words,
  };
  writeFileSync(join(OUT, `${book.id}.json`), JSON.stringify({ ...meta, chapters }));
  catalogue.push(meta);
  console.log(`${book.id.padEnd(16)} ${String(chapters.length).padStart(4)} chapters ${String(words).padStart(7)} words  first: ${chapters[0]?.title}  last: ${chapters.at(-1)?.title}`);
}
writeFileSync(join(OUT, 'catalogue.json'), JSON.stringify(catalogue, null, 1));
