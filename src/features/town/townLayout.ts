/**
 * The town layout is shared by every world: the same buildings sit in the same
 * places, so navigation, collisions and interactions behave identically.
 * Worlds only change how things look.
 *
 * Coordinates are in metres on the ground plane (x = east, z = north).
 */

export type BuildingId = 'library' | 'music-room' | 'gallery' | 'cinema';

export interface BuildingDefinition {
  id: BuildingId;
  name: string;
  description: string;
  /** Disabled buildings are reserved in the layout but not built yet. */
  enabled: boolean;
  /** Centre of the footprint. Every building's door faces the central plaza. */
  position: readonly [x: number, z: number];
  size: { width: number; depth: number; height: number };
}

export const TOWN_LAYOUT = {
  /** Half-size of the walkable square area (the town walls sit just outside). */
  extent: 68,
  /** Centre line of the town walls. */
  wallLine: 72,
  plazaRadius: 18,
  /** Just inside the south gate, looking up the main street. */
  spawnPoint: [0, -55] as const,
  buildings: [
    {
      id: 'library',
      name: 'Library',
      description: 'Discover and read public-domain books.',
      enabled: true,
      position: [-28, 6],
      size: { width: 11, depth: 12, height: 14 },
    },
    {
      id: 'music-room',
      name: 'Music Room',
      description: 'Listen to curated, properly licensed music.',
      enabled: true,
      position: [0, 30],
      size: { width: 12, depth: 12, height: 12 },
    },
    {
      id: 'gallery',
      name: 'Gallery',
      description: 'Browse photography, illustration and visual art.',
      enabled: true,
      position: [28, 6],
      size: { width: 16, depth: 12, height: 9 },
    },
    {
      id: 'cinema',
      name: 'Cinema',
      description: 'Curated films and documentaries. Coming later.',
      enabled: false,
      position: [-34, -14],
      size: { width: 12, depth: 10, height: 9 },
    },
  ] satisfies BuildingDefinition[],
} as const;

export function enabledBuildings(): readonly BuildingDefinition[] {
  return TOWN_LAYOUT.buildings.filter((b) => b.enabled);
}

/**
 * Yaw (rotation around Y, radians) that turns a building's local +z (its door
 * side) toward the plaza at the origin. Babylon maps local +z to
 * (sin(yaw), 0, cos(yaw)).
 */
export function facingYaw(building: Pick<BuildingDefinition, 'position'>): number {
  const [x, z] = building.position;
  return Math.atan2(-x, -z);
}

/** World-space point just outside the building's door, on the ground. */
export function doorPoint(building: BuildingDefinition, offset = 0): [x: number, z: number] {
  const yaw = facingYaw(building);
  const d = building.size.depth / 2 + offset;
  const [x, z] = building.position;
  return [x + Math.sin(yaw) * d, z + Math.cos(yaw) * d];
}
