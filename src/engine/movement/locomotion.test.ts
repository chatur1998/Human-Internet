import { describe, expect, it } from 'vitest';
import { LOCOMOTION, angleDelta, approach, locomotionWeights, worldDirection, yawFromDirection } from './locomotion';

describe('locomotion', () => {
  it('moves forward away from the camera', () => {
    // Camera south of the target (alpha = -π/2) → forward is north (+z).
    const d = worldDirection({ x: 0, z: 1 }, -Math.PI / 2);
    expect(d.x).toBeCloseTo(0);
    expect(d.z).toBeCloseTo(1);
    const right = worldDirection({ x: 1, z: 0 }, -Math.PI / 2);
    expect(right.x).toBeCloseTo(1);
    expect(right.z).toBeCloseTo(0);
  });

  it('turns forward with the camera', () => {
    // Camera west of the target (alpha = π) → forward is east (+x).
    const d = worldDirection({ x: 0, z: 1 }, Math.PI);
    expect(d.x).toBeCloseTo(1);
    expect(d.z).toBeCloseTo(0);
  });

  it('computes yaw with Babylon convention', () => {
    expect(yawFromDirection({ x: 0, z: 1 })).toBeCloseTo(0);
    expect(yawFromDirection({ x: 1, z: 0 })).toBeCloseTo(Math.PI / 2);
  });

  it('takes the short way round', () => {
    expect(angleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2);
    expect(angleDelta(0.1, -0.1)).toBeCloseTo(-0.2);
  });

  it('approaches targets independent of frame rate', () => {
    const oneStep = approach(0, 10, 5, 0.1);
    const twoSteps = approach(approach(0, 10, 5, 0.05), 10, 5, 0.05);
    expect(oneStep).toBeCloseTo(twoSteps);
  });

  it('blends animation weights that always sum to 1', () => {
    for (const speed of [0, 1, LOCOMOTION.walkSpeed, 4, LOCOMOTION.runSpeed, 9]) {
      const w = locomotionWeights(speed);
      expect(w.idle + w.walk + w.run).toBeCloseTo(1);
    }
    expect(locomotionWeights(0).idle).toBe(1);
    expect(locomotionWeights(LOCOMOTION.walkSpeed).walk).toBe(1);
    expect(locomotionWeights(LOCOMOTION.runSpeed).run).toBe(1);
  });
});
