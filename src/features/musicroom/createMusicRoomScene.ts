import { createPostFx } from '@/engine/render/postFx';
import { type Surface, createFootsteps } from '@/engine/audio/footsteps';
import { createSceneAudio } from '@/engine/audio/sceneAudio';
import { sound } from '@/engine/audio/soundEngine';
import { type Performance, perform } from '@/engine/audio/troupeMusic';
import {
  type AbstractMesh,
  Color3,
  Color4,
  CreateBox,
  CreateCylinder,
  CreateGround,
  CreatePlane,
  CreateSphere,
  CreateTorus,
  DirectionalLight,
  DynamicTexture,
  GlowLayer,
  HemisphericLight,
  ImageProcessingConfiguration,
  Mesh,
  PointLight,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  Vector3,
} from '@/engine/babylon';
import { AssetLibrary } from '@/engine/assets/AssetLibrary';
import { activeTrigger } from '@/engine/interactions/proximity';
import type { Collider2D } from '@/engine/movement/collision2d';
import { MeshTerrain } from '@/engine/movement/meshTerrain';
import type { ManagedScene, SceneFactory } from '@/engine/scene/types';
import { createPlayer } from '@/features/avatar/player';
import { glowDisc, material, oak } from '@/features/library/textures';
import type { PlaceHooks, PlaceMode, PlacePrompt } from '@/features/places/types';
import type { WorldConfig } from '@/types/world';
import { type Gnome, type Pose, bowPose, dancePose, drinkPose, hopPose, idlePose, instrument, loadGnomes, playPose, polishPose, seatedPose } from './gnome';
import { TROUPES, type Troupe } from './troupes';

/**
 * The Merry Toadstool: Lanternhollow's music room, a gnome tavern.
 *
 * A low, warm room of oak and plaster: a hearth on the west wall, the bar on
 * the east, wagon-wheel chandeliers, tables where gnomes sit with their
 * mugs. At the north end a toadstool stage; round the walls five little
 * alcoves, one for each troupe. Ask a troupe for a song from their
 * songbook and they hop up onto the stage and play; the gnomes at the
 * tables get up and dance, and you can take a bench and listen.
 *
 * Metres, x = east, z = north. The door is in the south wall.
 */
const W = 8;
const D = 7.2;
const H = 4.6;
const STAGE = { x: 0, z: 4.4, r: 2.0, top: 0.55 };
const STAGE_SLOTS: [number, number][] = [
  [-1.0, 4.0],
  [0, 4.8],
  [1.0, 4.0],
];
const DANCE_SLOTS: [number, number][] = [
  [-1.8, 1.5],
  [-0.6, 1.1],
  [0.6, 1.6],
  [1.8, 1.2],
];
/** Alcoves: one per troupe (same order as TROUPES). */
const ALCOVES: { x: number; z: number; yaw: number }[] = [
  { x: -6.75, z: 4.2, yaw: Math.PI / 2 },
  { x: 6.75, z: 4.2, yaw: -Math.PI / 2 },
  { x: -6.75, z: -3.7, yaw: Math.PI / 2 },
  { x: 6.75, z: -3.7, yaw: -Math.PI / 2 },
  { x: -4.4, z: -6.35, yaw: 0 },
];
const TABLES: { x: number; z: number }[] = [
  { x: -4.1, z: 0.9 },
  { x: 3.1, z: 2.0 },
  { x: -3.4, z: -3.9 },
  { x: 3.6, z: -3.9 },
];
const BENCHES: { x: number; z: number }[] = [
  { x: -1.6, z: -1.0 },
  { x: 1.6, z: -1.0 },
];
const SEAT_HEIGHT = 0.46;
/** The bar: counter out from the east wall, the barkeep behind it, stools in front. */
const BAR = { x: W - 2.35, z: 0, len: 3.8 };
const BAR_STOOLS = [-1.35, -0.45, 0.45, 1.35].map((z) => ({ x: BAR.x - 0.95, z }));

/** Somewhere you can sit: facing `yaw`, looking at `look`. */
interface Seat {
  x: number;
  z: number;
  yaw: number;
  height: number;
  kind: 'bench' | 'stool' | 'bar';
  look: Vector3;
}

/** A gnome walking between places, sitting, playing or dancing. */
interface Actor {
  g: Gnome;
  /** Where it lives when not performing, and how it waits there. */
  home: { x: number; z: number; y: number; yaw: number; seated: boolean };
  pos: Vector3;
  yaw: number;
  route: { from: Vector3; to: Vector3; t: number; dur: number; then: Activity } | null;
  activity: Activity;
  phase: number;
  role?: Troupe['members'][number]['role'];
  props: Mesh[];
  /** Tavern regulars: a mug, and when they next take a drink. */
  mug?: Mesh;
  sip?: { next: number; t: number };
  /** The barkeep. */
  keeper?: boolean;
}
type Activity = 'home' | 'play' | 'dance' | 'bow';

export function musicRoomSceneFactory(world: WorldConfig, hooks: PlaceHooks = {}): SceneFactory {
  return async (engine) => {
    const scene = new Scene(engine);
    const canvas = engine.getRenderingCanvas();
    if (!canvas) throw new Error('Engine has no canvas');
    scene.clearColor = new Color4(0.05, 0.03, 0.02, 1);
    scene.skipPointerMovePicking = true;
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogColor = new Color3(0.12, 0.07, 0.04);
    scene.fogDensity = 0.012;
    const ip = scene.imageProcessingConfiguration;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = 1.45;
    ip.contrast = 1.12;
    ip.vignetteEnabled = true;
    ip.vignetteWeight = 2.2;
    ip.vignetteColor = new Color4(0.06, 0.03, 0.01, 0);
    ip.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;

    const refs = world.assets.filter((a) => a.key === 'avatar');
    const library = await AssetLibrary.load(scene, refs, hooks.onProgress);

    // ---- Light: firelight and candlelight, a little moonlight at the windows.
    const ambient = new HemisphericLight('mr-ambient', new Vector3(0, 1, 0), scene);
    ambient.intensity = 0.62;
    ambient.diffuse = new Color3(1, 0.78, 0.55);
    ambient.groundColor = new Color3(0.28, 0.16, 0.08);
    const key = new DirectionalLight('mr-key', new Vector3(0.25, -1, 0.35).normalize(), scene);
    key.position = new Vector3(-4, 12, -6);
    key.intensity = 0.28;
    key.diffuse = new Color3(1, 0.85, 0.65);
    key.autoUpdateExtends = false;
    key.orthoLeft = -12;
    key.orthoRight = 12;
    key.orthoTop = 12;
    key.orthoBottom = -12;
    key.shadowMinZ = 1;
    key.shadowMaxZ = 30;
    const shadows = new ShadowGenerator(1024, key);
    shadows.usePercentageCloserFiltering = true;
    shadows.bias = 0.002;
    shadows.normalBias = 0.02;
    shadows.darkness = 0.35;
    const glow = new GlowLayer('mr-glow', scene, { mainTextureRatio: 0.5, blurKernelSize: 40 });
    glow.intensity = 0.7;

    // ---- Materials
    const floorMat = material(scene, 'mr-floor', oak(scene, 'mr-floor-tex', '#6e4526'), { specular: 0.08 });
    const darkOak = material(scene, 'mr-oak', oak(scene, 'mr-oak-tex', '#4a2c18'), { specular: 0.1 });
    const lightOak = material(scene, 'mr-oak-light', oak(scene, 'mr-oak-light-tex', '#8a5a32'), { specular: 0.1 });
    const beamMat = material(scene, 'mr-beam', null, { tint: '#2e1b0e' });
    const plasterMat = material(scene, 'mr-plaster', plaster(scene), { specular: 0.02 });
    const stoneMat = material(scene, 'mr-stone', stones(scene));
    const ironMat = material(scene, 'mr-iron', null, { tint: '#2a2522', specular: 0.3 });
    const brassMat = material(scene, 'mr-brass', null, { tint: '#b0802f', specular: 0.5 });
    const capMat = material(scene, 'mr-cap', null, { tint: '#b8402f', specular: 0.15 });
    const stemMat = material(scene, 'mr-stem', null, { tint: '#ead9b8' });
    const dotMat = material(scene, 'mr-dot', null, { tint: '#f6ecd6' });
    const waxMat = material(scene, 'mr-wax', null, { tint: '#f1e4c4', emissive: '#3a2a14' });
    const pewter = material(scene, 'mr-pewter', null, { tint: '#9a9890', specular: 0.4 });
    const ale = material(scene, 'mr-ale', null, { tint: '#c88a2a', emissive: '#3a2008' });
    const curtainMat = material(scene, 'mr-curtain', null, { tint: '#7a1f22' });
    const rugMat = material(scene, 'mr-rug', null, { tint: '#5a2a2a' });
    const glassMat = material(scene, 'mr-window', null, { tint: '#000000', emissive: '#22345a' });
    const skinMat = material(scene, 'mr-drumskin', null, { tint: '#efe2c4' });
    const clothMat = material(scene, 'mr-cloth', null, { tint: '#8a2f2a' });
    const flameTex = glowDisc(scene, 'mr-flame');
    const flameMat = material(scene, 'mr-flame', null, { tint: '#000000', emissive: '#ffb347' });
    flameMat.emissiveTexture = flameTex;
    flameMat.opacityTexture = flameTex;
    flameMat.disableLighting = true;
    flameMat.backFaceCulling = false;
    const bottleMats = ['#2f5a3a', '#6a2a2a', '#7a5a2a', '#2a3a5a'].map((c, i) => material(scene, `mr-bottle-${i}`, null, { tint: c as `#${string}`, specular: 0.6 }));

    // ---- Collections
    const statics: Mesh[] = [];
    const casters = new Set<Mesh>();
    const colliders: Collider2D[] = [];
    const walkable: AbstractMesh[] = [];
    const flames: { mesh: Mesh; phase: number }[] = [];
    const keep = (m: Mesh, cast = false) => {
      m.isPickable = false;
      m.receiveShadows = true;
      statics.push(m);
      if (cast) casters.add(m);
      return m;
    };
    const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, mat: StandardMaterial, cast = false, yaw = 0) => {
      const b = CreateBox(name, { width: w, height: h, depth: d }, scene);
      b.position.set(x, y, z);
      b.rotation.y = yaw;
      b.material = mat;
      return keep(b, cast);
    };
    const cyl = (name: string, dia: number, h: number, x: number, y: number, z: number, mat: StandardMaterial, cast = false, tess = 16) => {
      const c = CreateCylinder(name, { diameter: dia, height: h, tessellation: tess }, scene);
      c.position.set(x, y, z);
      c.material = mat;
      return keep(c, cast);
    };
    const candle = (x: number, y: number, z: number, h = 0.16) => {
      cyl('mr-candle', 0.06, h, x, y + h / 2, z, waxMat, false, 8);
      const f = CreatePlane('mr-flame', { width: 0.1, height: 0.16 }, scene);
      f.position.set(x, y + h + 0.06, z);
      f.billboardMode = Mesh.BILLBOARDMODE_Y;
      f.material = flameMat;
      f.isPickable = false;
      glow.addIncludedOnlyMesh(f);
      flames.push({ mesh: f, phase: Math.random() * 10 });
    };

    // ---- The room: plank floor, oak wainscot, plaster between dark beams.
    const floor = CreateGround('mr-floor', { width: W * 2, height: D * 2 }, scene);
    floor.material = floorMat;
    tile(floor, 5, 4.5);
    keep(floor);
    walkable.push(floor);
    const ceiling = CreatePlane('mr-ceiling', { width: W * 2, height: D * 2 }, scene);
    ceiling.rotation.x = -Math.PI / 2;
    ceiling.position.y = H;
    ceiling.material = darkOak;
    keep(ceiling);
    const wall = (len: number, x: number, z: number, yaw: number) => {
      const p = CreatePlane('mr-wall', { width: len, height: H - 1.1 }, scene);
      p.position.set(x, 1.1 + (H - 1.1) / 2, z);
      p.rotation.y = yaw;
      p.material = plasterMat;
      tile(p, len / 4, 1);
      keep(p);
      const inward = new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).scale(0.06);
      box('mr-wainscot', len, 1.1, 0.12, x + inward.x, 0.55, z + inward.z, darkOak, false, yaw);
      box('mr-rail', len, 0.1, 0.2, x + inward.x * 1.5, 1.12, z + inward.z * 1.5, beamMat, false, yaw);
    };
    wall(W * 2, 0, D, 0);
    wall(W * 2, 0, -D, Math.PI);
    wall(D * 2, -W, 0, -Math.PI / 2);
    wall(D * 2, W, 0, Math.PI / 2);
    // Posts and beams: the timber frame.
    for (const x of [-W + 0.12, -2.8, 2.8, W - 0.12]) {
      for (const z of [-D + 0.12, D - 0.12]) box('mr-post', 0.3, H, 0.3, x, H / 2, z, beamMat);
    }
    for (const z of [-D + 0.12, -1.9, 1.9, D - 0.12]) {
      for (const x of [-W + 0.12, W - 0.12]) box('mr-post', 0.3, H, 0.3, x, H / 2, z, beamMat);
    }
    for (const z of [-4.8, -1.6, 1.6, 4.8]) box('mr-beam', W * 2, 0.35, 0.3, 0, H - 0.18, z, beamMat);
    box('mr-ridge', 0.35, 0.35, D * 2, 0, H - 0.18, 0, beamMat);

    // Windows: small leaded panes glowing night-blue.
    const windowAt = (x: number, z: number, yaw: number) => {
      const out = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const pane = CreatePlane('mr-window', { width: 1.1, height: 1.3 }, scene);
      pane.position.set(x - out.x * 0.02, 2.5, z - out.z * 0.02);
      pane.rotation.y = yaw + Math.PI;
      pane.material = glassMat;
      keep(pane);
      glow.addIncludedOnlyMesh(pane);
      box('mr-mullion', 0.06, 1.3, 0.08, x - out.x * 0.05, 2.5, z - out.z * 0.05, beamMat, false, yaw);
      box('mr-transom', 1.1, 0.06, 0.08, x - out.x * 0.05, 2.5, z - out.z * 0.05, beamMat, false, yaw);
      box('mr-sill', 1.3, 0.08, 0.25, x - out.x * 0.1, 1.82, z - out.z * 0.1, darkOak, false, yaw);
    };
    windowAt(-2.0, -D, Math.PI);
    windowAt(2.0, -D, Math.PI);
    windowAt(-W, -0.2 + 6.0, -Math.PI / 2);
    windowAt(W, 6.0, Math.PI / 2);

    // Door (south) with a lantern over it.
    box('mr-door', 1.5, 2.4, 0.1, 0, 1.2, -D + 0.05, darkOak);
    box('mr-door-frame', 1.8, 0.2, 0.2, 0, 2.5, -D + 0.1, beamMat);

    // ---- The hearth (west wall): stone chimney breast, fire, mantel.
    const hx = -W + 0.55;
    box('mr-hearth', 1.1, H, 3.0, hx, H / 2, 0, stoneMat, true);
    box('mr-hearth-mouth', 0.4, 1.2, 1.6, hx + 0.4, 0.75, 0, material(scene, 'mr-soot', null, { tint: '#120a06' }));
    box('mr-mantel', 0.6, 0.15, 3.3, hx + 0.35, 1.7, 0, darkOak);
    for (let i = 0; i < 4; i++) {
      const f = CreatePlane('mr-fire', { width: 0.55, height: 0.8 }, scene);
      f.position.set(hx + 0.62, 0.55, -0.45 + i * 0.3);
      f.billboardMode = Mesh.BILLBOARDMODE_Y;
      f.material = flameMat;
      f.isPickable = false;
      glow.addIncludedOnlyMesh(f);
      flames.push({ mesh: f, phase: i * 1.7 });
    }
    for (const z of [-0.4, 0.15, 0.6]) {
      const log = cyl('mr-log', 0.16, 0.9, hx + 0.62, 0.22, z, darkOak);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = 0.3 * z;
    }
    candle(hx + 0.35, 1.78, -1.3);
    candle(hx + 0.35, 1.78, 1.3, 0.2);
    for (const z of [-0.6, -0.3, 0.4, 0.7]) cyl('mr-mug', 0.12, 0.16, hx + 0.35, 1.86, z, pewter, false, 10);
    const fireLight = new PointLight('mr-fire-light', new Vector3(hx + 1.3, 1.0, 0), scene);
    fireLight.diffuse = new Color3(1, 0.55, 0.22);
    fireLight.range = 12;
    colliders.push({ kind: 'box', x: hx, z: 0, halfWidth: 0.9, halfDepth: 1.6, yaw: 0 });

    // ---- The bar (east wall): counter, shelves of bottles, barrels.
    const bx = BAR.x;
    box('mr-bar', 0.75, 1.0, BAR.len, bx, 0.5, BAR.z, darkOak, true);
    box('mr-bar-front', 0.08, 0.9, BAR.len - 0.2, bx - 0.4, 0.5, BAR.z, lightOak);
    box('mr-bar-rail', 0.12, 0.08, BAR.len, bx - 0.5, 0.25, BAR.z, brassMat);
    box('mr-bar-top', 1.05, 0.09, BAR.len + 0.3, bx, 1.05, BAR.z, lightOak, true);
    for (const z of [-1.5, -0.6, 0.3, 1.15]) {
      cyl('mr-tankard', 0.13, 0.18, bx - 0.2, 1.18, z + 0.2, z > 0 ? ale : pewter, false, 10);
    }
    // A keg with a brass tap on the counter, and tankards hanging from a rail above.
    const keg = cyl('mr-keg', 0.55, 0.7, bx + 0.1, 1.45, BAR.z + 1.55, lightOak, true, 16);
    keg.rotation.x = Math.PI / 2;
    cyl('mr-tap', 0.06, 0.25, bx - 0.15, 1.35, BAR.z + 1.15, brassMat, false, 8);
    box('mr-mug-rail', 0.06, 0.06, BAR.len, bx, 2.45, BAR.z, beamMat);
    for (let i = 0; i < 9; i++) cyl('mr-hung-mug', 0.12, 0.17, bx, 2.27, BAR.z - 1.7 + i * 0.42, pewter, false, 10);
    for (const z of [-1.8, 1.8]) box('mr-mug-hanger', 0.06, H - 2.45, 0.06, bx, (H + 2.45) / 2, BAR.z + z, beamMat);
    for (const st of BAR_STOOLS) {
      cyl('mr-bar-stool-leg', 0.12, 0.66, st.x, 0.33, st.z, darkOak, true, 8);
      cyl('mr-bar-stool', 0.45, 0.07, st.x, 0.68, st.z, curtainMat, true, 14);
    }
    const board = CreatePlane('mr-chalkboard', { width: 1.4, height: 1.0 }, scene);
    board.position.set(W - 0.06, 3.4, BAR.z);
    board.rotation.y = Math.PI / 2;
    board.material = chalkboardMaterial(scene);
    keep(board);
    for (const y of [1.6, 2.2, 2.8]) {
      box('mr-shelf', 0.35, 0.06, 3.4, W - 0.25, y, 0, darkOak);
      for (let i = 0; i < 10; i++) {
        const z = -1.5 + i * 0.33;
        const bottle = cyl('mr-bottle', 0.1, 0.32, W - 0.25, y + 0.19, z, bottleMats[(i + Math.round(y * 3)) % bottleMats.length]!, false, 8);
        bottle.scaling.y = 0.8 + ((i * 7 + y * 10) % 5) / 10;
      }
    }
    for (const [x, z, y] of [[W - 0.75, -6.3, 0.5], [W - 0.75, -6.3, 1.42], [W - 1.75, -6.4, 0.5]] as const) {
      const barrel = cyl('mr-barrel', 0.85, 1.0, x, y, z, lightOak, true, 18);
      barrel.rotation.x = y > 1 ? 0 : 0;
      for (const yy of [-0.3, 0.3]) {
        const hoop = CreateTorus('mr-hoop', { diameter: 0.86, thickness: 0.04, tessellation: 20 }, scene);
        hoop.position.set(x, y + yy, z);
        hoop.material = ironMat;
        keep(hoop);
      }
    }
    candle(bx, 1.13, -1.1, 0.14);
    candle(bx, 1.13, 1.1, 0.14);
    colliders.push({ kind: 'box', x: bx + 0.6, z: BAR.z, halfWidth: 1.15, halfDepth: BAR.len / 2 + 0.15, yaw: 0 });
    colliders.push({ kind: 'box', x: W - 1.25, z: -6.35, halfWidth: 1.0, halfDepth: 0.5, yaw: 0 });

    // ---- The toadstool stage, with a curtain and a painted sign.
    const stem = cyl('mr-stage-stem', STAGE.r * 2 * 0.85, STAGE.top - 0.1, STAGE.x, (STAGE.top - 0.1) / 2, STAGE.z, stemMat, true, 40);
    void stem;
    const cap = CreateCylinder('mr-stage-cap', { diameterTop: STAGE.r * 2, diameterBottom: STAGE.r * 2 + 0.3, height: 0.16, tessellation: 48 }, scene);
    cap.position.set(STAGE.x, STAGE.top - 0.08, STAGE.z);
    cap.material = capMat;
    keep(cap, true);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const d = CreateSphere('mr-dot', { diameter: 0.26, segments: 8 }, scene);
      d.scaling.y = 0.35;
      d.position.set(STAGE.x + Math.cos(a) * (STAGE.r + 0.05), STAGE.top - 0.12, STAGE.z + Math.sin(a) * (STAGE.r + 0.05));
      d.material = dotMat;
      keep(d);
    }
    colliders.push({ kind: 'circle', x: STAGE.x, z: STAGE.z, radius: STAGE.r + 0.15 });
    for (let i = 0; i < 9; i++) {
      const fold = CreateCylinder('mr-curtain', { diameter: 0.55, height: 3.4, tessellation: 10 }, scene);
      fold.position.set(-2.4 + i * 0.6, 1.7, D - 0.35);
      fold.scaling.z = 0.4;
      fold.material = curtainMat;
      keep(fold);
    }
    const sign = CreatePlane('mr-sign', { width: 4.2, height: 0.9 }, scene);
    sign.position.set(0, 3.75, D - 0.2);
    sign.rotation.y = Math.PI;
    sign.material = signMaterial(scene);
    keep(sign);
    const stageLight = new PointLight('mr-stage-light', new Vector3(0, 3.6, STAGE.z - 1.2), scene);
    stageLight.diffuse = new Color3(1, 0.8, 0.55);
    stageLight.intensity = 0.7;
    stageLight.range = 8;

    // ---- Chandeliers: wagon wheels of candles.
    const chandeliers: PointLight[] = [];
    for (const z of [-2.9, 1.7]) {
      const wheel = CreateTorus('mr-wheel', { diameter: 1.6, thickness: 0.09, tessellation: 24 }, scene);
      wheel.position.set(0, H - 1.5, z);
      wheel.material = darkOak;
      keep(wheel);
      cyl('mr-chain', 0.04, 1.3, 0, H - 0.7, z, ironMat, false, 6);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        candle(Math.cos(a) * 0.8, H - 1.45, z + Math.sin(a) * 0.8, 0.14);
      }
      const l = new PointLight('mr-chandelier', new Vector3(0, H - 1.7, z), scene);
      l.diffuse = new Color3(1, 0.72, 0.42);
      l.intensity = 0.6;
      l.range = 9;
      chandeliers.push(l);
    }

    // Bunting strung between the beams, and lanterns on the posts.
    const flagMats = ['#c63b32', '#d9a12b', '#3d8a4a', '#3a5fa8', '#8a4fa8', '#e06a2a'].map((c, i) =>
      material(scene, `mr-flag-${i}`, null, { tint: c as `#${string}`, emissive: '#1a1008' }),
    );
    for (const [z, sag] of [[-1.6, 0.45], [1.6, 0.4], [4.8, 0.3]] as const) {
      const n = 22;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const x = -W + 0.4 + t * (W * 2 - 0.8);
        const flag = CreatePlane('mr-flag', { width: 0.32, height: 0.42 }, scene);
        flag.position.set(x, H - 0.55 - Math.sin(t * Math.PI) * sag, z);
        flag.rotation.z = Math.PI;
        flag.material = flagMats[i % flagMats.length]!;
        flag.material.backFaceCulling = false;
        keep(flag);
      }
    }
    const lampMat = material(scene, 'mr-lamp', null, { tint: '#000000', emissive: '#ffb860' });
    for (const [x, z] of [[-2.8, -D + 0.35], [2.8, -D + 0.35], [-W + 0.35, -1.9], [-W + 0.35, 1.9], [W - 0.35, -1.9], [W - 0.35, 1.9]] as const) {
      const l = CreateSphere('mr-post-lamp', { diameter: 0.26, segments: 10 }, scene);
      l.position.set(x, 2.6, z);
      l.material = lampMat;
      keep(l);
      glow.addIncludedOnlyMesh(l);
    }

    // ---- Tables, stools and benches.
    const stoolSpots: { x: number; z: number; yaw: number }[] = [];
    for (const t of TABLES) {
      cyl('mr-table-leg', 0.22, 0.78, t.x, 0.39, t.z, darkOak, true, 10);
      const top = cyl('mr-table', 1.4, 0.08, t.x, 0.8, t.z, lightOak, true, 24);
      void top;
      candle(t.x, 0.84, t.z, 0.12);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + t.x;
        cyl('mr-mug', 0.12, 0.16, t.x + Math.cos(a) * 0.38, 0.92, t.z + Math.sin(a) * 0.38, i === 0 ? ale : pewter, false, 10);
      }
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.6;
        const sx = t.x + Math.cos(a) * 1.05;
        const sz = t.z + Math.sin(a) * 1.05;
        cyl('mr-stool', 0.45, 0.44, sx, 0.22, sz, darkOak, true, 12);
        stoolSpots.push({ x: sx, z: sz, yaw: Math.atan2(t.x - sx, t.z - sz) });
      }
      colliders.push({ kind: 'circle', x: t.x, z: t.z, radius: 0.85 });
    }
    for (const b of BENCHES) {
      box('mr-bench', 2.3, 0.08, 0.45, b.x, SEAT_HEIGHT - 0.04, b.z, lightOak, true);
      for (const dx of [-1.0, 1.0]) box('mr-bench-leg', 0.1, SEAT_HEIGHT - 0.08, 0.38, b.x + dx, (SEAT_HEIGHT - 0.08) / 2, b.z, darkOak);
      colliders.push({ kind: 'box', x: b.x, z: b.z, halfWidth: 1.15, halfDepth: 0.25, yaw: 0 });
    }
    // Every seat you can take: the benches facing the stage, the free stools
    // round the tables (gnomes sit on the others), and the bar stools.
    const stageLook = new Vector3(STAGE.x, 1.2, STAGE.z);
    const seats: Seat[] = [
      ...BENCHES.flatMap((b) => [-0.55, 0.55].map((dx) => ({ x: b.x + dx, z: b.z, yaw: 0, height: SEAT_HEIGHT, kind: 'bench' as const, look: stageLook }))),
      ...stoolSpots
        .filter((_, i) => i % 2 === 0)
        .map((s) => ({ x: s.x, z: s.z, yaw: s.yaw, height: 0.44, kind: 'stool' as const, look: new Vector3(s.x + Math.sin(s.yaw) * 1.4, 0.9, s.z + Math.cos(s.yaw) * 1.4) })),
      ...BAR_STOOLS.slice(1).map((s) => ({ x: s.x, z: s.z, yaw: Math.PI / 2, height: 0.72, kind: 'bar' as const, look: new Vector3(BAR.x + 0.8, 1.6, s.z) })),
    ];
    const rug = CreateGround('mr-rug', { width: 6.0, height: 2.2 }, scene);
    rug.position.set(0, 0.012, -1.0);
    rug.material = rugMat;
    keep(rug);

    // ---- Alcoves: a raised nook for each troupe, with its banner.
    TROUPES.forEach((troupe, i) => {
      const a = ALCOVES[i]!;
      const fwd = new Vector3(Math.sin(a.yaw), 0, Math.cos(a.yaw));
      const right = new Vector3(fwd.z, 0, -fwd.x);
      const plat = box('mr-alcove', 2.6, 0.24, 1.6, a.x, 0.12, a.z, lightOak, true, a.yaw);
      void plat;
      for (const s of [-1, 1]) {
        const p = right.scale(s * 1.25);
        box('mr-alcove-post', 0.18, 2.6, 0.18, a.x + p.x - fwd.x * 0.6, 1.3, a.z + p.z - fwd.z * 0.6, beamMat, true, a.yaw);
      }
      box('mr-alcove-lintel', 2.8, 0.22, 0.22, a.x - fwd.x * 0.6, 2.6, a.z - fwd.z * 0.6, beamMat, false, a.yaw);
      const banner = CreatePlane('mr-banner', { width: 0.9, height: 1.3 }, scene);
      banner.position.set(a.x - fwd.x * 0.74, 1.95, a.z - fwd.z * 0.74);
      banner.rotation.y = a.yaw + Math.PI;
      banner.material = bannerMaterial(scene, `mr-banner-${i}`, troupe.colour, troupe.name);
      keep(banner);
      const lantern = CreateSphere('mr-alcove-lamp', { diameter: 0.22, segments: 10 }, scene);
      lantern.position.set(a.x - fwd.x * 0.3, 2.35, a.z - fwd.z * 0.3);
      lantern.material = material(scene, `mr-lamp-${i}`, null, { tint: '#000000', emissive: troupe.colour as `#${string}` });
      keep(lantern);
      glow.addIncludedOnlyMesh(lantern);
      colliders.push({ kind: 'box', x: a.x, z: a.z, halfWidth: 1.35, halfDepth: 0.85, yaw: a.yaw });
    });

    // The camera stays inside: invisible walls just inside the real ones.
    const blockers: AbstractMesh[] = [];
    for (const [w, d, x, z] of [
      [W * 2, 0.4, 0, D - 0.15],
      [W * 2, 0.4, 0, -D + 0.15],
      [0.4, D * 2, -W + 0.15, 0],
      [0.4, D * 2, W - 0.15, 0],
    ] as const) {
      const b = CreateBox('mr-block', { width: w, height: H * 2, depth: d }, scene);
      b.position.set(x, H, z);
      b.isVisible = false;
      b.isPickable = false;
      blockers.push(b);
    }

    // ---- Merge static pieces by material (far fewer draw calls).
    const groups = new Map<StandardMaterial, Mesh[]>();
    for (const m of statics) {
      if (walkable.includes(m) || !m.material || m.getTotalVertices() === 0) continue;
      const list = groups.get(m.material as StandardMaterial) ?? [];
      list.push(m);
      groups.set(m.material as StandardMaterial, list);
    }
    for (const [mat, list] of groups) {
      if (list.length < 2 || mat === glassMat || mat === lampMat || list.some((m) => m.name === 'mr-alcove-lamp')) {
        for (const m of list) {
          if (casters.has(m)) shadows.addShadowCaster(m, false);
          m.freezeWorldMatrix();
        }
        continue;
      }
      const cast = list.some((m) => casters.has(m));
      const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
      if (!merged) continue;
      merged.name = `mr-merged-${mat.name}`;
      merged.material = mat;
      merged.isPickable = false;
      merged.receiveShadows = true;
      merged.freezeWorldMatrix();
      if (cast) shadows.addShadowCaster(merged, false);
    }

    // ---- Gnomes: the troupes in their alcoves, dancers at the tables.
    const gnomes = await loadGnomes(scene);
    const propMats = { wood: lightOak, dark: darkOak, brass: brassMat, skin: skinMat, cloth: clothMat };
    const troupeActors: Actor[][] = [];
    for (let i = 0; i < TROUPES.length; i++) {
      const troupe = TROUPES[i]!;
      const a = ALCOVES[i]!;
      const fwd = new Vector3(Math.sin(a.yaw), 0, Math.cos(a.yaw));
      const right = new Vector3(fwd.z, 0, -fwd.x);
      const actors: Actor[] = [];
      for (let m = 0; m < troupe.members.length; m++) {
        const member = troupe.members[m]!;
        const g = await gnomes.make(member.look, 0.64);
        const off = right.scale((m - 1) * 0.75).add(fwd.scale(m === 1 ? -0.15 : 0.15));
        const home = { x: a.x + off.x, z: a.z + off.z, y: 0.24, yaw: a.yaw, seated: false };
        const props = instrument(scene, member.role, g.front, propMats);
        actors.push(makeActor(g, home, m * 1.3, member.role, props));
      }
      troupeActors.push(actors);
    }
    const dancers: Actor[] = [];
    const dancerLooks = [
      { hat: '#d9a12b', shirt: '#c63b32' },
      { hat: '#8a4fa8', shirt: '#3d8a4a' },
      { hat: '#c63b32', shirt: '#d9a12b', beard: '#d8d2c6' },
      { hat: '#3a5fa8', shirt: '#efe0c0' },
      { hat: '#5a7a3a', shirt: '#8a4fa8' },
      { hat: '#e06a2a', shirt: '#2f5a8a' },
    ];
    for (let i = 0; i < dancerLooks.length; i++) {
      const s = stoolSpots[(i * 2 + 1) % stoolSpots.length]!;
      const g = await gnomes.make(dancerLooks[i]!, 0.6);
      dancers.push(makeActor(g, { x: s.x, z: s.z, y: 0.44, yaw: s.yaw, seated: true }, i * 0.9, undefined, []));
    }
    // Regulars with mugs: the table gnomes and one at the bar; the barkeep behind it.
    const mugFor = (g: Gnome) => {
      const mug = CreateCylinder('mr-held-mug', { diameter: 0.26, height: 0.32, tessellation: 10 }, scene);
      mug.parent = g.front;
      mug.material = pewter;
      mug.isPickable = false;
      return mug;
    };
    for (const d of dancers) {
      d.mug = mugFor(d.g);
      d.sip = { next: 3 + Math.random() * 12, t: -1 };
    }
    const regulars: Actor[] = [];
    {
      const st = BAR_STOOLS[0]!;
      const g = await gnomes.make({ hat: '#7a5a3a', shirt: '#4a6a8a', beard: '#d8d2c6' }, 0.6);
      const a = makeActor(g, { x: st.x, z: st.z, y: 0.7, yaw: Math.PI / 2, seated: true }, 2.3, undefined, []);
      a.mug = mugFor(g);
      a.sip = { next: 2, t: -1 };
      regulars.push(a);
      const k = await gnomes.make({ hat: '#a8322b', shirt: '#efe6d2' }, 0.62);
      const keeper = makeActor(k, { x: BAR.x + 0.75, z: BAR.z - 0.3, y: 0, yaw: -Math.PI / 2, seated: false }, 0, undefined, []);
      keeper.keeper = true;
      keeper.mug = mugFor(k);
      regulars.push(keeper);
    }
    for (const actor of [...troupeActors.flat(), ...dancers, ...regulars]) {
      for (const m of actor.g.root.getChildMeshes(false)) shadows.addShadowCaster(m, false);
    }

    function makeActor(g: Gnome, home: Actor['home'], phase: number, role: Actor['role'], props: Mesh[]): Actor {
      const pos = new Vector3(home.x, home.y, home.z);
      g.root.position.copyFrom(pos);
      g.root.rotation.y = home.yaw;
      return { g, home, pos, yaw: home.yaw, route: null, activity: 'home', phase, role, props };
    }
    /** Hop from where it is to a spot, then take up an activity there. */
    function sendTo(actor: Actor, x: number, y: number, z: number, then: Activity, delay = 0) {
      const to = new Vector3(x, y, z);
      const dist = Vector3.Distance(actor.pos, to);
      actor.route = { from: actor.pos.clone(), to, t: -delay, dur: Math.max(0.6, dist / 2.4), then };
    }

    // ---- Performing.
    const troupeView = (t: Troupe) => ({ name: t.name, style: t.style, blurb: t.blurb, colour: t.colour });
    type State =
      | { kind: 'idle' }
      | { kind: 'songbook'; troupe: number }
      | { kind: 'starting'; troupe: number; song: number; t: number }
      | { kind: 'playing'; troupe: number; song: number; perf: Performance }
      | { kind: 'ending'; troupe: number; t: number };
    let state: State = { kind: 'idle' };
    let seated: number | null = null;

    const emit = () => {
      let mode: PlaceMode | null = null;
      if (state.kind === 'songbook') {
        const t = TROUPES[state.troupe]!;
        const troupeIndex = state.troupe;
        mode = {
          kind: 'songbook',
          troupe: troupeView(t),
          songs: t.songs.map((s) => s.title),
          play: (i) => startSong(troupeIndex, i),
          leave: () => {
            state = { kind: 'idle' };
            emit();
          },
        };
      } else if (state.kind === 'starting' || state.kind === 'playing') {
        const t = TROUPES[state.troupe]!;
        mode = {
          kind: 'performing',
          troupe: troupeView(t),
          song: t.songs[state.song]!.title,
          starting: state.kind === 'starting',
          seated: seated !== null,
          stop: () => stopSong(),
        };
      }
      hooks.onModeChange?.(mode);
    };

    function startSong(troupeIndex: number, songIndex: number) {
      // A band already on stage steps down first.
      if (state.kind === 'playing') state.perf.stop();
      if (state.kind === 'playing' || state.kind === 'starting' || state.kind === 'ending') returnHome(state.troupe);
      const actors = troupeActors[troupeIndex]!;
      actors.forEach((a, i) => {
        const [x, z] = STAGE_SLOTS[i]!;
        sendTo(a, x, STAGE.top, z, 'play', i * 0.25);
      });
      state = { kind: 'starting', troupe: troupeIndex, song: songIndex, t: 0 };
      stageLight.diffuse = Color3.FromHexString(TROUPES[troupeIndex]!.colour).scale(0.6).add(new Color3(0.5, 0.4, 0.3));
      emit();
    }
    function stopSong() {
      if (state.kind === 'playing') state.perf.stop();
      else if (state.kind === 'starting') {
        returnHome(state.troupe);
        state = { kind: 'idle' };
        emit();
      }
    }
    function returnHome(troupeIndex: number) {
      for (const [i, a] of troupeActors[troupeIndex]!.entries()) sendTo(a, a.home.x, a.home.y, a.home.z, 'home', i * 0.2);
      for (const [i, d] of dancers.entries()) if (d.activity === 'dance' || d.route?.then === 'dance') sendTo(d, d.home.x, d.home.y, d.home.z, 'home', i * 0.3);
      music.setLevel(1);
      stageLight.diffuse = new Color3(1, 0.8, 0.55);
    }

    // ---- You.
    let prompt: PlacePrompt | null = null;
    const spots = [
      { id: 'exit', label: 'step back outside', x: 0, z: -D + 1.0, radius: 1.6, exitRadius: 2.2 },
      ...TROUPES.map((t, i) => {
        const a = ALCOVES[i]!;
        return { id: `troupe:${i}`, label: `ask ${t.name} for a song`, x: a.x + Math.sin(a.yaw) * 1.7, z: a.z + Math.cos(a.yaw) * 1.7, radius: 1.5, exitRadius: 2.2 };
      }),
      ...seats.map((s, i) => ({ id: `sit:${i}`, label: s.kind === 'bar' ? 'sit at the bar' : s.kind === 'stool' ? 'take a stool' : 'sit and listen', x: s.x, z: s.z, radius: 0.85, exitRadius: 1.1 })),
    ];
    let active: (typeof spots)[number] | null = null;
    const terrain = new MeshTerrain(walkable);
    const player = createPlayer(scene, canvas, world, library, shadows, {
      spawn: { x: 0, z: -D + 1.6 },
      yaw: 0,
      colliders,
      bounds: { minX: -W + 0.5, maxX: W - 0.5, minZ: -D + 0.5, maxZ: D - 0.5 },
      terrain,
      camera: { distance: 5.5, maxDistance: 9, minOcclusionDistance: 1.0, beta: 1.22 },
      onAction: (action) => {
        if (action === 'interact') interact();
        if (action === 'toggle-run') hooks.onRunModeChange?.(player.controls.alwaysRun);
      },
    });
    for (const m of player.rig.root.getChildMeshes(false)) glow.addIncludedOnlyMesh(m as Mesh);
    player.camera.camera.maxZ = 80;
    const sceneAudio = createSceneAudio(player.camera.camera);
    sceneAudio.loop('fire-loop', { volume: 0.8, at: { x: hx + 0.6, y: 0.8, z: 0 }, near: 2, far: 16, crossfade: 2.5 });
    const music = sceneAudio.music('town');
    const footsteps = createFootsteps((): Surface => 'wood');
    const postFx = createPostFx(scene, player.camera.camera, { aoRadius: 0.9, aoStrength: 1.15, bloom: 0.16 });
    let nextPop = 3;
    let nextCheers = 6;

    function interact() {
      if (seated !== null) {
        standUp();
        return;
      }
      const id = prompt?.id;
      if (!id) return;
      if (id === 'exit') {
        if (state.kind === 'playing') state.perf.stop();
        hooks.onInteract?.('exit');
      } else if (id.startsWith('troupe:')) {
        state = { kind: 'songbook', troupe: Number(id.slice(7)) };
        emit();
      } else if (id.startsWith('sit:')) sitDown(Number(id.slice(4)));
    }
    /** While a troupe plays you turn on your seat to face the stage; otherwise you face the table or bar. */
    const musicOn = () => state.kind === 'starting' || state.kind === 'playing' || state.kind === 'ending';
    const seatYaw = (s: Seat) => (musicOn() ? Math.atan2(STAGE.x - s.x, STAGE.z - s.z) : s.yaw);
    let seatedYaw = 0;
    let shotFacingStage = false;
    /**
     * A wide view of the tavern with you in it: the camera stands off to one
     * side and a little in front, so you see the knight (and his swaying)
     * with what he's looking at (the stage, the table, the bar) beyond.
     */
    function seatShot(s: Seat, yaw: number) {
      const fwd = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const looking = musicOn() ? new Vector3(STAGE.x, 1.2, STAGE.z) : s.look;
      const knight = new Vector3(s.x, 0.9, s.z);
      const target = Vector3.Lerp(knight, looking, 0.45);
      target.y = 1.15;
      // From the knight's side, swung a little forward of him so his face shows;
      // whichever side leaves the camera further inside the room.
      const behind = Math.atan2(-fwd.z, -fwd.x);
      const radius = 6.4;
      const beta = 1.18;
      const room = (alpha: number) => {
        const cx = target.x + radius * Math.sin(beta) * Math.cos(alpha);
        const cz = target.z + radius * Math.sin(beta) * Math.sin(alpha);
        return Math.min(W - Math.abs(cx), D - Math.abs(cz));
      };
      const options = [behind + 1.75, behind - 1.75, behind + 1.2, behind - 1.2, behind + 0.6, behind - 0.6];
      const ang = options.find((a) => room(a) > 0.6) ?? options.reduce((a, b) => (room(b) > room(a) ? b : a));
      player.camera.setShot({ target, alpha: ang, beta, radius });
      shotFacingStage = musicOn();
    }
    /**
     * Sit on the seat's top rather than in it: a touch higher than the
     * Library's chairs and a little back from the front edge, so the knight's
     * thighs rest on the narrow bench and stools instead of sinking through.
     */
    function seatPin(s: Seat, yaw: number) {
      const back = s.kind === 'bar' ? 0.04 : 0.07;
      player.pin({ x: s.x - Math.sin(yaw) * back, y: s.height - 0.29, z: s.z - Math.cos(yaw) * back, yaw });
    }
    function sitDown(i: number) {
      const s = seats[i]!;
      seated = i;
      seatedYaw = seatYaw(s);
      seatPin(s, seatedYaw);
      player.rig.setSitting(true);
      sound.play(['cloth-1', 'cloth-2', 'cloth-3'], { volume: 0.35, rateJitter: 0.05 });
      seatShot(s, seatedYaw);
      emit();
    }
    function standUp() {
      const s = seats[seated!]!;
      seated = null;
      const fwd = new Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw));
      player.rig.setSitting(false);
      player.rig.root.rotation.z = 0;
      player.pin({ x: s.x - fwd.x * 0.8, y: 0, z: s.z - fwd.z * 0.8, yaw: s.yaw });
      player.pin(null);
      player.camera.setShot(null, Math.atan2(-fwd.z, -fwd.x));
      sound.play(['cloth-1', 'cloth-4'], { volume: 0.35 });
      emit();
    }

    // ---- Every frame.
    let time = 0;
    const tick = scene.onBeforeRenderObservable.add(() => {
      const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
      time += dt;
      player.update(dt, blockers);
      footsteps.update(dt, player.isPinned ? 0 : player.motion.speed, player.motion.position.x, player.motion.y, player.motion.position.z);
      sceneAudio.update();

      // Fire and candles flicker.
      for (const f of flames) {
        const k = 1 + Math.sin(time * 9 + f.phase) * 0.08 + Math.sin(time * 23 + f.phase * 2) * 0.05;
        f.mesh.scaling.set(k, k * 1.05, k);
      }
      fireLight.intensity = 1.6 * (1 + Math.sin(time * 7) * 0.1 + Math.sin(time * 17) * 0.05);
      for (const [i, l] of chandeliers.entries()) l.intensity = 0.6 * (1 + Math.sin(time * 3 + i) * 0.04);
      nextPop -= dt;
      if (nextPop < 0) {
        nextPop = 4 + Math.random() * 9;
        sound.play('fire-pop', { volume: 0.3, volumeJitter: 0.3, at: { x: hx + 0.6, y: 0.8, z: 0 } });
      }

      // The band: once everyone is on stage, strike up.
      if (state.kind === 'starting') {
        state.t += dt;
        const ready = troupeActors[state.troupe]!.every((a) => !a.route);
        if (ready || state.t > 6) {
          const troupe = TROUPES[state.troupe]!;
          const perf = perform(troupe.genre, troupe.songs[state.song]!, { at: { x: STAGE.x, y: 1.4, z: STAGE.z } });
          if (perf) {
            const troupeIndex = state.troupe;
            state = { kind: 'playing', troupe: troupeIndex, song: state.song, perf };
            perf.onEnd = () => {
              for (const a of troupeActors[troupeIndex]!) a.activity = 'bow';
              state = { kind: 'ending', troupe: troupeIndex, t: 0 };
              emit();
            };
            music.setLevel(0);
            // The gnomes at the tables get up to dance.
            dancers.forEach((d, i) => {
              const [x, z] = DANCE_SLOTS[i % DANCE_SLOTS.length]!;
              const spread = i >= DANCE_SLOTS.length ? 1.2 : 0;
              sendTo(d, x + spread * (i % 2 ? 1 : -1), 0, z - spread, 'dance', 0.6 + i * 0.5);
            });
            emit();
          }
        }
      } else if (state.kind === 'ending') {
        state.t += dt;
        if (state.t > 1.6) {
          returnHome(state.troupe);
          state = { kind: 'idle' };
          emit();
        }
      } else if (state.kind === 'songbook') {
        // Walk away and the songbook closes.
        const t = spots.find((s) => s.id === `troupe:${(state as { troupe: number }).troupe}`)!;
        if (Math.hypot(player.motion.position.x - t.x, player.motion.position.z - t.z) > 3) {
          state = { kind: 'idle' };
          emit();
        }
      }
      const beat = state.kind === 'playing' ? state.perf.beat() : time * 0.6;
      const playing = state.kind === 'playing';

      for (const actor of [...troupeActors.flat(), ...dancers, ...regulars]) updateActor(actor, dt, beat, playing);
      // Now and then a table raises its mugs together: cheers!
      nextCheers -= dt;
      if (nextCheers < 0) {
        nextCheers = 14 + Math.random() * 16;
        const table = TABLES[Math.floor(Math.random() * TABLES.length)]!;
        const atTable = dancers.filter((d) => d.activity === 'home' && !d.route && Math.hypot(d.home.x - table.x, d.home.z - table.z) < 1.3);
        for (const d of atTable) if (d.sip) {
          d.sip.t = 0;
          d.sip.next = 6 + Math.random() * 10;
        }
        if (atTable.length > 0) {
          window.setTimeout(() => sound.chime({ notes: [2793, 3136, 2637], volume: 0.06, spacing: 0.03, at: { x: table.x, y: 1.2, z: table.z } }), 650);
        }
      }

      // You, enjoying it: turning to the stage when the music starts, and a sway in time.
      if (seated !== null) {
        const s = seats[seated]!;
        const want = seatYaw(s);
        const turned = turnTo(seatedYaw, want, dt * 0.8);
        if (Math.abs(turned - seatedYaw) > 1e-4) {
          seatedYaw = turned;
          seatPin(s, seatedYaw);
        }
        if (shotFacingStage !== musicOn()) seatShot(s, want);
        const b = beat * Math.PI;
        player.rig.root.rotation.z = playing ? Math.sin(b) * 0.07 : 0;
        player.rig.root.position.y += playing ? Math.abs(Math.sin(b)) * 0.02 : 0;
      }

      const next = seated !== null ? null : activeTrigger(player.motion.position, state.kind === 'songbook' ? [] : spots, active);
      active = next;
      const p = seated !== null ? { id: 'stand', action: 'stand up' } : next ? { id: next.id, action: next.label } : null;
      if (p?.id !== prompt?.id) {
        prompt = p;
        hooks.onPromptChange?.(p);
      }
    });

    function updateActor(a: Actor, dt: number, beat: number, playing: boolean) {
      const g = a.g;
      // Mugs only while sitting at home (or behind the bar), not while dancing.
      a.mug?.setEnabled(!!a.keeper || (a.activity === 'home' && !a.route));
      if (a.route) {
        const r = a.route;
        r.t += dt;
        if (r.t < 0) {
          g.pose(a.home.seated && a.activity === 'home' ? seatedPose(time, a.phase) : idlePose(time, a.phase));
          return;
        }
        const k = Math.min(1, r.t / r.dur);
        a.pos.copyFrom(Vector3.Lerp(r.from, r.to, k));
        a.pos.y += Math.abs(Math.sin(r.t * 9)) * 0.12 * (1 - k * 0.3);
        const dx = r.to.x - r.from.x;
        const dz = r.to.z - r.from.z;
        if (Math.hypot(dx, dz) > 0.05) a.yaw = Math.atan2(dx, dz);
        g.root.position.copyFrom(a.pos);
        g.root.rotation.y = a.yaw;
        g.pose(hopPose(r.t));
        if (k >= 1) {
          a.route = null;
          a.activity = r.then;
          a.pos.copyFrom(r.to);
        }
        return;
      }
      g.root.position.copyFrom(a.pos);
      switch (a.activity) {
        case 'home': {
          if (a.keeper) {
            // Polishing tankards; now and then a look round at the shelves.
            const turn = Math.sin(time * 0.15 + 1) > 0.85;
            a.yaw = turnTo(a.yaw, turn ? Math.PI / 2 : a.home.yaw, dt * 0.6);
            g.root.rotation.y = a.yaw;
            g.pose(polishPose(time));
            if (a.mug) a.mug.position.set(0.05, 0.95, 0.5);
            break;
          }
          a.yaw = turnTo(a.yaw, a.home.yaw, dt);
          g.root.rotation.y = a.yaw;
          if (a.home.seated) {
            const base = seatedPose(time, a.phase, playing ? Math.abs(Math.sin(beat * Math.PI)) : 0);
            let k = 0;
            if (a.sip) {
              a.sip.next -= dt;
              if (a.sip.next < 0 && a.sip.t < 0) {
                a.sip.t = 0;
                a.sip.next = 8 + Math.random() * 14;
              }
              if (a.sip.t >= 0) {
                a.sip.t += dt;
                k = Math.sin(Math.min(1, a.sip.t / 2.4) * Math.PI);
                if (a.sip.t > 2.4) a.sip.t = -1;
              }
            }
            g.pose(k > 0 ? drinkPose(base, k) : base);
            // The mug rests on the knee, or rises to the beard.
            if (a.mug) a.mug.position.set(0.28, 0.62 + 0.55 * k, 0.42 - 0.12 * k);
          } else if (a.role) {
            // Waiting in the alcove: noodling quietly on their instruments.
            g.pose(blend(idlePose(time, a.phase), playPose(a.role, time * 0.35, a.phase), 0.55));
          } else g.pose(idlePose(time, a.phase));
          break;
        }
        case 'play': {
          a.yaw = turnTo(a.yaw, Math.PI, dt);
          g.root.rotation.y = a.yaw;
          if (a.role) g.pose(playing ? playPose(a.role, beat, a.phase) : idlePose(time, a.phase));
          g.root.position.y = a.pos.y + (playing ? Math.abs(Math.sin(beat * Math.PI)) * 0.03 : 0);
          break;
        }
        case 'dance': {
          if (!playing) {
            g.pose(idlePose(time, a.phase));
            break;
          }
          const hop = Math.abs(Math.sin(beat * Math.PI + a.phase));
          g.root.position.y = a.pos.y + hop * 0.12;
          // Some face the band, some spin.
          const spin = dancers.indexOf(a) % 2 === 1;
          a.yaw = spin ? a.yaw + dt * 2.2 : turnTo(a.yaw, Math.PI + Math.sin(beat * 0.5 + a.phase) * 0.7, dt);
          g.root.rotation.y = a.yaw;
          g.pose(dancePose(dancers.indexOf(a), beat, a.phase));
          break;
        }
        case 'bow': {
          g.pose(bowPose(Math.min(1, Math.sin(Math.min(1, (state.kind === 'ending' ? state.t : 1) / 1.2) * Math.PI))));
          break;
        }
      }
    }

    // Read-only handle for debugging and automated checks (dev builds only).
    const debug = {
      followCamera: player.camera,
      blockers,
      player,
      get position() {
        return { ...player.motion.position, y: player.motion.y };
      },
      get activeDoor() {
        return prompt?.id ?? null;
      },
      get state() {
        return state.kind;
      },
      play: (troupe: number, song: number) => startSong(troupe, song),
      sit: (i: number) => sitDown(i),
      scene,
      terrain,
      setHour: () => {},
      overview: (alpha: number, beta: number, radius: number, target?: [number, number, number]) => {
        player.freezeCamera();
        const c = player.camera.camera;
        c.upperRadiusLimit = 100;
        c.lowerBetaLimit = 0.05;
        c.alpha = alpha;
        c.beta = beta;
        c.radius = radius;
        if (target) c.target.set(...target);
      },
    };
    if (import.meta.env.DEV) window.__town = debug as never;

    const managed: ManagedScene = {
      scene,
      dispose: () => {
        if (window.__town === (debug as never)) delete window.__town;
        if (state.kind === 'playing') state.perf.stop();
        sceneAudio.dispose();
        tick.remove();
        postFx.dispose();
        player.dispose();
        library.dispose();
        scene.dispose();
      },
    };
    return managed;
  };
}

function turnTo(from: number, to: number, dt: number) {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + d * Math.min(1, dt * 5);
}

function blend(a: Pose, b: Pose, k: number): Pose {
  const out: Pose = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Pose>;
  for (const key of keys) {
    const x = a[key] ?? [0, 0, 0];
    const y = b[key] ?? [0, 0, 0];
    out[key] = [x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k];
  }
  return out;
}

function tile(mesh: Mesh, u: number, v: number) {
  const mat = mesh.material as StandardMaterial | null;
  void mat;
  const uvs = mesh.getVerticesData('uv');
  if (!uvs) return;
  for (let i = 0; i < uvs.length; i += 2) {
    uvs[i] = uvs[i]! * u;
    uvs[i + 1] = uvs[i + 1]! * v;
  }
  mesh.setVerticesData('uv', uvs);
}

function canvasTex(scene: Scene, name: string, w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const t = new DynamicTexture(name, { width: w, height: h }, scene, true);
  paint(t.getContext() as CanvasRenderingContext2D);
  t.update();
  return t;
}

/** Warm limewashed plaster, a little uneven. */
function plaster(scene: Scene) {
  return canvasTex(scene, 'mr-plaster-tex', 256, 256, (c) => {
    c.fillStyle = '#d9c4a0';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(${Math.random() < 0.5 ? '120,90,60' : '255,245,225'},${0.03 + Math.random() * 0.06})`;
      const r = 4 + Math.random() * 18;
      c.beginPath();
      c.arc(Math.random() * 256, Math.random() * 256, r, 0, Math.PI * 2);
      c.fill();
    }
  });
}

/** Rough fieldstones for the hearth. */
function stones(scene: Scene) {
  return canvasTex(scene, 'mr-stones-tex', 256, 256, (c) => {
    c.fillStyle = '#3a3330';
    c.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      for (let x = (y / 32) % 2 ? -20 : 0; x < 256; x += 46) {
        const v = 90 + Math.random() * 50;
        c.fillStyle = `rgb(${v + 10},${v},${v - 8})`;
        c.beginPath();
        c.ellipse(x + 23, y + 16, 20, 13, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
  });
}

function signMaterial(scene: Scene) {
  const tex = canvasTex(scene, 'mr-sign-tex', 1024, 220, (c) => {
    c.fillStyle = '#3a2412';
    c.fillRect(0, 0, 1024, 220);
    c.strokeStyle = '#c8a04a';
    c.lineWidth = 10;
    c.strokeRect(14, 14, 996, 192);
    c.fillStyle = '#e8c76a';
    c.font = '108px "IM Fell English", Georgia, serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('The Merry Toadstool', 512, 116);
  });
  const m = new StandardMaterial('mr-sign', scene);
  m.diffuseTexture = tex;
  m.emissiveColor = new Color3(0.25, 0.18, 0.1);
  m.specularColor = Color3.Black();
  return m;
}

function bannerMaterial(scene: Scene, name: string, colour: string, title: string) {
  const tex = canvasTex(scene, `${name}-tex`, 256, 384, (c) => {
    c.fillStyle = colour;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(256, 0);
    c.lineTo(256, 330);
    c.lineTo(128, 384);
    c.lineTo(0, 330);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(255,230,170,0.8)';
    c.lineWidth = 6;
    c.strokeRect(14, 14, 228, 300);
    c.fillStyle = '#fff2d0';
    c.font = '30px "IM Fell English", Georgia, serif';
    c.textAlign = 'center';
    const words = title.replace(/^The /, '').split(' ');
    words.forEach((w, i) => c.fillText(w, 128, 150 + i * 40 - (words.length - 1) * 20));
    // A little musical note.
    c.beginPath();
    c.arc(118, 280, 12, 0, Math.PI * 2);
    c.fill();
    c.fillRect(127, 230, 5, 50);
  });
  tex.hasAlpha = true;
  const m = new StandardMaterial(name, scene);
  m.diffuseTexture = tex;
  m.useAlphaFromDiffuseTexture = true;
  m.transparencyMode = 1;
  m.backFaceCulling = false;
  m.specularColor = Color3.Black();
  m.emissiveColor = new Color3(0.15, 0.12, 0.08);
  return m;
}

function chalkboardMaterial(scene: Scene) {
  const tex = canvasTex(scene, 'mr-chalk-tex', 512, 384, (c) => {
    c.fillStyle = '#5a3a1e';
    c.fillRect(0, 0, 512, 384);
    c.fillStyle = '#1f2622';
    c.fillRect(16, 16, 480, 352);
    c.fillStyle = '#efe8d8';
    c.textAlign = 'center';
    c.font = '44px "IM Fell English", Georgia, serif';
    c.fillText('Today at the Toadstool', 256, 72);
    c.font = '32px "IM Fell English", Georgia, serif';
    c.textAlign = 'left';
    const lines = ['Mushroom Ale ........ 2c', 'Acorn Stout .......... 3c', 'Honey Mead ........... 4c', 'Toadstool Pie ......... 5c'];
    lines.forEach((l, i) => c.fillText(l, 52, 140 + i * 52));
  });
  const m = new StandardMaterial('mr-chalkboard', scene);
  m.diffuseTexture = tex;
  m.specularColor = Color3.Black();
  m.emissiveColor = new Color3(0.12, 0.1, 0.08);
  return m;
}
