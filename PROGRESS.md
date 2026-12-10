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

## Library interior + stairs (2026-12-09, late)

- **Stairs**: the avatar now has a height. `AvatarMotion` takes a `Terrain`
  (floor + wall queries); `MeshTerrain` answers them with rays against real
  meshes (floor = highest surface within a 55 cm step; walls = chest/head
  rays). Town buildings with front steps (houses, inns, workshops,
  construction, Library, Music Room) are walked on as real geometry instead
  of a box. 2D colliders gained optional `minY`/`maxY` (railings upstairs
  don't block the floor below). Verified: the Music Room's steps climb to
  its 1.9 m landing.
- **Shared player** (`features/avatar/player.ts`): avatar + motion + camera +
  controls, used by the town and interiors.
- **Interiors**: route `/world/:worldId/:placeId`; E at the Library door fades
  to black and loads the interior; E at the inside door (or "Step outside")
  returns you to the Library door in town (`?from=library`). Other doors
  say they open in a later build. HUD prompts are generic (`PlaceHooks`).
- **The Library** (`features/library/`), all procedural: stone-and-timber hall
  (22 × 30 × 11 m), flagstone floor, oak wainscot, beamed ceiling; ~45 oak
  bookcases holding thousands of leather-bound tomes (6 leathers with raised
  bands, gilt rules and title panels; thin instances, 6 draw calls);
  gallery at 4.2 m with railing and a 12-step staircase; long reading tables
  with benches, candles, open books and stacked tomes; a lectern with an
  illuminated open tome; stone hearth with a flickering fire; three iron
  chandeliers; leaded windows lit by the time of day (light shafts by day,
  moonlit blue at night); banners; a woven runner; the librarian (Mage).
  E at the lectern says reading arrives with the content update.

## Whimsy pass: gothic Library, enchanted town, Linden Quarter and Meridian (2026-12-10, overnight)

Brief: "rows and rows of shelves", Merlin / Castlevania / Hogwarts / LOTR,
whimsical for the whole city; then start the next world, as whimsical as
possible. Decisions taken unattended:

- **Library v2: a gothic cathedral of books** (`createLibraryScene.ts`).
  Nave 26 × 48 m under a pointed, ribbed vault (custom mesh) painted as an
  enchanted night sky with gold stars. Clustered stone piers. 24 double-sided
  free-standing stacks (5.2 m) in rows down both sides of the nave, with
  lanterns on top, candle sconces on the ends and rolling ladders. Bookcases
  climb every wall on three levels; two gallery tiers (first one walkable,
  balustrades with candles), twin 14-step stairs from the entrance hall
  (verified: walk up to y = 5, railing stops you falling into the nave).
  Stained glass: a rose window over the north end and gothic lancets with a
  golden-book medallion (`stainedGlass`, `windowMask`), coloured light shafts,
  violet haze. Dais with the great tome, brass candlesticks, fireplace under
  the north gallery, reading tables, librarian's desk by the door.
  Static pieces are merged per material (≈370 draw calls, down from ≈800).
- **Library magic** (`features/library/magic.ts`): 220 floating, bobbing
  candles; 12 books flapping their covers as they wheel round the hall;
  450 glittering dust motes; a brass orrery with orbiting planets turning
  over the tome.
- **Enchanted Lanternhollow** (`town/scene/whimsy.ts`, `enchantments: 'fantasy'`):
  a crooked three-drum wizard's tower with a bent purple hat, gold star,
  glowing windows, a rune circle and orbiting crystals (`whimsyLayout.ts`,
  tested clear of houses and streets); pennant bunting from lamp to lamp
  along the streets and round the square; glowing mushrooms (a fairy ring
  with a giant toadstool by the square, a grove in the NW corner, clusters
  under trees and along the forest edge); at night fireflies, blue
  will-o'-wisps in the forest and paper sky-lanterns rising from the square;
  petals drifting by day. Violet nights with a big cratered moon and faint
  aurora ribbons; warmer, more saturated storybook grade.
- **Linden Quarter, the modern world, in a storybook style**
  (`town/scene/storybook.ts`, `look: 'storybook'`, `enchantments: 'storybook'`),
  with no downloaded models: pastel townhouses generated per footprint
  (2–4 storeys, quoins, shutters, window boxes, striped awnings, mansard roofs
  with dormers / gables / roof gardens, chimneys; windows light up at night),
  grander versions with columns and a roof clock for the Library, Music Room
  and Gallery; puffy trees (green, blossom, autumn) and cypresses; cafés with
  striped umbrellas, flower planters, a tiered fountain with bubbles; a
  carousel in the park (horses go round and bob); a Ferris wheel with lights
  on the hill where the fantasy castle stands; hedges instead of walls, a
  flower arch at the gate; hot-air balloons, a flock of birds; string lights
  along the streets. Its own pastel day cycle.
- **Meridian, the futuristic world, as a solarpunk garden city**
  (`town/scene/solarpunk.ts`, `look: 'solarpunk'`, `enchantments: 'solarpunk'`):
  pearl-white stacked pods with ribbon windows and hanging-garden balconies,
  glass domes / solar canopies / spires, neon trim that slowly shifts hue;
  luminous trees with glowing fruit; light rails instead of walls, pylons
  with halos, a glowing ring gate; a wind turbine; a sky spire with drifting
  halos on the hill; a crystal hovering over a reflecting pool in the square.
  Sky: floating islands with trees and waterfalls, koi made of light swimming
  over the square, delivery drones on sky lanes, teal string lights and
  fireflies. Its own day cycle (pink dawn, clear day, violet night).
- **Library theme per world**: Linden Quarter and Meridian get the same hall
  dressed bright: warm pale stone, honey oak, white trim, a painted sky
  ceiling with clouds and gilded rays (`skyVault`), softer glass.

## Camera and Meridian rework (2026-12-10, morning)

Feedback: camera jarring, hard to see the town, stuck on the Library balcony,
enters trees; Meridian didn't look good.

- **Camera** (`engine/camera/followCamera.ts`): a thick probe (five parallel
  rays) instead of one, nearest hits only; the camera glides in (≤ 24 m/s)
  instead of snapping, and only jumps when it would otherwise be inside a
  solid; waits 0.5 s of clear view before easing back out. Zoomed out, a
  building in the way tilts the view down (crane) instead of pulling in.
  Tree crowns are soft obstacles: the camera stops in front of the leaves.
  Pressed close (balcony, alley), the avatar fades and the view widens a
  little. In the Library the camera walls sit at the bookcase faces.
  Simulated at 60 fps along a town path: largest step 0.4 m per frame (was 4.9).
- **Meridian rebuilt**: three building families (terraced garden towers with
  timber fins and roof gardens, grass-roofed dome homes with round windows,
  slender towers with spiralling planted balconies), broadleaf and blossom
  trees with a few Gardens-by-the-Bay supertrees, smooth pale paving, white
  lamps, warm window light at night, clearer day sky, meadow hills.

## Reading in the Library (2026-12-10)

Brief: no popup reader. Pick a book off a shelf, carry it to a seat, sit, and
open it; make it beautiful. Five to ten classics, mostly fantasy. (LOTR and
Game of Thrones are under copyright, so the shelf holds public-domain
fantasy classics instead.)

- **The Classics** (`public/books/`, built by `scripts/build-books.mjs` from
  public-domain texts; provenance in `docs/CONTENT_SOURCES.md`): Grimm,
  Andersen, Le Morte d'Arthur (Books I–IX), Beowulf (Gummere, verse kept),
  The Arabian Nights (Lang), The Wood Beyond the World, The Princess and the
  Goblin, Alice. About 550,000 words; each book loads only when taken down.
- **The flow** (`features/reading/readingCorner.ts`): a slanted oak display
  stand by the entrance with a gilt "The Classics" plaque and candles. E to
  look along it (← → choose; the book slides forward into the light; a card
  shows title, author, year and a line about it), E to take it down: your
  knight reaches for it (new PickUp clip) and carries it. Armchairs flank the
  fire; four seats at the reading tables. E to sit: the knight sits (posed
  joints), the camera glides over the shoulder, the book opens. E or Esc
  closes it and you stand; take it back to the stand to swap.
- **The book** (`openBook.ts`, `pageArt.ts`, `paginate.ts`): a real 3D book.
  The leather cover swings open; pages curve up from the spine; page blocks
  thin and thicken with your progress; pages turn with a curling leaf.
  Typeset in EB Garamond with IM Fell titles: justified text, red drop
  capitals, chapter title pages with flourishes and the book's emblem,
  running heads, folios, aged parchment with a gutter shadow. ← → / click a
  page / Space to turn, C for contents. Your place is remembered per book.
- Also: the camera gained "shots" (glide to a set view and back), the
  player can be pinned to a seat, the avatar rig can sit, gesture and hold
  things; `npm run assets:build:fantasy -- --only avatar` rebuilds one model.

Fixes after first play (same day):
- Taking a book used the pack's PickUp clip, which crouches to the floor and
  folds the helmet into the body: now the Interact reach, cross-faded in and
  out of walking/idle (no snap).
- The avatar no longer fades to half-transparent when the camera is close
  (skinned see-through models sort badly: face showing through the helmet);
  it hides cleanly below 1.25 m and reappears past 1.6 m.
- Standing up steps you into open floor, facing the fire (or away from the
  table), and the camera swings round behind you; library columns now block
  the camera like walls do.

Second round of fixes:
- Reading in an armchair shows you, from your own eyes: head, torso and cape
  hidden, arms brought round so the gauntlets hold the book's lower corners.
- Closing the book: the front half used to swing about the spine and end
  up under the book (cover flashed, then the first page showed again). The
  hinge now rises as it swings (pages' thickness plus their curve), so the
  cover shuts on top; the shut book rests a moment before going back to hand.
- Reading tables: the middle of each table is kept clear (no candle through
  the open book).
- Glow: the avatar (and the armchairs, the Classics stand) now take part in
  the glow pass as dark occluders, so the fire and lamps glow behind you
  instead of through you (Library and town).

Third round:
- The dais, lectern, great tome, candlesticks and fireplace stonework also
  occlude the glow (the fire no longer shows through them).
- Bookmarks: kept per book in this browser's storage (saved on every page
  turn and on closing; survives reloads). The shelf card shows "Your
  bookmark: <chapter>, page n of m"; the book opens there. A red silk ribbon
  lies in the gutter of the open book.
- While reading, the HUD (title chip, controls, top bar) fades after ~2 s
  and returns when the mouse moves or a key is pressed; scrolling to zoom
  doesn't wake it.

The bookmark dragon (`features/reading/bookmarkDragon.ts`): the ribbon no
longer lies on the page while you read. Reopening a book at a bookmark, the
ribbon is there in the gutter; a little golden paper dragon (scalloped
wings, spade tail) unfolds from it in a puff of sparkles, rears up over the
pages while a gilded note says "You left off here, in <chapter>. Read on.",
then gathers the ribbon up (it dissolves into sparkles) and flies off.
Closing the book, it swoops back in, draws the ribbon down the gutter at
your page and vanishes; the cover shuts with the ribbon hanging out of the
foot. A first opening just shimmers.

HUD while reading: fades ~2 s after the book opens and stays hidden through
clicks, mouse moves and page turns. Esc toggles the controls (Esc no longer
closes the book; E or "Close the book" does).

## Next

1. User feedback on reading.
2. Atmosphere: ambient sound (birds, well, crickets, the fire), soft footsteps
   by surface, a page-turn rustle, a thump of a book set down.
2. Interiors for Linden Quarter and Meridian with their own layouts (they
   reuse the cathedral hall, re-dressed).
3. Optional: real model packs for the modern/futuristic worlds; the
   procedural looks stay as the fallback.
4. Content (M5) starting in the Library: the lectern/shelves open a reader with
   public-domain books (Gutenberg / Standard Ebooks), rights-checked.
5. Music Room and Gallery interiors on the same pattern.
6. Atmosphere: animals (pack needed), ambient sound.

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
- Work since the last commit on `fantasy-town` (stairs, Library v1, this whimsy pass) is not committed yet.
