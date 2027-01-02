# Development

## Setup

```bash
pnpm install
cp .env.example .env.local   # then set GITHUB_TOKEN (optional for /demo)
pnpm dev
```

## Scripts

| Script | Purpose |
| --- | --- |
| `pnpm dev` | Dev server with Turbopack |
| `pnpm build` / `pnpm start` | Production build and server |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | `tsc --noEmit` (strict) |
| `pnpm test` | Vitest unit and integration tests |
| `pnpm test:e2e` | Playwright end-to-end tests |

## Where things go

- A balance change: `src/game/core/GameConfig.ts`. Nothing else should hold gameplay numbers.
- A new gameplay rule: a function in `src/game/systems/`, called from `GameEngine.step`. Add a test in `src/tests/engine.test.ts`.
- A change to how calendars become enemies: `src/game/generation/`, and bump `GENERATOR_VERSION` so old seeds are not compared with new ones.
- A new visual: a component in `src/components/game/` that reads the engine in `useFrame`. Do not put game state in React state.

## Conventions

- `src/game/**` must not import React or Three.js.
- No allocation inside `step()` or `useFrame` callbacks. Reuse a scratch `Object3D`/`Color` and the pools.
- The lint rule `react-hooks/immutability` is on. Mutable scratch data goes in refs; engine, input and camera-rig changes go through their methods (`setFleetReveal`, `setEnabled`, `rig.set`).
- Next.js 16 with Cache Components: dynamic route params are read inside a `<Suspense>` boundary (see `src/app/play/[username]/page.tsx`).

## Logs

Server code logs one JSON object per line (`src/lib/server/log.ts`), so host logs can be filtered by field:

| `event` | From | Fields |
| --- | --- | --- |
| `api` | `/api/github/contributions` | `username`, `status`, `code`, `cache` (`hit`/`miss`, in-memory), `ms` |
| `leaderboard_submit` | `POST /api/leaderboard` | `outcome` (`ranked`/`rejected`/`store_error`), `code`, `mode`, `score`, `rank`, `ms` |
| `leaderboard_read`, `leaderboard_remove` | `GET` / `DELETE /api/leaderboard` | `outcome`, `detail` |
| `leaderboard_ban` | `/api/leaderboard/bans` | `action` (`list`, `ban`, `unban`), `callsign`, `outcome`, `detail` |
| `server_error` | `onRequestError` in `src/instrumentation.ts` | `method`, `path` (no query), `route`, `routeType`, `name`, `message`, `digest`, first stack lines |
| `client_error` | `/api/client-errors`, sent by the error pages and the 3D canvas boundary | `kind` (`page`/`root`/`canvas`), `name`, `message`, `digest`, `path`, `browser` |

Headers, tokens and IP addresses are never logged. The older `[github] NO_TOKEN`-style lines stay for the startup and token checks.

## Debug handle

In dev builds, and in production builds made with `NEXT_PUBLIC_E2E=1`, the game page exposes `window.__COMMITFALL__ = { engine, store }`. The end-to-end tests use it to read state and to end a run (`engine.debugKillPlayer()`). It is absent from normal production builds.

## Deployment

Vercel: import the repository, set `GITHUB_TOKEN` for Production and Preview, and for the leaderboard set `LEADERBOARD_SECRET` and connect an Upstash Redis database (Vercel's Redis integration sets `KV_REST_API_URL` / `KV_REST_API_TOKEN`; `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` work too). Without those two the game works and the leaderboard is off. The API routes run on the default Node.js runtime.

Other hosts: `pnpm build && pnpm start` behind HTTPS. Set `LEADERBOARD_SECRET` and the Upstash variables there too: without them the leaderboard falls back to a per-process secret and an in-memory board that a restart wipes. Forward the client address in `X-Forwarded-For` so the rate limiter can tell clients apart. Do not set `NEXT_PUBLIC_E2E` in production.
