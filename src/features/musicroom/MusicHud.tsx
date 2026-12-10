import { useEffect } from 'react';
import type { PlaceMode } from '@/features/places/types';
import type { WorldConfig } from '@/types/world';

type MusicMode = Extract<PlaceMode, { kind: 'songbook' | 'performing' }>;

/** The songbook card and the "now playing" chip in the tavern. */
export function MusicHud({ mode, world }: { mode: MusicMode; world: WorldConfig }) {
  const surface = { backgroundColor: `${world.ui.surface}eb`, color: world.ui.text };

  useEffect(() => {
    if (mode.kind !== 'songbook') return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= mode.songs.length) mode.play(n - 1);
      else if (e.code === 'Escape') mode.leave();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  if (mode.kind === 'songbook') {
    const { troupe } = mode;
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-4">
        <div className="pointer-events-auto w-full max-w-md rounded-2xl p-5 shadow-2xl backdrop-blur" style={surface}>
          <div className="mb-1 flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: troupe.colour }} />
            <p className="text-xs uppercase tracking-wider opacity-70">{troupe.style}</p>
          </div>
          <p className="font-display text-xl leading-tight">{troupe.name}</p>
          <p className="mt-1 text-sm opacity-80">{troupe.blurb}</p>
          <ol className="mt-4 space-y-1.5">
            {mode.songs.map((song, i) => (
              <li key={song}>
                <button
                  type="button"
                  onClick={() => mode.play(i)}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition hover:brightness-110"
                  style={{ backgroundColor: `${world.ui.text}12` }}
                >
                  <kbd className="rounded px-1.5 text-xs font-semibold" style={{ backgroundColor: world.ui.accent, color: world.ui.surface }}>
                    {i + 1}
                  </kbd>
                  <span className="font-display">{song}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex items-center justify-between text-xs opacity-70">
            <span>Tunes the troupe makes up as they play. Real recordings are coming.</span>
            <button type="button" onClick={mode.leave} className="ml-3 shrink-0 underline">
              Not now (Esc)
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-4">
      <div className="pointer-events-auto flex items-center gap-4 rounded-full px-5 py-2.5 text-sm shadow-xl backdrop-blur" style={surface}>
        <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full" style={{ backgroundColor: mode.troupe.colour }} />
        <span>
          {mode.starting ? 'Taking the stage: ' : 'Now playing: '}
          <span className="font-display">{mode.song}</span>
          <span className="opacity-70"> · {mode.troupe.name}</span>
        </span>
        <span className="opacity-60">{mode.seated ? 'E to stand' : 'Sit on a bench to listen (E)'}</span>
        <button type="button" onClick={mode.stop} className="rounded-full px-3 py-1 text-xs" style={{ backgroundColor: `${world.ui.text}18` }}>
          Stop
        </button>
      </div>
    </div>
  );
}
