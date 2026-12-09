import { describe, expect, it } from 'vitest';
import { type SkyKeyframe, currentHour, mixHex, skyAt, sunDirection } from './dayCycle';

const k = (hour: number, color: `#${string}`, lampGlow: number): SkyKeyframe => ({
  hour,
  skyTop: color,
  skyHorizon: color,
  fogColor: color,
  fogDensity: hour / 1000,
  lightColor: color,
  lightIntensity: 1,
  ambientColor: color,
  ambientIntensity: 0.5,
  lampGlow,
  stars: lampGlow,
});

const frames = [k(6, '#000000', 1), k(12, '#ffffff', 0), k(20, '#808080', 1)];

describe('day cycle', () => {
  it('returns keyframes exactly at their hour', () => {
    expect(skyAt(frames, 12).skyTop).toBe('#ffffff');
    expect(skyAt(frames, 6).lampGlow).toBe(1);
  });

  it('interpolates between keyframes', () => {
    const s = skyAt(frames, 9);
    expect(s.skyTop).toBe('#808080');
    expect(s.lampGlow).toBeCloseTo(0.5);
  });

  it('wraps across midnight', () => {
    // 20:00 → 06:00 spans 10 h; 01:00 is halfway.
    const s = skyAt(frames, 1);
    expect(s.skyTop).toBe(mixHex('#808080', '#000000', 0.5));
    expect(skyAt(frames, 25).hour).toBe(1);
  });

  it('puts the sun east in the morning, high at midday, west in the evening, below at night', () => {
    expect(sunDirection(7)[0]).toBeGreaterThan(0.5);
    expect(sunDirection(13)[1]).toBeGreaterThan(0.8);
    expect(sunDirection(19)[0]).toBeLessThan(-0.5);
    expect(sunDirection(23)[1]).toBeLessThan(0);
    for (const h of [0, 7, 13, 19]) expect(Math.hypot(...sunDirection(h))).toBeCloseTo(1);
  });

  it('switches the light to the moon at night and keeps it above the horizon', () => {
    const night = skyAt(frames, 23);
    expect(night.isNight).toBe(true);
    expect(night.lightFrom[1]).toBeGreaterThan(0.5);
    const sunset = skyAt(frames, 19.8);
    expect(sunset.lightFrom[1]).toBeGreaterThan(0);
  });

  it('reads the clock, or ?hour= when given', () => {
    expect(currentHour(new Date(2026, 0, 1, 14, 30), '')).toBeCloseTo(14.5);
    expect(currentHour(new Date(2026, 0, 1, 14, 30), '?hour=19.25')).toBeCloseTo(19.25);
    expect(currentHour(new Date(2026, 0, 1, 14, 30), '?hour=nope')).toBeCloseTo(14.5);
  });
});
