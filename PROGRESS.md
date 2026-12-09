# Progress

Hand-off file between build sessions. Read this first, then `docs/ARCHITECTURE.md`.

## Current state: Milestone 1 complete (2026-12-09)

Working and verified (typecheck, lint, 19 unit tests, production build, and a
headless-Chrome run through every screen with no console errors):

- Intro screen → world selection → 3D town for all three worlds.
- Shared world config system (`src/worlds`), shared town layout, one scene builder.
- `EngineHost`: one Babylon engine per viewport, scene swap with disposal.
- Placeholder procedural town: plaza + landmark, three buildings with signs
  (Library, Music Room, Gallery), paths, instanced trees and lamps, shadows,
  fog, glow. Cinema is reserved in the layout but disabled.
- Orbit preview camera (drag/scroll). **No avatar yet.**
- Last-visited world remembered in localStorage; "Return to …" on intro.
- Content + rights types and visibility/attribution rules (not used by UI yet).
- Unknown world → "Nothing here" page; no-WebGL → message.

## Next: Milestone 2 (playable fantasy world)

1. Add `@babylonjs/loaders`; asset loading with progress via `AssetContainer`.
2. User downloads CC0 packs (see ARCHITECTURE §6); optimise with gltf-transform
   into `public/assets/worlds/fantasy/`.
3. `engine/controls`: keyboard (WASD/arrows + shift to run) input → movement intent.
4. `features/avatar`: capsule/ellipsoid collider + animated GLB, idle/walk/run blending.
5. `engine/camera`: third-person follow camera (mouse orbit, collision so it
   doesn't clip through walls, smoothing).
6. Simplified invisible collider meshes for buildings/props; town boundary.
7. `engine/interactions`: proximity triggers at each `doorPoint()`, HUD prompt
   "Press E to enter Library" (entering itself is M4).
8. Replace placeholder geometry in the fantasy world with GLB models.

## Known issues / notes

- Sign text on buildings is small at the default camera distance; revisit once
  the avatar camera is in (it will be much closer).
- 3D chunk is 1.35 MB (323 KB gzip). Keep `src/engine/babylon.ts` as the only
  Babylon import point to protect tree-shaking.
