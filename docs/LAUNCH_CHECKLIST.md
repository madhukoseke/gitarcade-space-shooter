# Launch checklist

Audit date: 2026-11-28, branch `improvements-deep-dive`. Covers security, production readiness, performance, accessibility and mobile. Each item names the file to change and how to check it.

**Current state (after the P0 fixes on 2026-11-28):** lint, typecheck, 116 unit tests, production build and 14 Playwright tests pass. `pnpm audit --prod` finds no known vulnerabilities. No secrets are tracked or in git history. The checklist below lists what still stands between this branch and a public launch.

**After the P1 pass (2026-11-28):** lint, typecheck, 130 unit tests, production build and 22 Playwright tests pass. The P1 items left open are owner decisions or Vercel dashboard steps.

Priorities:

- **P0, blocker:** do before the site is public.
- **P1, launch:** do before announcing it (sharing on social, Show HN, etc.).
- **P2, after launch:** do in the first weeks.

---

## P0: Blockers

### Code and release state

- [x] **Commit the work.** *Done: merged in PRs #1-#3.*
- [x] **Sync with `origin/main`.** *Done.*
- [x] **Open a PR, let CI pass, merge to `main`.** Deploy only from `main`.

### Crashes

- [x] **Bad URLs give a 500.** *Fixed: `normalizeRouteUsername` in `src/lib/github/validation.ts`.* `/play/%E0` throws `URIError: URI malformed`, and the social image route returns HTTP 500.
  - Fix: wrap `decodeURIComponent` in try/catch and treat failure as an invalid name. Locations: `src/app/play/[username]/page.tsx:9`, `:28` and `src/app/play/[username]/opengraph-image.tsx:51`.
  - Check: add a unit test, and an e2e test that `/play/%E0` shows the "Unknown pilot" page. *Done: `src/tests/launch.test.ts`, `e2e/launch.spec.ts`.*
  - Known limit: a path with raw invalid bytes (`/play/%E0` sent literally, rather than `/play/%25E0` as a browser sends it) fails inside Next's router before any app code and returns a bare 500. Only hand-crafted requests do this; catching it would need a `proxy.ts` on every `/play` request, which isn't worth the cost.
- [x] **No WebGL means a blank error page.** *Fixed: `src/components/game/webgl.ts`, `CanvasBoundary.tsx`, `src/components/ui/WebGLRequired.tsx`.* Verified with WebGL disabled: both `/` and `/demo` show only "This page couldn't load". On the landing page this also removes the username form.
  - Fix:
    - Detect WebGL (`getContext("webgl2") || getContext("webgl")`) before mounting the canvas.
    - Wrap `GameCanvas` in an error boundary. The landing page falls back to `PreviewPoster`; `/play` and `/demo` show a "WebGL is required. Try another browser or turn on hardware acceleration" panel with a link back.
    - Files: `src/components/game/GameCanvas.tsx`, `src/components/landing/GamePreview.tsx`, `src/components/game/GameClient.tsx`.
  - Check: add an e2e test with `--disable-webgl` asserting the username form still works and the fallback panel appears. *Done: `e2e/no-webgl.spec.ts`.*
- [x] **Add app-level error pages:** `src/app/error.tsx` (client, with "Try again" and "Play the demo"), `src/app/global-error.tsx`, `src/app/not-found.tsx`. Today a 404 is the default unstyled page.

### GitHub token quota and cost

Every unseen username costs one GitHub GraphQL call. The token has about 5,000 points per hour, and when it runs out, live mode breaks for everyone.

- [x] **Cache the social image.** *Fixed: real calendars are cached 1 day at the CDN (7 days stale-while-revalidate); placeholders after a GitHub failure 5 minutes.* `/play/<name>/opengraph-image` is dynamic, sends `max-age=0`, has no rate limit, and calls GitHub directly. Every crawler or link-unfurl hit runs a function, renders an image and may spend quota.
  - Fix: pass `headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" }` to `ImageResponse`, or cache the data fetch with `"use cache"` + `cacheLife("hours")`. Read `node_modules/next/dist/docs/` for both first; this Next version differs from older ones.
  - Also make sure a placeholder image shown during a GitHub outage is cached briefly (minutes), not for a day.
- [ ] **Add rate limits at the edge.** *(Your step: Vercel dashboard → Firewall.)* The in-memory limiter (`src/lib/github/rateLimit.ts`) is per server instance, so on Vercel it is best-effort. Add Vercel Firewall rate-limit rules for `/api/github/*` and `/play/*/opengraph-image`, for example 30 requests per minute per IP, and a tighter one for `POST /api/leaderboard` (each submission re-runs the game, up to ~0.3 s of CPU), for example 6 per minute per IP.
- [x] **Cache "user not found" briefly** *(fixed: in memory and at the CDN, 5 minutes)* (about 5 minutes) in `src/lib/github/contributions.ts`, so bots probing random names don't spend a call each time.

### Photosensitivity (WCAG 2.3.1, three flashes)

- [x] **Boss hit flash.** *Fixed: a brightness bump in the boss's own colours, at most 3 per second, off with reduced effects.* Every hit turns all 12 boss blocks pure white for 0.1 s (`src/components/game/Boss.tsx:95,108-109`). The laser fires every 0.14 s, so sustained fire flashes a large area of the screen at about 7 Hz, amplified by bloom. No setting turns it off.
  - Fix: replace the white swap with a small brightness bump (emissive +0.3) or an outline, rate-limited to 3 Hz or less. With reduced effects on, no flash at all.
- [x] **Dive warning strobe.** *Fixed: steady highlight.* `Math.floor(e.timer * 20) % 2` flashes the diving ship at 10 Hz (`src/components/game/EnemyFleet.tsx:87`).
  - Fix: use a steady highlight plus a small scale-up, or flash at 3 Hz or less.
- [x] **Other strobes.** *Fixed: shared limits in `src/components/game/flash.ts`.* Player invulnerability blink is 9 Hz (`PlayerShip.tsx:30`), the boss beam warning is 5 Hz (`Boss.tsx:127`), and the enemy hit flash (`EnemyFleet.tsx:84,90`). Slow each to 3 Hz or less and make them steady when reduced effects is on.
- [x] **Follow the OS setting.** Default `reducedEffects` to the OS `prefers-reduced-motion` setting on first visit (`src/stores/settingsStore.ts:30`; it is `false` today).

---

## P1: Before announcing

### Security headers

- [x] **Add `headers()` in `next.config.ts`.** *Done: all six headers on every path, `poweredByHeader: false`, CSP shipped as `Content-Security-Policy-Report-Only`. No reports on `/`, `/demo`, `/play/<name>` or `/privacy` (`e2e/hardening.spec.ts` fails on any). `upgrade-insecure-requests` is left out until enforcing, since browsers ignore it with a warning in a report-only policy. zod runs `jitless` so its `new Function` probe no longer trips the policy.* Ship the CSP as `Content-Security-Policy-Report-Only` first, check the console on `/`, `/demo`, `/play/<you>` and the share flow, then switch it to enforcing.

```ts
const isDev = process.env.NODE_ENV !== "production";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://avatars.githubusercontent.com",
  "font-src 'self'",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

// in nextConfig:
async headers() {
  return [{
    source: "/:path*",
    headers: [
      { key: "Content-Security-Policy", value: csp },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    ],
  }];
},
poweredByHeader: false,
```

Nonce-based CSP would make every page dynamic and break the static shells from Cache Components, so `'unsafe-inline'` is the practical choice here.

- [ ] **Switch the CSP to enforcing.** After a few days on production with no reports (also try the share flow and a real avatar), set `ENFORCE_CSP = true` in `next.config.ts`. That also adds `upgrade-insecure-requests`.

- [x] **Tighten the avatar check.** *Done: `isGitHubAvatarUrl` in `src/lib/github/validation.ts` (https and host `avatars.githubusercontent.com` only), used by the server and the client schema; the client drops any other URL instead of failing the profile.* It is `endsWith("githubusercontent.com")`; use `host === "avatars.githubusercontent.com"`. Also restrict `avatarUrl` in the client schema (`src/lib/github/validation.ts:77`) to `https:`.
- [x] **Validate persisted settings.** *Done: `sanitizeSettings` in `src/stores/settingsStore.ts`, applied through persist's `merge`; bad fields fall back to defaults.* Settings loaded from localStorage are cast without checks (`src/stores/settingsStore.ts:44`). Clamp `volume`, and check `difficulty`, `quality` and `autoFire` against their allowed values.
- [ ] **Keep the test flag out of production.** Confirm `NEXT_PUBLIC_E2E` is **not** set in Vercel; it exposes the debug handle.

### SEO and sharing

- [x] **Root social image.** *Done: static `src/app/opengraph-image.tsx`, `openGraph` and `twitter` in the root metadata. Pages that set their own tags use `pageMetadata()` in `src/lib/site.ts`, because Next merges metadata shallowly.* The landing page has no `og:*` or `twitter:*` tags, and `/opengraph-image` returns 404. Add `src/app/opengraph-image.tsx` (static) and `openGraph` / `twitter: { card: "summary_large_image" }` in the root metadata (`src/app/layout.tsx`). This is the most-shared URL.
- [x] **Search engine files:** *Done; `/privacy` is listed too.*
  - `src/app/robots.ts`: allow `/` and `/demo`, disallow `/api/`.
  - `src/app/sitemap.ts`: list `/` and `/demo`.
  - `src/app/manifest.ts`: add a web app manifest.
- [x] **Icons.** *Done: new `favicon.ico`, `icon.svg`, `apple-icon.png`, and 192/512 PNGs in `public/` for the manifest.* Replace the default create-next-app `favicon.ico`, and add `src/app/icon.svg` (or `.png`) and `apple-icon.png`.
- [x] **Canonical URLs.** *Done per route (`/`, `/demo`, `/play/<name>`, `/privacy`). Not set in the root layout: every route would inherit `/` as its canonical.* Set `alternates: { canonical: "/" }` in the root metadata and per route.
- [x] **Real 404 for invalid names.** *Done: `notFound()` plus `src/app/play/[username]/not-found.tsx` ("Unknown pilot"). The page is a partial prerender, so the response has usually started streaming and keeps status 200; Next adds `<meta name="robots" content="noindex">` either way, which is what keeps it out of search results.* `/play/a--b` returns 200 with "Unknown pilot". Call `notFound()` for invalid names so crawlers don't index soft 404s.

### Branding and legal

- [x] **Don't use "GitHub" in the product name.** *Done: the heading reads "Commitfall: Space Shooter", with "Built from your GitHub contribution graph." under it.* The landing heading reads "GitHub Space Shooter" (`src/components/landing/Hero.tsx:26-27`). GitHub's trademark policy doesn't allow "GitHub" in a product name. Use "Commitfall: Space Shooter" and use GitHub only descriptively ("built from your GitHub contribution graph"). The "not affiliated" footer is good; keep it.
- [x] **Decide on the name.** *Done 2027-01-02: renamed from "GitArcade" to "Commitfall".* "Git" is a trademark of the Software Freedom Conservancy, whose policy covers names that blend in "Git", and gitarcade.com was already registered. A quick search found no game called Commitfall; that is not legal clearance. Still to do: register the domain and rename the GitHub repository (then update the links in `src/app/privacy/page.tsx` and below).
- [x] **Privacy note.** *Done: `src/app/privacy/page.tsx`, linked from the landing footer.* Add a short `/privacy` page or footer note. It should say:
  - No accounts, no cookies, no analytics (update if analytics are added).
  - Settings and personal bests are stored only in this browser's localStorage.
  - Only public GitHub profile data is fetched, server-side, and cached for up to 1 hour.
  - The host (Vercel) keeps standard request logs, which include IP addresses.
- [x] **Fix THIRD_PARTY_NOTICES.md.** *Done.* Remove Drei (line 38; no longer a dependency). Add the Orbitron and Geist Mono fonts (SIL OFL 1.1) and postprocessing (MIT).
- [ ] **LICENSE holder.** Optionally replace "Commitfall contributors" with your legal name.

### Accessibility and mobile

- [x] **Focus in dialogs.** *Done: `useInertBackground` (`src/components/ui/useInertBackground.ts`) sets `inert` on everything outside the pause and result overlays, and Tab / Shift+Tab wrap inside them.* The pause and result dialogs don't trap focus: Tab escapes to the HUD behind them (`src/components/ui/PauseMenu.tsx:81`, `src/components/ui/ResultScreen.tsx:171`). Use native `<dialog>` with `showModal()`, or set `inert` on everything else.
- [x] **Escape in settings.** *Done: Escape is ignored only in text fields now; P still is in any form control.* Escape doesn't resume while a select or checkbox in the pause menu has focus (`src/game/core/InputManager.ts:104-109`). Let Escape through for those elements.
- [x] **Focus "Skip intro"** *(done)* after Launch (`src/components/ui/Briefing.tsx:40`). Today focus falls to `<body>`.
- [x] **Briefing in landscape phones.** *Done: scrolls within the viewport; a `short:` variant (`max-height: 480px`, in `globals.css`) tightens spacing. Checked at 640×360.* At 640×360 the briefing is cut off at the top and can't be scrolled. Add `max-h-[calc(100dvh-1rem)] overflow-y-auto` and a compact layout for heights under 480 px.
- [x] **Touch targets of at least 44 px:** *Done: pause button and menu rows 44 px, checkboxes 24 px inside 44 px label rows, slider 44 px tall with a 24 px thumb (`.range`).*
  - the touch Pause button is 35×36 (`src/components/ui/GameHUD.tsx:135`);
  - pause-menu rows are 32 px;
  - checkboxes are 20 px;
  - the volume slider thumb is 16 px.
- [x] **Sound controls.** *Done: `src/components/ui/MuteButton.tsx` in the HUD and briefing; M toggles while one is shown.* Add a mute button (and an M key) to the HUD and briefing; today mute is only in the pause menu.
- [x] **iOS audio after a call.** *Done; not yet checked on a real iPhone.* After a call or Siri, iOS leaves audio "interrupted" and the game stays silent. Resume whenever the state isn't `"running"` (`src/lib/audio/AudioManager.ts:76-78`).
- [x] **Share-card download.** *Done.* Delay `URL.revokeObjectURL` by about 1 s (`src/components/ui/ResultScreen.tsx:46-48`); Safari and Firefox can cancel the download.

### Performance

- [x] **Graphics context lost.** *Done in `GameCanvas`: on loss the game pauses and a "Graphics reset" panel offers "Tap to continue"; on restore (or the tap) the canvas remounts. Not yet checked on a real iPhone.* Mobile Safari can drop the WebGL context when the app is backgrounded. Listen for `webglcontextlost`/`webglcontextrestored` in `GameCanvas` `onCreated`: pause and show "Graphics reset, tap to continue", and remount the canvas on restore.
- [x] **Stop rendering when nothing moves.** *Done: the preview renders `"never"` off-screen and `"demand"` (one still frame) under reduced motion (checked: 0 draw calls while scrolled away); the game uses `"demand"` while paused or on the result screen.*
  - Landing preview: render only while visible; keep the observer attached and set `frameloop` to `"never"` when off-screen or under reduced motion (`src/components/landing/GamePreview.tsx:46,67`).
  - Game: use `frameloop="demand"` while paused or on the result screen.
- [x] **Automatic quality step-down.** *Done: `src/components/game/perfTier.ts`, only for the "Auto" setting; the tier is stored in localStorage (`commitfall-perf-tier`).* "Auto" picks quality once from device hints, so an integrated-GPU laptop gets bloom at 2× pixel ratio. Watch frame time: if it stays above about 20 ms for 2 s, lower the pixel ratio to 1, then turn bloom off. Remember the result.
- [x] **Antialias with bloom.** *Done: `antialias` is off when bloom is on (the composer keeps `multisampling={0}`); the landing preview uses `powerPreference: "default"`. If high quality looks jagged on 1× screens, try `multisampling={4}`.* Antialias is on with bloom, but `EffectComposer multisampling={0}` throws the MSAA away (`src/components/game/GameScene.tsx:68`, `src/components/game/GameCanvas.tsx:41`). Set `antialias: false` when bloom is on, or give the composer `multisampling={4}`. Also use `powerPreference: "default"` for the landing preview.
- [x] **Smaller first load on /play.** It loads 343 KB gzipped up front; the landing page loads 226 KB. *Now 220 KB on `/play` (no three.js before the canvas) and about 148 KB on `/`, measured as gzipped JS on `next start`. `GameCanvas` now starts downloading on mount, in parallel with the GitHub fetch.*
  - *Done.* `src/components/game/TagLayer.ts:2` imports three's `Vector3`, which pulls the three core into the first load. Move `shortDate` into a plain util and keep `three` out of the HUD path.
  - *Done (`GameClient.tsx`; checked by `e2e/launch.spec.ts`).* Start `import("./GameCanvas")` on mount so it downloads during the GitHub fetch.
  - *Done (`src/components/landing/PreviewCanvas.tsx`, `src/lib/github/username.ts`).* On the landing page, create the engine inside the lazily loaded preview module, and replace zod in `UsernameInput` with the plain regex.

### Deployment (Vercel)

- [ ] **Create the GitHub token.** Use a fine-grained token with no extra permissions (public data only), ideally from a separate bot account so its quota is separate from yours. Note its expiry date in your calendar.
- [ ] **Create the Vercel project** from `madhukoseke/gitarcade-space-shooter`. Framework: Next.js. Install command: `pnpm install --frozen-lockfile`.
- [x] **Pin Node.** *Done.* Add `"engines": { "node": "22.x" }` and a `.nvmrc` containing `22`, and bump `@types/node` to `^22` to match CI.
- [ ] **Set environment variables:**
  - `GITHUB_TOKEN` in Production, and in Preview only if previews need live data. Never prefix it with `NEXT_PUBLIC_`.
  - `LEADERBOARD_SECRET`: a long random string (`openssl rand -base64 32`), different per environment. Rotating it invalidates calendars served in the last 48 hours for ranking, nothing else.
  - Leaderboard storage: add an Upstash Redis database (Vercel → Storage, or Marketplace). It sets `KV_REST_API_URL` / `KV_REST_API_TOKEN`; `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` work too. Use a separate database for Preview so test runs don't land on the production boards. Watch for `[leaderboard] NOT_CONFIGURED` in the startup logs.
  - Optional: `LEADERBOARD_ADMIN_TOKEN` (16+ random characters) to remove and ban callsigns, and `LEADERBOARD_BLOCKLIST` for extra blocked words. Keep the admin token out of chat and tickets; rotate it if it leaks.
  - `NEXT_PUBLIC_SITE_URL` set to the final `https://` domain.
- [ ] **Domain.** Add it in Vercel, set DNS and check HTTPS. Add HSTS `preload` only once the domain is final.
- [ ] **Firewall rules.** Add the rate limits from P0 in Vercel Firewall.
- [x] **Branch protection on `main`:** *Done 2026-12-25: both CI checks required, force-push and deletion blocked, admins included.* Require the CI check and no force-push. Only the Vercel production deploy runs from `main`.
- [x] **Alert when the token is missing or revoked.** *Done: `src/instrumentation.ts` logs `[github] NO_TOKEN: …` at startup.* Add `src/instrumentation.ts` that logs an error at startup when `VERCEL_ENV === "production"` and `GITHUB_TOKEN` is unset. Watch for `[github] NO_TOKEN` in logs; a revoked token maps to that code too.

### Observability

- [x] **Error reporting.** *Done without a third-party service: `onRequestError` in `src/instrumentation.ts` logs every server error as a `server_error` JSON line; the error pages and the 3D canvas boundary send `client_error` reports to `/api/client-errors`, which logs them the same way (with a coarse browser name). Your step: add a Vercel Log Drain (or a log-based alert) on those two events so someone hears about them. Sentry can still be added later if you want stack grouping.* Add server errors via `onRequestError` in `src/instrumentation.ts`, and client errors with Sentry or similar. WebGL crashes on unusual devices only show up this way.
- [ ] **Analytics (optional).** `@vercel/analytics` and `@vercel/speed-insights` are cookieless; if added, mention them in the privacy note.
- [x] **API logs.** *Done: `"event":"api"` lines from `/api/github/contributions` (username, status, error code, latency, in-memory cache hit or miss; CDN hits never reach the function), and `leaderboard_submit` / `leaderboard_read` / `leaderboard_remove` lines from the leaderboard.* Log one structured line per API request: username, status, latency, cache hit or miss.

---

## Launch-day runbook

1. Merge to `main` and wait for CI to pass.
2. Vercel production deploy finishes, then run the smoke test below on the production URL.
3. Announce only after the smoke test passes.

### Production smoke test

- [ ] `/` loads. The preview runs, and you can enter a username.
- [ ] `/play/<your-username>` loads real data (no "SIMULATED" badge) and the game plays to the result screen.
- [ ] `/play/<your-username>?debug=1` on a real laptop and a real phone: write down FPS and p95 frame time. There should be no hitch at the boss entrance or the first hit.
- [ ] `/demo` loads with no network calls to `/api/github`.
- [ ] Finish a `/demo` run and a `/play/<you>` run and submit both: each shows "Verified" and a rank, and the board survives a redeploy (it's in Redis, not memory).
- [ ] Unknown user, an invalid name like `a--b`, and `/play/%E0` all show friendly pages with no 500s.
- [ ] Response headers: `curl -I https://<domain>/` shows CSP, `X-Frame-Options` and HSTS.
- [ ] `curl -I "https://<domain>/api/github/contributions?username=<you>"` shows `s-maxage=3600`, and the second call is a CDN hit (`x-vercel-cache: HIT`).
- [ ] The social image renders on [opengraph.xyz](https://www.opengraph.xyz) (or the X, LinkedIn and Slack previews) for both `/` and `/play/<you>`.
- [ ] The Share button on the result screen copies text with the production URL, and Download saves a PNG on iOS Safari, Android Chrome and desktop Firefox.
- [ ] Gamepad works on one controller, if you have one.
- [ ] Browsers: Chrome, Safari (macOS and iOS), Firefox and Android Chrome. Also open one browser with hardware acceleration off and check that the fallback panel appears.

### Rollback

- Vercel → Deployments → previous production deploy → **Promote to Production** (instant).
- If the token is being drained, rotate `GITHUB_TOKEN` in Vercel and redeploy. Live mode shows the "not configured" screen with a demo link until it is back.

---

## P2: After launch

- [ ] **Shared cache and limiter.** If traffic grows, add an Upstash/Redis rate limiter with a global ceiling on GitHub calls, and a shared `"use cache"` around `getContributions`.
- [x] **Smaller preview chunk.** Mount the landing preview only on user intent when `navigator.connection.saveData` is set. *Done: with Data Saver on, the preview waits for a "Start live preview" tap (`GamePreview.tsx`).*
- [x] **Fewer per-frame allocations:** *Done: the knob is moved through a ref; the boss, intro and power-up frame loops use `for`.*
  - drive the joystick knob through a ref instead of React state (`src/components/ui/TouchControls.tsx:21`);
  - replace the `forEach` closures in render loops with `for` loops.
- [x] **Orientation change.** *Done: rotating to the other orientation mid-run pauses (`GameClient.tsx`). Rebuilding the arena on restart is still open: it means re-creating the engine and the canvas.* Pause on orientation change mid-run, or rebuild the arena on restart.
- [x] **Hidden tab during countdown.** *Done: the countdown holds while the tab is hidden or the window unfocused and restarts on return (`ReadyOverlay.tsx`); a run pauses on window blur. Covered by `e2e/robustness.spec.ts`.* Hold the READY countdown while the tab is hidden, and pause on window blur.
- [x] **Dispose boss materials** on unmount (`src/components/game/Boss.tsx:51-65`). *Done.*
- [x] **Keyboard on difficulty picker.** Add arrow-key support (or use native radio inputs) on the difficulty picker. *Done: radio-group pattern in `Briefing.tsx` (one tab stop, arrow keys move and select).*
- [x] **Control borders.** Raise border contrast on inputs and controls to 3:1 (`--line` is 1.39:1 today), and use at least 11–12 px text for labels. *Done: new `--edge` token (about 3.6:1 on the panel) on buttons, inputs, selects, tabs, the difficulty picker, touch controls and the volume track; `--line` stays for dividers. Labels raised from 10 to 11 px (except the debug overlay and floating kill tags).*
- [x] **Rate-limit message.** Pass GitHub's rate-limit reset time through to the "rate limited" message. *Done: the reset time comes from `retry-after` / `x-ratelimit-reset`; the message says "about N minutes", the response sends `Retry-After`, and the instance stops calling GitHub until the reset.*
- [x] **Private contributions.** Add an FAQ line: private contributions count only if "Include private contributions" is on in the user's GitHub profile. *Done: in the How to play dialog, with a note on the one-hour cache and on leaderboards.*
- [ ] **Phase 4 features:** year picker, music, boss variants.

## Already in good shape

- **Token and requests:**
  - The token is server-only, never logged and not in git history.
  - GraphQL uses variables, not string building.
  - The only outbound host is fixed, so there is no SSRF.
  - Responses are validated with zod, with an 8 s timeout.
- **Error responses:** fixed messages, no upstream details, `no-store`.
- **API caching:** `s-maxage=3600, stale-while-revalidate=600`, so a username costs at most about one GitHub call per hour per region.
- **Unsafe HTML:** no `dangerouslySetInnerHTML`; no cross-origin images drawn on the share canvas.
- **Fonts and lazy loading:** fonts are self-hosted with `next/font`; three.js loads lazily on the landing page; three.js and r3f clean up the GPU context on unmount.
- **Mobile basics:**
  - safe-area padding;
  - `touch-action: none` and no overscroll on the game page;
  - pinch-zoom kept on the landing page;
  - no horizontal scroll at 360 px.
- **Screen readers:** the canvas has a label, banners are announced, the result screen uses a definition list, and text contrast is above 7:1.
- **Engine pools:** fixed-size; the game pauses and suspends audio when the tab is hidden.
- **Dependencies:** `pnpm audit --prod` is clean and the lockfile is committed.
