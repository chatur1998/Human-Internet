import { describe, expect, it } from 'vitest';
import { TOWN_LAYOUT, doorPoint, enabledBuildings, facingYaw } from './townLayout';

describe('town layout', () => {
  it('enables exactly the three MVP buildings and reserves the cinema', () => {
    expect(enabledBuildings().map((b) => b.id)).toEqual(['library', 'music-room', 'gallery']);
    expect(TOWN_LAYOUT.buildings.find((b) => b.id === 'cinema')?.enabled).toBe(false);
  });

  it('keeps buildings apart and off the plaza', () => {
    const bs = TOWN_LAYOUT.buildings;
    for (const b of bs) {
      const radius = Math.hypot(b.size.width, b.size.depth) / 2;
      expect(Math.hypot(...b.position) - radius).toBeGreaterThan(TOWN_LAYOUT.plazaRadius);
      for (const other of bs) {
        if (other === b) continue;
        const otherRadius = Math.hypot(other.size.width, other.size.depth) / 2;
        const gap = Math.hypot(b.position[0] - other.position[0], b.position[1] - other.position[1]);
        expect(gap).toBeGreaterThan(radius + otherRadius);
      }
    }
  });

  it('turns every door toward the plaza', () => {
    for (const b of TOWN_LAYOUT.buildings) {
      const yaw = facingYaw(b);
      const [x, z] = b.position;
      // Local +z maps to (sin yaw, cos yaw); it should point at the origin.
      const dot = (Math.sin(yaw) * -x + Math.cos(yaw) * -z) / Math.hypot(x, z);
      expect(dot).toBeCloseTo(1, 6);
      const door = doorPoint(b);
      expect(Math.hypot(...door)).toBeLessThan(Math.hypot(x, z));
    }
  });
});
