import type { MoveIntent } from '@/engine/controls/keyboard';
import type { Vec2 } from './collision2d';

/** Movement tuning, in metres and seconds. */
export const LOCOMOTION = {
  walkSpeed: 3.4,
  runSpeed: 7.5,
  /** Higher = snappier starts/stops. Exponential smoothing rate (1/s). */
  acceleration: 10,
  /** How quickly the avatar turns to face its direction of travel (1/s). */
  turnRate: 12,
  radius: 0.4,
} as const;

/**
 * Convert a camera-relative intent into a world-space direction.
 * `cameraAlpha` is an ArcRotateCamera alpha: the camera sits at
 * target + (cos α, ·, sin α), so "forward" (camera → target) is (−cos α, −sin α).
 */
export function worldDirection(intent: Pick<MoveIntent, 'x' | 'z'>, cameraAlpha: number): Vec2 {
  const fx = -Math.cos(cameraAlpha);
  const fz = -Math.sin(cameraAlpha);
  // Right of forward on the ground plane (x east, z north): (fz, −fx).
  const rx = fz;
  const rz = -fx;
  return { x: fx * intent.z + rx * intent.x, z: fz * intent.z + rz * intent.x };
}

/** Frame-rate independent exponential approach. */
export function approach(current: number, target: number, rate: number, dt: number): number {
  return target + (current - target) * Math.exp(-rate * dt);
}

/** Shortest signed difference between two angles, in (−π, π]. */
export function angleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/** Yaw that makes local +z point along `dir` (Babylon convention). */
export function yawFromDirection(dir: Vec2): number {
  return Math.atan2(dir.x, dir.z);
}

/**
 * Blend weights for idle / walk / run animations from ground speed. Always
 * sums to 1, so a skeleton never ends up in a half-weighted pose.
 */
export function locomotionWeights(speed: number): { idle: number; walk: number; run: number } {
  const { walkSpeed, runSpeed } = LOCOMOTION;
  if (speed <= 0) return { idle: 1, walk: 0, run: 0 };
  if (speed < walkSpeed) {
    const t = speed / walkSpeed;
    return { idle: 1 - t, walk: t, run: 0 };
  }
  const t = Math.min(1, (speed - walkSpeed) / (runSpeed - walkSpeed));
  return { idle: 0, walk: 1 - t, run: t };
}
