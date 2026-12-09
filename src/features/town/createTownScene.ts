import {
  ArcRotateCamera,
  CreateBox,
  CreateCylinder,
  CreateGround,
  CreateIcoSphere,
  CreatePlane,
  CreateSphere,
  DirectionalLight,
  DynamicTexture,
  GlowLayer,
  HemisphericLight,
  type Mesh,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@/engine/babylon';
import type { ManagedScene, SceneFactory } from '@/engine/scene/types';
import type { WorldConfig } from '@/types/world';
import { color3, color4 } from '@/utils/color';
import { createRandom } from '@/utils/random';
import { type BuildingDefinition, TOWN_LAYOUT, facingYaw } from './townLayout';

/**
 * Milestone 1 town: a compact, fully procedural placeholder town built from
 * the shared layout and the selected world's colours and lighting.
 *
 * Milestone 2 replaces the orbit camera with the avatar + third-person
 * follow camera and swaps placeholder geometry for licensed GLB models.
 */
export function townSceneFactory(world: WorldConfig): SceneFactory {
  return async (engine) => {
    const scene = new Scene(engine);
    const env = world.environment;

    scene.clearColor = color4(env.skyColor);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogColor = color3(env.fogColor);
    scene.fogDensity = env.fogDensity;
    // No pointer-move picking needed yet; saves CPU every frame.
    scene.skipPointerMovePicking = true;

    // Camera (temporary preview camera; replaced by the follow camera in M2).
    const camera = new ArcRotateCamera('preview-camera', -Math.PI / 2, 1.05, 62, new Vector3(0, 2, 2), scene);
    camera.lowerRadiusLimit = 18;
    camera.upperRadiusLimit = 85;
    camera.lowerBetaLimit = 0.35;
    camera.upperBetaLimit = 1.38;
    camera.wheelDeltaPercentage = 0.01;
    camera.panningSensibility = 0;
    camera.attachControl(true);

    // Lighting
    const ambient = new HemisphericLight('ambient', new Vector3(0, 1, 0), scene);
    ambient.diffuse = color3(env.ambientColor);
    ambient.groundColor = color3(env.groundColor).scale(0.6);
    ambient.intensity = env.ambientIntensity;

    const sun = new DirectionalLight('sun', new Vector3(...env.sunDirection).normalize(), scene);
    sun.diffuse = color3(env.sunColor);
    sun.intensity = env.sunIntensity;
    sun.position = sun.direction.scale(-60);

    const shadows = new ShadowGenerator(2048, sun);
    shadows.usePercentageCloserFiltering = true;
    shadows.bias = 0.002;

    const glow = new GlowLayer('glow', scene, { mainTextureRatio: 0.5 });
    glow.intensity = world.buildingStyle.trimEmissive ? 0.9 : 0.6;

    const materials = createMaterials(scene, world);

    // Ground, plaza and paths
    // Oversized so its edge disappears into the fog.
    const groundSize = 400;
    const ground = CreateGround('ground', { width: groundSize, height: groundSize }, scene);
    ground.material = materials.ground;
    ground.receiveShadows = true;

    const plaza = CreateCylinder(
      'plaza',
      { diameter: TOWN_LAYOUT.plazaRadius * 2, height: 0.08, tessellation: 48 },
      scene,
    );
    plaza.position.y = 0.04;
    plaza.material = materials.plaza;
    plaza.receiveShadows = true;

    buildLandmark(scene, materials, shadows);

    for (const building of TOWN_LAYOUT.buildings) {
      buildPath(scene, building, materials.path);
      if (building.enabled) {
        buildBuilding(scene, world, building, materials, shadows);
      }
    }
    buildPath(scene, { position: TOWN_LAYOUT.spawnPoint, size: { depth: 0 } }, materials.path);

    buildVegetationAndLamps(scene, materials, shadows);

    const managed: ManagedScene = {
      scene,
      dispose: () => scene.dispose(),
    };
    return managed;
  };
}

type TownMaterials = ReturnType<typeof createMaterials>;

function createMaterials(scene: Scene, world: WorldConfig) {
  const env = world.environment;
  const style = world.buildingStyle;

  const mat = (name: string, hex: `#${string}`, opts: { emissive?: `#${string}`; specular?: number } = {}) => {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = color3(hex);
    m.specularColor = color3('#ffffff').scale(opts.specular ?? 0.05);
    if (opts.emissive) m.emissiveColor = color3(opts.emissive);
    // Shared materials never change at runtime; freezing skips per-frame checks.
    m.freeze();
    return m;
  };

  return {
    ground: mat('ground', env.groundColor),
    plaza: mat('plaza', env.plazaColor),
    path: mat('path', env.pathColor),
    wall: mat('wall', style.wallColor, { specular: style.roofShape === 'flat' ? 0.3 : 0.05 }),
    roof: mat('roof', style.roofColor, { specular: 0.15 }),
    trim: mat('trim', style.trimColor, style.trimEmissive ? { emissive: style.trimEmissive } : {}),
    door: mat('door', '#2b211b'),
    lamp: mat('lamp', env.lampColor, { emissive: env.lampColor }),
    post: mat('post', style.trimEmissive ? '#2a3150' : '#2e2a26'),
    foliage: mat('foliage', env.foliageColor),
    trunk: mat('trunk', env.trunkColor),
  };
}

function buildLandmark(scene: Scene, materials: TownMaterials, shadows: ShadowGenerator): void {
  const basin = CreateCylinder('landmark-basin', { diameter: 5, height: 0.8, tessellation: 32 }, scene);
  basin.position.y = 0.4;
  basin.material = materials.trim;

  const column = CreateCylinder(
    'landmark-column',
    { diameterTop: 0.6, diameterBottom: 1.1, height: 3.2, tessellation: 16 },
    scene,
  );
  column.position.y = 2.4;
  column.material = materials.wall;

  const light = CreateSphere('landmark-light', { diameter: 0.9, segments: 12 }, scene);
  light.position.y = 4.3;
  light.material = materials.lamp;

  shadows.addShadowCaster(basin);
  shadows.addShadowCaster(column);
}

function buildPath(
  scene: Scene,
  building: Pick<BuildingDefinition, 'position'> & { size: { depth: number } },
  material: StandardMaterial,
): void {
  const [x, z] = building.position;
  const distance = Math.hypot(x, z) - building.size.depth / 2;
  const length = distance - TOWN_LAYOUT.plazaRadius + 1;
  if (length <= 0) return;

  const yaw = facingYaw(building);
  const mid = TOWN_LAYOUT.plazaRadius - 0.5 + length / 2;
  const path = CreateBox('path', { width: 3.2, height: 0.06, depth: length }, scene);
  // Mid-point measured outward from the plaza centre toward the building.
  path.position.set(-Math.sin(yaw) * mid, 0.03, -Math.cos(yaw) * mid);
  path.rotation.y = yaw;
  path.material = material;
  path.receiveShadows = true;
  path.freezeWorldMatrix();
}

function buildBuilding(
  scene: Scene,
  world: WorldConfig,
  building: BuildingDefinition,
  materials: TownMaterials,
  shadows: ShadowGenerator,
): void {
  const { width, depth, height } = building.size;
  const root = new TransformNode(`building-${building.id}`, scene);
  root.position.set(building.position[0], 0, building.position[1]);
  root.rotation.y = facingYaw(building);
  root.metadata = { buildingId: building.id };

  const parts: Mesh[] = [];
  const add = (mesh: Mesh) => {
    mesh.parent = root;
    parts.push(mesh);
    return mesh;
  };

  const walls = add(CreateBox(`${building.id}-walls`, { width, depth, height }, scene));
  walls.position.y = height / 2;
  walls.material = materials.wall;

  const band = add(CreateBox(`${building.id}-band`, { width: width + 0.3, depth: depth + 0.3, height: 0.45 }, scene));
  band.position.y = height;
  band.material = materials.trim;

  const roof = add(buildRoof(scene, world, building));
  roof.material = materials.roof;

  // Door on local +z, which faces the plaza.
  const door = add(CreateBox(`${building.id}-door`, { width: 2.2, height: 3.2, depth: 0.3 }, scene));
  door.position.set(0, 1.6, depth / 2 + 0.05);
  door.material = materials.door;

  const doorFrame = add(CreateBox(`${building.id}-door-frame`, { width: 2.8, height: 3.6, depth: 0.2 }, scene));
  doorFrame.position.set(0, 1.8, depth / 2 + 0.01);
  doorFrame.material = materials.trim;

  const sign = add(createSign(scene, world, building.name));
  sign.position.set(0, 4.4, depth / 2 + 0.25);

  for (const mesh of parts) {
    mesh.receiveShadows = true;
    if (mesh !== sign) shadows.addShadowCaster(mesh);
  }
}

function buildRoof(scene: Scene, world: WorldConfig, building: BuildingDefinition): Mesh {
  const { width, depth, height } = building.size;
  switch (world.buildingStyle.roofShape) {
    case 'gable': {
      // Triangular prism: a 3-sided cylinder laid along the building's width.
      const radius = (depth / 2 / Math.cos(Math.PI / 6)) * 1.08;
      const roof = CreateCylinder(
        `${building.id}-roof`,
        { diameter: radius * 2, height: width + 0.8, tessellation: 3 },
        scene,
      );
      roof.rotation.z = Math.PI / 2;
      roof.position.y = height + radius / 2;
      return roof;
    }
    case 'flat': {
      const roof = CreateBox(`${building.id}-roof`, { width: width + 0.8, depth: depth + 0.8, height: 0.35 }, scene);
      roof.position.y = height + 0.35;
      return roof;
    }
    case 'dome': {
      const diameter = Math.min(width, depth) * 0.85;
      const roof = CreateSphere(`${building.id}-roof`, { diameter, segments: 24 }, scene);
      // Lower half sits inside the walls, leaving a dome on top.
      roof.position.y = height;
      return roof;
    }
  }
}

function createSign(scene: Scene, world: WorldConfig, label: string): Mesh {
  const texture = new DynamicTexture(`sign-${label}`, { width: 512, height: 128 }, scene, true);
  const ctx = texture.getContext();
  ctx.fillStyle = world.ui.surface;
  ctx.fillRect(0, 0, 512, 128);
  texture.drawText(label, null, 84, '600 60px Georgia, "Times New Roman", serif', world.ui.text, null, true, true);

  const material = new StandardMaterial(`sign-${label}`, scene);
  material.diffuseTexture = texture;
  material.emissiveColor = color3('#ffffff').scale(0.45);
  material.specularColor = color3('#000000');

  const sign = CreatePlane(`sign-${label}`, { width: 4.8, height: 1.2 }, scene);
  // Planes face -z by default; turn it so the readable side faces the plaza (+z).
  sign.rotation.y = Math.PI;
  sign.material = material;
  return sign;
}

function buildVegetationAndLamps(scene: Scene, materials: TownMaterials, shadows: ShadowGenerator): void {
  // Master meshes are hidden; everything visible is a cheap GPU instance.
  const trunk = CreateCylinder('tree-trunk', { diameterTop: 0.35, diameterBottom: 0.5, height: 2.4, tessellation: 8 }, scene);
  trunk.material = materials.trunk;
  trunk.isVisible = false;
  const canopy = CreateIcoSphere('tree-canopy', { radius: 1.8, subdivisions: 2, flat: true }, scene);
  canopy.material = materials.foliage;
  canopy.isVisible = false;
  shadows.addShadowCaster(trunk);
  shadows.addShadowCaster(canopy);

  const post = CreateCylinder('lamp-post', { diameter: 0.18, height: 3.2, tessellation: 8 }, scene);
  post.material = materials.post;
  post.isVisible = false;
  const bulb = CreateSphere('lamp-bulb', { diameter: 0.5, segments: 8 }, scene);
  bulb.material = materials.lamp;
  bulb.isVisible = false;

  const random = createRandom(20261209);
  const blocked = (x: number, z: number) => {
    if (Math.hypot(x, z) < TOWN_LAYOUT.plazaRadius + 3) return true;
    for (const b of TOWN_LAYOUT.buildings) {
      const r = Math.max(b.size.width, b.size.depth) / 2 + 3;
      if (Math.hypot(x - b.position[0], z - b.position[1]) < r) return true;
      // Keep the straight path from the plaza to each door clear.
      if (distanceToSegment(x, z, 0, 0, b.position[0], b.position[1]) < 3.5) return true;
    }
    return distanceToSegment(x, z, 0, 0, TOWN_LAYOUT.spawnPoint[0], TOWN_LAYOUT.spawnPoint[1]) < 3.5;
  };

  let placed = 0;
  for (let attempt = 0; attempt < 400 && placed < 46; attempt++) {
    const x = (random() * 2 - 1) * (TOWN_LAYOUT.extent + 8);
    const z = (random() * 2 - 1) * (TOWN_LAYOUT.extent + 8);
    if (blocked(x, z)) continue;
    const scale = 0.8 + random() * 0.6;
    const t = trunk.createInstance(`tree-trunk-${placed}`);
    t.position.set(x, 1.2 * scale, z);
    t.scaling.setAll(scale);
    const c = canopy.createInstance(`tree-canopy-${placed}`);
    c.position.set(x, 3.6 * scale, z);
    c.scaling.setAll(scale);
    c.rotation.y = random() * Math.PI;
    t.freezeWorldMatrix();
    c.freezeWorldMatrix();
    placed++;
  }

  // Lamps ring the plaza.
  const lampCount = 8;
  for (let i = 0; i < lampCount; i++) {
    const angle = (i / lampCount) * Math.PI * 2 + Math.PI / lampCount;
    const r = TOWN_LAYOUT.plazaRadius + 0.8;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const p = post.createInstance(`lamp-post-${i}`);
    p.position.set(x, 1.6, z);
    const b = bulb.createInstance(`lamp-bulb-${i}`);
    b.position.set(x, 3.3, z);
    p.freezeWorldMatrix();
    b.freezeWorldMatrix();
  }
}

function distanceToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lengthSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}
