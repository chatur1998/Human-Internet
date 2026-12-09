import type { HexColor, SkyKeyframe } from '@/types/world';

export type { SkyKeyframe };

/**
 * Time-of-day lighting. A world supplies keyframes (hour → look); this module
 * interpolates them for any time, wrapping around midnight. Pure maths, no
 * Babylon, so it's unit-tested.
 */

export interface SkyState extends Omit<SkyKeyframe, 'hour'> {
  hour: number;
  /** Unit vector pointing from the ground toward the sun (or moon at night). */
  lightFrom: [x: number, y: number, z: number];
  /** Unit vector toward the sun itself (may be below the horizon). */
  sunFrom: [x: number, y: number, z: number];
  /** True while the moon is the light source. */
  isNight: boolean;
}

function hexToRgb(hex: HexColor): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: [number, number, number]): HexColor {
  const c = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function mixHex(a: HexColor, b: HexColor, t: number): HexColor {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Ease so colours linger near each keyframe instead of sliding linearly. */
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Sun position for an hour: rises in the east at 6, highest (south) at 13, sets west at 20. */
export function sunDirection(hour: number): [number, number, number] {
  const dayT = (hour - 6) / 14; // 0 at sunrise, 1 at sunset
  const angle = dayT * Math.PI; // 0..π across the sky
  const maxElevation = (62 * Math.PI) / 180;
  const elevation = Math.sin(angle) * maxElevation;
  // Azimuth swings from east (+x) through south (−z) to west (−x).
  const x = Math.cos(angle);
  const z = -Math.sin(angle) * 0.55;
  const horizontal = Math.hypot(x, z) || 1;
  const cosE = Math.cos(elevation);
  return [(x / horizontal) * cosE, Math.sin(elevation), (z / horizontal) * cosE];
}

/** A fixed, flattering moon: high in the south-east. */
const MOON_FROM: [number, number, number] = (() => {
  const v: [number, number, number] = [0.45, 0.75, -0.48];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
})();

export function skyAt(keyframes: readonly SkyKeyframe[], hour: number): SkyState {
  if (keyframes.length === 0) throw new Error('dayCycle needs at least one keyframe');
  const h = ((hour % 24) + 24) % 24;
  const sorted = [...keyframes].sort((a, b) => a.hour - b.hour);

  // Find the keyframes either side of h, wrapping past midnight.
  let next = sorted.findIndex((k) => k.hour > h);
  if (next === -1) next = 0;
  const prev = (next - 1 + sorted.length) % sorted.length;
  const a = sorted[prev]!;
  const b = sorted[next]!;
  const span = (b.hour - a.hour + 24) % 24 || 24;
  const t = smooth((((h - a.hour + 24) % 24) / span) % 1);

  const sunFrom = sunDirection(h);
  // Switch the light to the moon once the sun is properly down.
  const isNight = sunFrom[1] < -0.02;
  const lightFrom = isNight ? MOON_FROM : sunFrom[1] < 0.06 ? normalise([sunFrom[0], 0.06, sunFrom[2]]) : sunFrom;

  return {
    hour: h,
    skyTop: mixHex(a.skyTop, b.skyTop, t),
    skyHorizon: mixHex(a.skyHorizon, b.skyHorizon, t),
    fogColor: mixHex(a.fogColor, b.fogColor, t),
    fogDensity: lerp(a.fogDensity, b.fogDensity, t),
    lightColor: mixHex(a.lightColor, b.lightColor, t),
    lightIntensity: lerp(a.lightIntensity, b.lightIntensity, t),
    ambientColor: mixHex(a.ambientColor, b.ambientColor, t),
    ambientIntensity: lerp(a.ambientIntensity, b.ambientIntensity, t),
    lampGlow: lerp(a.lampGlow, b.lampGlow, t),
    stars: lerp(a.stars, b.stars, t),
    lightFrom,
    sunFrom,
    isNight,
  };
}

function normalise(v: [number, number, number]): [number, number, number] {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * Hour to render. `?hour=19.5` in the page URL overrides the clock (for
 * previews and screenshots); otherwise the visitor's local time.
 */
export function currentHour(now: Date = new Date(), search: string = globalThis.location?.search ?? ''): number {
  const param = new URLSearchParams(search).get('hour');
  if (param !== null) {
    const value = Number(param);
    if (Number.isFinite(value)) return ((value % 24) + 24) % 24;
  }
  return now.getHours() + now.getMinutes() / 60;
}
