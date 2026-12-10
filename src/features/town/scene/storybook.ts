import {
  type AbstractMesh,
  Color3,
  CreateBox,
  CreateCylinder,
  CreateIcoSphere,
  CreateTorus,
  type GlowLayer,
  Mesh,
  type Scene,
  type ShadowGenerator,
  StandardMaterial,
  TransformNode,
  VertexBuffer,
} from '@/engine/babylon';
import { createRandom } from '@/utils/random';
import type { Placement } from '../townPlan';

/**
 * The storybook look for worlds without models (Linden Quarter): pastel
 * townhouses with shutters, window boxes and striped awnings, puffy trees,
 * café tables, a tiered fountain, a carousel and a Ferris wheel on the hill.
 *
 * Everything is built from primitives with vertex colours and merged, one
 * mesh per archetype; placements are instances of those archetypes.
 */

export type Hex = `#${string}`;

const WALLS: Hex[] = ['#f6c9c0', '#f9e2a6', '#bfe3d0', '#c7d7f2', '#e3cdf0', '#f7d3b0', '#fdf3e3', '#a9d6de', '#f4b7a6', '#d6e8b8'];
const ACCENTS: Hex[] = ['#d9534f', '#2f6f8f', '#3f8f5a', '#e08a2e', '#8e5aa8', '#1f4e6b', '#c2456b'];
const ROOFS: Hex[] = ['#4a5568', '#5f9e8f', '#b4593b', '#c8663f', '#3e4a6b', '#7a4b6b'];
const WHITE: Hex = '#fbf8f1';
const FLOWERS: Hex[] = ['#ff6f91', '#ffd166', '#ef476f', '#f78c6b', '#c77dff', '#ffffff'];

export interface StorybookLook {
  /** Builds a placement; false if this look has nothing for that kind. */
  place(p: Placement, shadows: ShadowGenerator): boolean;
  update(dt: number, time: number, night: number): void;
  /** Register something that moves each frame. */
  animate(fn: (dt: number, time: number, night: number) => void): void;
  cameraBlockers: AbstractMesh[];
  /** The shared vertex-colour material. */
  material: StandardMaterial;
}

interface Archetype {
  body: Mesh;
  lit: Mesh | null;
  dark: Mesh | null;
  height: number;
}

// ------------------------------------------------------------ primitives

export function paint(mesh: Mesh, hex: Hex | Color3): Mesh {
  const c = typeof hex === 'string' ? Color3.FromHexString(hex) : hex;
  const n = mesh.getTotalVertices();
  const cols = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) cols.set([c.r, c.g, c.b, 1], i * 4);
  mesh.setVerticesData(VertexBuffer.ColorKind, cols, false, 4);
  return mesh;
}

export class Kit {
  readonly parts: Mesh[] = [];
  constructor(private readonly scene: Scene) {}
  box(w: number, h: number, d: number, x: number, y: number, z: number, hex: Hex | Color3, opts: { rx?: number; ry?: number; rz?: number } = {}) {
    const m = CreateBox('kit', { width: w, height: h, depth: d }, this.scene);
    m.position.set(x, y, z);
    m.rotation.set(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0);
    this.parts.push(paint(m, hex));
    return m;
  }
  cyl(top: number, bottom: number, h: number, x: number, y: number, z: number, hex: Hex | Color3, tess = 12, opts: { rx?: number; rz?: number; ry?: number } = {}) {
    const m = CreateCylinder('kit', { diameterTop: top, diameterBottom: bottom, height: h, tessellation: tess }, this.scene);
    m.position.set(x, y, z);
    m.rotation.set(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0);
    this.parts.push(paint(m, hex));
    return m;
  }
  ball(d: number, x: number, y: number, z: number, hex: Hex | Color3, sy = 1, sub = 2) {
    const m = CreateIcoSphere('kit', { radius: d / 2, subdivisions: sub, flat: false }, this.scene);
    m.position.set(x, y, z);
    m.scaling.y = sy;
    this.parts.push(paint(m, hex));
    return m;
  }
  add(m: Mesh, hex: Hex | Color3) {
    this.parts.push(paint(m, hex));
    return m;
  }
  merge(name: string, material: StandardMaterial): Mesh | null {
    if (this.parts.length === 0) return null;
    const m = Mesh.MergeMeshes(this.parts, true, true)!;
    m.name = name;
    m.material = material;
    m.isPickable = false;
    m.receiveShadows = true;
    return m;
  }
}

// ------------------------------------------------------------ the look

export function createStorybookLook(scene: Scene, glow: GlowLayer): StorybookLook {
  const vc = new StandardMaterial('sb-vc', scene);
  vc.specularColor.setAll(0.05);
  vc.diffuseColor = Color3.White();
  const glassLit = new StandardMaterial('sb-glass-lit', scene);
  glassLit.diffuseColor = Color3.FromHexString('#9ab9d6');
  glassLit.specularColor.setAll(0.6);
  glassLit.specularPower = 64;
  const glassDark = new StandardMaterial('sb-glass-dark', scene);
  glassDark.diffuseColor = Color3.FromHexString('#7e9cbc');
  glassDark.specularColor.setAll(0.7);
  glassDark.specularPower = 64;
  const bulbMat = new StandardMaterial('sb-bulb', scene);
  bulbMat.diffuseColor = Color3.Black();
  bulbMat.emissiveColor = Color3.FromHexString('#ffd98a');
  bulbMat.disableLighting = true;

  const cameraBlockers: AbstractMesh[] = [];
  const updaters: ((dt: number, time: number, night: number) => void)[] = [];
  const archetypes = new Map<string, Archetype>();
  const masters = new Map<string, Mesh>();

  const hide = (m: Mesh | null) => {
    if (!m) return m;
    m.isVisible = false;
    return m;
  };

  const instance = (a: Archetype, x: number, z: number, yaw: number, scale: number, shadows: ShadowGenerator, cast = true) => {
    for (const src of [a.body, a.lit, a.dark]) {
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

  const houseArchetype = (w: number, d: number, variant: number, grand = false): Archetype => {
    const key = `${Math.round(w * 2) / 2}|${Math.round(d * 2) / 2}|${variant % 12}|${grand}`;
    const cached = archetypes.get(key);
    if (cached) return cached;
    const r = createRandom(variant * 7919 + 13);
    const pick = <T,>(list: readonly T[]) => list[Math.floor(r() * list.length)]!;
    const wall = pick(WALLS);
    const accent = pick(ACCENTS);
    const roofCol = pick(ROOFS);
    const storeys = grand ? 3 : 2 + Math.floor(r() * 3);
    const ground = grand ? 4.6 : 3.4;
    const storeyH = grand ? 3.4 : 3.0;
    const H = ground + (storeys - 1) * storeyH;
    const roofType = grand ? 'mansard' : pick(['mansard', 'gable', 'gable', 'mansard', 'flat'] as const);
    const shutters = r() < 0.6;
    const body = new Kit(scene);
    const lit = new Kit(scene);
    const dark = new Kit(scene);
    const wallC = Color3.FromHexString(wall);
    body.box(w, H, d, 0, H / 2, 0, wallC);
    body.box(w + 0.1, 0.7, d + 0.1, 0, 0.35, 0, wallC.scale(0.78));
    body.box(w + 0.45, 0.4, d + 0.45, 0, H + 0.2, 0, WHITE);
    for (let s = 1; s < storeys; s++) body.box(w + 0.16, 0.16, d + 0.16, 0, ground + (s - 1) * storeyH, 0, WHITE);
    // Quoins: white corner stones.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let y = 0.9; y < H - 0.4; y += 0.9) body.box(0.5, 0.42, 0.5, sx * (w / 2 - 0.2), y, sz * (d / 2 - 0.2), WHITE);

    const cols = Math.max(1, Math.floor((w - 0.6) / 2.0));
    const pitch = w / cols;
    const windowRow = (y: number, face: 1 | -1, extras: boolean, sideCount = 0) => {
      const n = sideCount || cols;
      const len = sideCount ? d : w;
      const step = len / n;
      for (let i = 0; i < n; i++) {
        const t = -len / 2 + step * (i + 0.5);
        const glassTarget = r() < 0.55 ? lit : dark;
        if (sideCount) {
          const x = face * (w / 2);
          body.box(0.12, 1.65, 1.15, x + face * 0.03, y, t, WHITE);
          glassTarget.box(0.06, 1.4, 0.9, x + face * 0.08, y, t, '#ffffff');
          continue;
        }
        const z = face * (d / 2);
        body.box(1.15, 1.65, 0.12, t, y, z + face * 0.03, WHITE);
        glassTarget.box(0.9, 1.4, 0.06, t, y, z + face * 0.08, '#ffffff');
        body.box(0.1, 1.4, 0.07, t, y, z + face * 0.1, WHITE); // mullion
        if (extras && shutters) for (const sx of [-1, 1]) body.box(0.42, 1.5, 0.06, t + sx * 0.8, y, z + face * 0.07, accent);
        if (extras && face === 1 && r() < 0.7) {
          body.box(1.1, 0.24, 0.32, t, y - 0.88, z + 0.18, '#7a5236');
          for (let k = 0; k < 4; k++) body.box(0.2, 0.2, 0.2, t - 0.4 + k * 0.27, y - 0.68, z + 0.18, pick(FLOWERS));
          for (let k = 0; k < 3; k++) body.box(0.24, 0.12, 0.24, t - 0.3 + k * 0.3, y - 0.74, z + 0.2, '#4f9a4f');
        }
      }
    };
    for (let s = 1; s < storeys; s++) {
      const y = ground + (s - 1) * storeyH + storeyH * 0.52;
      windowRow(y, 1, true);
      windowRow(y, -1, false);
      if (d > 5) {
        windowRow(y, 1, false, Math.max(1, Math.floor(d / 3.2)));
        windowRow(y, -1, false, Math.max(1, Math.floor(d / 3.2)));
      }
    }
    // Ground floor: a shop front with a door, big window and a striped awning.
    const fz = d / 2;
    const doorX = grand ? 0 : -w / 2 + 1.1;
    const doorW = grand ? 2.4 : 1.15;
    body.box(doorW + 0.35, (grand ? 3.4 : 2.5) + 0.2, 0.14, doorX, (grand ? 1.7 : 1.25) + 0.05, fz + 0.04, WHITE);
    body.box(doorW, grand ? 3.4 : 2.4, 0.1, doorX, grand ? 1.7 : 1.2, fz + 0.09, accent);
    body.box(0.1, 0.1, 0.12, doorX + doorW * 0.32, 1.15, fz + 0.16, '#d4af37');
    if (!grand) {
      const shopW = w - 2.6;
      if (shopW > 1.2) {
        const sx = doorX + 0.75 + shopW / 2 + 0.15;
        body.box(shopW + 0.3, 2.0, 0.12, sx, 1.75, fz + 0.04, WHITE);
        (r() < 0.75 ? lit : dark).box(shopW, 1.7, 0.06, sx, 1.75, fz + 0.09, '#ffffff');
      }
    } else {
      for (const sx of [-1, 1]) {
        body.box(1.6, 2.6, 0.12, sx * (w / 2 - 1.6), 2.0, fz + 0.04, WHITE);
        lit.box(1.3, 2.3, 0.06, sx * (w / 2 - 1.6), 2.0, fz + 0.09, '#ffffff');
        // Columns either side of the door.
        body.cyl(0.4, 0.5, ground - 0.2, sx * (doorW / 2 + 0.7), (ground - 0.2) / 2, fz + 0.45, WHITE, 12);
      }
      body.box(doorW + 2.6, 0.5, 1.0, 0, ground - 0.1, fz + 0.45, WHITE);
    }
    // Awning: alternating stripes.
    const stripes = Math.max(6, Math.round(w / 0.7));
    const aw = w * (grand ? 0.5 : 0.92);
    const awCol = pick(ACCENTS);
    for (let i = 0; i < stripes; i++) {
      const x = -aw / 2 + (aw / stripes) * (i + 0.5);
      body.box(aw / stripes, 0.06, 1.35, x, ground - 0.55, fz + 0.62, i % 2 ? WHITE : awCol, { rx: 0.38 });
      body.box(aw / stripes, 0.26, 0.04, x, ground - 0.95, fz + 1.25, i % 2 ? WHITE : awCol);
    }

    // Roof.
    const roofC = Color3.FromHexString(roofCol);
    if (roofType === 'mansard') {
      const rh = grand ? 3.0 : 2.3;
      const m = CreateCylinder('kit', { diameterTop: Math.SQRT2 * 0.62, diameterBottom: Math.SQRT2, height: 1, tessellation: 4 }, scene);
      m.rotation.y = Math.PI / 4;
      m.bakeCurrentTransformIntoVertices();
      m.scaling.set(w + 0.3, rh, d + 0.3);
      m.position.y = H + 0.4 + rh / 2;
      body.add(m, roofC);
      // Dormers.
      for (let i = 0; i < cols; i++) {
        const x = -w / 2 + pitch * (i + 0.5);
        body.box(0.95, 1.1, 0.9, x, H + 0.4 + rh * 0.45, d / 2 - 0.25, WHITE);
        (r() < 0.4 ? lit : dark).box(0.6, 0.7, 0.05, x, H + 0.4 + rh * 0.45, d / 2 + 0.22, '#ffffff');
        const cap = CreateCylinder('kit', { diameter: 1.25, height: 1.0, tessellation: 3 }, scene);
        cap.rotation.set(Math.PI / 2, 0, Math.PI / 2);
        cap.bakeCurrentTransformIntoVertices();
        cap.rotation.y = Math.PI / 2;
        cap.position.set(x, H + 0.4 + rh * 0.45 + 0.75, d / 2 - 0.25);
        body.add(cap, roofC.scale(0.85));
      }
      if (grand) {
        // A round clock on the roof crest.
        body.cyl(1.6, 1.6, 0.2, 0, H + 0.4 + rh + 0.9, d * 0.2, WHITE, 24, { rx: Math.PI / 2 });
        body.cyl(1.3, 1.3, 0.22, 0, H + 0.4 + rh + 0.9, d * 0.2 + 0.03, '#fdf6e3', 24, { rx: Math.PI / 2 });
        body.box(0.08, 0.5, 0.05, 0, H + 0.4 + rh + 1.08, d * 0.2 + 0.16, '#222');
        body.box(0.38, 0.07, 0.05, 0.16, H + 0.4 + rh + 0.9, d * 0.2 + 0.16, '#222');
        body.box(1.8, 1.4, 0.6, 0, H + 0.4 + rh + 0.4, d * 0.2 - 0.1, roofC);
      }
    } else if (roofType === 'gable') {
      const rise = Math.min(3.2, d * 0.42);
      const radius = (d / 2 + 0.35) / Math.cos(Math.PI / 6);
      const prism = CreateCylinder('kit', { diameter: radius * 2, height: w + 0.6, tessellation: 3 }, scene);
      prism.rotation.z = Math.PI / 2;
      prism.rotation.x = Math.PI / 2;
      prism.bakeCurrentTransformIntoVertices();
      // Squash to the wanted rise, sitting on the cornice.
      prism.scaling.y = rise / (radius * 1.5);
      prism.position.y = H + 0.4 + rise / 3;
      body.add(prism, roofC);
    } else {
      // Flat roof with a garden: parapet, planters and a striped umbrella.
      body.box(w + 0.3, 0.6, 0.2, 0, H + 0.7, d / 2, WHITE);
      body.box(w + 0.3, 0.6, 0.2, 0, H + 0.7, -d / 2, WHITE);
      body.box(0.2, 0.6, d + 0.3, w / 2, H + 0.7, 0, WHITE);
      body.box(0.2, 0.6, d + 0.3, -w / 2, H + 0.7, 0, WHITE);
      for (let i = 0; i < 4; i++) body.ball(1.0 + r() * 0.5, -w / 2 + 0.9 + r() * (w - 1.8), H + 1.0, -d / 2 + 0.9 + r() * (d - 1.8), pick(['#5fae5a', '#7cc46a', '#4f9a4f'] as Hex[]), 0.8, 1);
      body.cyl(0.05, 0.05, 2.0, w * 0.15, H + 1.4, 0, '#666', 6);
      body.cyl(0, 2.6, 0.7, w * 0.15, H + 2.5, 0, awCol, 8);
    }
    // Chimney.
    if (roofType !== 'flat') {
      const cx = (r() - 0.5) * (w - 2);
      body.box(0.65, 2.4, 0.65, cx, H + 1.6, -d * 0.2, '#b4593b');
      body.box(0.8, 0.18, 0.8, cx, H + 2.85, -d * 0.2, WHITE);
    }

    const a: Archetype = {
      body: hide(body.merge(`sb-house-${key}`, vc))!,
      lit: hide(lit.merge(`sb-lit-${key}`, glassLit)),
      dark: hide(dark.merge(`sb-dark-${key}`, glassDark)),
      height: H + 3,
    };
    archetypes.set(key, a);
    return a;
  };

  const treeArchetype = (variant: number, cypress: boolean): Archetype => {
    const key = `tree|${variant % 8}|${cypress}`;
    const cached = archetypes.get(key);
    if (cached) return cached;
    const r = createRandom(variant * 31 + 5);
    const k = new Kit(scene);
    if (cypress) {
      k.cyl(0.12, 0.16, 0.8, 0, 0.4, 0, '#6b4a33', 6);
      k.ball(0.9, 0, 2.0, 0, r() < 0.5 ? '#3f7d4f' : '#4d8a55', 3.0, 2);
    } else {
      const palettes: Hex[][] = [
        ['#7cc46a', '#8fd07a', '#6ab85e'],
        ['#5fae5a', '#74bd66', '#4f9a4f'],
        ['#f6b6c8', '#f9cddb', '#f2a2b8'],
        ['#9bd27a', '#b3dd8e', '#86c66a'],
        ['#f0a44a', '#f4bf6a', '#e88f3a'],
        ['#7cc46a', '#8fd07a', '#6ab85e'],
        ['#fbd3e0', '#f6b6c8', '#ffffff'],
        ['#5fae5a', '#74bd66', '#4f9a4f'],
      ];
      const pal = palettes[variant % palettes.length]!;
      k.cyl(0.1, 0.17, 0.55, 0, 0.27, 0, '#6b4a33', 7);
      k.cyl(0.03, 0.05, 0.25, 0.08, 0.5, 0, '#6b4a33', 5, { rz: -0.6 });
      k.ball(0.62, 0, 0.78, 0, pal[0]!, 0.9);
      k.ball(0.42, 0.22, 0.68, 0.1, pal[1]!, 0.9);
      k.ball(0.4, -0.2, 0.7, -0.08, pal[2]!, 0.9);
      k.ball(0.36, 0.02, 0.98, -0.06, pal[1]!, 0.9);
    }
    const body = hide(k.merge(`sb-${key}`, vc))!;
    const a: Archetype = { body, lit: null, dark: null, height: 1 };
    archetypes.set(key, a);
    return a;
  };

  const propMaster = (key: string, build: (k: Kit) => void) => {
    let m = masters.get(key);
    if (!m) {
      const k = new Kit(scene);
      build(k);
      m = hide(k.merge(`sb-${key}`, vc))!;
      masters.set(key, m);
    }
    return m;
  };
  const putProp = (m: Mesh, x: number, z: number, yaw: number, scale: number, shadows: ShadowGenerator) => {
    const inst = m.createInstance(`${m.name}-i`);
    inst.position.set(x, 0, z);
    inst.rotation.y = yaw;
    inst.scaling.setAll(scale);
    inst.freezeWorldMatrix();
    inst.isPickable = false;
    shadows.addShadowCaster(inst, false);
  };

  const cafe = (variant: number) =>
    propMaster(`cafe-${variant % 4}`, (k) => {
      const col = ACCENTS[variant % ACCENTS.length]!;
      k.cyl(0.9, 0.9, 0.05, 0, 0.75, 0, WHITE, 16);
      k.cyl(0.06, 0.06, 0.75, 0, 0.37, 0, '#333', 6);
      k.cyl(0.45, 0.45, 0.04, 0, 0.02, 0, '#333', 10);
      for (const s of [-1, 1]) {
        k.box(0.42, 0.05, 0.42, s * 0.75, 0.45, 0, '#333');
        k.box(0.42, 0.5, 0.05, s * 0.96, 0.7, 0, '#333', { rz: 0, ry: Math.PI / 2 });
        for (const [dx, dz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]] as const) k.box(0.04, 0.45, 0.04, s * 0.75 + dx, 0.22, dz, '#333');
      }
      k.cyl(0.05, 0.05, 2.3, 0, 1.15, 0, '#ddd', 6);
      // Striped umbrella: alternating segments.
      for (let i = 0; i < 8; i++) {
        const seg = CreateCylinder('kit', { diameterTop: 0, diameterBottom: 2.6, height: 0.55, tessellation: 8, arc: 1 / 8 }, scene);
        seg.rotation.y = (i / 8) * Math.PI * 2;
        seg.position.y = 2.45;
        k.add(seg, i % 2 ? WHITE : col);
      }
      k.cyl(0.1, 0.1, 0.12, 0.2, 0.81, 0.1, '#fff', 8);
      k.ball(0.14, -0.2, 0.86, -0.1, FLOWERS[variant % FLOWERS.length]!, 1, 1);
    });
  const planter = (variant: number) =>
    propMaster(`planter-${variant % 3}`, (k) => {
      k.box(1.2, 0.6, 0.6, 0, 0.3, 0, variant % 2 ? '#7a5236' : WHITE);
      for (let i = 0; i < 6; i++) k.ball(0.32, -0.42 + (i % 3) * 0.42, 0.7 + (i > 2 ? 0.08 : 0), i > 2 ? 0.12 : -0.12, i % 2 ? '#5fae5a' : FLOWERS[(i + variant) % FLOWERS.length]!, 1, 1);
    });
  const hedge = propMaster('hedge', (k) => {
    k.box(1, 1.5, 1.3, 0, 0.75, 0, '#4f9a4f');
    k.box(1, 0.2, 1.1, 0, 1.55, 0, '#5fae5a');
  });
  const topiary = propMaster('topiary', (k) => {
    k.cyl(0.9, 1.1, 0.8, 0, 0.4, 0, '#c8663f', 10);
    k.ball(1.8, 0, 1.8, 0, '#4f9a4f', 1, 2);
    k.ball(1.3, 0, 3.2, 0, '#5fae5a', 1, 2);
    k.ball(0.8, 0, 4.2, 0, '#6ab85e', 1, 2);
  });
  const pillar = propMaster('pillar', (k) => {
    k.box(1.6, 0.6, 1.6, 0, 0.3, 0, WHITE);
    k.cyl(0.8, 1.0, 6, 0, 3.6, 0, '#f3efe6', 16);
    k.box(1.4, 0.4, 1.4, 0, 6.8, 0, WHITE);
    k.ball(1.2, 0, 7.6, 0, '#d4af37', 1, 2);
  });

  const look: StorybookLook = {
    cameraBlockers,
    material: vc,
    animate(fn) {
      updaters.push(fn);
    },
    update(dt, time, night) {
      glassLit.emissiveColor = Color3.FromHexString('#ffcf86').scale(0.05 + 0.95 * night);
      glassLit.diffuseColor = Color3.FromHexString('#9ab9d6').scale(1 - 0.7 * night);
      bulbMat.emissiveColor = Color3.FromHexString('#ffd98a').scale(0.35 + 0.8 * night);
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
          const a = houseArchetype(w * 0.92, d * 0.92, p.variant, p.kind === 'inn');
          instance(a, p.x, p.z, p.yaw, 1, shadows);
          const blocker = CreateBox('sb-blocker', { width: w * 0.92, depth: d * 0.92, height: a.height }, scene);
          blocker.position.set(p.x, a.height / 2, p.z);
          blocker.rotation.y = p.yaw;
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
          const cypress = p.kind === 'pine' || p.kind === 'forest-pine';
          const a = treeArchetype(p.variant, cypress);
          instance(a, p.x, p.z, p.yaw, cypress ? h / 4.8 : h, shadows, !p.bulk);
          return true;
        }
        case 'market-stall':
          putProp(cafe(p.variant), p.x, p.z, p.yaw, 1, shadows);
          return true;
        case 'barrel':
        case 'crate':
          putProp(planter(p.variant), p.x, p.z, p.yaw, 1, shadows);
          return true;
        case 'wall': {
          const segs = Math.max(1, Math.round(w / 1));
          for (let i = 0; i < segs; i++) {
            const t = -w / 2 + (w / segs) * (i + 0.5);
            const inst = hedge.createInstance('hedge-i');
            inst.position.set(p.x + Math.cos(p.yaw) * t, 0, p.z - Math.sin(p.yaw) * t);
            inst.rotation.y = p.yaw;
            inst.scaling.x = (w / segs) * 1.02;
            inst.freezeWorldMatrix();
            inst.isPickable = false;
          }
          return true;
        }
        case 'wall-tower':
          putProp(topiary, p.x, p.z, 0, 1.3, shadows);
          return true;
        case 'tower':
          putProp(pillar, p.x, p.z, 0, 1, shadows);
          return true;
        case 'wall-gate':
          gateArch(scene, vc, p, shadows);
          return true;
        case 'windmill':
          updaters.push(carousel(scene, vc, glow, bulbMat, p.x, p.z, shadows));
          return true;
        case 'castle':
          updaters.push(ferrisWheel(scene, vc, glow, bulbMat, p.x, p.z));
          return true;
        case 'hill': {
          const width = p.fit.width ?? 60;
          const m = propMaster(`hill-${p.variant % 3}`, (k) => k.ball(1, 0, 0, 0, (['#86ad6a', '#7aa25e', '#92b874'] as Hex[])[p.variant % 3]!, 0.42, 4));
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

/** The main buildings, in the same style but grander. */
export function storybookBuilding(scene: Scene, look: StorybookLook, x: number, z: number, yaw: number, w: number, d: number, variant: number, shadows: ShadowGenerator): Mesh[] {
  const before = new Set(scene.meshes);
  look.place({ kind: 'inn', x, z, yaw, fit: { width: w / 0.92, depth: d / 0.92 }, variant } as Placement, shadows);
  return scene.meshes.filter((m) => !before.has(m) && m.getClassName() === 'InstancedMesh') as Mesh[];
}

// ------------------------------------------------------------ set pieces

/** The square's centrepiece: a three-tier fountain with leaping water. */
export function storybookFountain(scene: Scene, glow: GlowLayer, shadows: ShadowGenerator, look: StorybookLook) {
  const k = new Kit(scene);
  k.cyl(4.4, 4.6, 0.7, 0, 0.35, 0, '#efe9dc', 40);
  k.cyl(3.9, 3.9, 0.1, 0, 0.66, 0, '#7fc8e8', 40);
  k.cyl(0.9, 1.2, 1.6, 0, 1.3, 0, '#efe9dc', 16);
  k.cyl(2.6, 1.2, 0.45, 0, 2.2, 0, '#efe9dc', 32);
  k.cyl(2.3, 2.3, 0.06, 0, 2.4, 0, '#7fc8e8', 32);
  k.cyl(0.5, 0.7, 1.2, 0, 2.95, 0, '#efe9dc', 12);
  k.cyl(1.4, 0.6, 0.3, 0, 3.6, 0, '#efe9dc', 24);
  k.ball(0.55, 0, 4.0, 0, '#d4af37', 1, 2);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.ball(0.5, Math.cos(a) * 2.05, 0.95, Math.sin(a) * 2.05, FLOWERS[i % FLOWERS.length]!, 0.8, 1);
  }
  const m = k.merge('fountain', look.material)!;
  shadows.addShadowCaster(m, false);
  // Water: falling sheets from each tier and a jet on top.
  const water = new StandardMaterial('fountain-water', scene);
  water.diffuseColor = Color3.FromHexString('#bfe8ff');
  water.emissiveColor = Color3.FromHexString('#4f9ec4');
  water.alpha = 0.55;
  water.specularColor.setAll(0.9);
  const jet = CreateCylinder('fountain-jet', { diameterTop: 0.08, diameterBottom: 0.25, height: 1.6, tessellation: 10 }, scene);
  jet.position.y = 4.9;
  jet.material = water;
  const sheets = [
    { d: 2.5, y: 1.55, h: 1.7 },
    { d: 1.45, y: 3.05, h: 1.3 },
  ].map(({ d, y, h }) => {
    const s = CreateCylinder('fountain-sheet', { diameterTop: d, diameterBottom: d + 0.5, height: h, tessellation: 32, cap: 0 }, scene);
    s.position.y = y;
    s.material = water;
    return s;
  });
  for (const mesh of [jet, ...sheets]) mesh.isPickable = false;
  void glow;
  look.animate((_dt, time) => {
    jet.scaling.y = 1 + Math.sin(time * 3.1) * 0.12;
    jet.position.y = 4.1 + 0.8 * jet.scaling.y;
    water.emissiveColor.set(0.31, 0.62 + Math.sin(time * 2) * 0.04, 0.77);
  });
}

function gateArch(scene: Scene, mat: StandardMaterial, p: Placement, shadows: ShadowGenerator) {
  const k = new Kit(scene);
  const w = (p.fit.width ?? 9) * 0.8;
  for (const s of [-1, 1]) {
    k.box(1.0, 5.5, 1.0, s * w / 2, 2.75, 0, WHITE);
    k.ball(0.8, s * w / 2, 5.9, 0, '#d4af37', 1, 2);
  }
  const arc = CreateTorus('kit', { diameter: w, thickness: 0.35, tessellation: 40 }, scene);
  arc.rotation.x = Math.PI / 2;
  arc.scaling.y = 0.5;
  arc.position.y = 5.2;
  k.add(arc, '#2f4f4f');
  k.box(w * 0.6, 1.0, 0.15, 0, 6.6, 0, '#2f6f8f');
  for (let i = 0; i < 9; i++) k.ball(0.25, -w / 2 + (w / 8) * i, 5.2 + Math.sin((i / 8) * Math.PI) * w * 0.25, 0.2, FLOWERS[i % FLOWERS.length]!, 1, 1);
  const m = k.merge('gate-arch', mat)!;
  m.position.set(p.x, 0, p.z);
  m.rotation.y = p.yaw;
  shadows.addShadowCaster(m, false);
}

function carousel(scene: Scene, mat: StandardMaterial, glow: GlowLayer, bulbMat: StandardMaterial, x: number, z: number, shadows: ShadowGenerator) {
  const root = new TransformNode('carousel', scene);
  root.position.set(x, 0, z);
  const base = new Kit(scene);
  base.cyl(9.4, 9.6, 0.5, 0, 0.25, 0, '#f3efe6', 32);
  base.cyl(1.0, 1.0, 5.2, 0, 2.9, 0, '#d4af37', 16);
  const stripes = 16;
  for (let i = 0; i < stripes; i++) {
    const seg = CreateCylinder('kit', { diameterTop: 0, diameterBottom: 10.4, height: 2.6, tessellation: 16, arc: 1 / stripes }, scene);
    seg.rotation.y = (i / stripes) * Math.PI * 2;
    seg.position.y = 6.6;
    base.add(seg, i % 2 ? WHITE : '#d9534f');
  }
  base.cyl(10.4, 10.4, 0.7, 0, 5.15, 0, '#2f6f8f', 32);
  base.ball(0.9, 0, 8.1, 0, '#d4af37', 1, 2);
  const top = base.merge('carousel-top', mat)!;
  top.parent = root;
  shadows.addShadowCaster(top, false);
  // Horses on poles: they go round and bob up and down.
  const ride = new TransformNode('carousel-ride', scene);
  ride.parent = root;
  const horses: TransformNode[] = [];
  const colors: Hex[] = ['#ffffff', '#f9e2a6', '#c7d7f2', '#f6c9c0', '#e3cdf0', '#bfe3d0', '#ffffff', '#f7d3b0'];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const node = new TransformNode('horse', scene);
    node.parent = ride;
    node.position.set(Math.cos(a) * 3.4, 0, Math.sin(a) * 3.4);
    node.rotation.y = -a;
    const k = new Kit(scene);
    k.cyl(0.08, 0.08, 4.6, 0, 2.8, 0, '#d4af37', 6);
    const c = colors[i]!;
    k.box(0.45, 0.5, 1.2, 0, 1.6, 0, c);
    k.box(0.3, 0.6, 0.35, 0, 2.05, 0.55, c, { rx: -0.4 });
    k.box(0.28, 0.3, 0.45, 0, 2.3, 0.8, c);
    k.box(0.08, 0.5, 0.5, 0, 2.15, 0.45, '#8e5aa8', { rx: -0.4 });
    for (const [dx, dz] of [[-0.15, 0.45], [0.15, 0.45], [-0.15, -0.45], [0.15, -0.45]] as const) k.box(0.1, 0.65, 0.1, dx, 1.1, dz, c);
    k.box(0.5, 0.12, 0.45, 0, 1.9, -0.05, '#d9534f');
    const horse = k.merge('horse', mat)!;
    horse.parent = node;
    horses.push(node);
  }
  // A ring of bulbs under the canopy.
  const bulbs = new Kit(scene);
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    bulbs.ball(0.22, Math.cos(a) * 5.15, 4.8, Math.sin(a) * 5.15, '#ffffff', 1, 1);
  }
  const ring = bulbs.merge('carousel-bulbs', bulbMat)!;
  ring.parent = root;
  glow.addIncludedOnlyMesh(ring);
  return (_dt: number, time: number) => {
    ride.rotation.y = time * 0.35;
    horses.forEach((h, i) => {
      h.position.y = Math.sin(time * 1.6 + i * 1.3) * 0.35;
    });
  };
}

function ferrisWheel(scene: Scene, mat: StandardMaterial, glow: GlowLayer, bulbMat: StandardMaterial, x: number, z: number) {
  const R = 18;
  const root = new TransformNode('ferris', scene);
  root.position.set(x, 0, z);
  const frame = new Kit(scene);
  for (const s of [-1, 1]) {
    frame.box(1.0, R + 4, 1.0, -R * 0.45, (R + 4) / 2, s * 2.2, WHITE, { rz: -0.42 });
    frame.box(1.0, R + 4, 1.0, R * 0.45, (R + 4) / 2, s * 2.2, WHITE, { rz: 0.42 });
  }
  frame.box(16, 1.2, 9, 0, 0.6, 0, '#f3efe6');
  const stand = frame.merge('ferris-stand', mat)!;
  stand.parent = root;
  const hub = new TransformNode('ferris-hub', scene);
  hub.parent = root;
  hub.position.y = R + 3;
  const wheel = new Kit(scene);
  for (const s of [-1, 1]) {
    const rim = CreateTorus('kit', { diameter: R * 2, thickness: 0.45, tessellation: 64 }, scene);
    rim.rotation.x = Math.PI / 2;
    rim.position.z = s * 1.6;
    wheel.add(rim, WHITE);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      wheel.box(0.18, R, 0.18, Math.cos(a) * R / 2, Math.sin(a) * R / 2, s * 1.6, '#e8e2d6', { rz: a - Math.PI / 2 });
    }
  }
  wheel.cyl(1.6, 1.6, 4.0, 0, 0, 0, '#d4af37', 16, { rx: Math.PI / 2 });
  const spokes = wheel.merge('ferris-wheel', mat)!;
  spokes.parent = hub;
  const lights = new Kit(scene);
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    for (const s of [-1, 1]) lights.ball(0.6, Math.cos(a) * R, Math.sin(a) * R, s * 1.9, '#ffffff', 1, 1);
  }
  const bulbs = lights.merge('ferris-bulbs', bulbMat)!;
  bulbs.parent = hub;
  glow.addIncludedOnlyMesh(bulbs);
  const cabins: TransformNode[] = [];
  for (let i = 0; i < 16; i++) {
    const node = new TransformNode('cabin', scene);
    node.parent = hub;
    const a = (i / 16) * Math.PI * 2;
    node.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
    const k = new Kit(scene);
    const c = ACCENTS[i % ACCENTS.length]!;
    k.box(0.1, 1.2, 0.1, 0, -0.6, 0, '#666');
    k.box(1.9, 1.5, 1.6, 0, -1.9, 0, c);
    k.box(2.1, 0.25, 1.8, 0, -1.05, 0, WHITE);
    k.box(1.6, 0.6, 1.65, 0, -1.6, 0, '#cfe3f0');
    const cabin = k.merge('cabin', mat)!;
    cabin.parent = node;
    cabins.push(node);
  }
  return (_dt: number, time: number) => {
    hub.rotation.z = time * 0.05;
    for (const c of cabins) c.rotation.z = -hub.rotation.z;
  };
}
