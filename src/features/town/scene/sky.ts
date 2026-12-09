import {
  Color3,
  CreatePlane,
  CreateSphere,
  type DirectionalLight,
  DynamicTexture,
  type GlowLayer,
  type HemisphericLight,
  Mesh,
  type Scene,
  StandardMaterial,
  Vector3,
} from '@/engine/babylon';
import { type SkyState, mixHex } from '@/engine/environment/dayCycle';
import { color3 } from '@/utils/color';
import { createRandom } from '@/utils/random';

/**
 * Sky dome (gradient + stars), a sun/moon disc, and the function that applies
 * a time-of-day state to lights, fog, glow and lantern materials.
 */
export interface SkyRig {
  apply(state: SkyState): void;
  /** Keep the sky and the sun disc centred on the camera. */
  follow(position: Vector3): void;
  dispose(): void;
}

const DOME_RADIUS = 700;
const DISC_DISTANCE = 600;

export function createSky(
  scene: Scene,
  lights: { sun: DirectionalLight; ambient: HemisphericLight },
  glow: GlowLayer,
  lampMaterials: readonly StandardMaterial[],
  lampPools: StandardMaterial,
  lampColor: `#${string}`,
): SkyRig {
  // Dome
  const texture = new DynamicTexture('sky-tex', { width: 1024, height: 512 }, scene, true);
  const domeMat = new StandardMaterial('sky', scene);
  domeMat.emissiveTexture = texture;
  domeMat.diffuseColor = Color3.Black();
  domeMat.specularColor = Color3.Black();
  domeMat.disableLighting = true;
  domeMat.backFaceCulling = false;
  domeMat.fogEnabled = false;
  const dome = CreateSphere('sky-dome', { diameter: DOME_RADIUS * 2, segments: 24, sideOrientation: Mesh.BACKSIDE }, scene);
  dome.material = domeMat;
  dome.isPickable = false;
  dome.applyFog = false;
  dome.infiniteDistance = true;
  glow.addExcludedMesh(dome);

  // Sun / moon disc
  const discTex = new DynamicTexture('sun-tex', { width: 256, height: 256 }, scene, true);
  const discCtx = discTex.getContext() as CanvasRenderingContext2D;
  const g = discCtx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  discCtx.fillStyle = g;
  discCtx.fillRect(0, 0, 256, 256);
  discTex.hasAlpha = true;
  discTex.update();
  const discMat = new StandardMaterial('sun-disc', scene);
  discMat.emissiveTexture = discTex;
  discMat.opacityTexture = discTex;
  discMat.diffuseColor = Color3.Black();
  discMat.disableLighting = true;
  discMat.fogEnabled = false;
  discMat.backFaceCulling = false;
  const disc = CreatePlane('sun-disc', { size: 110 }, scene);
  disc.material = discMat;
  disc.billboardMode = Mesh.BILLBOARDMODE_ALL;
  disc.isPickable = false;
  disc.applyFog = false;

  // Star positions are fixed; drawn into the dome texture with night-dependent alpha.
  const random = createRandom(42);
  const stars = Array.from({ length: 900 }, () => ({
    x: random() * 1024,
    y: random() * 230,
    r: random() < 0.08 ? 1.6 : 0.6 + random() * 0.7,
    a: 0.4 + random() * 0.6,
  }));

  let lastPaint = '';
  let disc_dir = new Vector3(0, 1, 0);

  const paint = (s: SkyState) => {
    const key = `${s.skyTop}${s.skyHorizon}${s.stars.toFixed(2)}${s.sunFrom.map((v) => v.toFixed(2)).join()}`;
    if (key === lastPaint) return;
    lastPaint = key;
    const ctx = texture.getContext() as CanvasRenderingContext2D;
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    // v=0 is the top of the sphere, v=0.5 the horizon.
    grad.addColorStop(0, s.skyTop);
    grad.addColorStop(0.32, mixHex(s.skyTop, s.skyHorizon, 0.45));
    grad.addColorStop(0.5, s.skyHorizon);
    grad.addColorStop(0.56, s.fogColor);
    grad.addColorStop(1, s.fogColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 512);
    // Warm glow on the horizon around the sun at sunrise/sunset.
    const sunUp = s.sunFrom[1];
    if (sunUp > -0.15 && sunUp < 0.35) {
      const strength = 1 - Math.abs(sunUp - 0.05) / 0.3;
      const u = ((Math.atan2(s.sunFrom[0], s.sunFrom[2]) / (Math.PI * 2) + 1.25) % 1) * 1024;
      const glowGrad = ctx.createRadialGradient(u, 256, 0, u, 256, 340);
      glowGrad.addColorStop(0, `rgba(255,170,100,${0.55 * Math.max(0, strength)})`);
      glowGrad.addColorStop(1, 'rgba(255,170,100,0)');
      ctx.fillStyle = glowGrad;
      for (const ox of [-1024, 0, 1024]) ctx.fillRect(u + ox - 340, 0, 680, 512);
    }
    if (s.stars > 0.02) {
      for (const star of stars) {
        ctx.globalAlpha = star.a * s.stars * (1 - star.y / 260);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    texture.update();
  };

  return {
    apply(s) {
      paint(s);
      scene.fogColor = color3(s.fogColor);
      scene.fogDensity = s.fogDensity;
      scene.clearColor.set(...color3(s.fogColor).asArray(), 1);

      lights.sun.direction = new Vector3(-s.lightFrom[0], -s.lightFrom[1], -s.lightFrom[2]);
      lights.sun.diffuse = color3(s.lightColor);
      lights.sun.specular = color3(s.lightColor).scale(0.3);
      lights.sun.intensity = s.lightIntensity;
      lights.ambient.diffuse = color3(s.ambientColor);
      lights.ambient.groundColor = color3(s.ambientColor).scale(0.45);
      lights.ambient.intensity = s.ambientIntensity;

      // Disc: the sun by day, a pale moon by night.
      const from = s.isNight ? s.lightFrom : s.sunFrom;
      disc_dir = new Vector3(from[0], from[1], from[2]);
      disc.isVisible = from[1] > -0.05;
      discMat.emissiveColor = s.isNight ? new Color3(0.75, 0.8, 1) : color3(mixHex(s.lightColor, '#ffffff', 0.35));
      disc.scaling.setAll(s.isNight ? 0.45 : 1);

      // Lanterns: dim and unlit by day, warm and glowing at night.
      const lamp = color3(lampColor);
      for (const m of lampMaterials) {
        m.emissiveColor = lamp.scale(0.12 + 0.95 * s.lampGlow);
      }
      lampPools.emissiveColor = lamp.scale(0.55 * s.lampGlow);
      lampPools.alpha = s.lampGlow > 0.02 ? 1 : 0;
      glow.intensity = 0.25 + 0.75 * s.lampGlow;
    },
    follow(position) {
      disc.position.copyFrom(position.add(disc_dir.scale(DISC_DISTANCE)));
    },
    dispose() {
      dome.dispose(false, true);
      disc.dispose(false, true);
    },
  };
}

