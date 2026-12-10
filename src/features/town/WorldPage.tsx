import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { NotFoundPage } from '@/components/NotFoundPage';
import { CenteredMessage } from '@/components/CenteredMessage';
import { useEngineScene } from '@/engine/core/useEngineScene';
import { SoundPanel } from '@/features/sound/SoundPanel';
import { savePreferences } from '@/services/preferences';
import type { WorldConfig } from '@/types/world';
import { supportsWebGL } from '@/utils/webgl';
import { getWorld } from '@/worlds/registry';
import type { SceneFactory } from '@/engine/scene/types';
import { librarySceneFactory } from '@/features/library/createLibraryScene';
import { musicRoomSceneFactory } from '@/features/musicroom/createMusicRoomScene';
import { MusicHud } from '@/features/musicroom/MusicHud';
import type { PlaceHooks, PlaceMode, PlacePrompt } from '@/features/places/types';
import { ReadingHud } from '@/features/reading/ReadingHud';
import { townSceneFactory } from './createTownScene';
import type { BuildingId } from './townLayout';

/** Buildings that can be entered, and how their interiors are built. */
const INTERIORS: Partial<
  Record<BuildingId, { title: string; arriving: string; factory: (w: WorldConfig, h: PlaceHooks) => SceneFactory; worlds?: string[] }>
> = {
  library: { title: 'The Library', arriving: 'Stepping into the Library…', factory: librarySceneFactory },
  // So far only Lanternhollow's music room (a gnome tavern) is built.
  'music-room': { title: 'The Merry Toadstool', arriving: 'Pushing open the tavern door…', factory: musicRoomSceneFactory, worlds: ['fantasy'] },
};
type Interior = keyof typeof INTERIORS;
const isInterior = (id: string | undefined | null): id is Interior => !!id && id in INTERIORS;

export function WorldPage() {
  const { worldId, placeId } = useParams();
  const [search] = useSearchParams();
  const world = getWorld(worldId);
  const [webgl] = useState(supportsWebGL);

  useEffect(() => {
    if (world) savePreferences({ lastWorldId: world.id });
  }, [world]);

  if (!world) return <NotFoundPage />;
  if (placeId && (!isInterior(placeId) || (INTERIORS[placeId]!.worlds && !INTERIORS[placeId]!.worlds!.includes(world.id)))) return <NotFoundPage />;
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
  const place = isInterior(placeId) ? placeId : null;
  const from = search.get('from');
  // `key` remounts the viewport per place, so each gets a fresh scene.
  return (
    <WorldViewport
      key={`${world.id}/${place ?? 'town'}`}
      world={world}
      place={place}
      from={isInterior(from) ? from : undefined}
    />
  );
}

function WorldViewport({ world, place, from }: { world: WorldConfig; place: Interior | null; from?: Interior }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const navigate = useNavigate();
  const [progress, setProgress] = useState(0);
  const [prompt, setPrompt] = useState<PlacePrompt | null>(null);
  const [mode, setMode] = useState<PlaceMode | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [alwaysRun, setAlwaysRun] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const interior = place ? INTERIORS[place]! : null;
  // While reading, the HUD steps aside: it fades a moment after the book
  // opens and stays out of the way while you read and turn pages. Esc brings
  // it back (and hides it again); closing the book restores it.
  const reading = mode?.kind === 'reading';
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    if (!reading) return;
    const timer = window.setTimeout(() => setAwake(false), 2200);
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return;
      window.clearTimeout(timer);
      setAwake((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      setAwake(true);
    };
  }, [reading]);
  const immersed = reading && !awake;

  // Fade to black, then go: the next place loads behind its own loading screen.
  const go = useCallback(
    (to: string) => {
      setLeaving(true);
      window.setTimeout(() => navigate(to), 450);
    },
    [navigate],
  );

  const factory = useMemo(() => {
    const hooks: PlaceHooks = {
      onProgress: setProgress,
      onPromptChange: setPrompt,
      onRunModeChange: setAlwaysRun,
      onModeChange: setMode,
      onInteract: (id) => {
        if (!place) {
          if (isInterior(id) && (!INTERIORS[id]!.worlds || INTERIORS[id]!.worlds!.includes(world.id))) go(`/world/${world.id}/${id}`);
          else setNotice('These doors open in a later build.');
          return;
        }
        if (id === 'exit') go(`/world/${world.id}?from=${place}`);
        else if (id === 'lectern') setNotice('The great tome is written in a tongue no one has read for a thousand years. The Classics stand by the door holds books you can read.');
      },
    };
    return interior ? interior.factory(world, hooks) : townSceneFactory(world, hooks, { spawnAt: from });
  }, [world, place, interior, from, go]);
  const { status, error } = useEngineScene(canvasRef, factory);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5200);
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
      <div
        className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4 sm:p-6"
        style={{ opacity: immersed ? 0 : 1, transition: 'opacity 600ms ease', visibility: immersed ? 'hidden' : undefined }}
      >
        <div
          className="pointer-events-auto rounded-xl px-4 py-2.5 shadow-lg backdrop-blur"
          style={{ backgroundColor: `${world.ui.surface}d9`, color: world.ui.text }}
        >
          <p className="font-display text-lg leading-tight">{interior ? interior.title : world.name}</p>
          <p className="text-xs opacity-70">{interior ? world.name : world.tagline}</p>
        </div>
        <nav className="pointer-events-auto flex gap-2">
          <SoundPanel world={world} />
          {place && (
            <HudLink to={`/world/${world.id}?from=${place}`} world={world}>
              Step outside
            </HudLink>
          )}
          <HudLink to="/worlds" world={world}>
            Change world
          </HudLink>
          <HudLink to="/" world={world}>
            Leave
          </HudLink>
        </nav>
      </div>

      {status === 'ready' && mode && (mode.kind === 'songbook' || mode.kind === 'performing') && <MusicHud mode={mode} world={world} />}
      {status === 'ready' && mode && mode.kind !== 'songbook' && mode.kind !== 'performing' && (
        <ReadingHud key={mode.kind} mode={mode} world={world} faded={immersed} />
      )}
      {status === 'ready' && notice && !prompt && (
        <p
          role="status"
          className="pointer-events-none absolute inset-x-0 bottom-24 mx-auto w-fit max-w-lg rounded-xl px-5 py-3 text-center text-sm shadow-xl backdrop-blur"
          style={{ backgroundColor: `${world.ui.surface}e6`, color: world.ui.text }}
        >
          {notice}
        </p>
      )}
      {status === 'ready' && (mode?.kind !== 'browse' && mode?.kind !== 'reading' && mode?.kind !== 'songbook' && mode?.kind !== 'performing') && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 flex flex-col items-center gap-3 px-4">
          {prompt && (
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
              to {prompt.action}
              {notice && <span className="mt-1 block text-xs opacity-75">{notice}</span>}
            </p>
          )}
          <p
            className="rounded-full px-4 py-2 text-xs shadow-lg backdrop-blur"
            style={{ backgroundColor: `${world.ui.surface}cc`, color: world.ui.text }}
          >
            <Key>WASD</Key> walk · <Key>Shift</Key> {alwaysRun ? 'walk' : 'run'} · <Key>R</Key> always run
            {alwaysRun ? ' (on)' : ''} · drag to look · scroll to zoom · <Key>M</Key> map view · <Key>N</Key> sound
          </p>
        </div>
      )}

      {status === 'loading' && (
        <LoadingOverlay world={world} progress={progress} label={interior ? interior.arriving : `Walking to ${world.name}…`} />
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-black transition-opacity duration-[450ms]"
        style={{ opacity: leaving ? 1 : 0 }}
      />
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

function LoadingOverlay({ world, progress, label }: { world: WorldConfig; progress: number; label: string }) {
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
      <p className="font-display text-xl">{label}</p>
      <div
        className="h-1.5 w-48 overflow-hidden rounded-full"
        style={{ backgroundColor: `${world.ui.text}26` }}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        aria-label="Loading"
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
