import type { MoveIntent } from '@/engine/controls/keyboard';
import { type Bounds2D, type Collider2D, type Vec2, moveCircle } from '@/engine/movement/collision2d';
import { LOCOMOTION, angleDelta, approach, worldDirection, yawFromDirection } from '@/engine/movement/locomotion';

/**
 * The avatar's simulation state, independent of rendering: position on the
 * ground, velocity, facing. Scenes read it each frame to place the model.
 */
export class AvatarMotion {
  position: Vec2;
  velocity: Vec2 = { x: 0, z: 0 };
  yaw: number;

  constructor(
    spawn: Vec2,
    yaw: number,
    private readonly colliders: readonly Collider2D[],
    private readonly bounds?: Bounds2D,
  ) {
    this.position = { ...spawn };
    this.yaw = yaw;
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
    this.position = moveCircle(
      before,
      { x: this.velocity.x * dt, z: this.velocity.z * dt },
      LOCOMOTION.radius,
      this.colliders,
      this.bounds,
    );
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
}
