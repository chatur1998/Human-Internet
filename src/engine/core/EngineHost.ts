import { Engine } from '@/engine/babylon';
import type { ManagedScene, SceneFactory } from '@/engine/scene/types';

/**
 * Owns the single Babylon engine bound to a canvas and the currently active
 * scene. React mounts one EngineHost per 3D viewport; everything else
 * (town, interiors, worlds) is loaded into it as a ManagedScene.
 *
 * Only one scene is active at a time. Loading a new scene disposes the old
 * one first so assets from the previous environment are released.
 */
export class EngineHost {
  readonly engine: Engine;
  private active: ManagedScene | null = null;
  private loadToken = 0;
  private disposed = false;
  private readonly resizeObserver: ResizeObserver;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(
      canvas,
      true,
      { preserveDrawingBuffer: false, stencil: true, powerPreference: 'high-performance' },
      true,
    );
    // Cap pixel ratio: rendering at 3x on high-DPI laptops costs a lot for
    // little visible gain.
    this.engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));

    this.resizeObserver = new ResizeObserver(() => this.engine.resize());
    this.resizeObserver.observe(canvas);

    this.engine.runRenderLoop(() => {
      this.active?.scene.render();
    });
  }

  get currentScene(): ManagedScene | null {
    return this.active;
  }

  /**
   * Replace the active scene. If another load starts before this one finishes,
   * the stale result is disposed and never shown.
   */
  async load(factory: SceneFactory): Promise<ManagedScene | null> {
    const token = ++this.loadToken;
    this.disposeActive();

    const next = await factory(this.engine);
    try {
      await next.scene.whenReadyAsync();
    } catch (err) {
      // Superseded while loading (the engine went away): tidy up quietly.
      // Disposing matters: a scene can own things outside the engine, like sound.
      next.dispose();
      if (this.disposed || token !== this.loadToken) return null;
      throw err;
    }

    if (this.disposed || token !== this.loadToken) {
      next.dispose();
      return null;
    }
    this.active = next;
    return next;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loadToken++;
    this.resizeObserver.disconnect();
    this.engine.stopRenderLoop();
    this.disposeActive();
    this.engine.dispose();
  }

  private disposeActive(): void {
    if (!this.active) return;
    this.active.dispose();
    this.active = null;
  }
}
