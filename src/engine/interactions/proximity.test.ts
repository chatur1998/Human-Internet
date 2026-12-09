import { describe, expect, it } from 'vitest';
import { type ProximityTrigger, activeTrigger } from './proximity';

const a: ProximityTrigger = { id: 'a', label: 'A', x: 0, z: 0, radius: 2, exitRadius: 3 };
const b: ProximityTrigger = { id: 'b', label: 'B', x: 3, z: 0, radius: 2, exitRadius: 3 };

describe('proximity triggers', () => {
  it('is null outside every trigger', () => {
    expect(activeTrigger({ x: 10, z: 10 }, [a, b], null)).toBeNull();
  });

  it('picks the nearest trigger in range', () => {
    expect(activeTrigger({ x: 1.8, z: 0 }, [a, b], null)).toBe(b);
  });

  it('keeps the current trigger until its exit radius (no flicker)', () => {
    expect(activeTrigger({ x: 2.5, z: 0 }, [a, b], a)).toBe(a);
    expect(activeTrigger({ x: 0, z: 2.5 }, [a, b], a)).toBe(a);
    expect(activeTrigger({ x: 0, z: 3.5 }, [a, b], a)).toBeNull();
  });
});
