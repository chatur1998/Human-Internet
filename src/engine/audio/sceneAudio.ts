import type { ArcRotateCamera } from '@/engine/babylon';
import { type MusicMood, createAmbientMusic } from './music';
import { type LoopHandle, type LoopOptions, sound } from './soundEngine';

/**
 * The sounds that belong to one scene: its loops start with it and fade out
 * when the scene goes away (however it goes: even a scene abandoned half
 * loaded), and the listener follows the scene's camera.
 */
export function createSceneAudio(camera: ArcRotateCamera) {
  const loops: LoopHandle[] = [];
  const musics: ReturnType<typeof createAmbientMusic>[] = [];
  let disposed = false;
  const audio = {
    loop(name: string, options?: LoopOptions): LoopHandle {
      if (disposed) return { setVolume() {}, stop() {} };
      const handle = sound.loop(name, options);
      loops.push(handle);
      return handle;
    },
    /** Each frame: ears at the camera, facing where it looks. */
    update() {
      const p = camera.position;
      const t = camera.target;
      const fx = t.x - p.x;
      const fy = t.y - p.y;
      const fz = t.z - p.z;
      const len = Math.hypot(fx, fy, fz) || 1;
      sound.setListener(p, { x: fx / len, y: fy / len, z: fz / len });
    },
    /** Synthesised running water at a spot (a well, a fountain). */
    water(options: { at: { x: number; y: number; z: number }; kind: 'fountain' | 'well'; volume?: number }): LoopHandle {
      if (disposed) return { setVolume() {}, stop() {} };
      const handle = sound.water(options);
      loops.push(handle);
      return handle;
    },
    /** Background music for this scene. */
    music(mood: MusicMood) {
      if (disposed) return { setLevel() {}, dispose() {} };
      const m = createAmbientMusic(mood);
      musics.push(m);
      return m;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const l of loops) l.stop(0.6);
      for (const m of musics) m.dispose();
      loops.length = 0;
      musics.length = 0;
    },
  };
  const scene = camera.getScene();
  // A scene abandoned while it was still loading may already be gone (and
  // will never be disposed again): its sounds must never start.
  if (scene.isDisposed || scene.getEngine().isDisposed) disposed = true;
  else scene.onDisposeObservable.addOnce(() => audio.dispose());
  return audio;
}
