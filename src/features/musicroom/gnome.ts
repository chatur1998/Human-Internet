import {
  Color3,
  CreateBox,
  CreateCylinder,
  CreateSphere,
  CreateTorus,
  DynamicTexture,
  LoadAssetContainerAsync,
  type Mesh,
  Quaternion,
  type Scene,
  type StandardMaterial,
  Texture,
  TransformNode,
  loadGltfSupport,
} from '@/engine/babylon';

/**
 * The tavern's gnomes: one small rigged model (CC0, by Trekkerac) dressed
 * many ways. Every body part hangs from its own joint, so the gnomes are
 * posed and animated in code: playing, singing, dancing, sitting, hopping.
 *
 * Model space: about 1.85 units tall, facing -x (its right is +z). `front` is
 * a node in which +z is the gnome's forward, +x its right and +y up, for
 * placing props.
 */
const BASE = `${import.meta.env.BASE_URL}assets/worlds/fantasy/`;

export type Euler3 = [x: number, y: number, z: number];
export type Pose = Partial<Record<Joint, Euler3>>;
export type Joint =
  | 'hip'
  | 'body'
  | 'head'
  | 'left_arm'
  | 'left_arm.001'
  | 'right_arm'
  | 'right_arm.001'
  | 'left_leg'
  | 'left_leg.001'
  | 'right_leg'
  | 'right_leg.001';

export interface Gnome {
  /** Place, turn (yaw: 0 = facing +z) and scale the gnome with this. */
  readonly root: TransformNode;
  /** Gnome-local frame for props: +z forward, +y up (model units). */
  readonly front: TransformNode;
  pose(p: Pose): void;
  setVisible(v: boolean): void;
  dispose(): void;
}

export interface GnomeLook {
  hat: string;
  shirt: string;
  /** Beard colour (default brown). */
  beard?: string;
}

/** Loads the model once; `make()` stamps out dressed gnomes. */
export async function loadGnomes(scene: Scene) {
  await loadGltfSupport();
  const [bytes, palette] = await Promise.all([
    fetch(`${BASE}gnome.glb`).then((r) => r.arrayBuffer()),
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = `${BASE}gnome-palette.png`;
    }),
  ]);
  const data = new Uint8Array(bytes);
  const textures = new Map<string, Texture>();

  /** The 32 px palette with hat (column 0), shirt (column 2) and beard (column 3) recoloured. */
  const paletteFor = (look: GnomeLook) => {
    const key = `${look.hat}${look.shirt}${look.beard ?? ''}`;
    const cached = textures.get(key);
    if (cached) return cached;
    const t = new DynamicTexture(`gnome-pal-${textures.size}`, { width: 32, height: 32 }, scene, false, Texture.NEAREST_SAMPLINGMODE);
    const c = t.getContext() as CanvasRenderingContext2D;
    c.drawImage(palette, 0, 0, 32, 32);
    const tint = (x0: number, x1: number, hex: string) => {
      const g = c.createLinearGradient(0, 0, 0, 32);
      g.addColorStop(0, Color3.FromHexString(hex).scale(0.45).toHexString());
      g.addColorStop(1, hex);
      c.fillStyle = g;
      c.fillRect(x0, 0, x1 - x0, 32);
    };
    tint(0, 6, look.hat);
    tint(12, 18, look.shirt);
    if (look.beard) tint(18, 24, look.beard);
    t.update(false);
    t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
    textures.set(key, t);
    return t;
  };

  let count = 0;
  return {
    async make(look: GnomeLook, scale = 0.6): Promise<Gnome> {
      const id = `gnome${count++}`;
      const container = await LoadAssetContainerAsync(data, scene, { pluginExtension: '.glb' });
      const inst = container.instantiateModelsToScene((n) => `${id}-${n}`, false);
      for (const g of inst.animationGroups) g.dispose();
      const root = new TransformNode(`${id}-root`, scene);
      const model = new TransformNode(`${id}-model`, scene);
      model.parent = root;
      // Turn the model (facing -x) so the gnome faces +z at yaw 0, like everything else.
      model.rotation.y = Math.PI / 2;
      model.scaling.setAll(scale);
      inst.rootNodes[0]!.parent = model;
      const front = new TransformNode(`${id}-front`, scene);
      front.parent = model;
      front.rotation.y = -Math.PI / 2;
      const tex = paletteFor(look);
      const joints = new Map<string, { node: TransformNode; base: Quaternion }>();
      for (const n of model.getDescendants(false)) {
        const short = n.name.slice(id.length + 1);
        if (n instanceof TransformNode && !('getTotalVertices' in n) && n.rotationQuaternion) {
          joints.set(short, { node: n, base: n.rotationQuaternion.clone() });
        }
        const mesh = n as Mesh;
        const mat = mesh.material as (StandardMaterial & { albedoTexture?: Texture }) | null;
        if (mat && mat.name === 'gnome') {
          const clone = mat.clone(`${id}-mat`) as StandardMaterial & { albedoTexture?: Texture };
          if ('albedoTexture' in clone) clone.albedoTexture = tex;
          else clone.diffuseTexture = tex;
          mesh.material = clone;
        }
        if ('isPickable' in mesh) mesh.isPickable = false;
      }
      const scratch = new Quaternion();
      return {
        root,
        front,
        pose(p) {
          for (const [name, { node, base }] of joints) {
            const r = p[name as Joint];
            if (r) {
              Quaternion.RotationYawPitchRollToRef(r[1], r[0], r[2], scratch);
              base.multiplyToRef(scratch, node.rotationQuaternion!);
            } else node.rotationQuaternion!.copyFrom(base);
          }
        },
        setVisible(v) {
          root.setEnabled(v);
        },
        dispose() {
          root.dispose(false, true);
        },
      };
    },
  };
}

// ---- Poses. Joint axes (from the rig): on an arm, +x raises it out to the
// side, +z swings it forward; on a forearm, +z bends the elbow forward; on a
// leg, +z swings it back; on the head and body, +x tilts sideways and +z
// bows forward. Angles in radians.

/** Standing at ease, breathing. */
export function idlePose(t: number, phase = 0): Pose {
  const b = Math.sin(t * 1.6 + phase);
  return {
    body: [0, 0, 0.03 * b],
    head: [0.05 * Math.sin(t * 0.7 + phase), 0.15 * Math.sin(t * 0.4 + phase * 2), 0.02 * b],
    left_arm: [-1.25, 0, 0.1],
    right_arm: [-1.25, 0, 0.1],
    'left_arm.001': [0, 0, 0.2],
    'right_arm.001': [0, 0, 0.2],
  };
}

/** Sitting on a stool: knees forward, hands on knees, the odd nod along. */
export function seatedPose(t: number, phase = 0, bob = 0): Pose {
  const nod = Math.sin(t * 0.8 + phase) * 0.06 + bob * 0.12;
  return {
    left_leg: [0, 0, -1.45],
    right_leg: [0, 0, -1.45],
    'left_leg.001': [0, 0, 1.45],
    'right_leg.001': [0, 0, 1.45],
    left_arm: [-1.15, 0, 0.75],
    right_arm: [-1.15, 0, 0.75],
    'left_arm.001': [0, 0, 0.3],
    'right_arm.001': [0, 0, 0.3],
    head: [Math.sin(t * 0.5 + phase) * 0.08, Math.sin(t * 0.3 + phase) * 0.25, nod],
  };
}

/** Hopping along (walking anywhere): bouncy, arms swinging. */
export function hopPose(t: number): Pose {
  const s = Math.sin(t * 9);
  return {
    left_arm: [-1.1, 0, s * 0.7],
    right_arm: [-1.1, 0, -s * 0.7],
    left_leg: [0, 0, s * 0.6],
    right_leg: [0, 0, -s * 0.6],
    body: [0, 0, 0.12],
  };
}

/** Raising a mug: 0 = resting, 1 = mug at the lips. */
export function drinkPose(base: Pose, k: number): Pose {
  return {
    ...base,
    right_arm: [-1.15 + 0.75 * k, 0, 0.75 + 0.55 * k],
    'right_arm.001': [0, 0, 0.3 + 1.25 * k],
    head: [0, 0, -0.25 * k],
  };
}

/** The barkeep polishing a tankard: little circles with both hands. */
export function polishPose(t: number): Pose {
  const c = Math.cos(t * 4);
  const s = Math.sin(t * 4);
  return {
    body: [0, 0, 0.1],
    head: [0.05 * s, 0.2 * Math.sin(t * 0.5), 0.15],
    left_arm: [-0.9, 0, 0.9],
    'left_arm.001': [0, 0, 1.1],
    right_arm: [-0.9 + s * 0.15, 0, 0.9 + c * 0.15],
    'right_arm.001': [0, 0, 1.0 + s * 0.2],
  };
}

/** A deep, theatrical bow. */
export function bowPose(k: number): Pose {
  return {
    body: [0, 0, 0.9 * k],
    head: [0, 0, 0.3 * k],
    left_arm: [-1.2, 0, 0.5 * k],
    right_arm: [-0.4, 0, 1.2 * k],
    'right_arm.001': [0, 0, 1.2 * k],
  };
}

export type Role = 'lute' | 'fiddle' | 'pipe' | 'drum' | 'handdrum' | 'harp' | 'sing' | 'bagpipe';

/** Playing an instrument (or singing) in time: `beat` counts beats. */
export function playPose(role: Role, beat: number, phase = 0): Pose {
  const b = beat * Math.PI;
  const sway = Math.sin(b + phase);
  const bob = Math.abs(Math.sin(b));
  const head: Euler3 = [sway * 0.12, 0, 0.1 + bob * 0.12];
  switch (role) {
    case 'lute':
      return {
        body: [sway * 0.08, 0, 0.05],
        head: [head[0] - 0.12, 0.25, head[2]],
        left_arm: [-0.75, 0, 0.75],
        'left_arm.001': [0, 0, 1.0],
        right_arm: [-1.0, 0, 0.55],
        'right_arm.001': [Math.sin(b * 2) * 0.22, 0, 1.25],
        left_leg: [0, 0, -Math.max(0, Math.sin(b)) * 0.25],
      };
    case 'fiddle':
      return {
        body: [sway * 0.1, 0, -0.04],
        head: [0.3 + sway * 0.05, 0, 0.12],
        left_arm: [-0.1, 0, 1.15],
        'left_arm.001': [0, 0, 1.35],
        right_arm: [-0.55, 0, 0.85 + Math.sin(b) * 0.35],
        'right_arm.001': [0, 0, 0.55 + Math.sin(b) * 0.5],
      };
    case 'pipe':
      return {
        body: [sway * 0.06, 0, -0.06],
        head: [sway * 0.08, 0, 0.1],
        left_arm: [-0.9, 0, 1.0],
        'left_arm.001': [0, 0, 1.55],
        right_arm: [-1.05, 0, 0.9],
        'right_arm.001': [0, 0, 1.4],
        left_leg: [0, 0, -bob * 0.2],
      };
    case 'bagpipe':
      return {
        body: [sway * 0.05, 0, -0.08],
        head: [0.1, 0, 0.12],
        left_arm: [-0.7, 0, 0.6],
        'left_arm.001': [0, 0, 1.5],
        right_arm: [-1.0, 0, 0.95],
        'right_arm.001': [0, 0, 1.45],
        left_leg: [0, 0, -Math.max(0, Math.sin(b)) * 0.45],
        right_leg: [0, 0, -Math.max(0, -Math.sin(b)) * 0.45],
      };
    case 'drum': {
      const l = Math.max(0, Math.sin(b * 2));
      const r = Math.max(0, -Math.sin(b * 2));
      return {
        body: [0, 0, 0.15],
        head,
        left_arm: [-0.95, 0, 0.7],
        'left_arm.001': [0, 0, 0.35 + l * 1.0],
        right_arm: [-0.95, 0, 0.7],
        'right_arm.001': [0, 0, 0.35 + r * 1.0],
      };
    }
    case 'handdrum': {
      const hit = Math.max(0, Math.sin(b * 2));
      return {
        body: [sway * 0.08, 0, 0.04],
        head,
        left_arm: [-0.3, 0, 1.0],
        'left_arm.001': [0, 0, 1.2],
        right_arm: [-0.9, 0, 0.6 + hit * 0.25],
        'right_arm.001': [0, 0, 0.6 + hit * 0.8],
      };
    }
    case 'harp':
      return {
        body: [sway * 0.06, 0, 0.12],
        head: [sway * 0.1, -0.3, 0.18],
        left_arm: [-0.55, 0, 1.0 + Math.sin(b * 1.5) * 0.12],
        'left_arm.001': [0, 0, 0.6],
        right_arm: [-0.75, 0, 0.9 + Math.cos(b * 1.5) * 0.12],
        'right_arm.001': [0, 0, 0.7],
      };
    case 'sing':
      return {
        body: [sway * 0.12, 0, -0.06],
        head: [sway * 0.15, 0, -0.18 - bob * 0.1],
        left_arm: [-0.9, 0, 1.0],
        'left_arm.001': [0, 0, 1.3],
        right_arm: [-0.9, 0, 1.0],
        'right_arm.001': [0, 0, 1.3],
      };
  }
}

/** Dancing, three ways (by `style`), on the beat. */
export function dancePose(style: number, beat: number, phase: number): Pose {
  const b = beat * Math.PI + phase;
  const swing = Math.sin(b);
  const kick = Math.max(0, swing);
  switch (style % 3) {
    case 0: // arms up, hopping side to side
      return {
        hip: [swing * 0.15, 0, 0],
        body: [swing * 0.2, 0, 0],
        head: [-swing * 0.25, 0, 0.1],
        left_arm: [0.3 + swing * 0.6, 0, 0.3],
        'left_arm.001': [0.8, 0, 0],
        right_arm: [0.3 - swing * 0.6, 0, 0.3],
        'right_arm.001': [0.8, 0, 0],
        left_leg: [0, 0, swing > 0 ? -swing * 0.6 : 0],
        right_leg: [0, 0, swing < 0 ? swing * 0.6 : 0],
      };
    case 1: // a jig: hands on hips, kicking out
      return {
        body: [0, 0, -0.08],
        head: [swing * 0.15, 0, -0.1],
        left_arm: [-0.6, 0, -0.5],
        'left_arm.001': [0, 0, 1.6],
        right_arm: [-0.6, 0, -0.5],
        'right_arm.001': [0, 0, 1.6],
        left_leg: [0, 0, -kick * 0.9],
        'left_leg.001': [0, 0, kick * 0.6],
        right_leg: [0, 0, -Math.max(0, -swing) * 0.9],
        'right_leg.001': [0, 0, Math.max(0, -swing) * 0.6],
      };
    default: // swaying with one arm waving overhead
      return {
        hip: [swing * 0.1, 0, 0],
        body: [swing * 0.25, 0, 0],
        head: [swing * 0.3, 0, 0],
        right_arm: [1.2 + Math.sin(b * 2) * 0.3, 0, 0],
        'right_arm.001': [0.4, 0, 0],
        left_arm: [-1.1, 0, 0.3],
        left_leg: [0, 0, -kick * 0.3],
        right_leg: [0, 0, -Math.max(0, -swing) * 0.3],
      };
  }
}

// ---- Instruments, built in the gnome's `front` frame (model units).

export function instrument(scene: Scene, role: Role, front: TransformNode, mats: { wood: StandardMaterial; dark: StandardMaterial; brass: StandardMaterial; skin: StandardMaterial; cloth: StandardMaterial }): Mesh[] {
  const parts: Mesh[] = [];
  const add = (m: Mesh) => {
    m.parent = front;
    m.isPickable = false;
    parts.push(m);
    return m;
  };
  switch (role) {
    case 'lute': {
      const body = add(CreateSphere('lute', { diameter: 0.62, segments: 14 }, scene));
      body.scaling.set(1, 1.25, 0.5);
      body.position.set(0.12, 0.62, 0.42);
      body.rotation.z = -0.9;
      body.material = mats.wood;
      const neck = add(CreateBox('lute-neck', { width: 0.09, height: 0.65, depth: 0.06 }, scene));
      neck.position.set(-0.3, 0.98, 0.42);
      neck.rotation.z = -0.9;
      neck.material = mats.dark;
      break;
    }
    case 'fiddle': {
      const body = add(CreateSphere('fiddle', { diameter: 0.42, segments: 12 }, scene));
      body.scaling.set(0.7, 1.15, 0.35);
      body.position.set(-0.22, 1.0, 0.32);
      body.rotation.set(1.2, 0, 0.5);
      body.material = mats.wood;
      const neck = add(CreateBox('fiddle-neck', { width: 0.06, height: 0.36, depth: 0.05 }, scene));
      neck.position.set(-0.36, 1.1, 0.62);
      neck.rotation.set(1.2, 0, 0.5);
      neck.material = mats.dark;
      const bow = add(CreateCylinder('fiddle-bow', { diameter: 0.025, height: 0.85 }, scene));
      bow.position.set(0.05, 0.95, 0.45);
      bow.rotation.set(0, 0, 1.25);
      bow.material = mats.dark;
      break;
    }
    case 'pipe': {
      const p = add(CreateCylinder('pipe', { diameterTop: 0.05, diameterBottom: 0.08, height: 0.55, tessellation: 10 }, scene));
      p.position.set(0, 0.88, 0.42);
      p.rotation.x = 1.05;
      p.material = mats.wood;
      break;
    }
    case 'bagpipe': {
      const bag = add(CreateSphere('bag', { diameter: 0.4, segments: 12 }, scene));
      bag.scaling.set(1, 0.8, 0.9);
      bag.position.set(-0.28, 0.95, 0.18);
      bag.material = mats.cloth;
      for (const [x, h] of [[-0.42, 0.7], [-0.3, 0.6], [-0.18, 0.5]] as const) {
        const d = add(CreateCylinder('drone', { diameter: 0.045, height: h, tessellation: 8 }, scene));
        d.position.set(x, 1.15 + h / 2, 0.05);
        d.rotation.z = 0.35;
        d.material = mats.dark;
      }
      const chanter = add(CreateCylinder('chanter', { diameter: 0.05, height: 0.45, tessellation: 8 }, scene));
      chanter.position.set(0.02, 0.72, 0.42);
      chanter.rotation.x = 0.5;
      chanter.material = mats.dark;
      break;
    }
    case 'drum': {
      const d = add(CreateCylinder('drum', { diameter: 0.62, height: 0.42, tessellation: 20 }, scene));
      d.position.set(0, 0.55, 0.55);
      d.material = mats.cloth;
      const top = add(CreateCylinder('drum-top', { diameter: 0.64, height: 0.03, tessellation: 20 }, scene));
      top.position.set(0, 0.77, 0.55);
      top.material = mats.skin;
      for (const y of [0.36, 0.74]) {
        const hoop = add(CreateTorus('hoop', { diameter: 0.64, thickness: 0.035, tessellation: 20 }, scene));
        hoop.position.set(0, y, 0.55);
        hoop.material = mats.brass;
      }
      break;
    }
    case 'handdrum': {
      const d = add(CreateCylinder('frame-drum', { diameter: 0.55, height: 0.08, tessellation: 20 }, scene));
      d.position.set(-0.2, 0.95, 0.4);
      d.rotation.set(Math.PI / 2, 0, 0.4);
      d.material = mats.skin;
      const rim = add(CreateTorus('frame-rim', { diameter: 0.55, thickness: 0.05, tessellation: 20 }, scene));
      rim.position.copyFrom(d.position);
      rim.rotation.copyFrom(d.rotation);
      rim.material = mats.wood;
      break;
    }
    case 'harp': {
      // A tall floor harp at the gnome's side.
      const pillar = add(CreateCylinder('harp-pillar', { diameter: 0.07, height: 1.5 }, scene));
      pillar.position.set(0.32, 0.75, 0.62);
      pillar.material = mats.wood;
      const sound = add(CreateBox('harp-body', { width: 0.14, height: 1.45, depth: 0.18 }, scene));
      sound.position.set(-0.1, 0.78, 0.48);
      sound.rotation.z = 0.28;
      sound.material = mats.wood;
      const neck = add(CreateCylinder('harp-neck', { diameter: 0.07, height: 0.5 }, scene));
      neck.position.set(0.1, 1.46, 0.56);
      neck.rotation.z = Math.PI / 2 - 0.25;
      neck.material = mats.brass;
      for (let i = 0; i < 7; i++) {
        const s = add(CreateCylinder('harp-string', { diameter: 0.008, height: 0.9 - i * 0.07, tessellation: 4 }, scene));
        s.position.set(-0.02 + i * 0.045, 0.95 + i * 0.02, 0.52 + i * 0.012);
        s.material = mats.brass;
      }
      break;
    }
    case 'sing': {
      // A little songbook held open.
      const book = add(CreateBox('songbook', { width: 0.34, height: 0.04, depth: 0.24 }, scene));
      book.position.set(0, 0.92, 0.42);
      book.rotation.x = -0.6;
      book.material = mats.cloth;
      break;
    }
  }
  return parts;
}
