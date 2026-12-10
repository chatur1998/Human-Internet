/**
 * The game's sound: one Web Audio graph shared by every scene.
 *
 *   master ─┬─ music    (soft generative music, through a reverb)
 *           ├─ ambience (beds, loops)
 *           └─ effects  (footsteps, books, chimes)
 *
 * Sounds live in public/audio as .ogg and .m4a (built by
 * scripts/build-audio.mjs); the browser gets whichever it can decode.
 * Browsers only allow audio after a click or key press, so the context
 * starts on the first one. Loops cross-fade into themselves, so a bed
 * never clicks or pauses at its seam. Each channel has its own volume and
 * the music can be switched off; the settings are remembered.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayOptions {
  volume?: number;
  /** Playback rate (pitch). */
  rate?: number;
  /** Random ± spread added to rate, so repeats don't sound mechanical. */
  rateJitter?: number;
  /** Random ± spread on volume (fraction). */
  volumeJitter?: number;
  /** Place the sound in the world; omitted = heard everywhere at full level. */
  at?: Vec3;
  delay?: number;
}

export interface LoopOptions {
  volume?: number;
  at?: Vec3;
  /** Distance (m) at which a positional loop starts to fall off. */
  near?: number;
  /** Distance (m) beyond which it is silent. */
  far?: number;
  /** Seconds of overlap when the loop wraps. */
  crossfade?: number;
  /** Fade-in time (s). */
  fadeIn?: number;
}

export interface LoopHandle {
  setVolume(volume: number, seconds?: number): void;
  stop(fadeSeconds?: number): void;
}

export interface SoundSettings {
  muted: boolean;
  master: number;
  music: number;
  musicOn: boolean;
  ambience: number;
  effects: number;
}

export type Channel = 'music' | 'ambience' | 'effects';

const SETTINGS_KEY = 'human-internet:sound-settings';
const DEFAULTS: SoundSettings = { muted: false, master: 0.8, music: 0.5, musicOn: true, ambience: 0.7, effects: 0.6 };

function loadSettings(): SoundSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<SoundSettings>) };
  } catch {
    // Unreadable or private mode: defaults.
  }
  return { ...DEFAULTS };
}
const BASE = `${import.meta.env.BASE_URL}audio/`;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambience: GainNode | null = null;
  private effects: GainNode | null = null;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private ext: 'ogg' | 'm4a' = 'ogg';
  private music: GainNode | null = null;
  /** Live performances (the gnome troupes): the Music volume, but not the background-music switch. */
  private perform: GainNode | null = null;
  private performReverb: ConvolverNode | null = null;
  private reverbIn: GainNode | null = null;
  private settingsNow: SoundSettings = { ...DEFAULTS };
  private listeners = new Set<(settings: SoundSettings) => void>();
  private readyCallbacks: ((ctx: AudioContext) => void)[] = [];
  private liveLoops = new Map<number, string>();
  private loopIds = 0;
  /** Loops asked for before the context could start; they begin on unlock. */
  private waiting: (() => void)[] = [];

  constructor() {
    if (typeof window === 'undefined') return;
    this.settingsNow = loadSettings();
    const probe = document.createElement('audio');
    this.ext = probe.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'm4a';
    const unlock = () => {
      this.start();
      if (this.ctx?.state === 'running') {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
      }
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  private get muted() {
    return this.settingsNow.muted;
  }

  get isMuted() {
    return this.settingsNow.muted;
  }

  get settings(): SoundSettings {
    return { ...this.settingsNow };
  }

  /** Change any of the settings (volumes 0..1); they are applied and remembered. */
  update(patch: Partial<SoundSettings>) {
    this.settingsNow = { ...this.settingsNow, ...patch };
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settingsNow));
    } catch {
      // Private mode: the choice just isn't remembered.
    }
    this.applyLevels(0.08);
    for (const fn of this.listeners) fn(this.settings);
  }

  onChange(fn: (settings: SoundSettings) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Names of the loops playing now (for checks and debugging). */
  get playingLoops(): string[] {
    return [...this.liveLoops.values()];
  }

  /** Run once audio is allowed and running (at once if it already is). */
  whenReady(fn: (ctx: AudioContext) => void) {
    if (this.ctx) fn(this.ctx);
    else this.readyCallbacks.push(fn);
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  /**
   * Where a live performance connects: dry and wet (reverb) inputs, placed
   * in the room when `at` is given so it comes from the stage.
   */
  performanceOut(at?: Vec3): { dry: AudioNode; wet: AudioNode } | null {
    const ctx = this.ctx;
    if (!ctx || !this.perform) return null;
    let into: AudioNode = this.perform;
    if (at) {
      const p = this.panner(at, 6, 40);
      p.connect(this.perform);
      into = p;
    }
    if (!this.performReverb) {
      this.performReverb = ctx.createConvolver();
      this.performReverb.buffer = hallImpulse(ctx, 2.2);
      const wetLevel = ctx.createGain();
      wetLevel.gain.value = 0.35;
      this.performReverb.connect(wetLevel).connect(this.perform);
    }
    return { dry: into, wet: this.performReverb };
  }

  /** Where music voices connect: dry to the music bus, wet to the reverb. */
  musicOut(): { dry: AudioNode; wet: AudioNode } | null {
    return this.music && this.reverbIn ? { dry: this.music, wet: this.reverbIn } : null;
  }

  private applyLevels(seconds: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.music || !this.ambience || !this.effects) return;
    const s = this.settingsNow;
    const t = ctx.currentTime;
    // Perceived loudness is roughly logarithmic: square the slider value.
    const curve = (v: number) => Math.max(0, Math.min(1, v)) ** 2;
    this.master.gain.setTargetAtTime(s.muted ? 0 : curve(s.master) * 2, t, seconds);
    this.music.gain.setTargetAtTime(s.musicOn ? curve(s.music) : 0, t, seconds * 4);
    this.perform?.gain.setTargetAtTime(Math.max(0.15, curve(s.music)) * 1.6, t, seconds);
    this.ambience.gain.setTargetAtTime(curve(s.ambience) * 1.6, t, seconds);
    this.effects.gain.setTargetAtTime(curve(s.effects) * 1.8, t, seconds);
  }

  get ready() {
    return this.ctx?.state === 'running';
  }

  setMuted(muted: boolean) {
    this.update({ muted });
  }

  toggleMuted() {
    this.setMuted(!this.muted);
  }

  private start() {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      // A gentle limiter so stacked sounds never clip.
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 6;
      limiter.ratio.value = 8;
      this.master.connect(limiter).connect(this.ctx.destination);
      this.ambience = this.ctx.createGain();
      this.ambience.connect(this.master);
      this.effects = this.ctx.createGain();
      this.effects.connect(this.master);
      this.music = this.ctx.createGain();
      this.music.gain.value = 0;
      this.music.connect(this.master);
      this.perform = this.ctx.createGain();
      this.perform.connect(this.master);
      // A long, soft hall reverb for the music, made from decaying noise.
      const reverb = this.ctx.createConvolver();
      reverb.buffer = hallImpulse(this.ctx, 4.5);
      this.reverbIn = this.ctx.createGain();
      this.reverbIn.connect(reverb).connect(this.music);
      this.applyLevels(0.3);
      const ready = this.readyCallbacks;
      this.readyCallbacks = [];
      for (const fn of ready) fn(this.ctx);
    }
    if (this.ctx.state !== 'running') void this.ctx.resume();
    if (this.ctx.state === 'running' || this.ctx.state === 'suspended') {
      const queued = this.waiting;
      this.waiting = [];
      for (const go of queued) go();
    }
  }

  /** Fetch and decode a sound once; later calls share the same promise. */
  load(name: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(name);
    if (!p) {
      p = fetch(`${BASE}${name}.${this.ext}`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))))
        .then((data) => {
          // Decoding needs a context; an offline one works before the user has clicked.
          const ctx = this.ctx ?? new OfflineAudioContext(1, 1, 44100);
          return ctx.decodeAudioData(data);
        })
        .catch(() => null);
      this.buffers.set(name, p);
    }
    return p;
  }

  preload(names: readonly string[]) {
    for (const n of names) void this.load(n);
  }

  /** Where the ears are: the camera, facing the way it looks. */
  setListener(position: Vec3, forward: Vec3) {
    const ctx = this.ctx;
    if (!ctx) return;
    const l = ctx.listener;
    const t = ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(position.x, t, 0.03);
      l.positionY.setTargetAtTime(position.y, t, 0.03);
      l.positionZ.setTargetAtTime(position.z, t, 0.03);
      l.forwardX.setTargetAtTime(forward.x, t, 0.03);
      l.forwardY.setTargetAtTime(forward.y, t, 0.03);
      l.forwardZ.setTargetAtTime(forward.z, t, 0.03);
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      l.setPosition(position.x, position.y, position.z);
      l.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }

  private panner(at: Vec3, near: number, far: number): PannerNode {
    const ctx = this.ctx!;
    const p = ctx.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'linear';
    p.refDistance = near;
    p.maxDistance = far;
    p.rolloffFactor = 1;
    if (p.positionX) {
      p.positionX.value = at.x;
      p.positionY.value = at.y;
      p.positionZ.value = at.z;
    } else {
      p.setPosition(at.x, at.y, at.z);
    }
    return p;
  }

  /** A one-shot. Pass several names to pick one at random. */
  play(names: string | readonly string[], options: PlayOptions = {}) {
    if (!this.ctx || this.muted) return;
    const list = typeof names === 'string' ? [names] : names;
    const name = list[Math.floor(Math.random() * list.length)]!;
    void this.load(name).then((buffer) => {
      const ctx = this.ctx;
      if (!buffer || !ctx || !this.effects) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = (options.rate ?? 1) + (Math.random() * 2 - 1) * (options.rateJitter ?? 0);
      const gain = ctx.createGain();
      gain.gain.value = (options.volume ?? 1) * (1 + (Math.random() * 2 - 1) * (options.volumeJitter ?? 0));
      src.connect(gain);
      if (options.at) gain.connect(this.panner(options.at, 2, 40)).connect(this.effects);
      else gain.connect(this.effects);
      src.start(ctx.currentTime + (options.delay ?? 0));
    });
  }

  /**
   * A looping bed. Returns at once; the loop starts when its sound has loaded
   * (and, before the first click, when audio is allowed).
   */
  loop(name: string, options: LoopOptions = {}): LoopHandle {
    let volume = options.volume ?? 1;
    let stopped = false;
    let out: GainNode | null = null;
    let timer = 0;
    const live: AudioBufferSourceNode[] = [];
    const xfade = options.crossfade ?? 2;
    const id = ++this.loopIds;

    const begin = async () => {
      const buffer = await this.load(name);
      const ctx = this.ctx;
      if (stopped || !buffer || !ctx || !this.ambience) return;
      this.liveLoops.set(id, name);
      out = ctx.createGain();
      out.gain.value = 0;
      out.gain.setTargetAtTime(volume, ctx.currentTime, (options.fadeIn ?? 1.5) / 3);
      if (options.at) out.connect(this.panner(options.at, options.near ?? 3, options.far ?? 30)).connect(this.ambience);
      else out.connect(this.ambience);
      const fade = Math.min(xfade, buffer.duration / 3);
      // Each pass fades in over `fade`, plays, and fades out while the next fades in.
      const schedule = (when: number, offset: number) => {
        if (stopped || !out) return;
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const g = ctx.createGain();
        const length = buffer.duration - offset;
        g.gain.setValueAtTime(offset > 0 ? 1 : 0, when);
        if (offset === 0) g.gain.linearRampToValueAtTime(1, when + fade);
        g.gain.setValueAtTime(1, when + length - fade);
        g.gain.linearRampToValueAtTime(0, when + length);
        src.connect(g).connect(out);
        src.start(when, offset);
        src.stop(when + length + 0.05);
        live.push(src);
        src.onended = () => live.splice(live.indexOf(src), 1);
        const next = when + length - fade;
        timer = window.setTimeout(() => schedule(next, 0), Math.max(0, (next - ctx.currentTime - 1) * 1000));
      };
      // Start somewhere in the middle so two places don't sound identical on arrival.
      schedule(ctx.currentTime + 0.05, Math.random() * Math.max(0, buffer.duration - fade * 3));
    };

    if (this.ctx) void begin();
    else this.waiting.push(() => void begin());

    return {
      setVolume: (v, seconds = 1) => {
        volume = v;
        if (out && this.ctx) out.gain.setTargetAtTime(v, this.ctx.currentTime, Math.max(0.01, seconds / 3));
      },
      stop: (fadeSeconds = 0.8) => {
        stopped = true;
        this.liveLoops.delete(id);
        window.clearTimeout(timer);
        const ctx = this.ctx;
        if (!out || !ctx) return;
        const g = out;
        g.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.01, fadeSeconds / 3));
        window.setTimeout(() => {
          for (const s of [...live]) {
            try {
              s.stop();
            } catch {
              // already stopped
            }
          }
          g.disconnect();
        }, fadeSeconds * 1000 + 200);
      },
    };
  }

  /**
   * Running water made on the spot (no recording): a soft bed of filtered
   * noise that swells and settles, with many tiny rising "bloops" (the
   * sound of drops and bubbles) on top. 'fountain' splashes busily;
   * 'well' is a quiet trickle and the odd drip.
   */
  water(options: { at: Vec3; kind: 'fountain' | 'well'; volume?: number }): LoopHandle {
    let stopped = false;
    let out: GainNode | null = null;
    let timer = 0;
    let swell = 0;
    const id = ++this.loopIds;
    const fountain = options.kind === 'fountain';
    const begin = (ctx: AudioContext) => {
      if (stopped || !this.ambience) return;
      this.liveLoops.set(id, `water-${options.kind}`);
      out = ctx.createGain();
      out.gain.value = 0;
      out.gain.setTargetAtTime(options.volume ?? 1, ctx.currentTime, 0.8);
      out.connect(this.panner(options.at, fountain ? 3 : 1.5, fountain ? 26 : 14)).connect(this.ambience);
      // Bed: looping noise through a band-pass, its level gently wandering.
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer(ctx);
      noise.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = fountain ? 1400 : 700;
      band.Q.value = fountain ? 0.5 : 1.2;
      const bed = ctx.createGain();
      bed.gain.value = fountain ? 0.22 : 0.05;
      noise.connect(band).connect(bed).connect(out);
      noise.start();
      const tick = () => {
        if (stopped || !out) return;
        const t = ctx.currentTime;
        // Wander the bed's level and colour a little.
        swell += 0.25;
        bed.gain.setTargetAtTime((fountain ? 0.2 : 0.045) * (1 + 0.25 * Math.sin(swell) + 0.15 * Math.sin(swell * 2.7)), t, 0.3);
        band.frequency.setTargetAtTime((fountain ? 1400 : 700) * (1 + 0.15 * Math.sin(swell * 1.3)), t, 0.4);
        // Bloops for the next 100 ms.
        const n = fountain ? 3 + Math.floor(Math.random() * 3) : Math.random() < 0.12 ? 1 : 0;
        for (let i = 0; i < n; i++) bloop(ctx, out, t + Math.random() * 0.1, fountain);
        timer = window.setTimeout(tick, 100);
      };
      tick();
      const stopNoise = () => {
        try {
          noise.stop();
        } catch {
          // already stopped
        }
      };
      cleanup = stopNoise;
    };
    let cleanup: (() => void) | null = null;
    this.whenReady(begin);
    return {
      setVolume: (v, seconds = 1) => {
        if (out && this.ctx) out.gain.setTargetAtTime(v, this.ctx.currentTime, Math.max(0.01, seconds / 3));
      },
      stop: (fadeSeconds = 0.8) => {
        stopped = true;
        this.liveLoops.delete(id);
        window.clearTimeout(timer);
        const ctx = this.ctx;
        if (!out || !ctx) return;
        const g = out;
        g.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.01, fadeSeconds / 3));
        window.setTimeout(() => {
          cleanup?.();
          g.disconnect();
        }, fadeSeconds * 1000 + 200);
      },
    };
  }

  /**
   * A small magical chime, made from bell-like partials rather than a file:
   * a rising arpeggio (`rise`) or a single soft bell.
   */
  chime(options: { notes?: readonly number[]; volume?: number; at?: Vec3; spacing?: number } = {}) {
    const ctx = this.ctx;
    if (!ctx || !this.effects || this.muted) return;
    const notes = options.notes ?? [1318.5, 1568, 1975.5, 2637];
    const spacing = options.spacing ?? 0.09;
    const out = ctx.createGain();
    out.gain.value = (options.volume ?? 0.25) / Math.sqrt(notes.length);
    if (options.at) out.connect(this.panner(options.at, 2, 20)).connect(this.effects);
    else out.connect(this.effects);
    const t0 = ctx.currentTime + 0.02;
    notes.forEach((f, i) => {
      const t = t0 + i * spacing;
      // Bell partials: inharmonic overtones that die away faster than the fundamental.
      for (const [ratio, level, decay] of [
        [1, 1, 1.6],
        [2.76, 0.35, 0.6],
        [5.4, 0.15, 0.3],
      ] as const) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f * ratio;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(level, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
        osc.connect(g).connect(out);
        osc.start(t);
        osc.stop(t + decay + 0.05);
      }
    });
    window.setTimeout(() => out.disconnect(), (notes.length * spacing + 2) * 1000);
  }
}

/** The one sound engine for the whole app. */
export const sound = new SoundEngine();

/** A stereo impulse response: decaying noise, darker as it fades. */
function hallImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // One-pole low-pass whose cutoff falls over time: the tail goes dark.
      const k = 0.5 - 0.42 * t;
      low += (Math.random() * 2 - 1 - low) * k;
      data[i] = low * (1 - t) ** 2.4;
    }
  }
  return buffer;
}

let sharedNoise: AudioBuffer | null = null;
/** Two seconds of white noise, made once and shared. */
function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (sharedNoise && sharedNoise.sampleRate === ctx.sampleRate) return sharedNoise;
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  sharedNoise = b;
  return b;
}

/** One water drop or bubble: a short sine whose pitch rises as it fades. */
function bloop(ctx: AudioContext, out: AudioNode, t: number, busy: boolean) {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  const f0 = busy ? 500 + Math.random() * 1400 : 700 + Math.random() * 900;
  const len = busy ? 0.03 + Math.random() * 0.04 : 0.05 + Math.random() * 0.06;
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(f0 * (1.6 + Math.random()), t + len);
  const g = ctx.createGain();
  const level = (busy ? 0.05 : 0.07) * (0.4 + Math.random() * 0.6);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + len + 0.02);
}
