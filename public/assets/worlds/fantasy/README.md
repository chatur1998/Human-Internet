# Lanternhollow (fantasy) models

Everything in this folder is generated. Don't edit or add files here by hand:
run `npm run assets:build:fantasy`, which reads the raw packs from
`assets-src/fantasy/` (git-ignored) and also regenerates
`src/worlds/fantasy/assets.generated.ts` (the world's asset manifest).

## Packs (all CC0)

| Pack | Get it from | Used for |
| --- | --- | --- |
| KayKit Character Pack: Adventurers 2.0 (Kay Lousberg) | https://kaylousberg.itch.io/kaykit-adventurers | Player (Knight) and villagers (Mage, Barbarian, Ranger, Rogue) |
| KayKit Medieval Hexagon Pack 1.0 (Kay Lousberg) | https://kaylousberg.itch.io/kaykit-medieval-hexagon | All buildings, town walls, towers, castle, market stalls, props, hills, mountains, clouds |
| Stylized Nature MegaKit, Standard (Quaternius) | https://quaternius.itch.io/stylized-nature-megakit | Trees, pines, bushes, flowers, grass, rocks |

Unzip each into `assets-src/fantasy/` keeping the folder names above.

## What the build does

- KayKit characters: copies `Idle_A`, `Walking_A`, `Running_A` (+ `Idle_B`,
  `Interact` for villagers) in from the shared `Rig_Medium` animation files,
  renamed Idle / Walk / Run / Idle2 / Interact.
- Quaternius: drops vertex colours (engine data, not colour) and tints the
  near-white grass texture green. `Bush_Common` (red leaves) and `Plant_7`
  (blue leaves) are deliberately not used.
- Everything: dedup, weld, quantise (no runtime decoder), WebP textures
  capped at 256–512 px, normal maps dropped (the town renders with
  StandardMaterial).

To swap or add a model, edit the `MODELS` list in
`scripts/build-fantasy-assets.mjs`. Several entries with the same `key` are
variants; the town picks one per placement. Fronts (doors, faces) must point
along the model's +z.

Lamps have no model yet (neither pack has a street lamp), so they're
procedural lanterns. Carts, hay bales, haystacks and the water trough are
procedural too (`src/features/town/scene/farm.ts`).

Also built here: `wheat.glb` (Quaternius tall grass, texture dropped and
coloured ripe gold) and `forest-*.glb` (simplified trees/pines for the forest
outside the walls).

## Animals (not added yet)

The town has an `animal` slot with spots in the paddock by the windmill and
in the fields south of the gate. Nothing is drawn there until a model pack is
added. Candidate: Quaternius **Ultimate Animated Animal Pack** (CC0, includes
glTF): https://quaternius.com/packs/ultimateanimatedanimals.html. Unzip it
into `assets-src/fantasy/` and add `animal` entries to `MODELS` in the build
script (each with its Idle/Walk clip names).
