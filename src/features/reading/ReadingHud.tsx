import { useEffect, useState } from 'react';
import type { PlaceMode } from '@/features/places/types';
import type { WorldConfig } from '@/types/world';

/**
 * The HUD while browsing the Classics, carrying a book or reading one.
 * Kept quiet so the 3D book stays the thing you look at: a title line, a
 * few controls, and the contents when you ask for them.
 */
export function ReadingHud({ mode, world, faded = false }: { mode: PlaceMode; world: WorldConfig; faded?: boolean }) {
  const surface = { backgroundColor: `${world.ui.surface}e6`, color: world.ui.text };
  /** While reading, the controls fade away until the mouse moves. */
  const fade = { opacity: faded ? 0 : 1, transition: 'opacity 600ms ease', pointerEvents: faded ? ('none' as const) : undefined };
  const [contents, setContents] = useState(false);

  useEffect(() => {
    if (mode.kind !== 'reading') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyC') setContents((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode.kind]);

  if (mode.kind === 'carrying') {
    return (
      <p
        role="status"
        className="pointer-events-none absolute inset-x-0 top-20 mx-auto w-fit max-w-[90%] rounded-full px-5 py-2 text-center text-sm shadow-lg backdrop-blur"
        style={surface}
      >
        Carrying <em className="font-display not-italic">{mode.book.title}</em>. Find an armchair by the fire or a seat at the reading tables.
      </p>
    );
  }

  if (mode.kind === 'browse') {
    const b = mode.book;
    return (
      <div className="absolute inset-x-0 bottom-6 flex justify-center px-4">
        <div role="dialog" aria-label="The Classics" className="pointer-events-auto w-full max-w-xl rounded-2xl px-6 py-5 shadow-2xl backdrop-blur" style={surface}>
          <p className="text-xs uppercase tracking-[0.2em] opacity-60">
            The Classics · {mode.index + 1} of {mode.count}
          </p>
          <h2 className="mt-1 font-display text-2xl leading-tight">{b.title}</h2>
          <p className="mt-0.5 text-sm opacity-80">
            {b.author}
            {b.translator ? `, translated by ${b.translator}` : ''} · {b.year}
          </p>
          <p className="mt-3 text-sm leading-relaxed opacity-90">{b.blurb}</p>
          {mode.bookmark && (
            <p className="mt-2 text-sm" style={{ color: world.ui.accent }}>
              Your bookmark: {mode.bookmark}. It opens where you left off.
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <HudButton world={world} onClick={mode.prev} label="Previous book">
              ‹
            </HudButton>
            <HudButton world={world} onClick={mode.next} label="Next book">
              ›
            </HudButton>
            <HudButton world={world} onClick={mode.take} primary>
              Take it down <Key>E</Key>
            </HudButton>
            <HudButton world={world} onClick={mode.leave}>
              Step back <Key>Esc</Key>
            </HudButton>
          </div>
        </div>
      </div>
    );
  }

  if (mode.kind !== 'reading') return null;
  // Reading.
  const page = mode.page;
  return (
    <>
      {mode.resume && <ResumeNote key={mode.resume} text={mode.resume} />}
      <div className="pointer-events-none absolute inset-x-0 top-20 flex justify-center px-4" style={fade}>
        <p className="rounded-full px-5 py-2 text-center text-sm shadow-lg backdrop-blur" style={surface}>
          <span className="font-display">{mode.book.title}</span>
          {page ? (
            <span className="opacity-75">
              {' '}
              · {page.chapterTitle} · {page.spread + 1} / {page.spreads}
            </span>
          ) : (
            <span className="opacity-75"> · opening…</span>
          )}
        </p>
      </div>
      <div className="absolute inset-x-0 bottom-5 flex justify-center px-4" style={fade}>
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-full px-3 py-2 shadow-lg backdrop-blur" style={surface}>
          <HudButton world={world} onClick={mode.prev} label="Previous page">
            ‹ <Key>←</Key>
          </HudButton>
          <HudButton world={world} onClick={() => setContents((v) => !v)}>
            Contents <Key>C</Key>
          </HudButton>
          <HudButton world={world} onClick={mode.next} label="Next page">
            <Key>→</Key> ›
          </HudButton>
          <HudButton world={world} onClick={mode.close}>
            Close the book <Key>E</Key>
          </HudButton>
          <span className="px-2 text-xs opacity-60">
            <Key>Esc</Key> hides these
          </span>
        </div>
      </div>
      {contents && mode.chapters.length > 0 && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/30 p-4" onClick={() => setContents(false)}>
          <nav
            aria-label="Contents"
            className="pointer-events-auto max-h-[70vh] w-full max-w-md overflow-y-auto rounded-2xl px-6 py-5 shadow-2xl"
            style={{ backgroundColor: '#efe2c2', color: '#2b1d12' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-2xl">Contents</h2>
            <p className="mb-3 text-sm italic opacity-70">{mode.book.title}</p>
            <ol className="space-y-1">
              {mode.chapters.map((title, i) => (
                <li key={i}>
                  <button
                    type="button"
                    className="w-full rounded px-2 py-1 text-left font-display hover:bg-black/5"
                    style={{ fontWeight: page?.chapter === i ? 700 : 400 }}
                    onClick={() => {
                      mode.goToChapter(i);
                      setContents(false);
                    }}
                  >
                    {title}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        </div>
      )}
    </>
  );
}

function HudButton({
  world,
  onClick,
  children,
  label,
  primary,
}: {
  world: WorldConfig;
  onClick: () => void;
  children: React.ReactNode;
  label?: string;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="rounded-full px-4 py-1.5 text-sm transition hover:brightness-110"
      style={primary ? { backgroundColor: world.ui.accent, color: world.ui.surface } : { backgroundColor: `${world.ui.text}1f`, color: world.ui.text }}
    >
      {children}
    </button>
  );
}

function Key({ children }: { children: string }) {
  return <kbd className="ml-1 rounded border border-current/30 px-1 font-sans text-[0.7rem] font-semibold">{children}</kbd>;
}

/** A short, gilded note when a book reopens at your bookmark; fades by itself. */
function ResumeNote({ text }: { text: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const a = window.setTimeout(() => setShown(true), 50);
    const b = window.setTimeout(() => setShown(false), 3600);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, []);
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[38%] flex justify-center px-4">
      <p
        className="rounded-2xl px-6 py-3 text-center font-display text-lg italic shadow-2xl"
        style={{
          background: 'radial-gradient(ellipse at center, rgba(40,24,8,0.82), rgba(40,24,8,0.55))',
          color: '#f3d58a',
          textShadow: '0 0 12px rgba(255,200,90,0.6)',
          opacity: shown ? 1 : 0,
          transform: shown ? 'translateY(0)' : 'translateY(8px)',
          transition: 'opacity 700ms ease, transform 700ms ease',
        }}
      >
        ✦ {text} Read on. ✦
      </p>
    </div>
  );
}
