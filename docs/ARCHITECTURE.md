# Human Internet: Architecture

Status: Milestone 2 (playable world) code complete; fantasy models still to be
added. This document records the decisions behind the build and the plan for
what comes next.

## 1. Engine choice: Babylon.js

Both engines can render this town. Babylon.js fits this product better:

| Need | Babylon.js | Three.js |
| --- | --- | --- |
| Third-person movement + collisions | Built in (`moveWithCollisions`, ellipsoid colliders, gravity) | Needs extra libraries (e.g. Rapier, three-mesh-bvh) or custom code |
| Cameras | Arc-rotate/follow cameras with collision built in | Write or import a follow camera |
| Scene management | Scenes are self-contained and dispose cleanly | Manual disposal of geometries/materials/textures |
| Asset loading | GLB/glTF loader, asset containers, progress events | Good loaders, less structure around them |
| Debugging | Inspector built in | Third-party tools |
| Ecosystem / examples | Smaller, but the engine is batteries-included | Larger ecosystem, R3F for React |

Three.js with React Three Fiber has the bigger community, but we'd assemble
physics, follow camera, collision and disposal ourselves. That is time we'd
rather spend on the worlds. We use **Babylon.js only**; no second engine.

Bundle cost: Babylon is big. We import from `src/engine/babylon.ts` with deep
imports, which cut the 3D chunk from 7.3 MB to 1.35 MB (323 KB gzipped). That
chunk is lazy-loaded only when the user enters a world, so the intro and
world-selection screens load ~100 KB of JS.

Physics: none. Walking uses our own 2D ground-plane collision
(`engine/movement/collision2d.ts`): the avatar is a circle, obstacles are
rotated boxes and circles generated from the shared layout. The town is flat,
so this is simpler, deterministic and unit-tested, and avoids snagging on
detailed meshes (risk 2 below). Babylon's ray picking is used only for camera
occlusion, against a few invisible blocker boxes. We'd revisit (Babylon
`moveWithCollisions` or Havok) only if worlds gain stairs, slopes or
multi-level interiors.

## 2. How the three worlds share one engine

```
               ┌───────────────────────────────┐
WorldConfig ──▶│ shared town layout             │
(data only)    │ shared scene builder           │──▶ ManagedScene ──▶ EngineHost ──▶ <canvas>
               │ shared avatar/camera/controls  │
               └───────────────────────────────┘
```

- `src/worlds/<id>/config.ts`: a `WorldConfig` object containing colours,
  lighting, fog, building style, UI theme, asset manifest and ambience track.
  **No logic.**
- `src/worlds/registry.ts`: the list of worlds. Adding a world = add a config +
  one line here.
- `src/features/town/townLayout.ts`: the enterable buildings, plaza and spawn
  point. `townPlan.ts`: everything else (streets, scenery buildings, props,
  nature, lamps, villagers, colliders), generated deterministically. Same for
  every world, so navigation and interactions behave the same.
- `src/features/town/createTownScene.ts`: builds the town from layout + world
  config.
- `src/engine/core/EngineHost.ts`: owns the Babylon engine and exactly one active
  scene; loading a scene disposes the previous one (frees GPU memory when
  switching worlds or entering/leaving interiors).

The world config's `assets` list maps slots (`AssetKey` in `types/world.ts`:
avatar, the enterable buildings, house, inn, wall, tree, grass, villager, …)
to GLB files; several files for one slot are variants. Placement stays shared;
any slot without a file uses placeholder geometry
(`engine/assets/AssetLibrary.ts`). A world's optional `dayCycle` keyframes
drive lighting by local time (`engine/environment/dayCycle.ts`).

Two more optional config fields give a world its character without models:

- `look` (`'storybook'` | `'solarpunk'`): a procedural builder used for any
  slot without a model (`town/scene/storybook.ts`, `solarpunk.ts`). It builds
  one merged, vertex-coloured mesh per archetype (a townhouse of a given
  footprint, a tree variant, a café table…) and places instances of it, so a
  whole town costs a few dozen draw calls. Same placements, colliders and
  doors as every other world.
- `enchantments` (`'fantasy'` | `'storybook'` | `'solarpunk'`): the moving,
  glowing layer on top (`town/scene/whimsy.ts`): wizard's tower, mushrooms,
  fireflies, sky lanterns; string lights, balloons, birds; floating islands,
  sky koi, drones. Effects fade with a `night` factor from the day cycle.

## 3. Folder structure

```
src/
  app/              App root and routes
  components/       Shared UI (messages, error pages)
  content/          Content/rights logic (visibility, attribution)
  engine/
    babylon.ts      The only Babylon import point (tree-shaking)
    assets/         GLB fetching (progress, missing-file detection), AssetLibrary, model fitting
    camera/         Third-person follow camera with occlusion
    environment/    Day cycle: time-of-day lighting maths (pure, tested)
    controls/       Keyboard → movement intent
    core/           EngineHost + React hook binding it to a canvas
    interactions/   Proximity triggers (door prompts)
    movement/       2D collision + locomotion maths (pure, tested)
    scene/          ManagedScene / SceneFactory contracts
  features/
    avatar/         Avatar motion (pure) + rigs (animated GLB or procedural)
    intro/          Landing screen
    world-selection/World picker
    town/           Layout + town plan (pure, tested), scene builder, world page
      scene/        Ground textures, sky, scenery placement, villagers
scripts/            build-fantasy-assets.mjs (packs → GLBs + manifest), optimize-assets.mjs
public/assets/      Optimised GLBs per world (raw downloads go in git-ignored assets-src/)
  services/         Persistence (preferences now; Supabase later)
  styles/           Tailwind entry + theme tokens
  types/            Shared TypeScript types (world, content/rights)
  utils/            Small helpers (colour, seeded random, WebGL check)
  worlds/           World configs + registry
```

Planned folders appear when there is code for them (`features/library`,
`features/music-room`, `features/gallery`, `features/bookmarks`) rather than
as empty placeholders.

Separation of concerns:

| Concern | Lives in |
| --- | --- |
| 3D rendering | `engine/`, `features/town/createTownScene.ts` |
| App state / navigation | React Router (`app/router.tsx`) + component state |
| Content metadata + rights | `types/content.ts`, `content/` |
| User preferences | `services/preferences.ts` |
| Media playback | `features/music-room` (Milestone 5) |
| Backend communication | `services/` (Milestone 6) |

## 4. Routes

| Path | Screen |
| --- | --- |
| `/` | Intro (with "Return to <last world>") |
| `/worlds` | World selection, always reachable to switch |
| `/world/:worldId` | 3D town (lazy-loaded) |
| `/world/:worldId/:buildingId` | Interiors (planned, Milestone 4) |

## 5. Dependencies

Runtime: `react`, `react-dom`, `react-router` (v7), `@babylonjs/core`,
`@babylonjs/loaders` (glTF only, lazy-loaded).

Dev: `@gltf-transform/core|functions|extensions` + `sharp` (asset build),
`vite`, `@vitejs/plugin-react`, `typescript`, `tailwindcss` +
`@tailwindcss/vite`, `vitest`, `eslint` + `typescript-eslint` + React hooks /
refresh plugins, `@types/*`, `globals`.

Coming later, added only when needed:
- an EPUB renderer such as `epubjs` or `foliate-js` (M5; HTML/text first)
- `@supabase/supabase-js` (M6)

No global state library yet. React state + router are enough; we'll add
something like Zustand only if cross-screen state becomes painful (likely
bookmarks + audio player in M5).

## 6. First 3D assets needed (Milestone 2)

All CC0 unless noted, so no attribution or licence risk:

| Need | Candidate sources |
| --- | --- |
| Avatar with idle/walk/run animations | Quaternius (Universal Base Characters / animated characters), Kenney character packs |
| Medieval houses, walls, market stalls, well/fountain | Kenney fantasy town kit, Quaternius medieval village packs |
| Trees, bushes, rocks | Quaternius nature packs, Kenney nature kit |
| Lanterns, benches, barrels, signs | Kenney / Quaternius props |
| Modern buildings + street furniture (M3) | Kenney city kits |
| Futuristic buildings (M3) | Kenney space/sci-fi kits, Quaternius sci-fi packs |
| Ground textures (cobblestone, grass, paving) | ambientCG / Poly Haven (CC0) |

Asset rules: GLB only, recorded in the world's `assets` manifest with source +
licence, textures ≤1K for props / ≤2K for hero pieces, run through
`gltf-transform` (dedupe, KTX2/Basis or WebP textures, meshopt) before commit.

## 7. Milestone plan

| # | Milestone | Main output |
| --- | --- | --- |
| 1 | Foundation ✅ | Tooling, engine host, world config system, intro, world selection, placeholder town for all 3 worlds |
| 2 | Playable fantasy world (code ✅, models pending) | Avatar, third-person follow camera, WASD + mouse, collisions, GLB town, door prompts |
| 3 | All three worlds | Modern + futuristic asset sets on the same layout and systems |
| 4 | Buildings | Reusable interior scene, enter/exit transitions, three interiors |
| 5 | Content | Book reader, audio player, gallery viewer, attribution, local bookmarks |
| 6 | Backend | Supabase auth, profiles, bookmark sync, content tables with rights + approval, admin view |
| 7 | Test + optimise | Cross-browser, performance budget, smaller screens, bug fixing |

## 8. Technical risks

1. **Art quality**: free packs from different authors clash. Mitigation: pick one
   primary pack family per world; unify with shared palette/lighting.
2. **Movement feel**: camera clipping, getting stuck on geometry. Mitigation:
   invisible simplified collider meshes instead of colliding with visual meshes.
3. **Bundle and memory size**: Babylon + models + media. Mitigation: lazy
   routes, per-scene disposal, compressed GLB/KTX2, budgets checked in M7.
4. **Low-end devices / no WebGL**: a 2D browse mode for the three buildings
   (WebGL check already in place, currently shows a message).
5. **Licensing**: the rights model exists from day one; `isPubliclyVisible`
   hides anything not approved, not hostable/streamable, or territory-restricted
   (fails closed when territory is unknown). Placeholder content is flagged with
   `isPlaceholder`.
6. **Music sourcing**: hardest content to license; start with CC0 + clearly
   labelled demo tracks.
7. **Usage limits on the build itself (Pro plan)**: work one milestone per chat;
   `PROGRESS.md` is the hand-off between sessions.

## 9. Effort estimate

Roughly 6–9 weeks of part-time sessions on a Pro plan for the whole MVP; a rough
walkable fantasy town (end of M2) in about 2–3 weeks.
