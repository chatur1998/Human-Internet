import { describe, expect, it } from 'vitest';
import { LOCOMOTION } from '@/engine/movement/locomotion';
import { AvatarMotion } from './avatarMotion';

const step = (m: AvatarMotion, seconds: number, intent: { x: number; z: number; run: boolean }, alpha = -Math.PI / 2) => {
  for (let t = 0; t < seconds; t += 1 / 60) m.update(1 / 60, intent, alpha);
};

describe('avatar motion', () => {
  it('accelerates to walk and run speed', () => {
    const m = new AvatarMotion({ x: 0, z: 0 }, 0, []);
    step(m, 1, { x: 0, z: 1, run: false });
    expect(m.speed).toBeCloseTo(LOCOMOTION.walkSpeed, 1);
    step(m, 1, { x: 0, z: 1, run: true });
    expect(m.speed).toBeCloseTo(LOCOMOTION.runSpeed, 1);
    expect(m.position.z).toBeGreaterThan(5);
  });

  it('comes to rest when keys are released', () => {
    const m = new AvatarMotion({ x: 0, z: 0 }, 0, []);
    step(m, 1, { x: 0, z: 1, run: true });
    step(m, 1, { x: 0, z: 0, run: false });
    expect(m.speed).toBe(0);
  });

  it('turns to face the direction of travel', () => {
    const m = new AvatarMotion({ x: 0, z: 0 }, 0, []);
    step(m, 1, { x: 1, z: 0, run: false });
    expect(m.yaw).toBeCloseTo(Math.PI / 2, 2);
  });

  it('does not build speed against a wall', () => {
    const m = new AvatarMotion({ x: 0, z: 0 }, 0, [{ kind: 'box', x: 0, z: 2, halfWidth: 5, halfDepth: 1, yaw: 0 }]);
    step(m, 2, { x: 0, z: 1, run: true });
    expect(m.position.z).toBeCloseTo(1 - LOCOMOTION.radius, 2);
    expect(m.speed).toBeLessThan(0.1);
  });
});

describe('avatar motion on terrain', () => {
  /** A staircase rising along +z from z=2 to z=6 (0.25 m per 0.5 m), then a landing at 2 m. */
  const stairs = {
    floorAt(_x: number, z: number, maxY: number) {
      let h: number | null = null;
      if (z >= 2 && z < 6) h = Math.ceil((z - 2) / 0.5) * 0.25;
      if (z >= 6 && z < 10) h = 2;
      if (h !== null && h > maxY) return h; // reported even if too high; caller decides
      return h;
    },
    blocked: () => false,
  };

  it('climbs stairs and stands on the landing', () => {
    const m = new AvatarMotion({ x: 0, z: 0 }, 0, [], undefined, stairs);
    step(m, 2.4, { x: 0, z: 1, run: false });
    expect(m.position.z).toBeGreaterThan(6);
    expect(m.position.z).toBeLessThan(10);
    expect(m.y).toBeCloseTo(2, 1);
  });

  it('is stopped by a ledge taller than a step', () => {
    const ledge = { floorAt: (_x: number, z: number) => (z > 2 ? 1.2 : null), blocked: () => false };
    const m = new AvatarMotion({ x: 0, z: 0 }, 0, [], undefined, ledge);
    step(m, 2, { x: 0, z: 1, run: false });
    expect(m.position.z).toBeLessThan(2.1);
    expect(m.y).toBe(0);
  });

  it('is stopped by walls the terrain reports', () => {
    const wall = { floorAt: () => null, blocked: (_f: unknown, to: { z: number }) => to.z > 3 };
    const m = new AvatarMotion({ x: 0, z: 0 }, 0, [], undefined, wall);
    step(m, 2, { x: 0, z: 1, run: false });
    expect(m.position.z).toBeLessThanOrEqual(3);
  });

  it('falls back to the ground when walking off a platform', () => {
    const platform = { floorAt: (_x: number, z: number) => (z < 2 ? 1 : null), blocked: () => false };
    const m = new AvatarMotion({ x: 0, z: 0 }, 0, [], undefined, platform, 1);
    step(m, 2, { x: 0, z: 1, run: false });
    expect(m.position.z).toBeGreaterThan(2);
    expect(m.y).toBe(0);
  });

  it('ignores colliders outside its height range', () => {
    const railing = [{ kind: 'box' as const, x: 0, z: 3, halfWidth: 5, halfDepth: 0.2, yaw: 0, minY: 4, maxY: 5.2 }];
    const below = new AvatarMotion({ x: 0, z: 0 }, 0, railing);
    step(below, 2, { x: 0, z: 1, run: false });
    expect(below.position.z).toBeGreaterThan(3.5);
    const above = new AvatarMotion({ x: 0, z: 0 }, 0, railing, undefined, { floorAt: () => 4.5, blocked: () => false }, 4.5);
    step(above, 2, { x: 0, z: 1, run: false });
    expect(above.position.z).toBeLessThan(3);
  });
});
