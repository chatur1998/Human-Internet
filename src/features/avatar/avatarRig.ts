import {
  type AnimationGroup,
  Color3,
  CreateBox,
  CreateCapsule,
  CreateSphere,
  type Mesh,
  type Scene,
  type ShadowGenerator,
  StandardMaterial,
  TransformNode,
} from '@/engine/babylon';
import { type AssetLibrary, placeModel } from '@/engine/assets/AssetLibrary';
import { LOCOMOTION, locomotionWeights } from '@/engine/movement/locomotion';
import type { WorldConfig } from '@/types/world';
import { color3 } from '@/utils/color';

/** What the town scene needs from a visual avatar, GLB or procedural. */
export interface AvatarRig {
  /** Position and yaw this node; its local +z is the avatar's forward. */
  readonly root: TransformNode;
  /** Drive animation from the current ground speed (m/s). */
  update(speed: number, dt: number): void;
  dispose(): void;
}

export const AVATAR_HEIGHT = 1.8;

export function createAvatarRig(
  scene: Scene,
  world: WorldConfig,
  library: AssetLibrary,
  shadows: ShadowGenerator,
): AvatarRig {
  const model = library.instantiate('avatar', 'avatar');
  const rig = model?.animationGroups.length
    ? new GlbAvatarRig(scene, model.root, model.animationGroups)
    : new ProceduralAvatarRig(scene, world);

  if (model && rig instanceof GlbAvatarRig) {
    // The model's fitting and facing correction live on its own node, under
    // the rig root, so the scene can freely set root.rotation.y.
    placeModel(model, { x: 0, z: 0, yaw: 0, fit: { height: AVATAR_HEIGHT }, ref: library.ref('avatar') });
  } else if (model) {
    console.info('[avatar] model has no animations; using the placeholder avatar');
    model.root.dispose(false, true);
  }
  for (const mesh of rig.root.getChildMeshes(false)) {
    shadows.addShadowCaster(mesh, false);
    mesh.isPickable = false;
  }
  return rig;
}

/**
 * Animated GLB character. Expects idle / walk / run clips (names matched
 * loosely: Quaternius uses "Idle", "Walk", "Run"; Kenney uses "idle",
 * "walk", "sprint"). All three loop continuously and are cross-faded by weight.
 */
class GlbAvatarRig implements AvatarRig {
  readonly root: TransformNode;
  private readonly clips: { idle?: AnimationGroup; walk?: AnimationGroup; run?: AnimationGroup };

  constructor(
    scene: Scene,
    model: TransformNode,
    private readonly groups: AnimationGroup[],
  ) {
    // Outer node is driven by the scene; the model's own placement/rotation
    // correction stays on `model` underneath it.
    this.root = new TransformNode('avatar-root', scene);
    model.parent = this.root;

    const find = (pattern: RegExp, exclude?: RegExp) =>
      groups.find((g) => pattern.test(g.name) && !(exclude && exclude.test(g.name)));
    this.clips = {
      idle: find(/idle/i, /attack|hit|gun|sword/i) ?? groups[0],
      walk: find(/walk/i, /back|left|right|carry/i),
      run: find(/run|sprint|jog/i, /back|left|right|carry|gun/i),
    };
    for (const g of groups) g.stop();
    for (const clip of new Set(Object.values(this.clips))) {
      if (!clip) continue;
      clip.start(true);
      clip.weight = 0;
    }
    if (this.clips.idle) this.clips.idle.weight = 1;
  }

  update(speed: number): void {
    const w = locomotionWeights(speed);
    const { idle, walk, run } = this.clips;
    // Missing clips hand their weight to the nearest one that exists.
    const walkW = walk ? w.walk + (run ? 0 : w.run) : 0;
    const runW = run ? w.run + (walk ? 0 : w.walk) : 0;
    const idleW = 1 - walkW - runW;
    if (idle) idle.weight = idleW;
    if (walk) {
      walk.weight = walkW;
      walk.speedRatio = clamp(speed / LOCOMOTION.walkSpeed, 0.6, 1.4);
    }
    if (run) {
      run.weight = runW;
      run.speedRatio = clamp(speed / LOCOMOTION.runSpeed, 0.7, 1.3);
    }
  }

  dispose(): void {
    for (const g of this.groups) g.dispose();
    this.root.dispose(false, true);
  }
}

/**
 * Stand-in traveller built from primitives, with a procedural walk cycle.
 * Used until the world's avatar GLB is added; tinted with the world's accent.
 */
class ProceduralAvatarRig implements AvatarRig {
  readonly root: TransformNode;
  private readonly body: TransformNode;
  private readonly limbs: { node: TransformNode; phase: number; amount: number }[] = [];
  private cycle = 0;
  private bob = 0;

  constructor(scene: Scene, world: WorldConfig) {
    this.root = new TransformNode('avatar-root', scene);
    this.body = new TransformNode('avatar-body', scene);
    this.body.parent = this.root;

    const mat = (name: string, color: Color3) => {
      const m = new StandardMaterial(`avatar-${name}`, scene);
      m.diffuseColor = color;
      m.specularColor = Color3.Black();
      return m;
    };
    const cloak = mat('cloak', color3(world.ui.accent).scale(0.85));
    const cloth = mat('cloth', color3(world.ui.surface).scale(1.4));
    const skin = mat('skin', color3('#e7b998'));
    const leather = mat('leather', color3('#4a3426'));

    const part = (mesh: Mesh, parent: TransformNode, material: StandardMaterial) => {
      mesh.parent = parent;
      mesh.material = material;
      return mesh;
    };

    // Legs swing from hip pivots; arms from shoulder pivots.
    const limb = (name: string, x: number, y: number, length: number, radius: number, material: StandardMaterial, phase: number, amount: number) => {
      const pivot = new TransformNode(`avatar-${name}-pivot`, scene);
      pivot.parent = this.body;
      pivot.position.set(x, y, 0);
      const mesh = part(CreateCapsule(`avatar-${name}`, { height: length, radius, tessellation: 8, subdivisions: 1 }, scene), pivot, material);
      mesh.position.y = -length / 2 + radius * 0.5;
      this.limbs.push({ node: pivot, phase, amount });
    };
    limb('leg-l', -0.13, 0.86, 0.9, 0.1, cloth, 0, 0.7);
    limb('leg-r', 0.13, 0.86, 0.9, 0.1, cloth, Math.PI, 0.7);
    limb('arm-l', -0.32, 1.42, 0.68, 0.075, cloak, Math.PI, 0.6);
    limb('arm-r', 0.32, 1.42, 0.68, 0.075, cloak, 0, 0.6);

    const torso = part(CreateCapsule('avatar-torso', { height: 0.78, radius: 0.24, tessellation: 12, subdivisions: 1 }, scene), this.body, cloak);
    torso.position.y = 1.18;
    torso.scaling.z = 0.78;

    const belt = part(CreateBox('avatar-belt', { width: 0.5, height: 0.07, depth: 0.4 }, scene), this.body, leather);
    belt.position.y = 0.98;

    const head = part(CreateSphere('avatar-head', { diameter: 0.34, segments: 12 }, scene), this.body, skin);
    head.position.y = 1.66;

    const hood = part(CreateSphere('avatar-hood', { diameter: 0.4, segments: 12, slice: 0.6 }, scene), this.body, cloak);
    hood.position.set(0, 1.69, -0.03);

    // Satchel on the back and a nose make the facing direction readable.
    const satchel = part(CreateBox('avatar-satchel', { width: 0.3, height: 0.32, depth: 0.14 }, scene), this.body, leather);
    satchel.position.set(0, 1.18, -0.24);
    const nose = part(CreateSphere('avatar-nose', { diameter: 0.06, segments: 6 }, scene), this.body, skin);
    nose.position.set(0, 1.64, 0.17);
  }

  update(speed: number, dt: number): void {
    const w = locomotionWeights(speed);
    const moving = 1 - w.idle;
    // Steps per second grow with speed; running strides are longer and faster.
    this.cycle += dt * (speed > 0.05 ? 2.2 + speed * 1.05 : 0);
    this.bob += dt * 1.6;

    const swing = Math.sin(this.cycle * Math.PI);
    const stride = moving * (0.55 + w.run * 0.45);
    for (const { node, phase, amount } of this.limbs) {
      node.rotation.x = Math.sin(this.cycle * Math.PI + phase) * amount * stride;
    }
    // Small vertical bounce while moving, gentle breathing when idle, and a forward lean when running.
    this.body.position.y = Math.abs(swing) * 0.06 * moving + Math.sin(this.bob) * 0.012 * w.idle;
    this.body.rotation.x = 0.04 * w.walk + 0.16 * w.run;
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
