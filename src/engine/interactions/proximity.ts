import type { Vec2 } from '@/engine/movement/collision2d';

export interface ProximityTrigger<Id extends string = string> {
  id: Id;
  /** Shown in the HUD prompt, e.g. "Press E to enter Library". */
  label: string;
  x: number;
  z: number;
  /** Activates within this distance. */
  radius: number;
  /** Stays active until this distance, so the prompt doesn't flicker at the edge. */
  exitRadius?: number;
}

/**
 * Pick the trigger the player is standing in. The currently active trigger
 * keeps priority until the player leaves its exit radius (hysteresis);
 * otherwise the nearest trigger in range wins.
 */
export function activeTrigger<T extends ProximityTrigger>(
  player: Vec2,
  triggers: readonly T[],
  current: T | null,
): T | null {
  const dist = (t: T) => Math.hypot(player.x - t.x, player.z - t.z);
  if (current && triggers.includes(current) && dist(current) <= (current.exitRadius ?? current.radius * 1.25)) {
    return current;
  }
  let best: T | null = null;
  let bestDist = Infinity;
  for (const t of triggers) {
    const d = dist(t);
    if (d <= t.radius && d < bestDist) {
      best = t;
      bestDist = d;
    }
  }
  return best;
}
