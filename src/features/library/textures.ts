import { DynamicTexture, type Scene, StandardMaterial, Texture } from '@/engine/babylon';
import { mixHex } from '@/engine/environment/dayCycle';
import { color3 } from '@/utils/color';
import { createRandom } from '@/utils/random';

/**
 * Procedurally painted surfaces for the library: no image downloads, every
 * texture drawn on a canvas once when the scene loads.
 */

type Hex = `#${string}`;
type Ctx = CanvasRenderingContext2D;

function canvasTexture(scene: Scene, name: string, w: number, h: number, paint: (ctx: Ctx, random: () => number) => void, wrap = true) {
  const tex = new DynamicTexture(name, { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as Ctx;
  paint(ctx, createRandom(name.split('').reduce((a, c) => a + c.charCodeAt(0), 7)));
  tex.update();
  if (wrap) {
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
  }
  tex.anisotropicFilteringLevel = 8;
  return tex;
}

export function material(scene: Scene, name: string, tex: DynamicTexture | null, opts: { tint?: Hex; specular?: number; emissive?: Hex } = {}) {
  const m = new StandardMaterial(name, scene);
  if (tex) m.diffuseTexture = tex;
  if (opts.tint) m.diffuseColor = color3(opts.tint);
  m.specularColor.set(opts.specular ?? 0.04, opts.specular ?? 0.04, opts.specular ?? 0.04);
  if (opts.emissive) m.emissiveColor = color3(opts.emissive);
  // Candles, chandeliers and the hearth all light the same surfaces.
  m.maxSimultaneousLights = 8;
  return m;
}

/** Worn flagstones in irregular courses. */
export function flagstones(scene: Scene) {
  return canvasTexture(scene, 'lib-flagstones', 512, 512, (ctx, r) => {
    ctx.fillStyle = '#2c2621';
    ctx.fillRect(0, 0, 512, 512);
    let y = 0;
    while (y < 512) {
      const h = 90 + r() * 60;
      let x = -r() * 80;
      while (x < 512) {
        const w = 100 + r() * 110;
        const shade = mixHex('#8a8072', r() < 0.5 ? '#5f574d' : '#a99d8a', r() * 0.6);
        ctx.fillStyle = shade;
        ctx.fillRect(x + 3, y + 3, w - 6, Math.min(h, 512 - y) - 6);
        // Wear and grit.
        for (let i = 0; i < 90; i++) {
          ctx.globalAlpha = 0.12 + r() * 0.18;
          ctx.fillStyle = r() < 0.5 ? '#3a332c' : '#c9bda8';
          ctx.fillRect(x + 4 + r() * (w - 8), y + 4 + r() * (h - 8), 1 + r() * 4, 1 + r() * 3);
        }
        ctx.globalAlpha = 1;
        x += w;
      }
      y += h;
    }
  });
}

/** Coursed stone blocks for the walls. */
export function stoneWall(scene: Scene) {
  return canvasTexture(scene, 'lib-stone', 512, 512, (ctx, r) => {
    ctx.fillStyle = '#3a332d';
    ctx.fillRect(0, 0, 512, 512);
    const rowH = 64;
    for (let row = 0; row < 8; row++) {
      let x = row % 2 ? -60 : 0;
      while (x < 512) {
        const w = 90 + r() * 70;
        const g = ctx.createLinearGradient(0, row * rowH, 0, row * rowH + rowH);
        const base = mixHex('#9a8c78', r() < 0.5 ? '#6f6455' : '#b6a88f', r() * 0.5);
        g.addColorStop(0, mixHex(base, '#ffffff', 0.08));
        g.addColorStop(1, mixHex(base, '#000000', 0.15));
        ctx.fillStyle = g;
        ctx.fillRect(x + 2, row * rowH + 2, w - 4, rowH - 4);
        x += w;
      }
    }
  });
}

/** Dark oak with planks and grain; used for shelves, tables, beams. */
export function oak(scene: Scene, name: string, base: Hex = '#5a3b22') {
  return canvasTexture(scene, name, 256, 256, (ctx, r) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) {
      ctx.globalAlpha = 0.08 + r() * 0.16;
      ctx.strokeStyle = r() < 0.5 ? mixHex(base, '#1a0f07', 0.6) : mixHex(base, '#c08a52', 0.4);
      ctx.lineWidth = 0.5 + r() * 1.5;
      const x = r() * 256;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (r() - 0.5) * 12, 85, x + (r() - 0.5) * 12, 170, x + (r() - 0.5) * 8, 256);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = mixHex(base, '#120a04', 0.7);
    for (let x = 0; x < 256; x += 64) ctx.fillRect(x, 0, 2, 256);
    ctx.globalAlpha = 1;
  });
}

/** Leathers for book covers: oxblood, forest, navy, tan, black, plum. */
export const LEATHERS: { base: Hex; gilt: Hex }[] = [
  { base: '#6b1f1a', gilt: '#d9b25c' },
  { base: '#2f4a2c', gilt: '#d4af5a' },
  { base: '#22304f', gilt: '#d8b866' },
  { base: '#8a5a2e', gilt: '#e3c27a' },
  { base: '#1f1a17', gilt: '#cfa24e' },
  { base: '#4a2440', gilt: '#d6b05f' },
];

/**
 * One book atlas per leather. Layout (u): 0–0.5 spine, 0.5–0.85 cover,
 * 0.85–1 page edges. The spine has raised bands, gilt rules and a title panel.
 */
export function bookAtlas(scene: Scene, index: number) {
  const { base, gilt } = LEATHERS[index]!;
  return canvasTexture(
    scene,
    `lib-book-${index}`,
    256,
    256,
    (ctx, r) => {
      // Leather grain everywhere first.
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2200; i++) {
        ctx.globalAlpha = 0.1 + r() * 0.15;
        ctx.fillStyle = r() < 0.5 ? mixHex(base, '#000000', 0.5) : mixHex(base, '#ffffff', 0.25);
        ctx.fillRect(r() * 220, r() * 256, 1 + r() * 2, 1 + r() * 2);
      }
      ctx.globalAlpha = 1;
      // Spine: raised bands with a highlight, gilt rules between.
      const spineW = 128;
      for (const v of [0.12, 0.3, 0.7, 0.88]) {
        const y = v * 256;
        const g = ctx.createLinearGradient(0, y - 5, 0, y + 5);
        g.addColorStop(0, mixHex(base, '#000000', 0.45));
        g.addColorStop(0.5, mixHex(base, '#ffffff', 0.3));
        g.addColorStop(1, mixHex(base, '#000000', 0.45));
        ctx.fillStyle = g;
        ctx.fillRect(0, y - 5, spineW, 10);
        ctx.fillStyle = gilt;
        ctx.fillRect(0, y - 9, spineW, 1.5);
        ctx.fillRect(0, y + 8, spineW, 1.5);
      }
      // Title label panel.
      ctx.fillStyle = mixHex(base, '#000000', 0.35);
      ctx.fillRect(14, 0.36 * 256, spineW - 28, 0.14 * 256);
      ctx.strokeStyle = gilt;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(14, 0.36 * 256, spineW - 28, 0.14 * 256);
      ctx.fillStyle = gilt;
      for (let i = 0; i < 3; i++) ctx.fillRect(24 + r() * 10, 0.39 * 256 + i * 9, 50 + r() * 30, 3);
      // Small gilt ornaments.
      for (const v of [0.21, 0.6, 0.79]) {
        ctx.beginPath();
        ctx.arc(spineW / 2, v * 256, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      // Cover: blind-tooled frame.
      ctx.strokeStyle = mixHex(base, '#000000', 0.4);
      ctx.lineWidth = 3;
      ctx.strokeRect(140, 14, 70, 228);
      ctx.strokeStyle = gilt;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1;
      ctx.strokeRect(146, 20, 58, 216);
      ctx.globalAlpha = 1;
      // Page edges: cream, faint lines, darker toward the edges (age).
      const pg = ctx.createLinearGradient(218, 0, 256, 0);
      pg.addColorStop(0, '#cdb98f');
      pg.addColorStop(0.5, '#efe2c2');
      pg.addColorStop(1, '#cdb98f');
      ctx.fillStyle = pg;
      ctx.fillRect(218, 0, 38, 256);
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#8a7651';
      for (let y = 0; y < 256; y += 3) ctx.fillRect(218, y, 38, 1);
      ctx.globalAlpha = 1;
    },
    false,
  );
}

/** An open page of an illuminated manuscript: text lines and a decorated initial. */
export function parchment(scene: Scene) {
  return canvasTexture(
    scene,
    'lib-parchment',
    512,
    512,
    (ctx, r) => {
      const g = ctx.createRadialGradient(256, 256, 60, 256, 256, 380);
      g.addColorStop(0, '#f1e4c3');
      g.addColorStop(1, '#c9ad7a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);
      // Two columns of "text".
      ctx.fillStyle = '#3b2a1a';
      for (const col of [40, 280]) {
        for (let y = col === 40 ? 150 : 50; y < 470; y += 16) {
          let x = col;
          while (x < col + 190) {
            const w = 8 + r() * 26;
            ctx.globalAlpha = 0.75;
            ctx.fillRect(x, y, Math.min(w, col + 190 - x), 5);
            x += w + 5;
          }
        }
      }
      ctx.globalAlpha = 1;
      // Illuminated initial.
      ctx.fillStyle = '#7a1f1a';
      ctx.fillRect(40, 44, 92, 92);
      ctx.strokeStyle = '#d9b25c';
      ctx.lineWidth = 4;
      ctx.strokeRect(40, 44, 92, 92);
      ctx.fillStyle = '#d9b25c';
      ctx.font = 'bold 74px Georgia, serif';
      ctx.fillText('L', 62, 116);
      // Red rubric line.
      ctx.fillStyle = '#9b2b22';
      ctx.fillRect(150, 60, 110, 6);
    },
    false,
  );
}

/** A woven rug with border bands and a central medallion. */
export function rug(scene: Scene) {
  return canvasTexture(
    scene,
    'lib-rug',
    512,
    1024,
    (ctx, r) => {
      ctx.fillStyle = '#5b1d1a';
      ctx.fillRect(0, 0, 512, 1024);
      const bands: [number, Hex][] = [
        [10, '#1f2a3d'],
        [34, '#c9a24f'],
        [44, '#1f2a3d'],
        [80, '#7a2a22'],
      ];
      for (const [inset, c] of bands) {
        ctx.strokeStyle = c;
        ctx.lineWidth = 12;
        ctx.strokeRect(inset, inset, 512 - inset * 2, 1024 - inset * 2);
      }
      // Repeating motifs in the border.
      ctx.fillStyle = '#c9a24f';
      for (let y = 70; y < 960; y += 36) {
        for (const x of [62, 450]) {
          ctx.beginPath();
          ctx.moveTo(x, y - 9);
          ctx.lineTo(x + 9, y);
          ctx.lineTo(x, y + 9);
          ctx.lineTo(x - 9, y);
          ctx.fill();
        }
      }
      // Medallion.
      ctx.translate(256, 512);
      for (const [rad, c] of [
        [190, '#1f2a3d'],
        [160, '#c9a24f'],
        [140, '#7a2a22'],
        [80, '#d9c79a'],
        [40, '#1f2a3d'],
      ] as [number, Hex][]) {
        ctx.fillStyle = c;
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const rr = i % 2 ? rad * 0.78 : rad;
          ctx.lineTo(Math.cos(a) * rr * 0.75, Math.sin(a) * rr);
        }
        ctx.fill();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // Wear.
      for (let i = 0; i < 5000; i++) {
        ctx.globalAlpha = 0.08 + r() * 0.1;
        ctx.fillStyle = r() < 0.5 ? '#000000' : '#e8d6a8';
        ctx.fillRect(r() * 512, r() * 1024, 2, 2);
      }
      ctx.globalAlpha = 1;
    },
    false,
  );
}

/** Leaded glass: small diamond panes with uneven tint. Colour is applied by the material. */
export function leadedGlass(scene: Scene) {
  return canvasTexture(
    scene,
    'lib-glass',
    256,
    512,
    (ctx, r) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 256, 512);
      for (let i = 0; i < 400; i++) {
        ctx.globalAlpha = 0.08 + r() * 0.12;
        ctx.fillStyle = r() < 0.5 ? '#c8d4e0' : '#fff2cc';
        ctx.fillRect(r() * 256, r() * 512, 20 + r() * 30, 20 + r() * 30);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#2a2622';
      ctx.lineWidth = 4;
      for (let k = -512; k < 768; k += 40) {
        ctx.beginPath();
        ctx.moveTo(k, 0);
        ctx.lineTo(k + 512, 512);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(k + 512, 0);
        ctx.lineTo(k, 512);
        ctx.stroke();
      }
      ctx.lineWidth = 14;
      ctx.strokeRect(0, 0, 256, 512);
    },
    false,
  );
}

/** Soft radial glow (candle halos, flame cards). */
export function glowDisc(scene: Scene, name: string) {
  const tex = canvasTexture(
    scene,
    name,
    128,
    128,
    (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.6)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    },
    false,
  );
  tex.hasAlpha = true;
  return tex;
}

/** A heraldic banner: a book beneath a lantern on deep blue. */
export function banner(scene: Scene) {
  return canvasTexture(
    scene,
    'lib-banner',
    256,
    512,
    (ctx) => {
      ctx.fillStyle = '#1e2b4a';
      ctx.fillRect(0, 0, 256, 512);
      ctx.fillStyle = '#c9a24f';
      ctx.fillRect(0, 0, 256, 18);
      ctx.fillRect(12, 18, 6, 470);
      ctx.fillRect(238, 18, 6, 470);
      // Lantern.
      ctx.fillRect(110, 110, 36, 8);
      ctx.fillRect(116, 118, 24, 60);
      ctx.fillStyle = '#f3d27a';
      ctx.fillRect(121, 126, 14, 44);
      // Open book.
      ctx.fillStyle = '#efe2c2';
      ctx.beginPath();
      ctx.moveTo(128, 300);
      ctx.quadraticCurveTo(80, 270, 50, 285);
      ctx.lineTo(50, 360);
      ctx.quadraticCurveTo(80, 345, 128, 372);
      ctx.quadraticCurveTo(176, 345, 206, 360);
      ctx.lineTo(206, 285);
      ctx.quadraticCurveTo(176, 270, 128, 300);
      ctx.fill();
      ctx.strokeStyle = '#7a1f1a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(128, 300);
      ctx.lineTo(128, 372);
      ctx.stroke();
      // Swallowtail.
      ctx.fillStyle = '#1e2b4a';
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.moveTo(0, 512);
      ctx.lineTo(128, 440);
      ctx.lineTo(256, 512);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    },
    false,
  );
}

const GLASS: Hex[] = ['#9e1b32', '#1f4fa3', '#1d7a4f', '#d8a32a', '#6a2c91', '#c4561c', '#2b8fb3'];

/**
 * Stained glass, alpha-masked to its window shape: 'lancet' is a tall
 * pointed (gothic) arch, 'rose' a round window with radial tracery.
 * Colours are bright; the material shows it as emissive light.
 */
export function stainedGlass(scene: Scene, name: string, shape: 'lancet' | 'rose') {
  const size = shape === 'rose' ? 512 : 256;
  const h = shape === 'rose' ? 512 : 768;
  const tex = canvasTexture(
    scene,
    name,
    size,
    h,
    (ctx, r) => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, size, h);
      if (shape === 'lancet') {
        // Pointed-arch outline.
        const path = new Path2D();
        path.moveTo(8, h);
        path.lineTo(8, h * 0.32);
        path.quadraticCurveTo(8, 10, size / 2, 6);
        path.quadraticCurveTo(size - 8, 10, size - 8, h * 0.32);
        path.lineTo(size - 8, h);
        path.closePath();
        ctx.save();
        ctx.clip(path);
        // Irregular panes in rows.
        for (let y = 0; y < h; y += 34) {
          for (let x = 0; x < size; x += 30 + r() * 20) {
            ctx.fillStyle = GLASS[Math.floor(r() * GLASS.length)]!;
            ctx.globalAlpha = 0.85 + r() * 0.15;
            ctx.fillRect(x, y, 50, 34);
          }
        }
        ctx.globalAlpha = 1;
        // A central medallion: a golden book with rays.
        ctx.fillStyle = '#f3d27a';
        ctx.beginPath();
        ctx.arc(size / 2, h * 0.42, 52, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#7a1f1a';
        ctx.fillRect(size / 2 - 30, h * 0.42 - 20, 60, 40);
        ctx.fillStyle = '#efe2c2';
        ctx.fillRect(size / 2 - 26, h * 0.42 - 16, 24, 32);
        ctx.fillRect(size / 2 + 2, h * 0.42 - 16, 24, 32);
        // Lead lines.
        ctx.strokeStyle = '#141010';
        ctx.lineWidth = 5;
        for (let y = 0; y < h; y += 34) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(size, y);
          ctx.stroke();
        }
        for (let x = 0; x < size; x += 42) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + (r() - 0.5) * 10, h);
          ctx.stroke();
        }
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(size / 2, h * 0.42, 56, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = '#141010';
        ctx.lineWidth = 14;
        ctx.stroke(path);
      } else {
        const c = size / 2;
        ctx.save();
        ctx.beginPath();
        ctx.arc(c, c, c - 6, 0, Math.PI * 2);
        ctx.clip();
        // Concentric rings of petals.
        const rings = [
          [c - 6, 24],
          [c * 0.72, 16],
          [c * 0.45, 12],
        ] as const;
        for (const [rad, n] of rings) {
          for (let i = 0; i < n; i++) {
            const a0 = (i / n) * Math.PI * 2;
            const a1 = ((i + 1) / n) * Math.PI * 2;
            ctx.fillStyle = GLASS[(i + Math.floor(rad)) % GLASS.length]!;
            ctx.beginPath();
            ctx.moveTo(c, c);
            ctx.arc(c, c, rad, a0, a1);
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.fillStyle = '#f3d27a';
        ctx.beginPath();
        ctx.arc(c, c, c * 0.18, 0, Math.PI * 2);
        ctx.fill();
        // Tracery: spokes and rings.
        ctx.strokeStyle = '#141010';
        ctx.lineWidth = 8;
        for (const [rad, n] of rings) {
          ctx.beginPath();
          ctx.arc(c, c, rad, 0, Math.PI * 2);
          ctx.stroke();
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(c + Math.cos(a) * c * 0.18, c + Math.sin(a) * c * 0.18);
            ctx.lineTo(c + Math.cos(a) * rad, c + Math.sin(a) * rad);
            ctx.stroke();
          }
        }
        // Little quatrefoils in the outer ring.
        for (let i = 0; i < 24; i++) {
          const a = ((i + 0.5) / 24) * Math.PI * 2;
          const x = c + Math.cos(a) * c * 0.86;
          const y = c + Math.sin(a) * c * 0.86;
          ctx.fillStyle = '#f3d27a';
          ctx.beginPath();
          ctx.arc(x, y, 9, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        ctx.lineWidth = 16;
        ctx.beginPath();
        ctx.arc(c, c, c - 8, 0, Math.PI * 2);
        ctx.stroke();
      }
    },
    false,
  );
  // Black outside the window shape is cut away using the texture's own brightness.
  tex.hasAlpha = false;
  return tex;
}

/** Alpha mask for a window shape (white inside, transparent outside). */
export function windowMask(scene: Scene, name: string, shape: 'lancet' | 'rose') {
  const size = shape === 'rose' ? 256 : 128;
  const h = shape === 'rose' ? 256 : 384;
  const tex = canvasTexture(
    scene,
    name,
    size,
    h,
    (ctx) => {
      ctx.clearRect(0, 0, size, h);
      ctx.fillStyle = '#fff';
      if (shape === 'rose') {
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(4, h);
        ctx.lineTo(4, h * 0.32);
        ctx.quadraticCurveTo(4, 5, size / 2, 3);
        ctx.quadraticCurveTo(size - 4, 5, size - 4, h * 0.32);
        ctx.lineTo(size - 4, h);
        ctx.closePath();
        ctx.fill();
      }
    },
    false,
  );
  tex.hasAlpha = true;
  return tex;
}

/** An enchanted ceiling: deep night blue with gold stars and faint constellations. */
export function starVault(scene: Scene) {
  return canvasTexture(scene, 'lib-vault', 1024, 1024, (ctx, r) => {
    const g = ctx.createLinearGradient(0, 0, 0, 1024);
    g.addColorStop(0, '#0d1433');
    g.addColorStop(0.5, '#1a1f4d');
    g.addColorStop(1, '#0d1433');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 1024);
    // Soft nebula clouds.
    for (let i = 0; i < 18; i++) {
      const x = r() * 1024;
      const y = r() * 1024;
      const rad = 80 + r() * 200;
      const n = ctx.createRadialGradient(x, y, 0, x, y, rad);
      n.addColorStop(0, r() < 0.5 ? 'rgba(120,80,200,0.18)' : 'rgba(60,120,200,0.15)');
      n.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = n;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // Stars.
    for (let i = 0; i < 700; i++) {
      const big = r() < 0.06;
      ctx.fillStyle = big ? '#ffe9a8' : '#f4f1ff';
      ctx.globalAlpha = 0.5 + r() * 0.5;
      ctx.beginPath();
      ctx.arc(r() * 1024, r() * 1024, big ? 2.6 : 0.6 + r() * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    // Constellations in fine gold lines.
    ctx.strokeStyle = '#d9b25c';
    ctx.lineWidth = 1.2;
    for (let k = 0; k < 7; k++) {
      ctx.globalAlpha = 0.45;
      let x = r() * 1024;
      let y = r() * 1024;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let i = 0; i < 5; i++) {
        x += (r() - 0.5) * 140;
        y += (r() - 0.5) * 140;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
}

/** Darker, cooler stone for gothic piers and walls. */
export function gothicStone(scene: Scene) {
  return canvasTexture(scene, 'lib-gothic-stone', 512, 512, (ctx, r) => {
    ctx.fillStyle = '#2a2730';
    ctx.fillRect(0, 0, 512, 512);
    const rowH = 48;
    for (let row = 0; row < 11; row++) {
      let x = row % 2 ? -50 : 0;
      while (x < 512) {
        const w = 70 + r() * 60;
        const base = mixHex('#7d7684', r() < 0.5 ? '#57505e' : '#958d98', r() * 0.5);
        const g = ctx.createLinearGradient(0, row * rowH, 0, row * rowH + rowH);
        g.addColorStop(0, mixHex(base, '#ffffff', 0.07));
        g.addColorStop(1, mixHex(base, '#000000', 0.18));
        ctx.fillStyle = g;
        ctx.fillRect(x + 2, row * rowH + 2, w - 4, rowH - 4);
        x += w;
      }
    }
  });
}

/** A painted daytime ceiling: soft blue sky, drifting clouds and gilded rays. */
export function skyVault(scene: Scene) {
  return canvasTexture(scene, 'lib-sky-vault', 1024, 1024, (ctx, r) => {
    const g = ctx.createLinearGradient(0, 0, 0, 1024);
    g.addColorStop(0, '#9cc8ee');
    g.addColorStop(0.5, '#cfe6f7');
    g.addColorStop(1, '#9cc8ee');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 1024);
    // Gilded rays from the crown.
    ctx.strokeStyle = 'rgba(255,214,120,0.35)';
    ctx.lineWidth = 6;
    for (let i = 0; i < 24; i++) {
      const x = (i / 24) * 1024;
      ctx.beginPath();
      ctx.moveTo(512, 512);
      ctx.lineTo(x, i % 2 ? 0 : 1024);
      ctx.stroke();
    }
    // Puffy clouds.
    for (let i = 0; i < 40; i++) {
      const cx = r() * 1024;
      const cy = r() * 1024;
      const s = 20 + r() * 40;
      for (let k = 0; k < 6; k++) {
        const grd = ctx.createRadialGradient(cx + k * s * 0.6, cy + (r() - 0.5) * s * 0.4, 0, cx + k * s * 0.6, cy, s);
        grd.addColorStop(0, 'rgba(255,255,255,0.9)');
        grd.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(cx + k * s * 0.6 - s, cy - s, s * 2, s * 2);
      }
    }
    // A few gold stars, even by day.
    ctx.fillStyle = '#f3d27a';
    for (let i = 0; i < 60; i++) {
      ctx.beginPath();
      ctx.arc(r() * 1024, r() * 1024, 2 + r() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}
