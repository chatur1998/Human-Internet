import type { WorldConfig, WorldId } from '@/types/world';
import { fantasyWorld } from './fantasy/config';
import { modernWorld } from './modern/config';
import { futuristicWorld } from './futuristic/config';

/** All worlds, in the order they are shown on the selection screen. */
export const WORLDS: readonly WorldConfig[] = [fantasyWorld, modernWorld, futuristicWorld];

export const DEFAULT_WORLD_ID: WorldId = 'fantasy';

export function isWorldId(value: unknown): value is WorldId {
  return typeof value === 'string' && WORLDS.some((w) => w.id === value);
}

export function getWorld(id: string | undefined): WorldConfig | undefined {
  return WORLDS.find((w) => w.id === id);
}
