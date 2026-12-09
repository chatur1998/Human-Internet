import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { NotFoundPage } from '@/components/NotFoundPage';
import { CenteredMessage } from '@/components/CenteredMessage';
import { useEngineScene } from '@/engine/core/useEngineScene';
import { savePreferences } from '@/services/preferences';
import type { WorldConfig } from '@/types/world';
import { supportsWebGL } from '@/utils/webgl';
import { getWorld } from '@/worlds/registry';
import { townSceneFactory } from './createTownScene';

export function WorldPage() {
  const { worldId } = useParams();
  const world = getWorld(worldId);
  const [webgl] = useState(supportsWebGL);

  useEffect(() => {
    if (world) savePreferences({ lastWorldId: world.id });
  }, [world]);

  if (!world) return <NotFoundPage />;
  if (!webgl) {
    return (
      <CenteredMessage title="3D isn’t available here">
        <p>
          Your browser or device can’t run WebGL, which the town needs. A simpler 2D way to browse the library, music room
          and gallery is planned.
        </p>
      </CenteredMessage>
    );
  }
  // `key` remounts the viewport per world, so each world gets a fresh scene.
  return <WorldViewport key={world.id} world={world} />;
}

function WorldViewport({ world }: { world: WorldConfig }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const factory = useMemo(() => townSceneFactory(world), [world]);
  const { status, error } = useEngineScene(canvasRef, factory);

  return (
    <div className="relative h-full w-full overflow-hidden" style={{ backgroundColor: world.environment.skyColor }}>
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none outline-none"
        aria-label={`3D view of ${world.name}`}
      />

      {/* HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4 sm:p-6">
        <div
          className="pointer-events-auto rounded-xl px-4 py-2.5 shadow-lg backdrop-blur"
          style={{ backgroundColor: `${world.ui.surface}d9`, color: world.ui.text }}
        >
          <p className="font-display text-lg leading-tight">{world.name}</p>
          <p className="text-xs opacity-70">{world.tagline}</p>
        </div>
        <nav className="pointer-events-auto flex gap-2">
          <HudLink to="/worlds" world={world}>
            Change world
          </HudLink>
          <HudLink to="/" world={world}>
            Leave
          </HudLink>
        </nav>
      </div>

      {status === 'ready' && (
        <p
          className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full px-4 py-2 text-xs shadow-lg backdrop-blur"
          style={{ backgroundColor: `${world.ui.surface}cc`, color: world.ui.text }}
        >
          Drag to look around · scroll to zoom · walking arrives in the next build
        </p>
      )}

      {status === 'loading' && <LoadingOverlay world={world} />}
      {status === 'error' && (
        <div className="absolute inset-0 flex items-center justify-center bg-ink/90">
          <CenteredMessage title="The town didn’t load">
            <p>{error?.message ?? 'Unknown error.'}</p>
            <Link to="/worlds" className="mt-6 inline-block underline underline-offset-4">
              Pick another world
            </Link>
          </CenteredMessage>
        </div>
      )}
    </div>
  );
}

function HudLink({ to, world, children }: { to: string; world: WorldConfig; children: string }) {
  return (
    <Link
      to={to}
      className="rounded-full px-4 py-2 text-sm shadow-lg backdrop-blur transition hover:brightness-110"
      style={{ backgroundColor: `${world.ui.surface}d9`, color: world.ui.text }}
    >
      {children}
    </Link>
  );
}

function LoadingOverlay({ world }: { world: WorldConfig }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 flex flex-col items-center justify-center gap-4"
      style={{ backgroundColor: world.ui.surface, color: world.ui.text }}
    >
      <span
        className="h-10 w-10 animate-spin rounded-full border-2 border-current border-t-transparent opacity-70"
        aria-hidden
      />
      <p className="font-display text-xl">Walking to {world.name}…</p>
    </div>
  );
}
