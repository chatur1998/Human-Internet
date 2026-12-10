import {
  type AbstractMesh,
  Color3,
  CreateBox,
  CreateCylinder,
  CreatePlane,
  CreateSphere,
  CreateTorus,
  CreateTube,
  type GlowLayer,
  Matrix,
  Mesh,
  type Scene,
  type ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexBuffer,
} from '@/engine/babylon';
import type { Collider2D } from '@/engine/movement/collision2d';
import { gothicStone } from '@/features/library/textures';
import { createRandom } from '@/utils/random';
import type { TownPlan } from '../townPlan';

/**
 * The enchantment layer over the town: things that make it a fairy tale
 * rather than a model village.
 *
 * - A crooked wizard's tower with a star on its hat and crystals circling it.
 * - Bunting strung from lamp to lamp along the streets and round the square.
 * - Glowing mushrooms: a fairy ring, clusters at the forest edge and under trees.
 * - At night: fireflies, will-o'-wisps in the forest, sky lanterns rising from the square.
 * - By day: petals drifting through the streets.
 *
 * `update` takes `night` in 0..1 (how dark it is) to fade each effect in and out.
 */
export interface Whimsy {
  update(dt: number, time: number, night: number): void;
  colliders: Collider2D[];
  cameraBlockers: AbstractMesh[];
  /** Positions worth visiting (for screenshots and future signposts). */
  landmarks: Record<string, [number, number]>;
}

import { FAIRY_RING, WIZARD_TOWER } from '../whimsyLayout';

const emissiveMat = (scene: Scene, name: string, hex: string) => {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = Color3.Black();
  m.specularColor = Color3.Black();
  m.emissiveColor = Color3.FromHexString(hex);
  m.disableLighting = true;
  return m;
};

const litMat = (scene: Scene, name: string, hex: string, specular = 0.05) => {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor.setAll(specular);
  return m;
};

export function buildWhimsy(scene: Scene, glow: GlowLayer, shadows: ShadowGenerator, plan: TownPlan, kind: 'fantasy' | 'storybook' | 'solarpunk' = 'fantasy'): Whimsy {
  const colliders: Collider2D[] = [];
  const cameraBlockers: AbstractMesh[] = [];
  const parts: ((dt: number, time: number, night: number) => void)[] = [];

  if (kind === 'fantasy') {
    parts.push(wizardTower(scene, glow, shadows, colliders, cameraBlockers));
    buildBunting(scene, plan, 'pennants');
    parts.push(mushrooms(scene, glow, plan, colliders));
    parts.push(fireflies(scene, glow, plan, 700));
    parts.push(wisps(scene, glow));
    parts.push(skyLanterns(scene, glow));
    parts.push(petals(scene, '#ffc4dc'));
  } else if (kind === 'solarpunk') {
    parts.push(buildBunting(scene, plan, 'bulbs', glow, '#7cf0e0'));
    parts.push(floatingIslands(scene, glow));
    parts.push(skyKoi(scene, glow));
    parts.push(drones(scene, glow));
    parts.push(fireflies(scene, glow, plan, 400, '#8ff8ff'));
  } else {
    parts.push(buildBunting(scene, plan, 'bulbs', glow));
    parts.push(balloons(scene, glow));
    parts.push(birds(scene));
    parts.push(bubbles(scene));
    parts.push(fireflies(scene, glow, plan, 220));
    parts.push(petals(scene, '#fbd3e0'));
  }

  return {
    update(dt, time, night) {
      for (const p of parts) p(dt, time, night);
    },
    colliders,
    cameraBlockers,
    landmarks: kind === 'fantasy' ? { 'wizard-tower': [WIZARD_TOWER.x, WIZARD_TOWER.z], 'fairy-ring': [FAIRY_RING.x, FAIRY_RING.z] } : {},
  };
}

// ------------------------------------------------------------ wizard tower

function wizardTower(
  scene: Scene,
  glow: GlowLayer,
  shadows: ShadowGenerator,
  colliders: Collider2D[],
  blockers: AbstractMesh[],
): (dt: number, time: number, night: number) => void {
  const { x, z } = WIZARD_TOWER;
  const root = new TransformNode('wizard-tower', scene);
  root.position.set(x, 0, z);
  const stoneTex = gothicStone(scene);
  const stone = new StandardMaterial('tower-stone', scene);
  stone.diffuseTexture = stoneTex;
  stone.diffuseColor = new Color3(0.95, 0.9, 1.0);
  stone.specularColor.setAll(0.03);
  const hatMat = litMat(scene, 'tower-hat', '#4b2a8a', 0.15);
  const trim = litMat(scene, 'tower-trim', '#c9a24a', 0.4);
  const wood = litMat(scene, 'tower-wood', '#4a2e1c');
  const windowMat = emissiveMat(scene, 'tower-window', '#ffcf7a');
  const starMat = emissiveMat(scene, 'tower-star', '#ffe27a');
  const crystalMat = emissiveMat(scene, 'tower-crystal', '#7ff3ff');
  crystalMat.alpha = 0.9;
  const runeMat = emissiveMat(scene, 'tower-runes', '#9c7bff');

  // Three stacked, slightly leaning drums: crooked, as wizards' towers are.
  const drums = [
    { h: 9, bottom: 8.4, top: 7.2, lean: 0.0, twist: 0 },
    { h: 8, bottom: 7.2, top: 6.0, lean: 0.05, twist: 0.3 },
    { h: 7, bottom: 6.0, top: 5.0, lean: -0.07, twist: -0.2 },
  ];
  let parent: TransformNode = root;
  const drumNodes: TransformNode[] = [];
  drums.forEach((d, i) => {
    const node = new TransformNode(`tower-drum-${i}`, scene);
    node.parent = parent;
    node.position.y = i === 0 ? 0 : drums[i - 1]!.h;
    node.rotation.z = d.lean;
    node.rotation.y = d.twist;
    const drum = CreateCylinder('tower-drum', { height: d.h, diameterBottom: d.bottom, diameterTop: d.top, tessellation: 20 }, scene);
    drum.parent = node;
    drum.position.y = d.h / 2;
    drum.material = stone;
    tileUV(drum, 4, d.h / 3);
    // A corbelled ledge on top of each drum.
    const ledge = CreateTorus('tower-ledge', { diameter: d.top + 0.3, thickness: 0.5, tessellation: 24 }, scene);
    ledge.parent = node;
    ledge.position.y = d.h;
    ledge.material = stone;
    // Glowing windows, spiralling round.
    for (let w = 0; w < 3; w++) {
      const a = w * 2.1 + i * 0.9;
      const wy = d.h * (0.35 + w * 0.2);
      const r = d.bottom / 2 - ((d.bottom - d.top) / 2) * (wy / d.h) + 0.02;
      const pane = CreatePlane('tower-window', { width: 0.8, height: 1.4 }, scene);
      pane.parent = node;
      pane.position.set(Math.cos(a) * r, wy, Math.sin(a) * r);
      pane.rotation.y = -a - Math.PI / 2;
      pane.material = windowMat;
      glow.addIncludedOnlyMesh(pane);
      const sill = CreateBox('tower-sill', { width: 1.0, height: 0.15, depth: 0.3 }, scene);
      sill.parent = pane;
      sill.position.set(0, -0.75, 0.1);
      sill.material = stone;
    }
    drumNodes.push(node);
    parent = node;
  });

  // Balcony with a railing round the top drum.
  const top = drumNodes[2]!;
  const balcony = CreateCylinder('tower-balcony', { diameter: 7.2, height: 0.35, tessellation: 24 }, scene);
  balcony.parent = top;
  balcony.position.y = 7 * 0.55;
  balcony.material = wood;
  const rail = CreateTorus('tower-rail', { diameter: 7.0, thickness: 0.12, tessellation: 32 }, scene);
  rail.parent = top;
  rail.position.y = 7 * 0.55 + 1.0;
  rail.material = trim;

  // The hat: a tall, bent cone in wizard purple with a gold band and a star.
  const hat = CreateCylinder('tower-hat', { height: 11, diameterBottom: 7.4, diameterTop: 0, tessellation: 24, subdivisions: 12 }, scene);
  bend(hat, 11, 1.8);
  hat.parent = top;
  hat.position.y = 7 + 5.5;
  hat.material = hatMat;
  const brim = CreateTorus('tower-brim', { diameter: 7.0, thickness: 0.55, tessellation: 32 }, scene);
  brim.parent = top;
  brim.position.y = 7.2;
  brim.material = hatMat;
  const band = CreateCylinder('tower-band', { height: 0.6, diameterBottom: 6.3, diameterTop: 5.9, tessellation: 24 }, scene);
  band.parent = top;
  band.position.y = 7.8;
  band.material = trim;
  const star = makeStar(scene, 0.9);
  star.parent = top;
  star.position.set(1.8, 7 + 11.2, 0);
  star.material = starMat;
  glow.addIncludedOnlyMesh(star);

  // Door with an arch of glowing runes, and steps.
  const base = drumNodes[0]!;
  const door = CreatePlane('tower-door', { width: 1.8, height: 2.8 }, scene);
  door.parent = base;
  door.position.set(0, 1.4, -4.15);
  door.rotation.y = 0;
  door.material = wood;
  door.sideOrientation = Mesh.DOUBLESIDE;
  const arch = Array.from({ length: 17 }, (_, i) => {
    const a = (i / 16) * Math.PI;
    return new Vector3(Math.cos(a) * 1.15, 2.6 + Math.sin(a) * 1.0, 0);
  });
  const runes = CreateTube('tower-runes', { path: arch, radius: 0.07, tessellation: 6 }, scene);
  runes.parent = base;
  runes.position.set(0, 0, -4.25);
  runes.material = runeMat;
  glow.addIncludedOnlyMesh(runes);
  const step = CreateCylinder('tower-step', { diameter: 3, height: 0.3, tessellation: 16, arc: 0.5 }, scene);
  step.parent = base;
  step.position.set(0, 0.15, -4.1);
  step.rotation.y = Math.PI / 2;
  step.material = stone;

  // A glowing ring of runes on the ground around it.
  const circle = CreateTorus('tower-circle', { diameter: 11, thickness: 0.12, tessellation: 64 }, scene);
  circle.position.set(x, 0.05, z);
  circle.material = runeMat;
  glow.addIncludedOnlyMesh(circle);

  // Crystals orbiting the hat.
  const crystals = Array.from({ length: 5 }, (_, i) => {
    const c = makeCrystal(scene, 0.55 + (i % 2) * 0.25);
    c.material = crystalMat;
    glow.addIncludedOnlyMesh(c);
    return { mesh: c, phase: (i / 5) * Math.PI * 2, radius: 6 + (i % 3) * 1.2, h: 22 + (i % 3) * 3 };
  });

  for (const m of root.getChildMeshes(false)) {
    m.isPickable = false;
    m.receiveShadows = true;
    if (m.material !== windowMat && m.material !== runeMat && m.material !== starMat) shadows.addShadowCaster(m, false);
  }
  colliders.push({ kind: 'circle', x, z, radius: WIZARD_TOWER.radius });

  const blocker = CreateCylinder('tower-blocker', { diameter: 7.6, height: 24, tessellation: 12 }, scene);
  blocker.position.set(x, 12, z);
  blocker.isVisible = false;
  blocker.isPickable = false;
  blockers.push(blocker);

  const warm = Color3.FromHexString('#ffcf7a');
  const violet = Color3.FromHexString('#9c7bff');
  return (_dt, time, night) => {
    windowMat.emissiveColor = warm.scale(0.25 + 0.85 * night);
    runeMat.emissiveColor = violet.scale((0.35 + 0.75 * night) * (0.8 + 0.2 * Math.sin(time * 1.6)));
    star.rotation.y = time * 0.8;
    for (const c of crystals) {
      const a = c.phase + time * 0.35;
      c.mesh.position.set(x + Math.cos(a) * c.radius, c.h + Math.sin(time * 1.3 + c.phase) * 0.6, z + Math.sin(a) * c.radius);
      c.mesh.rotation.y = time * 1.2 + c.phase;
    }
  };
}

function tileUV(mesh: Mesh, u: number, v: number) {
  const uvs = mesh.getVerticesData(VertexBuffer.UVKind);
  if (!uvs) return;
  for (let i = 0; i < uvs.length; i += 2) {
    uvs[i] = uvs[i]! * u;
    uvs[i + 1] = uvs[i + 1]! * v;
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvs);
}

/** Bend a vertical mesh (centred at its origin) sideways, more towards the top. */
function bend(mesh: Mesh, height: number, amount: number) {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!pos) return;
  for (let i = 0; i < pos.length; i += 3) {
    const t = (pos[i + 1]! + height / 2) / height;
    pos[i] = pos[i]! + amount * t * t;
  }
  mesh.setVerticesData(VertexBuffer.PositionKind, pos);
  mesh.createNormals(true);
}

/** A five-pointed star, extruded a little. */
function makeStar(scene: Scene, size: number): Mesh {
  const points: Vector3[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 === 0 ? size : size * 0.45;
    points.push(new Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
  }
  const positions: number[] = [0, 0, 0.15, 0, 0, -0.15];
  for (const p of points) positions.push(p.x, p.y, 0);
  const indices: number[] = [];
  for (let i = 0; i < 10; i++) {
    const a = 2 + i;
    const b = 2 + ((i + 1) % 10);
    indices.push(0, a, b, 1, b, a);
  }
  const mesh = new Mesh('star', scene);
  mesh.setVerticesData(VertexBuffer.PositionKind, positions);
  mesh.setIndices(indices);
  mesh.createNormals(false);
  return mesh;
}

/** A double-pointed crystal. */
function makeCrystal(scene: Scene, size: number): Mesh {
  const top = CreateCylinder('crystal-top', { height: size, diameterTop: 0, diameterBottom: size * 0.6, tessellation: 6 }, scene);
  top.position.y = size / 2;
  const bottom = CreateCylinder('crystal-bottom', { height: size * 0.6, diameterTop: size * 0.6, diameterBottom: 0, tessellation: 6 }, scene);
  bottom.position.y = -size * 0.3;
  return Mesh.MergeMeshes([top, bottom], true)!;
}

// ------------------------------------------------------------ bunting

const PENNANT_COLORS = ['#c0392b', '#e6b422', '#2e6fb5', '#3f8f4a', '#8e44ad', '#f2efe6', '#d35400'];

/** Pennant strings between neighbouring lamps along each street and round the square. */
function buildBunting(scene: Scene, plan: TownPlan, style: 'pennants' | 'bulbs', glow?: GlowLayer, bulbHex = '#ffd98a'): (dt: number, time: number, night: number) => void {
  const spans: [Vector3, Vector3][] = [];
  const H = 3.35;
  const lamps = plan.lamps;
  // Round the square: lamps on the plaza ring, sorted by angle.
  const ring = lamps.filter((l) => Math.hypot(l.x, l.z) < 21).sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x));
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    if (Math.hypot(a.x - b.x, a.z - b.z) < 22) spans.push([new Vector3(a.x, H, a.z), new Vector3(b.x, H, b.z)]);
  }
  // Along streets: zig-zag between consecutive lamps on the same street.
  for (const street of plan.streets) {
    if (street.id === 'south-road' || street.id.startsWith('door-')) continue;
    const near = lamps
      .map((l) => ({ l, t: along(street.points, l.x, l.z) }))
      .filter((e) => e.t.d < street.width / 2 + 1.2 && Math.hypot(e.l.x, e.l.z) >= 21)
      .sort((p, q) => p.t.s - q.t.s);
    for (let i = 0; i < near.length - 1; i++) {
      const a = near[i]!.l;
      const b = near[i + 1]!.l;
      const len = Math.hypot(a.x - b.x, a.z - b.z);
      if (len > 4 && len < 20) spans.push([new Vector3(a.x, H, a.z), new Vector3(b.x, H, b.z)]);
    }
  }

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const cordPaths: Vector3[][] = [];
  const random = createRandom(55);
  const bulbs: number[] = [];
  for (const [a, b] of spans) {
    const len = Vector3.Distance(a, b);
    const sag = Math.min(1.4, len * 0.08);
    const at = (t: number) => Vector3.Lerp(a, b, t).add(new Vector3(0, -4 * sag * t * (1 - t), 0));
    cordPaths.push(Array.from({ length: 9 }, (_, i) => at(i / 8)));
    if (style === 'bulbs') {
      const n = Math.max(3, Math.floor(len / 0.55));
      for (let i = 1; i < n; i++) {
        const p = at(i / n);
        bulbs.push(...Matrix.Translation(p.x, p.y - 0.12, p.z).asArray());
      }
      continue;
    }
    const count = Math.max(3, Math.floor(len / 0.75));
    const dir = b.subtract(a).normalize();
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const p = at(t);
      const w = 0.24;
      const h = 0.48;
      const base = positions.length / 3;
      positions.push(p.x - dir.x * w, p.y, p.z - dir.z * w, p.x + dir.x * w, p.y, p.z + dir.z * w, p.x, p.y - h, p.z);
      const c = Color3.FromHexString(PENNANT_COLORS[Math.floor(random() * PENNANT_COLORS.length)]!);
      for (let k = 0; k < 3; k++) colors.push(c.r, c.g, c.b, 1);
      indices.push(base, base + 1, base + 2);
    }
  }
  let update: (dt: number, time: number, night: number) => void = () => {};
  if (bulbs.length > 0) {
    const bulbMat = new StandardMaterial('string-bulb', scene);
    bulbMat.diffuseColor = Color3.Black();
    bulbMat.disableLighting = true;
    const bulb = CreateSphere('string-bulb', { diameter: 0.14, segments: 4 }, scene);
    bulb.material = bulbMat;
    bulb.isPickable = false;
    bulb.thinInstanceSetBuffer('matrix', new Float32Array(bulbs), 16, true);
    glow?.addIncludedOnlyMesh(bulb);
    const warm = Color3.FromHexString(bulbHex);
    update = (_dt, time, night) => {
      bulbMat.emissiveColor = warm.scale((0.45 + 0.75 * night) * (0.95 + 0.05 * Math.sin(time * 3)));
    };
  }
  buildCords(scene, cordPaths);
  if (positions.length === 0) return update;
  const flags = new Mesh('bunting', scene);
  flags.setVerticesData(VertexBuffer.PositionKind, positions);
  flags.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
  flags.setIndices(indices);
  flags.createNormals(false);
  const mat = new StandardMaterial('bunting', scene);
  mat.backFaceCulling = false;
  mat.twoSidedLighting = true;
  mat.specularColor.setAll(0.02);
  mat.emissiveColor = new Color3(0.12, 0.1, 0.1);
  flags.material = mat;
  flags.isPickable = false;
  flags.freezeWorldMatrix();
  return update;
}

function buildCords(scene: Scene, cordPaths: Vector3[][]) {
  // The cords: thin boxes merged into one mesh.
  const cordMat = litMat(scene, 'bunting-cord', '#3a2c20');
  const cords: Mesh[] = [];
  for (const path of cordPaths) {
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i]!;
      const b = path[i + 1]!;
      const seg = CreateBox('cord', { width: 0.03, height: 0.03, depth: Vector3.Distance(a, b) }, scene);
      seg.position = Vector3.Center(a, b);
      seg.lookAt(b);
      cords.push(seg);
    }
  }
  const merged = Mesh.MergeMeshes(cords, true, true);
  if (merged) {
    merged.material = cordMat;
    merged.isPickable = false;
    merged.freezeWorldMatrix();
  }
}

function along(points: readonly (readonly [number, number])[], x: number, z: number): { s: number; d: number } {
  let best = { s: 0, d: Infinity };
  let acc = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i]!;
    const [bx, bz] = points[i + 1]!;
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best.d) best = { s: acc + t * Math.sqrt(len2), d };
    acc += Math.sqrt(len2);
  }
  return best;
}

// ------------------------------------------------------------ mushrooms

function mushrooms(scene: Scene, glow: GlowLayer, plan: TownPlan, colliders: Collider2D[]) {
  const random = createRandom(808);
  const W = 72;
  const spots: { x: number; z: number; s: number }[] = [];
  const cluster = (cx: number, cz: number, n: number, spread: number, scale: number) => {
    for (let i = 0; i < n; i++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * spread;
      spots.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, s: scale * (0.6 + random() * 0.8) });
    }
  };
  // The fairy ring, with a great toadstool in the middle.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + random() * 0.15;
    spots.push({ x: FAIRY_RING.x + Math.cos(a) * FAIRY_RING.radius, z: FAIRY_RING.z + Math.sin(a) * FAIRY_RING.radius, s: 0.9 + random() * 0.5 });
  }
  spots.push({ x: FAIRY_RING.x, z: FAIRY_RING.z, s: 4.2 });
  colliders.push({ kind: 'circle', x: FAIRY_RING.x, z: FAIRY_RING.z, radius: 0.7 });
  // A hidden grove in the north-west corner.
  cluster(-48, 60, 40, 5, 1.3);
  // Around the wizard's tower.
  for (let i = 0; i < 6; i++) {
    const a = random() * Math.PI * 2;
    cluster(WIZARD_TOWER.x + Math.cos(a) * 6.5, WIZARD_TOWER.z + Math.sin(a) * 6.5, 5, 1.2, 1.1);
  }
  // Under some trees inside the walls.
  for (const p of plan.placements) {
    if ((p.kind === 'tree' || p.kind === 'pine') && Math.max(Math.abs(p.x), Math.abs(p.z)) < W && random() < 0.35) {
      cluster(p.x + (random() - 0.5) * 2, p.z + (random() - 0.5) * 2, 3 + Math.floor(random() * 4), 1.0, 0.8);
    }
  }
  // The forest edge, outside the walls.
  for (let i = 0; i < 60; i++) {
    const a = random() * Math.PI * 2;
    if (Math.abs(a - Math.PI * 1.5) < 0.35) continue; // keep the gate road clear
    const r = 82 + random() * 40;
    cluster(Math.cos(a) * r, Math.sin(a) * r, 4 + Math.floor(random() * 6), 1.6, 1.2);
  }

  const stemMat = litMat(scene, 'mush-stem', '#efe6d2');
  stemMat.emissiveColor = new Color3(0.15, 0.14, 0.12);
  const stem = CreateCylinder('mush-stem', { height: 0.3, diameterTop: 0.08, diameterBottom: 0.11, tessellation: 6 }, scene);
  stem.material = stemMat;
  const capColors = ['#59f0ff', '#c07bff', '#ff6fb5', '#8dffa0'];
  const caps = capColors.map((hex, i) => {
    const cap = CreateSphere(`mush-cap-${i}`, { diameter: 0.32, segments: 6, slice: 0.5 }, scene);
    cap.scaling.y = 0.75;
    cap.bakeCurrentTransformIntoVertices();
    const m = new StandardMaterial(`mush-cap-${i}`, scene);
    m.diffuseColor = Color3.FromHexString(hex).scale(0.6);
    m.specularColor.setAll(0.2);
    m.emissiveColor = Color3.FromHexString(hex);
    cap.material = m;
    glow.addIncludedOnlyMesh(cap);
    return { cap, mat: m, base: Color3.FromHexString(hex), buf: [] as number[] };
  });
  const stemBuf: number[] = [];
  const m = new Matrix();
  for (const s of spots) {
    const tilt = (random() - 0.5) * 0.3;
    Matrix.ComposeToRef(new Vector3(s.s, s.s, s.s), Quaternion_FromEuler(tilt, random() * 6.28, tilt), new Vector3(s.x, 0.15 * s.s, s.z), m);
    stemBuf.push(...m.asArray());
    Matrix.ComposeToRef(new Vector3(s.s, s.s, s.s), Quaternion_FromEuler(tilt, 0, tilt), new Vector3(s.x, 0.29 * s.s, s.z), m);
    caps[Math.floor(random() * caps.length)]!.buf.push(...m.asArray());
  }
  stem.thinInstanceSetBuffer('matrix', new Float32Array(stemBuf), 16, true);
  stem.isPickable = false;
  for (const c of caps) {
    if (c.buf.length === 0) {
      c.cap.dispose();
      continue;
    }
    c.cap.thinInstanceSetBuffer('matrix', new Float32Array(c.buf), 16, true);
    c.cap.isPickable = false;
  }
  return (_dt: number, time: number, night: number) => {
    const pulse = 0.85 + 0.15 * Math.sin(time * 1.4);
    for (const c of caps) c.mat.emissiveColor = c.base.scale((0.15 + 0.65 * night) * pulse);
    stemMat.emissiveColor.set(0.1 + 0.25 * night, 0.1 + 0.25 * night, 0.12 + 0.3 * night);
  };
}

function Quaternion_FromEuler(x: number, y: number, z: number) {
  return Vector3.Zero().set(x, y, z).toQuaternion();
}

// ------------------------------------------------------------ night lights

function glowSprites(scene: Scene, glow: GlowLayer, name: string, hex: string, diameter: number) {
  const mat = emissiveMat(scene, name, hex);
  const mesh = CreateSphere(name, { diameter, segments: 4 }, scene);
  mesh.material = mat;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  glow.addIncludedOnlyMesh(mesh);
  return { mesh, mat };
}

function fireflies(scene: Scene, glow: GlowLayer, plan: TownPlan, COUNT: number, hex = '#d8ff6a') {
  const random = createRandom(4040);
  // Where they gather: fields, gardens near houses, round the fairy ring and the tower, the forest edge.
  const anchors: [number, number, number][] = [];
  for (const f of plan.fields) anchors.push([f.x, f.z, Math.max(f.width, f.depth) / 2]);
  for (const p of plan.placements) if ((p.kind === 'tree' || p.kind === 'bush' || p.kind === 'flowers') && Math.max(Math.abs(p.x), Math.abs(p.z)) < 72 && random() < 0.4) anchors.push([p.x, p.z, 3]);
  anchors.push([FAIRY_RING.x, FAIRY_RING.z, 7], [WIZARD_TOWER.x, WIZARD_TOWER.z, 9]);
  for (let i = 0; i < 20; i++) {
    const a = random() * Math.PI * 2;
    anchors.push([Math.cos(a) * 90, Math.sin(a) * 90, 10]);
  }
  const flies = Array.from({ length: COUNT }, () => {
    const [ax, az, r] = anchors[Math.floor(random() * anchors.length)]!;
    return { x: ax + (random() - 0.5) * 2 * r, z: az + (random() - 0.5) * 2 * r, y: 0.4 + random() * 2.2, p: random() * 100, s: 0.5 + random() * 0.8 };
  });
  const { mesh, mat } = glowSprites(scene, glow, 'firefly', hex, 0.11);
  const buf = new Float32Array(COUNT * 16);
  const m = new Matrix();
  mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
  const base = Color3.FromHexString(hex);
  return (_dt: number, time: number, night: number) => {
    mesh.isVisible = night > 0.08;
    if (!mesh.isVisible) return;
    mat.emissiveColor = base.scale(night);
    flies.forEach((f, i) => {
      const blink = Math.max(0, Math.sin(time * 1.7 * f.s + f.p));
      const k = 0.25 + blink;
      Matrix.ScalingToRef(k, k, k, m);
      m.setTranslationFromFloats(f.x + Math.sin(time * 0.4 * f.s + f.p) * 1.4, f.y + Math.sin(time * 0.9 + f.p * 2) * 0.4, f.z + Math.cos(time * 0.33 * f.s + f.p) * 1.4);
      m.copyToArray(buf, i * 16);
    });
    mesh.thinInstanceBufferUpdated('matrix');
  };
}

function wisps(scene: Scene, glow: GlowLayer) {
  const random = createRandom(919);
  const COUNT = 26;
  const list = Array.from({ length: COUNT }, (_, i) => {
    const nearTower = i < 6;
    const a = random() * Math.PI * 2;
    const r = nearTower ? 7 + random() * 6 : 86 + random() * 50;
    const cx = nearTower ? WIZARD_TOWER.x : 0;
    const cz = nearTower ? WIZARD_TOWER.z : 0;
    return { cx: cx + Math.cos(a) * r, cz: cz + Math.sin(a) * r, p: random() * 10, s: 0.3 + random() * 0.4 };
  });
  const { mesh, mat } = glowSprites(scene, glow, 'wisp', '#7fd9ff', 0.45);
  const core = glowSprites(scene, glow, 'wisp-core', '#ffffff', 0.18);
  const buf = new Float32Array(COUNT * 16);
  const coreBuf = new Float32Array(COUNT * 16);
  const m = new Matrix();
  mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
  core.mesh.thinInstanceSetBuffer('matrix', coreBuf, 16, false);
  const base = Color3.FromHexString('#7fd9ff');
  return (_dt: number, time: number, night: number) => {
    const on = night > 0.2;
    mesh.isVisible = on;
    core.mesh.isVisible = on;
    if (!on) return;
    mat.emissiveColor = base.scale(night);
    list.forEach((w, i) => {
      const t = time * w.s + w.p;
      const x = w.cx + Math.sin(t) * 3 + Math.sin(t * 2.3) * 1.2;
      const z = w.cz + Math.cos(t * 0.8) * 3;
      const y = 1.2 + Math.sin(t * 1.7) * 0.5;
      const k = 0.85 + 0.15 * Math.sin(time * 5 + w.p);
      Matrix.ScalingToRef(k, k, k, m);
      m.setTranslationFromFloats(x, y, z);
      m.copyToArray(buf, i * 16);
      m.copyToArray(coreBuf, i * 16);
    });
    mesh.thinInstanceBufferUpdated('matrix');
    core.mesh.thinInstanceBufferUpdated('matrix');
  };
}

/** Paper lanterns drifting up from the square into the night sky. */
function skyLanterns(scene: Scene, glow: GlowLayer) {
  const random = createRandom(1212);
  const COUNT = 70;
  const TOP = 110;
  const list = Array.from({ length: COUNT }, () => ({
    x: (random() - 0.5) * 30,
    z: (random() - 0.5) * 30,
    y: 6 + random() * (TOP - 6),
    v: 0.9 + random() * 0.8,
    drift: random() * Math.PI * 2,
    p: random() * 10,
  }));
  const mat = emissiveMat(scene, 'sky-lantern', '#ffb35c');
  const mesh = CreateCylinder('sky-lantern', { height: 0.9, diameterTop: 0.75, diameterBottom: 0.5, tessellation: 8 }, scene);
  mesh.material = mat;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  glow.addIncludedOnlyMesh(mesh);
  const buf = new Float32Array(COUNT * 16);
  mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
  const m = new Matrix();
  const base = Color3.FromHexString('#ffb35c');
  return (dt: number, time: number, night: number) => {
    const on = night > 0.35;
    mesh.isVisible = on;
    if (!on) return;
    mat.emissiveColor = base.scale(0.6 + 0.6 * night);
    list.forEach((l, i) => {
      l.y += dt * l.v;
      l.x += Math.cos(l.drift) * dt * 0.6;
      l.z += Math.sin(l.drift) * dt * 0.6;
      if (l.y > TOP) {
        l.y = 6;
        l.x = (random() - 0.5) * 24;
        l.z = (random() - 0.5) * 24;
      }
      // Fade by shrinking high up.
      const k = Math.min(1, (TOP - l.y) / 25);
      Matrix.ScalingToRef(k, k, k, m);
      m.setTranslationFromFloats(l.x + Math.sin(time * 0.5 + l.p) * 0.5, l.y, l.z);
      m.copyToArray(buf, i * 16);
    });
    mesh.thinInstanceBufferUpdated('matrix');
  };
}

/** Petals tumbling through the streets by day. */
function petals(scene: Scene, hex: string) {
  const random = createRandom(2020);
  const COUNT = 420;
  const AREA = 62;
  const list = Array.from({ length: COUNT }, () => ({
    x: (random() - 0.5) * AREA * 2,
    z: (random() - 0.5) * AREA * 2,
    y: random() * 9,
    v: 0.35 + random() * 0.4,
    p: random() * 10,
    spin: 1 + random() * 3,
  }));
  const mat = new StandardMaterial('petal', scene);
  mat.diffuseColor = Color3.FromHexString(hex);
  mat.emissiveColor = Color3.FromHexString('#5a3a48');
  mat.specularColor.setAll(0);
  mat.backFaceCulling = false;
  const mesh = CreatePlane('petal', { width: 0.12, height: 0.08 }, scene);
  mesh.material = mat;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  const buf = new Float32Array(COUNT * 16);
  mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
  const m = new Matrix();
  const rot = new Matrix();
  return (dt: number, time: number, night: number) => {
    const on = night < 0.5;
    mesh.isVisible = on;
    if (!on) return;
    list.forEach((l, i) => {
      l.y -= dt * l.v;
      l.x += dt * 0.8;
      if (l.y < 0.03) {
        l.y = 6 + random() * 4;
        l.x = (random() - 0.5) * AREA * 2;
        l.z = (random() - 0.5) * AREA * 2;
      }
      if (l.x > AREA) l.x -= AREA * 2;
      Matrix.RotationYawPitchRollToRef(time * l.spin + l.p, time * l.spin * 0.7, l.p, rot);
      rot.setTranslationFromFloats(l.x + Math.sin(time + l.p) * 0.6, l.y, l.z + Math.cos(time * 0.8 + l.p) * 0.6);
      m.copyFrom(rot);
      m.copyToArray(buf, i * 16);
    });
    mesh.thinInstanceBufferUpdated('matrix');
  };
}

// ------------------------------------------------------------ storybook sky

const BALLOON_STRIPES = [
  ['#e85d75', '#fbe3a1'],
  ['#4fa3c7', '#ffffff'],
  ['#f2a541', '#8e5aa8'],
  ['#6cc28a', '#fff3d6'],
  ['#c2456b', '#f6c9c0'],
  ['#2f6f8f', '#f9e2a6'],
  ['#e07a5f', '#81b29a'],
] as const;

/** Hot-air balloons drifting round the town. Burners glow after dark. */
function balloons(scene: Scene, glow: GlowLayer) {
  const random = createRandom(303);
  const mat = new StandardMaterial('balloon', scene);
  mat.specularColor.setAll(0.15);
  mat.backFaceCulling = true;
  const flameMat = emissiveMat(scene, 'balloon-flame', '#ffb347');
  const list = BALLOON_STRIPES.map(([a, b], i) => {
    const root = new TransformNode(`balloon-${i}`, scene);
    const env = CreateSphere('balloon-env', { diameter: 9, segments: 16 }, scene);
    env.scaling.set(1, 1.15, 1);
    env.bakeCurrentTransformIntoVertices();
    // Vertical gores in two colours, and a pinched neck.
    const pos = env.getVerticesData(VertexBuffer.PositionKind)!;
    const cols: number[] = [];
    const ca = Color3.FromHexString(a);
    const cb = Color3.FromHexString(b);
    for (let v = 0; v < pos.length; v += 3) {
      const ang = Math.atan2(pos[v + 2]!, pos[v]!);
      const gore = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 12) % 2;
      const c = gore ? ca : cb;
      cols.push(c.r, c.g, c.b, 1);
      const y = pos[v + 1]!;
      if (y < -1) {
        const t = Math.min(1, (-1 - y) / 4.2);
        pos[v] = pos[v]! * (1 - 0.7 * t);
        pos[v + 2] = pos[v + 2]! * (1 - 0.7 * t);
      }
    }
    env.setVerticesData(VertexBuffer.PositionKind, pos);
    env.setVerticesData(VertexBuffer.ColorKind, cols, false, 4);
    env.createNormals(true);
    env.material = mat;
    env.parent = root;
    env.position.y = 7.5;
    const basket = CreateBox('balloon-basket', { width: 1.4, height: 1.0, depth: 1.4 }, scene);
    basket.material = litMat(scene, `balloon-basket-${i}`, '#8a5a32');
    basket.parent = root;
    basket.position.y = 0.5;
    for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]] as const) {
      const rope = CreateCylinder('balloon-rope', { diameter: 0.04, height: 2.6, tessellation: 4 }, scene);
      rope.parent = root;
      rope.position.set(dx * 0.85, 2.2, dz * 0.85);
      rope.material = basket.material;
    }
    const flame = CreateSphere('balloon-flame', { diameter: 0.5, segments: 6 }, scene);
    flame.material = flameMat;
    flame.parent = root;
    flame.position.y = 2.4;
    glow.addIncludedOnlyMesh(flame);
    for (const m of root.getChildMeshes()) m.isPickable = false;
    return { root, radius: 70 + random() * 90, h: 38 + random() * 40, speed: 0.012 + random() * 0.01, phase: random() * Math.PI * 2, bob: random() * 10 };
  });
  return (_dt: number, time: number, night: number) => {
    flameMat.emissiveColor.set(1, 0.7, 0.28);
    flameMat.emissiveColor.scaleInPlace(0.3 + 0.9 * night * (0.8 + 0.2 * Math.sin(time * 13)));
    for (const b of list) {
      const a = b.phase + time * b.speed;
      b.root.position.set(Math.cos(a) * b.radius, b.h + Math.sin(time * 0.3 + b.bob) * 2, Math.sin(a) * b.radius);
      b.root.rotation.y = time * 0.05 + b.bob;
    }
  };
}

/** A flock of birds wheeling over the rooftops. */
function birds(scene: Scene) {
  const random = createRandom(77);
  const mat = new StandardMaterial('bird', scene);
  mat.diffuseColor = Color3.FromHexString('#3a3f4a');
  mat.specularColor.setAll(0);
  mat.backFaceCulling = false;
  const flock = Array.from({ length: 18 }, (_, i) => {
    const root = new TransformNode(`bird-${i}`, scene);
    const wings = [-1, 1].map((side) => {
      const w = CreatePlane('bird-wing', { width: 0.7, height: 0.3 }, scene);
      w.rotation.x = Math.PI / 2;
      w.bakeCurrentTransformIntoVertices();
      w.setPivotPoint(new Vector3(-side * 0.35, 0, 0));
      w.position.x = side * 0.35;
      w.material = mat;
      w.parent = root;
      w.isPickable = false;
      return { w, side };
    });
    return { root, wings, off: new Vector3((random() - 0.5) * 10, (random() - 0.5) * 4, (random() - 0.5) * 10), p: random() * 10 };
  });
  return (_dt: number, time: number, night: number) => {
    const visible = night < 0.6;
    const a = time * 0.09;
    const cx = Math.cos(a) * 45;
    const cz = Math.sin(a * 1.3) * 40;
    for (const b of flock) {
      b.root.setEnabled(visible);
      if (!visible) continue;
      b.root.position.set(cx + b.off.x + Math.sin(time + b.p) * 1.5, 28 + b.off.y + Math.sin(time * 0.7 + b.p), cz + b.off.z);
      b.root.rotation.y = -a + Math.PI / 2;
      const flap = Math.sin(time * 9 + b.p) * 0.6;
      for (const { w, side } of b.wings) w.rotation.z = side * flap;
    }
  };
}

/** Soap bubbles rising from the fountain. */
function bubbles(scene: Scene) {
  const random = createRandom(515);
  const COUNT = 60;
  const mat = new StandardMaterial('bubble', scene);
  mat.diffuseColor = Color3.FromHexString('#cfefff');
  mat.emissiveColor = Color3.FromHexString('#6aa8d8');
  mat.specularColor.setAll(1);
  mat.specularPower = 96;
  mat.alpha = 0.28;
  const mesh = CreateSphere('bubble', { diameter: 0.35, segments: 8 }, scene);
  mesh.material = mat;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  const list = Array.from({ length: COUNT }, () => ({ x: 0, y: random() * 12, z: 0, a: random() * 6.28, r: 1 + random() * 3, v: 0.5 + random() * 0.6, s: 0.5 + random() * 1.2 }));
  const buf = new Float32Array(COUNT * 16);
  mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
  const m = new Matrix();
  return (dt: number, time: number) => {
    list.forEach((b, i) => {
      b.y += dt * b.v;
      if (b.y > 14) {
        b.y = 2;
        b.a = random() * 6.28;
        b.r = 1 + random() * 3;
      }
      const r = b.r + b.y * 0.35;
      Matrix.ScalingToRef(b.s, b.s, b.s, m);
      m.setTranslationFromFloats(Math.cos(b.a + time * 0.2) * r, b.y, Math.sin(b.a + time * 0.2) * r);
      m.copyToArray(buf, i * 16);
    });
    mesh.thinInstanceBufferUpdated('matrix');
  };
}

// ------------------------------------------------------------ solarpunk sky

/** Islands of meadow drifting overhead, trailing little waterfalls. */
function floatingIslands(scene: Scene, glow: GlowLayer) {
  const random = createRandom(4242);
  const rock = litMat(scene, 'island-rock', '#7d7468');
  const grass = litMat(scene, 'island-grass', '#5fbf7f');
  const leaf = litMat(scene, 'island-leaf', '#4fc3a1');
  const water = new StandardMaterial('island-water', scene);
  water.diffuseColor = Color3.FromHexString('#bfefff');
  water.emissiveColor = Color3.FromHexString('#5fb8d6');
  water.alpha = 0.35;
  water.backFaceCulling = false;
  const list = Array.from({ length: 7 }, (_, i) => {
    const root = new TransformNode(`island-${i}`, scene);
    const size = 6 + random() * 8;
    const cone = CreateCylinder('island-rock', { diameterTop: size * 2, diameterBottom: 0.5, height: size * 1.3, tessellation: 9 }, scene);
    cone.material = rock;
    cone.parent = root;
    cone.position.y = -size * 0.65;
    const top = CreateCylinder('island-grass', { diameter: size * 2.05, height: 0.6, tessellation: 18 }, scene);
    top.material = grass;
    top.parent = root;
    for (let t = 0; t < 3; t++) {
      const a = random() * Math.PI * 2;
      const rr = random() * size * 0.6;
      const trunk = CreateCylinder('island-trunk', { diameterTop: 0.2, diameterBottom: 0.35, height: 2.5, tessellation: 6 }, scene);
      trunk.material = rock;
      trunk.parent = root;
      trunk.position.set(Math.cos(a) * rr, 1.5, Math.sin(a) * rr);
      const crown = CreateSphere('island-crown', { diameter: 2.6 + random() * 1.5, segments: 8 }, scene);
      crown.material = leaf;
      crown.parent = root;
      crown.position.set(Math.cos(a) * rr, 3.4, Math.sin(a) * rr);
    }
    const fall = CreatePlane('island-fall', { width: 2.6, height: size * 2.2 }, scene);
    fall.material = water;
    fall.parent = root;
    fall.position.set(size * 0.95, -size * 1.1, 0);
    fall.rotation.y = Math.PI / 2;
    glow.addExcludedMesh(fall);
    for (const m of root.getChildMeshes()) m.isPickable = false;
    const a = (i / 7) * Math.PI * 2 + random() * 0.4;
    const r = 75 + random() * 70;
    return { root, a, r, h: 45 + random() * 40, speed: 0.008 + random() * 0.008, bob: random() * 10 };
  });
  return (_dt: number, time: number) => {
    for (const isl of list) {
      const a = isl.a + time * isl.speed;
      isl.root.position.set(Math.cos(a) * isl.r, isl.h + Math.sin(time * 0.25 + isl.bob) * 1.5, Math.sin(a) * isl.r);
      isl.root.rotation.y = time * 0.02 + isl.bob;
    }
  };
}

/** Koi made of light, swimming through the air above the square. */
function skyKoi(scene: Scene, glow: GlowLayer) {
  const random = createRandom(888);
  const colors = ['#ff8a3d', '#ffffff', '#ff5a5a', '#ffd36e', '#7cf0e0'];
  const fish = Array.from({ length: 11 }, (_, i) => {
    const root = new TransformNode(`koi-${i}`, scene);
    const hex = colors[i % colors.length]!;
    const mat = emissiveMat(scene, `koi-${i}`, hex);
    const body = CreateSphere('koi-body', { diameter: 0.6, segments: 8 }, scene);
    body.scaling.set(0.55, 0.5, 1.6);
    body.material = mat;
    body.parent = root;
    const tailPivot = new TransformNode('koi-tail-pivot', scene);
    tailPivot.parent = root;
    tailPivot.position.z = -0.45;
    const tail = CreatePlane('koi-tail', { width: 0.6, height: 0.5 }, scene);
    tail.rotation.x = Math.PI / 2;
    tail.position.z = -0.25;
    tail.material = mat;
    tail.parent = tailPivot;
    mat.backFaceCulling = false;
    for (const side of [-1, 1]) {
      const fin = CreatePlane('koi-fin', { width: 0.35, height: 0.2 }, scene);
      fin.rotation.x = Math.PI / 2;
      fin.position.set(side * 0.25, -0.05, 0.15);
      fin.material = mat;
      fin.parent = root;
    }
    for (const m of root.getChildMeshes()) {
      m.isPickable = false;
      glow.addIncludedOnlyMesh(m as Mesh);
    }
    return { root, tailPivot, mat, base: Color3.FromHexString(hex), r: 6 + random() * 14, h: 5 + random() * 8, speed: (0.15 + random() * 0.15) * (random() < 0.5 ? 1 : -1), p: random() * 6.28 };
  });
  return (_dt: number, time: number, night: number) => {
    for (const f of fish) {
      const a = f.p + time * f.speed;
      const r = f.r + Math.sin(time * 0.3 + f.p) * 3;
      f.root.position.set(Math.cos(a) * r, f.h + Math.sin(time * 0.8 + f.p) * 1.2, Math.sin(a) * r);
      // Swim along the circle: heading is the tangent.
      f.root.rotation.y = -a + (f.speed > 0 ? Math.PI : 0);
      f.root.rotation.z = Math.sin(time * 2 + f.p) * 0.1;
      f.tailPivot.rotation.y = Math.sin(time * 6 + f.p) * 0.5;
      f.mat.emissiveColor = f.base.scale(0.35 + 0.75 * night);
    }
  };
}

/** Little delivery pods gliding along sky lanes, lights blinking. */
function drones(scene: Scene, glow: GlowLayer) {
  const random = createRandom(1717);
  const bodyMat = litMat(scene, 'drone', '#eef2f6', 0.4);
  const lightMat = emissiveMat(scene, 'drone-light', '#ff7ad9');
  const list = Array.from({ length: 14 }, (_, i) => {
    const root = new TransformNode(`drone-${i}`, scene);
    const body = CreateSphere('drone-body', { diameter: 1.2, segments: 8 }, scene);
    body.scaling.set(1.4, 0.6, 1);
    body.material = bodyMat;
    body.parent = root;
    const light = CreateSphere('drone-light', { diameter: 0.3, segments: 4 }, scene);
    light.position.y = -0.35;
    light.material = lightMat;
    light.parent = root;
    glow.addIncludedOnlyMesh(light);
    const ring = CreateTorus('drone-ring', { diameter: 1.8, thickness: 0.08, tessellation: 24 }, scene);
    ring.material = bodyMat;
    ring.parent = root;
    for (const m of root.getChildMeshes()) m.isPickable = false;
    return { root, r: 25 + (i % 4) * 14, h: 18 + (i % 3) * 6, speed: (0.05 + random() * 0.04) * (i % 2 ? 1 : -1), p: random() * 6.28 };
  });
  return (_dt: number, time: number, night: number) => {
    lightMat.emissiveColor = Color3.FromHexString('#ff7ad9').scale((0.4 + 0.8 * night) * (Math.sin(time * 4) > 0 ? 1 : 0.4));
    for (const d of list) {
      const a = d.p + time * d.speed;
      d.root.position.set(Math.cos(a) * d.r, d.h + Math.sin(time + d.p) * 0.5, Math.sin(a) * d.r);
      d.root.rotation.y = -a;
    }
  };
}
