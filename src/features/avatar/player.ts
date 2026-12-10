import type { AbstractMesh, Scene, ShadowGenerator } from '@/engine/babylon';
import type { AssetLibrary } from '@/engine/assets/AssetLibrary';
import { FollowCamera, type FollowCameraOptions } from '@/engine/camera/followCamera';
import { type KeyAction, KeyboardControls } from '@/engine/controls/keyboard';
import type { Bounds2D, Collider2D, Vec2 } from '@/engine/movement/collision2d';
import type { WorldConfig } from '@/types/world';
import { AvatarMotion, type Terrain } from './avatarMotion';
import { createAvatarRig } from './avatarRig';

export interface PlayerOptions {
  spawn: Vec2;
  /** Facing at spawn (Babylon yaw: 0 = +z). The camera starts behind the avatar. */
  yaw: number;
  colliders: readonly Collider2D[];
  bounds?: Bounds2D;
  terrain?: Terrain;
  camera?: Partial<FollowCameraOptions>;
  onAction?: (action: KeyAction) => void;
}

/**
 * Everything that makes up "you" in a scene: the avatar model, its motion,
 * the follow camera and keyboard controls. Shared by the town and interiors.
 */
export function createPlayer(
  scene: Scene,
  canvas: HTMLCanvasElement,
  world: WorldConfig,
  library: AssetLibrary,
  shadows: ShadowGenerator,
  options: PlayerOptions,
) {
  const { spawn, yaw } = options;
  const motion = new AvatarMotion(spawn, yaw, options.colliders, options.bounds, options.terrain);
  const rig = createAvatarRig(scene, world, library, shadows);
  rig.root.position.set(spawn.x, 0, spawn.z);
  rig.root.rotation.y = yaw;

  // ArcRotate alpha that puts the camera behind a avatar facing `yaw`.
  const alpha = Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
  const camera = new FollowCamera(scene, canvas, rig.root.position, { alpha, ...options.camera });
  scene.activeCamera = camera.camera;

  const controls = new KeyboardControls();
  const offAction = controls.onAction((action) => {
    if (action === 'toggle-map') camera.toggleOverhead();
    if (action === 'toggle-run') controls.alwaysRun = !controls.alwaysRun;
    options.onAction?.(action);
  });

  let frozen = false;
  // When the camera is pressed right up behind you (a wall, a balcony), the
  // avatar fades so you can still see the room.
  const avatarMeshes = rig.root.getChildMeshes(false);
  let faded = 1;

  return {
    motion,
    rig,
    camera,
    controls,
    /** Stop the camera following (debug overview shots). */
    freezeCamera() {
      frozen = true;
    },
    update(dt: number, blockers: readonly AbstractMesh[]) {
      motion.update(dt, controls.intent, camera.alpha);
      rig.root.position.set(motion.position.x, motion.y, motion.position.z);
      rig.root.rotation.y = motion.yaw;
      rig.update(motion.speed, dt);
      if (!frozen) camera.update(rig.root.position, dt, blockers);
      const want = 1 - 0.8 * camera.closeness;
      if (Math.abs(want - faded) > 0.01) {
        faded = want;
        for (const m of avatarMeshes) m.visibility = faded;
      }
    },
    dispose() {
      offAction();
      controls.dispose();
      camera.dispose();
      rig.dispose();
    },
  };
}

export type Player = ReturnType<typeof createPlayer>;
