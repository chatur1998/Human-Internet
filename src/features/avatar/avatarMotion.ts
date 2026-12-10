import type { MoveIntent } from '@/engine/controls/keyboard';
import { type Bounds2D, type Collider2D, type Vec2, moveCircle } from '@/engine/movement/collision2d';
import { LOCOMOTION, angleDelta, approach, worldDirection, yawFromDirection } from '@/engine/movement/locomotion';

/**
 * Real geometry the avatar can stand on and bump into (stairs, platforms,
 * walls of detailed models). Ground at y = 0 is always there.
 */
export interface Terrain {
  /**
   * Highest walkable surface under (x, z) that is no higher than
   * `maxY`, or null if there is none (then the ground, y = 0, is used).
   */
  floorAt(x: number, z: number, maxY: number): number | null;
  /** True if something solid stands in the way of moving from `from` to `to` with feet at `y`. */
  blocked(from: Vec2, to: Vec2, y: number): boolean;
}

/** Tallest step the avatar climbs without a ramp (stairs are usually 15–30 cm). */
export const STEP_HEIGHT = 0.55;
const GRAVITY = 22;
/** How fast the avatar rises onto a step (m/s-ish smoothing rate). */
const STEP_UP_RATE = 18;

/**
 * The avatar's simulation state, independent of rendering: position on the
 * ground, height, velocity, facing. Scenes read it each frame to place the model.
 */
export class AvatarMotion {
  position: Vec2;
  /** Height of the feet above the ground. */
  y = 0;
  velocity: Vec2 = { x: 0, z: 0 };
  private fallSpeed = 0;
  yaw: number;

  constructor(
    spawn: Vec2,
    yaw: number,
    private readonly colliders: readonly Collider2D[],
    private readonly bounds?: Bounds2D,
    private readonly terrain?: Terrain,
    spawnY = 0,
  ) {
    this.position = { ...spawn };
    this.yaw = yaw;
    this.y = spawnY;
  }

  /** Ground speed actually achieved (after collisions), m/s. */
  speed = 0;

  update(dt: number, intent: MoveIntent, cameraAlpha: number): void {
    if (dt <= 0) return;
    const dir = worldDirection(intent, cameraAlpha);
    const magnitude = Math.hypot(dir.x, dir.z);
    const top = intent.run ? LOCOMOTION.runSpeed : LOCOMOTION.walkSpeed;

    const targetVx = dir.x * top;
    const targetVz = dir.z * top;
    this.velocity = {
      x: approach(this.velocity.x, targetVx, LOCOMOTION.acceleration, dt),
      z: approach(this.velocity.z, targetVz, LOCOMOTION.acceleration, dt),
    };
    // Snap tiny residual drift to zero so idle really is idle.
    if (magnitude === 0 && Math.hypot(this.velocity.x, this.velocity.z) < 0.05) {
      this.velocity = { x: 0, z: 0 };
    }

    const before = this.position;
    const delta = { x: this.velocity.x * dt, z: this.velocity.z * dt };
    let next = this.tryMove(before, delta);
    // Blocked by terrain: slide along whichever axis still works.
    if (!next) next = this.tryMove(before, { x: delta.x, z: 0 }) ?? this.tryMove(before, { x: 0, z: delta.z }) ?? before;
    this.position = next;

    // Vertical: step up onto stairs quickly, fall off edges under gravity.
    const floor = this.floorUnder(this.position, this.y + STEP_HEIGHT);
    if (floor >= this.y) {
      this.y = approach(this.y, floor, STEP_UP_RATE, dt);
      if (floor - this.y < 0.005) this.y = floor;
      this.fallSpeed = 0;
    } else {
      this.fallSpeed += GRAVITY * dt;
      this.y = Math.max(floor, this.y - this.fallSpeed * dt);
      if (this.y === floor) this.fallSpeed = 0;
    }

    const moved = { x: this.position.x - before.x, z: this.position.z - before.z };
    this.speed = Math.hypot(moved.x, moved.z) / dt;
    // Walking into a wall shouldn't keep building speed against it.
    if (this.speed < Math.hypot(this.velocity.x, this.velocity.z) * 0.5) {
      this.velocity = { x: moved.x / dt, z: moved.z / dt };
    }

    // Face where the player is trying to go (feels better than facing the
    // slide direction when brushing along a wall).
    if (magnitude > 0) {
      const target = yawFromDirection(dir);
      this.yaw += angleDelta(this.yaw, target) * (1 - Math.exp(-LOCOMOTION.turnRate * dt));
    }
  }

  private floorUnder(p: Vec2, maxY: number): number {
    return Math.max(0, this.terrain?.floorAt(p.x, p.z, maxY) ?? 0);
  }

  /** Move with 2D collisions, then check the terrain allows it. Null if blocked. */
  private tryMove(from: Vec2, delta: Vec2): Vec2 | null {
    if (delta.x === 0 && delta.z === 0) return from;
    const to = moveCircle(from, delta, LOCOMOTION.radius, this.colliders, this.bounds, this.y);
    if (!this.terrain) return to;
    if (this.terrain.blocked(from, to, this.y)) return null;
    // A floor more than a step above the feet is a wall or ledge, not a stair.
    const ahead = this.terrain.floorAt(to.x, to.z, this.y + 2.2);
    if (ahead !== null && ahead > this.y + STEP_HEIGHT) return null;
    return to;
  }
}
