import { Color4, DynamicTexture, ParticleSystem, type Scene, Vector3 } from '@/engine/babylon';

/**
 * Small life in the air: leaves (or petals, or seeds) drifting through the
 * town, and dust motes turning slowly in the Library's light. Both are cheap
 * GPU-friendly particle systems with procedurally painted sprites.
 */

export type DriftKind = 'leaves' | 'petals' | 'seeds';

const DRIFT: Record<DriftKind, { colors: [string, string]; size: [number, number]; fall: number; count: number }> = {
  // Autumn-touched leaves for the old town.
  leaves: { colors: ['#d4952c', '#8fa83f'], size: [0.22, 0.38], fall: 0.55, count: 110 },
  // Blossom petals for the storybook quarter.
  petals: { colors: ['#f7c6d6', '#fff0f4'], size: [0.12, 0.2], fall: 0.35, count: 130 },
  // Floating seed fluff for the garden city.
  seeds: { colors: ['#ffffff', '#f3f7e6'], size: [0.08, 0.14], fall: 0.12, count: 110 },
};

function spriteTexture(scene: Scene, kind: DriftKind | 'mote'): DynamicTexture {
  const tex = new DynamicTexture(`drift-${kind}`, { width: 64, height: 64 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 64, 64);
  if (kind === 'leaves') {
    // A simple leaf: pointed oval with a central vein.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(32, 4);
    ctx.quadraticCurveTo(58, 30, 32, 60);
    ctx.quadraticCurveTo(6, 30, 32, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(32, 8);
    ctx.lineTo(32, 58);
    ctx.stroke();
  } else if (kind === 'petals') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(32, 32, 16, 26, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Soft round glow (seeds, dust).
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.6)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  tex.hasAlpha = true;
  tex.update();
  return tex;
}

const c4 = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return new Color4(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a);
};

/**
 * Leaves drifting down and along on the breeze, in a box that follows you.
 * Call `update(position, dt)` each frame; `setAmount(0..1)` thins them (night).
 */
export function createDrift(scene: Scene, kind: DriftKind) {
  const d = DRIFT[kind];
  const ps = new ParticleSystem(`drift-${kind}`, d.count, scene);
  ps.particleTexture = spriteTexture(scene, kind);
  const origin = new Vector3(0, 0, 0);
  ps.emitter = origin;
  // Born up high around you, anywhere within ~22 m.
  ps.minEmitBox = new Vector3(-16, 6, -16);
  ps.maxEmitBox = new Vector3(16, 12, 16);
  ps.color1 = c4(d.colors[0], 1);
  ps.color2 = c4(d.colors[1], 1);
  ps.colorDead = c4(d.colors[1], 0);
  ps.minSize = d.size[0];
  ps.maxSize = d.size[1];
  ps.minLifeTime = 9;
  ps.maxLifeTime = 15;
  const rate = d.count / 12;
  ps.emitRate = rate;
  ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  // Falling slowly, carried along by the same breeze that sways the trees.
  ps.direction1 = new Vector3(0.5, -d.fall, 0.3);
  ps.direction2 = new Vector3(1.1, -d.fall * 1.6, 0.8);
  ps.minEmitPower = 0.6;
  ps.maxEmitPower = 1.2;
  ps.gravity = new Vector3(0, 0, 0);
  ps.minAngularSpeed = -1.6;
  ps.maxAngularSpeed = 1.6;
  ps.minInitialRotation = 0;
  ps.maxInitialRotation = Math.PI * 2;
  ps.updateSpeed = 1 / 60;
  ps.preWarmCycles = 400;
  ps.preWarmStepOffset = 4;
  ps.start();
  return {
    update(position: { x: number; z: number }) {
      origin.set(position.x, 0, position.z);
    },
    setAmount(k: number) {
      ps.emitRate = rate * Math.max(0, Math.min(1, k));
    },
    dispose() {
      ps.dispose();
    },
  };
}

/**
 * Dust motes turning slowly in still air, in a box (half-size in metres)
 * that follows you, so there is always a little dust catching the light
 * around you. Call `update(position)` each frame.
 */
export function createDustMotes(scene: Scene, options: { count?: number; color?: string; half?: Vector3; floor?: number } = {}) {
  const count = options.count ?? 260;
  const half = options.half ?? new Vector3(6, 2.2, 6);
  const floor = options.floor ?? 0.4;
  const ps = new ParticleSystem('dust-motes', count, scene);
  ps.particleTexture = spriteTexture(scene, 'mote');
  const origin = new Vector3(0, 0, 0);
  ps.emitter = origin;
  ps.minEmitBox = new Vector3(-half.x, floor, -half.z);
  ps.maxEmitBox = new Vector3(half.x, floor + half.y * 2, half.z);
  const tint = options.color ?? '#ffe2a8';
  ps.color1 = c4(tint, 0.8);
  ps.color2 = c4('#ffffff', 0.5);
  ps.colorDead = c4(tint, 0);
  ps.minSize = 0.03;
  ps.maxSize = 0.065;
  ps.minLifeTime = 8;
  ps.maxLifeTime = 14;
  ps.emitRate = count / 11;
  ps.blendMode = ParticleSystem.BLENDMODE_ADD;
  ps.direction1 = new Vector3(-0.06, -0.03, -0.06);
  ps.direction2 = new Vector3(0.06, 0.05, 0.06);
  ps.minEmitPower = 0.5;
  ps.maxEmitPower = 1;
  ps.gravity = Vector3.Zero();
  ps.updateSpeed = 1 / 60;
  ps.preWarmCycles = 500;
  ps.preWarmStepOffset = 4;
  ps.start();
  return {
    update(position: { x: number; y?: number; z: number }) {
      origin.set(position.x, position.y ?? 0, position.z);
    },
    dispose() {
      ps.dispose();
    },
  };
}
