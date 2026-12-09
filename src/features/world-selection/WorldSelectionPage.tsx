import { useState } from 'react';
import { Link } from 'react-router';
import { loadPreferences } from '@/services/preferences';
import { WORLDS } from '@/worlds/registry';
import { WorldCard } from './WorldCard';

export function WorldSelectionPage() {
  const [lastWorldId] = useState(() => loadPreferences().lastWorldId);

  return (
    <main className="min-h-full px-6 py-10 sm:px-10">
      <header className="mx-auto flex max-w-6xl items-baseline justify-between">
        <Link to="/" className="text-xs tracking-[0.3em] text-paper/50 uppercase hover:text-paper/80">
          Human Internet
        </Link>
      </header>

      <section className="mx-auto mt-12 max-w-6xl">
        <h1 className="font-display text-4xl sm:text-5xl">Choose your town</h1>
        <p className="mt-3 max-w-xl text-paper/70">
          Every town has the same library, music room and gallery. Only the place around them changes, and you can
          switch whenever you like.
        </p>

        <ul className="mt-10 grid gap-6 md:grid-cols-3">
          {WORLDS.map((world) => (
            <li key={world.id}>
              <WorldCard world={world} isLastVisited={world.id === lastWorldId} />
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
