/**
 * Ground-plane collision for walking around a town.
 *
 * The town is flat, so the avatar is a circle on the XZ plane and obstacles
 * are simplified shapes (circles for trees/posts, rotated rectangles for
 * buildings). This is cheaper and far more predictable than colliding against
 * the visual meshes: no snagging on window sills, no falling through gaps.
 */

export interface Vec2 {
  x: number;
  z: number;
}

/**
 * Optional vertical extent. A collider only blocks a body whose height range
 * overlaps it, so a balcony railing doesn't block the floor beneath it.
 * Omitted = from the ground to the sky.
 */
interface VerticalRange {
  minY?: number;
  maxY?: number;
}

export type Collider2D =
  | ({ kind: 'circle'; x: number; z: number; radius: number } & VerticalRange)
  | ({
      kind: 'box';
      x: number;
      z: number;
      halfWidth: number;
      halfDepth: number;
      /** Same yaw convention as Babylon: local +z maps to (sin(yaw), cos(yaw)). */
      yaw: number;
    } & VerticalRange);

/** Height of the walking body, for vertical-range checks. */
const BODY_HEIGHT = 1.8;

/** Does a collider apply to a body standing at height `y`? */
export function appliesAt(c: Collider2D, y: number): boolean {
  const lo = c.minY ?? -Infinity;
  const hi = c.maxY ?? Infinity;
  // A little tolerance at the feet so stepping onto a ledge isn't blocked by it.
  return lo < y + BODY_HEIGHT && hi > y + 0.3;
}

export interface Bounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Push a circle out of one collider. Returns the corrected centre, or null if
 * they don't overlap.
 */
export function pushOut(p: Vec2, radius: number, c: Collider2D): Vec2 | null {
  if (c.kind === 'circle') {
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    const min = radius + c.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq >= min * min) return null;
    const dist = Math.sqrt(distSq);
    if (dist < 1e-6) return { x: c.x + min, z: c.z };
    const k = min / dist;
    return { x: c.x + dx * k, z: c.z + dz * k };
  }

  // Into the box's local frame. Local +x = (cos, -sin), local +z = (sin, cos).
  const cos = Math.cos(c.yaw);
  const sin = Math.sin(c.yaw);
  const dx = p.x - c.x;
  const dz = p.z - c.z;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  const cx = Math.max(-c.halfWidth, Math.min(c.halfWidth, lx));
  const cz = Math.max(-c.halfDepth, Math.min(c.halfDepth, lz));
  const ox = lx - cx;
  const oz = lz - cz;
  const distSq = ox * ox + oz * oz;

  let nx: number;
  let nz: number;
  if (distSq > 1e-12) {
    if (distSq >= radius * radius) return null;
    const dist = Math.sqrt(distSq);
    nx = cx + (ox / dist) * radius;
    nz = cz + (oz / dist) * radius;
  } else {
    // Centre is inside the box: leave through the nearest face.
    const toX = c.halfWidth - Math.abs(lx);
    const toZ = c.halfDepth - Math.abs(lz);
    if (toX < toZ) {
      nx = Math.sign(lx || 1) * (c.halfWidth + radius);
      nz = lz;
    } else {
      nx = lx;
      nz = Math.sign(lz || 1) * (c.halfDepth + radius);
    }
  }
  // Back to world space (inverse rotation).
  return { x: c.x + nx * cos + nz * sin, z: c.z - nx * sin + nz * cos };
}

/** Rough reach of a collider, for cheap rejection. */
function reach(c: Collider2D): number {
  return c.kind === 'circle' ? c.radius : Math.hypot(c.halfWidth, c.halfDepth);
}

/**
 * Move a circle by `delta`, sliding along anything it hits and staying inside
 * `bounds`. Large moves are split into sub-steps so fast movement can't
 * tunnel through thin colliders.
 */
export function moveCircle(
  start: Vec2,
  delta: Vec2,
  radius: number,
  colliders: readonly Collider2D[],
  bounds?: Bounds2D,
  /** Height of the body's feet; colliders outside its height range are ignored. */
  y = 0,
): Vec2 {
  const length = Math.hypot(delta.x, delta.z);
  const steps = Math.max(1, Math.ceil(length / (radius * 0.5)));
  let p = { ...start };

  for (let s = 0; s < steps; s++) {
    p = { x: p.x + delta.x / steps, z: p.z + delta.z / steps };
    // A few relaxation passes resolve corners where two colliders meet.
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const c of colliders) {
        if ((c.minY !== undefined || c.maxY !== undefined) && !appliesAt(c, y)) continue;
        const r = reach(c) + radius;
        if (Math.abs(p.x - c.x) > r || Math.abs(p.z - c.z) > r) continue;
        const out = pushOut(p, radius, c);
        if (out) {
          p = out;
          moved = true;
        }
      }
      if (!moved) break;
    }
    if (bounds) p = clampToBounds(p, radius, bounds);
  }
  return p;
}

export function clampToBounds(p: Vec2, radius: number, b: Bounds2D): Vec2 {
  return {
    x: Math.max(b.minX + radius, Math.min(b.maxX - radius, p.x)),
    z: Math.max(b.minZ + radius, Math.min(b.maxZ - radius, p.z)),
  };
}

export function overlapsAny(p: Vec2, radius: number, colliders: readonly Collider2D[]): boolean {
  return colliders.some((c) => pushOut(p, radius, c) !== null);
}
