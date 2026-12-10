import { Color3, CreateDisc, DynamicTexture, type Mesh, type Scene, StandardMaterial, Texture } from '@/engine/babylon';

/**
 * A small still-water surface (a well, a basin): a dark, glossy disc whose
 * ripple normals drift and turn, so the sky and sun glint and move on it.
 */
export function createWaterSurface(scene: Scene, options: { name: string; radius: number; x: number; y: number; z: number; tint?: string }) {
  const mat = new StandardMaterial(`${options.name}-mat`, scene);
  mat.diffuseColor = Color3.FromHexString(options.tint ?? '#16303a');
  mat.specularColor = new Color3(0.9, 0.95, 1);
  mat.specularPower = 96;
  mat.emissiveColor = Color3.FromHexString(options.tint ?? '#16303a').scale(0.35);
  mat.alpha = 0.92;
  const bump = rippleNormals(scene, `${options.name}-ripples`);
  bump.uScale = bump.vScale = options.radius * 0.7;
  mat.bumpTexture = bump;
  mat.bumpTexture.level = 0.35;
  mat.useParallax = false;

  const disc: Mesh = CreateDisc(options.name, { radius: options.radius, tessellation: 40 }, scene);
  disc.rotation.x = Math.PI / 2;
  disc.position.set(options.x, options.y, options.z);
  disc.material = mat;
  disc.isPickable = false;
  disc.receiveShadows = true;

  let t = 0;
  return {
    mesh: disc,
    update(dt: number) {
      t += dt;
      bump.uOffset = (t * 0.018) % 1;
      bump.vOffset = (t * 0.011) % 1;
      bump.wAng = Math.sin(t * 0.07) * 0.6;
      bump.level = 0.32 + Math.sin(t * 0.9) * 0.08;
    },
    dispose() {
      disc.dispose(false, true);
    },
  };
}

/** A tileable normal map of soft ripples, from a sum of whole-period waves. */
function rippleNormals(scene: Scene, name: string): DynamicTexture {
  const N = 128;
  const tex = new DynamicTexture(name, { width: N, height: N }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const waves = [
    [1, 2, 0.0, 1],
    [3, -1, 1.3, 0.6],
    [-2, 3, 2.1, 0.5],
    [5, 4, 0.7, 0.25],
    [-6, 2, 4.0, 0.2],
  ] as const;
  const height = (x: number, y: number) => {
    let h = 0;
    for (const [kx, ky, p, a] of waves) h += a * Math.sin(((kx * x + ky * y) / N) * Math.PI * 2 + p);
    return h;
  };
  const img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = height(x + 1, y) - height(x - 1, y);
      const dy = height(x, y + 1) - height(x, y - 1);
      const nx = -dx * 2.2;
      const ny = -dy * 2.2;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * N + x) * 4;
      img.data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  tex.update();
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  return tex;
}
