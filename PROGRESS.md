# Progress

Hand-off file between build sessions. Read this first, then `docs/ARCHITECTURE.md`.

## Current state: Milestone 2 complete + town overhaul (2026-12-09)

Verified: typecheck, lint, 51 unit tests, production build, and headless-Chrome
runs (dev + production build) through every screen with no console errors.

Done in M2:

- Avatar you walk around with: W A S D or arrows, Shift to run, camera-relative,
  smooth acceleration and turning. Diagonals aren't faster; keys release when the
  window loses focus.
- Third-person follow camera: drag to orbit, scroll to zoom (3–14 m), eases
  after the avatar, snaps in front of buildings that block the view and eases
  back out. Arrow keys no longer rotate the camera.
- Collisions: 2D ground-plane colliders (rotated boxes for buildings, circles
  for the fountain, trees and lamps), wall sliding, no tunnelling at speed,
  town boundary at ±40 m. Verified: avatar stops exactly at the wall face.
- Door prompts: "Press E to enter the Library / Music Room / Gallery" when near
  a door, with hysteresis so it doesn't flicker. E shows "The doors open in the
  next build" (entering is M4).
- GLB pipeline: `@babylonjs/loaders` (lazy chunk, only downloaded when a model
  exists), loading progress bar, per-slot fallback to placeholder geometry,
  automatic fitting (avatar to 1.8 m, buildings to their footprint, props to a
  height), idle/walk/run animation blending by speed. Tested end to end with
  generated test GLBs (then removed).
- Fantasy world manifest lists 7 slots; `npm run assets:optimize` runs
  gltf-transform on raw downloads.
- All three worlds get the same avatar, camera, collisions and prompts (they share
  the scene), so M3 is mainly art.
- Sign text is now readable at the follow-camera distance (old known issue).

## Town overhaul (after M2, 2026-12-09)

Goal from the user: the town should feel big and explorable, with aesthetics
as the main appeal. Done:

- **Town plan** (`features/town/townPlan.ts`, shared by all worlds, tested):
  walled town (±72 m, south gate with towers), 18 m cobbled square with the
  well and 6 market stalls with goods, main street + 4 diagonal lanes + a
  ring road at 48 m, ~33 scenery buildings (houses in 4 colours, 2 inns,
  workshops, watchtower, cinema lot under construction), windmill + orchard
  (east), lumber yard (west), 44 lanterns, 6 villagers, ~50 trees inside,
  ~320 forest trees outside, ~4,500 grass/flower/bush/rock decorations,
  castle on the hill to the north, hills, mountains, drifting clouds.
  Enterable buildings moved: Library (-28,6), Music Room (0,30), Gallery
  (28,6); spawn just inside the gate (0,-62); cinema lot (-34,-14).
- **Day cycle** (`engine/environment/dayCycle.ts`, tested): lighting follows
  the visitor's local clock through dawn, day, golden hour, dusk and night
  (sky gradient + stars, sun/moon disc and direction, fog, ambient, lantern
  glow and light pools on the ground). `?hour=19.5` in the URL previews any
  time. Keyframes live in the world config (`dayCycle`); worlds without one
  keep a fixed look.
- **Rendering**: ACES tone mapping; shadows follow the player (±55 m box);
  decoration drawn as thin instances (one draw call per model);
  procedurally painted grass and cobblestone textures; camera keeps in
  front of every building and wall.
- **Villagers** idle with desynchronised animations, do an occasional gesture,
  and turn to look at you when you come within 5 m.
- **Asset pipeline**: `npm run assets:build:fantasy` builds 69 GLBs (6.6 MB)
  from the 3 packs and regenerates the manifest. See
  `public/assets/worlds/fantasy/README.md`.
- Bugs fixed on the way: glTF PBR materials rendered flat white (now converted
  to StandardMaterial); double-sided leaves were lit from behind
  (`twoSidedLighting`).

## Round 2 of user feedback (2026-12-09, evening)

- Nights brighter (moon/ambient up, lighter night sky).
- Camera: occlusion boxes now come from every placed model's real size
  (gate, towers, castle, stalls included), so the camera never sits inside a
  building. Zoom out to 85 m; the further out, the more it looks down
  (aerial view). **M** toggles a bird's-eye map view.
- Speed: walk 3.4 m/s, run 7.5 m/s; **R** toggles always-run (Shift then walks).
- Medieval farm life: wheat and vegetable fields (ploughed furrows, crop rows,
  KayKit fences), a fenced paddock with trough and hay by the windmill, carts
  (empty / hay / sacks), hay bales and haystacks round town, farmland and a
  dirt road outside the south gate. Lanes and the ring road are now dirt;
  main street and square stay cobbled. Vignette + warm, slightly muted grade.
  Spawn moved to (0,-55).
- Performance: decoration chunked (48/80 m) so off-screen chunks are skipped,
  small decoration hidden beyond 90 m, simplified trees for the outer forest,
  no shadows from bulk decoration, glow only on lanterns. ~0.8 M triangles at
  street level (was 3.3 M).
- Animal slot exists but is empty: no animals in the packs we have (see the
  fantasy assets README for a CC0 glTF animal pack).

## Next

1. User feedback on the new town (layout, density, mood at different hours).
2. Art polish ideas: a real lamp model, window glow at night, more square
   furniture (benches, cart, noticeboard), ground texture variety,
   ambient sound, villagers walking short routes.
3. M3: modern + futuristic art on the same plan (they currently show
   placeholder boxes on the new street plan). Each also needs a `dayCycle`.
4. M4: interiors.

## Known issues / notes

- If the camera is pinned against a wall (avatar flush to a building, camera
  orbited behind it) it sits 1.2 m from the avatar inside the building volume;
  walls cull away cleanly, but it's a close-up.
- No touch/mobile controls yet (planned for M7 with small-screen work).
- Headless Chrome (software GL) runs ~8 fps, so timing-based e2e checks are
  slow; frame step is capped at 0.1 s.
- In dev builds `window.__town` exposes position/yaw/active door/camera radius,
  the scene, `setHour(h)` and `overview(alpha, beta, radius, target)` (free
  camera) for debugging and screenshots. It doesn't exist in production builds.
- 3D chunk is 1.49 MB (363 KB gzip); glTF loader is a separate lazy chunk.
  Fantasy models are 6.6 MB (villagers ~1.9 MB of that; trim clips if needed). Keep `src/engine/babylon.ts` as the only Babylon import point.
- Nothing from the M2 session is committed yet.
