#!/usr/bin/env node
/**
 * Optimise raw GLB downloads for the web.
 *
 *   assets-src/<world>/<slot>.glb|.gltf  →  public/assets/worlds/<world>/<slot>.glb
 *
 * A .gltf must keep its .bin and textures next to it (renaming the .gltf itself is fine).
 *
 * Usage: npm run assets:optimize            (all worlds)
 *        npm run assets:optimize -- fantasy (one world)
 *
 * Runs gltf-transform's `optimize` (dedupe, prune, join, resample, weld,
 * quantised geometry, WebP textures). Quantisation needs no runtime decoder,
 * so the app doesn't fetch Draco/Meshopt decoders from a CDN.
 *
 * The CLI is fetched with npx on first run. If a flag is rejected by a newer
 * CLI, check `npx @gltf-transform/cli optimize -h`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = 'assets-src';
/** Large, close-up pieces get bigger textures; everything else ≤1K. */
const HERO = new Set(['library', 'music-room', 'gallery', 'landmark', 'avatar']);

if (!existsSync(SRC)) {
  console.error(`No ${SRC}/ folder. Put downloads in ${SRC}/<world>/<slot>.glb (or .gltf) (see public/assets/worlds/fantasy/README.md).`);
  process.exit(1);
}

const only = process.argv[2];
const worlds = readdirSync(SRC).filter((w) => statSync(join(SRC, w)).isDirectory() && (!only || w === only));
let failures = 0;

for (const world of worlds) {
  const outDir = join('public', 'assets', 'worlds', world);
  mkdirSync(outDir, { recursive: true });
  for (const file of readdirSync(join(SRC, world)).filter((f) => /\.(glb|gltf)$/i.test(f))) {
    const slot = file.replace(/\.(glb|gltf)$/i, '');
    const input = join(SRC, world, file);
    const output = join(outDir, `${slot}.glb`);
    const size = HERO.has(slot) ? '2048' : '1024';
    console.log(`→ ${input}  →  ${output}  (textures ≤${size}px)`);
    const result = spawnSync(
      'npx',
      [
        '@gltf-transform/cli@4',
        'optimize',
        input,
        output,
        '--compress',
        'quantize',
        '--texture-compress',
        'webp',
        '--texture-size',
        size,
      ],
      { stdio: 'inherit', shell: process.platform === 'win32' },
    );
    if (result.status !== 0) {
      failures++;
      console.error(`✗ ${input} failed`);
    } else {
      const before = statSync(input).size;
      const after = statSync(output).size;
      console.log(`✓ ${(before / 1024).toFixed(0)} KB → ${(after / 1024).toFixed(0)} KB`);
    }
  }
}
process.exit(failures ? 1 : 0);
