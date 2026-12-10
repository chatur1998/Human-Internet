import {
  type AbstractMesh,
  Color3,
  CreateBox,
  CreateCylinder,
  CreateGround,
  CreatePlane,
  DynamicTexture,
  type GlowLayer,
  Mesh,
  PointerEventTypes,
  PointLight,
  type Scene,
  type ShadowGenerator,
  StandardMaterial,
  type TransformNode,
  Vector3,
} from '@/engine/babylon';
import { sound } from '@/engine/audio/soundEngine';
import type { Collider2D } from '@/engine/movement/collision2d';
import type { Player } from '@/features/avatar/player';
import type { PlaceBook, PlaceHooks, PlacePrompt } from '@/features/places/types';
import { type BookMeta, loadBook, readBookmark, saveBookmark, savedBookmark } from './catalogue';
import { closedBook } from './closedBook';
import { BOOK_SIZE, OpenBook } from './openBook';
import { loadBookFonts } from './pageArt';

/**
 * The Library's reading corner: the Classics stand by the entrance, two
 * armchairs by the fire and the benches at the reading tables.
 *
 * Walk up to the stand and look along the books; take one down (your
 * character reaches for it) and carry it; sit in a chair or at a table and
 * the book opens in front of you, the camera settling over your shoulder.
 * Turn pages with the arrow keys or by clicking a page; E or Esc closes the
 * book, and you can put it back on the stand.
 */

export interface ReadingCornerLayout {
  /** The stand's centre; it faces -z (toward the entrance). */
  stand: { x: number; z: number };
  /** Armchairs: position and the direction they face. */
  armchairs: { x: number; z: number; yaw: number }[];
  /** Bench seats at tables: where you sit, facing the table. */
  benches: { x: number; z: number; yaw: number }[];
  /** Height of bench and table tops. */
  benchHeight: number;
  tableHeight: number;
}

interface Materials {
  oak: StandardMaterial;
  trim: StandardMaterial;
  brass: StandardMaterial;
  flame: StandardMaterial;
  velvet: StandardMaterial;
}

interface Seat {
  id: string;
  x: number;
  z: number;
  yaw: number;
  /** Seat surface height. */
  height: number;
  /** Where the open book rests, relative to the seat (in the seat's frame): forward, up, and tilt. */
  book: { forward: number; up: number; tilt: number };
  kind: 'armchair' | 'bench';
}

type State =
  | { kind: 'walking' }
  | { kind: 'browsing'; index: number }
  | { kind: 'taking' }
  | { kind: 'sitting'; seat: Seat; book: OpenBook | null };

export interface ReadingCorner {
  colliders: Collider2D[];
  blockers: AbstractMesh[];
  /** Call once the player exists. */
  attach(player: Player, hooks: PlaceHooks): ReadingController;
}

export interface ReadingController {
  /** The corner's own prompt where you stand (or null to let the room's prompts show). */
  prompt(pos: { x: number; z: number }): PlacePrompt | null;
  /** True while browsing or reading: the room should not offer its own prompts. */
  readonly busy: boolean;
  interact(id: string): void;
  update(dt: number): void;
  dispose(): void;
}

const SPACING = 0.34;
const LEDGE_Y = 1.02;

export async function buildReadingCorner(
  scene: Scene,
  glow: GlowLayer,
  shadows: ShadowGenerator,
  mats: Materials,
  layout: ReadingCornerLayout,
  catalogue: BookMeta[],
): Promise<ReadingCorner> {
  await loadBookFonts();
  const colliders: Collider2D[] = [];
  const blockers: AbstractMesh[] = [];
  const statics: Mesh[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: StandardMaterial, rx = 0, ry = 0) => {
    const m = CreateBox('rc', { width: w, height: h, depth: d }, scene);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    m.material = mat;
    m.isPickable = false;
    m.receiveShadows = true;
    statics.push(m);
    return m;
  };

  // ---- The Classics stand: a slanted oak display with the books face-out under a carved crest.
  const { x: sx, z: sz } = layout.stand;
  const W = catalogue.length * SPACING + 0.4;
  box(W, 0.86, 0.62, sx, 0.43, sz, mats.oak);
  box(W + 0.08, 0.06, 0.7, sx, 0.89, sz, mats.trim);
  box(W, 0.05, 0.42, sx, LEDGE_Y - 0.08, sz - 0.02, mats.trim, -0.32);
  box(W, 0.06, 0.05, sx, LEDGE_Y - 0.1, sz - 0.24, mats.trim);
  box(W, 1.15, 0.08, sx, 1.45, sz + 0.27, mats.oak);
  for (const s of [-1, 1]) box(0.14, 2.3, 0.14, sx + (s * W) / 2, 1.15, sz + 0.25, mats.trim);
  // A moulded cornice along the top.
  box(W + 0.3, 0.1, 0.24, sx, 2.06, sz + 0.25, mats.trim);
  box(W + 0.16, 0.08, 0.18, sx, 1.98, sz + 0.25, mats.oak);
  // Plaque.
  const plaqueTex = new DynamicTexture('rc-plaque', { width: 1024, height: 180 }, scene, true);
  {
    const ctx = plaqueTex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = '#2a170c';
    ctx.fillRect(0, 0, 1024, 180);
    ctx.strokeStyle = '#d9b35a';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 1004, 160);
    ctx.fillStyle = '#e8c56a';
    ctx.textAlign = 'center';
    ctx.font = '92px "IM Fell English", Georgia, serif';
    ctx.fillText('The Classics', 512, 120);
    plaqueTex.update();
  }
  const plaqueMat = new StandardMaterial('rc-plaque', scene);
  plaqueMat.diffuseTexture = plaqueTex;
  plaqueMat.emissiveTexture = plaqueTex;
  plaqueMat.emissiveColor = new Color3(0.5, 0.45, 0.38);
  const plaque = CreatePlane('rc-plaque', { width: 1.4, height: 0.25 }, scene);
  plaque.position.set(sx, 1.88, sz + 0.22);
  plaque.material = plaqueMat;
  plaque.isPickable = false;
  // Candles at either end.
  for (const s of [-1, 1]) {
    const stick = CreateCylinder('rc-stick', { diameterTop: 0.05, diameterBottom: 0.14, height: 0.3, tessellation: 10 }, scene);
    stick.position.set(sx + s * (W / 2 - 0.12), 1.07, sz + 0.12);
    stick.material = mats.brass;
    statics.push(stick);
    const flame = CreatePlane('rc-flame', { width: 0.08, height: 0.13 }, scene);
    flame.position.set(sx + s * (W / 2 - 0.12), 1.3, sz + 0.12);
    flame.billboardMode = Mesh.BILLBOARDMODE_Y;
    flame.material = mats.flame;
    flame.isPickable = false;
    glow.addIncludedOnlyMesh(flame);
  }
  const standLight = new PointLight('rc-light', new Vector3(sx, 1.9, sz - 1.2), scene);
  standLight.diffuse = new Color3(1, 0.82, 0.55);
  standLight.range = 4.5;
  standLight.intensity = 0.9;
  colliders.push({ kind: 'box', x: sx, z: sz, halfWidth: W / 2 + 0.05, halfDepth: 0.4, yaw: 0, maxY: 2.4 });
  const standBlocker = CreateBox('rc-blocker', { width: W, height: 2.2, depth: 0.7 }, scene);
  standBlocker.position.set(sx, 1.1, sz);
  standBlocker.isVisible = false;
  standBlocker.isPickable = false;
  blockers.push(standBlocker);

  // The books, face-out and leaning back on the ledge.
  const slots = catalogue.map((meta, i) => {
    const node = closedBook(scene, meta);
    const x = sx + (i - (catalogue.length - 1) / 2) * SPACING;
    const rest = new Vector3(x, LEDGE_Y + 0.14, sz - 0.06);
    node.position.copyFrom(rest);
    node.rotation.x = -Math.PI / 2 + 0.32;
    for (const m of node.getChildMeshes()) shadows.addShadowCaster(m, false);
    return { meta, node, rest, out: 0 };
  });

  // ---- Armchairs by the fire.
  const seats: Seat[] = [];
  layout.armchairs.forEach((a, i) => {
    const chair = armchair(scene, mats);
    chair.position.set(a.x, 0, a.z);
    chair.rotation.y = a.yaw;
    for (const m of chair.getChildMeshes()) {
      m.receiveShadows = true;
      shadows.addShadowCaster(m, false);
      // Right by the fire: let the chair hide the fire's glow behind it.
      glow.addIncludedOnlyMesh(m as Mesh);
    }
    colliders.push({ kind: 'circle', x: a.x, z: a.z, radius: 0.55 });
    seats.push({ id: `armchair-${i}`, x: a.x, z: a.z, yaw: a.yaw, height: 0.46, book: { forward: 0.3, up: 0.3, tilt: -0.28 }, kind: 'armchair' });
  });
  const [a, b] = layout.armchairs;
  if (a && b) {
    // A rug before the fire, between the chairs.
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2 - 0.9;
    const rug = CreateGround('rc-rug', { width: 3.4, height: 2.2 }, scene);
    rug.position.set(mx, 0.02, mz + 0.9);
    rug.material = mats.velvet;
    rug.receiveShadows = true;
    statics.push(rug);
  }
  layout.benches.forEach((b, i) => {
    seats.push({ id: `bench-${i}`, x: b.x, z: b.z, yaw: b.yaw, height: layout.benchHeight, book: { forward: 0.78, up: layout.tableHeight - layout.benchHeight + 0.02, tilt: -0.12 }, kind: 'bench' });
  });

  for (const m of statics) {
    shadows.addShadowCaster(m, false);
    m.freezeWorldMatrix();
    glow.addIncludedOnlyMesh(m);
  }

  return {
    colliders,
    blockers,
    attach(player, hooks) {
      return controller(scene, player, hooks, { slots, seats, stand: layout.stand, standLight });
    },
  };
}

function armchair(scene: Scene, mats: Materials): TransformNode {
  const root = CreateBox('armchair-root', { size: 0.01 }, scene);
  root.isVisible = false;
  const part = (w: number, h: number, d: number, x: number, y: number, z: number, mat: StandardMaterial, rx = 0) => {
    const m = CreateBox('armchair', { width: w, height: h, depth: d }, scene);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.material = mat;
    m.parent = root;
    m.isPickable = false;
    return m;
  };
  // Facing +z: seat, tall wing back, rolled arms, short turned legs.
  part(0.78, 0.16, 0.7, 0, 0.38, 0.02, mats.velvet);
  part(0.82, 0.12, 0.74, 0, 0.27, 0.02, mats.oak);
  part(0.8, 0.95, 0.16, 0, 0.82, -0.33, mats.velvet, -0.12);
  for (const s of [-1, 1]) {
    part(0.14, 0.32, 0.72, s * 0.41, 0.52, 0.02, mats.velvet);
    part(0.2, 0.12, 0.74, s * 0.41, 0.7, 0.02, mats.velvet);
    part(0.12, 0.55, 0.22, s * 0.4, 1.02, -0.28, mats.velvet, -0.12);
    for (const z of [-0.28, 0.3]) {
      const leg = CreateCylinder('armchair-leg', { diameterTop: 0.07, diameterBottom: 0.04, height: 0.22, tessellation: 8 }, scene);
      leg.position.set(s * 0.34, 0.11, z);
      leg.material = mats.trim;
      leg.parent = root;
    }
  }
  return root;
}

function placeBook(meta: BookMeta): PlaceBook {
  return { id: meta.id, title: meta.title, author: meta.author, translator: meta.translator, year: meta.year, blurb: meta.blurb };
}

function controller(
  scene: Scene,
  player: Player,
  hooks: PlaceHooks,
  ctx: {
    slots: { meta: BookMeta; node: TransformNode; rest: Vector3; out: number }[];
    seats: Seat[];
    stand: { x: number; z: number };
    standLight: PointLight;
  },
): ReadingController {
  const { slots, seats, stand, standLight } = ctx;
  let state: State = { kind: 'walking' };
  /** The book in your hand (index into slots), if any. */
  let carried: number | null = null;
  let carriedNode: TransformNode | null = null;
  let browseIndex = Math.floor(slots.length / 2);
  let lastPage: { chapter: number; chapterTitle: string; spread: number; spreads: number } | null = null;
  let chapters: string[] = [];
  let resumeNote: string | null = null;
  /** The open book, kept updating through its closing animation too. */
  let activeBook: OpenBook | null = null;

  const standPoint = { x: stand.x, z: stand.z - 1.25 };

  const emitBrowse = () => {
    const i = (state as { index: number }).index;
    const mark = savedBookmark(slots[i]!.meta.id);
    hooks.onModeChange?.({
      kind: 'browse',
      book: placeBook(slots[i]!.meta),
      bookmark: mark ? `${mark.chapterTitle ?? `Chapter ${mark.chapter + 1}`}${mark.spreads ? `, page ${mark.spread * 2 + 1} of ${mark.spreads * 2}` : ''}` : null,
      index: i,
      count: slots.length,
      prev: () => moveBrowse(-1),
      next: () => moveBrowse(1),
      take: () => takeBook(),
      leave: () => leaveBrowse(),
    });
  };
  const emitReading = (book: OpenBook | null) => {
    if (state.kind !== 'sitting' || carried === null) return;
    hooks.onModeChange?.({
      kind: 'reading',
      book: placeBook(slots[carried]!.meta),
      page: lastPage,
      chapters,
      resume: resumeNote,
      prev: () => book?.prev(),
      next: () => book?.next(),
      goToChapter: (i) => book?.goToChapter(i),
      close: () => standUp(),
    });
  };
  const emitWalking = () => hooks.onModeChange?.(carried !== null ? { kind: 'carrying', book: placeBook(slots[carried]!.meta) } : null);

  const setAvatarVisible = (v: boolean) => player.setHidden(!v);

  // ---- Browsing the stand.
  function startBrowse() {
    if (carried !== null) return;
    state = { kind: 'browsing', index: browseIndex };
    player.pin({ x: standPoint.x, y: player.motion.y, z: standPoint.z, yaw: 0 });
    setAvatarVisible(false);
    player.camera.setShot({ target: new Vector3(stand.x, LEDGE_Y + 0.42, stand.z - 0.1), alpha: -Math.PI / 2, beta: 1.42, radius: 2.75 });
    emitBrowse();
  }
  function moveBrowse(d: number) {
    if (state.kind !== 'browsing') return;
    state.index = (state.index + d + slots.length) % slots.length;
    browseIndex = state.index;
    emitBrowse();
  }
  function leaveBrowse() {
    if (state.kind !== 'browsing') return;
    state = { kind: 'walking' };
    player.camera.setShot(null);
    setAvatarVisible(true);
    player.pin(null);
    emitWalking();
  }
  async function takeBook() {
    if (state.kind !== 'browsing') return;
    const i = state.index;
    state = { kind: 'taking' };
    player.camera.setShot(null);
    setAvatarVisible(true);
    // Step up to the book and reach for it.
    const slot = slots[i]!;
    player.pin({ x: slot.rest.x, y: player.motion.y, z: standPoint.z + 0.35, yaw: 0 });
    hooks.onModeChange?.(null);
    // Reach forward to the shelf; the book comes away as the hand closes on it.
    const reach = player.rig.playOnce('Interact');
    await wait(650);
    sound.play(['cloth-1', 'cloth-2', 'cloth-3', 'cloth-4'], { volume: 0.3, rateJitter: 0.06 });
    sound.play('book-place-1', { volume: 0.25, rate: 1.1 });
    slot.node.setEnabled(false);
    carried = i;
    carriedNode = closedBook(scene, slot.meta, `carried-${slot.meta.id}`);
    player.rig.hold(carriedNode);
    // Carried upright at your side, by the spine.
    carriedNode.rotation.set(0, 0, 0);
    player.refreshVisibility();
    await reach;
    player.pin(null);
    state = { kind: 'walking' };
    emitWalking();
  }
  async function returnBook() {
    if (carried === null || state.kind !== 'walking') return;
    const slot = slots[carried]!;
    state = { kind: 'taking' };
    player.pin({ x: slot.rest.x, y: player.motion.y, z: standPoint.z + 0.35, yaw: 0 });
    const reach = player.rig.playOnce('Interact');
    await wait(500);
    sound.play(['book-place-1', 'book-place-2'], { volume: 0.45, rateJitter: 0.05 });
    carriedNode?.dispose(false, true);
    carriedNode = null;
    slot.node.setEnabled(true);
    carried = null;
    await reach;
    player.pin(null);
    state = { kind: 'walking' };
    emitWalking();
  }

  // ---- Sitting and reading.
  async function sitAndRead(seat: Seat) {
    if (carried === null) return;
    const meta = slots[carried]!.meta;
    const fwd = new Vector3(Math.sin(seat.yaw), 0, Math.cos(seat.yaw));
    // Sit a touch back from the seat's centre.
    const back = seat.kind === 'armchair' ? -0.08 : 0;
    player.pin({ x: seat.x + fwd.x * back, y: seat.height - 0.34, z: seat.z + fwd.z * back, yaw: seat.yaw });
    player.rig.setSitting(true);
    sound.play(['cloth-1', 'cloth-2', 'cloth-3', 'cloth-4'], { volume: 0.4, rate: 0.9, rateJitter: 0.05 });
    carriedNode?.setEnabled(false);
    state = { kind: 'sitting', seat, book: null };
    lastPage = null;
    chapters = [];
    emitReading(null);
    const book = new OpenBook(scene, meta);
    const at = new Vector3(seat.x, 0, seat.z).add(fwd.scale(seat.book.forward));
    at.y = seat.height + seat.book.up;
    book.root.position.copyFrom(at);
    book.root.rotation.set(seat.book.tilt, seat.yaw, 0);
    // Rotation order: yaw first, then tilt the far edge up toward the reader.
    book.root.rotationQuaternion = null;
    book.root.rotation.y = seat.yaw;
    book.root.rotation.x = seat.book.tilt;
    book.onChange = (s) => {
      lastPage = { chapter: s.chapter, chapterTitle: s.chapterTitle, spread: s.spread, spreads: s.spreads };
      chapters = s.chapters;
      saveBookmark(meta.id, { chapter: s.chapter, spread: s.spread, chapterTitle: s.chapterTitle, spreads: s.spreads });
      emitReading(book);
    };
    (state as { book: OpenBook | null }).book = book;
    activeBook = book;
    player.camera.setShot(readingShot(book));
    // Once the camera is over your shoulder, see the book in your own lap:
    // your head steps out of the way, your arms and knees stay.
    window.setTimeout(() => {
      if (state.kind === 'sitting') player.setFirstPerson(true);
    }, 700);
    const data = await loadBook(meta.id);
    if (state.kind !== 'sitting') return;
    const saved = savedBookmark(meta.id);
    resumeNote = null;
    await book.open(data, readBookmark(meta.id));
    if (saved) {
      // The little dragon rises from the ribbon at your page, then takes it away.
      resumeNote = `You left off here, in ${saved.chapterTitle ?? `chapter ${saved.chapter + 1}`}.`;
      emitReading(book);
      void book.dragon.resume();
    } else {
      book.dragon.shimmer();
      emitReading(book);
    }
  }

  async function standUp() {
    if (state.kind !== 'sitting') return;
    const { seat, book } = state;
    state = { kind: 'taking' };
    if (book) {
      const m = book.bookmark;
      saveBookmark(book.meta.id, { ...readBookmark(book.meta.id), chapter: m.chapter, spread: m.spread });
      // The dragon swoops in and lays the ribbon at your page; then the book shuts on it.
      // Whatever you zoomed to while reading, the book closes at its normal framing.
      player.camera.resetShotZoom();
      if (!book.isBusy) await book.dragon.keepPlace();
      await book.close();
      // Hold the shut book a moment before it goes back under your arm.
      await wait(300);
      book.dispose();
      activeBook = null;
    }
    carriedNode?.setEnabled(true);
    player.setFirstPerson(false);
    player.rig.setSitting(false);
    sound.play(['cloth-1', 'cloth-2', 'cloth-3', 'cloth-4'], { volume: 0.4, rateJitter: 0.05 });
    // Step out into the open: from an armchair, to its hall side facing the fire;
    // from a bench, back from the table. The camera swings round behind you.
    const fwd = new Vector3(Math.sin(seat.yaw), 0, Math.cos(seat.yaw));
    const spot =
      seat.kind === 'armchair'
        ? { x: seat.x * 0.8, z: seat.z - 1.0, yaw: 0 }
        : { x: seat.x - fwd.x * 0.62, z: seat.z - fwd.z * 0.62, yaw: seat.yaw + Math.PI };
    const behind = Math.atan2(-Math.cos(spot.yaw), -Math.sin(spot.yaw));
    player.camera.setShot(null, behind);
    player.pin({ x: spot.x, y: 0, z: spot.z, yaw: spot.yaw });
    await wait(50);
    player.pin(null);
    state = { kind: 'walking' };
    emitWalking();
  }

  // ---- Input.
  const onKey = (e: KeyboardEvent) => {
    if (state.kind === 'browsing') {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') moveBrowse(-1);
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') moveBrowse(1);
      else if (e.code === 'Escape' || e.code === 'KeyS' || e.code === 'ArrowDown') leaveBrowse();
      else return;
      e.preventDefault();
    } else if (state.kind === 'sitting' && state.book) {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') state.book.prev();
      else if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'Space') state.book.next();
      else return;
      e.preventDefault();
    }
  };
  window.addEventListener('keydown', onKey);
  // Click a page to turn it.
  const pointer = scene.onPointerObservable.add((info) => {
    if (info.type !== PointerEventTypes.POINTERTAP || state.kind !== 'sitting' || !state.book) return;
    const book = state.book;
    const pick = scene.pick(scene.pointerX, scene.pointerY, (m) => m === book.leftPage || m === book.rightPage);
    if (pick?.hit) {
      if (pick.pickedMesh === book.rightPage) book.next();
      else book.prev();
    }
  });

  let time = 0;
  return {
    get busy() {
      return state.kind !== 'walking';
    },
    prompt(pos) {
      if (state.kind !== 'walking') return null;
      const dStand = Math.hypot(pos.x - standPoint.x, pos.z - standPoint.z);
      if (dStand < 1.6) {
        return carried === null
          ? { id: 'rc-browse', action: 'look at the Classics' }
          : { id: 'rc-return', action: `put ${slots[carried]!.meta.title} back` };
      }
      if (carried === null) return null;
      let best: Seat | null = null;
      let bestD = 1.35;
      for (const s of seats) {
        const d = Math.hypot(pos.x - s.x, pos.z - s.z);
        if (d < bestD) {
          best = s;
          bestD = d;
        }
      }
      if (best) return { id: `rc-sit:${best.id}`, action: best.kind === 'armchair' ? 'sit by the fire and read' : 'sit at the table and read' };
      return null;
    },
    interact(id) {
      if (state.kind === 'browsing') return void takeBook();
      if (state.kind === 'sitting') return void standUp();
      if (id === 'rc-browse') startBrowse();
      else if (id === 'rc-return') void returnBook();
      else if (id.startsWith('rc-sit:')) {
        const seat = seats.find((s) => `rc-sit:${s.id}` === id);
        if (seat) void sitAndRead(seat);
      }
    },
    update(dt) {
      time += dt;
      // The book you're looking at slides forward a little and catches the light.
      slots.forEach((s, i) => {
        const want = state.kind === 'browsing' && state.index === i ? 1 : 0;
        s.out += (want - s.out) * Math.min(1, dt * 8);
        s.node.position.set(s.rest.x, s.rest.y + s.out * 0.05, s.rest.z - s.out * 0.1);
      });
      if (state.kind === 'browsing') {
        const target = slots[state.index]!.rest.x;
        standLight.position.x += (target - standLight.position.x) * Math.min(1, dt * 6);
        standLight.intensity = 1.2 + Math.sin(time * 3) * 0.05;
      } else standLight.intensity = 0.9;
      activeBook?.update(dt);
    },
    dispose() {
      window.removeEventListener('keydown', onKey);
      scene.onPointerObservable.remove(pointer);
    },
  };
}

function wait(ms: number) {
  return new Promise<void>((r) => window.setTimeout(r, ms));
}


/**
 * The reading view: from your eyes, looking squarely down onto the open
 * pages (tipped a little toward you, as you'd hold a book), with the spread
 * centred and sized to fill the screen whatever its shape.
 */
function readingShot(book: OpenBook) {
  const m = book.root.computeWorldMatrix(true);
  const up = Vector3.TransformNormal(Vector3.Up(), m).normalize();
  // The page's foot is nearest the reader (the book's local -z).
  const towardReader = Vector3.TransformNormal(new Vector3(0, 0, -1), m).normalize();
  const tip = 0.18;
  const dir = up.scale(Math.cos(tip)).add(towardReader.scale(Math.sin(tip))).normalize();
  // Centre on the page surface, a touch toward the top so the text sits at eye level.
  const target = book.root.getAbsolutePosition().add(up.scale(BOOK_SIZE.block * 0.8));
  const { w, h } = BOOK_SIZE.page;
  return {
    target,
    alpha: Math.atan2(dir.z, dir.x),
    beta: Math.acos(Math.max(-1, Math.min(1, dir.y))),
    radius: 0.45,
    fit: { width: w * 2 + 0.03, height: h * Math.cos(tip) + 0.02, fill: 0.8 },
  };
}
