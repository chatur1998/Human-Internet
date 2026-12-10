import {
  type AbstractMesh,
  Color3,
  CreateCylinder,
  CreateDisc,
  CreateTorus,
  type GlowLayer,
  Mesh,
  type Scene,
  type ShadowGenerator,
  StandardMaterial,
  TransformNode,
} from '@/engine/babylon';
import { createRandom } from '@/utils/random';
import type { Placement } from '../townPlan';
import { type Hex, Kit, type StorybookLook } from './storybook';

/**
 * Meridian's look: a solarpunk garden city. Pearl-white stacked pods wrapped
 * in ribbon windows and hanging gardens, glass domes, luminous trees with
 * glowing fruit, light rails instead of walls, a wind turbine, a sky spire
 * with turning rings, and a hovering crystal over a reflecting pool.
 * Same contract as the storybook look.
 */

const GREENS: Hex[] = ['#3f9d6e', '#57b37f', '#2f8a63', '#6cc08f'];
const NEON: Hex[] = ['#5ff2e0', '#ff7ad9', '#ffd36e', '#8f9bff'];

interface Archetype {
  body: Mesh;
  lit: Mesh | null;
  dark: Mesh | null;
  /** Neon trim (glows). */
  trim?: Mesh | null;
  height: number;
}

export function createSolarpunkLook(scene: Scene, glow: GlowLayer): StorybookLook {
  const vc = new StandardMaterial('sp-vc', scene);
  vc.specularColor.setAll(0.18);
  vc.specularPower = 48;
  const glassLit = new StandardMaterial('sp-glass-lit', scene);
  glassLit.diffuseColor = Color3.FromHexString('#a8d8d6');
  glassLit.specularColor.setAll(0.9);
  glassLit.specularPower = 96;
  const glassDark = new StandardMaterial('sp-glass-dark', scene);
  glassDark.diffuseColor = Color3.FromHexString('#86b4be');
  glassDark.specularColor.setAll(0.9);
  glassDark.specularPower = 96;
  const neon = new StandardMaterial('sp-neon', scene);
  neon.diffuseColor = Color3.Black();
  neon.disableLighting = true;
  neon.emissiveColor = Color3.FromHexString('#5ff2e0');
  const fruit = new StandardMaterial('sp-fruit', scene);
  fruit.diffuseColor = Color3.Black();
  fruit.disableLighting = true;

  const cameraBlockers: AbstractMesh[] = [];
  const updaters: ((dt: number, time: number, night: number) => void)[] = [];
  const archetypes = new Map<string, Archetype>();
  const masters = new Map<string, Mesh>();
  const hide = (m: Mesh | null) => {
    if (m) m.isVisible = false;
    return m;
  };
  const glowing = (m: Mesh | null) => {
    if (m) glow.addIncludedOnlyMesh(m);
    return m;
  };

  const instance = (a: Archetype, x: number, z: number, yaw: number, scale: number, shadows: ShadowGenerator, cast = true) => {
    for (const src of [a.body, a.lit, a.dark, a.trim]) {
      if (!src) continue;
      const inst = src.createInstance(`${src.name}-i`);
      inst.position.set(x, 0, z);
      inst.rotation.y = yaw;
      inst.scaling.setAll(scale);
      inst.freezeWorldMatrix();
      inst.isPickable = false;
      if (cast && src === a.body) shadows.addShadowCaster(inst, false);
    }
  };

  const WHITE: Hex = '#f4efe6';
  const TIMBER: Hex = '#b98a5a';
  const PLANTER: Hex = '#4f9a4f';
  const BLOOMS: Hex[] = ['#ff8fb1', '#ffd36e', '#ffffff', '#c79bff', '#ff9e6e'];

  /** A rounded-rectangle slab (an elongated cylinder). */
  const slab = (k: Kit, w: number, d: number, h: number, y: number, hex: Hex | Color3, yaw = 0) => {
    const m = k.cyl(1, 1, h, 0, y, 0, hex, 28);
    m.scaling.set(w, 1, d);
    m.rotation.y = yaw;
    return m;
  };

  /** Plants along a slab's edge: bushes, flowers and trailing vines. */
  const greenery = (k: Kit, r: () => number, w: number, d: number, y: number, yaw: number, density: number) => {
    const n = Math.round((w + d) * density);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.2;
      const lx = (Math.cos(a) * w) / 2;
      const lz = (Math.sin(a) * d) / 2;
      const x = lx * Math.cos(yaw) + lz * Math.sin(yaw);
      const z = -lx * Math.sin(yaw) + lz * Math.cos(yaw);
      k.ball(0.55 + r() * 0.5, x, y + 0.25, z, GREENS[Math.floor(r() * GREENS.length)]!, 0.8, 1);
      if (r() < 0.3) k.ball(0.22, x, y + 0.55, z, BLOOMS[Math.floor(r() * BLOOMS.length)]!, 1, 1);
      if (r() < 0.35) k.box(0.1, 0.8 + r() * 1.4, 0.1, x * 1.03, y - 0.6 - r() * 0.4, z * 1.03, '#3f8a4f');
    }
  };

  const podArchetype = (w: number, d: number, variant: number, grand = false): Archetype => {
    const family = grand ? 'terrace' : (['terrace', 'dome', 'spire', 'terrace', 'dome'] as const)[variant % 5]!;
    const key = `${family}|${Math.round(w)}|${Math.round(d)}|${variant % 8}|${grand}`;
    const cached = archetypes.get(key);
    if (cached) return cached;
    const r = createRandom(variant * 104729 + 3);
    const accent = NEON[variant % NEON.length]!;
    const body = new Kit(scene);
    const lit = new Kit(scene);
    const dark = new Kit(scene);
    const trim = new Kit(scene);
    let top: number;

    if (family === 'terrace') {
      // Stacked, slightly twisting terraces, each a glass storey ringed with timber fins and gardens.
      const levels = grand ? 4 : 3 + Math.floor(r() * 3);
      const levelH = grand ? 4.2 : 3.4;
      let lw = w * 0.96;
      let ld = d * 0.96;
      let y = 0;
      let yaw = 0;
      for (let l = 0; l < levels; l++) {
        slab(body, lw, ld, 0.5, y + 0.25, WHITE, yaw);
        const cw = lw * 0.8;
        const cd = ld * 0.8;
        const glass = slab(l === 0 || r() < 0.65 ? lit : dark, cw, cd, levelH - 0.5, y + 0.5 + (levelH - 0.5) / 2, '#ffffff', yaw);
        void glass;
        // Timber fins round the glass.
        const fins = Math.max(10, Math.round((cw + cd) * 1.6));
        for (let i = 0; i < fins; i++) {
          const a = (i / fins) * Math.PI * 2;
          const lx = (Math.cos(a) * cw) / 2;
          const lz = (Math.sin(a) * cd) / 2;
          body.box(0.12, levelH - 0.5, 0.35, lx * Math.cos(yaw) + lz * Math.sin(yaw), y + 0.5 + (levelH - 0.5) / 2, -lx * Math.sin(yaw) + lz * Math.cos(yaw), TIMBER, { ry: -a - yaw });
        }
        // Planter lip on the slab edge.
        slab(body, lw + 0.2, ld + 0.2, 0.4, y + 0.55, PLANTER, yaw);
        if (l > 0) greenery(body, r, lw, ld, y + 0.5, yaw, 1.1);
        y += levelH;
        yaw += 0.12 + r() * 0.08;
        lw *= 0.86;
        ld *= 0.86;
      }
      // Roof garden with a tree and a sail of solar cloth.
      slab(body, lw * 1.05, ld * 1.05, 0.5, y + 0.25, WHITE, yaw);
      slab(body, lw * 1.0, ld * 1.0, 0.35, y + 0.6, '#5aa85a', yaw);
      body.cyl(0.25, 0.4, 2.2, lw * 0.18, y + 1.6, 0, '#7a5a3a', 8);
      body.ball(2.6, lw * 0.18, y + 3.2, 0, GREENS[variant % GREENS.length]!, 0.85, 2);
      body.box(0.08, 3.2, 0.08, -lw * 0.25, y + 2.1, 0, '#d8d2c6');
      body.box(lw * 0.4, 0.05, ld * 0.35, -lw * 0.25, y + 3.5, 0, '#2f4f7a', { rx: -0.4 });
      const ring = CreateTorus('kit', { diameter: 1, thickness: 0.06, tessellation: 40 }, scene);
      ring.scaling.set(lw + 0.25, 1, ld + 0.25);
      ring.position.y = y + 0.52;
      ring.rotation.y = yaw;
      trim.add(ring, accent);
      top = y + 4;
    } else if (family === 'dome') {
      // A grass-roofed dome home with round windows, and a smaller dome beside it.
      const R = Math.min(w, d) * 0.46;
      body.cyl(R * 2.05, R * 2.1, 0.5, 0, 0.25, 0, WHITE, 32);
      body.ball(R * 2, 0, 0.4, 0, WHITE, 0.62, 3);
      body.ball(R * 1.86, 0, 0.55 + R * 0.12, 0, '#5aa85a', 0.6, 3);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.3;
        const wy = 1.6 + (i % 2) * 1.0;
        const rr = R * 0.97;
        const win = (r() < 0.7 ? lit : dark).cyl(1.0, 1.0, 0.12, Math.cos(a) * rr, wy, Math.sin(a) * rr, '#ffffff', 16, { rx: Math.PI / 2, ry: -a + Math.PI / 2 });
        void win;
        body.cyl(1.25, 1.25, 0.1, Math.cos(a) * (rr - 0.05), wy, Math.sin(a) * (rr - 0.05), TIMBER, 16, { rx: Math.PI / 2, ry: -a + Math.PI / 2 });
      }
      // Arched entrance at the front (+z).
      body.box(1.8, 2.4, 1.6, 0, 1.2, R * 0.85, WHITE);
      body.cyl(1.8, 1.8, 1.6, 0, 2.4, R * 0.85, WHITE, 16, { rx: Math.PI / 2 });
      lit.box(1.2, 2.1, 0.08, 0, 1.15, R * 0.85 + 0.82, '#ffffff');
      body.box(1.5, 0.12, 0.6, 0, 2.6, R * 0.85 + 0.9, TIMBER);
      greenery(body, r, R * 2.1, R * 2.1, 0.4, 0, 0.9);
      const R2 = R * 0.55;
      body.ball(R2 * 2, R * 0.95, 0.3, -R * 0.55, WHITE, 0.6, 2);
      body.ball(R2 * 1.85, R * 0.95, 0.42 + R2 * 0.1, -R * 0.55, '#6cc08f', 0.58, 2);
      const ring = CreateTorus('kit', { diameter: R * 2.1, thickness: 0.07, tessellation: 48 }, scene);
      ring.position.y = 0.52;
      trim.add(ring, accent);
      top = R * 1.4 + 1;
    } else {
      // A slender tower with balconies spiralling round it and a sail crown.
      const core = Math.min(w, d) * 0.32;
      const levels = 6 + Math.floor(r() * 4);
      const levelH = 3.0;
      body.cyl(core * 2.6, core * 2.8, 0.6, 0, 0.3, 0, WHITE, 24);
      for (let l = 0; l < levels; l++) {
        const y = l * levelH;
        body.cyl(core * 2, core * 2, 0.4, 0, y + 0.2, 0, WHITE, 20);
        (r() < 0.6 ? lit : dark).cyl(core * 1.9, core * 1.9, levelH - 0.4, 0, y + 0.4 + (levelH - 0.4) / 2, 0, '#ffffff', 20);
        const a = l * 0.9;
        const bx = Math.cos(a) * core * 1.25;
        const bz = Math.sin(a) * core * 1.25;
        body.box(core * 1.4, 0.3, core * 1.0, bx, y + 0.3, bz, WHITE, { ry: -a });
        body.box(core * 1.4, 0.35, 0.15, bx + Math.cos(a) * core * 0.5, y + 0.6, bz + Math.sin(a) * core * 0.5, PLANTER, { ry: -a + Math.PI / 2 });
        body.ball(0.9, bx, y + 0.75, bz, GREENS[l % GREENS.length]!, 0.8, 1);
        if (r() < 0.4) body.ball(0.25, bx, y + 1.1, bz, BLOOMS[l % BLOOMS.length]!, 1, 1);
      }
      const y = levels * levelH;
      body.cyl(core * 2.3, core * 2, 0.4, 0, y + 0.2, 0, WHITE, 20);
      body.cyl(0, core * 1.2, 4, 0, y + 2.4, 0, '#d4af37', 12);
      const ring = CreateTorus('kit', { diameter: core * 2.4, thickness: 0.08, tessellation: 32 }, scene);
      ring.position.y = y + 0.45;
      trim.add(ring, accent);
      top = y + 5;
    }
    // Front door glow for terraces (domes have their own).
    const a: Archetype = {
      body: hide(body.merge(`sp-pod-${key}`, vc))!,
      lit: hide(lit.merge(`sp-lit-${key}`, glassLit)),
      dark: hide(dark.merge(`sp-dark-${key}`, glassDark)),
      trim: glowing(hide(trim.merge(`sp-trim-${key}`, neon))),
      height: top,
    };
    archetypes.set(key, a);
    return a;
  };

  const treeArchetype = (variant: number, supertree: boolean): Archetype => {
    const key = `tree|${variant % 6}|${supertree}`;
    const cached = archetypes.get(key);
    if (cached) return cached;
    const r = createRandom(variant * 17 + 1);
    const k = new Kit(scene);
    const f = new Kit(scene);
    if (supertree) {
      // A Gardens-by-the-Bay supertree: flared green-ribbed trunk, a lattice canopy, lights round the rim.
      const canopy = (['#9b6bff', '#4fc3c1', '#ff7ab8', '#6c8cff'] as Hex[])[variant % 4]!;
      k.cyl(0.16, 0.06, 0.15, 0, 0.075, 0, '#8a8f96', 10);
      k.cyl(0.08, 0.035, 0.75, 0, 0.45, 0, '#6f8f6a', 12);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        k.box(0.012, 0.75, 0.02, Math.cos(a) * 0.045, 0.45, Math.sin(a) * 0.045, i % 2 ? '#4f9a4f' : '#7cc46a', { rz: Math.cos(a) * 0.05, rx: -Math.sin(a) * 0.05 });
      }
      k.cyl(0.62, 0.1, 0.14, 0, 0.88, 0, canopy, 16);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        k.box(0.012, 0.02, 0.3, Math.cos(a) * 0.17, 0.94, Math.sin(a) * 0.17, '#e8e4dc', { ry: -a + Math.PI / 2 });
        f.ball(0.035, Math.cos(a) * 0.31, 0.95, Math.sin(a) * 0.31, '#ffffff', 1, 1);
      }
      k.ball(0.18, 0, 0.98, 0, '#5aa85a', 0.6, 1);
    } else {
      const palettes: Hex[][] = [
        ['#3f8f4f', '#5aa85a', '#76bd64'],
        ['#4f9a4f', '#6cc08f', '#3f8a4f'],
        ['#f6b6c8', '#f9cddb', '#f2a2b8'],
        ['#5aa85a', '#86c66a', '#4f9a4f'],
        ['#3f8f4f', '#5aa85a', '#76bd64'],
        ['#e8c7f0', '#d9b3ea', '#f4d9f8'],
      ];
      const pal = palettes[variant % palettes.length]!;
      k.cyl(0.07, 0.12, 0.42, 0, 0.21, 0, '#7a5a3a', 7);
      k.ball(0.7, 0, 0.66, 0, pal[0]!, 0.75, 2);
      k.ball(0.5, 0.25, 0.6, 0.12, pal[1]!, 0.8, 2);
      k.ball(0.48, -0.24, 0.62, -0.1, pal[2]!, 0.8, 2);
      k.ball(0.42, 0.03, 0.86, -0.05, pal[1]!, 0.8, 2);
      for (let i = 0; i < 5; i++) {
        const a = r() * Math.PI * 2;
        f.ball(0.05, Math.cos(a) * 0.38, 0.55 + r() * 0.25, Math.sin(a) * 0.38, '#ffffff', 1, 1);
      }
    }
    const a: Archetype = { body: hide(k.merge(`sp-${key}`, vc))!, lit: glowing(hide(f.merge(`sp-fruit-${key}`, fruit))), dark: null, height: 1 };
    archetypes.set(key, a);
    return a;
  };

  const master = (key: string, build: (body: Kit, light: Kit) => void) => {
    let m = masters.get(key);
    if (!m) {
      const body = new Kit(scene);
      const light = new Kit(scene);
      build(body, light);
      m = hide(body.merge(`sp-${key}`, vc))!;
      const l = glowing(hide(light.merge(`sp-${key}-light`, neon)));
      if (l) m.metadata = { light: l };
      masters.set(key, m);
    }
    return m;
  };
  const put = (m: Mesh, x: number, z: number, yaw: number, scale: number, shadows: ShadowGenerator | null, sx?: number) => {
    for (const src of [m, (m.metadata as { light?: Mesh } | null)?.light]) {
      if (!src) continue;
      const inst = src.createInstance(`${src.name}-i`);
      inst.position.set(x, 0, z);
      inst.rotation.y = yaw;
      inst.scaling.setAll(scale);
      if (sx) inst.scaling.x = sx;
      inst.freezeWorldMatrix();
      inst.isPickable = false;
      if (shadows && src === m) shadows.addShadowCaster(inst, false);
    }
  };

  const rail = master('rail', (b, l) => {
    b.box(1, 0.9, 0.35, 0, 0.45, 0, '#eef2f6');
    l.box(1, 0.08, 0.38, 0, 0.75, 0, '#ffffff');
    b.box(1, 0.5, 0.9, 0, 0.25, -0.6, '#3f9d6e');
  });
  const pylon = master('pylon', (b, l) => {
    b.cyl(0.5, 1.2, 9, 0, 4.5, 0, '#eef2f6', 16);
    l.ball(1.0, 0, 9.6, 0, '#ffffff', 1, 2);
    const ring = CreateTorus('kit', { diameter: 2.6, thickness: 0.12, tessellation: 32 }, scene);
    ring.position.y = 7.2;
    ring.rotation.x = 0.3;
    l.add(ring, '#ffffff');
  });
  const kiosk = (variant: number) =>
    master(`kiosk-${variant % 3}`, (b, l) => {
      b.cyl(1.6, 1.8, 0.3, 0, 0.15, 0, '#eef2f6', 20);
      b.cyl(0.3, 0.3, 2.4, 0, 1.35, 0, '#c9d2ea', 10);
      b.cyl(2.8, 2.8, 0.18, 0, 2.6, 0, '#eef2f6', 24);
      l.box(1.2, 0.8, 0.04, 0, 1.6, 0.4, '#ffffff', { rx: -0.2 });
      for (let i = 0; i < 3; i++) b.ball(0.45, Math.cos(i * 2.1) * 0.9, 2.85, Math.sin(i * 2.1) * 0.9, GREENS[(i + variant) % GREENS.length]!, 1, 1);
    });
  const planter = master('planter', (b) => {
    b.cyl(1.0, 0.8, 0.6, 0, 0.3, 0, '#eef2f6', 16);
    b.ball(1.0, 0, 0.75, 0, '#57b37f', 0.8, 2);
  });

  const look: StorybookLook = {
    cameraBlockers,
    material: vc,
    animate(fn) {
      updaters.push(fn);
    },
    update(dt, time, night) {
      const hue = (time * 0.05) % 1;
      glassLit.emissiveColor = Color3.FromHexString('#ffd9a0').scale(0.04 + 0.85 * night);
      glassLit.diffuseColor = Color3.FromHexString('#a8d8d6').scale(1 - 0.75 * night);
      neon.emissiveColor = Color3.FromHSV(170 + Math.sin(hue * Math.PI * 2) * 25, 0.65, 0.45 + 0.55 * night);
      fruit.emissiveColor = Color3.FromHexString('#fff2a8').scale(0.6 + 0.6 * night);
      // Fruit lights only come out after dusk.
      fruit.alpha = Math.min(1, Math.max(0, (night - 0.15) * 3));
      for (const u of updaters) u(dt, time, night);
    },
    place(p, shadows) {
      const w = p.fit.width ?? p.fit.height ?? 2;
      const d = p.fit.depth ?? w;
      switch (p.kind) {
        case 'house':
        case 'inn':
        case 'workshop':
        case 'construction': {
          const a = podArchetype(w, d, p.variant, p.kind === 'inn');
          instance(a, p.x, p.z, p.yaw, 1, shadows);
          const blocker = CreateCylinder('sp-blocker', { diameter: Math.min(w, d) * 0.8, height: a.height, tessellation: 10 }, scene);
          blocker.position.set(p.x, a.height / 2, p.z);
          blocker.isVisible = false;
          blocker.isPickable = false;
          cameraBlockers.push(blocker);
          return true;
        }
        case 'tree':
        case 'pine':
        case 'forest-tree':
        case 'forest-pine': {
          if (p.bulk && Math.max(Math.abs(p.x), Math.abs(p.z)) > 110) return true;
          const h = p.fit.height ?? 7;
          // A few supertrees as landmarks; the rest are ordinary broadleaf and blossom trees.
          const supertree = (p.kind === 'pine' || p.kind === 'forest-pine') && p.variant % 3 === 0;
          instance(treeArchetype(p.variant, supertree), p.x, p.z, p.yaw, supertree ? h * 1.4 : h * 1.0, shadows, !p.bulk);
          return true;
        }
        case 'market-stall':
          put(kiosk(p.variant), p.x, p.z, p.yaw, 1, shadows);
          return true;
        case 'barrel':
        case 'crate':
          put(planter, p.x, p.z, p.yaw, 1, shadows);
          return true;
        case 'wall':
          put(rail, p.x, p.z, p.yaw, 1, null, w * 1.01);
          return true;
        case 'wall-tower':
        case 'tower':
          put(pylon, p.x, p.z, 0, p.kind === 'tower' ? 1.3 : 1, shadows);
          return true;
        case 'wall-gate':
          gateRing(scene, vc, neon, glow, p);
          return true;
        case 'windmill':
          updaters.push(turbine(scene, vc, p.x, p.z, shadows));
          return true;
        case 'castle':
          updaters.push(skySpire(scene, vc, neon, glow, p.x, p.z));
          return true;
        case 'hill': {
          const width = p.fit.width ?? 60;
          const m = master(`hill-${p.variant % 3}`, (b) => b.ball(1, 0, 0, 0, (['#7fbf6a', '#6fb05e', '#8fca76'] as Hex[])[p.variant % 3]!, 0.5, 4));
          const inst = m.createInstance('hill-i');
          inst.position.set(p.x, -width * 0.06, p.z);
          inst.scaling.set(width * 1.4, width * 1.2, width * 1.1);
          inst.rotation.y = p.yaw;
          inst.freezeWorldMatrix();
          return true;
        }
        case 'rock':
        case 'mountain':
          return true;
        default:
          return false;
      }
    },
  };
  return look;
}

/** The main buildings as grander pods. */
export function solarpunkBuilding(scene: Scene, look: StorybookLook, x: number, z: number, yaw: number, w: number, d: number, variant: number, shadows: ShadowGenerator) {
  look.place({ kind: 'inn', x, z, yaw, fit: { width: w, depth: d }, variant } as Placement, shadows);
  void scene;
}

/** The square's centrepiece: a crystal hovering over a reflecting pool, ringed by turning halos. */
export function solarpunkLandmark(scene: Scene, glow: GlowLayer, shadows: ShadowGenerator, look: StorybookLook) {
  const k = new Kit(scene);
  k.cyl(4.6, 4.8, 0.5, 0, 0.25, 0, '#eef2f6', 40);
  k.cyl(4.1, 4.1, 0.05, 0, 0.52, 0, '#2a5d7a', 40);
  k.cyl(0.8, 1.2, 1.2, 0, 0.6, 0, '#eef2f6', 16);
  const base = k.merge('sp-landmark', look.material)!;
  shadows.addShadowCaster(base, false);
  const crystalMat = new StandardMaterial('sp-crystal', scene);
  crystalMat.diffuseColor = Color3.Black();
  crystalMat.emissiveColor = Color3.FromHexString('#7cf0e0');
  crystalMat.disableLighting = true;
  crystalMat.alpha = 0.92;
  const top = CreateCylinder('sp-crystal-top', { diameterTop: 0, diameterBottom: 1.2, height: 1.6, tessellation: 6 }, scene);
  const bottom = CreateCylinder('sp-crystal-bottom', { diameterTop: 1.2, diameterBottom: 0, height: 1.1, tessellation: 6 }, scene);
  top.position.y = 0.8;
  bottom.position.y = -0.55;
  const crystal = Mesh.MergeMeshes([top, bottom], true)!;
  crystal.material = crystalMat;
  glow.addIncludedOnlyMesh(crystal);
  const ringMat = new StandardMaterial('sp-halo', scene);
  ringMat.diffuseColor = Color3.Black();
  ringMat.emissiveColor = Color3.FromHexString('#ff9ae6');
  ringMat.disableLighting = true;
  const halos = [2.4, 3.2].map((dia, i) => {
    const t = CreateTorus('sp-halo', { diameter: dia, thickness: 0.07, tessellation: 48 }, scene);
    t.material = ringMat;
    glow.addIncludedOnlyMesh(t);
    t.rotation.x = 0.6 + i * 0.5;
    return t;
  });
  const pool = CreateDisc('sp-pool-glow', { radius: 2.0, tessellation: 40 }, scene);
  pool.rotation.x = Math.PI / 2;
  pool.position.y = 0.56;
  const poolMat = new StandardMaterial('sp-pool-glow', scene);
  poolMat.diffuseColor = Color3.Black();
  poolMat.emissiveColor = Color3.FromHexString('#1f6f7a');
  poolMat.alpha = 0.6;
  pool.material = poolMat;
  for (const m of [crystal, ...halos, pool]) m.isPickable = false;
  look.animate((_dt, time, night) => {
    const y = 3.6 + Math.sin(time * 1.2) * 0.25;
    crystal.position.y = y;
    crystal.rotation.y = time * 0.6;
    halos.forEach((h, i) => {
      h.position.y = y;
      h.rotation.y = time * (i ? -0.5 : 0.7);
    });
    poolMat.emissiveColor.set(0.12, 0.43 + 0.1 * Math.sin(time * 2), 0.48);
    crystalMat.emissiveColor.set(0.49 * (0.6 + 0.4 * night), 0.94 * (0.6 + 0.4 * night), 0.88 * (0.6 + 0.4 * night));
  });
}

function gateRing(scene: Scene, mat: StandardMaterial, neon: StandardMaterial, glow: GlowLayer, p: Placement) {
  const w = (p.fit.width ?? 9) * 0.85;
  const k = new Kit(scene);
  for (const s of [-1, 1]) k.cyl(0.6, 1.0, 1.2, s * (w / 2), 0.6, 0, '#eef2f6', 12);
  const body = k.merge('sp-gate', mat)!;
  const ring = CreateTorus('sp-gate-ring', { diameter: w, thickness: 0.35, tessellation: 64 }, scene);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = w / 2 + 0.6;
  ring.material = neon;
  glow.addIncludedOnlyMesh(ring);
  const root = new TransformNode('sp-gate-root', scene);
  root.position.set(p.x, 0, p.z);
  root.rotation.y = p.yaw;
  body.parent = root;
  ring.parent = root;
}

function turbine(scene: Scene, mat: StandardMaterial, x: number, z: number, shadows: ShadowGenerator) {
  const k = new Kit(scene);
  k.cyl(0.6, 1.4, 24, 0, 12, 0, '#f4f6f8', 16);
  k.box(1.2, 1.2, 3, 0, 24.3, 0, '#f4f6f8');
  const tower = k.merge('turbine', mat)!;
  tower.position.set(x, 0, z);
  shadows.addShadowCaster(tower, false);
  const hub = new TransformNode('turbine-hub', scene);
  hub.position.set(x, 24.3, z + 1.7);
  const blades = new Kit(scene);
  for (let i = 0; i < 3; i++) {
    blades.box(0.6, 10, 0.15, Math.cos((i / 3) * Math.PI * 2 + Math.PI / 2) * 5, Math.sin((i / 3) * Math.PI * 2 + Math.PI / 2) * 5, 0, '#ffffff', { rz: (i / 3) * Math.PI * 2 });
  }
  blades.ball(1.0, 0, 0, 0.2, '#e6eef0', 1, 2);
  const rotor = blades.merge('turbine-rotor', mat)!;
  rotor.parent = hub;
  shadows.addShadowCaster(rotor, false);
  return (_dt: number, time: number) => {
    hub.rotation.z = time * 0.8;
  };
}

function skySpire(scene: Scene, mat: StandardMaterial, neon: StandardMaterial, glow: GlowLayer, x: number, z: number) {
  const k = new Kit(scene);
  k.cyl(10, 16, 4, 0, 2, 0, '#eef2f6', 32);
  k.cyl(2.0, 7, 50, 0, 29, 0, '#eef2f6', 24);
  for (let i = 0; i < 5; i++) {
    const ring = CreateTorus('kit', { diameter: 7 - i * 0.9, thickness: 0.8, tessellation: 32 }, scene);
    ring.position.y = 12 + i * 8;
    k.add(ring, GREENS[i % GREENS.length]!);
  }
  const spire = k.merge('sky-spire', mat)!;
  spire.position.set(x, 0, z);
  const tip = CreateCylinder('sky-spire-tip', { diameterTop: 0, diameterBottom: 2, height: 8, tessellation: 12 }, scene);
  tip.position.set(x, 58, z);
  tip.material = neon;
  glow.addIncludedOnlyMesh(tip);
  const halos = [12, 17, 22].map((dia, i) => {
    const t = CreateTorus('sky-halo', { diameter: dia, thickness: 0.3, tessellation: 64 }, scene);
    t.position.set(x, 30 + i * 9, z);
    t.material = neon;
    glow.addIncludedOnlyMesh(t);
    return t;
  });
  return (_dt: number, time: number) => {
    halos.forEach((h, i) => {
      h.rotation.x = 0.25 * Math.sin(time * 0.4 + i);
      h.rotation.z = 0.25 * Math.cos(time * 0.3 + i * 2);
      h.position.y = 30 + i * 9 + Math.sin(time * 0.6 + i) * 0.8;
    });
  };
}

