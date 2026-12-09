import type { Bounds2D, Collider2D, Vec2 } from '@/engine/movement/collision2d';
import type { AssetKey } from '@/types/world';
import { createRandom } from '@/utils/random';
import { type BuildingDefinition, TOWN_LAYOUT, doorPoint, enabledBuildings, facingYaw } from './townLayout';

/**
 * The whole town as data: streets, scenery buildings, props, nature, lamps,
 * villagers and the invisible gameplay shapes. Shared by every world (worlds
 * only decide which model fills each kind), deterministic (same town every
 * visit), and free of rendering code so it can be unit-tested.
 *
 * Coordinates are metres, x = east, z = north. Every model's front (door,
 * face) is its local +z; `yaw` follows Babylon's convention, local +z →
 * (sin yaw, cos yaw).
 */

export type SceneryKind = Exclude<
  AssetKey,
  'avatar' | 'building-library' | 'building-music-room' | 'building-gallery' | 'landmark'
>;

export interface Placement {
  kind: SceneryKind;
  x: number;
  z: number;
  /** Height above the ground (clouds). */
  y?: number;
  yaw: number;
  /** Size to fit the model into; undefined dimensions are unconstrained. */
  fit: { width?: number; depth?: number; height?: number };
  /** Stable number used to pick a model variant. */
  variant: number;
  /** Blocks walking. */
  collider?: Collider2D;
  /** Small decoration drawn in bulk: no colliders, no shadow casting. */
  bulk?: boolean;
}

export interface Street {
  id: string;
  points: readonly [x: number, z: number][];
  width: number;
  /** 'main' streets are paved; 'lane' surfaces are up to the world (cobbles or dirt). */
  surface: 'main' | 'lane';
}

/** A ploughed plot. Crops (if any) are separate bulk placements in rows. */
export interface Field {
  x: number;
  z: number;
  width: number;
  depth: number;
  yaw: number;
  crop: 'wheat' | 'vegetables' | 'fallow';
}

export interface Villager {
  id: string;
  x: number;
  z: number;
  yaw: number;
  variant: number;
}

export interface TownPlan {
  streets: Street[];
  fields: Field[];
  placements: Placement[];
  lamps: { x: number; z: number }[];
  villagers: Villager[];
  colliders: Collider2D[];
  bounds: Bounds2D;
  /** Where the centrepiece (well/fountain) stands and how much room it takes. */
  landmark: { radius: number; height: number };
}

export const LANDMARK = { radius: 2.2, height: 4.8 } as const;
const LAMP_RADIUS = 0.25;
const VILLAGER_RADIUS = 0.45;
const DIAGONALS = [45, 135, 225, 315] as const;

// ---------------------------------------------------------------- geometry

export function distanceToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lengthSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function distanceToStreet(x: number, z: number, street: Street): number {
  let best = Infinity;
  for (let i = 0; i < street.points.length - 1; i++) {
    const [ax, az] = street.points[i]!;
    const [bx, bz] = street.points[i + 1]!;
    best = Math.min(best, distanceToSegment(x, z, ax, az, bx, bz));
  }
  return best;
}

/** Corners (and centre) of a rotated rectangle, for overlap tests. */
function footprintPoints(x: number, z: number, w: number, d: number, yaw: number): Vec2[] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const pts: Vec2[] = [{ x, z }];
  for (const [lx, lz] of [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
    [0, d / 2],
    [0, -d / 2],
    [w / 2, 0],
    [-w / 2, 0],
  ] as const) {
    pts.push({ x: x + lx * c + lz * s, z: z - lx * s + lz * c });
  }
  return pts;
}

const yawToward = (fromX: number, fromZ: number, toX: number, toZ: number) => Math.atan2(toX - fromX, toZ - fromZ);

// ------------------------------------------------------------------ plan

let cached: TownPlan | null = null;

/** The town plan. Computed once; the result is treated as read-only. */
export function townPlan(): TownPlan {
  cached ??= buildTownPlan();
  return cached;
}

function buildTownPlan(): TownPlan {
  const random = createRandom(20261209);
  const E = TOWN_LAYOUT.extent;
  const W = TOWN_LAYOUT.wallLine;
  const R = TOWN_LAYOUT.plazaRadius;
  const placements: Placement[] = [];
  const colliders: Collider2D[] = [];

  // ---- Streets: main street from the gate, four diagonal lanes, short paths to doors.
  const streets: Street[] = [{ id: 'main', points: [[0, -R + 1], [0, -W - 6]], width: 6, surface: 'main' }];
  for (const deg of DIAGONALS) {
    const a = (deg * Math.PI) / 180;
    streets.push({
      id: `lane-${deg}`,
      points: [
        [Math.cos(a) * (R - 1), Math.sin(a) * (R - 1)],
        [Math.cos(a) * 88, Math.sin(a) * 88],
      ],
      width: 4.5,
      surface: 'lane',
    });
  }
  // Ring road linking the lanes, the classic old-town plan.
  const RING = 48;
  streets.push({
    id: 'ring',
    points: Array.from({ length: 49 }, (_, i) => {
      const a = (i / 48) * Math.PI * 2;
      return [Math.cos(a) * RING, Math.sin(a) * RING] as [number, number];
    }),
    width: 5,
    surface: 'lane',
  });
  // The old road south from the gate, out between the fields.
  streets.push({ id: 'south-road', points: [[0, -W - 6], [0, -150], [-14, -210], [-10, -280]], width: 5, surface: 'lane' });
  for (const b of TOWN_LAYOUT.buildings) {
    const [dx, dz] = doorPoint(b as BuildingDefinition, 0.5);
    const len = Math.hypot(dx, dz);
    streets.push({ id: `door-${b.id}`, points: [[(dx / len) * (R - 1), (dz / len) * (R - 1)], [dx, dz]], width: 4, surface: 'main' });
  }

  // ---- Space already taken (for rejecting new placements).
  type Blocker = (p: Vec2) => boolean;
  const blockers: Blocker[] = [
    (p) => Math.hypot(p.x, p.z) < R + 1.5,
    (p) => streets.some((s) => distanceToStreet(p.x, p.z, s) < s.width / 2 + 1),
    // Keep the spawn point and the view up the main street clear.
    (p) => Math.hypot(p.x - TOWN_LAYOUT.spawnPoint[0], p.z - TOWN_LAYOUT.spawnPoint[1]) < 3.5,
  ];
  const occupied: { x: number; z: number; r: number }[] = [];
  for (const b of TOWN_LAYOUT.buildings) {
    occupied.push({ x: b.position[0], z: b.position[1], r: Math.hypot(b.size.width, b.size.depth) / 2 + 1.5 });
  }
  const isFree = (x: number, z: number, w: number, d: number, yaw: number, opts: { inside?: boolean } = {}) => {
    const pts = footprintPoints(x, z, w, d, yaw);
    if (opts.inside !== false && pts.some((p) => Math.abs(p.x) > E - 1 || Math.abs(p.z) > E - 1)) return false;
    if (pts.some((p) => blockers.some((blocked) => blocked(p)))) return false;
    const r = Math.hypot(w, d) / 2;
    return occupied.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r * 0.85);
  };
  const occupy = (x: number, z: number, w: number, d: number) => occupied.push({ x, z, r: Math.hypot(w, d) / 2 });

  const addBuilding = (kind: SceneryKind, x: number, z: number, yaw: number, w: number, d: number, height?: number) => {
    const collider: Collider2D = { kind: 'box', x, z, halfWidth: (w / 2) * 0.88, halfDepth: (d / 2) * 0.88, yaw };
    placements.push({ kind, x, z, yaw, fit: { width: w, depth: d, height }, variant: placements.length, collider });
    colliders.push(collider);
    occupy(x, z, w, d);
  };

  // ---- Fixed set pieces (placed first so lanes fill in around them).
  // Reserved cinema lot: under construction for now.
  const cinema = TOWN_LAYOUT.buildings.find((b) => b.id === 'cinema')!;
  addBuilding('construction', cinema.position[0], cinema.position[1], facingYaw(cinema), cinema.size.width, cinema.size.depth);
  // Farm corner (east): windmill and wheat fields.
  addBuilding('windmill', 58, 26, yawToward(58, 26, 0, 0), 9, 7);
  // ---- Farmyard (east): a wheat field, a paddock with a trough and hay.
  const fields: Field[] = [];
  const fenceAround = (cx: number, cz: number, w: number, d: number, yaw: number, gateSide: number) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const toWorld = (lx: number, lz: number) => ({ x: cx + lx * c + lz * s, z: cz - lx * s + lz * c });
    const SEG = 2.6;
    // Sides: 0 = +z, 1 = +x, 2 = -z, 3 = -x (local).
    for (let side = 0; side < 4; side++) {
      const along = side % 2 === 0 ? w : d;
      const n = Math.max(1, Math.round(along / SEG));
      const len = along / n;
      for (let i = 0; i < n; i++) {
        if (side === gateSide && (i === Math.floor(n / 2) || i === Math.floor((n - 1) / 2))) continue; // gap for the gate
        const t = -along / 2 + len * (i + 0.5);
        const [lx, lz] = side === 0 ? [t, d / 2] : side === 1 ? [w / 2, t] : side === 2 ? [t, -d / 2] : [-w / 2, t];
        const p = toWorld(lx, lz);
        // Fence models run along their local z.
        const segYaw = yaw + (side % 2 === 0 ? Math.PI / 2 : 0);
        const collider: Collider2D = { kind: 'box', x: p.x, z: p.z, halfWidth: 0.15, halfDepth: len / 2, yaw: segYaw };
        placements.push({ kind: 'fence', x: p.x, z: p.z, yaw: segYaw, fit: { depth: len + 0.05 }, variant: i, collider });
        colliders.push(collider);
      }
    }
  };
  const addField = (f: Field, fenced: boolean, gateSide = 3) => {
    fields.push(f);
    occupy(f.x, f.z, f.width, f.depth);
    if (fenced) fenceAround(f.x, f.z, f.width + 1, f.depth + 1, f.yaw, gateSide);
    const c = Math.cos(f.yaw);
    const s = Math.sin(f.yaw);
    if (f.crop === 'fallow') return;
    const rowGap = f.crop === 'wheat' ? 1.1 : 1.4;
    const step = f.crop === 'wheat' ? 0.95 : 1.3;
    for (let lx = -f.width / 2 + rowGap / 2; lx < f.width / 2; lx += rowGap) {
      for (let lz = -f.depth / 2 + step / 2; lz < f.depth / 2; lz += step) {
        const jx = lx + (random() - 0.5) * 0.2;
        const jz = lz + (random() - 0.5) * 0.3;
        placements.push({
          kind: f.crop === 'wheat' ? 'crop' : 'bush',
          x: f.x + jx * c + jz * s,
          z: f.z - jx * s + jz * c,
          yaw: random() * 6.28,
          fit: { height: f.crop === 'wheat' ? 1.0 + random() * 0.25 : 0.45 + random() * 0.15 },
          // Vegetables use the two light plant variants (1 and 2), not the flowering bush.
          variant: f.crop === 'wheat' ? Math.floor(random() * 100) : 1 + Math.floor(random() * 2),
          bulk: true,
        });
      }
    }
  };
  addField({ x: 57, z: -14, width: 11, depth: 15, yaw: 0, crop: 'wheat' }, true, 3);
  // Paddock: fenced, with a trough, hay and (if the world has them) animals.
  const PADDOCK = { x: 57, z: 9, w: 11, d: 12 };
  fenceAround(PADDOCK.x, PADDOCK.z, PADDOCK.w, PADDOCK.d, 0, 3);
  occupy(PADDOCK.x, PADDOCK.z, PADDOCK.w, PADDOCK.d);
  const trough: Collider2D = { kind: 'box', x: 60.5, z: 13, halfWidth: 0.5, halfDepth: 1.3, yaw: 0 };
  placements.push({ kind: 'trough', x: 60.5, z: 13, yaw: 0, fit: { width: 1, depth: 2.6, height: 0.7 }, variant: 0, collider: trough });
  colliders.push(trough);
  for (const [hx, hz] of [[60, 5], [58.4, 4.2]] as const) {
    const c: Collider2D = { kind: 'circle', x: hx, z: hz, radius: 0.8 };
    placements.push({ kind: 'hay', x: hx, z: hz, yaw: hx, fit: { height: 1.3 }, variant: 0, collider: c });
    colliders.push(c);
  }
  [[54.5, 7, 0.4], [56.5, 11.5, 2.2], [59, 9, 4.1], [54, 12.5, 1.2]].forEach(([ax, az, ayaw], i) => {
    placements.push({ kind: 'animal', x: ax!, z: az!, yaw: ayaw!, fit: { height: 1.4 }, variant: i });
  });
  // Haystack and a loaded cart by the windmill.
  {
    const c: Collider2D = { kind: 'circle', x: 64, z: 33, radius: 1.8 };
    placements.push({ kind: 'haystack', x: 64, z: 33, yaw: 0.3, fit: { height: 3.6 }, variant: 0, collider: c });
    colliders.push(c);
  }

  // Orchard beside the windmill.
  for (const [ox, oz] of [[52, 44], [58, 52], [46, 52], [52, 60], [60, 40]] as const) {
    const c: Collider2D = { kind: 'circle', x: ox, z: oz, radius: 0.55 };
    placements.push({ kind: 'tree', x: ox, z: oz, yaw: ox * 0.7, fit: { height: 6.5 }, variant: ox + oz, collider: c });
    colliders.push(c);
    occupy(ox, oz, 4, 4);
  }
  // Lumber yard (west).
  addBuilding('workshop', -56, 26, yawToward(-56, 26, -40, 26), 10, 9);
  for (const [lx, lz, yaw] of [[-60, 14, 0.3], [-62, 38, -0.2], [-53, 42, 1.4]] as const) {
    placements.push({ kind: 'lumber', x: lx, z: lz, yaw, fit: { width: 5 }, variant: 0, collider: { kind: 'box', x: lx, z: lz, halfWidth: 2.4, halfDepth: 1.2, yaw } });
    colliders.push(placements.at(-1)!.collider!);
  }
  placements.push({ kind: 'wheelbarrow', x: -55, z: 16, yaw: 2.2, fit: { height: 1.0 }, variant: 0 });
  occupy(-58, 28, 16, 30);

  // ---- Houses lining the streets.
  const SLOT = 11; // spacing along a street
  const HOUSE_W = 7.5;
  const HOUSE_D = 8;
  let houseCount = 0;
  const specialFor = (n: number): SceneryKind => {
    if (n === 1) return 'inn';
    if (n === 4) return 'workshop';
    if (n === 9) return 'inn';
    if (n === 13) return 'tower';
    return 'house';
  };
  const frontage = streets.filter((s) => s.id === 'main' || s.id === 'ring' || s.id.startsWith('lane-'));
  for (const street of frontage) {
    const len = polylineLength(street);
    const start = street.id === 'ring' ? 0 : R + 10;
    for (const side of [-1, 1] as const) {
      for (let t = start; t < len - 2; t += SLOT) {
        const { x: px, z: pz, ux, uz } = pointAlong(street, t);
        // Normal pointing away from the street on this side.
        const nx = -uz * side;
        const nz = ux * side;
        const kind = specialFor(houseCount);
        const [w, d] = kind === 'inn' ? [9, 10] : kind === 'workshop' ? [10, 9.5] : kind === 'tower' ? [7, 7] : [HOUSE_W, HOUSE_D];
        const offset = street.width / 2 + 1.6 + d / 2;
        const x = px + nx * offset;
        const z = pz + nz * offset;
        const yaw = Math.atan2(-nx, -nz); // front faces the street
        if (!isFree(x, z, w, d, yaw)) continue;
        addBuilding(kind, x, z, yaw, w, d, kind === 'tower' ? 15 : undefined);
        houseCount++;
        // A bush or two by the front corners.
        for (const corner of [-1, 1]) {
          if (random() < 0.45) continue;
          const bxp = x - nx * (d / 2 + 0.8) + ux * corner * (w / 2 - 0.2);
          const bzp = z - nz * (d / 2 + 0.8) + uz * corner * (w / 2 - 0.2);
          if (streets.some((s) => distanceToStreet(bxp, bzp, s) < s.width / 2 + 0.4)) continue;
          const flower = random() < 0.3;
          placements.push({ kind: flower ? 'flowers' : 'bush', x: bxp, z: bzp, yaw: random() * 6.28, fit: { height: flower ? 0.5 + random() * 0.25 : 1 + random() * 0.5 }, variant: Math.floor(random() * 100), bulk: true });
        }
      }
    }
  }

  // ---- Carts and hay about town (each spot used only if it's free).
  const addCart = (x: number, z: number, yaw: number, load: number) => {
    if (!isFree(x, z, 2, 4, yaw)) return false;
    const collider: Collider2D = { kind: 'box', x, z, halfWidth: 0.95, halfDepth: 2, yaw };
    placements.push({ kind: 'cart', x, z, yaw, fit: { width: 1.8, depth: 4 }, variant: load, collider });
    colliders.push(collider);
    occupy(x, z, 2, 4);
    return true;
  };
  const addHay = (x: number, z: number, stack = false) => {
    const r = stack ? 1.8 : 0.8;
    if (!isFree(x, z, r * 2, r * 2, 0)) return false;
    const collider: Collider2D = { kind: 'circle', x, z, radius: r };
    placements.push({ kind: stack ? 'haystack' : 'hay', x, z, yaw: random() * 6.28, fit: { height: stack ? 3.4 : 1.3 }, variant: 0, collider });
    colliders.push(collider);
    occupy(x, z, r * 2, r * 2);
    return true;
  };
  addCart(50, 31, 0.5, 2);
  addCart(-49, 22, 1.2, 0);
  addCart(-6.5, -64, 0.15, 1);
  addCart(36, -40, -0.6, 1);
  addCart(-38, 46, 2.4, 2);
  for (const [hx, hz, stack] of [[-8.5, -66, false], [-9, -63.6, false], [46, -30, true], [-60, 48, true], [40, 56, false], [-30, -52, false], [30, -55, true]] as const) {
    addHay(hx, hz, stack);
  }

  // ---- Town square: well, market stalls with goods, banners.
  colliders.push({ kind: 'circle', x: 0, z: 0, radius: LANDMARK.radius });
  const stallAngles = [140, 198, 214, 326, 342, 40];
  stallAngles.forEach((deg, i) => {
    const a = (deg * Math.PI) / 180;
    const x = Math.cos(a) * (R - 4);
    const z = Math.sin(a) * (R - 4);
    const yaw = yawToward(x, z, 0, 0);
    const collider: Collider2D = { kind: 'box', x, z, halfWidth: 1.7, halfDepth: 1.7, yaw };
    placements.push({ kind: 'market-stall', x, z, yaw, fit: { height: 3.4 }, variant: i, collider });
    colliders.push(collider);
    // Goods beside each stall.
    const side = { x: Math.cos(yaw), z: -Math.sin(yaw) };
    const goods: SceneryKind[] = ['crate', 'barrel', 'sack', 'crate'];
    goods.forEach((kind, j) => {
      const gx = x + side.x * (2.6 + (j % 2) * 0.9) * (j < 2 ? 1 : -1) + Math.sin(yaw) * 0.6;
      const gz = z + side.z * (2.6 + (j % 2) * 0.9) * (j < 2 ? 1 : -1) + Math.cos(yaw) * 0.6;
      const h = kind === 'barrel' ? 1.1 : kind === 'sack' ? 0.45 : 0.9;
      const c: Collider2D = { kind: 'circle', x: gx, z: gz, radius: 0.5 };
      placements.push({ kind, x: gx, z: gz, yaw: random() * 6.28, fit: { height: h }, variant: i + j, collider: c });
      colliders.push(c);
    });
  });
  addCart(7.5, -12.5, 0.1, 2);
  addHay(-7.5, -14.2);
  for (const deg of [60, 120, 165, 15]) {
    const a = (deg * Math.PI) / 180;
    const x = Math.cos(a) * (R - 1.2);
    const z = Math.sin(a) * (R - 1.2);
    if (streets.some((s) => distanceToStreet(x, z, s) < s.width / 2 + 0.5)) continue;
    const c: Collider2D = { kind: 'circle', x, z, radius: 0.3 };
    placements.push({ kind: 'flag', x, z, yaw: yawToward(x, z, 0, 0) + Math.PI / 2, fit: { height: 4.2 }, variant: deg, collider: c });
    colliders.push(c);
  }

  // ---- Lamps: ring round the square and along the streets.
  const lamps: { x: number; z: number }[] = [];
  for (let deg = 0; deg < 360; deg += 24) {
    const a = (deg * Math.PI) / 180;
    const x = Math.cos(a) * (R + 0.6);
    const z = Math.sin(a) * (R + 0.6);
    if (streets.some((s) => distanceToStreet(x, z, s) < s.width / 2 + 0.6)) continue;
    lamps.push({ x, z });
  }
  for (const street of frontage) {
    const len = polylineLength(street);
    let side = 1;
    for (let t = street.id === 'ring' ? 7 : R + 6; t < len; t += 15) {
      const { x: px, z: pz, ux, uz } = pointAlong(street, t);
      const off = street.width / 2 + 0.7;
      const x = px - uz * side * off;
      const z = pz + ux * side * off;
      side = -side;
      if (Math.abs(x) > E - 1 || Math.abs(z) > E - 1) continue;
      if (streets.some((s) => s !== street && distanceToStreet(x, z, s) < s.width / 2 + 0.5)) continue;
      if (colliders.some((c) => (c.kind === 'box' ? pointInBox(x, z, c) : Math.hypot(c.x - x, c.z - z) < c.radius + 0.6))) continue;
      lamps.push({ x, z });
    }
  }
  for (const l of lamps) colliders.push({ kind: 'circle', x: l.x, z: l.z, radius: LAMP_RADIUS });

  // ---- Walls with corner towers and the south gate.
  const SEGMENTS = 15;
  const segLen = (2 * W) / SEGMENTS;
  for (const [side, horizontal, sign] of [
    ['south', true, -1],
    ['north', true, 1],
    ['west', false, -1],
    ['east', false, 1],
  ] as const) {
    for (let i = 0; i < SEGMENTS; i++) {
      const along = -W + segLen * (i + 0.5);
      const x = horizontal ? along : sign * W;
      const z = horizontal ? sign * W : along;
      const yaw = horizontal ? (sign < 0 ? Math.PI : 0) : (sign < 0 ? -Math.PI / 2 : Math.PI / 2);
      const isGate = side === 'south' && i === Math.floor(SEGMENTS / 2);
      const collider: Collider2D = { kind: 'box', x, z, halfWidth: segLen / 2, halfDepth: 2, yaw };
      placements.push({ kind: isGate ? 'wall-gate' : 'wall', x, z, yaw: yaw + Math.PI, fit: { width: segLen + 0.05 }, variant: i, collider: isGate ? undefined : collider });
      if (!isGate) colliders.push(collider);
    }
  }
  for (const [cx, cz] of [[-W, -W], [W, -W], [-W, W], [W, W]] as const) {
    placements.push({ kind: 'wall-tower', x: cx, z: cz, yaw: yawToward(cx, cz, 0, 0), fit: { height: 12 }, variant: 0 });
  }
  for (const gx of [-segLen / 2 - 1.5, segLen / 2 + 1.5]) {
    placements.push({ kind: 'tower', x: gx, z: -W - 0.5, yaw: Math.PI, fit: { height: 17 }, variant: 0 });
  }

  // ---- Villagers going about their day.
  const villagers: Villager[] = [
    { id: 'scholar', x: -20, z: 13, yaw: yawToward(-20, 13, -28, 6), variant: 0 },
    { id: 'innkeeper-guest', x: -5.2, z: -34, yaw: yawToward(-5.2, -34, 2, -30), variant: 1 },
    { id: 'merchant', x: -9.97, z: -4.65, yaw: yawToward(-9.97, -4.65, 0, 0), variant: 3 },
    { id: 'guard', x: 5, z: -66, yaw: yawToward(5, -66, 0, -55), variant: 2 },
    { id: 'woodcutter', x: -54, z: 12, yaw: yawToward(-54, 12, -60, 14), variant: 1 },
    { id: 'farmer', x: 53, z: 20, yaw: yawToward(53, 20, 58, 26), variant: 2 },
  ];
  for (const v of villagers) colliders.push({ kind: 'circle', x: v.x, z: v.z, radius: VILLAGER_RADIUS });

  // ---- Trees inside the walls (gardens, behind houses).
  for (let attempt = 0, placed = 0; attempt < 900 && placed < 48; attempt++) {
    const x = (random() * 2 - 1) * (E - 3);
    const z = (random() * 2 - 1) * (E - 3);
    if (!isFree(x, z, 4, 4, 0)) continue;
    if (lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 3)) continue;
    if (villagers.some((v) => Math.hypot(v.x - x, v.z - z) < 3)) continue;
    const kind: SceneryKind = random() < 0.75 ? 'tree' : 'pine';
    const height = kind === 'tree' ? 7 + random() * 3 : 8 + random() * 3;
    const c: Collider2D = { kind: 'circle', x, z, radius: 0.55 };
    placements.push({ kind, x, z, yaw: random() * 6.28, fit: { height }, variant: Math.floor(random() * 100), collider: c });
    colliders.push(c);
    occupy(x, z, 3, 3);
    placed++;
  }

  // ---- Ground cover inside the walls: bushes, flowers, grass tufts.
  for (let attempt = 0, placed = 0; attempt < 6000 && placed < 1400; attempt++) {
    const x = (random() * 2 - 1) * (E + 1);
    const z = (random() * 2 - 1) * (E + 1);
    if (Math.hypot(x, z) < R + 0.5) continue;
    if (streets.some((s) => distanceToStreet(x, z, s) < s.width / 2 + 0.2)) continue;
    if (fields.some((f) => Math.abs(x - f.x) < f.width / 2 + 0.6 && Math.abs(z - f.z) < f.depth / 2 + 0.6)) continue;
    if (Math.abs(x - PADDOCK.x) < PADDOCK.w / 2 + 0.5 && Math.abs(z - PADDOCK.z) < PADDOCK.d / 2 + 0.5 && random() < 0.7) continue;
    if (colliders.some((c) => c.kind === 'box' && Math.abs(c.x - x) < c.halfWidth + c.halfDepth && Math.abs(c.z - z) < c.halfWidth + c.halfDepth && pointInBox(x, z, c))) continue;
    const roll = random();
    const kind: SceneryKind = roll < 0.88 ? 'grass' : roll < 0.93 ? 'flowers' : 'bush';
    const height = kind === 'grass' ? 0.45 + random() * 0.45 : kind === 'flowers' ? 0.4 + random() * 0.3 : 0.9 + random() * 0.6;
    placements.push({ kind, x, z, yaw: random() * 6.28, fit: { height }, variant: Math.floor(random() * 100), bulk: true });
    placed++;
  }

  // ---- Farmland outside the walls, along the road south.
  const outsideFields: (Field & { fenced: boolean })[] = [
    { x: -24, z: -96, width: 20, depth: 18, yaw: 0, crop: 'wheat', fenced: true },
    { x: 24, z: -96, width: 20, depth: 18, yaw: 0, crop: 'vegetables', fenced: true },
    { x: -48, z: -100, width: 22, depth: 24, yaw: 0.05, crop: 'fallow', fenced: false },
    { x: 48, z: -102, width: 22, depth: 26, yaw: -0.05, crop: 'wheat', fenced: false },
    { x: -26, z: -124, width: 22, depth: 22, yaw: 0, crop: 'vegetables', fenced: false },
    { x: 26, z: -126, width: 22, depth: 24, yaw: 0, crop: 'wheat', fenced: true },
    { x: 92, z: -20, width: 18, depth: 30, yaw: 0, crop: 'wheat', fenced: false },
    { x: -92, z: -24, width: 18, depth: 26, yaw: 0, crop: 'fallow', fenced: false },
  ];
  for (const f of outsideFields) addField(f, f.fenced, 3);
  for (const [hx, hz] of [[-48, -95], [-44, -106], [92, -12], [-92, -30], [48, -112]] as const) {
    placements.push({ kind: 'haystack', x: hx, z: hz, yaw: hx, fit: { height: 3.4 }, variant: 0 });
  }
  placements.push({ kind: 'cart', x: 5, z: -108, yaw: 0.05, fit: { width: 1.8, depth: 4 }, variant: 1 });
  placements.push({ kind: 'cart', x: -54, z: -88, yaw: 1.3, fit: { width: 1.8, depth: 4 }, variant: 0 });
  [[-48, -104, 0.3], [-52, -96, 2.1], [-44, -98, 4], [-92, -20, 1]].forEach(([ax, az, ayaw], i) => {
    placements.push({ kind: 'animal', x: ax!, z: az!, yaw: ayaw!, fit: { height: 1.4 }, variant: 10 + i });
  });
  const onFarmland = (x: number, z: number, margin: number) =>
    fields.some((f) => {
      const c = Math.cos(f.yaw);
      const s = Math.sin(f.yaw);
      const lx = (x - f.x) * c - (z - f.z) * s;
      const lz = (x - f.x) * s + (z - f.z) * c;
      return Math.abs(lx) < f.width / 2 + margin && Math.abs(lz) < f.depth / 2 + margin;
    }) || streets.some((st) => st.id === 'south-road' && distanceToStreet(x, z, st) < st.width / 2 + margin);

  // ---- Beyond the walls: castle, forest, meadows, hills, mountains, clouds.
  placements.push({ kind: 'castle', x: 0, z: 118, yaw: Math.PI, fit: { height: 42 }, variant: 0 });
  for (let attempt = 0, placed = 0; attempt < 3000 && placed < 230; attempt++) {
    const a = random() * Math.PI * 2;
    const r = 84 + Math.pow(random(), 0.8) * 90;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.max(Math.abs(x), Math.abs(z)) < W + 8) continue;
    // Keep the farmland, the road out of the gate and the castle hill open.
    if (onFarmland(x, z, 4)) continue;
    if (Math.hypot(x, z - 118) < 30) continue;
    const kind: SceneryKind = random() < 0.55 ? 'forest-pine' : 'forest-tree';
    placements.push({ kind, x, z, yaw: random() * 6.28, fit: { height: 8 + random() * 5 }, variant: Math.floor(random() * 100), bulk: true });
    placed++;
  }
  for (let i = 0, placed = 0; i < 4000 && placed < 900; i++) {
    const a = random() * Math.PI * 2;
    const r = 76 + random() * 70;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.max(Math.abs(x), Math.abs(z)) < W + 4) continue;
    if (onFarmland(x, z, 0.5)) continue;
    const roll = random();
    const kind: SceneryKind = roll < 0.86 ? 'grass' : roll < 0.9 ? 'flowers' : roll < 0.95 ? 'bush' : 'rock';
    const height = kind === 'grass' ? 0.5 + random() * 0.5 : kind === 'flowers' ? 0.45 + random() * 0.3 : kind === 'bush' ? 1 + random() * 0.8 : 0.8 + random() * 1.6;
    placements.push({ kind, x, z, yaw: random() * 6.28, fit: { height }, variant: Math.floor(random() * 100), bulk: true });
    placed++;
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + random() * 0.3;
    const r = 175 + random() * 30;
    placements.push({ kind: 'hill', x: Math.cos(a) * r, z: Math.sin(a) * r, yaw: random() * 6.28, fit: { width: 55 + random() * 30 }, variant: i });
  }
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + random() * 0.25;
    const r = 260 + random() * 50;
    placements.push({ kind: 'mountain', x: Math.cos(a) * r, z: Math.sin(a) * r, yaw: random() * 6.28, fit: { width: 110 + random() * 50 }, variant: i });
  }
  for (let i = 0; i < 12; i++) {
    const a = random() * Math.PI * 2;
    const r = 40 + random() * 220;
    placements.push({ kind: 'cloud', x: Math.cos(a) * r, z: Math.sin(a) * r, y: 70 + random() * 35, yaw: random() * 6.28, fit: { width: 22 + random() * 18 }, variant: i });
  }

  return {
    streets,
    fields,
    placements,
    lamps,
    villagers,
    colliders,
    bounds: { minX: -E, maxX: E, minZ: -E, maxZ: E },
    landmark: LANDMARK,
  };
}

function polylineLength(street: Street): number {
  let len = 0;
  for (let i = 0; i < street.points.length - 1; i++) {
    const [ax, az] = street.points[i]!;
    const [bx, bz] = street.points[i + 1]!;
    len += Math.hypot(bx - ax, bz - az);
  }
  return len;
}

/** Point and unit direction at arc length `t` along a street. */
function pointAlong(street: Street, t: number): { x: number; z: number; ux: number; uz: number } {
  let remaining = t;
  for (let i = 0; i < street.points.length - 1; i++) {
    const [ax, az] = street.points[i]!;
    const [bx, bz] = street.points[i + 1]!;
    const seg = Math.hypot(bx - ax, bz - az);
    if (remaining <= seg || i === street.points.length - 2) {
      const k = Math.min(1, remaining / seg);
      return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, ux: (bx - ax) / seg, uz: (bz - az) / seg };
    }
    remaining -= seg;
  }
  const [x, z] = street.points[0]!;
  return { x, z, ux: 1, uz: 0 };
}

function pointInBox(x: number, z: number, c: Extract<Collider2D, { kind: 'box' }>): boolean {
  const cos = Math.cos(c.yaw);
  const sin = Math.sin(c.yaw);
  const dx = x - c.x;
  const dz = z - c.z;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return Math.abs(lx) <= c.halfWidth + 0.3 && Math.abs(lz) <= c.halfDepth + 0.3;
}

/** One trigger in front of each enabled building's door. */
export function doorTriggers() {
  return enabledBuildings().map((b) => {
    const [x, z] = doorPoint(b, 1.4);
    // Generous radius: approaching anywhere across the middle of the facade counts.
    return { id: b.id, label: b.name, x, z, radius: 3.3, exitRadius: 4.2 };
  });
}

/** Colliders for the enterable buildings (scenery colliders live in the plan). */
export function buildingColliders(): Collider2D[] {
  return enabledBuildings().map((b) => ({
    kind: 'box',
    x: b.position[0],
    z: b.position[1],
    halfWidth: b.size.width / 2,
    halfDepth: b.size.depth / 2,
    yaw: facingYaw(b),
  }));
}

export function townColliders(): Collider2D[] {
  return [...buildingColliders(), ...townPlan().colliders];
}

export function townBounds(): Bounds2D {
  return townPlan().bounds;
}
