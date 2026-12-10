#!/usr/bin/env node
/**
 * Builds Lanternhollow's game-ready models from the raw CC0 packs.
 *
 *   assets-src/fantasy/<packs>  →  public/assets/worlds/fantasy/*.glb
 *                               →  src/worlds/fantasy/assets.generated.ts (manifest)
 *
 * Usage: npm run assets:build:fantasy
 *
 * Packs expected under assets-src/fantasy/ (unzipped as downloaded):
 *   KayKit_Adventurers_2.0_FREE           https://kaylousberg.itch.io/kaykit-adventurers
 *   KayKit_Medieval_Hexagon_Pack_1.0_FREE https://kaylousberg.itch.io/kaykit-medieval-hexagon
 *   Stylized Nature MegaKit[Standard]     https://quaternius.itch.io/stylized-nature-megakit
 *
 * Per model: KayKit characters get Idle/Walk/Run clips copied in from the
 * shared Rig_Medium animation files; everything is deduped, welded,
 * quantised (no runtime decoder needed), textures capped and converted to
 * WebP, normal maps dropped (the town renders with StandardMaterial).
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = 'assets-src/fantasy';
const OUT = 'public/assets/worlds/fantasy';
const MANIFEST = 'src/worlds/fantasy/assets.generated.ts';

const ADV = `${SRC}/KayKit_Adventurers_2.0_FREE`;
const HEX = `${SRC}/KayKit_Medieval_Hexagon_Pack_1.0_FREE/Assets/gltf`;
const NAT = `${SRC}/Stylized Nature MegaKit[Standard]/glTF`;

const KAYKIT_ADV = 'KayKit Character Pack: Adventurers 2.0 (Kay Lousberg)';
const KAYKIT_HEX = 'KayKit Medieval Hexagon Pack 1.0 (Kay Lousberg)';
const QUATERNIUS = 'Stylized Nature MegaKit (Quaternius)';

const b = (name) => `${HEX}/buildings/${name.endsWith('blue') ? 'blue' : name.endsWith('red') ? 'red' : name.endsWith('green') ? 'green' : name.endsWith('yellow') ? 'yellow' : 'neutral'}/${name}.gltf`;
const prop = (name) => `${HEX}/decoration/props/${name}.gltf`;
const nature = (name) => `${HEX}/decoration/nature/${name}.gltf`;
const q = (name) => `${NAT}/${name}.gltf`;
const character = (name) => `${ADV}/Characters/gltf/${name}.glb`;

/**
 * key: asset slot (several entries with one key = variants).
 * clips: animation clips to merge in, [sourceClip, newName].
 * tex: max texture size.
 */
const MODELS = [
  // Player + villagers
  { key: 'avatar', file: 'avatar', src: character('Knight'), source: `${KAYKIT_ADV} – Knight`, clips: [['Idle_A', 'Idle'], ['Walking_A', 'Walk'], ['Running_A', 'Run'], ['PickUp', 'PickUp'], ['Interact', 'Interact']] },
  ...['Mage', 'Barbarian', 'Ranger', 'Rogue_Hooded'].map((n) => ({
    key: 'villager', file: `villager-${n.toLowerCase()}`, src: character(n), source: `${KAYKIT_ADV} – ${n}`,
    clips: [['Idle_A', 'Idle'], ['Idle_B', 'Idle2'], ['Walking_A', 'Walk'], ['Interact', 'Interact']],
  })),

  // Enterable buildings + square
  { key: 'building-library', file: 'library', src: b('building_church_blue'), source: KAYKIT_HEX },
  { key: 'building-music-room', file: 'music-room', src: b('building_tavern_blue'), source: KAYKIT_HEX },
  { key: 'building-gallery', file: 'gallery', src: b('building_market_blue'), source: KAYKIT_HEX },
  { key: 'landmark', file: 'landmark', src: b('building_well_blue'), source: KAYKIT_HEX },

  // Scenery buildings (not enterable)
  ...['red', 'green', 'yellow', 'blue'].flatMap((c) => [
    { key: 'house', file: `house-a-${c}`, src: b(`building_home_A_${c}`), source: KAYKIT_HEX },
    { key: 'house', file: `house-b-${c}`, src: b(`building_home_B_${c}`), source: KAYKIT_HEX },
  ]),
  { key: 'inn', file: 'inn-red', src: b('building_tavern_red'), source: KAYKIT_HEX },
  { key: 'inn', file: 'inn-green', src: b('building_tavern_green'), source: KAYKIT_HEX },
  { key: 'workshop', file: 'blacksmith', src: b('building_blacksmith_red'), source: KAYKIT_HEX },
  { key: 'workshop', file: 'lumbermill', src: b('building_lumbermill_yellow'), source: KAYKIT_HEX },
  { key: 'tower', file: 'tower', src: b('building_tower_A_blue'), source: KAYKIT_HEX },
  { key: 'windmill', file: 'windmill', src: b('building_windmill_yellow'), source: KAYKIT_HEX },
  { key: 'castle', file: 'castle', src: b('building_castle_blue'), source: KAYKIT_HEX },
  { key: 'construction', file: 'scaffolding', src: b('building_scaffolding'), source: KAYKIT_HEX },
  { key: 'wall', file: 'wall', src: b('wall_straight'), source: KAYKIT_HEX },
  { key: 'wall-gate', file: 'wall-gate', src: b('wall_straight_gate'), source: KAYKIT_HEX },
  { key: 'wall-tower', file: 'wall-tower', src: b('building_tower_base_blue'), source: KAYKIT_HEX },
  { key: 'fence', file: 'fence', src: b('fence_wood_straight'), source: KAYKIT_HEX },

  // Props
  { key: 'market-stall', file: 'stall', src: prop('tent'), source: KAYKIT_HEX },
  { key: 'barrel', file: 'barrel', src: prop('barrel'), source: KAYKIT_HEX },
  { key: 'crate', file: 'crate-a', src: prop('crate_A_big'), source: KAYKIT_HEX },
  { key: 'crate', file: 'crate-b', src: prop('crate_B_big'), source: KAYKIT_HEX },
  { key: 'crate', file: 'crate-long', src: prop('crate_long_A'), source: KAYKIT_HEX },
  { key: 'sack', file: 'sack', src: prop('sack'), source: KAYKIT_HEX },
  { key: 'lumber', file: 'lumber', src: prop('resource_lumber'), source: KAYKIT_HEX },
  { key: 'wheelbarrow', file: 'wheelbarrow', src: prop('wheelbarrow'), source: KAYKIT_HEX },
  { key: 'bucket', file: 'bucket', src: prop('bucket_water'), source: KAYKIT_HEX },
  ...['red', 'blue', 'yellow', 'green'].map((c) => ({ key: 'flag', file: `flag-${c}`, src: prop(`flag_${c}`), source: KAYKIT_HEX })),

  // Nature
  ...[1, 2, 3, 4, 5].map((n) => ({ key: 'tree', file: `tree-${n}`, src: q(`CommonTree_${n}`), source: QUATERNIUS, tex: 512 })),
  ...[1, 2, 3, 4, 5].map((n) => ({ key: 'pine', file: `pine-${n}`, src: q(`Pine_${n}`), source: QUATERNIUS, tex: 512 })),
  // Light versions for the forest outside the walls (seen from a distance).
  ...[1, 3, 5].map((n) => ({ key: 'forest-tree', file: `forest-tree-${n}`, src: q(`CommonTree_${n}`), source: QUATERNIUS, tex: 256, simplify: 0.18 })),
  ...[1, 2, 4].map((n) => ({ key: 'forest-pine', file: `forest-pine-${n}`, src: q(`Pine_${n}`), source: QUATERNIUS, tex: 256, simplify: 0.18 })),
  // (Bush_Common uses red twisted-tree leaves and Plant_7 the blue part of the leaf atlas; these three are green.)
  { key: 'bush', file: 'bush-flowers', src: q('Bush_Common_Flowers'), source: QUATERNIUS, tex: 512 },
  { key: 'bush', file: 'plant-a', src: q('Plant_1_Big'), source: QUATERNIUS, tex: 512 },
  { key: 'bush', file: 'fern', src: q('Fern_1'), source: QUATERNIUS, tex: 512 },
  { key: 'flowers', file: 'flowers-a', src: q('Flower_3_Group'), source: QUATERNIUS, tex: 256 },
  { key: 'flowers', file: 'flowers-b', src: q('Flower_4_Group'), source: QUATERNIUS, tex: 256 },
  // Grass textures are near-white (meant to be tinted by a shader), so tint them here.
  { key: 'grass', file: 'grass-a', src: q('Grass_Common_Short'), source: QUATERNIUS, tex: 256, tint: [0.42, 0.6, 0.22] },
  { key: 'grass', file: 'grass-b', src: q('Grass_Wispy_Short'), source: QUATERNIUS, tex: 256, tint: [0.5, 0.66, 0.28] },
  // Wheat: tall grass tufts tinted ripe gold.
  { key: 'crop', file: 'wheat', src: q('Grass_Common_Tall'), source: QUATERNIUS, tex: 256, tint: [0.86, 0.68, 0.3], flat: true },
  { key: 'rock', file: 'rock-1', src: q('Rock_Medium_1'), source: QUATERNIUS, tex: 256 },
  { key: 'rock', file: 'rock-2', src: q('Rock_Medium_2'), source: QUATERNIUS, tex: 256 },
  ...['A', 'B', 'C'].map((v) => ({ key: 'mountain', file: `mountain-${v.toLowerCase()}`, src: nature(`mountain_${v}_grass_trees`), source: KAYKIT_HEX })),
  ...['A', 'B', 'C'].map((v) => ({ key: 'hill', file: `hill-${v.toLowerCase()}`, src: nature(`hills_${v}_trees`), source: KAYKIT_HEX })),
  { key: 'cloud', file: 'cloud-big', src: nature('cloud_big'), source: KAYKIT_HEX },
  { key: 'cloud', file: 'cloud-small', src: nature('cloud_small'), source: KAYKIT_HEX },
];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

async function mergeClips(doc, clips) {
  const root = doc.getRoot();
  const buffer = root.listBuffers()[0];
  const byName = new Map(root.listNodes().map((n) => [n.getName(), n]));
  for (const a of root.listAnimations()) a.dispose();
  const animFiles = ['Rig_Medium_General.glb', 'Rig_Medium_MovementBasic.glb'];
  const sources = await Promise.all(animFiles.map((f) => io.read(`${ADV}/Animations/gltf/Rig_Medium/${f}`)));
  for (const [clip, rename] of clips) {
    const anim = sources.flatMap((d) => d.getRoot().listAnimations()).find((a) => a.getName() === clip);
    if (!anim) throw new Error(`Animation ${clip} not found`);
    const out = doc.createAnimation(rename);
    for (const ch of anim.listChannels()) {
      const target = byName.get(ch.getTargetNode()?.getName());
      if (!target) continue;
      const s = ch.getSampler();
      const copy = (a) => doc.createAccessor().setType(a.getType()).setArray(a.getArray().slice()).setBuffer(buffer);
      const sampler = doc.createAnimationSampler().setInput(copy(s.getInput())).setOutput(copy(s.getOutput())).setInterpolation(s.getInterpolation());
      out.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(target).setTargetPath(ch.getTargetPath()).setSampler(sampler));
    }
  }
}

if (!existsSync(SRC)) {
  console.error(`Missing ${SRC}. Unzip the three packs listed at the top of this script there.`);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
// `--only avatar,fern` rebuilds just those files and leaves the rest (and the manifest) alone.
const onlyArg = process.argv.indexOf('--only');
const only = onlyArg > 0 ? new Set(process.argv[onlyArg + 1].split(',')) : null;
// Replace previous builds, but keep the hand-written README.
if (!only) for (const f of readdirSync(OUT)) if (f.endsWith('.glb')) rmSync(join(OUT, f));

const manifest = [];
let total = 0;
for (const m of MODELS) {
  if (only && !only.has(m.file)) continue;
  if (!existsSync(m.src)) {
    console.warn(`skip ${m.file}: ${m.src} not found`);
    continue;
  }
  const doc = await io.read(m.src);
  if (m.clips) await mergeClips(doc, m.clips);
  // Quaternius stores engine data (wind/shading masks) in vertex colours,
  // which glTF would multiply into the surface colour. Drop them.
  if (m.source === QUATERNIUS) {
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) prim.setAttribute('COLOR_0', null);
    }
  }
  if (m.tint) for (const mat of doc.getRoot().listMaterials()) mat.setBaseColorFactor([...m.tint, 1]);
  // Flat colour: drop the texture so the tint is the colour (e.g. green grass → ripe wheat).
  if (m.flat) for (const mat of doc.getRoot().listMaterials()) mat.getBaseColorTexture()?.dispose();
  for (const mat of doc.getRoot().listMaterials()) {
    mat.getNormalTexture()?.dispose();
    mat.getMetallicRoughnessTexture()?.dispose();
    mat.getOcclusionTexture()?.dispose();
  }
  await doc.transform(
    dedup(),
    prune(),
    weld(),
    ...(m.simplify ? [simplify({ simplifier: MeshoptSimplifier, ratio: m.simplify, error: 0.25, lockBorder: false })] : []),
    // Skinned characters keep full-precision positions (quantising skinned
    // meshes changes their bind pose bounds); everything else is quantised.
    ...(m.clips ? [] : [quantize({ quantizePosition: 14 })]),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [m.tex ?? 512, m.tex ?? 512] }),
  );
  const out = join(OUT, `${m.file}.glb`);
  await io.write(out, doc);
  const size = statSync(out).size;
  total += size;
  manifest.push({ key: m.key, url: `/assets/worlds/fantasy/${m.file}.glb`, source: m.source });
  console.log(`${m.file.padEnd(22)} ${(size / 1024).toFixed(0).padStart(5)} KB`);
}
console.log(`\n${manifest.length} models, ${(total / 1024 / 1024).toFixed(2)} MB`);

if (only) process.exit(0);
const lines = manifest.map(
  (e) => `  { key: '${e.key}', url: '${e.url}', licence: 'CC0-1.0', source: '${e.source}' },`,
);
writeFileSync(
  MANIFEST,
  `// Generated by scripts/build-fantasy-assets.mjs. Do not edit by hand.\nimport type { WorldAssetRef } from '@/types/world';\n\nexport const fantasyAssets: readonly WorldAssetRef[] = [\n${lines.join('\n')}\n];\n`,
);
console.log(`wrote ${MANIFEST}`);
