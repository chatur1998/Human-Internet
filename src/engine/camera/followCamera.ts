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
  private goal: { radius: number; beta: number } | null = null;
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

  update(focus: Vector3, dt: number, blockers: readonly AbstractMesh[]): void {
    const o = this.options;
    const c = this.camera;

    // Fold in any zoom the player did since our last frame.
    this.preferredRadius = clamp(this.preferredRadius + (c.radius - this.lastSetRadius), o.minDistance, o.maxDistance);
    // The further out you zoom, the more the camera looks down: a wide view
    // becomes an aerial one instead of a long look at whatever is behind you.
    const maxBeta = 1.5 - clamp((this.preferredRadius - 14) / 40, 0, 1) * 0.6;
    if (!this.goal && c.beta > maxBeta) c.beta = approach(c.beta, maxBeta, 6, dt);
    if (this.goal) {
      this.preferredRadius = approach(this.preferredRadius, this.goal.radius, 3.5, dt);
      c.beta = approach(c.beta, this.goal.beta, 3.5, dt);
      if (Math.abs(this.preferredRadius - this.goal.radius) < 0.3 && Math.abs(c.beta - this.goal.beta) < 0.01) this.goal = null;
    }

    // Ease the look-at point after the avatar (slightly faster vertically).
    const t = c.target;
    const goal = focus.add(new Vector3(0, o.targetHeight, 0));
    c.target.set(approach(t.x, goal.x, 14, dt), approach(t.y, goal.y, 20, dt), approach(t.z, goal.z, 14, dt));

    // Ray from the look-at point toward where the camera wants to be.
    const dir = new Vector3(
      Math.cos(c.alpha) * Math.sin(c.beta),
      Math.cos(c.beta),
      Math.sin(c.alpha) * Math.sin(c.beta),
    );
    this.ray.origin.copyFrom(c.target);
    this.ray.direction.copyFrom(dir);
    this.ray.length = this.preferredRadius;

    let allowed = this.preferredRadius;
    for (const mesh of blockers) {
      // Cheap reject: only blockers within reach of the camera arm.
      const sphere = mesh.getBoundingInfo().boundingSphere;
      if (Vector3.Distance(sphere.centerWorld, c.target) > this.preferredRadius + sphere.radiusWorld) continue;
      const hit = this.ray.intersectsMesh(mesh, true);
      if (hit.hit && hit.distance < allowed) allowed = hit.distance;
    }
    // Stay a little in front of the wall so the near plane doesn't cut into it.
    const blocked = allowed < this.preferredRadius;
    const desired = blocked ? Math.max(o.minOcclusionDistance, allowed - 0.3) : this.preferredRadius;

    // Snap in immediately (never show the inside of a wall), ease back out.
    const next = desired < c.radius ? desired : approach(c.radius, desired, 4, dt);
    c.radius = next;
    this.lastSetRadius = next;
  }

  dispose(): void {
    this.camera.detachControl();
    this.camera.dispose();
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
