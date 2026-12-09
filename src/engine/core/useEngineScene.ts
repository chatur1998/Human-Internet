import { type RefObject, useEffect, useState } from 'react';
import type { SceneFactory } from '@/engine/scene/types';
import { EngineHost } from './EngineHost';

export type SceneStatus = 'loading' | 'ready' | 'error';

/**
 * Binds an EngineHost to a canvas for the lifetime of the component and loads
 * `factory` into it. Changing `factory` (e.g. switching worlds) swaps the scene
 * and disposes the previous one.
 *
 * `factory` must be referentially stable (memoise it), or the scene will be
 * rebuilt on every render.
 */
export function useEngineScene(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  factory: SceneFactory,
): { status: SceneStatus; error: Error | null } {
  const [state, setState] = useState<{ status: SceneStatus; error: Error | null; factory: SceneFactory }>({
    status: 'loading',
    error: null,
    factory,
  });

  // Reset to "loading" during render when the factory changes (React's
  // recommended alternative to setting state inside an effect).
  if (state.factory !== factory) {
    setState({ status: 'loading', error: null, factory });
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    const host = new EngineHost(canvas);

    host
      .load(factory)
      .then((loaded) => {
        if (!cancelled && loaded) setState({ status: 'ready', error: null, factory });
      })
      .catch((err: unknown) => {
        console.error('[engine] failed to load scene', err);
        if (!cancelled) {
          setState({ status: 'error', error: err instanceof Error ? err : new Error(String(err)), factory });
        }
      });

    return () => {
      cancelled = true;
      host.dispose();
    };
  }, [canvasRef, factory]);

  return { status: state.status, error: state.error };
}
