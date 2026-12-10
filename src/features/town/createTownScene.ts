import {
  type AbstractMesh,
  Color4,
  ColorCurves,
  CreateBox,
  CreateCylinder,
  CreatePlane,
  CreateSphere,
  DirectionalLight,
  DynamicTexture,
  GlowLayer,
  HemisphericLight,
  ImageProcessingConfiguration,
  type Mesh,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@/engine/babylon';
import { AssetLibrary, type ModelInstance, placeModel } from '@/engine/assets/AssetLibrary';
import { type PostFx, createPostFx } from '@/engine/render/postFx';
import { addWind } from '@/engine/render/wind';
import { type DriftKind, createDrift } from '@/engine/render/ambientParticles';
import { createWaterSurface } from '@/engine/render/water';
import { type Surface, createFootsteps } from '@/engine/audio/footsteps';
import { createSceneAudio } from '@/engine/audio/sceneAudio';
import { type LoopHandle, sound } from '@/engine/audio/soundEngine';
import { type SkyKeyframe, type SkyState, currentHour, skyAt } from '@/engine/environment/dayCycle';
import { activeTrigger } from '@/engine/interactions/proximity';
import type { ManagedScene, SceneFactory } from '@/engine/scene/types';
import type { PlaceHooks } from '@/features/places/types';
import { MeshTerrain } from '@/engine/movement/meshTerrain';
import { createPlayer } from '@/features/avatar/player';
import type { AssetKey, WorldConfig } from '@/types/world';
import { color3, color4 } from '@/utils/color';
import { buildGround } from './scene/ground';
import { buildScenery, cameraBlockerFor } from './scene/scenery';
import { createSky } from './scene/sky';
import { createVillagers } from './scene/villagers';
import { buildWhimsy } from './scene/whimsy';
import { createSolarpunkLook, solarpunkBuilding, solarpunkLandmark } from './scene/solarpunk';
import { type StorybookLook, createStorybookLook, storybookBuilding, storybookFountain } from './scene/storybook';
import { type BuildingDefinition, type BuildingId, TOWN_LAYOUT, doorPoint, facingYaw } from './townLayout';
import { LANDMARK, buildingColliders, doorTriggers, townBounds, townPlan } from './townPlan';

declare global {
  interface Window {
    /** Dev-only debug handle for the running town (see townSceneFactory). */
    __town?: {
      position: { x: number; z: number; y?: number };
      yaw: number;
      activeDoor: string | null;
      cameraRadius: number;
      scene: Scene;
      terrain?: unknown;
      setHour: (hour: number) => void;
      overview: (alpha: number, beta: number, radius: number, target?: [number, number, number]) => void;
    };
  }
}

/** How the town talks to the React HUD around it. */
export type TownSceneHooks = PlaceHooks;

/** Enterable buildings whose models have front steps, walked on as real geometry. */
const STEPPED_BUILDINGS = new Set<BuildingId>(['library', 'music-room']);

/** Where the avatar starts: the town gate, or just outside a building it left. */
function spawnPoint(from?: BuildingId): { x: number; z: number; yaw: number } {
  const building = from && TOWN_LAYOUT.buildings.find((b) => b.id === from && b.enabled);
  if (building) {
    const [x, z] = doorPoint(building, 2.4);
    // Facing away from the door, toward the square.
    return { x, z, yaw: facingYaw(building) };
  }
  const [x, z] = TOWN_LAYOUT.spawnPoint;
  return { x, z, yaw: 0 };
}

/** Shadows are rendered in a box this big around the player (metres). */
const SHADOW_RANGE = 55;

/**
 * The town scene: the shared town plan dressed in the selected world's
 * models, with a walkable avatar, third-person camera, collisions, door
 * prompts, villagers and lighting that follows the time of day.
 *
 * Every model slot uses the world's GLBs if they exist and simple
 * placeholder geometry if not, so any world is playable before its art is in.
 */
export interface TownSceneOptions {
  /** Start just outside this building's door (coming back out of it). */
  spawnAt?: BuildingId;
}

export function townSceneFactory(world: WorldConfig, hooks: TownSceneHooks = {}, options: TownSceneOptions = {}): SceneFactory {
  return async (engine) => {
    const scene = new Scene(engine);
    const env = world.environment;
    const canvas = engine.getRenderingCanvas();
    if (!canvas) throw new Error('Engine has no canvas');

    scene.clearColor = color4(env.skyColor);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogColor = color3(env.fogColor);
    scene.fogDensity = env.fogDensity;
    // No pointer-move picking needed; saves CPU every frame.
    scene.skipPointerMovePicking = true;
    // Filmic tone mapping: richer colours and softer highlights.
    const ip = scene.imageProcessingConfiguration;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = 1.15;
    ip.contrast = 1.12;
    if (world.colorGrade) {
      // A soft vignette and gently aged colours ("old storybook").
      ip.vignetteEnabled = true;
      ip.vignetteWeight = world.colorGrade.vignette;
      ip.vignetteColor = new Color4(0.08, 0.05, 0.03, 0);
      ip.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;
      const curves = new ColorCurves();
      curves.globalSaturation = world.colorGrade.saturation;
      curves.globalHue = 40;
      curves.globalDensity = world.colorGrade.warmth;
      curves.shadowsHue = 30;
      curves.shadowsDensity = world.colorGrade.warmth;
      ip.colorCurves = curves;
      ip.colorCurvesEnabled = true;
    }

    // Lighting (values are set by the day cycle below)
    const ambient = new HemisphericLight('ambient', new Vector3(0, 1, 0), scene);
    const sun = new DirectionalLight('sun', new Vector3(...env.sunDirection).normalize(), scene);
    sun.autoUpdateExtends = false;
    sun.orthoLeft = -SHADOW_RANGE;
    sun.orthoRight = SHADOW_RANGE;
    sun.orthoTop = SHADOW_RANGE;
    sun.orthoBottom = -SHADOW_RANGE;
    sun.shadowMinZ = 1;
    sun.shadowMaxZ = 260;

    const shadows = new ShadowGenerator(2048, sun);
    shadows.usePercentageCloserFiltering = true;
    shadows.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    shadows.bias = 0.0015;
    shadows.normalBias = 0.02;
    shadows.darkness = 0.4;

    const glow = new GlowLayer('glow', scene, { mainTextureRatio: 0.5, blurKernelSize: 48 });

    const library = await AssetLibrary.load(scene, world.assets, hooks.onProgress);
    const materials = createMaterials(scene, world);
    const plan = townPlan();

    const rural = library.has('crop') || (world.proceduralProps ?? []).includes('crop') || world.laneSurface === 'dirt';
    buildGround(scene, world, plan.streets, rural ? plan.fields : []);
    const look = world.look === 'storybook' ? createStorybookLook(scene, glow) : world.look === 'solarpunk' ? createSolarpunkLook(scene, glow) : null;
    if (look && world.look === 'storybook') storybookFountain(scene, glow, shadows, look);
    else if (look) solarpunkLandmark(scene, glow, shadows, look);
    const wellModel = !look && buildLandmark(scene, library, materials, shadows);
    const blockers: AbstractMesh[] = [];
    // Per enabled building (same order as buildingColliders()): its meshes if
    // it has steps and is walked on as terrain, else null.
    const mainBuildingTerrain: (AbstractMesh[] | null)[] = [];
    for (const building of TOWN_LAYOUT.buildings) {
      if (!building.enabled) continue;
      const { sign, model } = buildBuilding(scene, world, building, library, materials, shadows, look);
      glow.addExcludedMesh(sign);
      mainBuildingTerrain.push(model && STEPPED_BUILDINGS.has(building.id) ? model.root.getChildMeshes(false) : null);
      if (model) {
        blockers.push(cameraBlockerFor(model, building.id));
        continue;
      }
      const { width, depth, height } = building.size;
      blockers.push(
        cameraBlocker(
          building.id,
          CreateBox(`${building.id}-blocker`, { width, depth, height: height * 1.2 }, scene),
          building.position[0],
          building.position[1],
          facingYaw(building),
        ),
      );
    }
    const scenery = buildScenery(scene, world, plan, library, shadows, look);
    // Only lantern glass glows; otherwise the glow pass would redraw every mesh.
    for (const m of scene.meshes) if (m.material && scenery.lampMaterials.includes(m.material as StandardMaterial)) glow.addIncludedOnlyMesh(m as Mesh);

    const whimsy = world.enchantments ? buildWhimsy(scene, glow, shadows, plan, world.enchantments) : null;
    if (whimsy) blockers.push(...whimsy.cameraBlockers);

    // Sky and time of day
    const sky = createSky(scene, { sun, ambient }, glow, scenery.lampMaterials, scenery.lampPools, env.lampColor);
    blockers.push(...scenery.cameraBlockers);
    const fixedLook = (): SkyState => {
      const state = skyAt([staticKeyframe(world)], 12);
      const d = new Vector3(...env.sunDirection).normalize().scale(-1);
      return { ...state, lightFrom: [d.x, d.y, d.z], sunFrom: [d.x, d.y, d.z], isNight: false };
    };
    let hourOverride: number | null = null;
    // 0 by day, 1 in deep night: fades the night-time enchantments in and out.
    let night = 0;
    const applySky = () => {
      const state = world.dayCycle ? skyAt(world.dayCycle, hourOverride ?? currentHour()) : fixedLook();
      sky.apply(state);
      night = Math.min(1, Math.max(state.stars, state.lampGlow * 0.6));
      postFx?.setShaftStrength(1 - 0.75 * night);
      // Birdsong and a breeze by day, crickets by night.
      ambience?.forest.setVolume(0.55 + 0.25 * (1 - night), 4);
      ambience?.birds.setVolume(0.5 * (1 - night) ** 2, 4);
      ambience?.crickets.setVolume(0.45 * night, 4);
      drift?.setAmount(1 - 0.75 * night);
    };
    let postFx: PostFx | null = null;
    let ambience: { forest: LoopHandle; birds: LoopHandle; crickets: LoopHandle } | null = null;
    let drift: ReturnType<typeof createDrift> | null = null;
    applySky();
    // The clock moves slowly; refreshing every 20 s is plenty.
    const skyTimer = window.setInterval(applySky, 20_000);

    // Avatar, camera, controls. Buildings with steps are walked on as real
    // geometry (terrain); everything else uses its simple 2D collider.
    const replaced = new Set(scenery.replacedColliders);
    const colliders = [
      ...buildingColliders().filter((_, i) => !mainBuildingTerrain[i]),
      ...plan.colliders.filter((c) => !replaced.has(c)),
      ...(whimsy?.colliders ?? []),
    ];
    const terrain = new MeshTerrain([...scenery.terrainMeshes, ...mainBuildingTerrain.flatMap((m) => m ?? [])]);
    const spawn = spawnPoint(options.spawnAt);
    const player = createPlayer(scene, canvas, world, library, shadows, {
      spawn: { x: spawn.x, z: spawn.z },
      yaw: spawn.yaw,
      colliders,
      bounds: townBounds(),
      terrain,
      onAction: (action) => {
        if (action === 'interact' && activeDoor) {
          sound.play('door-open', { volume: 0.5 });
          hooks.onInteract?.(activeDoor.id);
        }
        if (action === 'toggle-run') hooks.onRunModeChange?.(player.controls.alwaysRun);
      },
    });
    const { motion, rig, camera } = player;
    // The avatar takes part in the glow pass as a dark occluder, so lamps glow behind you, not through you.
    for (const m of rig.root.getChildMeshes(false)) glow.addIncludedOnlyMesh(m as Mesh);
    camera.camera.maxZ = 1600;
    postFx = createPostFx(scene, camera.camera, { lightShafts: [{ mesh: sky.disc, strength: 1 }], aoRadius: 2, bloom: 0.1 });
    postFx.setShaftStrength(1 - 0.75 * night);

    // A breeze through the leaves, grass and flowers.
    const wind = addWind(scene);

    // Sound: the town's ambience, and footsteps on whatever is underfoot.
    const audio = createSceneAudio(camera.camera);
    ambience = {
      forest: audio.loop('amb-forest', { volume: 0.55 + 0.25 * (1 - night), crossfade: 3 }),
      birds: audio.loop('amb-birds', { volume: 0.5 * (1 - night) ** 2, crossfade: 3 }),
      crickets: audio.loop('amb-crickets', { volume: 0.45 * night, crossfade: 2 }),
    };
    // Each world has its own music: an old wistful air, a café waltz, an airy garden.
    audio.music(world.look === 'storybook' ? 'storybook' : world.look === 'solarpunk' ? 'garden' : 'town');

    // Water at the heart of the square: the old well's dark surface and trickle,
    // or the fountain's splash in the newer quarters.
    const well = look
      ? null
      : wellModel
        ? createWaterSurface(scene, { name: 'well-water', radius: 1.0, x: 0, y: 0.95, z: 0 })
        : createWaterSurface(scene, { name: 'well-water', radius: LANDMARK.radius - 0.15, x: 0, y: 0.78, z: 0 });
    audio.water(look ? { at: { x: 0, y: 1.6, z: 0 }, kind: 'fountain', volume: world.look === 'solarpunk' ? 0.55 : 0.8 } : { at: { x: 0, y: 1, z: 0 }, kind: 'well', volume: 1 });
    // Leaves, petals or seed fluff on the breeze, thinner at night.
    const driftKind: DriftKind = world.look === 'storybook' ? 'petals' : world.look === 'solarpunk' ? 'seeds' : 'leaves';
    drift = createDrift(scene, driftKind);
    drift.setAmount(1 - 0.75 * night);
    const laneSurface: Surface = world.laneSurface === 'dirt' ? 'dirt' : 'stone';
    const surfaceAt = (x: number, z: number, y: number): Surface => {
      if (y > 0.25) return 'stone';
      if (Math.hypot(x, z) < TOWN_LAYOUT.plazaRadius + 0.3) return 'stone';
      for (const street of plan.streets) {
        const half = street.width / 2 + 0.2;
        for (let i = 0; i < street.points.length - 1; i++) {
          const [ax, az] = street.points[i]!;
          const [bx, bz] = street.points[i + 1]!;
          const dx = bx - ax;
          const dz = bz - az;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
          if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < half) return street.surface === 'main' ? 'stone' : laneSurface;
        }
      }
      return 'grass';
    };
    const footsteps = createFootsteps(surfaceAt);
    // Tree crowns: the camera glides in front of them rather than into the leaves.
    const crown = world.look ? { at: 0.8, r: 0.32 } : { at: 0.62, r: 0.33 };
    camera.setSoftObstacles(
      plan.placements
        .filter((p) => (p.kind === 'tree' || p.kind === 'pine' || p.kind === 'forest-tree' || p.kind === 'forest-pine') && Math.max(Math.abs(p.x), Math.abs(p.z)) < 110)
        .map((p) => {
          const h = p.fit.height ?? 7;
          const pine = p.kind === 'pine' || p.kind === 'forest-pine';
          return { x: p.x, y: h * (pine ? 0.45 : crown.at), z: p.z, r: h * (pine ? 0.24 : crown.r) };
        }),
    );

    const villagers = createVillagers(plan.villagers, library, shadows);

    const doors = doorTriggers();
    let activeDoor: (typeof doors)[number] | null = null;

    // Shadow box follows the player, snapped to whole texels so edges don't shimmer.
    const texel = (SHADOW_RANGE * 2) / 2048;
    const updateShadowBox = () => {
      const p = rig.root.position;
      const cx = Math.round(p.x / texel) * texel;
      const cz = Math.round(p.z / texel) * texel;
      sun.position = new Vector3(cx, 0, cz).subtract(sun.direction.scale(150));
    };

    let time = 0;
    const tick = scene.onBeforeRenderObservable.add(() => {
      // Clamp so a background tab returning doesn't teleport the avatar.
      const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
      time += dt;
      player.update(dt, blockers);
      footsteps.update(dt, player.isPinned ? 0 : motion.speed, motion.position.x, motion.y, motion.position.z);
      audio.update();
      well?.update(dt);
      drift?.update(motion.position);
      villagers.update(dt, motion.position);
      whimsy?.update(dt, time, night);
      scenery.look?.update(dt, time, night);
      updateShadowBox();
      sky.follow(camera.camera.position);
      scenery.clouds.forEach((c, i) => {
        c.position.x += dt * (0.6 + (i % 3) * 0.25);
        if (c.position.x > 280) c.position.x = -280;
      });

      const door = activeTrigger(motion.position, doors, activeDoor);
      if (door !== activeDoor) {
        activeDoor = door;
        hooks.onPromptChange?.(door ? { id: door.id, action: `enter the ${door.label}` } : null);
      }
    });

    // Read-only handle for debugging and automated checks (dev builds only).
    const debug = {
      followCamera: camera,
      blockers: blockers,
      player,
      get position() {
        return { ...motion.position, y: motion.y };
      },
      get yaw() {
        return motion.yaw;
      },
      get activeDoor() {
        return activeDoor?.id ?? null;
      },
      get cameraRadius() {
        return camera.camera.radius;
      },
      scene,
      terrain,
      setHour: (hour: number) => {
        hourOverride = hour;
        applySky();
      },
      /** Detach the camera from the avatar for overview shots. */
      overview: (alpha: number, beta: number, radius: number, target?: [number, number, number]) => {
        player.freezeCamera();
        const c = camera.camera;
        c.upperRadiusLimit = 600;
        c.upperBetaLimit = 1.55;
        c.lowerBetaLimit = 0.05;
        c.alpha = alpha;
        c.beta = beta;
        c.radius = radius;
        if (target) c.target.set(...target);
      },
    };
    if (import.meta.env.DEV) window.__town = debug;
    void time;

    const managed: ManagedScene = {
      scene,
      dispose: () => {
        if (window.__town === debug) delete window.__town;
        window.clearInterval(skyTimer);
        tick.remove();
        villagers.dispose();
        // Sound first, so nothing below can leave the town's birds singing in the next place.
        audio.dispose();
        postFx?.dispose();
        wind.dispose();
        sky.dispose();
        player.dispose();
        library.dispose();
        scene.dispose();
      },
    };
    return managed;
  };
}

/** Which palette each main building gets in the storybook look. */
const BUILDING_VARIANTS: Record<BuildingId, number> = { library: 3, 'music-room': 7, gallery: 10, cinema: 1 };

/** A one-keyframe "day cycle" for worlds that keep a fixed look. */
function staticKeyframe(world: WorldConfig): SkyKeyframe {
  const e = world.environment;
  return {
    hour: 12,
    skyTop: e.skyColor,
    skyHorizon: e.fogColor,
    fogColor: e.fogColor,
    fogDensity: e.fogDensity * 0.5,
    lightColor: e.sunColor,
    lightIntensity: e.sunIntensity,
    ambientColor: e.ambientColor,
    ambientIntensity: e.ambientIntensity,
    lampGlow: world.buildingStyle.trimEmissive ? 1 : 0.5,
    stars: 0,
  };
}

/**
 * Invisible, simplified stand-in that only exists for the camera's occlusion
 * ray. Walking collisions use the 2D colliders in the town plan instead.
 */
function cameraBlocker(id: string, mesh: Mesh, x: number, z: number, yaw: number): Mesh {
  mesh.name = `camera-blocker-${id}`;
  mesh.isVisible = false;
  mesh.isPickable = false;
  mesh.position.set(x, mesh.getBoundingInfo().boundingBox.extendSize.y, z);
  mesh.rotation.y = yaw;
  mesh.computeWorldMatrix(true);
  mesh.freezeWorldMatrix();
  return mesh;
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

/** Place a model from the library, or return false so the caller builds a placeholder. */
function tryModel(
  library: AssetLibrary,
  shadows: ShadowGenerator,
  key: AssetKey,
  name: string,
  placement: Parameters<typeof placeModel>[1],
): ModelInstance | null {
  const model = library.instantiate(key, name);
  if (!model) return null;
  placeModel(model, { ...placement, ref: library.ref(key) });
  for (const mesh of model.root.getChildMeshes(false)) {
    // Instances share their source mesh's shadow settings.
    if (mesh.getClassName() !== 'InstancedMesh') mesh.receiveShadows = true;
    mesh.isPickable = false;
    shadows.addShadowCaster(mesh, false);
  }
  model.root.getChildMeshes(false).forEach((m) => m.freezeWorldMatrix());
  return model;
}

/** The well in the square; true if the real model was used (else a simple basin). */
function buildLandmark(scene: Scene, library: AssetLibrary, materials: TownMaterials, shadows: ShadowGenerator): boolean {
  const fit = { width: LANDMARK.radius * 2, depth: LANDMARK.radius * 2 };
  if (tryModel(library, shadows, 'landmark', 'landmark', { x: 0, z: 0, yaw: 0, fit })) return true;

  const basin = CreateCylinder('landmark-basin', { diameter: LANDMARK.radius * 2, height: 0.8, tessellation: 32 }, scene);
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
  return false;
}

function buildBuilding(
  scene: Scene,
  world: WorldConfig,
  building: BuildingDefinition,
  library: AssetLibrary,
  materials: TownMaterials,
  shadows: ShadowGenerator,
  look: StorybookLook | null = null,
): { sign: Mesh; model: ModelInstance | null } {
  const { width, depth, height } = building.size;
  const yaw = facingYaw(building);
  if (look && !library.has(`building-${building.id}` as AssetKey)) {
    const build = world.look === 'solarpunk' ? solarpunkBuilding : storybookBuilding;
    build(scene, look, building.position[0], building.position[1], yaw, width, depth, BUILDING_VARIANTS[building.id], shadows);
    const sign = createSign(scene, world, building.name);
    sign.position.set(
      building.position[0] + Math.sin(yaw) * (depth / 2 + 1.3),
      4.0,
      building.position[1] + Math.cos(yaw) * (depth / 2 + 1.3),
    );
    sign.rotation.y = yaw + Math.PI;
    return { sign, model: null };
  }
  const key = `building-${building.id}` as AssetKey;
  const placed = tryModel(library, shadows, key, `building-${building.id}`, {
    x: building.position[0],
    z: building.position[1],
    yaw,
    fit: { width, depth },
  });
  if (placed) {
    // Models come without our labels: hang the sign over the door.
    const sign = createSign(scene, world, building.name);
    sign.position.set(
      building.position[0] + Math.sin(yaw) * (depth / 2 + 0.35),
      Math.min(height * 0.45, 5.2),
      building.position[1] + Math.cos(yaw) * (depth / 2 + 0.35),
    );
    sign.rotation.y = yaw + Math.PI;
    return { sign, model: placed };
  }

  const root = new TransformNode(`building-${building.id}`, scene);
  root.position.set(building.position[0], 0, building.position[1]);
  root.rotation.y = yaw;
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
  return { sign, model: null };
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

