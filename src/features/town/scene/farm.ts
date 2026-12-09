import {
  CreateBox,
  CreateCapsule,
  CreateCylinder,
  CreateSphere,
  CreateTorus,
  DynamicTexture,
  Mesh,
  type Scene,
  type ShadowGenerator,
  StandardMaterial,
  Texture,
} from '@/engine/babylon';
import { color3 } from '@/utils/color';
import { createRandom } from '@/utils/random';
import type { Placement } from '../townPlan';

/**
 * Built-in low-poly farm props (carts, hay bales, haystacks, troughs) for
 * worlds that list them in `proceduralProps`. Each kind is built once and
 * placed as GPU instances, in the same chunky style as the KayKit models.
 */
export type FarmKind = 'cart' | 'hay' | 'haystack' | 'trough';

export function createFarmProps(scene: Scene, shadows: ShadowGenerator) {
  const wood = woodMaterial(scene, 'farm-wood', '#8a5a34', '#5e3b20');
  const darkWood = woodMaterial(scene, 'farm-wood-dark', '#5e3e26', '#3c2716');
  const straw = strawMaterial(scene);
  const iron = flat(scene, 'farm-iron', '#3b3836');
  const sackMat = flat(scene, 'farm-sack', '#c9b48a');
  const water = flat(scene, 'farm-water', '#4a7f9c');
  water.specularColor.set(0.4, 0.4, 0.4);

  const masters = new Map<string, Mesh>();
  const master = (key: string, build: () => Mesh) => {
    let m = masters.get(key);
    if (!m) {
      m = build();
      m.isVisible = false;
      m.isPickable = false;
      m.receiveShadows = true;
      shadows.addShadowCaster(m, false);
      masters.set(key, m);
    }
    return m;
  };

  const merge = (name: string, parts: Mesh[]) => {
    const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, true);
    if (!merged) throw new Error(`could not build ${name}`);
    merged.name = name;
    return merged;
  };

  /** Cart facing local +z (shafts forward). load: 0 empty, 1 hay, 2 sacks. */
  const buildCart = (load: number) => {
    const parts: Mesh[] = [];
    const part = <T extends Mesh>(m: T, material: StandardMaterial) => {
      m.material = material;
      parts.push(m);
      return m;
    };
    const bed = part(CreateBox('cart-bed', { width: 1.5, height: 0.12, depth: 2.4 }, scene), wood);
    bed.position.y = 0.78;
    for (const side of [-1, 1]) {
      const rail = part(CreateBox('cart-side', { width: 0.08, height: 0.42, depth: 2.4 }, scene), darkWood);
      rail.position.set(side * 0.73, 1.03, 0);
    }
    for (const end of [-1, 1]) {
      const board = part(CreateBox('cart-end', { width: 1.5, height: 0.42, depth: 0.08 }, scene), darkWood);
      board.position.set(0, 1.03, end * 1.17);
    }
    const axle = part(CreateCylinder('cart-axle', { diameter: 0.1, height: 1.9, tessellation: 6 }, scene), iron);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, 0.55, -0.2);
    for (const side of [-1, 1]) {
      const rim = part(CreateTorus('cart-rim', { diameter: 1.0, thickness: 0.1, tessellation: 14 }, scene), darkWood);
      rim.rotation.z = Math.PI / 2;
      rim.position.set(side * 0.88, 0.55, -0.2);
      const hub = part(CreateCylinder('cart-hub', { diameter: 0.2, height: 0.16, tessellation: 8 }, scene), iron);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(side * 0.88, 0.55, -0.2);
      for (let k = 0; k < 4; k++) {
        const spoke = part(CreateBox('cart-spoke', { width: 0.05, height: 0.92, depth: 0.06 }, scene), wood);
        spoke.rotation.x = (k * Math.PI) / 4;
        spoke.position.set(side * 0.88, 0.55, -0.2);
      }
    }
    for (const side of [-1, 1]) {
      const shaft = part(CreateBox('cart-shaft', { width: 0.08, height: 0.08, depth: 1.9 }, scene), wood);
      shaft.position.set(side * 0.45, 0.5, 2.0);
      shaft.rotation.x = 0.28;
    }
    if (load === 1) {
      const hay = part(CreateSphere('cart-hay', { diameter: 1, segments: 8 }, scene), straw);
      hay.scaling.set(1.35, 0.75, 2.25);
      hay.position.y = 1.2;
    } else if (load === 2) {
      [[-0.35, -0.6], [0.35, -0.5], [-0.3, 0.3], [0.32, 0.45], [0, -0.05]].forEach(([x, z], i) => {
        const sack = part(CreateCapsule('cart-sack', { height: 0.75, radius: 0.24, tessellation: 8, subdivisions: 1 }, scene), sackMat);
        sack.rotation.z = Math.PI / 2;
        sack.rotation.y = 0.3 * i;
        sack.position.set(x!, i === 4 ? 1.35 : 1.08, z!);
      });
    }
    return merge(`cart-${load}`, parts);
  };

  const buildHayBale = () => {
    const bale = CreateCylinder('hay-bale', { diameter: 1.3, height: 1.15, tessellation: 14 }, scene);
    bale.material = straw;
    bale.rotation.z = Math.PI / 2;
    bale.position.y = 0.65;
    bale.bakeCurrentTransformIntoVertices();
    return bale;
  };

  const buildHaystack = () => {
    const base = CreateCylinder('haystack-base', { diameterTop: 3.3, diameterBottom: 3.0, height: 1.5, tessellation: 10 }, scene);
    base.position.y = 0.75;
    base.material = straw;
    const top = CreateCylinder('haystack-top', { diameterTop: 0.3, diameterBottom: 3.5, height: 2.1, tessellation: 10 }, scene);
    top.position.y = 2.5;
    top.rotation.y = 0.3;
    top.material = straw;
    const pole = CreateCylinder('haystack-pole', { diameter: 0.08, height: 1, tessellation: 5 }, scene);
    pole.position.y = 3.8;
    pole.material = darkWood;
    return merge('haystack', [base, top, pole]);
  };

  const buildTrough = () => {
    const box = CreateBox('trough', { width: 1, height: 0.6, depth: 2.6 }, scene);
    box.position.y = 0.3;
    box.material = wood;
    const w = CreateBox('trough-water', { width: 0.8, height: 0.05, depth: 2.4 }, scene);
    w.position.y = 0.58;
    w.material = water;
    return merge('trough', [box, w]);
  };

  return {
    place(p: Placement & { kind: FarmKind }) {
      const key = p.kind === 'cart' ? `cart-${p.variant % 3}` : p.kind;
      const m = master(key, () =>
        p.kind === 'cart' ? buildCart(p.variant % 3) : p.kind === 'hay' ? buildHayBale() : p.kind === 'haystack' ? buildHaystack() : buildTrough(),
      );
      const inst = m.createInstance(`${key}-${p.x.toFixed(1)}-${p.z.toFixed(1)}`);
      inst.position.set(p.x, 0, p.z);
      inst.rotation.y = p.yaw;
      // Haystacks and bales vary a little in size.
      if (p.kind === 'haystack') inst.scaling.setAll((p.fit.height ?? 3.4) / 3.9);
      if (p.kind === 'hay') inst.scaling.setAll((p.fit.height ?? 1.3) / 1.3);
      inst.freezeWorldMatrix();
      return inst;
    },
  };
}

function flat(scene: Scene, name: string, hex: `#${string}`) {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = color3(hex);
  m.specularColor.set(0.03, 0.03, 0.03);
  return m;
}

function woodMaterial(scene: Scene, name: string, light: string, dark: string) {
  const tex = new DynamicTexture(`${name}-tex`, { width: 128, height: 128 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const random = createRandom(name.length * 31);
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 128, 128);
  // Planks with grain lines.
  for (let x = 0; x < 128; x += 32) {
    ctx.fillStyle = dark;
    ctx.fillRect(x, 0, 2, 128);
    for (let i = 0; i < 6; i++) {
      ctx.globalAlpha = 0.25 + random() * 0.2;
      ctx.fillRect(x + 4 + random() * 24, 0, 1, 128);
    }
    ctx.globalAlpha = 1;
  }
  tex.update();
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  const m = new StandardMaterial(name, scene);
  m.diffuseTexture = tex;
  m.specularColor.set(0.04, 0.04, 0.04);
  return m;
}

function strawMaterial(scene: Scene) {
  const tex = new DynamicTexture('straw-tex', { width: 256, height: 256 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const random = createRandom(99);
  ctx.fillStyle = '#c9a54e';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const light = random() < 0.5;
    ctx.strokeStyle = light ? '#ecd38a' : '#8f6f2a';
    ctx.globalAlpha = 0.35 + random() * 0.4;
    ctx.lineWidth = 1 + random();
    const x = random() * 256;
    const y = random() * 256;
    const a = (random() - 0.5) * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.sin(a) * 18, y + Math.cos(a) * 18);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  tex.update();
  const m = new StandardMaterial('straw', scene);
  m.diffuseTexture = tex;
  m.specularColor.set(0.02, 0.02, 0.02);
  return m;
}
