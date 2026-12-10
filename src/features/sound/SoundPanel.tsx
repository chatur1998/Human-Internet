import { useEffect, useRef, useState } from 'react';
import { type SoundSettings, sound } from '@/engine/audio/soundEngine';
import type { WorldConfig } from '@/types/world';

/**
 * The speaker button in the top bar and its little mixer: overall volume,
 * music (with its own on/off), ambience and effects. N mutes everything.
 * Settings are remembered between visits.
 */
export function SoundPanel({ world }: { world: WorldConfig }) {
  const [settings, setSettings] = useState<SoundSettings>(sound.settings);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const off = sound.onChange(setSettings);
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyN' && !e.repeat && !(e.target instanceof HTMLInputElement)) sound.toggleMuted();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      off();
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // Close when clicking anywhere else.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  const { muted } = settings;
  const surface = { backgroundColor: `${world.ui.surface}d9`, color: world.ui.text };

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Sound settings"
        title="Sound (N mutes)"
        className="rounded-full px-3 py-2 text-sm shadow-lg backdrop-blur transition hover:brightness-110"
        style={surface}
      >
        <SpeakerIcon muted={muted} />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Sound"
          // Keys pressed here adjust the sliders, not the avatar or the book.
          onKeyDown={(e) => e.stopPropagation()}
          className="absolute right-0 top-12 z-10 w-72 rounded-2xl p-4 text-sm shadow-2xl backdrop-blur"
          style={{ backgroundColor: `${world.ui.surface}f0`, color: world.ui.text }}
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="font-semibold">Sound</span>
            <Switch label="Sound on" on={!muted} accent={world.ui.accent} onChange={(on) => sound.update({ muted: !on })} />
          </div>
          <div className={muted ? 'pointer-events-none opacity-40' : ''}>
            <Slider label="Volume" value={settings.master} accent={world.ui.accent} onChange={(v) => sound.update({ master: v })} />
            <Slider
              label="Music"
              value={settings.music}
              accent={world.ui.accent}
              disabled={!settings.musicOn}
              onChange={(v) => sound.update({ music: v })}
              extra={<Switch label="Music on" on={settings.musicOn} accent={world.ui.accent} onChange={(on) => sound.update({ musicOn: on })} />}
            />
            <Slider label="Ambience" value={settings.ambience} accent={world.ui.accent} onChange={(v) => sound.update({ ambience: v })} />
            <Slider label="Footsteps & effects" value={settings.effects} accent={world.ui.accent} onChange={(v) => sound.update({ effects: v })} />
          </div>
          <p className="mt-2 text-xs opacity-60">
            <kbd className="rounded px-1 font-semibold" style={{ backgroundColor: `${world.ui.text}22` }}>
              N
            </kbd>{' '}
            mutes or unmutes everything.
          </p>
        </div>
      )}
    </div>
  );
}

function Slider({
  label,
  value,
  accent,
  disabled,
  extra,
  onChange,
}: {
  label: string;
  value: number;
  accent: string;
  disabled?: boolean;
  extra?: React.ReactNode;
  onChange: (v: number) => void;
}) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 flex items-center justify-between">
        <span>{label}</span>
        {extra}
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(value * 100)}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="w-full disabled:opacity-40"
        style={{ accentColor: accent }}
        aria-label={label}
      />
    </label>
  );
}

function Switch({ label, on, accent, onChange }: { label: string; on: boolean; accent: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={(e) => {
        e.preventDefault();
        onChange(!on);
      }}
      className="relative h-5 w-9 rounded-full transition"
      style={{ backgroundColor: on ? accent : '#00000044' }}
    >
      <span className="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all" style={{ left: on ? '1.1rem' : '0.125rem' }} />
    </button>
  );
}

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none" />
      {muted ? (
        <path d="M17 9l5 6M22 9l-5 6" />
      ) : (
        <>
          <path d="M16.5 8.5a5 5 0 0 1 0 7" />
          <path d="M19.5 5.5a9 9 0 0 1 0 13" />
        </>
      )}
    </svg>
  );
}
