import { describe, expect, it } from 'vitest';
import { distanceToSegment, townPlan } from './townPlan';
import { FAIRY_RING, WIZARD_TOWER } from './whimsyLayout';

const BIG = new Set(['house', 'inn', 'workshop', 'construction', 'windmill', 'market-stall', 'lumber', 'wall', 'tower', 'cart', 'haystack']);

describe('enchanted set pieces', () => {
  const plan = townPlan();
  for (const [name, spot] of [
    ['wizard tower', WIZARD_TOWER],
    ['fairy ring', FAIRY_RING],
  ] as const) {
    it(`${name} stands clear of buildings and props`, () => {
      const clash = plan.placements.filter((p) => BIG.has(p.kind) && Math.hypot(p.x - spot.x, p.z - spot.z) < spot.radius + 3);
      expect(clash).toEqual([]);
    });
    it(`${name} stays off the streets`, () => {
      for (const s of plan.streets) {
        for (let i = 0; i < s.points.length - 1; i++) {
          const [ax, az] = s.points[i]!;
          const [bx, bz] = s.points[i + 1]!;
          expect(distanceToSegment(spot.x, spot.z, ax, az, bx, bz)).toBeGreaterThan(spot.radius + s.width / 2);
        }
      }
    });
    it(`${name} is inside the walls`, () => {
      expect(Math.max(Math.abs(spot.x), Math.abs(spot.z)) + spot.radius).toBeLessThan(68);
    });
  }
});
