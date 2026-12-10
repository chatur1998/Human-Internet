import {
  CreateDisc,
  CreateGround,
  CreateTorus,
  DynamicTexture,
  type Mesh,
  type Scene,
  StandardMaterial,
  Texture,
  VertexBuffer,
} from '@/engine/babylon';
import type { WorldConfig } from '@/types/world';
import { color3 } from '@/utils/color';
import { createRandom } from '@/utils/random';
import { mixHex } from '@/engine/environment/dayCycle';
import { TOWN_LAYOUT } from '../townLayout';
import type { Field, Street } from '../townPlan';

/**
 * Ground, streets and the square, with procedurally painted textures
 * (no image downloads): mottled grass, and cobblestones tinted from the
 * world's path/plaza colours.
 */
export function buildGround(
  scene: Scene,
  world: WorldConfig,
  streets: readonly Street[],
  fields: readonly Field[],
): Mesh[] {
  const env = world.environment;
  const receivers: Mesh[] = [];

  // Grass
  const grassTex = paintGrass(scene, env.groundColor);
  const grassMat = new StandardMaterial('ground', scene);
  grassMat.diffuseTexture = grassTex;
  grassMat.specularColor.set(0, 0, 0);
  const ground = CreateGround('ground', { width: 900, height: 900 }, scene);
  tileUVs(ground, 900 / 14, 900 / 14);
  ground.material = grassMat;
  ground.receiveShadows = true;
  ground.isPickable = false;
  receivers.push(ground);

  // Streets
  const paving = world.laneSurface === 'paving';
  const cobble = paving ? paintPaving(scene, 'street-paving', env.pathColor) : paintCobbles(scene, 'street-cobbles', env.pathColor);
  const streetMat = new StandardMaterial('street', scene);
  streetMat.diffuseTexture = cobble;
  streetMat.specularColor.set(0.03, 0.03, 0.03);
  streetMat.zOffset = -1;
  // Strips overlap where streets cross. Coplanar overlaps would flicker
  // (z-fighting), so the strips don't write depth: wherever two overlap, the
  // one drawn later simply wins, the same way every frame. Lanes are drawn
  // first, main streets over them, the square over both.
  streetMat.disableDepthWrite = true;
  // Outer lanes: cobbles too, or packed earth for older-feeling worlds.
  let laneMat = streetMat;
  if (world.laneSurface === 'dirt') {
    laneMat = new StandardMaterial('lane', scene);
    laneMat.diffuseTexture = paintDirt(scene, 'lane-dirt', mixHex(env.pathColor, '#7a5a3a', 0.45), false);
    laneMat.specularColor.set(0, 0, 0);
    laneMat.zOffset = -1;
    laneMat.disableDepthWrite = true;
  }
  const ordered = [...streets.filter((s) => s.surface !== 'main'), ...streets.filter((s) => s.surface === 'main')];
  for (const street of ordered) {
    const material = street.surface === 'main' ? streetMat : laneMat;
    for (let i = 0; i < street.points.length - 1; i++) {
      const [ax, az] = street.points[i]!;
      const [bx, bz] = street.points[i + 1]!;
      const length = Math.hypot(bx - ax, bz - az);
      const strip = CreateGround(`street-${street.id}-${i}`, { width: street.width, height: length + street.width * 0.5 }, scene);
      tileUVs(strip, street.width / 3, (length + street.width * 0.5) / 3);
      strip.position.set((ax + bx) / 2, 0.02, (az + bz) / 2);
      strip.rotation.y = Math.atan2(bx - ax, bz - az);
      strip.material = material;
      strip.receiveShadows = true;
      strip.isPickable = false;
      strip.freezeWorldMatrix();
      receivers.push(strip);
    }
  }

  // Ploughed fields: furrows run along each field's local z (the crop rows).
  if (fields.length > 0) {
    const soil = new StandardMaterial('field-soil', scene);
    soil.diffuseTexture = paintDirt(scene, 'field-furrows', '#6b4a2e', true);
    soil.specularColor.set(0, 0, 0);
    soil.zOffset = -1;
    fields.forEach((f, i) => {
      const plot = CreateGround(`field-${i}`, { width: f.width, height: f.depth }, scene);
      tileUVs(plot, f.width / 0.9 / 4, f.depth / 4);
      plot.position.set(f.x, 0.025, f.z);
      plot.rotation.y = f.yaw;
      plot.material = soil;
      plot.receiveShadows = true;
      plot.isPickable = false;
      receivers.push(plot);
    });
  }

  // Square: cobbled disc with a stone kerb.
  const plazaTex = paving ? paintPaving(scene, 'plaza-paving', env.plazaColor) : paintCobbles(scene, 'plaza-cobbles', env.plazaColor, 1.15);
  const plazaMat = new StandardMaterial('plaza', scene);
  plazaMat.diffuseTexture = plazaTex;
  plazaMat.specularColor.set(0.03, 0.03, 0.03);
  plazaMat.zOffset = -2;
  const R = TOWN_LAYOUT.plazaRadius;
  const plaza = CreateDisc('plaza', { radius: R, tessellation: 72 }, scene);
  plaza.rotation.x = Math.PI / 2;
  plaza.position.y = 0.035;
  // Disc UVs span 0..1 across the diameter; tile them.
  scaleUVs(plaza, (R * 2) / 3);
  plaza.material = plazaMat;
  plaza.receiveShadows = true;
  plaza.isPickable = false;
  receivers.push(plaza);

  const kerbMat = new StandardMaterial('kerb', scene);
  kerbMat.diffuseColor = color3(mixHex(env.plazaColor, '#3a3430', 0.45));
  kerbMat.specularColor.set(0.02, 0.02, 0.02);
  const kerb = CreateTorus('plaza-kerb', { diameter: R * 2, thickness: 0.5, tessellation: 96 }, scene);
  kerb.scaling.y = 0.25;
  kerb.position.y = 0.04;
  kerb.material = kerbMat;
  kerb.receiveShadows = true;
  kerb.isPickable = false;
  receivers.push(kerb);

  for (const m of receivers) m.freezeWorldMatrix();
  return receivers;
}

function tileUVs(mesh: Mesh, u: number, v: number): void {
  const uvs = mesh.getVerticesData(VertexBuffer.UVKind);
  if (!uvs) return;
  for (let i = 0; i < uvs.length; i += 2) {
    uvs[i] = uvs[i]! * u;
    uvs[i + 1] = uvs[i + 1]! * v;
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvs);
}

function scaleUVs(mesh: Mesh, k: number): void {
  tileUVs(mesh, k, k);
}

function paintGrass(scene: Scene, base: `#${string}`): DynamicTexture {
  const size = 512;
  const tex = new DynamicTexture('grass-tex', { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const random = createRandom(7);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  // Soft blotches of lighter and darker green, drawn wrapped so the tile repeats seamlessly.
  const blot = (x: number, y: number, r: number, color: string, alpha: number) => {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = alpha;
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  };
  for (let i = 0; i < 70; i++) {
    const light = random() < 0.5;
    blot(random() * size, random() * size, 30 + random() * 90, light ? mixHex(base, '#c9d66a', 0.35) : mixHex(base, '#1f3312', 0.35), 0.5);
  }
  // Fine speckle for texture at walking distance.
  ctx.globalAlpha = 0.35;
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = random() < 0.5 ? mixHex(base, '#dfe89a', 0.3 + random() * 0.3) : mixHex(base, '#18260d', 0.3 + random() * 0.3);
    ctx.fillRect(random() * size, random() * size, 1 + random() * 2, 2 + random() * 3);
  }
  ctx.globalAlpha = 1;
  tex.update();
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 8;
  return tex;
}

/** Irregular rounded stones in rows, with darker grout and per-stone tint. */
function paintCobbles(scene: Scene, name: string, base: `#${string}`, stoneScale = 1): DynamicTexture {
  const size = 512;
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const random = createRandom(name.length * 101);
  ctx.fillStyle = mixHex(base, '#2a2420', 0.55);
  ctx.fillRect(0, 0, size, size);
  const rows = Math.round(8 / stoneScale);
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = Math.round(7 / stoneScale);
    const colW = size / cols;
    const shift = (r % 2) * colW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const cx = c * colW + shift + colW / 2 + (random() - 0.5) * colW * 0.15;
      const cy = r * rowH + rowH / 2 + (random() - 0.5) * rowH * 0.12;
      const w = colW * (0.4 + random() * 0.07);
      const h = rowH * (0.4 + random() * 0.06);
      const tint = (random() - 0.5) * 0.5;
      const stone = tint > 0 ? mixHex(base, '#f1e6d2', tint) : mixHex(base, '#4b4038', -tint);
      for (const ox of [-size, 0, size]) {
        const g = ctx.createRadialGradient(cx + ox - w * 0.25, cy - h * 0.3, 1, cx + ox, cy, Math.max(w, h));
        g.addColorStop(0, mixHex(stone, '#ffffff', 0.18));
        g.addColorStop(1, mixHex(stone, '#000000', 0.18));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx + ox, cy, w, h, (random() - 0.5) * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  tex.update();
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 8;
  return tex;
}

/** Large pale slabs in a running bond with fine seams and the odd inlaid tile: smooth, modern paving. */
function paintPaving(scene: Scene, name: string, base: `#${string}`): DynamicTexture {
  const size = 512;
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const random = createRandom(name.length * 61);
  ctx.fillStyle = mixHex(base, '#8a8f96', 0.35);
  ctx.fillRect(0, 0, size, size);
  const rows = 4;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 2;
    const colW = size / cols;
    const shift = (r % 2) * colW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + shift;
      const tint = (random() - 0.5) * 0.12;
      ctx.fillStyle = tint > 0 ? mixHex(base, '#ffffff', tint) : mixHex(base, '#9aa0a8', -tint);
      if (random() < 0.025) ctx.fillStyle = mixHex(base, '#7fd6c8', 0.25);
      ctx.fillRect(x + 3, r * rowH + 3, colW - 6, rowH - 6);
    }
  }
  // Faint stone grain.
  ctx.globalAlpha = 0.08;
  for (let i = 0; i < 3000; i++) {
    ctx.fillStyle = random() < 0.5 ? '#ffffff' : '#6a6f78';
    ctx.fillRect(random() * size, random() * size, 1 + random() * 2, 1 + random() * 2);
  }
  ctx.globalAlpha = 1;
  tex.update();
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 8;
  return tex;
}

/** Packed earth (lanes) or ploughed furrows (fields: four furrows per tile, along v). */
function paintDirt(scene: Scene, name: string, base: `#${string}`, furrows: boolean): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const random = createRandom(name.length * 17);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  if (furrows) {
    for (let i = 0; i < 4; i++) {
      const x = (i + 0.5) * (size / 4);
      const g = ctx.createLinearGradient(x - size / 8, 0, x + size / 8, 0);
      g.addColorStop(0, mixHex(base, '#2a1c10', 0.5));
      g.addColorStop(0.5, mixHex(base, '#c09a6a', 0.25));
      g.addColorStop(1, mixHex(base, '#2a1c10', 0.5));
      ctx.fillStyle = g;
      ctx.fillRect(x - size / 8, 0, size / 4, size);
    }
  }
  // Grit, pebbles and wheel ruts.
  for (let i = 0; i < 2600; i++) {
    ctx.globalAlpha = 0.25 + random() * 0.35;
    ctx.fillStyle = random() < 0.5 ? mixHex(base, '#e2c79a', 0.35) : mixHex(base, '#1e140b', 0.45);
    const r = random() < 0.04 ? 2 + random() * 2 : 0.6 + random();
    ctx.beginPath();
    ctx.arc(random() * size, random() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!furrows) {
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = '#2a1c10';
    ctx.fillRect(size * 0.22, 0, size * 0.08, size);
    ctx.fillRect(size * 0.7, 0, size * 0.08, size);
  }
  ctx.globalAlpha = 1;
  tex.update();
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 8;
  return tex;
}
