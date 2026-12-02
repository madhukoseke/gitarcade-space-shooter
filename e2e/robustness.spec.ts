import { expect, test, type Page } from "@playwright/test";

/** Pausing and holding the countdown when the player looks away or rotates the device. */

const root = (page: Page) => page.getByTestId("game-root");

/** Simulates the window losing (or regaining) focus, as alt-tab or a notification does. */
async function setFocused(page: Page, focused: boolean) {
  await page.evaluate((f) => {
    document.hasFocus = () => f;
    window.dispatchEvent(new Event(f ? "focus" : "blur"));
  }, focused);
}

async function toReady(page: Page) {
  await page.goto("/demo");
  await page.getByRole("button", { name: "Launch" }).click();
  await page.getByRole("button", { name: "Skip intro" }).click();
  await expect(root(page)).toHaveAttribute("data-phase", "READY");
}

test("the countdown holds while the window is unfocused and restarts on return", async ({ page }) => {
  await toReady(page);
  await setFocused(page, false);
  // The full countdown is 2.2 s; held, it must not finish.
  await page.waitForTimeout(3500);
  await expect(root(page)).toHaveAttribute("data-phase", "READY");
  await expect(page.getByRole("status").filter({ hasText: "SECTOR 01" })).toBeVisible();
  await setFocused(page, true);
  await expect(root(page)).toHaveAttribute("data-phase", "PLAYING", { timeout: 10_000 });
});

test("losing window focus mid-run pauses the game", async ({ page }) => {
  await toReady(page);
  await expect(root(page)).toHaveAttribute("data-phase", "PLAYING", { timeout: 10_000 });
  await setFocused(page, false);
  await expect(root(page)).toHaveAttribute("data-phase", "PAUSED");
  await expect(page.getByRole("dialog", { name: "Paused" })).toBeVisible();
});

test("rotating to the other orientation mid-run pauses; resizing within it doesn't", async ({ page }) => {
  await toReady(page);
  await expect(root(page)).toHaveAttribute("data-phase", "PLAYING", { timeout: 10_000 });
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.waitForTimeout(300);
  await expect(root(page)).toHaveAttribute("data-phase", "PLAYING");
  await page.setViewportSize({ width: 600, height: 1000 });
  await expect(root(page)).toHaveAttribute("data-phase", "PAUSED");
});
