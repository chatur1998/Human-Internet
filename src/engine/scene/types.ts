import type { Engine, Scene } from '@/engine/babylon';

/**
 * A scene the engine host can load and unload. Town exteriors and building
 * interiors (Milestone 4) both implement this, so the host can swap between
 * them and free GPU memory when leaving an environment.
 */
export interface ManagedScene {
  readonly scene: Scene;
  /** Release everything the scene owns (meshes, textures, observers, audio). */
  dispose(): void;
}

export type SceneFactory = (engine: Engine) => Promise<ManagedScene>;
