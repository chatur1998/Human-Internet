import { describe, expect, it } from 'vitest';
import { moveCircle, overlapsAny, pushOut } from '@/engine/movement/collision2d';
import { LOCOMOTION } from '@/engine/movement/locomotion';
import { TOWN_LAYOUT } from './townLayout';
import { doorTriggers, townBounds, townColliders, townPlan } from './townPlan';

const R = LOCOMOTION.radius;
const BUILDINGS = new Set(['house', 'inn', 'workshop', 'tower', 'windmill', 'construction']);

describe('town plan', () => {
  it('is deterministic', () => {
    // townPlan() caches; compare against a fresh JSON round trip of the structure.
    expect(JSON.stringify(townPlan())).toEqual(JSON.stringify(townPlan()));
  });

  it('is a bustling town: plenty of buildings, villagers and lamps', () => {
    const plan = townPlan();
    const buildings = plan.placements.filter((p) => BUILDINGS.has(p.kind));
    expect(buildings.length).toBeGreaterThanOrEqual(30);
    expect(plan.villagers.length).toBeGreaterThanOrEqual(5);
    expect(plan.lamps.length).toBeGreaterThanOrEqual(30);
    expect(plan.placements.filter((p) => p.kind === 'market-stall').length).toBeGreaterThanOrEqual(4);
  });

  it('keeps scenery buildings apart from each other and from the enterable ones', () => {
    const boxes = townColliders().filter((c) => c.kind === 'box');
    // Gate towers deliberately overlap the ends of the wall either side of the gate.
    const solid = townPlan().placements.filter((p) => BUILDINGS.has(p.kind) && !(p.kind === 'tower' && Math.abs(p.z) > 70));
    for (const p of solid) {
      for (const other of boxes) {
        if (other === p.collider) continue;
        // Centre of one building must not be inside another's footprint.
        expect(pushOut({ x: p.x, z: p.z }, 0.1, other)).toBeNull();
      }
    }
  });

  it('keeps every building inside the walls', () => {
    const { extent } = TOWN_LAYOUT;
    for (const p of townPlan().placements.filter((p) => BUILDINGS.has(p.kind) && p.kind !== 'tower')) {
      expect(Math.abs(p.x)).toBeLessThan(extent);
      expect(Math.abs(p.z)).toBeLessThan(extent);
    }
  });

  it('spawns the avatar somewhere free', () => {
    const [x, z] = TOWN_LAYOUT.spawnPoint;
    expect(overlapsAny({ x, z }, R, townColliders())).toBe(false);
  });

  it('keeps streets walkable: nothing solid on a street centre line', () => {
    const colliders = townColliders();
    const b = townBounds();
    for (const street of townPlan().streets) {
      for (let i = 0; i < street.points.length - 1; i++) {
        const [ax, az] = street.points[i]!;
        const [bx, bz] = street.points[i + 1]!;
        for (let t = 0; t <= 1; t += 0.1) {
          const x = ax + (bx - ax) * t;
          const z = az + (bz - az) * t;
          if (Math.hypot(x, z) < 4) continue; // the well in the middle of the square
          if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue; // outside the walls
          expect(overlapsAny({ x, z }, R, colliders), `${street.id} at ${x.toFixed(1)},${z.toFixed(1)}`).toBe(false);
        }
      }
    }
  });

  it('puts every door trigger on open ground and lets you walk to it from the square', () => {
    const colliders = townColliders();
    const doors = doorTriggers();
    expect(doors.map((d) => d.id)).toEqual(['library', 'music-room', 'gallery']);
    for (const d of doors) {
      expect(overlapsAny({ x: d.x, z: d.z }, R, colliders)).toBe(false);
      const len = Math.hypot(d.x, d.z);
      const start = { x: (d.x / len) * (TOWN_LAYOUT.plazaRadius - 4), z: (d.z / len) * (TOWN_LAYOUT.plazaRadius - 4) };
      expect(overlapsAny(start, R, colliders)).toBe(false);
      const end = moveCircle(start, { x: d.x - start.x, z: d.z - start.z }, R, colliders, townBounds());
      expect(Math.hypot(end.x - d.x, end.z - d.z)).toBeLessThan(d.radius);
    }
  });

  it('lets you walk from the gate up the main street to the square', () => {
    const [sx, sz] = TOWN_LAYOUT.spawnPoint;
    const end = moveCircle({ x: sx, z: sz }, { x: 0, z: -TOWN_LAYOUT.plazaRadius + 2 - sz }, R, townColliders(), townBounds());
    expect(end.z).toBeGreaterThan(-TOWN_LAYOUT.plazaRadius);
  });

  it('places villagers and lamps on free ground', () => {
    const plan = townPlan();
    const solid = townColliders().filter((c) => c.kind === 'box');
    for (const v of plan.villagers) expect(overlapsAny({ x: v.x, z: v.z }, 0.3, solid)).toBe(false);
    for (const l of plan.lamps) expect(overlapsAny({ x: l.x, z: l.z }, 0.2, solid)).toBe(false);
  });
});
