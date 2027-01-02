import { expect, test, type Page } from "@playwright/test";
import { simulateReplay, type Replay } from "../src/game/replay";
import type { ContributionWeek } from "../src/game/types/ContributionTypes";
import { mockProfile } from "./fixtures";

/**
 * Determinism across JavaScript engines: play a run in this browser with the
 * keyboard, then re-simulate the recorded inputs in Node (V8, like the server)
 * and require a bit-identical state hash. Run in WebKit and Firefox too with
 * `E2E_ALL_BROWSERS=1 pnpm test:e2e e2e/replay.spec.ts`.
 */

const USERNAME = "replay-pilot";

type Handle = { engine: { recorder: { finish(engine: unknown): Replay }; stats: { score: number; kills: number } }; store: { getState(): { phase: string } } };

async function snapshot(page: Page): Promise<{ replay: Replay; score: number; kills: number }> {
  return page.evaluate(() => {
    const h = (window as unknown as { __COMMITFALL__: Handle }).__COMMITFALL__;
    return { replay: h.engine.recorder.finish(h.engine), score: h.engine.stats.score, kills: h.engine.stats.kills };
  });
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/github/contributions**", (route) => route.fulfill({ json: mockProfile(USERNAME) }));
});

test("a browser run replays bit-for-bit in Node", async ({ page, browserName }) => {
  await page.goto(`/play/${USERNAME}`);
  await page.getByRole("button", { name: "Launch" }).click();
  await page.getByRole("button", { name: "Skip intro" }).click();
  await expect(page.getByTestId("game-root")).toHaveAttribute("data-phase", "PLAYING");

  // Mixed input: sweeps, fire, plasma, dashes, with uneven timing.
  await page.keyboard.down("Space");
  const keys = ["ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft", "ArrowRight"];
  for (let i = 0; i < keys.length * 4; i++) {
    const key = keys[i % keys.length];
    await page.keyboard.down(key);
    await page.waitForTimeout(350 + ((i * 137) % 500));
    if (i % 3 === 0) await page.keyboard.press("Shift");
    if (i % 4 === 1) await page.keyboard.press("KeyQ");
    await page.keyboard.up(key);
  }
  await page.keyboard.up("Space");

  // Pausing stops the simulation, so the snapshot is taken at a step boundary.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Paused" })).toBeVisible();
  const { replay, score, kills } = await snapshot(page);

  expect(replay.header.steps).toBeGreaterThan(300);
  const profile = mockProfile(USERNAME);
  const weeks = profile.calendar.weeks as ContributionWeek[];
  const outcome = simulateReplay({ username: profile.username, weeks, replay });
  console.info(`[replay:${browserName}] ${replay.header.steps} steps, score ${score}, ${kills} kills, ${replay.data.length} chars`);

  expect(outcome.firstMismatch).toBeNull();
  expect(outcome.finalHash).toBe(replay.final);
  expect(outcome.result.score).toBe(score);
  expect(outcome.result.kills).toBe(kills);
});
