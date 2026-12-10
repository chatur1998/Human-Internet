import {
  type AbstractMesh,
  CreateBox,
  CreateCylinder,
  CreateGround,
  DynamicTexture,
  CreateIcoSphere,
  type Mesh,
  type Scene,
  type ShadowGenerator,
  StandardMaterial,
  type TransformNode,
} from '@/engine/babylon';
import { type AssetLibrary, type ModelInstance, placeModel } from '@/engine/assets/AssetLibrary';
import type { WorldConfig } from '@/types/world';
import type { Collider2D } from '@/engine/movement/collision2d';
import { color3 } from '@/utils/color';
import type { Placement, SceneryKind, TownPlan } from '../townPlan';
import { type FarmKind, createFarmProps } from './farm';
import type { StorybookLook } from './storybook';

const isFarmKind = (k: SceneryKind): k is FarmKind => k === 'cart' || k === 'hay' || k === 'haystack' || k === 'trough';

/**
 * Turns the plan's placements into meshes: GLB models where the world has
 * them (big things as instances, decoration as thin instances), simple
 * placeholder shapes where it doesn't.
 */
export interface SceneryResult {
  /** Lantern glass materials, so the day cycle can light them. */
  lampMaterials: StandardMaterial[];
  /** Pools of lantern light on the ground (visible after dark). */
  lampPools: StandardMaterial;
  /** Invisible boxes the follow camera keeps in front of (buildings, walls). */
  cameraBlockers: AbstractMesh[];
  /** Meshes of stepped buildings, walked on as real geometry instead of a box. */
  terrainMeshes: AbstractMesh[];
  /** Plan colliders those buildings no longer need. */
  replacedColliders: Collider2D[];
  /** Clouds drift; the scene moves them each frame. */
  clouds: TransformNode[];
  /** The procedural storybook look, when the world uses one (it animates). */
  look: StorybookLook | null;
}

/** Buildings whose models have front steps/porches: walked on as real geometry. */
const STEPPED = new Set<SceneryKind>(['house', 'inn', 'workshop', 'construction']);

/** Small decoration: finer chunks, and not drawn far away. */
const SMALL = new Set<SceneryKind>(['grass', 'flowers', 'bush', 'crop', 'rock']);

/** Kinds too small or too numerous to cast shadows. */
const NO_SHADOW = new Set<SceneryKind>(['grass', 'flowers', 'mountain', 'hill', 'cloud', 'field']);

export function buildScenery(
  scene: Scene,
  world: WorldConfig,
  plan: TownPlan,
  library: AssetLibrary,
  shadows: ShadowGenerator,
  look: StorybookLook | null = null,
): SceneryResult {
  const clouds: TransformNode[] = [];
  const cameraBlockers: AbstractMesh[] = [];
  const terrainMeshes: AbstractMesh[] = [];
  const replacedColliders: Collider2D[] = [];
  const fallback = createFallbacks(scene, world);
  const farm = createFarmProps(scene, shadows);
  const procedural = new Set(world.proceduralProps ?? []);
  const bulk = new Map<string, { kind: SceneryKind; variant: number; items: { x: number; y?: number; z: number; yaw: number; height: number }[] }>();
  // Decoration is grouped into map chunks so the camera can skip chunks that
  // are off-screen, and small things can stop drawing in the distance.

  for (const p of plan.placements) {
    const variants = library.variantCount(p.kind);
    if (variants > 0 && p.bulk && p.fit.height) {
      const variant = p.variant % variants;
      const size = SMALL.has(p.kind) ? 48 : 80;
      const id = `${p.kind}:${variant}:${Math.floor(p.x / size)}:${Math.floor(p.z / size)}`;
      const entry = bulk.get(id) ?? { kind: p.kind, variant, items: [] };
      entry.items.push({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, height: p.fit.height });
      bulk.set(id, entry);
      continue;
    }
    if (variants > 0) {
      const model = library.instantiate(p.kind, `${p.kind}-${plan.placements.indexOf(p)}`, p.variant);
      if (!model) continue;
      placeModel(model, { x: p.x, z: p.z, yaw: p.yaw, fit: p.fit, ref: model.ref });
      if (p.y) model.root.position.y = p.y;
      if (CAMERA_SOLID.has(p.kind)) cameraBlockers.push(cameraBlockerFor(model, `${p.kind}-${cameraBlockers.length}`));
      const meshes = model.root.getChildMeshes(false);
      if (STEPPED.has(p.kind) && p.collider) {
        terrainMeshes.push(...meshes);
        replacedColliders.push(p.collider);
      }
      for (const mesh of meshes) {
        mesh.isPickable = false;
        if (mesh.getClassName() !== 'InstancedMesh') mesh.receiveShadows = true;
        if (!NO_SHADOW.has(p.kind)) shadows.addShadowCaster(mesh, false);
      }
      if (p.kind === 'cloud') clouds.push(model.root);
      else for (const mesh of meshes) mesh.freezeWorldMatrix();
      continue;
    }
    if (procedural.has(p.kind) && isFarmKind(p.kind)) {
      farm.place(p as Placement & { kind: FarmKind });
      continue;
    }
    if (look?.place(p, shadows)) continue;
    fallback.place(p, shadows);
  }
  if (look) cameraBlockers.push(...look.cameraBlockers);

  // Bulk decoration never casts shadows: a thin-instance host is drawn whole in
  // the shadow pass, so one forest host would mean hundreds of trees there.
  for (const { kind, variant, items } of bulk.values()) {
    const hosts = library.createBulk(kind, variant, items);
    for (const host of hosts) {
      host.receiveShadows = true;
      host.freezeWorldMatrix();
      // Grass, flowers and crops vanish past ~90 m, where they'd only be specks.
      if (SMALL.has(kind)) host.addLODLevel(90, null);
    }
  }

  const lampMaterials = buildLamps(scene, world, plan, library, shadows);
  const lampPools = buildLampPools(scene, plan);
  return { lampMaterials, lampPools, clouds, cameraBlockers, terrainMeshes, replacedColliders, look };
}

/** Procedural lantern posts (until a world has a lamp model). */
function buildLamps(scene: Scene, world: WorldConfig, plan: TownPlan, library: AssetLibrary, shadows: ShadowGenerator): StandardMaterial[] {
  const glass = new StandardMaterial('lantern-glass', scene);
  glass.diffuseColor = color3(world.environment.lampColor).scale(0.3);
  glass.emissiveColor = color3(world.environment.lampColor);
  glass.specularColor.set(0, 0, 0);

  if (library.has('lamp')) {
    plan.lamps.forEach((l, i) => {
      const model = library.instantiate('lamp', `lamp-${i}`, i);
      if (!model) return;
      placeModel(model, { x: l.x, z: l.z, yaw: 0, fit: { height: 3.6 }, ref: model.ref });
      for (const m of model.root.getChildMeshes(false)) shadows.addShadowCaster(m, false);
    });
    return [glass];
  }

  const metal = new StandardMaterial('lantern-metal', scene);
  metal.diffuseColor = color3(world.look === 'solarpunk' ? '#e8e4dc' : world.buildingStyle.trimEmissive ? '#2a3150' : '#2b2622');
  metal.specularColor.set(0.15, 0.15, 0.15);

  const post = CreateCylinder('lamp-post', { diameterTop: 0.14, diameterBottom: 0.22, height: 3.3, tessellation: 8 }, scene);
  post.material = metal;
  const arm = CreateBox('lamp-arm', { width: 0.7, height: 0.08, depth: 0.08 }, scene);
  arm.material = metal;
  const cage = CreateBox('lamp-cage', { width: 0.42, height: 0.08, depth: 0.42 }, scene);
  cage.material = metal;
  const roof = CreateCylinder('lamp-roof', { diameterTop: 0, diameterBottom: 0.55, height: 0.3, tessellation: 4 }, scene);
  roof.material = metal;
  const pane = CreateBox('lamp-glass', { width: 0.34, height: 0.48, depth: 0.34 }, scene);
  pane.material = glass;
  const masters: [Mesh, number, number][] = [
    [post, 1.65, 0],
    [arm, 3.15, 0.3],
    [roof, 3.25, 0.55],
    [pane, 2.85, 0.55],
    [cage, 2.58, 0.55],
  ];
  for (const [m] of masters) {
    m.isVisible = false;
    m.isPickable = false;
    if (m !== pane) shadows.addShadowCaster(m, false);
  }
  plan.lamps.forEach((l, i) => {
    // Arm points toward the street centre-ish: away from the nearest... keep it simple, face the plaza.
    const yaw = Math.atan2(-l.x, -l.z);
    for (const [m, y, out] of masters) {
      const inst = m.createInstance(`${m.name}-${i}`);
      inst.position.set(l.x + Math.sin(yaw) * out, y, l.z + Math.cos(yaw) * out);
      inst.rotation.y = yaw + (m === arm ? Math.PI / 2 : m === roof ? Math.PI / 4 : 0);
      inst.freezeWorldMatrix();
    }
  });
  return [glass];
}

/** Solid things the camera must never end up inside. */
const CAMERA_SOLID = new Set<SceneryKind>([
  'house',
  'inn',
  'workshop',
  'tower',
  'windmill',
  'construction',
  'wall',
  'wall-gate',
  'wall-tower',
  'castle',
  'market-stall',
]);

/**
 * An invisible box matching a placed model's real size and orientation, for
 * the follow camera's occlusion ray. Works for any model placed with
 * placeModel (footprint centred on the root, standing on the ground).
 */
export function cameraBlockerFor(model: ModelInstance, name: string): Mesh {
  const k = model.root.scaling.x;
  const box = CreateBox(`camera-blocker-${name}`, { width: model.size.x * k, height: model.size.y * k, depth: model.size.z * k }, model.root.getScene());
  box.position.set(model.root.position.x, model.root.position.y + (model.size.y * k) / 2, model.root.position.z);
  box.rotation.y = model.root.rotation.y;
  box.isVisible = false;
  box.isPickable = false;
  box.computeWorldMatrix(true);
  box.freezeWorldMatrix();
  return box;
}

/** Soft additive circles of warm light under each lantern. */
function buildLampPools(scene: Scene, plan: TownPlan): StandardMaterial {
  const tex = new DynamicTexture('lamp-pool', { width: 128, height: 128 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  tex.hasAlpha = true;
  tex.update();

  const mat = new StandardMaterial('lamp-pool', scene);
  mat.diffuseColor.set(0, 0, 0);
  mat.specularColor.set(0, 0, 0);
  mat.emissiveTexture = tex;
  mat.opacityTexture = tex;
  mat.disableLighting = true;
  mat.alphaMode = 1; // additive
  mat.zOffset = -4;

  const pool = CreateGround('lamp-pool', { width: 9, height: 9 }, scene);
  pool.material = mat;
  pool.isVisible = false;
  pool.isPickable = false;
  plan.lamps.forEach((l, i) => {
    const inst = pool.createInstance(`lamp-pool-${i}`);
    inst.position.set(l.x, 0.06, l.z);
    inst.freezeWorldMatrix();
  });
  return mat;
}

/** Placeholder shapes for worlds without models (kept deliberately simple). */
function createFallbacks(scene: Scene, world: WorldConfig) {
  const style = world.buildingStyle;
  const env = world.environment;
  const mat = (name: string, hex: `#${string}`, emissive?: `#${string}`) => {
    const m = new StandardMaterial(`fallback-${name}`, scene);
    m.diffuseColor = color3(hex);
    m.specularColor.set(0.04, 0.04, 0.04);
    if (emissive) m.emissiveColor = color3(emissive);
    return m;
  };
  const wall = mat('wall', style.wallColor);
  const roof = mat('roof', style.roofColor);
  const trim = mat('trim', style.trimColor, style.trimEmissive);
  const foliage = mat('foliage', env.foliageColor);
  const trunk = mat('trunk', env.trunkColor);
  const rock = mat('rock', '#8a8580');

  const masters = new Map<string, Mesh>();
  const master = (key: string, make: () => Mesh, material: StandardMaterial) => {
    let m = masters.get(key);
    if (!m) {
      m = make();
      m.material = material;
      m.isVisible = false;
      m.isPickable = false;
      masters.set(key, m);
    }
    return m;
  };
  const unitBox = (key: string, material: StandardMaterial) => master(key, () => CreateBox(key, { size: 1 }, scene), material);

  const add = (m: Mesh, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, shadows: ShadowGenerator, cast = true) => {
    const inst = m.createInstance(`${m.name}-i`);
    inst.position.set(x, y, z);
    inst.scaling.set(sx, sy, sz);
    inst.rotation.y = yaw;
    inst.freezeWorldMatrix();
    if (cast) shadows.addShadowCaster(inst as unknown as AbstractMesh, false);
  };

  return {
    place(p: Placement, shadows: ShadowGenerator) {
      const w = p.fit.width ?? p.fit.height ?? 2;
      const d = p.fit.depth ?? w;
      switch (p.kind) {
        case 'house':
        case 'inn':
        case 'workshop':
        case 'construction': {
          const h = p.kind === 'inn' ? 7 : 5.5;
          add(unitBox('fb-wall', wall), p.x, h / 2, p.z, w * 0.9, h, d * 0.9, p.yaw, shadows);
          add(unitBox('fb-roof', roof), p.x, h + 0.6, p.z, w, 1.2, d, p.yaw, shadows);
          return;
        }
        case 'tower':
        case 'wall-tower':
        case 'windmill': {
          const h = p.fit.height ?? 12;
          const m = master('fb-tower', () => CreateCylinder('fb-tower', { diameter: 1, height: 1, tessellation: 10 }, scene), wall);
          add(m, p.x, h / 2, p.z, 5, h, 5, 0, shadows);
          return;
        }
        case 'wall':
          add(unitBox('fb-wallseg', trim), p.x, 2.5, p.z, w, 5, 3, p.yaw, shadows);
          return;
        case 'tree':
        case 'pine':
        case 'forest-tree':
        case 'forest-pine': {
          if (p.bulk && Math.max(Math.abs(p.x), Math.abs(p.z)) > 90) return; // keep placeholder worlds light
          const h = p.fit.height ?? 8;
          const t = master('fb-trunk', () => CreateCylinder('fb-trunk', { diameterTop: 0.25, diameterBottom: 0.4, height: 1, tessellation: 7 }, scene), trunk);
          const c = master('fb-canopy', () => CreateIcoSphere('fb-canopy', { radius: 0.5, subdivisions: 1, flat: true }, scene), foliage);
          add(t, p.x, h * 0.2, p.z, h / 7, h * 0.4, h / 7, 0, shadows);
          add(c, p.x, h * 0.6, p.z, h * 0.5, h * 0.6, h * 0.5, p.yaw, shadows);
          return;
        }
        case 'rock':
        case 'barrel':
        case 'crate':
        case 'market-stall': {
          const h = p.fit.height ?? 1;
          add(master('fb-rock', () => CreateIcoSphere('fb-rock', { radius: 0.5, subdivisions: 1, flat: true }, scene), rock), p.x, h / 2, p.z, h, h, h, p.yaw, shadows);
          return;
        }
        default:
          // Grass, flowers, clouds, hills, mountains, banners, crops, animals,
          // farm props the world didn't ask for: no placeholder.
          return;
      }
    },
  };
}
