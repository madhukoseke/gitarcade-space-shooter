# Testing

## Unit and integration (Vitest)

```bash
pnpm test
```

173 tests in `src/tests/`, all running in Node with no browser:

| File | Covers |
| --- | --- |
| `validation.test.ts` | Username and profile-URL normalisation, rejected inputs |
| `generation.test.ts` | Level mapping, formation layout, sectors, waves, patrols, difficulty caps, seed reproducibility |
| `systems.test.ts` | Swept collisions, scoring and combos, rating, phase transitions |
| `engine.test.ts` | Movement and bounds, dash, shooting, plasma, Code Storm, damage rules, lives, power-ups, determinism, fixed step, restart, an idle loss, and bot playthroughs to victory in landscape and portrait |
| `improvements.test.ts` | Peak Day selection and fixed health, generator v2 seeds, difficulty-mode caps and damage scaling, Relaxed and Hard bot playthroughs, kill-event metadata, hit-stop, dive bullet cap, auto-fire targeting, gamepad mapping and Start edge, personal-best storage (including corrupt and blocked storage), share links |
| `replay.test.ts` | Deterministic math, input quantization, replay codec (including the worst-case size), record → replay, tampering, versions, verification speed |
| `leaderboard.test.ts` | Callsigns, calendar signatures (tampering, expiry, wrong user or secret), memory and Upstash stores (mocked `fetch`), run verification (server score, unfinished, padded and foreign replays, versions), `/api/leaderboard` (submit, read, size cap, rate limit, off on Vercel without config), signed calendars from the contributions route, callsign filter, admin removal and bans |
| `github.test.ts` | Client and route with mocked `fetch`: success, unknown user, rate limits, bad token, timeout, malformed and partial responses, empty history, caching, missing token, per-client limit, demo fallback |

The playthrough tests use a simple scripted pilot (`botInput` in `helpers.ts`) that aims, sidesteps and uses the special. It is not frame-perfect, so a win shows the game can be finished without perfect play.

## End-to-end (Playwright)

```bash
pnpm exec playwright install chromium   # once
pnpm test:e2e
```

The suite builds the app with `NEXT_PUBLIC_E2E=1`, starts it on port 3311 and runs fourteen tests. `e2e/game.spec.ts`:

1. Landing page validation and the How to play dialog.
2. Unknown user → friendly error → demo.
3. A full session: enter a profile URL, generate, load the battlefield, start, move, fire, destroy enemies, pause and resume, restart, reach game over, share (copy text, download image), play again.
4. Touch layout: joystick and buttons visible, fire button works, pause works, the page does not scroll.
5. Result screen: calendar recap, "New personal best" then the gap on the next run, share text links to `/play/<user>`.
6. Choosing Hard on the briefing applies to the run.
7. Auto-fire on touch fires with nothing pressed.
8. `?debug=1` shows the overlay; draw calls during combat stay within 60 (46 measured on the low preset).
9. `/play/<user>/opengraph-image` returns a PNG.

`e2e/launch.spec.ts` (launch blockers):

- A malformed profile URL (`/play/%25E0`) shows "Unknown pilot", and its social image still renders.
- Social images send CDN cache headers: one day for stable images, five minutes for a placeholder after a GitHub failure.
- Unknown pages show the branded 404 with status 404.

`e2e/replay.spec.ts` plays a run with the keyboard and re-simulates it in Node, requiring a bit-identical result. CI also runs it in WebKit and Firefox (the `replay-engines` job); locally:

```bash
pnpm exec playwright install webkit firefox   # once
E2E_ALL_BROWSERS=1 pnpm test:e2e e2e/replay.spec.ts --project webkit --project firefox
```

Headless Firefox has no WebGL on a machine without a GPU (the game shows its "3D graphics unavailable" screen). On Linux without a GPU, run it headed under a virtual display, as CI does:

```bash
E2E_ALL_BROWSERS=1 E2E_FIREFOX_HEADED=1 xvfb-run -a pnpm test:e2e e2e/replay.spec.ts --project webkit --project firefox
```

`e2e/leaderboard.spec.ts` (real server, in-memory store):

- A run ended through the debug handle can't be reproduced, so it isn't ranked and the form locks.
- A finished bot run recorded in Node is submitted through the result screen, verified, ranked and highlighted; the callsign is remembered.
- Mocked live data has no server signature, so the result screen says ranking isn't available.

`e2e/board.spec.ts`: the demo leaderboard page lists verified runs per difficulty (arrow keys switch tabs, the player's callsign is highlighted), the briefing links to a profile's board, and an invalid name is not found.

`e2e/robustness.spec.ts`: the READY countdown holds while the window is unfocused and restarts on return; losing focus mid-run pauses; rotating to the other orientation pauses, resizing within one doesn't.

`e2e/no-webgl.spec.ts` runs Chromium with WebGL disabled:

- The landing page keeps the static poster and the username form still works.
- `/demo` and `/play/<user>` show "3D graphics unavailable" instead of crashing.

GitHub is mocked with `page.route` (`e2e/fixtures.ts`), so the run is deterministic and needs no token.

## Limitations

- WebGL runs on SwiftShader (software rendering) at roughly 10 frames a second. That is enough to prove the game works, and says nothing about real performance.
- Game over is forced through the debug handle rather than by losing three lives through play. The lives logic itself is covered in `engine.test.ts`.
- The live GitHub API is never called by the tests.
- Audio output is not asserted.
- Touch is emulated; no physical devices are used.
