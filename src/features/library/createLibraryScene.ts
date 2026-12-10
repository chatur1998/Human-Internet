import { createPostFx } from '@/engine/render/postFx';
import { createDustMotes } from '@/engine/render/ambientParticles';
import { type Surface, createFootsteps } from '@/engine/audio/footsteps';
import { createSceneAudio } from '@/engine/audio/sceneAudio';
import { sound } from '@/engine/audio/soundEngine';
import {
  type AbstractMesh,
  Color3,
  Color4,
  CreateBox,
  CreateCylinder,
  CreateGround,
  CreatePlane,
  CreateTube,
  DirectionalLight,
  GlowLayer,
  HemisphericLight,
  ImageProcessingConfiguration,
  Matrix,
  Mesh,
  PointLight,
  Quaternion,
  Scene,
  ShadowGenerator,
  type StandardMaterial,
  Vector3,
  Vector4,
  VertexBuffer,
  VertexData,
} from '@/engine/babylon';
import { AssetLibrary, placeModel } from '@/engine/assets/AssetLibrary';
import { currentHour } from '@/engine/environment/dayCycle';
import { activeTrigger } from '@/engine/interactions/proximity';
import type { Collider2D } from '@/engine/movement/collision2d';
import { MeshTerrain } from '@/engine/movement/meshTerrain';
import type { ManagedScene, SceneFactory } from '@/engine/scene/types';
import { createPlayer } from '@/features/avatar/player';
import type { PlaceHooks } from '@/features/places/types';
import type { WorldConfig } from '@/types/world';
import { createRandom } from '@/utils/random';
import { type Magic, dustMotes, floatingCandles, flyingBooks, orrery } from './magic';
import { loadCatalogue } from '@/features/reading/catalogue';
import { type ReadingController, buildReadingCorner } from '@/features/reading/readingCorner';
import type { PlacePrompt } from '@/features/places/types';
import {
  LEATHERS,
  banner,
  bookAtlas,
  flagstones,
  glowDisc,
  gothicStone,
  material,
  oak,
  parchment,
  rug,
  stainedGlass,
  skyVault,
  starVault,
  windowMask,
} from './textures';

/**
 * The Library: a gothic cathedral of books.
 *
 * A nave 48 m long under a pointed, ribbed vault painted as an enchanted night
 * sky. Rows of tall double-sided stacks line the nave; bookcases climb the
 * walls over two gallery tiers. Twin stairs rise from the entrance hall to the
 * first gallery. At the north end a dais holds the great tome beneath a
 * turning brass orrery, with a fireplace under the gallery and a rose window
 * high above. Candles float over everything, books flap about overhead and
 * dust glitters in the coloured light.
 *
 * Metres, x = east, z = north. The door is in the south wall.
 */
const W = 13; // half width
const D = 24; // half length
const SPRING = 17; // where the vault springs from the walls
const APEX = 26;
const G1 = 5; // first gallery floor
const G2 = 10; // second gallery floor (decorative)
const GAL_IN = 9.6; // inner edge of the side galleries (|x|)
const GAL_N = 20.6; // inner edge of the north gallery (z)
const GAL_S = -13.6; // south end of the galleries
const PIER_Z = [-13.6, -8.6, -3.6, 1.4, 6.4, 11.4, 16.4];
const STACK_ROWS = [-10.6, -6.1, -1.6, 2.9, 7.4, 11.9];
const DAIS = { z: 17.6, r: 3.6 };

/** How the hall is dressed: candlelit gothic, or bright and storybook. */
interface LibraryTheme {
  clear: Color4;
  fog: Color3;
  fogDensity: number;
  exposure: number;
  vignette: number;
  ambient: Color3;
  ambientBase: number;
  stoneTint: Color3;
  wood: `#${string}`;
  trimWood: `#${string}`;
  vault: 'stars' | 'sky';
  glass: number;
}

const THEMES: Record<'gothic' | 'storybook', LibraryTheme> = {
  gothic: {
    clear: new Color4(0.04, 0.04, 0.08, 1),
    fog: new Color3(0.1, 0.09, 0.17),
    fogDensity: 0.016,
    exposure: 1.35,
    vignette: 2.4,
    ambient: new Color3(0.72, 0.66, 1),
    ambientBase: 0.46,
    stoneTint: new Color3(1, 1, 1),
    wood: '#46291a',
    trimWood: '#33200f',
    vault: 'stars',
    glass: 1,
  },
  storybook: {
    clear: new Color4(0.85, 0.88, 0.95, 1),
    fog: new Color3(0.86, 0.84, 0.92),
    fogDensity: 0.009,
    exposure: 1.25,
    vignette: 1.2,
    ambient: new Color3(1, 0.97, 0.94),
    ambientBase: 0.85,
    stoneTint: new Color3(2.15, 1.95, 1.72),
    wood: '#9a6a40',
    trimWood: '#f2ece0',
    vault: 'sky',
    glass: 0.42,
  },
};
const FLIGHT = { x0: 10.25, x1: 12.75, z0: -22.6, steps: 14 };

export function librarySceneFactory(world: WorldConfig, hooks: PlaceHooks = {}): SceneFactory {
  return async (engine) => {
    const scene = new Scene(engine);
    const canvas = engine.getRenderingCanvas();
    if (!canvas) throw new Error('Engine has no canvas');
    const theme = THEMES[world.look === 'storybook' ? 'storybook' : 'gothic'];
    scene.clearColor = theme.clear.clone();
    scene.skipPointerMovePicking = true;
    // Blue-violet haze: depth, and something of a dream.
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogColor = theme.fog.clone();
    scene.fogDensity = theme.fogDensity;
    const ip = scene.imageProcessingConfiguration;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = theme.exposure;
    ip.contrast = 1.18;
    ip.vignetteEnabled = true;
    ip.vignetteWeight = theme.vignette;
    ip.vignetteColor = new Color4(0.03, 0.02, 0.06, 0);
    ip.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;

    const refs = world.assets.filter((a) => a.key === 'avatar' || (a.key === 'villager' && a.url.includes('mage')));
    const library = await AssetLibrary.load(scene, refs, hooks.onProgress);

    // ---- Light: violet ambient, warm candle pools, coloured light from the rose window.
    const hour = currentHour();
    const daylight = dayFactor(hour);
    const ambient = new HemisphericLight('lib-ambient', new Vector3(0, 1, 0), scene);
    ambient.diffuse = theme.ambient.clone();
    ambient.groundColor = new Color3(0.35, 0.24, 0.2);
    ambient.intensity = theme.ambientBase + 0.12 * daylight;
    const windowLight = new DirectionalLight('lib-window', new Vector3(-0.35, -0.55, -0.76).normalize(), scene);
    windowLight.position = new Vector3(10, 40, 45);
    windowLight.diffuse = daylight > 0.3 ? new Color3(1, 0.86, 0.7) : new Color3(0.5, 0.55, 1);
    windowLight.intensity = 0.3 + 0.7 * daylight;
    windowLight.autoUpdateExtends = false;
    windowLight.orthoLeft = -32;
    windowLight.orthoRight = 32;
    windowLight.orthoTop = 32;
    windowLight.orthoBottom = -32;
    windowLight.shadowMinZ = 1;
    windowLight.shadowMaxZ = 120;
    const shadows = new ShadowGenerator(2048, windowLight);
    shadows.usePercentageCloserFiltering = true;
    shadows.bias = 0.002;
    shadows.normalBias = 0.02;
    shadows.darkness = 0.4;

    const glow = new GlowLayer('lib-glow', scene, { mainTextureRatio: 0.5, blurKernelSize: 48 });
    glow.intensity = 1.2;

    // ---- Materials
    const stone = material(scene, 'lib-stone', gothicStone(scene));
    stone.diffuseColor = theme.stoneTint.clone();
    const floorMat = material(scene, 'lib-floor', flagstones(scene), { specular: 0.1 });
    const darkOak = material(scene, 'lib-oak', oak(scene, 'lib-oak-tex', theme.wood), { specular: 0.12 });
    const beamOak = material(scene, 'lib-beam', oak(scene, 'lib-beam-tex', theme.trimWood));
    const iron = material(scene, 'lib-iron', null, { tint: '#26232a', specular: 0.3 });
    const brass = material(scene, 'lib-brass', null, { tint: '#a8792f', specular: 0.5 });
    const waxMat = material(scene, 'lib-wax', null, { tint: '#f1e4c4', emissive: '#3a2a14' });
    const flameTex = glowDisc(scene, 'lib-flame');
    const flameMat = material(scene, 'lib-flame', null, { tint: '#000000', emissive: '#ffb347' });
    flameMat.emissiveTexture = flameTex;
    flameMat.opacityTexture = flameTex;
    flameMat.disableLighting = true;
    flameMat.backFaceCulling = false;
    const pageMat = material(scene, 'lib-page', parchment(scene), { emissive: '#3a3020' });
    const rugMat = material(scene, 'lib-rug', rug(scene));
    const bannerMat = material(scene, 'lib-banner', banner(scene));
    bannerMat.diffuseTexture!.hasAlpha = true;
    bannerMat.useAlphaFromDiffuseTexture = true;
    bannerMat.backFaceCulling = false;
    const vaultMat = material(scene, 'lib-vault', theme.vault === 'sky' ? skyVault(scene) : starVault(scene));
    vaultMat.emissiveTexture = vaultMat.diffuseTexture;
    vaultMat.emissiveColor = theme.vault === 'sky' ? new Color3(0.85, 0.85, 0.85) : new Color3(0.55, 0.55, 0.7);
    vaultMat.backFaceCulling = false;
    vaultMat.fogEnabled = false;
    const glassBrightness = (0.42 + 0.45 * daylight) * theme.glass;
    const glassFor = (name: string, shape: 'lancet' | 'rose') => {
      const m = material(scene, name, null, { tint: '#000000' });
      m.emissiveTexture = stainedGlass(scene, `${name}-tex`, shape);
      const mask = windowMask(scene, `${name}-mask`, shape);
      mask.getAlphaFromRGB = true;
      m.opacityTexture = mask;
      m.emissiveColor = new Color3(glassBrightness, glassBrightness * 0.95, glassBrightness * (daylight > 0.3 ? 0.9 : 1.1));
      m.disableLighting = true;
      m.backFaceCulling = false;
      m.fogEnabled = false;
      return m;
    };
    const lancetMat = glassFor('lib-lancet', 'lancet');
    const roseMat = glassFor('lib-rose', 'rose');
    const leatherMats = LEATHERS.map((_, i) => material(scene, `lib-leather-${i}`, bookAtlas(scene, i), { specular: 0.12 }));

    const colliders: Collider2D[] = [];
    const blockers: AbstractMesh[] = [];
    const casters: AbstractMesh[] = [];
    const statics: Mesh[] = [];
    const walkable: AbstractMesh[] = [];
    const flames: { mesh: Mesh; phase: number }[] = [];
    const keep = (m: Mesh, opts: { cast?: boolean; block?: boolean; walk?: boolean } = {}) => {
      m.isPickable = false;
      m.receiveShadows = true;
      if (opts.cast) casters.push(m);
      if (opts.block) blockers.push(m);
      if (opts.walk) walkable.push(m);
      statics.push(m);
      return m;
    };
    const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, mat: StandardMaterial, yaw = 0) => {
      const m = CreateBox(name, { width: w, height: h, depth: d }, scene);
      m.position.set(x, y, z);
      m.rotation.y = yaw;
      m.material = mat;
      return m;
    };
    const solid = (c: Collider2D) => colliders.push(c);
    const hidden = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const b = CreateBox('lib-block', { width: w, height: h, depth: d }, scene);
      b.position.set(x, y, z);
      b.isVisible = false;
      b.isPickable = false;
      blockers.push(b);
    };

    // ---- Shell: floor, walls, ribbed star vault
    const floor = CreateGround('lib-floor', { width: W * 2, height: D * 2 }, scene);
    tile(floor, (W * 2) / 4, (D * 2) / 4);
    floor.material = floorMat;
    keep(floor);
    const wall = (name: string, w: number, h: number, x: number, y: number, z: number, yaw: number) => {
      const p = CreatePlane(name, { width: w, height: h }, scene);
      tile(p, w / 4, h / 4);
      p.position.set(x, y, z);
      p.rotation.y = yaw;
      p.material = stone;
      return keep(p);
    };
    wall('lib-wall-n', W * 2, APEX, 0, APEX / 2, D, 0);
    wall('lib-wall-e', D * 2, SPRING, W, SPRING / 2, 0, Math.PI / 2);
    wall('lib-wall-w', D * 2, SPRING, -W, SPRING / 2, 0, -Math.PI / 2);
    wall('lib-wall-s-l', W - 1.8, APEX, -(W + 1.8) / 2, APEX / 2, -D, Math.PI);
    wall('lib-wall-s-r', W - 1.8, APEX, (W + 1.8) / 2, APEX / 2, -D, Math.PI);
    wall('lib-wall-s-top', 3.6, APEX - 5.4, 0, 5.4 + (APEX - 5.4) / 2, -D, Math.PI);
    // Camera walls sit at the face of the wall bookcases, so the camera never ends up inside a shelf.
    hidden(W * 2 + 2, APEX, 1, 0, APEX / 2, D - 0.1);
    hidden(W * 2 + 2, APEX, 1, 0, APEX / 2, -D - 0.1);
    hidden(1, APEX, D * 2 + 2, W - 0.1, APEX / 2, 0);
    hidden(1, APEX, D * 2 + 2, -W + 0.1, APEX / 2, 0);
    hidden(W * 2, 1, D * 2, 0, SPRING + 0.5, 0); // keep the camera under the vault

    const vault = pointedVault(scene, W, SPRING, APEX, D);
    vault.material = vaultMat;
    keep(vault);
    // Ribs: a pointed arch over each pier, and a ridge rib along the crown.
    for (const z of [-D + 0.3, ...PIER_Z, GAL_N, D - 0.3]) {
      const rib = CreateTube('lib-rib', { path: archPath(W, SPRING, APEX, z), radius: 0.22, tessellation: 8 }, scene);
      rib.material = stone;
      keep(rib);
    }
    const ridge = CreateTube('lib-ridge', { path: [new Vector3(0, APEX - 0.15, -D), new Vector3(0, APEX - 0.15, D)], radius: 0.25, tessellation: 8 }, scene);
    ridge.material = stone;
    keep(ridge);

    // Door: tall pointed door in a deep arch.
    keep(box('lib-door', 3.2, 5.2, 0.25, 0, 2.6, -D + 0.08, darkOak));
    for (const y of [1.0, 2.6, 4.2]) keep(box('lib-door-strap', 3.2, 0.14, 0.06, 0, y, -D + 0.22, iron));
    keep(box('lib-door-lintel', 4.4, 0.7, 0.6, 0, 5.6, -D + 0.2, stone));
    for (const x of [-2.0, 2.0]) keep(box('lib-door-jamb', 0.6, 5.4, 0.6, x, 2.7, -D + 0.2, stone));
    const doorWindow = CreatePlane('lib-door-lancet', { width: 3.2, height: 8.5 }, scene);
    doorWindow.position.set(0, 11.0, -D + 0.05);
    doorWindow.rotation.y = Math.PI;
    doorWindow.material = lancetMat;
    keep(doorWindow);
    glow.addIncludedOnlyMesh(doorWindow);

    // ---- Galleries: two tiers along the west, north and east walls.
    const galleryMats = [darkOak, darkOak];
    [G1, G2].forEach((y, tier) => {
      const thick = 0.4;
      for (const side of [-1, 1]) {
        const slab = box('lib-gallery', W - GAL_IN, thick, GAL_N - GAL_S + (D - GAL_N), side * (W + GAL_IN) / 2, y - thick / 2, (GAL_S + D) / 2, galleryMats[tier]!);
        keep(slab, { cast: true, block: true, walk: tier === 0 });
        keep(box('lib-gallery-fascia', 0.2, 0.6, GAL_N - GAL_S, side * GAL_IN, y - 0.3, (GAL_S + GAL_N) / 2, beamOak));
      }
      const north = box('lib-gallery-n', GAL_IN * 2, thick, D - GAL_N, 0, y - thick / 2, (GAL_N + D) / 2, galleryMats[tier]!);
      keep(north, { cast: true, block: true, walk: tier === 0 });
      keep(box('lib-gallery-fascia', GAL_IN * 2, 0.6, 0.2, 0, y - 0.3, GAL_N, beamOak));
      // Balustrades.
      for (const side of [-1, 1]) railing(side * GAL_IN, GAL_S, side * GAL_IN, GAL_N, y);
      railing(-GAL_IN, GAL_N, GAL_IN, GAL_N, y);
      // South ends of the side galleries (open where the stairs arrive on G1).
      for (const side of [-1, 1]) {
        if (tier === 0) railing(side * GAL_IN, GAL_S, side * (FLIGHT.x0 - 0.05), GAL_S, y);
        else railing(side * GAL_IN, GAL_S, side * W, GAL_S, y);
      }
    });
    // Candles along the gallery balustrades, so the upper tiers glow too.
    for (const y of [G1, G2]) {
      for (const z of PIER_Z.slice(1)) for (const side of [-1, 1]) candle(side * (GAL_IN + 0.02), y + 1.11, z - 2.5, 0.2);
      for (const x of [-7.2, -2.4, 2.4, 7.2]) candle(x, y + 1.11, GAL_N + 0.02, 0.2);
    }

    // You can walk the first gallery: railings stop you falling off.
    for (const side of [-1, 1]) {
      solid({ kind: 'box', x: side * (GAL_IN + 0.05), z: (GAL_S + GAL_N) / 2, halfWidth: 0.12, halfDepth: (GAL_N - GAL_S) / 2, yaw: 0, minY: G1 - 0.6 });
      solid({ kind: 'box', x: side * (GAL_IN + FLIGHT.x0) / 2, z: GAL_S - 0.05, halfWidth: Math.abs(FLIGHT.x0 - GAL_IN) / 2 + 0.05, halfDepth: 0.12, yaw: 0, minY: G1 - 0.6 });
    }
    solid({ kind: 'box', x: 0, z: GAL_N - 0.05, halfWidth: GAL_IN, halfDepth: 0.12, yaw: 0, minY: G1 - 0.6 });

    function railing(x0: number, z0: number, x1: number, z1: number, y: number) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const yaw = Math.atan2(x1 - x0, z1 - z0);
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      keep(box('lib-rail', 0.14, 0.12, len, cx, y + 1.05, cz, beamOak, yaw));
      keep(box('lib-rail-base', 0.14, 0.1, len, cx, y + 0.08, cz, beamOak, yaw));
      for (let t = 0.2; t < len; t += 0.42) {
        const x = x0 + ((x1 - x0) * t) / len;
        const z = z0 + ((z1 - z0) * t) / len;
        keep(box('lib-baluster', 0.08, 0.95, 0.08, x, y + 0.55, z, beamOak));
      }
    }

    // Piers: clustered gothic columns from floor to vault, along both gallery edges.
    const pierPositions: [number, number][] = [];
    for (const z of PIER_Z) for (const side of [-1, 1]) pierPositions.push([side * GAL_IN, z]);
    for (const x of [-GAL_IN, -4.8, 4.8, GAL_IN]) pierPositions.push([x, GAL_N]);
    const pier = makePier(scene, stone);
    for (const [x, z] of pierPositions) {
      const p = pier.createInstance('lib-pier');
      p.position.set(x, 0, z);
      p.freezeWorldMatrix();
      casters.push(p);
      solid({ kind: 'circle', x, z, radius: 0.6 });
      // The camera treats the columns as solid too.
      const pb = CreateCylinder('lib-pier-block', { diameter: 1.3, height: SPRING, tessellation: 8 }, scene);
      pb.position.set(x, SPRING / 2, z);
      pb.isVisible = false;
      pb.isPickable = false;
      blockers.push(pb);
    }

    // ---- Stairs: twin flights from the entrance hall up to the first gallery.
    const run = (GAL_S - 0.3 - FLIGHT.z0) / FLIGHT.steps;
    for (const side of [-1, 1]) {
      const cx = side * (FLIGHT.x0 + FLIGHT.x1) / 2;
      for (let i = 0; i < FLIGHT.steps; i++) {
        const top = ((i + 1) * G1) / FLIGHT.steps;
        const z0 = FLIGHT.z0 + i * run;
        const zEnd = i === FLIGHT.steps - 1 ? GAL_S + 0.05 : z0 + run;
        const step = box('lib-step', FLIGHT.x1 - FLIGHT.x0, top, zEnd - z0, cx, top / 2, (z0 + zEnd) / 2, i % 2 ? stone : darkOak);
        keep(step, { cast: true, walk: true });
      }
      // Balustrade on the open side, and a carved newel post at the foot.
      const bx = side * (FLIGHT.x0 - 0.05);
      const len = Math.hypot(GAL_S - FLIGHT.z0, G1);
      const rail = box('lib-stair-rail', 0.14, 0.14, len, bx, G1 / 2 + 1.05, (FLIGHT.z0 + GAL_S) / 2, beamOak);
      rail.rotation.x = -Math.atan2(G1, GAL_S - FLIGHT.z0);
      keep(rail);
      for (let i = 0; i < FLIGHT.steps; i += 2) {
        const z = FLIGHT.z0 + (i + 0.5) * run;
        const y0 = (i * G1) / FLIGHT.steps;
        keep(box('lib-baluster', 0.08, 1.0, 0.08, bx, y0 + 0.5 + G1 / FLIGHT.steps, z, beamOak));
      }
      keep(box('lib-newel', 0.3, 1.5, 0.3, bx, 0.75, FLIGHT.z0 + 0.15, beamOak), { cast: true });
      candle(bx, 1.5, FLIGHT.z0 + 0.15, 0.3);
      solid({ kind: 'box', x: bx, z: (FLIGHT.z0 + GAL_S) / 2 + 0.6, halfWidth: 0.1, halfDepth: (GAL_S - FLIGHT.z0) / 2 - 0.6, yaw: 0, minY: 0.2 });
    }

    // ---- Bookcases: walls on three levels, and rows of tall stacks in the nave.
    const bookcase = makeBookcase(scene, darkOak, beamOak);
    const books: BookInstance[] = [];
    const random = createRandom(1453);
    const caseAt = (x: number, z: number, yaw: number, y: number, h: number, solidCase = true) => {
      const inst = bookcase.createInstance('lib-bookcase');
      inst.position.set(x, y, z);
      inst.rotation.y = yaw;
      inst.scaling.y = h / 3.6;
      inst.freezeWorldMatrix();
      casters.push(inst);
      fillShelves(books, { x, z, yaw, y, h }, random);
      if (solidCase) {
        const along = Math.abs(Math.cos(yaw)) > 0.5;
        solid({ kind: 'box', x, z, halfWidth: along ? 1.22 : 0.3, halfDepth: along ? 0.3 : 1.22, yaw: 0, minY: y - 0.3, maxY: y + h });
      }
    };
    const wallCases = (y: number, h: number, z0: number, z1: number, skip: (z: number) => boolean = () => false) => {
      for (let z = z0 + 1.225; z <= z1 - 1.2; z += 2.45) {
        if (skip(z)) continue;
        caseAt(-W + 0.28, z, Math.PI / 2, y, h);
        caseAt(W - 0.28, z, -Math.PI / 2, y, h);
      }
    };
    // Ground floor, under the galleries.
    wallCases(0, 4.5, GAL_S, D);
    for (let x = -GAL_IN + 1.2; x <= GAL_IN - 1.2; x += 2.45) if (Math.abs(x) > 2.4) caseAt(x, D - 0.28, Math.PI, 0, 4.5);
    // First gallery.
    wallCases(G1, 4.5, GAL_S, D);
    for (let x = -GAL_IN + 1.2; x <= GAL_IN - 1.2; x += 2.45) caseAt(x, D - 0.28, Math.PI, G1, 4.5);
    // Second gallery, broken by tall stained-glass lancets.
    const lancetZ = [-6.1, 3.9, 13.9];
    wallCases(G2, 3.8, GAL_S, D, (z) => lancetZ.some((lz) => Math.abs(z - lz) < 1.8));
    for (let x = -GAL_IN + 1.2; x <= GAL_IN - 1.2; x += 2.45) if (Math.abs(x) > 4) caseAt(x, D - 0.28, Math.PI, G2, 3.8);
    // Entrance hall walls (beside the stairs, on the south wall).
    for (const x of [-8.6, -6.15, -3.7, 3.7, 6.15, 8.6]) caseAt(x, -D + 0.28, 0, 0, 4.5);
    // Nave stacks: double-sided, 4.8 m long, 5.2 m tall, with lanterns on top and the odd ladder.
    for (const z of STACK_ROWS) {
      for (const side of [-1, 1]) {
        for (const off of [3.9, 6.35]) {
          caseAt(side * off, z + 0.27, 0, 0, 5.2, false);
          caseAt(side * off, z - 0.27, Math.PI, 0, 5.2, false);
        }
        const cx = side * 5.125;
        solid({ kind: 'box', x: cx, z, halfWidth: 2.5, halfDepth: 0.62, yaw: 0, maxY: 5.3 });
        hidden(4.9, 5.3, 1.2, cx, 2.65, z);
        // End panels facing the nave, each with a candle sconce.
        keep(box('lib-stack-end', 0.15, 5.5, 1.25, side * 2.62, 2.75, z, beamOak), { cast: true });
        candle(side * 2.48, 2.4, z, 0.22);
        // A lantern on top of each stack.
        const lantern = box('lib-stack-lantern', 0.3, 0.45, 0.3, cx, 5.55, z, iron);
        keep(lantern);
        candle(cx, 5.4, z, 0.2);
        // Rolling ladders on some aisles.
        if (random() < 0.55) {
          const ladderSide = random() < 0.5 ? 1 : -1;
          ladder(scene, beamOak, keep, side * (3.2 + random() * 3.2), z + ladderSide * 0.95, ladderSide);
        }
      }
    }

    // ---- The nave floor: a long runner, reading tables in the entrance hall
    const runner = CreateGround('lib-rug', { width: 3.2, height: 34 }, scene);
    runner.position.set(0, 0.015, -3);
    tile(runner, 1, 2);
    runner.material = rugMat;
    keep(runner);

    for (const x of [-5.4, 5.4]) {
      const t = makeTable(scene, darkOak, 1.3, 5.5);
      t.position.set(x, 0, -18.6);
      keep(t, { cast: true });
      solid({ kind: 'box', x, z: -18.6, halfWidth: 0.75, halfDepth: 2.85, yaw: 0, maxY: 1.2 });
      for (const sideOff of [-1, 1]) {
        keep(box('lib-bench', 0.4, 0.45, 5.0, x + sideOff * 1.05, 0.225, -18.6, darkOak), { cast: true });
        solid({ kind: 'box', x: x + sideOff * 1.05, z: -18.6, halfWidth: 0.22, halfDepth: 2.5, yaw: 0, maxY: 0.5 });
      }
      // Tomes and candles at the ends; the middle of each table (z ≈ -17.4)
      // stays clear for a reader's open book.
      for (const [z, cz] of [
        [-20.6, -20.0],
        [-16.1, -16.6],
      ] as const) {
        stackOfTomes(books, x + (random() - 0.5) * 0.4, 0.86, z, random);
        candle(x + 0.38, 0.86, cz);
      }
      openBook(scene, pageMat, darkOak, x - 0.1, 0.87, -19.3, x < 0 ? 0.3 : -0.25, 0.55);
    }

    // Librarian's desk by the door.
    const desk = makeTable(scene, darkOak, 1.1, 2.8);
    desk.position.set(-6.4, 0, -22.0);
    desk.rotation.y = Math.PI / 2;
    keep(desk, { cast: true });
    solid({ kind: 'box', x: -6.4, z: -22.0, halfWidth: 1.45, halfDepth: 0.6, yaw: 0, maxY: 1.2 });
    stackOfTomes(books, -5.7, 0.86, -21.8, random);
    candle(-7.4, 0.86, -21.8);
    openBook(scene, pageMat, darkOak, -6.6, 0.87, -22.1, Math.PI / 2, 0.5);
    const librarian = library.instantiate('villager', 'librarian', 0);
    if (librarian) {
      placeModel(librarian, { x: -6.4, z: -23.1, yaw: 0, fit: { height: 1.8 }, ref: librarian.ref });
      for (const m of librarian.root.getChildMeshes(false)) casters.push(m);
      const idle = librarian.animationGroups.find((g) => /Idle$/.test(g.name)) ?? librarian.animationGroups[0];
      for (const g of librarian.animationGroups) g.stop();
      idle?.start(true);
      solid({ kind: 'circle', x: -6.4, z: -23.1, radius: 0.45 });
    }

    // ---- The dais: the great tome on its lectern, a turning orrery above.
    for (let i = 0; i < 2; i++) {
      const step = CreateCylinder('lib-dais', { diameter: (DAIS.r - i * 0.7) * 2, height: 0.25 * (i + 1), tessellation: 32 }, scene);
      step.position.set(0, 0.125 * (i + 1), DAIS.z);
      step.material = stone;
      keep(step, { cast: true, walk: true });
    }
    const lectern = makeLectern(scene, darkOak);
    lectern.position.set(0, 0.5, DAIS.z);
    keep(lectern, { cast: true });
    solid({ kind: 'box', x: 0, z: DAIS.z, halfWidth: 0.5, halfDepth: 0.45, yaw: 0, maxY: 2.2 });
    const tome = openBook(scene, pageMat, darkOak, 0, 1.83, DAIS.z - 0.15, 0, 1.0, -0.55);
    for (const x of [-1.1, 1.1]) {
      const stand = CreateCylinder('lib-candlestand', { diameterTop: 0.08, diameterBottom: 0.32, height: 1.6, tessellation: 10 }, scene);
      stand.position.set(x, 0.5 + 0.8, DAIS.z - 0.2);
      stand.material = brass;
      keep(stand, { cast: true });
      candle(x, 2.1, DAIS.z - 0.2, 0.35);
      solid({ kind: 'circle', x, z: DAIS.z - 0.2, radius: 0.22, maxY: 2.5 });
    }
    const orbLight = new PointLight('lib-orb-light', new Vector3(0, 5.2, DAIS.z), scene);
    orbLight.diffuse = new Color3(1, 0.78, 0.45);
    orbLight.range = 16;
    orbLight.intensity = 1.1;

    // Fireplace beneath the north gallery, behind the dais.
    const fireLight = fireplace(scene, stone, iron, flameMat, glow, keep, flames);
    solid({ kind: 'box', x: 0, z: D - 0.7, halfWidth: 2.2, halfDepth: 0.8, yaw: 0, maxY: G1 });

    // ---- Windows: the rose window, and lancets in the second gallery.
    const rose = CreatePlane('lib-rose', { width: 8.5, height: 8.5 }, scene);
    rose.position.set(0, 18.2, D - 0.06);
    rose.material = roseMat;
    keep(rose);
    glow.addIncludedOnlyMesh(rose);
    for (const z of lancetZ) {
      for (const side of [-1, 1]) {
        const pane = CreatePlane('lib-lancet', { width: 2.4, height: 6.6 }, scene);
        pane.position.set(side * (W - 0.05), G2 + 3.6, z);
        pane.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
        pane.material = lancetMat;
        keep(pane);
        glow.addIncludedOnlyMesh(pane);
      }
    }

    // Shafts of coloured light falling from the rose window (stronger by day).
    const shaftTex = glowDisc(scene, 'lib-shaft');
    const shaftMat = material(scene, 'lib-shaft', null, { tint: '#000000', emissive: daylight > 0.3 ? '#ffe7c4' : '#9aa6ff' });
    shaftMat.opacityTexture = shaftTex;
    shaftMat.emissiveTexture = shaftTex;
    shaftMat.disableLighting = true;
    shaftMat.alphaMode = 1;
    shaftMat.alpha = 0.05 + 0.06 * daylight;
    shaftMat.backFaceCulling = false;
    shaftMat.fogEnabled = false;
    for (let i = 0; i < 3; i++) {
      const shaft = CreatePlane('lib-shaft', { width: 5 - i, height: 26 }, scene);
      shaft.position.set((i - 1) * 1.6, 9.5, D - 9);
      shaft.rotation.set(-0.95, 0, (i - 1) * 0.12);
      shaft.material = shaftMat;
      shaft.isPickable = false;
    }

    // Banners down the nave walls.
    for (const z of [-11.1, -1.1, 8.9]) {
      for (const side of [-1, 1]) {
        const b = CreatePlane('lib-banner', { width: 1.6, height: 3.4 }, scene);
        b.position.set(side * (GAL_IN - 0.15), G2 + 2.2, z);
        b.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
        b.material = bannerMat;
        keep(b);
      }
    }

    for (const host of makeBookHosts(scene, books, leatherMats)) keep(host);

    // ---- Light sources among the stacks (point lights for the candle glow).
    const candleLights = [-14, -4, 6].map((z) => {
      const l = new PointLight('lib-candle-light', new Vector3(0, 9, z), scene);
      l.diffuse = new Color3(1, 0.7, 0.4);
      l.range = 18;
      l.intensity = 0.75;
      return l;
    });
    const lights = [fireLight, orbLight, ...candleLights];

    // Merge the hundreds of small static pieces (balusters, steps of trim,
    // candles) into one mesh per material: far fewer draw calls.
    // Things that stand between you and the fire: they hide its glow, so they
    // stay separate meshes and join the glow pass as dark occluders.
    const OCCLUDE = /^(lib-dais|lib-lectern|lib-candlestand|fireplace)/;
    const occluders = statics.filter((m) => OCCLUDE.test(m.name));
    for (const m of occluders) glow.addIncludedOnlyMesh(m);
    for (const m of tome.getChildMeshes(false)) glow.addIncludedOnlyMesh(m as Mesh);
    const walkSet = new Set<AbstractMesh>([...walkable, ...blockers, ...occluders]);
    const casterSet = new Set<AbstractMesh>(casters);
    const groups = new Map<StandardMaterial, Mesh[]>();
    for (const m of statics) {
      if (walkSet.has(m) || !m.material || m.getTotalVertices() === 0 || m.parent) continue;
      const list = groups.get(m.material as StandardMaterial) ?? [];
      list.push(m);
      groups.set(m.material as StandardMaterial, list);
    }
    const kept = new Set<Mesh>(statics);
    for (const [mat, list] of groups) {
      if (list.length < 2) continue;
      const cast = list.some((m) => casterSet.has(m));
      for (const m of list) {
        kept.delete(m);
        casterSet.delete(m);
      }
      const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
      if (!merged) continue;
      merged.name = `lib-merged-${mat.name}`;
      merged.material = mat;
      merged.isPickable = false;
      merged.receiveShadows = true;
      kept.add(merged);
      if (cast) casterSet.add(merged);
    }
    for (const m of casterSet) shadows.addShadowCaster(m, false);
    for (const m of kept) m.freezeWorldMatrix();

    // ---- Magic
    const magic: Magic[] = [
      floatingCandles(scene, glow, { minX: -8.6, maxX: 8.6, minY: 7.5, maxY: 15.5, minZ: -21, maxZ: 19 }, 220),
      dustMotes(scene, glow, { minX: -9, maxX: 9, minY: 0.4, maxY: 16, minZ: -22, maxZ: 22 }, 450),
      flyingBooks(scene, leatherMats, pageMat, new Vector3(0, 11.5, 1), 12),
      orrery(scene, glow, new Vector3(0, 4.9, DAIS.z)),
    ];

    // ---- The reading corner: the Classics stand, armchairs by the fire, seats at the tables.
    const velvet = material(scene, 'lib-velvet', null, { tint: theme.vault === 'sky' ? '#2f6f6a' : '#6a1f2a', specular: 0.05 });
    const corner = await loadCatalogue()
      .then((catalogue) =>
        buildReadingCorner(
          scene,
          glow,
          shadows,
          { oak: darkOak, trim: beamOak, brass, flame: flameMat, velvet },
          {
            stand: { x: 0, z: -13.6 },
            armchairs: [
              { x: -3.6, z: 21.3, yaw: Math.atan2(3.6, 2.0) },
              { x: 3.6, z: 21.3, yaw: Math.atan2(-3.6, 2.0) },
            ],
            benches: [
              { x: 4.35, z: -17.4, yaw: Math.PI / 2 },
              { x: 6.45, z: -17.4, yaw: -Math.PI / 2 },
              { x: -4.35, z: -17.4, yaw: -Math.PI / 2 },
              { x: -6.45, z: -17.4, yaw: Math.PI / 2 },
            ],
            benchHeight: 0.45,
            tableHeight: 0.86,
          },
          catalogue,
        ),
      )
      .catch((err: unknown) => {
        console.warn('[library] the Classics could not be shelved', err);
        return null;
      });
    if (corner) {
      colliders.push(...corner.colliders);
      blockers.push(...corner.blockers);
    }
    let reading: ReadingController | null = null;
    let prompt: PlacePrompt | null = null;

    // ---- You, and what you can do here
    const spots = [
      { id: 'exit', label: 'step back outside', x: 0, z: -22.6, radius: 2.0, exitRadius: 2.6 },
      { id: 'lectern', label: 'read the great tome', x: 0, z: DAIS.z - 1.6, radius: 1.6, exitRadius: 2.1 },
    ];
    let active: (typeof spots)[number] | null = null;
    const terrain = new MeshTerrain(walkable);
    const player = createPlayer(scene, canvas, world, library, shadows, {
      spawn: { x: 0, z: -19.2 },
      yaw: 0,
      colliders,
      bounds: { minX: -W + 0.6, maxX: W - 0.6, minZ: -D + 0.6, maxZ: D - 0.6 },
      terrain,
      camera: { distance: 6, maxDistance: 11, minOcclusionDistance: 1.0, beta: 1.28 },
      onAction: (action) => {
        if (action === 'interact') {
          if (reading?.busy) reading.interact('');
          else if (prompt?.id.startsWith('rc-')) reading?.interact(prompt.id);
          else if (prompt) hooks.onInteract?.(prompt.id);
        }
        if (action === 'toggle-run') hooks.onRunModeChange?.(player.controls.alwaysRun);
      },
    });
    reading = corner?.attach(player, hooks) ?? null;
    // The avatar takes part in the glow pass as a dark occluder, so the fire
    // and candles glow behind you, not through you.
    for (const m of player.rig.root.getChildMeshes(false)) glow.addIncludedOnlyMesh(m as Mesh);
    player.camera.camera.maxZ = 200;
    for (const mat of scene.materials) {
      if ('maxSimultaneousLights' in mat) (mat as StandardMaterial).maxSimultaneousLights = 8;
    }

    let time = 0;
    const tick = scene.onBeforeRenderObservable.add(() => {
      const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
      time += dt;
      player.update(dt, blockers);
      footsteps.update(dt, player.isPinned ? 0 : player.motion.speed, player.motion.position.x, player.motion.y, player.motion.position.z);
      audio.update();
      dust.update({ x: player.motion.position.x, y: player.motion.y, z: player.motion.position.z });
      if (player.isPinned !== seated) {
        seated = player.isPinned;
        music.setLevel(seated ? 1.35 : 1);
      }
      nextPop -= dt;
      if (nextPop < 0) {
        nextPop = 4 + Math.random() * 9;
        sound.play('fire-pop', { volume: 0.35, volumeJitter: 0.3, rateJitter: 0.1, at: firePos });
      }
      for (const m of magic) m.update(dt, time);
      for (const f of flames) {
        const k = 1 + Math.sin(time * 9 + f.phase) * 0.08 + Math.sin(time * 23 + f.phase * 2) * 0.05;
        f.mesh.scaling.set(k, k * 1.05, k);
      }
      lights.forEach((l, i) => {
        const base = i === 0 ? 1.7 : i === 1 ? 1.1 : 0.75;
        l.intensity = base * (1 + Math.sin(time * (i === 0 ? 7 : 3) + i) * (i === 0 ? 0.12 : 0.05));
      });
      reading?.update(dt);
      active = reading?.busy ? null : activeTrigger(player.motion.position, spots, active);
      const next = reading?.prompt(player.motion.position) ?? (active ? { id: active.id, action: active.label } : null);
      if (next?.id !== prompt?.id || next?.action !== prompt?.action) {
        prompt = next;
        hooks.onPromptChange?.(next);
      }
    });

    const debug = {
      followCamera: player.camera,
      blockers: blockers,
      player,
      get position() {
        return { ...player.motion.position, y: player.motion.y };
      },
      get yaw() {
        return player.motion.yaw;
      },
      get activeDoor() {
        return prompt?.id ?? null;
      },
      get reading() {
        return reading;
      },
      get cameraRadius() {
        return player.camera.camera.radius;
      },
      scene,
      terrain,
      setHour: () => {},
      overview: (alpha: number, beta: number, radius: number, target?: [number, number, number]) => {
        player.freezeCamera();
        const c = player.camera.camera;
        c.upperRadiusLimit = 200;
        c.lowerBetaLimit = 0.05;
        c.alpha = alpha;
        c.beta = beta;
        c.radius = radius;
        if (target) c.target.set(...target);
      },
    };
    if (import.meta.env.DEV) window.__town = debug;
    // Light streams from the rose window past the pillars; warm by day, a faint moonlit glow by night.
    const postFx = createPostFx(scene, player.camera.camera, {
      lightShafts: [{ mesh: rose, strength: 0.55 + 0.6 * daylight }],
      aoRadius: 1.1,
      aoStrength: 1.2,
      bloom: 0.14,
    });

    // Sound: the hush of a great stone hall, the fire, and footsteps on stone, rugs and gallery boards.
    const audio = createSceneAudio(player.camera.camera);
    audio.loop('amb-hall', { volume: 0.3, crossfade: 4 });
    // Soft music for reading; a little fuller once you sit down with a book.
    const music = audio.music(world.look === 'storybook' ? 'storybook-quiet' : world.look === 'solarpunk' ? 'garden-quiet' : 'library');
    let seated = false;
    const firePos = { x: 0, y: 1, z: D - 2.2 };
    audio.loop('fire-loop', { volume: 0.9, at: firePos, near: 2.5, far: 22, crossfade: 2.5 });
    let nextPop = 3;
    sound.play('door-close', { volume: 0.35, delay: 0.1 });
    const surfaceAt = (x: number, z: number, y: number): Surface => {
      if (y > G1 - 0.5) return 'wood';
      if (Math.abs(x) < 1.7 && z > -20 && z < 14) return 'rug';
      if (Math.abs(x) < 1.8 && z > 20.4 && z < 22.6) return 'rug';
      return 'stone';
    };
    const footsteps = createFootsteps(surfaceAt);
    // Dust turning slowly in the air of the nave, catching the candle and window light.
    const dust = createDustMotes(scene, { count: 260, color: daylight > 0.3 ? '#ffe2a8' : '#c9d2ff' });

    function candle(x: number, y: number, z: number, height = 0.22) {
      const c = CreateCylinder('lib-candle', { diameter: 0.07, height, tessellation: 8 }, scene);
      c.position.set(x, y + height / 2, z);
      c.material = waxMat;
      keep(c);
      const f = CreatePlane('lib-flame', { width: 0.12, height: 0.2 }, scene);
      f.position.set(x, y + height + 0.08, z);
      f.billboardMode = Mesh.BILLBOARDMODE_Y;
      f.material = flameMat;
      f.isPickable = false;
      glow.addIncludedOnlyMesh(f);
      flames.push({ mesh: f, phase: Math.random() * 10 });
    }

    const managed: ManagedScene = {
      scene,
      dispose: () => {
        if (window.__town === debug) delete window.__town;
        tick.remove();
        audio.dispose();
        reading?.dispose();
        postFx.dispose();
        player.dispose();
        library.dispose();
        scene.dispose();
      },
    };
    return managed;
  };
}

/** Pointed-arch profile from the west wall to the east, at depth z. */
function archPath(w: number, spring: number, apex: number, z: number, steps = 16): Vector3[] {
  const pts: Vector3[] = [];
  for (let i = 0; i <= steps * 2; i++) {
    const [x, y] = archPoint(w, spring, apex, i / (steps * 2));
    pts.push(new Vector3(x, y, z));
  }
  return pts;
}

/** Point on the pointed arch, t from 0 (west springing) to 1 (east springing). */
function archPoint(w: number, spring: number, apex: number, t: number): [number, number] {
  const half = t <= 0.5 ? t * 2 : (1 - t) * 2; // 0 at the wall, 1 at the crown
  const a = half * (Math.PI / 2) * 0.82;
  const rise = Math.sin(a) / Math.sin((Math.PI / 2) * 0.82);
  const x = w * (1 - (1 - Math.cos(half * (Math.PI / 2))) * 1) * (t <= 0.5 ? -1 : 1);
  return [x, spring + (apex - spring) * rise];
}

/** The vault surface: the pointed profile swept along the hall, facing inward. */
function pointedVault(scene: Scene, w: number, spring: number, apex: number, d: number): Mesh {
  const steps = 32;
  const zSteps = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= zSteps; j++) {
    const z = -d + (2 * d * j) / zSteps;
    for (let i = 0; i <= steps; i++) {
      const [x, y] = archPoint(w, spring, apex, i / steps);
      positions.push(x, y, z);
      uvs.push((i / steps) * 2.5, (j / zSteps) * 4);
    }
  }
  const row = steps + 1;
  for (let j = 0; j < zSteps; j++) {
    for (let i = 0; i < steps; i++) {
      const a = j * row + i;
      indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.uvs = uvs;
  const mesh = new Mesh('lib-vault', scene);
  data.applyToMesh(mesh);
  return mesh;
}

/** A clustered gothic pier: a central column with four slender shafts, base and capital. */
function makePier(scene: Scene, stone: StandardMaterial): Mesh {
  const parts: Mesh[] = [];
  const core = CreateCylinder('pier', { diameter: 0.85, height: SPRING, tessellation: 12 }, scene);
  core.position.y = SPRING / 2;
  parts.push(core);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const shaft = CreateCylinder('pier', { diameter: 0.28, height: SPRING, tessellation: 8 }, scene);
    shaft.position.set(Math.cos(a) * 0.45, SPRING / 2, Math.sin(a) * 0.45);
    parts.push(shaft);
  }
  const base = CreateCylinder('pier', { diameter: 1.5, height: 0.6, tessellation: 8 }, scene);
  base.position.y = 0.3;
  parts.push(base);
  for (const y of [G1 - 0.2, G2 - 0.2, SPRING - 0.3]) {
    const cap = CreateCylinder('pier', { diameterTop: 1.4, diameterBottom: 1.0, height: 0.5, tessellation: 8 }, scene);
    cap.position.y = y;
    parts.push(cap);
  }
  for (const p of parts) p.material = stone;
  const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false)!;
  merged.name = 'lib-pier';
  merged.isVisible = false;
  merged.isPickable = false;
  merged.receiveShadows = true;
  return merged;
}

/** A rolling library ladder leaning on a stack. */
function ladder(
  scene: Scene,
  wood: StandardMaterial,
  keep: (m: Mesh, o?: { cast?: boolean }) => Mesh,
  x: number,
  z: number,
  facing: number,
) {
  const lean = 0.2 * facing;
  for (const dx of [-0.28, 0.28]) {
    const rail = CreateBox('ladder-rail', { width: 0.07, height: 4.8, depth: 0.07 }, scene);
    rail.position.set(x + dx, 2.35, z);
    rail.rotation.x = -lean;
    rail.material = wood;
    keep(rail, { cast: true });
  }
  for (let i = 0; i < 12; i++) {
    const y = 0.3 + i * 0.38;
    const rung = CreateBox('ladder-rung', { width: 0.56, height: 0.04, depth: 0.05 }, scene);
    rung.position.set(x, y, z - Math.sin(lean) * (y - 2.35));
    rung.material = wood;
    keep(rung);
  }
}

/** A grand stone fireplace under the north gallery. Returns its light. */
function fireplace(
  scene: Scene,
  stone: StandardMaterial,
  iron: StandardMaterial,
  flameMat: StandardMaterial,
  glow: GlowLayer,
  keep: (m: Mesh, o?: { cast?: boolean }) => Mesh,
  flames: { mesh: Mesh; phase: number }[],
): PointLight {
  const z = D - 0.5;
  const b = (w: number, h: number, d: number, x: number, y: number, zz: number, mat: StandardMaterial) => {
    const m = CreateBox('fireplace', { width: w, height: h, depth: d }, scene);
    m.position.set(x, y, zz);
    m.material = mat;
    return keep(m, { cast: true });
  };
  b(0.7, 3.0, 1.0, -1.85, 1.5, z, stone);
  b(0.7, 3.0, 1.0, 1.85, 1.5, z, stone);
  b(4.4, 0.8, 1.0, 0, 3.4, z, stone);
  b(4.9, 0.22, 1.3, 0, 3.9, z - 0.1, stone);
  const back = CreatePlane('fireplace-back', { width: 3.0, height: 3.0 }, scene);
  back.position.set(0, 1.5, D - 0.04);
  back.material = material(scene, 'fireplace-soot', null, { tint: '#120c08' });
  keep(back);
  const fireMat = material(scene, 'fireplace-fire', null, { tint: '#000000' });
  fireMat.emissiveTexture = flameMat.emissiveTexture;
  fireMat.opacityTexture = flameMat.opacityTexture;
  fireMat.disableLighting = true;
  fireMat.backFaceCulling = false;
  fireMat.emissiveColor = new Color3(1, 0.45, 0.12);
  for (let i = 0; i < 6; i++) {
    const f = CreatePlane('fireplace-flame', { width: 0.7, height: 1.0 }, scene);
    f.position.set(-1.1 + i * 0.44, 0.6, z - 0.1);
    f.billboardMode = Mesh.BILLBOARDMODE_Y;
    f.material = fireMat;
    f.isPickable = false;
    glow.addIncludedOnlyMesh(f);
    flames.push({ mesh: f, phase: i * 1.7 });
  }
  const grate = CreateBox('fireplace-grate', { width: 2.4, height: 0.08, depth: 0.5 }, scene);
  grate.position.set(0, 0.08, z - 0.1);
  grate.material = iron;
  keep(grate);
  const light = new PointLight('fireplace-light', new Vector3(0, 1.2, D - 2.2), scene);
  light.diffuse = new Color3(1, 0.5, 0.2);
  light.range = 15;
  light.intensity = 1.7;
  return light;
}

// ------------------------------------------------------------------ helpers

/** 0 at night, 1 in full day, eased through dawn and dusk. */
function dayFactor(hour: number): number {
  if (hour < 5.5 || hour > 20.5) return 0;
  if (hour < 8) return (hour - 5.5) / 2.5;
  if (hour > 18) return (20.5 - hour) / 2.5;
  return 1;
}


function tile(mesh: Mesh, u: number, v: number): void {
  const uvs = mesh.getVerticesData(VertexBuffer.UVKind);
  if (!uvs) return;
  for (let i = 0; i < uvs.length; i += 2) {
    uvs[i] = uvs[i]! * u;
    uvs[i + 1] = uvs[i + 1]! * v;
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvs);
}

/** A tall oak bookcase, 2.4 m wide, 3.6 m high, 0.5 m deep; front faces local +z. */
function makeBookcase(scene: Scene, body: StandardMaterial, trim: StandardMaterial): Mesh {
  const parts: Mesh[] = [];
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, mat: StandardMaterial) => {
    const m = CreateBox('bc', { width: w, height: h, depth: d }, scene);
    m.position.set(x, y, z);
    m.material = mat;
    parts.push(m);
  };
  add(0.08, 3.6, 0.5, -1.16, 1.8, 0, body);
  add(0.08, 3.6, 0.5, 1.16, 1.8, 0, body);
  add(2.4, 3.6, 0.04, 0, 1.8, -0.23, body);
  add(2.56, 0.16, 0.6, 0, 3.62, 0.02, trim); // crown
  add(2.5, 0.22, 0.56, 0, 0.11, 0.01, trim); // plinth
  for (const y of SHELF_LEVELS) add(2.3, 0.05, 0.46, 0, y, 0, body);
  const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, true)!;
  merged.name = 'lib-bookcase';
  merged.isVisible = false;
  merged.isPickable = false;
  merged.receiveShadows = true;
  return merged;
}

/** Heights of the shelf boards (each row of books stands on one). */
const SHELF_LEVELS = [0.22, 0.8, 1.38, 1.96, 2.54, 3.12];

interface BookInstance {
  leather: number;
  matrix: Matrix;
}

/** Pack a bookcase's shelves with books: varied sizes, the odd lean, gap or lying stack. */
function fillShelves(out: BookInstance[], s: { x: number; z: number; yaw: number; y: number; h: number }, random: () => number) {
  const k = s.h / 3.6;
  const caseWorld = Matrix.Compose(new Vector3(1, k, 1), Quaternion.RotationYawPitchRoll(s.yaw, 0, 0), new Vector3(s.x, s.y, s.z));
  // Each case leans toward one or two leathers so shelves read as "sets".
  const favourite = Math.floor(random() * LEATHERS.length);
  for (const level of SHELF_LEVELS) {
    let x = -1.1;
    while (x < 1.08) {
      if (random() < 0.04) {
        x += 0.1 + random() * 0.15; // a gap where a book is out
        continue;
      }
      const leather = random() < 0.45 ? favourite : Math.floor(random() * LEATHERS.length);
      if (random() < 0.05 && x < 0.8) {
        // A short stack lying flat.
        const n = 2 + Math.floor(random() * 3);
        let y = level + 0.025;
        for (let i = 0; i < n; i++) {
          const t = 0.04 + random() * 0.03;
          // Lying flat: the book's thickness (local x) is rolled to vertical.
          const local = Matrix.Compose(new Vector3(t, 0.22 + random() * 0.04, 0.3), Quaternion.RotationYawPitchRoll((random() - 0.5) * 0.2, 0, Math.PI / 2), new Vector3(x + 0.15, y + t / 2, 0.02));
          out.push({ leather: (leather + i) % LEATHERS.length, matrix: local.multiply(caseWorld) });
          y += t;
        }
        x += 0.34;
        continue;
      }
      const thick = 0.035 + random() * 0.055;
      const height = 0.32 + random() * 0.18;
      const depth = 0.22 + random() * 0.1;
      const lean = random() < 0.06 ? (random() < 0.5 ? -1 : 1) * (0.12 + random() * 0.12) : 0;
      const local = Matrix.Compose(
        new Vector3(thick, height, depth),
        Quaternion.RotationYawPitchRoll(0, 0, lean),
        new Vector3(x + thick / 2 + Math.abs(lean) * height * 0.5, level + 0.025 + height / 2, 0.24 - depth / 2),
      );
      out.push({ leather, matrix: local.multiply(caseWorld) });
      x += thick + 0.003 + Math.abs(lean) * height * 0.9;
    }
  }
}

/** A few large old tomes lying on a table, slightly askew. */
function stackOfTomes(out: BookInstance[], x: number, y: number, z: number, random: () => number) {
  const n = 2 + Math.floor(random() * 3);
  let h = y;
  for (let i = 0; i < n; i++) {
    const t = 0.06 + random() * 0.05;
    // Lying flat: thickness (local x) rolled to vertical, so a cover faces up.
    const m = Matrix.Compose(
      new Vector3(t, 0.3 + random() * 0.1, 0.42 + random() * 0.08),
      Quaternion.RotationYawPitchRoll(random() * 0.6 - 0.3, 0, Math.PI / 2),
      new Vector3(x, h + t / 2, z),
    );
    out.push({ leather: Math.floor(random() * LEATHERS.length), matrix: m });
    h += t;
  }
}

/** One box mesh per leather, drawn as thin instances: thousands of books, six draw calls. */
function makeBookHosts(scene: Scene, books: readonly BookInstance[], leathers: readonly StandardMaterial[]): Mesh[] {
  const hosts: Mesh[] = [];
  LEATHERS.forEach((_, i) => {
    const mine = books.filter((b) => b.leather === i);
    if (mine.length === 0) return;
    // Faces: 0 front, 1 back (spines), 2/3 sides (covers), 4/5 top/bottom (page edges).
    const spine = new Vector4(0, 0, 0.5, 1);
    const cover = new Vector4(0.5, 0, 0.85, 1);
    const pages = new Vector4(0.85, 0, 1, 1);
    const host = CreateBox(`lib-books-${i}`, { size: 1, faceUV: [spine, spine, cover, cover, pages, pages], wrap: true }, scene);
    host.material = leathers[i]!;
    const buffer = new Float32Array(mine.length * 16);
    mine.forEach((b, k) => b.matrix.copyToArray(buffer, k * 16));
    host.thinInstanceSetBuffer('matrix', buffer, 16, true);
    host.isPickable = false;
    hosts.push(host);
  });
  return hosts;
}

/** A long refectory table: thick top, turned legs, stretcher. */
function makeTable(scene: Scene, mat: StandardMaterial, width: number, length: number): Mesh {
  const parts: Mesh[] = [];
  const add = (m: Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    m.material = mat;
    parts.push(m);
  };
  add(CreateBox('t', { width, height: 0.1, depth: length }, scene), 0, 0.81, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add(CreateCylinder('t', { diameter: 0.13, height: 0.76, tessellation: 8 }, scene), sx * (width / 2 - 0.15), 0.38, sz * (length / 2 - 0.25));
    }
  }
  add(CreateBox('t', { width: 0.08, height: 0.08, depth: length - 0.5 }, scene), 0, 0.2, 0);
  const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, true)!;
  merged.name = 'lib-table';
  return merged;
}

/** Reading lectern: carved post and a slanted desk. */
function makeLectern(scene: Scene, mat: StandardMaterial): Mesh {
  const post = CreateCylinder('lec', { diameterTop: 0.2, diameterBottom: 0.3, height: 1.1, tessellation: 8 }, scene);
  post.position.y = 0.55;
  const foot = CreateCylinder('lec', { diameter: 0.8, height: 0.12, tessellation: 8 }, scene);
  foot.position.y = 0.06;
  const desk = CreateBox('lec', { width: 1.0, height: 0.06, depth: 0.75 }, scene);
  desk.position.set(0, 1.2, -0.05);
  desk.rotation.x = -0.45;
  const lip = CreateBox('lec', { width: 1.0, height: 0.08, depth: 0.05 }, scene);
  lip.position.set(0, 1.08, -0.38);
  for (const m of [post, foot, desk, lip]) m.material = mat;
  const merged = Mesh.MergeMeshes([post, foot, desk, lip], true, true, undefined, false, true)!;
  merged.name = 'lib-lectern';
  return merged;
}

/** An open book: two gently curved parchment pages on a leather cover. */
function openBook(scene: Scene, pageMat: StandardMaterial, coverMat: StandardMaterial, x: number, y: number, z: number, yaw: number, size: number, tilt = 0) {
  const root = new Mesh('lib-openbook', scene);
  root.position.set(x, y, z);
  root.rotation.set(tilt, yaw, 0);
  const cover = CreateBox('ob-cover', { width: size * 1.05, height: 0.02, depth: size * 0.72 }, scene);
  cover.material = coverMat;
  cover.parent = root;
  for (const side of [-1, 1]) {
    const page = CreateGround('ob-page', { width: size / 2, height: size * 0.68, subdivisionsX: 6, subdivisionsY: 1 }, scene);
    // Curl each page up from the spine.
    const pos = page.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < pos.length; i += 3) {
      const t = (pos[i]! + size / 4) / (size / 2); // 0..1 across the page
      const u = side < 0 ? 1 - t : t;
      pos[i + 1] = 0.025 + Math.sin(u * Math.PI) * 0.035 * size + (1 - u) * 0.01;
    }
    page.setVerticesData(VertexBuffer.PositionKind, pos);
    page.createNormals(false);
    page.position.x = (side * size) / 4;
    page.parent = root;
    page.material = pageMat;
    // Each page shows half of the manuscript texture.
    const uvs = page.getVerticesData(VertexBuffer.UVKind)!;
    for (let i = 0; i < uvs.length; i += 2) uvs[i] = uvs[i]! * 0.5 + (side < 0 ? 0 : 0.5);
    page.setVerticesData(VertexBuffer.UVKind, uvs);
  }
  for (const m of root.getChildMeshes()) m.isPickable = false;
  return root;
}

