import { describe, expect, it } from 'vitest';
import { combinedProgress, isGlb } from './glb';

describe('GLB helpers', () => {
  it('recognises the binary glTF magic', () => {
    const glb = new Uint8Array(12);
    glb.set([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]);
    expect(isGlb(glb)).toBe(true);
    // What a dev server sends for a missing file.
    expect(isGlb(new TextEncoder().encode('<!doctype html><html>'))).toBe(false);
    expect(isGlb(new Uint8Array(3))).toBe(false);
  });

  it('combines per-file progress', () => {
    expect(combinedProgress([])).toBe(1);
    expect(
      combinedProgress([
        { loaded: 50, total: 100, done: false },
        { loaded: 0, total: 0, done: true },
      ]),
    ).toBeCloseTo(0.75);
    // Never reports 100% until a file is actually done.
    expect(combinedProgress([{ loaded: 100, total: 100, done: false }])).toBeLessThan(1);
  });
});
