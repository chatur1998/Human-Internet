import { sound } from './soundEngine';

/**
 * Very quiet background music, composed as it plays, with a character for
 * each world. Nothing repeats exactly, and there are no files to download.
 *
 * - 'town' (Lanternhollow): slow warm chords and the odd music-box note in a
 *   long hall reverb; old and a little wistful.
 * - 'library': the same voice, lower, slower and sparser, for reading.
 * - 'storybook' (Linden Quarter): a lazy café waltz: a plucked bass on the
 *   one, soft chord plucks on two and three, a music-box tune drifting over.
 * - 'storybook-quiet': the waltz for reading: no bass, slower, sparser.
 * - 'garden' (Meridian): bright, airy synths: a gently pulsing arpeggio
 *   through a soft echo over a lydian pad that slowly opens and closes,
 *   with glassy bells now and then.
 * - 'garden-quiet': the garden for reading: pad and bells, no pulse.
 */
export type MusicMood = 'town' | 'library' | 'storybook' | 'storybook-quiet' | 'garden' | 'garden-quiet';

type Style = 'drift' | 'waltz' | 'arp';

interface Mood {
  style: Style;
  /** Chords as MIDI note numbers, played in order and looped. */
  chords: number[][];
  /** Notes the melody voice may pick from (MIDI). */
  melody: number[];
  /** Seconds per chord (drift); beats per minute (waltz, arp). */
  chordSeconds: number;
  bpm?: number;
  /** Bars per chord (waltz: 3 beats a bar; arp: 4). */
  barsPerChord?: number;
  /** Average seconds between melody notes (0 = none). */
  noteEvery: number;
  padWave: OscillatorType;
  padCutoff: number;
  /** Slowly sweep the pad's filter (garden). */
  padSweep?: boolean;
  padLevel: number;
  noteLevel: number;
  /** Melody timbre: music box, or glassy bell. */
  bell?: boolean;
  /** Waltz: play the bass on the first beat. */
  bass?: boolean;
  /** Arp: level of the pulsing arpeggio (0 = off). */
  arpLevel?: number;
  pluckLevel?: number;
  /** Feedback echo on the melodic voices (s). */
  echo?: number;
}

const MOODS: Record<MusicMood, Mood> = {
  // D major-ish, open voicings: Dmaj9, Bm7, Gmaj7, Asus4.
  town: {
    style: 'drift',
    chords: [
      [50, 57, 64, 66, 69],
      [47, 54, 62, 66, 69],
      [43, 50, 59, 62, 66],
      [45, 52, 59, 62, 64],
    ],
    melody: [74, 76, 78, 81, 83, 86, 88],
    chordSeconds: 9,
    noteEvery: 2.8,
    padWave: 'triangle',
    padCutoff: 1100,
    padLevel: 0.075,
    noteLevel: 0.07,
  },
  // A minor colours, lower and slower: Am9, Fmaj7, Cmaj7, Em7.
  library: {
    style: 'drift',
    chords: [
      [45, 52, 59, 60, 64],
      [41, 48, 57, 60, 64],
      [36, 48, 55, 59, 64],
      [40, 47, 55, 59, 62],
    ],
    melody: [69, 72, 74, 76, 79, 81, 84],
    chordSeconds: 12,
    noteEvery: 4.5,
    padWave: 'triangle',
    padCutoff: 800,
    padLevel: 0.075,
    noteLevel: 0.06,
  },
  // F major café waltz: F, Dm7, Bbmaj7, C7 (root first, then the upper notes).
  storybook: {
    style: 'waltz',
    chords: [
      [41, 60, 65, 69],
      [38, 60, 65, 69],
      [46, 62, 65, 69],
      [36, 58, 64, 67],
    ],
    melody: [72, 74, 76, 77, 79, 81, 84],
    chordSeconds: 0,
    bpm: 92,
    barsPerChord: 2,
    noteEvery: 1.6,
    padWave: 'sine',
    padCutoff: 1400,
    padLevel: 0.03,
    noteLevel: 0.05,
    bass: true,
    pluckLevel: 0.038,
    echo: 0.32,
  },
  'storybook-quiet': {
    style: 'waltz',
    chords: [
      [41, 60, 65, 69],
      [46, 62, 65, 69],
      [38, 60, 65, 69],
      [36, 58, 64, 67],
    ],
    melody: [72, 74, 76, 77, 79, 81],
    chordSeconds: 0,
    bpm: 72,
    barsPerChord: 2,
    noteEvery: 3,
    padWave: 'sine',
    padCutoff: 1200,
    padLevel: 0.04,
    noteLevel: 0.05,
    bass: false,
    pluckLevel: 0.04,
    echo: 0.4,
  },
  // D lydian, bright and open: Dmaj7#11, Emaj/D, Bm9, Amaj9.
  garden: {
    style: 'arp',
    chords: [
      [50, 57, 61, 64, 68],
      [50, 56, 59, 64, 68],
      [47, 54, 61, 62, 66],
      [45, 52, 59, 61, 64],
    ],
    melody: [81, 83, 85, 88, 90, 92, 93],
    chordSeconds: 0,
    bpm: 96,
    barsPerChord: 2,
    noteEvery: 5,
    padWave: 'sawtooth',
    padCutoff: 900,
    padSweep: true,
    padLevel: 0.045,
    noteLevel: 0.045,
    bell: true,
    arpLevel: 0.06,
    echo: 0.47,
  },
  'garden-quiet': {
    style: 'arp',
    chords: [
      [50, 57, 61, 64, 68],
      [47, 54, 61, 62, 66],
      [45, 52, 59, 61, 64],
      [50, 56, 59, 64, 68],
    ],
    melody: [81, 83, 85, 88, 90, 93],
    chordSeconds: 0,
    bpm: 70,
    barsPerChord: 3,
    noteEvery: 6,
    padWave: 'sawtooth',
    padCutoff: 700,
    padSweep: true,
    padLevel: 0.05,
    noteLevel: 0.04,
    bell: true,
    arpLevel: 0,
    echo: 0.6,
  },
};

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export function createAmbientMusic(moodName: MusicMood) {
  const mood = MOODS[moodName];
  let stopped = false;
  let chordTimer = 0;
  let noteTimer = 0;
  let index = Math.floor(Math.random() * mood.chords.length);
  let lastNote = -1;
  let out: GainNode | null = null;
  let level = 1;

  const playing = () => {
    const s = sound.settings;
    return s.musicOn && !s.muted && s.music > 0 && !document.hidden;
  };

  const start = (ctx: AudioContext) => {
    const bus = sound.musicOut();
    if (stopped || !bus) return;
    out = ctx.createGain();
    out.gain.value = 0;
    out.gain.setTargetAtTime(level, ctx.currentTime, 2);
    const dry = ctx.createGain();
    dry.gain.value = 0.55;
    out.connect(dry).connect(bus.dry);
    out.connect(bus.wet);
    // Melodic voices go through an optional soft echo.
    let voice: AudioNode = out;
    if (mood.echo) {
      const input = ctx.createGain();
      const delay = ctx.createDelay(2);
      delay.delayTime.value = mood.echo;
      const fb = ctx.createGain();
      fb.gain.value = 0.32;
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = 2400;
      input.connect(out);
      input.connect(delay).connect(tone).connect(fb).connect(delay);
      tone.connect(out);
      voice = input;
    }
    const seconds = chordLength(mood);

    const chord = () => {
      if (stopped || !out) return;
      if (playing()) {
        const notes = mood.chords[index]!;
        const t0 = ctx.currentTime + 0.05;
        playPad(ctx, out, notes, mood, seconds, t0);
        if (mood.style === 'waltz') playWaltz(ctx, voice, notes, mood, t0);
        if (mood.style === 'arp' && mood.arpLevel) playArp(ctx, voice, notes, mood, t0);
      }
      index = (index + 1) % mood.chords.length;
      chordTimer = window.setTimeout(chord, seconds * 1000);
    };
    const note = () => {
      if (stopped || !out) return;
      if (playing()) {
        // Small steps more often than leaps, never the same note twice.
        let pick = mood.melody[Math.floor(Math.random() * mood.melody.length)]!;
        if (lastNote >= 0 && Math.random() < 0.7) {
          const i = mood.melody.indexOf(lastNote);
          const j = Math.max(0, Math.min(mood.melody.length - 1, i + (Math.random() < 0.5 ? -1 : 1)));
          pick = mood.melody[j]!;
        }
        if (pick !== lastNote) {
          lastNote = pick;
          // On the beat for the waltz and the garden; free for the drifting moods.
          const beat = mood.bpm ? 60 / mood.bpm : 0;
          const delay = beat ? beat - (ctx.currentTime % beat) : 0;
          const lv = mood.noteLevel * (0.6 + Math.random() * 0.4);
          if (mood.bell) playBell(ctx, voice, pick, lv, delay);
          else playMusicBox(ctx, voice, pick, lv, delay);
          if (Math.random() < 0.25) {
            const lower = pick - (Math.random() < 0.5 ? 12 : 7);
            if (mood.bell) playBell(ctx, voice, lower, lv * 0.45, delay + 0.35);
            else playMusicBox(ctx, voice, lower, lv * 0.45, delay + 0.35);
          }
        }
      }
      noteTimer = window.setTimeout(note, mood.noteEvery * 1000 * (0.5 + Math.random()));
    };
    chord();
    if (mood.noteEvery > 0) noteTimer = window.setTimeout(note, 2500);
  };
  sound.whenReady(start);

  return {
    /** Louder or softer than the mood's normal level (e.g. while reading). */
    setLevel(k: number) {
      level = k;
      const ctx = out?.context;
      if (out && ctx) out.gain.setTargetAtTime(k, ctx.currentTime, 1.5);
    },
    dispose() {
      stopped = true;
      window.clearTimeout(chordTimer);
      window.clearTimeout(noteTimer);
      const g = out;
      if (g) {
        g.gain.setTargetAtTime(0, g.context.currentTime, 0.4);
        window.setTimeout(() => g.disconnect(), 3000);
      }
    },
  };
}

function chordLength(mood: Mood): number {
  if (mood.style === 'drift') return mood.chordSeconds;
  const beat = 60 / (mood.bpm ?? 90);
  return beat * (mood.style === 'waltz' ? 3 : 4) * (mood.barsPerChord ?? 2);
}

/** A soft pad chord: each note two gently detuned voices, slow in, slow out. */
function playPad(ctx: AudioContext, out: AudioNode, notes: number[], mood: Mood, hold: number, t: number) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = mood.padCutoff;
  filter.Q.value = mood.padSweep ? 2 : 0.4;
  if (mood.padSweep) {
    // The garden pad slowly opens and closes, like a breath.
    filter.frequency.setValueAtTime(mood.padCutoff * 0.6, t);
    filter.frequency.linearRampToValueAtTime(mood.padCutoff * 1.8, t + hold * 0.6);
    filter.frequency.linearRampToValueAtTime(mood.padCutoff * 0.7, t + hold * 1.4);
  }
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(mood.padLevel, t + hold * 0.35);
  env.gain.setValueAtTime(mood.padLevel, t + hold * 0.75);
  env.gain.linearRampToValueAtTime(0, t + hold * 1.45);
  filter.connect(env).connect(out);
  for (const n of notes) {
    for (const cents of [-6, 7]) {
      const osc = ctx.createOscillator();
      osc.type = mood.padWave;
      osc.frequency.value = hz(n);
      osc.detune.value = cents;
      const g = ctx.createGain();
      // Low notes a touch louder so the chord sits on a floor; saws quieter.
      g.gain.value = ((n < 52 ? 1 : 0.6) / notes.length) * (mood.padWave === 'sawtooth' ? 0.5 : 1);
      osc.connect(g).connect(filter);
      osc.start(t);
      osc.stop(t + hold * 1.5);
    }
  }
  window.setTimeout(() => env.disconnect(), (hold * 1.6 + 1) * 1000);
}

/** Oom-pah-pah: a plucked bass on one, soft chord plucks on two and three. */
function playWaltz(ctx: AudioContext, out: AudioNode, notes: number[], mood: Mood, t0: number) {
  const beat = 60 / (mood.bpm ?? 90);
  const bars = mood.barsPerChord ?? 2;
  const [root, ...upper] = notes;
  const lv = mood.pluckLevel ?? 0.05;
  for (let bar = 0; bar < bars; bar++) {
    const t = t0 + bar * beat * 3;
    // Swing a little: real players never land exactly together.
    const human = () => (Math.random() - 0.5) * 0.02;
    if (mood.bass && root !== undefined) pluck(ctx, out, bar % 2 ? root + 7 : root, t + human(), lv * 1.3, 0.9, true);
    for (const b of [1, 2]) for (const n of upper) pluck(ctx, out, n, t + b * beat + human(), lv * 0.45, 0.45, false);
  }
}

/** A plucked string: a bright attack that dulls and dies away. */
function pluck(ctx: AudioContext, out: AudioNode, midi: number, t: number, level: number, decay: number, low: boolean) {
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = hz(midi);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(low ? 900 : 3200, t);
  filter.frequency.exponentialRampToValueAtTime(low ? 220 : 700, t + decay);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  osc.connect(filter).connect(g).connect(out);
  osc.start(t);
  osc.stop(t + decay + 0.05);
}

/** The garden's pulse: the chord's notes rising and falling in quiet eighth notes. */
function playArp(ctx: AudioContext, out: AudioNode, notes: number[], mood: Mood, t0: number) {
  const beat = 60 / (mood.bpm ?? 96);
  const steps = 4 * (mood.barsPerChord ?? 2) * 2;
  const up = notes.slice(1).map((n) => n + 12);
  const pattern = [...up, ...up.slice(1, -1).reverse()];
  for (let i = 0; i < steps; i++) {
    // Leave gaps so it breathes rather than ticks.
    if (Math.random() < 0.18) continue;
    const t = t0 + i * (beat / 2);
    const n = pattern[i % pattern.length]!;
    const accent = i % 4 === 0 ? 1 : 0.65;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = hz(n);
    const g = ctx.createGain();
    const lv = (mood.arpLevel ?? 0.04) * accent;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(lv, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + beat * 0.9);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + beat);
  }
}

/** A music-box note: a bright strike that rings away. */
function playMusicBox(ctx: AudioContext, out: AudioNode, midi: number, level: number, delay = 0) {
  partials(ctx, out, midi, level, delay, [
    [1, 1],
    [2, 0.25],
    [3.01, 0.08],
  ], 3.2);
}

/** A glassy bell: inharmonic overtones, a long shimmering tail. */
function playBell(ctx: AudioContext, out: AudioNode, midi: number, level: number, delay = 0) {
  partials(ctx, out, midi, level, delay, [
    [1, 1],
    [2.4, 0.3],
    [3.9, 0.12],
    [5.4, 0.05],
  ], 4.5);
}

function partials(ctx: AudioContext, out: AudioNode, midi: number, level: number, delay: number, set: (readonly [number, number])[], ring: number) {
  const t = ctx.currentTime + 0.03 + delay;
  const f = hz(midi);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(level, t + 0.01);
  env.gain.exponentialRampToValueAtTime(0.0001, t + ring);
  env.connect(out);
  for (const [ratio, gain] of set) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = f * ratio;
    const g = ctx.createGain();
    g.gain.value = gain;
    osc.connect(g).connect(env);
    osc.start(t);
    osc.stop(t + ring + 0.1);
  }
  window.setTimeout(() => env.disconnect(), (delay + ring + 0.5) * 1000);
}
