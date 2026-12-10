import { type AbstractMesh, Ray, Vector3 } from '@/engine/babylon';
import type { Terrain } from '@/features/avatar/avatarMotion';
import type { Vec2 } from './collision2d';

/** Heights (above the feet) of the rays that look for walls. Knee-high steps pass under them. */
const WALL_PROBE_HEIGHTS = [0.95, 1.6];
const BODY_RADIUS = 0.4;

interface Entry {
  mesh: AbstractMesh;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Terrain made of real meshes: their top surfaces are floors (stairs,
 * platforms, balconies) and anything at chest height is a wall. Meshes are
 * expected to be static (frozen world matrices).
 */
export class MeshTerrain implements Terrain {
  private readonly entries: Entry[];
  private readonly ray = new Ray(Vector3.Zero(), Vector3.Down(), 1);

  constructor(meshes: readonly AbstractMesh[]) {
    this.entries = meshes
      .filter((m) => m.getTotalVertices() > 0)
      .map((mesh) => {
        mesh.computeWorldMatrix(true);
        const box = mesh.getBoundingInfo().boundingBox;
        return { mesh, minX: box.minimumWorld.x, maxX: box.maximumWorld.x, minZ: box.minimumWorld.z, maxZ: box.maximumWorld.z };
      });
  }

  get size(): number {
    return this.entries.length;
  }

  floorAt(x: number, z: number, maxY: number): number | null {
    const top = maxY + 0.01;
    this.ray.origin.set(x, top, z);
    this.ray.direction.set(0, -1, 0);
    this.ray.length = top + 1;
    let best: number | null = null;
    for (const e of this.entries) {
      if (x < e.minX || x > e.maxX || z < e.minZ || z > e.maxZ) continue;
      const hit = this.ray.intersectsMesh(e.mesh, false);
      if (!hit.hit) continue;
      const h = top - hit.distance;
      if (best === null || h > best) best = h;
    }
    return best;
  }

  blocked(from: Vec2, to: Vec2, y: number): boolean {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-5) return false;
    const ux = dx / dist;
    const uz = dz / dist;
    const reach = dist + BODY_RADIUS;
    const margin = reach + 0.5;
    const candidates = this.entries.filter(
      (e) => from.x > e.minX - margin && from.x < e.maxX + margin && from.z > e.minZ - margin && from.z < e.maxZ + margin,
    );
    if (candidates.length === 0) return false;
    for (const h of WALL_PROBE_HEIGHTS) {
      for (const side of [0, -0.7, 0.7]) {
        // Rays from the body's centre line and its two sides, along the move.
        this.ray.origin.set(from.x - uz * side * BODY_RADIUS, y + h, from.z + ux * side * BODY_RADIUS);
        this.ray.direction.set(ux, 0, uz);
        this.ray.length = reach;
        for (const e of candidates) {
          if (this.ray.intersectsMesh(e.mesh, false).hit) return true;
        }
      }
    }
    return false;
  }
}
