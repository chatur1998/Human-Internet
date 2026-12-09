# Human Internet

A curated 3D town for discovering human-made books, music and art. You pick a
world (medieval fantasy, modern, or futuristic), walk around, and step into the
Library, Music Room and Gallery. No feeds, no algorithm.

**Status:** Milestone 1 (foundation) of 7. See [`PROGRESS.md`](PROGRESS.md) and
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Run it locally

Requires Node.js 20.19+ (LTS recommended) and Git.

```bash
git clone https://github.com/chatur1998/human-internet.git
cd human-internet
npm install
npm run dev
```

Open http://localhost:5173.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Typecheck + production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run check` | Typecheck + lint + unit tests |
| `npm test` | Unit tests (Vitest) |

## Stack

React 19 · TypeScript · Vite · Tailwind CSS v4 · Babylon.js · React Router.
Planned: Supabase (auth, bookmarks, content metadata), Cloudflare R2 (media),
Vercel or Cloudflare Pages (hosting).

## Content and licensing

Every content item carries a rights record (licence, permissions, territory
restrictions, evidence, approval status). Only approved items are shown. See
`src/types/content.ts` and `src/content/rights.ts`.

## Secrets

Copy `.env.example` to `.env.local` when needed. `.env*` files are git-ignored.
Never put server-only keys in `VITE_` variables, because those ship to the browser.
