import { sound } from './soundEngine';

export type Surface = 'grass' | 'stone' | 'wood' | 'rug' | 'dirt';

const STEPS: Record<Surface, string[]> = {
  grass: [0, 1, 2, 3, 4].map((i) => `step-grass-${i}`),
  stone: [0, 1, 2, 3, 4].map((i) => `step-stone-${i}`),
  wood: [0, 1, 2, 3, 4].map((i) => `step-wood-${i}`),
  rug: [0, 1, 2, 3, 4].map((i) => `step-rug-${i}`),
  dirt: [0, 1, 2, 3, 4, 5].map((i) => `step-dirt-${i}`),
};

/** How loud each surface is, so stone doesn't shout and grass isn't lost. */
const LEVEL: Record<Surface, number> = { grass: 0.16, stone: 0.07, wood: 0.09, rug: 0.11, dirt: 0.08 };

/**
 * Turns movement into footfalls: a step every stride, on whatever is
 * underfoot. Steps are kept quiet and varied in pitch so they sit under
 * everything else.
 */
export function createFootsteps(surfaceAt: (x: number, z: number, y: number) => Surface) {
  let travelled = 0;
  let last: string | null = null;
  sound.preload(Object.values(STEPS).flat());
  return {
    /** Call each frame with the avatar's speed (m/s) and where it is. */
    update(dt: number, speed: number, x: number, y: number, z: number) {
      if (speed < 0.6) {
        // Ready for a step as soon as you set off again.
        travelled = Math.max(travelled, 0.5);
        return;
      }
      travelled += speed * dt;
      // Longer strides when running, but faster footfalls too.
      const stride = 0.72 + Math.min(1, Math.max(0, (speed - 3.4) / 4)) * 0.55;
      if (travelled < stride) return;
      travelled -= stride;
      const surface = surfaceAt(x, z, y);
      const choices = STEPS[surface].filter((n) => n !== last);
      const name = choices[Math.floor(Math.random() * choices.length)]!;
      last = name;
      const running = speed > 5;
      sound.play(name, {
        volume: LEVEL[surface] * (running ? 1.2 : 1),
        volumeJitter: 0.15,
        rate: running ? 1.06 : 0.97,
        rateJitter: 0.06,
      });
    },
  };
}
