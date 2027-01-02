import { expect, test } from "@playwright/test";
import { createDemoProfile } from "../src/lib/github/demo";
import { LANDSCAPE, makeEngine, playRun } from "../src/tests/helpers";
import { mockProfile } from "./fixtures";

/** Leaderboard pages: /demo/leaderboard and /play/<user>/leaderboard. */

function botReplay(mode: "normal" | "hard") {
  const engine = makeEngine(createDemoProfile().calendar.weeks, LANDSCAPE, "demo-pilot");
  engine.mode = mode;
  engine.reset();
  return playRun(engine, 60 * 60 * 15).finish(engine);
}

test("the demo board lists verified runs per difficulty", async ({ page, request }) => {
  for (const [callsign, mode] of [["BOARD-NORM", "normal"], ["BOARD-HARD", "hard"]] as const) {
    const res = await request.post("/api/leaderboard", { data: { username: "demo-pilot", demo: true, callsign, replay: botReplay(mode) } });
    expect(res.status()).toBe(200);
  }
  await page.addInitScript(() => window.localStorage.setItem("commitfall-callsign", "BOARD-HARD"));
  await page.goto("/demo/leaderboard");
  await expect(page.getByRole("heading", { name: "Leaderboard" })).toBeVisible();
  await expect(page.getByText("SIMULATED DATA")).toBeVisible();

  const normal = page.getByRole("tab", { name: "NORMAL" });
  await expect(normal).toHaveAttribute("aria-selected", "true");
  const table = page.getByTestId("board-table");
  await expect(table).toContainText("BOARD-NORM");
  await expect(table).not.toContainText("BOARD-HARD");

  // Arrow keys move between difficulty tabs.
  await normal.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "HARD" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "HARD" })).toHaveAttribute("aria-selected", "true");
  const mine = table.locator("tr[aria-current='true']");
  await expect(mine).toContainText("BOARD-HARD");

  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "RELAXED" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText(/No ranked runs on Relaxed yet/)).toBeVisible();

  await page.getByRole("link", { name: "Play this battlefield" }).click();
  await expect(page).toHaveURL(/\/demo$/);
});

test("a profile board opens from the briefing; bad names are not found", async ({ page }) => {
  await page.route("**/api/github/contributions**", (route) => route.fulfill({ json: { ...mockProfile("board-pilot"), attestation: "a1.x.y" } }));
  await page.goto("/play/board-pilot");
  await page.getByRole("link", { name: "Leaderboard" }).click();
  await expect(page).toHaveURL(/\/play\/board-pilot\/leaderboard$/);
  await expect(page.getByText("@board-pilot's battlefield")).toBeVisible();
  await expect(page.getByText(/No ranked runs on Normal yet/)).toBeVisible();

  await page.goto("/play/a--b/leaderboard");
  await expect(page.getByText("Unknown pilot")).toBeVisible();
});
