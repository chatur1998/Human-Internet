import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/600.css';
import '@fontsource/im-fell-english/400.css';
import '@fontsource/im-fell-english/400-italic.css';
import type { BookMeta, Emblem } from './catalogue';
import type { FontRole, LaidOutChapter, Measure, Page, PageGeometry } from './paginate';
import { createRandom } from '@/utils/random';

/**
 * Everything drawn onto a page or a cover: aged parchment, EB Garamond text,
 * IM Fell capitals and titles, running heads, folios and flourishes.
 */

export const PAGE_PX = { width: 1024, height: 1434 } as const;

export const PAGE_GEOMETRY: PageGeometry = {
  width: PAGE_PX.width,
  height: PAGE_PX.height,
  margin: { top: 128, bottom: 140, inner: 118, outer: 92 },
  size: 31,
  leading: 43,
  dropLines: 3,
};

const INK = '#2b1d12';
const RUBRIC = '#8a2416';
const GOLD = '#d9b35a';

const FONTS: Record<FontRole, string> = {
  body: `31px "EB Garamond", Georgia, serif`,
  italic: `italic 31px "EB Garamond", Georgia, serif`,
  heading: `600 24px "EB Garamond", Georgia, serif`,
  dropcap: `128px "IM Fell English", "EB Garamond", Georgia, serif`,
};

let fontsReady: Promise<void> | null = null;
/** Make sure the book faces are loaded before measuring or drawing. */
export function loadBookFonts(): Promise<void> {
  fontsReady ??= Promise.all([
    document.fonts.load(FONTS.body),
    document.fonts.load(FONTS.italic),
    document.fonts.load(FONTS.heading),
    document.fonts.load(FONTS.dropcap),
    document.fonts.load(`italic 60px "IM Fell English"`),
  ]).then(() => undefined, () => undefined);
  return fontsReady;
}

let measureCtx: CanvasRenderingContext2D | null = null;
export const measure: Measure = (text, role) => {
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  measureCtx.font = FONTS[role];
  const w = measureCtx.measureText(role === 'heading' ? text.toUpperCase() : text).width;
  return role === 'heading' ? w + text.length * 2.5 : w;
};

// ------------------------------------------------------------ parchment

let parchmentCache: HTMLCanvasElement | null = null;
/** Mottled cream paper with foxing, painted once and reused for every page. */
function parchmentBase(): HTMLCanvasElement {
  if (parchmentCache) return parchmentCache;
  const c = document.createElement('canvas');
  c.width = PAGE_PX.width;
  c.height = PAGE_PX.height;
  const ctx = c.getContext('2d')!;
  const r = createRandom(1066);
  ctx.fillStyle = '#efe2c2';
  ctx.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 90; i++) {
    const x = r() * c.width;
    const y = r() * c.height;
    const rad = 40 + r() * 220;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const warm = r() < 0.5;
    g.addColorStop(0, warm ? 'rgba(196,160,98,0.10)' : 'rgba(255,250,232,0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Foxing: small brown spots.
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(150,100,50,${0.05 + r() * 0.08})`;
    ctx.beginPath();
    ctx.arc(r() * c.width, r() * c.height, 2 + r() * 7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fibres.
  ctx.globalAlpha = 0.05;
  ctx.strokeStyle = '#6a4a2a';
  for (let i = 0; i < 500; i++) {
    const x = r() * c.width;
    const y = r() * c.height;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (r() - 0.5) * 30, y + (r() - 0.5) * 6);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Edges darken with age.
  const edge = ctx.createRadialGradient(c.width / 2, c.height / 2, c.height * 0.35, c.width / 2, c.height / 2, c.height * 0.78);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(120,80,30,0.28)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, c.width, c.height);
  parchmentCache = c;
  return c;
}

/** Paper, plus the shadow of the gutter on the spine side. */
function paper(ctx: CanvasRenderingContext2D, side: 'left' | 'right') {
  ctx.drawImage(parchmentBase(), 0, 0);
  const w = PAGE_PX.width;
  const g = side === 'right' ? ctx.createLinearGradient(0, 0, 160, 0) : ctx.createLinearGradient(w, 0, w - 160, 0);
  g.addColorStop(0, 'rgba(70,40,15,0.42)');
  g.addColorStop(0.35, 'rgba(70,40,15,0.12)');
  g.addColorStop(1, 'rgba(70,40,15,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, PAGE_PX.height);
}

/** A small symmetrical flourish: a lozenge with curling tails. */
function flourish(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, color = INK) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + s * 14, cy);
    ctx.bezierCurveTo(cx + s * w * 0.25, cy - 12, cx + s * w * 0.35, cy + 12, cx + s * w * 0.5, cy);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + s * w * 0.5, cy - 4, 4, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx, cy - 9);
  ctx.lineTo(cx + 9, cy);
  ctx.lineTo(cx, cy + 9);
  ctx.lineTo(cx - 9, cy);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const NUMBER_WORDS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'];
function chapterLabel(book: BookMeta, index: number, title: string): string {
  if (/^(Fitt|Book|Preface|Prelude)/i.test(title)) return '';
  if (book.id === 'grimm' || book.id === 'andersen' || book.id === 'arabian-nights') return '';
  return `Chapter ${NUMBER_WORDS[index] ?? index + 1}`;
}

function wrapCentered(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, maxWidth: number, lineHeight: number): number {
  const words = text.split(/\s+/);
  let line = '';
  const lines: string[] = [];
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => ctx.fillText(l, cx, y + i * lineHeight));
  return y + lines.length * lineHeight;
}

/** The left page of a chapter's first spread: its number, title and an ornament. */
function titlePage(ctx: CanvasRenderingContext2D, book: BookMeta, index: number, title: string) {
  const W = PAGE_PX.width;
  const H = PAGE_PX.height;
  paper(ctx, 'left');
  ctx.strokeStyle = 'rgba(70,40,20,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(96, 112, W - 210, H - 230);
  ctx.lineWidth = 1;
  ctx.strokeRect(108, 124, W - 234, H - 254);
  const cx = (W - 18) / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  if (index === 0) {
    // The book's own title page.
    ctx.font = `italic 34px "IM Fell English", Georgia, serif`;
    ctx.fillText('Here beginneth', cx, 330);
    ctx.font = `76px "IM Fell English", Georgia, serif`;
    ctx.fillStyle = RUBRIC;
    let y = wrapCentered(ctx, book.title, cx, 450, W - 320, 86);
    ctx.fillStyle = INK;
    flourish(ctx, cx, y + 20, 300);
    ctx.font = `italic 38px "EB Garamond", Georgia, serif`;
    y = wrapCentered(ctx, `by ${book.author}`, cx, y + 110, W - 320, 48);
    if (book.translator) {
      ctx.font = `30px "EB Garamond", Georgia, serif`;
      y = wrapCentered(ctx, `translated by ${book.translator}`, cx, y + 10, W - 320, 40);
    }
    ctx.font = `30px "EB Garamond", Georgia, serif`;
    ctx.fillText(String(book.year), cx, y + 40);
    drawEmblem(ctx, book.cover.emblem, cx, H - 380, 120, 'rgba(110,70,30,0.75)');
    ctx.font = `italic 24px "EB Garamond", Georgia, serif`;
    ctx.fillStyle = 'rgba(60,40,20,0.7)';
    ctx.fillText('This edition is in the public domain.', cx, H - 190);
  }
  const label = chapterLabel(book, index, title);
  const top = index === 0 ? H * 0.74 : H * 0.36;
  if (index !== 0) {
    if (label) {
      ctx.font = `italic 40px "IM Fell English", Georgia, serif`;
      ctx.fillStyle = RUBRIC;
      ctx.fillText(label, cx, top - 70);
    }
    flourish(ctx, cx, top - 20, 260);
    ctx.fillStyle = INK;
    ctx.font = `60px "IM Fell English", Georgia, serif`;
    const y = wrapCentered(ctx, title, cx, top + 70, W - 330, 72);
    flourish(ctx, cx, y + 10, 180);
    drawEmblem(ctx, book.cover.emblem, cx, H - 330, 90, 'rgba(110,70,30,0.55)');
  }
  ctx.textAlign = 'left';
}

/** Paint one page (text, drop cap, running head, folio) onto a canvas. */
export function paintPage(
  ctx: CanvasRenderingContext2D,
  book: BookMeta,
  chapter: LaidOutChapter,
  chapterIndex: number,
  pageIndex: number,
): void {
  const side: 'left' | 'right' = pageIndex % 2 === 0 ? 'left' : 'right';
  ctx.save();
  // Left pages are drawn mirrored on the 3D sheet's back, so lay them out normally here.
  if (pageIndex === 0) {
    titlePage(ctx, book, chapterIndex, chapter.title);
    ctx.restore();
    return;
  }
  const page: Page | undefined = chapter.pages[pageIndex];
  paper(ctx, side);
  if (!page) {
    // Blank verso at the end of a chapter: a quiet ornament.
    flourish(ctx, PAGE_PX.width / 2, PAGE_PX.height / 2, 160, 'rgba(70,40,20,0.35)');
    ctx.restore();
    return;
  }
  // Pages are laid out for a right-hand page (inner margin on the left); mirror the margins for left pages.
  const shift = side === 'left' ? PAGE_GEOMETRY.margin.outer - PAGE_GEOMETRY.margin.inner : 0;
  ctx.fillStyle = INK;
  ctx.textBaseline = 'alphabetic';
  if (!page.opener) {
    ctx.font = `italic 24px "EB Garamond", Georgia, serif`;
    ctx.fillStyle = 'rgba(43,29,18,0.7)';
    ctx.textAlign = 'center';
    const head = side === 'left' ? book.title : chapter.title;
    ctx.fillText(head.length > 52 ? `${head.slice(0, 50)}…` : head, PAGE_PX.width / 2 + shift / 2, 82);
    ctx.textAlign = 'left';
  } else {
    flourish(ctx, PAGE_PX.width / 2 + shift / 2, PAGE_GEOMETRY.margin.top + 18, 240, RUBRIC);
  }
  ctx.fillStyle = INK;
  if (page.dropCap) {
    const d = page.dropCap;
    ctx.font = FONTS.dropcap;
    ctx.fillStyle = RUBRIC;
    ctx.textBaseline = 'top';
    ctx.fillText(d.letter, d.x + shift, d.y);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 1.2;
    ctx.strokeText(d.letter, d.x + shift, d.y);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = INK;
  }
  for (const line of page.lines) {
    if (line.role === 'heading') {
      ctx.font = FONTS.heading;
      ctx.fillStyle = RUBRIC;
      const text = line.words.join(' ').toUpperCase();
      ctx.textAlign = 'center';
      if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '2.5px';
      ctx.fillText(text, line.x + shift + line.width / 2, line.y);
      if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
      ctx.textAlign = 'left';
      ctx.fillStyle = INK;
      continue;
    }
    ctx.font = FONTS[line.role];
    const widths = line.words.map((w) => ctx.measureText(w).width);
    const total = widths.reduce((a, b) => a + b, 0);
    const space = ctx.measureText(' ').width;
    let gap = space;
    if (line.justify && line.words.length > 1) {
      gap = (line.width - total) / (line.words.length - 1);
      if (gap > space * 3) gap = space;
    }
    let x = line.x + shift;
    line.words.forEach((w, i) => {
      ctx.fillText(w, x, line.y);
      x += widths[i]! + gap;
    });
  }
  // Folio.
  ctx.font = `26px "EB Garamond", Georgia, serif`;
  ctx.fillStyle = 'rgba(43,29,18,0.75)';
  ctx.textAlign = 'center';
  ctx.fillText(String(pageIndex), PAGE_PX.width / 2 + shift / 2, PAGE_PX.height - 78);
  ctx.textAlign = 'left';
  ctx.restore();
}

/** Paper with nothing on it (the inside of a cover, the back of a leaf). */
export function paintBlank(ctx: CanvasRenderingContext2D, side: 'left' | 'right'): void {
  paper(ctx, side);
}

// ------------------------------------------------------------ covers

/** A tooled leather cover: border fillets, title, author and an emblem in gold. */
export function paintCover(ctx: CanvasRenderingContext2D, book: BookMeta, w: number, h: number): void {
  const r = createRandom(book.id.length * 977);
  ctx.fillStyle = book.cover.leather;
  ctx.fillRect(0, 0, w, h);
  // Leather grain.
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3);
  }
  const shade = ctx.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.75);
  shade.addColorStop(0, 'rgba(255,240,210,0.08)');
  shade.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.strokeRect(w * 0.07, h * 0.05, w * 0.86, h * 0.9);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(w * 0.1, h * 0.07, w * 0.8, h * 0.86);
  // Corner fleurons.
  for (const [x, y] of [[0.1, 0.07], [0.9, 0.07], [0.1, 0.93], [0.9, 0.93]] as const) {
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(w * x, h * y, w * 0.022, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = GOLD;
  ctx.textAlign = 'center';
  ctx.font = `${Math.round(w * 0.095)}px "IM Fell English", Georgia, serif`;
  const y = wrapCentered(ctx, book.title, w / 2, h * 0.2, w * 0.7, w * 0.11);
  ctx.font = `italic ${Math.round(w * 0.052)}px "EB Garamond", Georgia, serif`;
  ctx.fillText(book.author, w / 2, y + w * 0.02);
  drawEmblem(ctx, book.cover.emblem, w / 2, h * 0.68, w * 0.3, GOLD);
  ctx.textAlign = 'left';
}

/** Simple line-art emblems, tooled in gold on the covers. */
export function drawEmblem(ctx: CanvasRenderingContext2D, emblem: Emblem, cx: number, cy: number, size: number, color: string): void {
  const s = size / 2;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, size / 40);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  switch (emblem) {
    case 'crown':
      ctx.moveTo(cx - s, cy + s * 0.5);
      ctx.lineTo(cx - s, cy - s * 0.4);
      ctx.lineTo(cx - s * 0.5, cy + s * 0.05);
      ctx.lineTo(cx, cy - s * 0.7);
      ctx.lineTo(cx + s * 0.5, cy + s * 0.05);
      ctx.lineTo(cx + s, cy - s * 0.4);
      ctx.lineTo(cx + s, cy + s * 0.5);
      ctx.closePath();
      ctx.stroke();
      for (const x of [-1, 0, 1]) {
        ctx.beginPath();
        ctx.arc(cx + x * s * (x === 0 ? 0 : 1), cy - s * (x === 0 ? 0.82 : 0.52), s * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillRect(cx - s, cy + s * 0.55, s * 2, s * 0.15);
      break;
    case 'snowflake':
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const ex = cx + Math.cos(a) * s;
        const ey = cy + Math.sin(a) * s;
        ctx.moveTo(cx, cy);
        ctx.lineTo(ex, ey);
        for (const t of [0.5, 0.75]) {
          const bx = cx + Math.cos(a) * s * t;
          const by = cy + Math.sin(a) * s * t;
          for (const d of [-0.6, 0.6]) {
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + Math.cos(a + d) * s * 0.22, by + Math.sin(a + d) * s * 0.22);
          }
        }
      }
      ctx.stroke();
      break;
    case 'sword':
      ctx.moveTo(cx, cy - s);
      ctx.lineTo(cx + s * 0.1, cy - s * 0.85);
      ctx.lineTo(cx + s * 0.1, cy + s * 0.35);
      ctx.lineTo(cx - s * 0.1, cy + s * 0.35);
      ctx.lineTo(cx - s * 0.1, cy - s * 0.85);
      ctx.closePath();
      ctx.stroke();
      ctx.fillRect(cx - s * 0.5, cy + s * 0.35, s, s * 0.1);
      ctx.fillRect(cx - s * 0.06, cy + s * 0.45, s * 0.12, s * 0.38);
      ctx.beginPath();
      ctx.arc(cx, cy + s * 0.92, s * 0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'dragon':
      // A coiled wyrm: sinuous body, a wing, a horned head.
      ctx.moveTo(cx - s * 0.9, cy + s * 0.7);
      ctx.bezierCurveTo(cx - s * 0.2, cy + s * 1.0, cx + s * 0.9, cy + s * 0.5, cx + s * 0.4, cy);
      ctx.bezierCurveTo(cx, cy - s * 0.4, cx - s * 0.6, cy - s * 0.1, cx - s * 0.3, cy - s * 0.55);
      ctx.lineTo(cx - s * 0.05, cy - s * 0.75);
      ctx.lineTo(cx - s * 0.1, cy - s * 0.95);
      ctx.moveTo(cx - s * 0.05, cy - s * 0.75);
      ctx.lineTo(cx + s * 0.15, cy - s * 0.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + s * 0.2, cy + s * 0.05);
      ctx.lineTo(cx + s * 0.9, cy - s * 0.8);
      ctx.lineTo(cx + s * 0.75, cy - s * 0.25);
      ctx.lineTo(cx + s * 1.0, cy - s * 0.3);
      ctx.lineTo(cx + s * 0.45, cy + s * 0.2);
      ctx.closePath();
      ctx.stroke();
      break;
    case 'lamp':
      ctx.ellipse(cx, cy + s * 0.25, s * 0.6, s * 0.3, 0, 0, Math.PI * 2);
      ctx.moveTo(cx + s * 0.55, cy + s * 0.15);
      ctx.quadraticCurveTo(cx + s * 0.9, cy + s * 0.1, cx + s, cy - s * 0.1);
      ctx.moveTo(cx - s * 0.55, cy + s * 0.2);
      ctx.quadraticCurveTo(cx - s * 1.0, cy + s * 0.1, cx - s * 0.8, cy + s * 0.5);
      ctx.moveTo(cx - s * 0.3, cy + s * 0.55);
      ctx.lineTo(cx + s * 0.3, cy + s * 0.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + s, cy - s * 0.15);
      ctx.quadraticCurveTo(cx + s * 1.15, cy - s * 0.5, cx + s, cy - s * 0.8);
      ctx.quadraticCurveTo(cx + s * 0.85, cy - s * 0.5, cx + s, cy - s * 0.15);
      ctx.fill();
      break;
    case 'tree':
      ctx.moveTo(cx, cy + s);
      ctx.lineTo(cx, cy - s * 0.1);
      ctx.moveTo(cx, cy + s * 0.3);
      ctx.lineTo(cx - s * 0.35, cy - s * 0.05);
      ctx.moveTo(cx, cy + s * 0.2);
      ctx.lineTo(cx + s * 0.35, cy - s * 0.1);
      ctx.stroke();
      for (const [dx, dy, rr] of [[0, -0.45, 0.42], [-0.45, -0.2, 0.32], [0.45, -0.25, 0.32], [0, -0.05, 0.3]] as const) {
        ctx.beginPath();
        ctx.arc(cx + dx * s, cy + dy * s, rr * s, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    case 'mountain':
      ctx.moveTo(cx - s, cy + s * 0.6);
      ctx.lineTo(cx - s * 0.3, cy - s * 0.6);
      ctx.lineTo(cx + s * 0.05, cy - s * 0.05);
      ctx.lineTo(cx + s * 0.4, cy - s * 0.4);
      ctx.lineTo(cx + s, cy + s * 0.6);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.3, cy - s * 0.6);
      ctx.lineTo(cx - s * 0.48, cy - s * 0.3);
      ctx.lineTo(cx - s * 0.3, cy - s * 0.38);
      ctx.lineTo(cx - s * 0.12, cy - s * 0.3);
      ctx.closePath();
      ctx.fill();
      break;
    case 'key':
      ctx.arc(cx, cy - s * 0.55, s * 0.3, 0, Math.PI * 2);
      ctx.moveTo(cx, cy - s * 0.25);
      ctx.lineTo(cx, cy + s);
      ctx.moveTo(cx, cy + s * 0.6);
      ctx.lineTo(cx + s * 0.3, cy + s * 0.6);
      ctx.moveTo(cx, cy + s * 0.85);
      ctx.lineTo(cx + s * 0.25, cy + s * 0.85);
      ctx.stroke();
      break;
  }
  ctx.restore();
}
