import { describe, expect, it } from 'vitest';
import { intentFromKeys } from './keyboard';

describe('keyboard intent', () => {
  it('maps WASD and arrows', () => {
    expect(intentFromKeys(new Set(['KeyW']))).toEqual({ x: 0, z: 1, run: false });
    expect(intentFromKeys(new Set(['ArrowLeft']))).toEqual({ x: -1, z: 0, run: false });
    expect(intentFromKeys(new Set(['KeyS', 'ShiftLeft']))).toEqual({ x: 0, z: -1, run: true });
  });

  it('normalises diagonals so they are not faster', () => {
    const i = intentFromKeys(new Set(['KeyW', 'KeyD']));
    expect(Math.hypot(i.x, i.z)).toBeCloseTo(1);
  });

  it('cancels opposite keys', () => {
    expect(intentFromKeys(new Set(['KeyW', 'KeyS', 'ArrowUp']))).toMatchObject({ x: 0, z: 0 });
  });
});
