import { sound } from './soundEngine';

/**
 * Tunes played by the gnome troupes, composed in the browser from a seed:
 * a short tune in a mode, set out in phrases (A A B A) the way folk tunes
 * are, over the troupe's own accompaniment, in the troupe's own voices.
 * The same seed always gives the same tune, so a song in the songbook is
 * always the same song.
 *
 * These stand in until real recordings are added to the songbooks.
 */
export type Genre = 'ballad' | 'jig' | 'choir' | 'lullaby' | 'march';

export interface Song {
  title: string;
  seed: number;
}

interface Style {
  bpm: number;
  /** Beats per bar and steps (notes) per beat of the melody. */
  beatsPerBar: number;
  stepsPerBeat: number;
  /** Scale degrees as semitones from the tonic. */
  mode: number[];
  tonic: number; // MIDI
  /** Chord roots by bar (scale-degree index), one progression per tune. */
  progressions: number[][];
  melody: 'pipe' | 'fiddle' | 'voices' | 'harp' | 'lute';
  accompany: 'strum' | 'drone' | 'pad' | 'arpeggio' | 'oompah';
  drums: 'none' | 'bodhran' | 'march';
  /** How busy the melody is (0..1): chance of a note on each step. */
  density: number;
  level: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10];
const AEOLIAN = [0, 2, 3, 5, 7, 8, 10];

const STYLES: Record<Genre, Style> = {
  // Minstrels: a lute strumming under a recorder-like tune, unhurried.
  ballad: {
    bpm: 84, beatsPerBar: 3, stepsPerBeat: 2, mode: DORIAN, tonic: 62,
    progressions: [[0, 0, 3, 3, 6, 6, 0, 4], [0, 6, 5, 4, 0, 6, 4, 0]],
    melody: 'pipe', accompany: 'strum', drums: 'none', density: 0.7, level: 0.9,
  },
  // Fiddlers: a quick jig in six-eight, fiddle and a frame drum.
  jig: {
    bpm: 118, beatsPerBar: 2, stepsPerBeat: 3, mode: MIXOLYDIAN, tonic: 62,
    progressions: [[0, 0, 6, 6, 0, 0, 4, 0], [0, 3, 0, 4, 0, 3, 4, 0]],
    melody: 'fiddle', accompany: 'oompah', drums: 'bodhran', density: 0.92, level: 0.85,
  },
  // Gnome choir: slow, warm "ooh" chords and a sung line.
  choir: {
    bpm: 60, beatsPerBar: 4, stepsPerBeat: 1, mode: AEOLIAN, tonic: 57,
    progressions: [[0, 5, 2, 6, 0, 3, 4, 0], [0, 3, 5, 4, 0, 6, 4, 0]],
    melody: 'voices', accompany: 'pad', drums: 'none', density: 0.8, level: 0.8,
  },
  // Harpist: a gentle lullaby, rippling arpeggios.
  lullaby: {
    bpm: 66, beatsPerBar: 3, stepsPerBeat: 1, mode: MAJOR, tonic: 65,
    progressions: [[0, 3, 0, 4, 0, 3, 4, 0], [0, 5, 3, 4, 0, 5, 4, 0]],
    melody: 'harp', accompany: 'arpeggio', drums: 'none', density: 0.75, level: 0.85,
  },
  // Pipes and drums: a festival march over a drone.
  march: {
    bpm: 108, beatsPerBar: 4, stepsPerBeat: 2, mode: MIXOLYDIAN, tonic: 69,
    progressions: [[0, 0, 6, 0, 0, 3, 4, 0], [0, 4, 0, 6, 0, 4, 6, 0]],
    melody: 'pipe', accompany: 'drone', drums: 'march', density: 0.85, level: 0.75,
  },
};

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

interface Note {
  step: number;
  /** Scale index (can go past one octave). */
  degree: number;
  steps: number;
}

/** A tune: four-bar phrases A, A', B, A over eight-bar progressions. */
function compose(style: Style, seed: number) {
  const r = rng(seed);
  const prog = style.progressions[Math.floor(r() * style.progressions.length)]!;
  const stepsPerBar = style.beatsPerBar * style.stepsPerBeat;
  const phrase = (bars: number, start: number, end: number): Note[] => {
    const notes: Note[] = [];
    let degree = start;
    for (let s = 0; s < bars * stepsPerBar; s++) {
      const onBeat = s % style.stepsPerBeat === 0;
      if (!onBeat && r() > style.density) continue;
      // Mostly steps, some leaps; drift toward the target near the end.
      const left = bars * stepsPerBar - s;
      if (left < stepsPerBar) degree += Math.sign(end - degree);
      else degree += [-2, -1, -1, 0, 1, 1, 2, 3, -3][Math.floor(r() * 9)]!;
      degree = Math.max(-2, Math.min(9, degree));
      notes.push({ step: s, degree, steps: 1 });
    }
    // Hold the last note.
    const last = notes[notes.length - 1];
    if (last) last.steps = Math.max(1, bars * stepsPerBar - last.step);
    for (let i = 0; i < notes.length - 1; i++) notes[i]!.steps = notes[i + 1]!.step - notes[i]!.step;
    return notes;
  };
  const a = phrase(4, 4, 2);
  const a2 = phrase(4, 4, 0);
  const b = phrase(4, 7, 4);
  const sections = [a, a2, b, a2];
  return { prog, sections, stepsPerBar };
}

export interface Performance {
  /** Beat position now (fractional): for gnomes to move in time. */
  beat(): number;
  readonly bpm: number;
  /** Seconds until it ends (0 once finished). */
  remaining(): number;
  stop(): void;
  onEnd: (() => void) | null;
}

/** Play a troupe's song now; returns a handle to follow and stop it. */
export function perform(genre: Genre, song: Song, options: { at?: { x: number; y: number; z: number } } = {}): Performance | null {
  const ctx = sound.context;
  const bus = ctx ? sound.performanceOut(options.at) : null;
  if (!ctx || !bus) return null;
  const style = STYLES[genre];
  const tune = compose(style, song.seed);
  const beatLen = 60 / style.bpm;
  const stepLen = beatLen / style.stepsPerBeat;
  const barLen = beatLen * style.beatsPerBar;
  const t0 = ctx.currentTime + 0.25;
  // Twice through the tune, then a final chord.
  const rounds = 2;
  const bars = tune.sections.length * 4;
  const total = rounds * bars * barLen + barLen * 2;

  const out = ctx.createGain();
  out.gain.value = style.level;
  const dry = ctx.createGain();
  dry.gain.value = 0.7;
  out.connect(dry).connect(bus.dry);
  out.connect(bus.wet);
  const nodes: AudioScheduledSourceNode[] = [];
  const keep = (n: AudioScheduledSourceNode) => {
    nodes.push(n);
    return n;
  };

  const midiOf = (degree: number, base = style.tonic) => {
    const m = style.mode;
    const oct = Math.floor(degree / m.length);
    const idx = ((degree % m.length) + m.length) % m.length;
    return base + oct * 12 + m[idx]!;
  };
  const chordOf = (rootDegree: number) => [0, 2, 4].map((k) => midiOf(rootDegree + k, style.tonic - 12));

  for (let round = 0; round < rounds; round++) {
    tune.sections.forEach((notes, si) => {
      const secStart = t0 + (round * bars + si * 4) * barLen;
      for (const n of notes) {
        const t = secStart + n.step * stepLen;
        melodyNote(ctx, out, style.melody, hz(midiOf(n.degree)), t, n.steps * stepLen, keep);
      }
      for (let bar = 0; bar < 4; bar++) {
        const root = tune.prog[(si % 2) * 4 + bar]!;
        const tb = secStart + bar * barLen;
        accompany(ctx, out, style, chordOf(root), tb, beatLen, keep);
        drums(ctx, out, style, tb, beatLen, keep);
      }
    });
  }
  // A last held chord to finish.
  const tEnd = t0 + rounds * bars * barLen;
  for (const m of chordOf(0)) melodyNote(ctx, out, style.melody === 'harp' || style.melody === 'lute' ? 'harp' : 'voices', hz(m + 12), tEnd, barLen * 1.6, keep);

  let ended = false;
  const perf: Performance = {
    bpm: style.bpm,
    onEnd: null,
    beat: () => Math.max(0, (ctx.currentTime - t0) / beatLen),
    remaining: () => (ended ? 0 : Math.max(0, t0 + total - ctx.currentTime)),
    stop() {
      if (ended) return;
      ended = true;
      window.clearTimeout(endTimer);
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
      window.setTimeout(() => {
        for (const n of nodes) {
          try {
            n.stop();
          } catch {
            // never started or already stopped
          }
        }
        out.disconnect();
      }, 1500);
      perf.onEnd?.();
    },
  };
  const endTimer = window.setTimeout(() => perf.stop(), (total + 0.5) * 1000);
  return perf;
}

// ---- Voices

type Keep = (n: AudioScheduledSourceNode) => AudioScheduledSourceNode;

function env(ctx: AudioContext, out: AudioNode, t: number, attack: number, peak: number, hold: number, release: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  g.connect(out);
  return g;
}

function osc(ctx: AudioContext, type: OscillatorType, f: number, t: number, end: number, into: AudioNode, keep: Keep, detune = 0) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  o.detune.value = detune;
  o.connect(into);
  o.start(t);
  o.stop(end);
  keep(o);
  return o;
}

function vibrato(ctx: AudioContext, target: OscillatorNode, t: number, end: number, depth: number, rate: number, keep: Keep) {
  const lfo = ctx.createOscillator();
  lfo.frequency.value = rate;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(depth, t + 0.25);
  lfo.connect(g).connect(target.detune);
  lfo.start(t);
  lfo.stop(end);
  keep(lfo);
}

function melodyNote(ctx: AudioContext, out: AudioNode, voice: Style['melody'], f: number, t: number, len: number, keep: Keep) {
  const end = t + len + 0.6;
  switch (voice) {
    case 'pipe': {
      // A breathy recorder / tin whistle: sine plus a little triangle, soft vibrato.
      const g = env(ctx, out, t, 0.03, 0.07, Math.max(0.02, len - 0.08), 0.12);
      const o = osc(ctx, 'sine', f, t, end, g, keep);
      osc(ctx, 'triangle', f * 2, t, end, gainNode(ctx, g, 0.15), keep);
      vibrato(ctx, o, t, end, 14, 5.5, keep);
      break;
    }
    case 'fiddle': {
      // Bowed string: a filtered saw with a bowing swell and vibrato.
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      lp.Q.value = 1.2;
      const g = env(ctx, out, t, 0.04, 0.05, Math.max(0.02, len - 0.06), 0.09);
      lp.connect(g);
      const o = osc(ctx, 'sawtooth', f, t, end, lp, keep);
      vibrato(ctx, o, t, end, 18, 6, keep);
      break;
    }
    case 'voices': {
      // Gnomes singing "ooh": two detuned saws through a vowel filter.
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 520;
      bp.Q.value = 2.5;
      const bp2 = ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.frequency.value = 950;
      bp2.Q.value = 4;
      const g = env(ctx, out, t, 0.18, 0.14, Math.max(0.05, len - 0.2), 0.4);
      bp.connect(g);
      bp2.connect(gainNode(ctx, g, 0.5));
      for (const d of [-8, 9]) {
        const o = osc(ctx, 'sawtooth', f, t, end + 0.4, bp, keep, d);
        o.connect(bp2);
        vibrato(ctx, o, t, end + 0.4, 12, 4.8, keep);
      }
      break;
    }
    case 'harp':
    case 'lute': {
      pluckVoice(ctx, out, f, t, voice === 'harp' ? 2.4 : 1.2, voice === 'harp' ? 0.07 : 0.06, keep);
      break;
    }
  }
}

function gainNode(ctx: AudioContext, into: AudioNode, v: number) {
  const g = ctx.createGain();
  g.gain.value = v;
  g.connect(into);
  return g;
}

function pluckVoice(ctx: AudioContext, out: AudioNode, f: number, t: number, decay: number, level: number, keep: Keep) {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(6000, f * 8), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(200, f * 1.5), t + decay);
  const g = env(ctx, out, t, 0.004, level, 0, decay);
  lp.connect(g);
  osc(ctx, 'triangle', f, t, t + decay + 0.1, lp, keep);
  osc(ctx, 'sine', f * 2, t, t + decay * 0.5, gainNode(ctx, lp, 0.3), keep);
}

function accompany(ctx: AudioContext, out: AudioNode, style: Style, chord: number[], tb: number, beat: number, keep: Keep) {
  const bar = beat * style.beatsPerBar;
  switch (style.accompany) {
    case 'strum':
      for (let b = 0; b < style.beatsPerBar; b++) {
        chord.forEach((m, i) => pluckVoice(ctx, out, hz(m + 12), tb + b * beat + i * 0.025, 0.9, b === 0 ? 0.035 : 0.022, keep));
      }
      break;
    case 'oompah':
      for (let b = 0; b < style.beatsPerBar; b++) {
        pluckVoice(ctx, out, hz(chord[0]! - (b % 2 ? -7 : 0)), tb + b * beat, 0.5, 0.05, keep);
        chord.forEach((m) => pluckVoice(ctx, out, hz(m + 12), tb + b * beat + beat / 2, 0.3, 0.018, keep));
      }
      break;
    case 'pad': {
      const g = env(ctx, out, tb, bar * 0.3, 0.035, bar * 0.5, bar * 0.6);
      const bp = ctx.createBiquadFilter();
      bp.type = 'lowpass';
      bp.frequency.value = 900;
      bp.connect(g);
      for (const m of chord) for (const d of [-7, 6]) osc(ctx, 'sawtooth', hz(m + 12), tb, tb + bar * 1.5, bp, keep, d);
      break;
    }
    case 'arpeggio': {
      const steps = style.beatsPerBar * 2;
      const notes = [...chord, chord[0]! + 12, chord[1]! + 12];
      for (let i = 0; i < steps; i++) pluckVoice(ctx, out, hz(notes[i % notes.length]! + 12), tb + (i * beat) / 2, 1.8, 0.03, keep);
      break;
    }
    case 'drone': {
      const g = env(ctx, out, tb, 0.05, 0.03, bar - 0.05, 0.1);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 700;
      lp.connect(g);
      osc(ctx, 'sawtooth', hz(style.tonic - 24), tb, tb + bar + 0.2, lp, keep);
      osc(ctx, 'sawtooth', hz(style.tonic - 17), tb, tb + bar + 0.2, lp, keep);
      break;
    }
  }
}

function drums(ctx: AudioContext, out: AudioNode, style: Style, tb: number, beat: number, keep: Keep) {
  if (style.drums === 'none') return;
  for (let b = 0; b < style.beatsPerBar; b++) {
    const t = tb + b * beat;
    if (style.drums === 'bodhran') {
      thump(ctx, out, t, b === 0 ? 0.22 : 0.12, 90, keep);
      thump(ctx, out, t + beat * (2 / 3), 0.07, 130, keep);
    } else {
      thump(ctx, out, t, b % 2 === 0 ? 0.25 : 0.1, 70, keep);
      snare(ctx, out, t + beat / 2, 0.05, keep);
      if (b === style.beatsPerBar - 1) snare(ctx, out, t + beat * 0.75, 0.04, keep);
    }
  }
}

function thump(ctx: AudioContext, out: AudioNode, t: number, level: number, f: number, keep: Keep) {
  const g = env(ctx, out, t, 0.003, level, 0, 0.25);
  const o = osc(ctx, 'sine', f * 1.8, t, t + 0.3, g, keep);
  o.frequency.setValueAtTime(f * 1.8, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
}

let snareNoise: AudioBuffer | null = null;
function snare(ctx: AudioContext, out: AudioNode, t: number, level: number, keep: Keep) {
  if (!snareNoise) {
    snareNoise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
    const d = snareNoise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = snareNoise;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1800;
  const g = env(ctx, out, t, 0.002, level, 0, 0.12);
  src.connect(hp).connect(g);
  src.start(t);
  src.stop(t + 0.2);
  keep(src);
}
