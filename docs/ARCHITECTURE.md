# Human Internet: Architecture

Status: Milestone 1 (technical foundation) complete. This document records the
decisions behind the foundation and the plan for what comes next.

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

Physics: Babylon's built-in collision system is enough for walking around a
town. We are not adding Havok/Ammo unless we need real physics later.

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
- `src/features/town/townLayout.ts`: where buildings, plaza, paths and spawn
  point are. Same for every world, so navigation and interactions behave the same.
- `src/features/town/createTownScene.ts`: builds the town from layout + world
  config.
- `src/engine/core/EngineHost.ts`: owns the Babylon engine and exactly one active
  scene; loading a scene disposes the previous one (frees GPU memory when
  switching worlds or entering/leaving interiors).

From Milestone 2 the world config will also carry GLB asset keys (e.g.
`house_small`, `lamp`, `tree`) mapped to world-specific models, while the
placement stays shared.

## 3. Folder structure

```
src/
  app/              App root and routes
  components/       Shared UI (messages, error pages)
  content/          Content/rights logic (visibility, attribution)
  engine/
    babylon.ts      The only Babylon import point (tree-shaking)
    core/           EngineHost + React hook binding it to a canvas
    scene/          ManagedScene / SceneFactory contracts
  features/
    intro/          Landing screen
    world-selection/World picker
    town/           Town layout, scene builder, world page
  services/         Persistence (preferences now; Supabase later)
  styles/           Tailwind entry + theme tokens
  types/            Shared TypeScript types (world, content/rights)
  utils/            Small helpers (colour, seeded random, WebGL check)
  worlds/           World configs + registry
```

Planned folders appear when there is code for them (`engine/controls`,
`engine/camera`, `engine/interactions`, `features/library`, `features/music-room`,
`features/gallery`, `features/bookmarks`) rather than as empty placeholders.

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

Runtime: `react`, `react-dom`, `react-router` (v7), `@babylonjs/core`.

Dev: `vite`, `@vitejs/plugin-react`, `typescript`, `tailwindcss` +
`@tailwindcss/vite`, `vitest`, `eslint` + `typescript-eslint` + React hooks /
refresh plugins, `@types/*`, `globals`.

Coming later, added only when needed:
- `@babylonjs/loaders` (M2, GLB models)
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
| 2 | Playable fantasy world | Avatar, third-person follow camera, WASD + mouse, collisions, GLB town, door prompts |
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
