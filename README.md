# Commitfall: Space Shooter

**Your contributions. Your battlefield.**

A browser 3D arcade shooter generated from a GitHub contribution calendar. Enter a username, watch the contribution graph turn into an enemy fleet, then fight through it sector by sector and face the boss, *Merge Conflict*.

- Every active day on the calendar becomes one enemy ship, placed where its square sits on the graph (week on X, weekday on Y).
- Contribution level decides the enemy class: drone, scout, armored fighter, elite.
- The year is split into four-week sectors (about 13), followed by a three-phase boss.
- Laser, Plasma Blast, dash, the Code Storm special, shields, lives, power-ups, combos, pause, restart, share card.
- A leaderboard per battlefield and difficulty. Every submitted run is replayed on the server, and only the score the server computes is ranked.
- Keyboard on desktop, virtual joystick and buttons on touch devices.

GitHub's calendar counts qualifying activity. It is not a record of everything a developer has built, and the game does not present it as one.

## Requirements

- Node.js 22 or newer
- pnpm 10 (`corepack enable` provides it)

## Install

```bash
pnpm install
```

## Configure the GitHub token

Real profiles need a server-side token for GitHub's GraphQL API.

1. Create a token at <https://github.com/settings/tokens>: a classic token with the `read:user` scope, or a fine-grained token with no extra permissions.
2. Copy `.env.example` to `.env.local` and set `GITHUB_TOKEN`.
3. Optional: set `NEXT_PUBLIC_SITE_URL` to the public URL so social-preview images get absolute links. On Vercel the production domain is used automatically.

The token is read only in the API route on the server. Never rename it with a `NEXT_PUBLIC_` prefix. Without a token the app still runs: `/demo` works, and real usernames show a friendly error that links to the demo.

## Configure the leaderboard (optional)

Set `LEADERBOARD_SECRET` (any long random string, e.g. `openssl rand -base64 32`) and an Upstash Redis database (`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, or the `KV_REST_API_*` variables from Vercel's Redis integration). Locally both are optional: a random secret and an in-memory board are used. On Vercel the leaderboard stays off until both are set. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#leaderboard).

## Run locally

```bash
pnpm dev
```

Open <http://localhost:3000>. `/demo` plays with simulated data (labelled as such) and needs no token.

## Tests

```bash
pnpm test        # Vitest: generation, scoring, collisions, engine, GitHub route (mocked)
pnpm test:e2e    # Playwright: builds, starts the app, plays through a session
pnpm lint
pnpm typecheck
```

The end-to-end suite needs Chromium once: `pnpm exec playwright install chromium`. See [docs/TESTING.md](docs/TESTING.md).

## Production build

```bash
pnpm build
pnpm start
```

## Deploy

The app is a standard Next.js App Router project and deploys to Vercel without extra configuration:

1. Import the repository in Vercel (or run `vercel` from the project folder).
2. Add `GITHUB_TOKEN` as a server environment variable for Production and Preview.
3. Deploy.

Any Node host that can run `pnpm build && pnpm start` also works. Details in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

Before a public launch, work through [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md).

## Controls

| Key | Action |
| --- | --- |
| W A S D / arrow keys | Move |
| Space | Laser Cannon (hold) |
| Q (or F) | Plasma Blast |
| Shift | Dash |
| E | Code Storm (needs full energy) |
| Esc (or P) | Pause |

Gamepads (standard mapping) work too: left stick or d-pad moves, A fires, B is Plasma, X or LT dashes, Y or RT is Code Storm, Start pauses. Auto-fire (pause menu) fires the laser whenever an enemy is lined up; it is on by default on touch devices.

Pick **Relaxed**, **Normal** or **Hard** on the briefing screen. Your best score per profile and difficulty is kept in this browser only.

## Performance overlay

Add `?debug=1` to any game URL (for example `/demo?debug=1`) to show FPS, p50/p95 frame time, draw calls, triangles and live entity counts. Use it on your own hardware: automated runs use software WebGL and say nothing about real frame rates.

## Known limitations

- **Real GitHub data has not been exercised against the live API in this repository's test runs.** The route, client and normalisation are covered with mocked responses; add a token and try a username to confirm on your machine.
- **Frame rate has not been profiled on real GPUs.** Automated runs use software WebGL, which is far slower than a real device. The renderer uses instancing and pooling throughout, but the 60 FPS desktop and 30 FPS mobile targets are unverified.
- **Touch controls are verified in an emulated mobile browser only**, not on physical phones.
- The API rate limit and response cache are in memory per server instance. On serverless hosts each instance has its own counters; the CDN `Cache-Control` header does the shared caching.
- Sound effects are synthesised. There is no music.
- One boss and no accounts. Leaderboard callsigns pass a basic word filter; anything else is taken down by hand with an admin request (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#leaderboard)). Replays prove a run followed the game's rules, not that a person played it.
- The leaderboard's rate limit is per server instance; add an edge rule for `/api/leaderboard` in production.
- Rotating a phone mid-run pauses the game; the arena keeps the layout chosen at launch and letterboxes it, even after a restart.

## Attribution

Concept and contribution-mapping ideas come from [czl9707/gh-space-shooter](https://github.com/czl9707/gh-space-shooter) by Zane Chen (MIT), which renders a contribution graph as a GIF. The GraphQL query shape, the 0-4 level mapping, the week/weekday grid mapping and the column/row/random orderings were adapted to TypeScript; the interactive game is new. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [docs/CONTRIBUTION_MAPPING.md](docs/CONTRIBUTION_MAPPING.md).

This is a fan project and is not affiliated with GitHub.

## License

Commitfall is licensed under the [MIT License](LICENSE). Third-party attributions
and license details are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
