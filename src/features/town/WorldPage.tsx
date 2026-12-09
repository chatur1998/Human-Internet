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
import type { BuildingId } from './townLayout';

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
  const [progress, setProgress] = useState(0);
  const [door, setDoor] = useState<{ id: BuildingId; label: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [alwaysRun, setAlwaysRun] = useState(false);

  const factory = useMemo(
    () =>
      townSceneFactory(world, {
        onProgress: setProgress,
        onPromptChange: setDoor,
        // Interiors arrive in Milestone 4; acknowledge the key press for now.
        onInteract: () => setNotice('The doors open in the next build.'),
        onRunModeChange: setAlwaysRun,
      }),
    [world],
  );
  const { status, error } = useEngineScene(canvasRef, factory);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Focus the canvas once the town is ready so keys work without a click.
  useEffect(() => {
    if (status === 'ready') canvasRef.current?.focus({ preventScroll: true });
  }, [status]);

  return (
    <div className="relative h-full w-full overflow-hidden" style={{ backgroundColor: world.environment.skyColor }}>
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none outline-none"
        tabIndex={0}
        aria-label={`3D view of ${world.name}. Move with W A S D or the arrow keys, hold Shift to run, R toggles always-run, M toggles a map view from above, drag to look around, press E at a door.`}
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
        <div className="pointer-events-none absolute inset-x-0 bottom-5 flex flex-col items-center gap-3 px-4">
          {door && (
            <p
              role="status"
              aria-live="polite"
              className="rounded-xl px-5 py-3 text-base shadow-xl backdrop-blur"
              style={{ backgroundColor: `${world.ui.surface}e6`, color: world.ui.text }}
            >
              Press{' '}
              <kbd
                className="mx-1 rounded-md px-2 py-0.5 font-semibold"
                style={{ backgroundColor: world.ui.accent, color: world.ui.surface }}
              >
                E
              </kbd>{' '}
              to enter the {door.label}
              {notice && <span className="mt-1 block text-xs opacity-75">{notice}</span>}
            </p>
          )}
          <p
            className="rounded-full px-4 py-2 text-xs shadow-lg backdrop-blur"
            style={{ backgroundColor: `${world.ui.surface}cc`, color: world.ui.text }}
          >
            <Key>WASD</Key> walk · <Key>Shift</Key> {alwaysRun ? 'walk' : 'run'} · <Key>R</Key> always run
            {alwaysRun ? ' (on)' : ''} · drag to look · scroll to zoom · <Key>M</Key> map view
          </p>
        </div>
      )}

      {status === 'loading' && <LoadingOverlay world={world} progress={progress} />}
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

function LoadingOverlay({ world, progress }: { world: WorldConfig; progress: number }) {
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
      <div
        className="h-1.5 w-48 overflow-hidden rounded-full"
        style={{ backgroundColor: `${world.ui.text}26` }}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        aria-label="Loading town"
      >
        <div
          className="h-full rounded-full transition-[width] duration-200"
          style={{ width: `${Math.round(progress * 100)}%`, backgroundColor: world.ui.accent }}
        />
      </div>
    </div>
  );
}

function Key({ children }: { children: string }) {
  return <kbd className="rounded border border-current/30 px-1 font-sans text-[0.7rem] font-semibold">{children}</kbd>;
}
