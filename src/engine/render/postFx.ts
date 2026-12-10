import {
  type Camera,
  DefaultRenderingPipeline,
  type Mesh,
  SSAO2RenderingPipeline,
  type Scene,
  Texture,
  VolumetricLightScatteringPostProcess,
} from '@/engine/babylon';

/**
 * The finishing pass that makes a scene look less like a tech demo:
 * anti-aliasing, soft contact shadows (ambient occlusion), shafts of light
 * from a bright source (a sun, a stained-glass window), gentle bloom,
 * a touch of sharpening and film grain.
 *
 * Quality: `?fx=low` in the URL turns the costly parts off (ambient
 * occlusion, light shafts); `?fx=off` disables the pass entirely.
 */
export type FxQuality = 'high' | 'low' | 'off';

export function fxQuality(): FxQuality {
  const q = new URLSearchParams(window.location.search).get('fx');
  return q === 'low' || q === 'off' ? q : 'high';
}

export interface PostFxOptions {
  /** Meshes that shine: light streams out from them past whatever is in front. */
  lightShafts?: { mesh: Mesh; strength: number }[];
  /** Ambient occlusion radius in metres (interiors want it tighter). */
  aoRadius?: number;
  aoStrength?: number;
  bloom?: number;
}

export interface PostFx {
  /** Scale the light shafts (e.g. stronger by day, faint by night). */
  setShaftStrength(k: number): void;
  dispose(): void;
}

export function createPostFx(scene: Scene, camera: Camera, options: PostFxOptions = {}): PostFx {
  const quality = fxQuality();
  if (quality === 'off') return { setShaftStrength() {}, dispose() {} };

  // Dev aid: ?fxoff=ao,shafts,bloom,grain,sharpen switches single effects off.
  const off = new Set((new URLSearchParams(window.location.search).get('fxoff') ?? '').split(','));
  const pipeline = new DefaultRenderingPipeline('postfx', true, scene, [camera]);
  pipeline.samples = 4;
  pipeline.fxaaEnabled = true;
  pipeline.bloomEnabled = (options.bloom ?? 0.12) > 0 && !off.has('bloom');
  pipeline.bloomThreshold = 0.82;
  pipeline.bloomWeight = options.bloom ?? 0.12;
  pipeline.bloomKernel = 48;
  pipeline.bloomScale = 0.5;
  pipeline.sharpenEnabled = !off.has('sharpen');
  pipeline.sharpen.edgeAmount = 0.22;
  pipeline.grainEnabled = !off.has('grain');
  pipeline.grain.intensity = 5;
  pipeline.grain.animated = true;
  // The scene's own tone mapping, contrast, vignette and curves still apply.
  pipeline.imageProcessingEnabled = true;

  let ssao: SSAO2RenderingPipeline | null = null;
  const shafts: { pp: VolumetricLightScatteringPostProcess; strength: number }[] = [];
  if (quality === 'high' && !off.has('ao')) {
    ssao = new SSAO2RenderingPipeline('ssao', scene, { ssaoRatio: 0.5, blurRatio: 0.5 }, [camera]);
    ssao.radius = options.aoRadius ?? 1.6;
    ssao.totalStrength = options.aoStrength ?? 1.1;
    ssao.samples = 12;
    ssao.maxZ = 120;
    ssao.minZAspect = 0.5;
    ssao.expensiveBlur = false;
    ssao.base = 0.1;
  }
  if (quality === 'high' && !off.has('shafts')) {
    for (const { mesh, strength } of options.lightShafts ?? []) {
      const pp = new VolumetricLightScatteringPostProcess('shafts', { postProcessRatio: 1, passRatio: 0.5 }, camera, mesh, 60, Texture.BILINEAR_SAMPLINGMODE, scene.getEngine(), false, scene);
      pp.exposure = 0.22 * strength;
      pp.decay = 0.965;
      pp.weight = 0.6;
      pp.density = 0.92;
      shafts.push({ pp, strength });
    }
  }

  // Shafts only when the source is in front of you: looking away from a
  // window behind you, its light would otherwise smear across the screen.
  let shaftScale = 1;
  const facing = new Map<VolumetricLightScatteringPostProcess, number>();
  const observer = shafts.length
    ? scene.onBeforeRenderObservable.add(() => {
        const eye = camera.globalPosition;
        const fwd = camera.getForwardRay(1).direction;
        for (const s of shafts) {
          const p = s.pp.mesh.getAbsolutePosition();
          const dx = p.x - eye.x;
          const dy = p.y - eye.y;
          const dz = p.z - eye.z;
          const len = Math.hypot(dx, dy, dz) || 1;
          const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / len;
          const target = Math.min(1, Math.max(0, (dot - 0.35) / 0.4));
          const k = (facing.get(s.pp) ?? target) + (target - (facing.get(s.pp) ?? target)) * 0.1;
          facing.set(s.pp, k);
          s.pp.exposure = s.pp.mesh.isVisible ? 0.22 * s.strength * shaftScale * k * k : 0;
        }
      })
    : null;

  return {
    setShaftStrength(k) {
      shaftScale = k;
    },
    dispose() {
      if (observer) scene.onBeforeRenderObservable.remove(observer);
      try {
        for (const s of shafts) s.pp.dispose(camera);
        ssao?.dispose();
        pipeline.dispose();
      } catch (err) {
        console.warn('[postfx] dispose failed', err);
      }
    },
  };
}
