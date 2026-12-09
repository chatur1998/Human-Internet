import { useState } from 'react';
import { Link } from 'react-router';
import { loadPreferences } from '@/services/preferences';
import { getWorld } from '@/worlds/registry';

export function IntroPage() {
  const [lastWorld] = useState(() => getWorld(loadPreferences().lastWorldId ?? undefined));

  return (
    <main className="relative flex min-h-full flex-col overflow-hidden">
      {/* Soft warm horizon glow, drawn with CSS only. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3"
        style={{
          background:
            'radial-gradient(120% 80% at 50% 100%, rgba(224,164,88,0.28) 0%, rgba(224,164,88,0.08) 40%, transparent 70%)',
        }}
      />

      <header className="relative px-8 pt-8 text-xs tracking-[0.3em] text-paper/50 uppercase">Human Internet</header>

      <section className="relative mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-8 pb-24">
        <h1 className="font-display text-5xl leading-[1.05] sm:text-7xl">
          A small town
          <br />
          built by people.
        </h1>
        <p className="mt-8 max-w-xl text-lg leading-relaxed text-paper/75">
          No feeds, no autoplay, no algorithm. Walk the streets, step inside the library, the music room and the gallery,
          and spend time with books, music and art that people made.
        </p>

        <div className="mt-12 flex flex-wrap items-center gap-4">
          <Link
            to="/worlds"
            className="rounded-full bg-ember px-7 py-3 font-medium text-ink transition hover:brightness-110"
          >
            Choose a world
          </Link>
          {lastWorld && (
            <Link
              to={`/world/${lastWorld.id}`}
              className="rounded-full border border-paper/25 px-7 py-3 text-paper/90 transition hover:border-paper/60"
            >
              Return to {lastWorld.name}
            </Link>
          )}
        </div>
      </section>

      <footer className="relative px-8 pb-8 text-xs text-paper/40">
        Best on a desktop browser. Every book, track and artwork has its licence and attribution recorded.
      </footer>
    </main>
  );
}
