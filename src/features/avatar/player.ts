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
  /** While set, the avatar is placed here (seated, browsing) and keys don't move it. */
  let pinned: { x: number; y: number; z: number; yaw: number } | null = null;
  // When the camera is pressed right up behind you (a wall, a balcony), the
  // avatar steps out of view so you can still see the room. Hidden outright,
  // never half-transparent: see-through skinned models sort badly (the face
  // shows through the helmet). A little hysteresis stops it flickering.
  let hiddenByCamera = false;
  let forcedHidden = false;
  /** Seen from your own eyes: head, torso and cape hidden; arms and lap still there. */
  let firstPerson = false;
  let applied = '';
  const HEAD = /head|helmet|visor|cape|hood|nose|body|torso|satchel|belt/i;
  const applyVisibility = () => {
    const state = firstPerson ? 'first' : !hiddenByCamera && !forcedHidden ? 'shown' : 'hidden';
    if (state === applied) return;
    applied = state;
    for (const m of rig.root.getChildMeshes(false)) {
      m.isVisible = state === 'shown' || (state === 'first' && !HEAD.test(m.name));
    }
  };

  return {
    motion,
    rig,
    camera,
    controls,
    /** Stop the camera following (debug overview shots). */
    freezeCamera() {
      frozen = true;
    },
    /** Hold the avatar at a spot (a seat, in front of a shelf) or let it walk again. */
    pin(spot: { x: number; y: number; z: number; yaw: number } | null) {
      pinned = spot;
      if (spot) {
        motion.position.x = spot.x;
        motion.position.z = spot.z;
        motion.yaw = spot.yaw;
      }
    },
    /** Hide the avatar regardless of the camera (e.g. while reading, first person). */
    setHidden(hidden: boolean) {
      forcedHidden = hidden;
      applyVisibility();
    },
    /** Look through the avatar's eyes: hide only the head (and cape), keep the body in view. */
    setFirstPerson(on: boolean) {
      firstPerson = on;
      applyVisibility();
    },
    /** Re-apply visibility to everything under the avatar (after attaching something to it). */
    refreshVisibility() {
      applied = '';
      applyVisibility();
    },
    get isPinned() {
      return pinned !== null;
    },
    update(dt: number, blockers: readonly AbstractMesh[]) {
      if (pinned) {
        rig.root.position.set(pinned.x, pinned.y, pinned.z);
        rig.root.rotation.y = pinned.yaw;
        rig.update(0, dt);
      } else {
        motion.update(dt, controls.intent, camera.alpha);
        rig.root.position.set(motion.position.x, motion.y, motion.position.z);
        rig.root.rotation.y = motion.yaw;
        rig.update(motion.speed, dt);
      }
      if (!frozen) camera.update(rig.root.position, dt, blockers);
      const r = camera.camera.radius;
      if (!hiddenByCamera && r < 1.25) hiddenByCamera = true;
      else if (hiddenByCamera && r > 1.6) hiddenByCamera = false;
      applyVisibility();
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
