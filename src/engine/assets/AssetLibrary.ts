import {
  type AnimationGroup,
  type AssetContainer,
  type BaseTexture,
  type Color3,
  type Material,
  Matrix,
  type Mesh,
  Quaternion,
  StandardMaterial,
  LoadAssetContainerAsync,
  type Scene,
  TransformNode,
  Vector3,
  loadGltfSupport,
} from '@/engine/babylon';
import type { AssetKey, WorldAssetRef } from '@/types/world';
import { combinedProgress, fetchGlb } from './glb';

export interface ModelInstance {
  /** Parent node; position/rotate/scale this. */
  root: TransformNode;
  animationGroups: AnimationGroup[];
  /** Height of the model's bounding box in its own units (before scaling the root). */
  size: Vector3;
  /** Lowest point of the bounding box, so the model can be stood on the ground. */
  minimum: Vector3;
  /** The manifest entry this copy came from. */
  ref: WorldAssetRef;
}

/**
 * Loads a world's GLB models into AssetContainers and hands out instances.
 *
 * Every slot is optional: a missing or broken file is logged once and the
 * caller falls back to procedural geometry, so a world is always playable
 * while its art is still being sourced.
 */
export class AssetLibrary {
  /** Every loaded model, grouped by slot. Several entries = variants. */
  private readonly containers = new Map<AssetKey, { ref: WorldAssetRef; container: AssetContainer }[]>();

  private constructor(private readonly scene: Scene) {}

  static async load(
    scene: Scene,
    refs: readonly WorldAssetRef[],
    onProgress?: (progress: number) => void,
  ): Promise<AssetLibrary> {
    const library = new AssetLibrary(scene);
    if (refs.length === 0) {
      onProgress?.(1);
      return library;
    }

    const state = refs.map(() => ({ loaded: 0, total: 0, done: false }));
    const report = () => onProgress?.(combinedProgress(state));
    report();

    const loaded: ({ ref: WorldAssetRef; container: AssetContainer } | null)[] = await Promise.all(
      refs.map(async (ref, i) => {
        try {
          const bytes = await fetchGlb(ref.url, (got, total) => {
            state[i] = { loaded: got, total, done: false };
            report();
          });
          if (scene.isDisposed) return null;
          if (!bytes) {
            console.info(`[assets] ${ref.key}: no model at ${ref.url}, using placeholder geometry`);
            return null;
          }
          await loadGltfSupport();
          // Name the container after its file so loader messages say which model they're about.
          const container = await LoadAssetContainerAsync(bytes, scene, { pluginExtension: '.glb', name: ref.url });
          useStandardMaterials(container, scene);
          return { ref, container };
        } catch (err) {
          // The scene was torn down mid-load (world switch, React remount): nothing to report.
          if (scene.isDisposed) return null;
          console.warn(`[assets] ${ref.key}: failed to load ${ref.url}, using placeholder geometry`, err);
          return null;
        } finally {
          state[i] = { loaded: 0, total: 0, done: true };
          report();
        }
      }),
    );
    // Keep manifest order so variant numbers are stable.
    for (const entry of loaded) {
      if (!entry) continue;
      const list = library.containers.get(entry.ref.key) ?? [];
      list.push(entry);
      library.containers.set(entry.ref.key, list);
    }
    return library;
  }

  has(key: AssetKey): boolean {
    return this.containers.has(key);
  }

  variantCount(key: AssetKey): number {
    return this.containers.get(key)?.length ?? 0;
  }

  ref(key: AssetKey, variant = 0): WorldAssetRef | undefined {
    const list = this.containers.get(key);
    return list?.[variant % list.length]?.ref;
  }

  /**
   * Add a copy of a model to the scene (GPU instances of the loaded meshes
   * where possible). `variant` picks among several models for one slot.
   * Returns null if the slot has no model.
   */
  instantiate(key: AssetKey, name: string = key, variant = 0): ModelInstance | null {
    const list = this.containers.get(key);
    if (!list?.length) return null;
    const entry = list[variant % list.length]!;

    const entries = entry.container.instantiateModelsToScene((n) => `${name}:${n}`, false, {
      doNotInstantiate: false,
    });
    const root = new TransformNode(name, this.scene);
    for (const node of entries.rootNodes) node.parent = root;
    const { min, max } = worldBounds(root);
    return { root, animationGroups: entries.animationGroups, size: max.subtract(min), minimum: min, ref: entry.ref };
  }

  /**
   * Draw many copies of one model variant as thin instances: one draw call
   * per mesh however many copies. For decoration (grass, flowers, forest).
   * The model is normalised to 1 m tall with its footprint centred, then each
   * placement scales it to its height. Returns the host meshes.
   */
  createBulk(
    key: AssetKey,
    variant: number,
    items: readonly { x: number; y?: number; z: number; yaw: number; height: number }[],
  ): Mesh[] {
    const list = this.containers.get(key);
    if (!list?.length || items.length === 0) return [];
    const entry = list[variant % list.length]!;
    const copy = entry.container.instantiateModelsToScene((n) => `bulk-${key}-${variant}:${n}`, false, {
      doNotInstantiate: true,
    });
    const root = new TransformNode(`bulk-${key}-${variant}`, this.scene);
    for (const node of copy.rootNodes) node.parent = root;
    const { min, max } = worldBounds(root);
    const height = max.y - min.y || 1;
    const normalise = Matrix.Translation(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2).multiply(
      Matrix.Scaling(1 / height, 1 / height, 1 / height),
    );

    const matrices = new Float32Array(items.length * 16);
    const m = new Matrix();
    const q = new Quaternion();
    const s = new Vector3();
    const t = new Vector3();
    items.forEach((it, i) => {
      s.setAll(it.height);
      Quaternion.RotationYawPitchRollToRef(it.yaw, 0, 0, q);
      t.set(it.x, it.y ?? 0, it.z);
      Matrix.ComposeToRef(s, q, t, m);
      m.copyToArray(matrices, i * 16);
    });

    const hosts: Mesh[] = [];
    for (const mesh of root.getChildMeshes(false) as Mesh[]) {
      if (mesh.getTotalVertices() === 0) continue;
      mesh.makeGeometryUnique();
      mesh.computeWorldMatrix(true);
      const world = mesh.getWorldMatrix().clone();
      mesh.setParent(null);
      mesh.position.setAll(0);
      mesh.rotationQuaternion = null;
      mesh.rotation.setAll(0);
      mesh.scaling.setAll(1);
      mesh.bakeTransformIntoVertices(world.multiply(normalise));
      mesh.thinInstanceSetBuffer('matrix', matrices, 16, true);
      mesh.thinInstanceRefreshBoundingInfo(false);
      mesh.isPickable = false;
      mesh.alwaysSelectAsActiveMesh = false;
      hosts.push(mesh);
    }
    root.dispose(false, false);
    for (const group of copy.animationGroups) group.dispose();
    return hosts;
  }

  dispose(): void {
    for (const list of this.containers.values()) for (const { container } of list) container.dispose();
    this.containers.clear();
  }
}

function worldBounds(root: TransformNode): { min: Vector3; max: Vector3 } {
  let min = new Vector3(Infinity, Infinity, Infinity);
  let max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const mesh of root.getChildMeshes(false)) {
    mesh.computeWorldMatrix(true);
    if (mesh.getTotalVertices() === 0) continue;
    mesh.refreshBoundingInfo({});
    const box = mesh.getBoundingInfo().boundingBox;
    min = Vector3.Minimize(min, box.minimumWorld);
    max = Vector3.Maximize(max, box.maximumWorld);
  }
  if (!Number.isFinite(min.x)) return { min: Vector3.Zero(), max: Vector3.Zero() };
  return { min, max };
}

/**
 * Scale and place a model so it stands on the ground at (x, z), fits inside
 * `fit` (any dimension left undefined is unconstrained) and faces `yaw`.
 */
export function placeModel(
  model: ModelInstance,
  options: {
    x: number;
    z: number;
    yaw: number;
    fit: { width?: number; depth?: number; height?: number };
    ref?: WorldAssetRef;
  },
): void {
  const { size, minimum } = model;
  // A quarter-turn correction swaps which model axis lines up with the footprint's width.
  const quarterTurns = Math.round((options.ref?.rotationY ?? 0) / (Math.PI / 2));
  const swapped = Math.abs(quarterTurns) % 2 === 1;
  const sizeAlongWidth = swapped ? size.z : size.x;
  const sizeAlongDepth = swapped ? size.x : size.z;
  const ratios: number[] = [];
  if (options.fit.width && sizeAlongWidth > 0) ratios.push(options.fit.width / sizeAlongWidth);
  if (options.fit.depth && sizeAlongDepth > 0) ratios.push(options.fit.depth / sizeAlongDepth);
  if (options.fit.height && size.y > 0) ratios.push(options.fit.height / size.y);
  const scale = (ratios.length ? Math.min(...ratios) : 1) * (options.ref?.scale ?? 1);

  // Inner pivot centres the model on its footprint and drops it onto y = 0,
  // so rotation happens around the footprint centre.
  const pivot = new TransformNode(`${model.root.name}-pivot`, model.root.getScene());
  for (const child of model.root.getChildren()) child.parent = pivot;
  pivot.parent = model.root;
  pivot.position.set(-(minimum.x + size.x / 2), -minimum.y, -(minimum.z + size.z / 2));
  pivot.rotationQuaternion = null;

  model.root.scaling.setAll(scale);
  model.root.position.set(options.x, 0, options.z);
  model.root.rotation.y = options.yaw + (options.ref?.rotationY ?? 0);
}

/** The glTF PBR properties we carry over (read without importing PBRMaterial). */
interface GltfPbrLike extends Material {
  albedoTexture: BaseTexture | null;
  albedoColor: Color3;
  emissiveTexture: BaseTexture | null;
  emissiveColor: Color3;
  alphaCutOff: number;
}

/**
 * Swap glTF PBR materials for StandardMaterials.
 *
 * The town's models are flat-coloured, non-metallic low-poly art, and the
 * rest of the scene (ground, plaza, placeholders) uses StandardMaterial with
 * the world's hemispheric + sun lights. Using the same material type keeps
 * one lighting model across everything, needs no PBR environment map, and
 * avoids downloading the PBR shaders. (Without an environment map, PBR models
 * rendered flat white in testing.)
 */
function useStandardMaterials(container: AssetContainer, scene: Scene): void {
  const replaced = new Map<Material, StandardMaterial>();
  for (const material of container.materials) {
    if (material.getClassName() !== 'PBRMaterial') continue;
    const pbr = material as GltfPbrLike;
    const std = new StandardMaterial(pbr.name, scene);
    std.diffuseColor = pbr.albedoColor.clone();
    std.diffuseTexture = pbr.albedoTexture;
    std.emissiveColor = pbr.emissiveColor.clone();
    std.emissiveTexture = pbr.emissiveTexture;
    std.specularColor.set(0.04, 0.04, 0.04);
    std.backFaceCulling = pbr.backFaceCulling;
    // Double-sided leaves and cards need back faces lit as if facing the light.
    std.twoSidedLighting = !pbr.backFaceCulling;
    std.alpha = pbr.alpha;
    // glTF alphaMode MASK (e.g. leaf cards) → alpha test; BLEND → alpha blend.
    if (pbr.transparencyMode === 1 || pbr.transparencyMode === 2) {
      std.useAlphaFromDiffuseTexture = true;
      if (std.diffuseTexture) std.diffuseTexture.hasAlpha = true;
      std.transparencyMode = pbr.transparencyMode;
      // Leaf textures have dark semi-transparent fringes; cutting at 50% keeps
      // them out (glTF's default for MASK), so foliage doesn't look black.
      std.alphaCutOff = Math.max(pbr.alphaCutOff, 0.5);
    }
    replaced.set(material, std);
  }
  if (replaced.size === 0) return;
  for (const mesh of container.meshes) {
    const next = mesh.material && replaced.get(mesh.material);
    if (next) mesh.material = next;
  }
  // The new materials live in the scene (disposed with it); drop the PBR ones,
  // keeping their textures, which the new materials now use.
  for (const old of replaced.keys()) {
    container.materials.splice(container.materials.indexOf(old), 1);
    old.dispose(false, false);
  }
}
