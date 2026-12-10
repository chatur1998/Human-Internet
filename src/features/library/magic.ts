import {
  Color3,
  CreateBox,
  CreateCylinder,
  CreateSphere,
  CreateTorus,
  type GlowLayer,
  Matrix,
  Quaternion,
  type Scene,
  type StandardMaterial,
  TransformNode,
  Vector3,
} from '@/engine/babylon';
import { createRandom } from '@/utils/random';
import { material } from './textures';

/**
 * The enchantments: candles that float and bob over the stacks, books that
 * flap slowly around the hall, motes of dust glittering in the light, and a
 * brass orrery turning above the great tome. All cheap: thin instances or a
 * handful of meshes, animated on the CPU each frame.
 */
export interface Magic {
  update(dt: number, time: number): void;
}

interface Region {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export function floatingCandles(scene: Scene, glow: GlowLayer, region: Region, count: number): Magic {
  const random = createRandom(77);
  const wax = material(scene, 'float-wax', null, { tint: '#f3e6c6', emissive: '#4a3418' });
  const flameMat = material(scene, 'float-flame', null, { tint: '#000000', emissive: '#ffc066' });
  flameMat.disableLighting = true;

  const body = CreateCylinder('float-candle', { diameter: 0.09, height: 0.32, tessellation: 7 }, scene);
  body.material = wax;
  body.isPickable = false;
  const flame = CreateSphere('float-flame', { diameter: 0.08, segments: 6 }, scene);
  flame.scaling.set(1, 1.9, 1);
  flame.bakeCurrentTransformIntoVertices();
  flame.material = flameMat;
  flame.isPickable = false;
  glow.addIncludedOnlyMesh(flame);

  const candles = Array.from({ length: count }, () => ({
    x: region.minX + random() * (region.maxX - region.minX),
    y: region.minY + random() * (region.maxY - region.minY),
    z: region.minZ + random() * (region.maxZ - region.minZ),
    phase: random() * Math.PI * 2,
    speed: 0.5 + random() * 0.6,
    scale: 0.8 + random() * 0.5,
  }));
  const bodies = new Float32Array(count * 16);
  const flames = new Float32Array(count * 16);
  const m = new Matrix();
  const q = Quaternion.Identity();
  const sc = new Vector3();
  const pos = new Vector3();

  const write = (time: number) => {
    candles.forEach((c, i) => {
      const bob = Math.sin(time * c.speed + c.phase) * 0.18;
      sc.setAll(c.scale);
      pos.set(c.x, c.y + bob, c.z);
      Matrix.ComposeToRef(sc, q, pos, m);
      m.copyToArray(bodies, i * 16);
      const flick = 1 + Math.sin(time * 11 + c.phase * 3) * 0.12;
      sc.set(c.scale * flick, c.scale * flick, c.scale * flick);
      pos.set(c.x, c.y + bob + 0.21 * c.scale, c.z);
      Matrix.ComposeToRef(sc, q, pos, m);
      m.copyToArray(flames, i * 16);
    });
  };
  write(0);
  body.thinInstanceSetBuffer('matrix', bodies, 16, false);
  flame.thinInstanceSetBuffer('matrix', flames, 16, false);
  body.thinInstanceRefreshBoundingInfo(false);
  flame.thinInstanceRefreshBoundingInfo(false);
  body.alwaysSelectAsActiveMesh = true;
  flame.alwaysSelectAsActiveMesh = true;

  return {
    update(_dt, time) {
      write(time);
      body.thinInstanceBufferUpdated('matrix');
      flame.thinInstanceBufferUpdated('matrix');
    },
  };
}

/** Motes of dust drifting and twinkling. */
export function dustMotes(scene: Scene, glow: GlowLayer, region: Region, count: number): Magic {
  const random = createRandom(31);
  const mat = material(scene, 'dust', null, { tint: '#000000', emissive: '#ffe2a6' });
  mat.disableLighting = true;
  const mote = CreateSphere('dust', { diameter: 0.035, segments: 3 }, scene);
  mote.material = mat;
  mote.isPickable = false;
  glow.addIncludedOnlyMesh(mote);
  const motes = Array.from({ length: count }, () => ({
    x: region.minX + random() * (region.maxX - region.minX),
    y: region.minY + random() * (region.maxY - region.minY),
    z: region.minZ + random() * (region.maxZ - region.minZ),
    p: random() * 100,
  }));
  const buf = new Float32Array(count * 16);
  const m = new Matrix();
  const write = (time: number) => {
    motes.forEach((d, i) => {
      const twinkle = 0.6 + 0.4 * Math.sin(time * 2 + d.p);
      const y = region.minY + ((d.y - region.minY + time * 0.08) % (region.maxY - region.minY));
      Matrix.ScalingToRef(twinkle, twinkle, twinkle, m);
      m.setTranslationFromFloats(d.x + Math.sin(time * 0.3 + d.p) * 0.6, y, d.z + Math.cos(time * 0.25 + d.p) * 0.6);
      m.copyToArray(buf, i * 16);
    });
  };
  write(0);
  mote.thinInstanceSetBuffer('matrix', buf, 16, false);
  mote.alwaysSelectAsActiveMesh = true;
  return {
    update(_dt, time) {
      write(time);
      mote.thinInstanceBufferUpdated('matrix');
    },
  };
}

/** Books that have taken flight: they flap their covers and wheel around the hall. */
export function flyingBooks(scene: Scene, leathers: readonly StandardMaterial[], pageMat: StandardMaterial, centre: Vector3, count: number): Magic {
  const random = createRandom(9);
  const books = Array.from({ length: count }, (_, i) => {
    const root = new TransformNode(`flying-book-${i}`, scene);
    const leather = leathers[i % leathers.length]!;
    const size = 0.35 + random() * 0.2;
    const pages = CreateBox('fb-pages', { width: size * 0.12, height: size * 0.9, depth: size * 0.7 }, scene);
    pages.material = pageMat;
    pages.parent = root;
    const covers = [-1, 1].map((side) => {
      const hinge = new TransformNode('fb-hinge', scene);
      hinge.parent = root;
      const cover = CreateBox('fb-cover', { width: 0.02, height: size, depth: size * 0.75 }, scene);
      cover.material = leather;
      cover.parent = hinge;
      cover.position.z = (side * size * 0.75) / 2;
      return { hinge, side };
    });
    for (const m of root.getChildMeshes()) m.isPickable = false;
    return {
      root,
      covers,
      radius: 3.5 + random() * 6,
      height: centre.y + (random() - 0.5) * 5,
      speed: (0.12 + random() * 0.12) * (random() < 0.5 ? 1 : -1),
      phase: random() * Math.PI * 2,
      flap: 2.5 + random() * 1.5,
      wobble: random() * 10,
    };
  });
  return {
    update(_dt, time) {
      for (const b of books) {
        const a = b.phase + time * b.speed;
        const x = centre.x + Math.cos(a) * b.radius;
        const z = centre.z + Math.sin(a) * b.radius * 1.6;
        const y = b.height + Math.sin(time * 0.7 + b.wobble) * 0.6;
        b.root.position.set(x, y, z);
        // Face along the flight path; spine leads.
        b.root.rotation.y = -a + (b.speed > 0 ? 0 : Math.PI);
        b.root.rotation.z = Math.sin(time * 0.9 + b.wobble) * 0.15;
        const open = 0.5 + 0.45 * Math.sin(time * b.flap + b.wobble);
        for (const c of b.covers) c.hinge.rotation.y = c.side * open;
      }
    },
  };
}

/** A brass orrery: a glowing sun, tilted rings and orbiting worlds. */
export function orrery(scene: Scene, glow: GlowLayer, centre: Vector3): Magic {
  const brass = material(scene, 'orrery-brass', null, { tint: '#b8873a', specular: 0.6 });
  const sunMat = material(scene, 'orrery-sun', null, { tint: '#000000', emissive: '#ffc35a' });
  sunMat.disableLighting = true;
  const root = new TransformNode('orrery', scene);
  root.position.copyFrom(centre);
  const sun = CreateSphere('orrery-sun', { diameter: 0.7, segments: 16 }, scene);
  sun.material = sunMat;
  sun.parent = root;
  glow.addIncludedOnlyMesh(sun);
  const planetColors = ['#4f7bd8', '#c9553a', '#6fbf73', '#d9c27a'];
  const rings = planetColors.map((hex, i) => {
    const pivot = new TransformNode(`orrery-ring-${i}`, scene);
    pivot.parent = root;
    pivot.rotation.x = 0.3 + i * 0.35;
    pivot.rotation.z = i * 0.6;
    const radius = 1.0 + i * 0.55;
    const ring = CreateTorus('orrery-ring', { diameter: radius * 2, thickness: 0.035, tessellation: 48 }, scene);
    ring.material = brass;
    ring.parent = pivot;
    const arm = new TransformNode('orrery-arm', scene);
    arm.parent = pivot;
    const planet = CreateSphere('orrery-planet', { diameter: 0.16 + i * 0.05, segments: 10 }, scene);
    const pm = material(scene, `orrery-planet-${i}`, null, { tint: hex as `#${string}`, emissive: hex as `#${string}` });
    pm.emissiveColor = Color3.FromHexString(hex).scale(0.35);
    planet.material = pm;
    planet.parent = arm;
    planet.position.x = radius;
    return { pivot, arm, speed: 0.6 / (i + 1) };
  });
  const stem = CreateCylinder('orrery-stem', { diameter: 0.05, height: 1.4, tessellation: 6 }, scene);
  stem.material = brass;
  stem.parent = root;
  stem.position.y = -1.0;
  for (const m of root.getChildMeshes()) m.isPickable = false;
  return {
    update(_dt, time) {
      root.position.y = centre.y + Math.sin(time * 0.6) * 0.12;
      root.rotation.y = time * 0.08;
      for (const r of rings) r.arm.rotation.y = time * r.speed;
      sun.scaling.setAll(1 + Math.sin(time * 1.7) * 0.04);
    },
  };
}

