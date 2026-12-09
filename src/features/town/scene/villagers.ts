import type { AnimationGroup, ShadowGenerator } from '@/engine/babylon';
import { type AssetLibrary, placeModel } from '@/engine/assets/AssetLibrary';
import { angleDelta } from '@/engine/movement/locomotion';
import type { Villager } from '../townPlan';

/**
 * Townsfolk standing about. They idle, now and then shift their weight or
 * fiddle with something, and turn to look at the player when they come close.
 */
export interface VillagerCrowd {
  update(dt: number, player: { x: number; z: number }): void;
  dispose(): void;
}

const NOTICE_DISTANCE = 5;

export function createVillagers(
  villagers: readonly Villager[],
  library: AssetLibrary,
  shadows: ShadowGenerator,
): VillagerCrowd {
  if (!library.has('villager')) return { update() {}, dispose() {} };

  const people = villagers.flatMap((v, i) => {
    const model = library.instantiate('villager', `villager-${v.id}`, v.variant);
    if (!model) return [];
    placeModel(model, { x: v.x, z: v.z, yaw: v.yaw, fit: { height: 1.8 }, ref: model.ref });
    for (const m of model.root.getChildMeshes(false)) {
      m.isPickable = false;
      shadows.addShadowCaster(m, false);
    }
    const clip = (name: string) => model.animationGroups.find((g) => g.name.endsWith(name));
    const idle = clip(':Idle') ?? clip('Idle') ?? model.animationGroups[0];
    const extras = [clip('Idle2'), clip('Interact')].filter((g): g is AnimationGroup => !!g);
    for (const g of model.animationGroups) g.stop();
    if (idle) {
      idle.start(true, 0.9 + ((i * 37) % 20) / 100);
      // Desynchronise so the crowd doesn't breathe in unison.
      idle.goToFrame(idle.from + ((i * 53) % 100) / 100 * (idle.to - idle.from));
    }
    return [{ root: model.root, homeYaw: v.yaw, x: v.x, z: v.z, idle, extras, timer: 4 + i * 1.7, groups: model.animationGroups }];
  });

  return {
    update(dt, player) {
      for (const p of people) {
        // Turn toward a nearby player, back to their task otherwise.
        const dist = Math.hypot(player.x - p.x, player.z - p.z);
        const target = dist < NOTICE_DISTANCE ? Math.atan2(player.x - p.x, player.z - p.z) : p.homeYaw;
        p.root.rotation.y += angleDelta(p.root.rotation.y, target) * (1 - Math.exp(-4 * dt));

        // Occasionally play a one-off gesture, then settle back into idle.
        p.timer -= dt;
        if (p.timer <= 0 && p.extras.length && p.idle) {
          const gesture = p.extras[Math.floor(Math.random() * p.extras.length)]!;
          p.idle.stop();
          gesture.start(false);
          gesture.onAnimationGroupEndObservable.addOnce(() => p.idle?.start(true));
          p.timer = 8 + Math.random() * 10;
        }
      }
    },
    dispose() {
      for (const p of people) {
        for (const g of p.groups) g.dispose();
        p.root.dispose(false, true);
      }
    },
  };
}
