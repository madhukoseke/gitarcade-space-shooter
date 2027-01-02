import { expect, test, type Page } from "@playwright/test";
import type { Replay } from "../src/game/replay";
import { createDemoProfile } from "../src/lib/github/demo";
import { LANDSCAPE, makeEngine, playRun } from "../src/tests/helpers";
import { mockProfile } from "./fixtures";

/**
 * Leaderboard against the real server (in-memory store, per-process secret):
 * the result screen loads the board, submits the run, and the server ranks
 * only what it can re-simulate.
 */

type Handle = { engine: { debugKillPlayer(): void }; store: { setState(s: { replay: Replay }): void } };

async function playDemoToGameOver(page: Page) {
  await page.goto("/demo");
  await page.getByRole("button", { name: "Launch" }).click();
  await page.getByRole("button", { name: "Skip intro" }).click();
  await expect(page.getByTestId("game-root")).toHaveAttribute("data-phase", "PLAYING");
  await page.waitForTimeout(500);
  // Ends the run outside the recorded input, so the server can't reproduce it.
  await page.evaluate(() => (window as unknown as { __COMMITFALL__: Handle }).__COMMITFALL__.engine.debugKillPlayer());
  await expect(page.getByRole("dialog", { name: "Game Over" })).toBeVisible();
}

/** A real finished demo run on Normal, played by the test bot in Node. */
function botReplay(): Replay {
  const engine = makeEngine(createDemoProfile().calendar.weeks, LANDSCAPE, "demo-pilot");
  const recorder = playRun(engine, 60 * 60 * 15);
  expect(engine.status).not.toBe("running");
  return recorder.finish(engine);
}

test("a run the server can't reproduce is not ranked", async ({ page }) => {
  await playDemoToGameOver(page);
  const board = page.getByTestId("leaderboard");
  await expect(board.getByRole("heading", { name: /LEADERBOARD · NORMAL/ })).toBeVisible();
  await board.getByLabel("Callsign").fill("cheater");
  await board.getByRole("button", { name: "Submit score" }).click();
  await expect(page.getByTestId("leaderboard-status")).toHaveText(/Only finished runs|couldn't be verified/);
  await expect(board.getByRole("button", { name: "Not ranked" })).toBeDisabled();
  // Other specs may have ranked runs on this shared server; this one must not be among them.
  const board2 = await (await page.request.get("/api/leaderboard?demo=1&mode=normal&limit=50")).json();
  expect(board2.entries.map((e: { callsign: string }) => e.callsign)).not.toContain("CHEATER");
});

test("a verified run is ranked and highlighted", async ({ page }) => {
  await playDemoToGameOver(page);
  const replay = botReplay();
  await page.evaluate((r) => (window as unknown as { __COMMITFALL__: Handle }).__COMMITFALL__.store.setState({ replay: r }), replay);

  const board = page.getByTestId("leaderboard");
  await board.getByLabel("Callsign").fill("e2e ace");
  await board.getByRole("button", { name: "Submit score" }).click();
  await expect(page.getByTestId("leaderboard-status")).toContainText("Verified");
  const mine = board.locator("li[aria-current='true']");
  await expect(mine).toContainText("E2E_ACE");
  await expect(board.getByRole("button", { name: "Submitted" })).toBeDisabled();

  // The callsign is remembered, and the board is public for the next visitor.
  const response = await page.request.get("/api/leaderboard?demo=1&mode=normal");
  expect((await response.json()).entries.some((e: { callsign: string }) => e.callsign === "E2E_ACE")).toBe(true);
  await page.getByRole("button", { name: "Play again" }).click();
  await expect(page.getByTestId("game-root")).toHaveAttribute("data-phase", "PLAYING");
  await page.evaluate(() => (window as unknown as { __COMMITFALL__: Handle }).__COMMITFALL__.engine.debugKillPlayer());
  await expect(page.getByTestId("leaderboard").getByLabel("Callsign")).toHaveValue("E2E_ACE");
});

test("live data without a server signature can't be ranked", async ({ page }) => {
  await page.route("**/api/github/contributions**", (route) => route.fulfill({ json: mockProfile("octo-tester") }));
  await page.goto("/play/octo-tester");
  await page.getByRole("button", { name: "Launch" }).click();
  await page.getByRole("button", { name: "Skip intro" }).click();
  await expect(page.getByTestId("game-root")).toHaveAttribute("data-phase", "PLAYING");
  await page.evaluate(() => (window as unknown as { __COMMITFALL__: Handle }).__COMMITFALL__.engine.debugKillPlayer());
  await expect(page.getByTestId("leaderboard-off")).toBeVisible();
});
