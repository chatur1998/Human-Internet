import { type AbstractMesh, ArcRotateCamera, Ray, type Scene, Vector3 } from '@/engine/babylon';
import { approach } from '@/engine/movement/locomotion';

export interface FollowCameraOptions {
  /** Height above the avatar's feet the camera looks at. */
  targetHeight: number;
  distance: number;
  minDistance: number;
  maxDistance: number;
  /** Closest the camera may be pulled in by a wall before it just gets close. */
  minOcclusionDistance: number;
  /** Starting yaw (ArcRotateCamera alpha). */
  alpha: number;
  beta: number;
}

const DEFAULTS: FollowCameraOptions = {
  targetHeight: 1.45,
  distance: 8,
  minDistance: 3,
  maxDistance: 85,
  minOcclusionDistance: 1.2,
  alpha: -Math.PI / 2,
  beta: 1.2,
};

/**
 * Third-person camera: an ArcRotateCamera whose target eases after the
 * avatar. Drag to orbit, scroll to zoom. When something (a building) is
 * between the avatar and the camera, the camera moves in front of it, then
 * eases back out once the view is clear.
 *
 * Only meshes flagged with `isCameraBlocker` occlude, so the ray test runs
 * against a handful of simple invisible boxes, not detailed models.
 */
/** Field of view (vertical) held during a fixed shot. */
const SHOT_FOV = 0.8;

/**
 * A fixed view. With `fit`, the distance is worked out so a subject of that
 * size (metres) fills the screen at any window shape; `radius` is then only
 * the starting guess.
 */
export interface Shot {
  target: Vector3;
  alpha: number;
  beta: number;
  radius: number;
  fit?: { width: number; height: number; fill?: number };
}

export class FollowCamera {
  readonly camera: ArcRotateCamera;
  private readonly options: FollowCameraOptions;
  /** Distance the player chose with the wheel; occlusion never overwrites it. */
  private preferredRadius: number;
  /** Radius we set last frame, to detect wheel changes made since. */
  private lastSetRadius: number;
  private readonly ray = new Ray(Vector3.Zero(), Vector3.Forward(), 1);

  constructor(scene: Scene, canvas: HTMLCanvasElement, focus: Vector3, options: Partial<FollowCameraOptions> = {}) {
    this.options = { ...DEFAULTS, ...options };
    const o = this.options;

    const target = focus.add(new Vector3(0, o.targetHeight, 0));
    this.camera = new ArcRotateCamera('follow-camera', o.alpha, o.beta, o.distance, target, scene);
    const c = this.camera;
    c.minZ = 0.1;
    c.maxZ = 600;
    c.fov = 0.9;
    c.lowerRadiusLimit = o.minOcclusionDistance;
    c.upperRadiusLimit = o.maxDistance;
    // Down to almost straight overhead, so the town can be seen from above.
    c.lowerBetaLimit = 0.08;
    c.upperBetaLimit = 1.5;
    c.wheelDeltaPercentage = 0.02;
    c.panningSensibility = 0;
    c.angularSensibilityX = 900;
    c.angularSensibilityY = 900;
    c.inertia = 0.75;
    // Arrow keys move the avatar, not the camera.
    c.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');
    c.attachControl(canvas, true);

    this.preferredRadius = o.distance;
    this.lastSetRadius = o.distance;
  }

  /** Where the camera is easing to (bird's-eye toggle), if anywhere. */
  private goal: { radius: number; beta: number; alpha?: number } | null = null;
  /** The view to return to when leaving bird's-eye view. */
  private saved: { radius: number; beta: number } | null = null;

  /** True while in (or heading to) the overhead map view. */
  get isOverhead(): boolean {
    return this.saved !== null;
  }

  /** Swing up to a high overhead view of the town, or back down to where you were. */
  toggleOverhead(): void {
    if (this.saved) {
      this.goal = this.saved;
      this.saved = null;
    } else {
      this.saved = { radius: this.preferredRadius, beta: this.camera.beta };
      this.goal = { radius: 78, beta: 0.12 };
    }
  }

  /** Ground yaw of the view, for camera-relative movement. */
  get alpha(): number {
    return this.camera.alpha;
  }

  /** Tree crowns and the like: the camera glides in front of them instead of entering them. */
  private soft: SoftObstacleGrid | null = null;
  setSoftObstacles(spheres: readonly SoftObstacle[]): void {
    this.soft = spheres.length ? new SoftObstacleGrid(spheres) : null;
  }

  /** Seconds the arm has been clear; the camera waits a moment before easing back out. */
  private clearFor = 0;
  /** Extra downward tilt added while zoomed out so buildings don't block the aerial view. */
  private crane = 0;

  /** 0 when the camera is at a comfortable distance, 1 when pressed right up behind the avatar. */
  get closeness(): number {
    return clamp((2.4 - this.camera.radius) / 1.4, 0, 1);
  }

  /** A fixed shot the camera glides to and holds (reading, browsing a shelf). */
  private shot: Shot | null = null;
  /** Your zoom within a framed shot, as a factor of the framing (1 = framed exactly). */
  private shotZoom = 1;
  private shotZoomGoal: number | null = null;
  private saveLimits: { lower: number; upper: number; lowerBeta: number; upperBeta: number; minZ: number; radius: number; beta: number } | null = null;

  /** Glide to a set view and stay there (you can still look around a little). Pass null to return to following. */
  setShot(shot: Shot | null, returnAlpha?: number): void {
    const c = this.camera;
    if (shot && !this.saveLimits) {
      this.saveLimits = { lower: c.lowerRadiusLimit ?? 0, upper: c.upperRadiusLimit ?? 100, lowerBeta: c.lowerBetaLimit ?? 0, upperBeta: c.upperBetaLimit ?? Math.PI, minZ: c.minZ, radius: this.preferredRadius, beta: c.beta };
      c.minZ = 0.02;
    }
    if (shot) {
      c.lowerRadiusLimit = 0.05;
      c.upperRadiusLimit = Math.max(shot.radius * 2.5, 2.5);
      c.lowerBetaLimit = 0.02;
      this.shotZoom = 1;
      this.shotZoomGoal = null;
    }
    if (!shot && this.saveLimits) {
      c.lowerRadiusLimit = this.saveLimits.lower;
      c.upperRadiusLimit = this.saveLimits.upper;
      c.lowerBetaLimit = this.saveLimits.lowerBeta;
      c.minZ = this.saveLimits.minZ;
      // Ease back out to a comfortable walking view: the one you had before,
      // unless that was very close or far (zooming while reading never carries over).
      this.lastSetRadius = c.radius;
      this.preferredRadius = c.radius;
      this.clearFor = 1;
      const back = clamp(this.saveLimits.radius, 4, Math.min(9, this.options.maxDistance));
      const beta = clamp(this.saveLimits.beta, 1.0, 1.35);
      this.goal = { radius: back, beta, alpha: returnAlpha === undefined ? undefined : nearestAngle(c.alpha, returnAlpha) };
      this.saveLimits = null;
    }
    this.shot = shot ? { ...shot, target: shot.target.clone(), alpha: nearestAngle(c.alpha, shot.alpha) } : null;
    this.shotT = 0;
  }
  private shotT = 0;

  /** Glide your zoom within the current shot back to its framing (e.g. as the book closes). */
  resetShotZoom(): void {
    if (this.shot) this.shotZoomGoal = 1;
  }

  /** The distance that frames the shot's subject on screen, at the current aspect ratio. */
  private shotRadius(shot: Shot): number {
    if (!shot.fit) return shot.radius;
    const half = Math.tan(SHOT_FOV / 2);
    const aspect = this.camera.getEngine().getAspectRatio(this.camera) || 1.6;
    const fill = shot.fit.fill ?? 0.88;
    const byHeight = shot.fit.height / 2 / half / fill;
    const byWidth = shot.fit.width / 2 / (half * aspect) / fill;
    return Math.max(byHeight, byWidth);
  }

  update(focus: Vector3, dt: number, blockers: readonly AbstractMesh[]): void {
    const o = this.options;
    const c = this.camera;
    if (this.shot) {
      const shot = this.shot;
      this.shotT += dt;
      const framed = this.shotRadius(shot);
      if (this.shotT < 1.4) {
        // Glide in over about a second.
        const k = 3.2;
        c.target.set(approach(c.target.x, shot.target.x, k, dt), approach(c.target.y, shot.target.y, k, dt), approach(c.target.z, shot.target.z, k, dt));
        c.alpha = approach(c.alpha, shot.alpha, k, dt);
        c.beta = approach(c.beta, shot.beta, k, dt);
        c.radius = approach(c.radius, framed, k, dt);
      } else if (shot.fit) {
        // Settled on a framed subject (the open book): the wheel zooms toward
        // its centre, the subject stays centred, and a drag can only tilt the
        // view a little before it eases back.
        const wheel = c.radius / Math.max(0.001, this.lastSetRadius);
        if (Math.abs(wheel - 1) > 1e-4) {
          this.shotZoomGoal = null;
          this.shotZoom = clamp(this.shotZoom * wheel, 0.45, 1.8);
        }
        if (this.shotZoomGoal !== null) {
          this.shotZoom = approach(this.shotZoom, this.shotZoomGoal, 4, dt);
          if (Math.abs(this.shotZoom - this.shotZoomGoal) < 0.002) this.shotZoomGoal = null;
        }
        c.radius = approach(c.radius, framed * this.shotZoom, 12, dt);
        c.target.set(approach(c.target.x, shot.target.x, 6, dt), approach(c.target.y, shot.target.y, 6, dt), approach(c.target.z, shot.target.z, 6, dt));
        const reach = 0.35;
        const da = clamp(c.alpha - shot.alpha, -reach, reach);
        const db = clamp(c.beta - shot.beta, -reach * 0.7, reach * 0.7);
        c.alpha = shot.alpha + da;
        c.beta = shot.beta + db;
      }
      c.fov = approach(c.fov, SHOT_FOV, 3, dt);
      this.lastSetRadius = c.radius;
      return;
    }

    // Fold in any zoom the player did since our last frame.
    this.preferredRadius = clamp(this.preferredRadius + (c.radius - this.lastSetRadius), o.minDistance, o.maxDistance);
    // The further out you zoom, the more the camera looks down: a wide view
    // becomes an aerial one instead of a long look at whatever is behind you.
    const maxBeta = 1.5 - clamp((this.preferredRadius - 14) / 40, 0, 1) * 0.6;
    if (!this.goal && c.beta > maxBeta) c.beta = approach(c.beta, maxBeta, 4, dt);
    if (this.goal) {
      this.preferredRadius = approach(this.preferredRadius, this.goal.radius, 3.5, dt);
      c.beta = approach(c.beta, this.goal.beta, 3.5, dt);
      if (this.goal.alpha !== undefined) c.alpha = approach(c.alpha, this.goal.alpha, 3.5, dt);
      if (Math.abs(this.preferredRadius - this.goal.radius) < 0.3 && Math.abs(c.beta - this.goal.beta) < 0.01 && (this.goal.alpha === undefined || Math.abs(c.alpha - this.goal.alpha) < 0.01)) this.goal = null;
    }

    // Ease the look-at point after the avatar (slightly faster vertically).
    const t = c.target;
    const goal = focus.add(new Vector3(0, o.targetHeight, 0));
    c.target.set(approach(t.x, goal.x, 12, dt), approach(t.y, goal.y, 10, dt), approach(t.z, goal.z, 12, dt));

    // Zoomed out, a building in the way tilts the camera to look more steeply
    // down (a crane shot) rather than yanking it in close.
    const aerial = this.preferredRadius > 16 && !this.goal;
    const userBeta = c.beta + this.crane;
    let craneGoal = 0;
    if (aerial) {
      for (let k = 0; k <= 6; k++) {
        const tilt = k * 0.1;
        const b = Math.max(0.1, userBeta - tilt);
        if (this.probe(c.alpha, b, this.preferredRadius, blockers, false).allowed >= this.preferredRadius - 0.01) {
          craneGoal = userBeta - b;
          break;
        }
        craneGoal = userBeta - b;
      }
    }
    const newCrane = approach(this.crane, craneGoal, 2.5, dt);
    c.beta = userBeta - newCrane;
    this.crane = newCrane;

    const { allowed, hits, dir } = this.probe(c.alpha, c.beta, this.preferredRadius, blockers, true);
    const blocked = allowed < this.preferredRadius - 0.01;
    const desired = blocked ? Math.max(o.minOcclusionDistance, allowed) : this.preferredRadius;

    let next: number;
    if (desired < c.radius) {
      this.clearFor = 0;
      // Glide in quickly; only snap if the camera would otherwise sit inside a wall.
      // Quick but never a jump: at most ~24 m/s of zoom.
      next = Math.max(approach(c.radius, desired, 10, dt), c.radius - 24 * dt);
      const p = c.target.add(dir.scale(next));
      for (const h of hits) {
        if (h.distance < next && insideLocalBox(h.mesh, p)) {
          next = Math.max(o.minOcclusionDistance, h.distance - 0.15);
        }
      }
    } else {
      this.clearFor += dt;
      next = this.clearFor > 0.5 ? approach(c.radius, desired, 1.8, dt) : c.radius;
    }
    c.radius = next;
    this.lastSetRadius = next;
    // A touch wider when pressed close, so tight spots (balconies, alleys) still show the room.
    c.fov = 0.9 + 0.18 * this.closeness;
  }

  /**
   * How far the camera can be from the look-at point along (alpha, beta).
   * Casts five parallel rays (a thick probe) so thin edges and corners don't
   * make the camera flicker, and stops short of tree crowns.
   * `hits` are what the centre ray passes through, to check the camera never ends up inside one.
   */
  private probe(alpha: number, beta: number, length: number, blockers: readonly AbstractMesh[], thick: boolean): { allowed: number; hits: { mesh: AbstractMesh; distance: number }[]; dir: Vector3 } {
    const c = this.camera;
    const dir = new Vector3(Math.cos(alpha) * Math.sin(beta), Math.cos(beta), Math.sin(alpha) * Math.sin(beta));
    const right = Vector3.Cross(dir, Vector3.Up());
    if (right.lengthSquared() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    const up = Vector3.Cross(right, dir).normalize();
    const offsets = thick ? [Vector3.Zero(), right.scale(0.35), right.scale(-0.35), up.scale(0.3), up.scale(-0.3)] : [Vector3.Zero()];
    const MARGIN = 0.35;
    let allowed = length;
    const hits: { mesh: AbstractMesh; distance: number }[] = [];
    const near = blockers.filter((mesh) => {
      const sphere = mesh.getBoundingInfo().boundingSphere;
      return Vector3.Distance(sphere.centerWorld, c.target) <= length + sphere.radiusWorld + 1;
    });
    for (const off of offsets) {
      this.ray.origin.copyFrom(c.target).addInPlace(off);
      this.ray.direction.copyFrom(dir);
      this.ray.length = length;
      for (const mesh of near) {
        const hit = this.ray.intersectsMesh(mesh, false);
        if (!hit.hit) continue;
        const d = hit.distance - MARGIN;
        if (d < allowed) allowed = d;
        if (off === offsets[0]) hits.push({ mesh, distance: hit.distance });
      }
    }
    if (this.soft) {
      const s = this.soft.firstHit(c.target, dir, length);
      if (s !== null && s - 0.5 < allowed) allowed = s - 0.5;
    }
    return { allowed: Math.max(0, allowed), hits, dir };
  }

  dispose(): void {
    this.camera.detachControl();
    this.camera.dispose();
  }
}

/** The angle equivalent to `to` closest to `from` (so the camera turns the short way round). */
function nearestAngle(from: number, to: number): number {
  let a = to;
  while (a - from > Math.PI) a -= Math.PI * 2;
  while (a - from < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Is a world point inside the mesh's own (oriented) bounding box? Exact for the box blockers. */
function insideLocalBox(mesh: AbstractMesh, p: Vector3): boolean {
  const local = Vector3.TransformCoordinates(p, mesh.getWorldMatrix().clone().invert());
  const { minimum, maximum } = mesh.getBoundingInfo().boundingBox;
  const m = 0.05;
  return local.x > minimum.x - m && local.x < maximum.x + m && local.y > minimum.y - m && local.y < maximum.y + m && local.z > minimum.z - m && local.z < maximum.z + m;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface SoftObstacle {
  x: number;
  y: number;
  z: number;
  r: number;
}

/** Spheres bucketed on a coarse grid, for quick "where does this ray first enter a crown" tests. */
class SoftObstacleGrid {
  private readonly cells = new Map<string, SoftObstacle[]>();
  private static readonly CELL = 12;
  constructor(spheres: readonly SoftObstacle[]) {
    for (const s of spheres) {
      const k = this.key(Math.floor(s.x / SoftObstacleGrid.CELL), Math.floor(s.z / SoftObstacleGrid.CELL));
      const list = this.cells.get(k) ?? [];
      list.push(s);
      this.cells.set(k, list);
    }
  }
  private key(i: number, j: number) {
    return `${i},${j}`;
  }
  /** Distance along the ray where it first enters a sphere, or null. Ignores spheres that hold the origin. */
  firstHit(origin: Vector3, dir: Vector3, length: number): number | null {
    const C = SoftObstacleGrid.CELL;
    const ex = origin.x + dir.x * length;
    const ez = origin.z + dir.z * length;
    const i0 = Math.floor((Math.min(origin.x, ex) - 8) / C);
    const i1 = Math.floor((Math.max(origin.x, ex) + 8) / C);
    const j0 = Math.floor((Math.min(origin.z, ez) - 8) / C);
    const j1 = Math.floor((Math.max(origin.z, ez) + 8) / C);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 120) return null;
    let best: number | null = null;
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        for (const s of this.cells.get(this.key(i, j)) ?? []) {
          const ox = origin.x - s.x;
          const oy = origin.y - s.y;
          const oz = origin.z - s.z;
          const c = ox * ox + oy * oy + oz * oz - s.r * s.r;
          if (c <= 0) continue; // the avatar's head is inside this crown: ignore it
          const b = ox * dir.x + oy * dir.y + oz * dir.z;
          const disc = b * b - c;
          if (disc < 0) continue;
          const t = -b - Math.sqrt(disc);
          if (t > 0 && t < length && (best === null || t < best)) best = t;
        }
      }
    }
    return best;
  }
}
