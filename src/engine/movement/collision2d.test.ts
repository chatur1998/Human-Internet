import { describe, expect, it } from 'vitest';
import { type Collider2D, moveCircle, overlapsAny, pushOut } from './collision2d';

const box = (yaw = 0): Collider2D => ({ kind: 'box', x: 0, z: 0, halfWidth: 2, halfDepth: 1, yaw });

describe('2D collision', () => {
  it('leaves non-overlapping circles alone', () => {
    expect(pushOut({ x: 5, z: 0 }, 0.4, box())).toBeNull();
    expect(pushOut({ x: 5, z: 0 }, 0.4, { kind: 'circle', x: 0, z: 0, radius: 1 })).toBeNull();
  });

  it('pushes a circle out of a circle to exactly touching', () => {
    const out = pushOut({ x: 0.5, z: 0 }, 0.4, { kind: 'circle', x: 0, z: 0, radius: 1 })!;
    expect(out.x).toBeCloseTo(1.4);
    expect(out.z).toBeCloseTo(0);
  });

  it('pushes out of a box through the nearest face, even from inside', () => {
    const out = pushOut({ x: 0.5, z: 0.9 }, 0.4, box())!;
    expect(out.z).toBeCloseTo(1.4);
    expect(out.x).toBeCloseTo(0.5);
  });

  it('respects box rotation', () => {
    // Rotated a quarter turn, the long side runs along z.
    const out = pushOut({ x: 0, z: 2.5 }, 0.4, box(Math.PI / 2));
    expect(out).toBeNull();
    const hit = pushOut({ x: 1.2, z: 0 }, 0.4, box(Math.PI / 2))!;
    expect(hit.x).toBeCloseTo(1.4);
  });

  it('stops at a wall and slides along it', () => {
    const wall: Collider2D = { kind: 'box', x: 0, z: 5, halfWidth: 10, halfDepth: 1, yaw: 0 };
    // Walk diagonally into the wall's south face.
    const end = moveCircle({ x: 0, z: 0 }, { x: 3, z: 6 }, 0.4, [wall]);
    expect(end.z).toBeCloseTo(3.6);
    expect(end.x).toBeCloseTo(3);
  });

  it('does not tunnel through thin colliders at high speed', () => {
    const thin: Collider2D = { kind: 'box', x: 0, z: 5, halfWidth: 10, halfDepth: 0.05, yaw: 0 };
    const end = moveCircle({ x: 0, z: 0 }, { x: 0, z: 20 }, 0.4, [thin]);
    expect(end.z).toBeLessThan(5);
  });

  it('stays inside bounds', () => {
    const end = moveCircle({ x: 0, z: 0 }, { x: 50, z: -50 }, 0.4, [], { minX: -10, maxX: 10, minZ: -10, maxZ: 10 });
    expect(end).toEqual({ x: 9.6, z: -9.6 });
  });

  it('reports overlaps', () => {
    expect(overlapsAny({ x: 0, z: 0 }, 0.4, [box()])).toBe(true);
    expect(overlapsAny({ x: 0, z: 3 }, 0.4, [box()])).toBe(false);
  });
});
