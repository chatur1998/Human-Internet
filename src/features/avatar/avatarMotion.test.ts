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
