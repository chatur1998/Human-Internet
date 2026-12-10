import { type Material, MaterialPluginBase, type Scene, type SubMesh } from '@/engine/babylon';

/**
 * Wind in the foliage: leaves, grass and flowers sway in the vertex shader.
 * The sway grows with height above the ground (roots stay put), has a slow
 * gust and a quicker flutter, and its phase drifts across the world so
 * neighbouring trees don't move in lockstep.
 */
export interface WindProfile {
  /** Sway in metres at the reference height. */
  amplitude: number;
  /** Height (m) at which the sway reaches `amplitude`. */
  reference: number;
  /** Extra quick shimmer of leaves (0..1). */
  flutter?: number;
}

let time = 0;
let strength = 1;

class WindPlugin extends MaterialPluginBase {
  constructor(
    material: Material,
    private readonly profile: WindProfile,
  ) {
    super(material, 'Wind', 210, { WIND: false });
    this._enable(true);
  }

  override prepareDefines(defines: Record<string, unknown>) {
    defines.WIND = true;
  }

  override getClassName() {
    return 'WindPlugin';
  }

  override getUniforms() {
    return { externalUniforms: ['windParams', 'windShape'] };
  }

  override hardBindForSubMesh(_ubo: unknown, _scene: Scene, _engine: unknown, subMesh: SubMesh) {
    const effect = subMesh.effect;
    if (!effect) return;
    effect.setFloat4('windParams', time, strength, 0.8, 0.6);
    effect.setFloat4('windShape', this.profile.amplitude, 1 / this.profile.reference, this.profile.flutter ?? 0.3, 0);
  }

  override getCustomCode(shaderType: string) {
    if (shaderType !== 'vertex') return null;
    return {
      CUSTOM_VERTEX_DEFINITIONS: 'uniform vec4 windParams;\nuniform vec4 windShape;',
      CUSTOM_VERTEX_UPDATE_WORLDPOS: `
#ifdef WIND
{
  float t = windParams.x;
  float h = clamp(worldPos.y * windShape.y, 0.0, 1.6);
  float bend = h * h;
  float phase = dot(worldPos.xz, vec2(0.11, 0.07));
  float gust = sin(t * 0.9 + phase) * 0.6 + sin(t * 1.7 + phase * 1.9) * 0.3 + 0.35;
  float flutter = sin(t * 7.0 + dot(worldPos.xyz, vec3(2.1, 1.7, 2.6))) * windShape.z * 0.25;
  vec2 dir = vec2(windParams.z, windParams.w);
  worldPos.xz += dir * (gust + flutter) * windShape.x * bend * windParams.y;
  worldPos.y -= abs(gust) * windShape.x * bend * windParams.y * 0.15;
}
#endif
`,
    };
  }
}

/** Foliage materials by name: which ones sway, and how. */
const PROFILES: [RegExp, WindProfile][] = [
  [/pine|conifer|fir\b/i, { amplitude: 0.22, reference: 8, flutter: 0.15 }],
  [/grass|crop|wheat|reed/i, { amplitude: 0.09, reference: 0.5, flutter: 0.2 }],
  [/flower|blossom|petal/i, { amplitude: 0.05, reference: 0.6, flutter: 0.5 }],
  // "Leaves" alone is the shared bush and fern material; tree crowns have their own.
  [/^leaves$/i, { amplitude: 0.05, reference: 1.0, flutter: 0.5 }],
  [/leaf|leaves|foliage|canopy|crown|hedge|vine|ivy/i, { amplitude: 0.32, reference: 6, flutter: 0.4 }],
];

/**
 * Gives every foliage material in the scene a wind plugin. Call once after
 * the scene is built (materials added later can be passed in directly).
 */
export function addWind(scene: Scene, materials: readonly Material[] = scene.materials) {
  let count = 0;
  for (const m of materials) {
    if (m.pluginManager?.getPlugin('Wind')) continue;
    const hit = PROFILES.find(([re]) => re.test(m.name));
    if (!hit) continue;
    new WindPlugin(m, hit[1]);
    count++;
  }
  const observer = scene.onBeforeRenderObservable.add(() => {
    time += scene.getEngine().getDeltaTime() / 1000;
  });
  return {
    count,
    /** 0 = still air, 1 = a breeze, 2 = a blustery day. */
    setStrength(k: number) {
      strength = k;
    },
    dispose() {
      scene.onBeforeRenderObservable.remove(observer);
    },
  };
}
