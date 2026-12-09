import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_ID, WORLDS, getWorld, isWorldId } from './registry';

const HEX = /^#[0-9a-f]{6}$/i;

describe('world registry', () => {
  it('has three worlds with unique ids', () => {
    expect(WORLDS.map((w) => w.id)).toEqual(['fantasy', 'modern', 'futuristic']);
  });

  it('includes the default world', () => {
    expect(getWorld(DEFAULT_WORLD_ID)).toBeDefined();
  });

  it('rejects unknown ids', () => {
    expect(getWorld('atlantis')).toBeUndefined();
    expect(getWorld(undefined)).toBeUndefined();
    expect(isWorldId('atlantis')).toBe(false);
    expect(isWorldId(42)).toBe(false);
    expect(isWorldId('modern')).toBe(true);
  });

  it.each(WORLDS.map((w) => [w.id, w] as const))('%s has valid colours', (_id, world) => {
    const colours = [
      ...Object.values(world.ui),
      ...Object.entries(world.environment)
        .filter(([key]) => key.endsWith('Color'))
        .map(([, value]) => value),
      world.buildingStyle.wallColor,
      world.buildingStyle.roofColor,
      world.buildingStyle.trimColor,
    ];
    for (const colour of colours) expect(colour).toMatch(HEX);
  });
});
