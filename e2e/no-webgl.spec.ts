import { expect, test } from "@playwright/test";

/** Launch blocker: browsers without WebGL get a working page and an explanation, not a crash. */
test.use({ launchOptions: { args: ["--disable-webgl", "--disable-webgl2", "--disable-3d-apis"] } });

test("the landing page keeps working and shows the static poster", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  const preview = page.getByTestId("game-preview");
  await preview.scrollIntoViewIfNeeded();
  await page.waitForTimeout(2000);
  await expect(preview).toHaveAttribute("data-mounted", "false");
  await expect(page.getByText("Live preview needs WebGL")).toBeVisible();

  // The username form still works and leads to an explanation instead of a crash.
  await page.getByLabel("GitHub username or profile URL").fill("octo-tester");
  await page.getByRole("button", { name: "Generate game" }).click();
  await expect(page).toHaveURL(/\/play\/octo-tester/);
  await expect(page.getByTestId("webgl-required")).toBeVisible();
  expect(errors.filter((m) => /WebGL/i.test(m))).toEqual([]);
});

test("the game explains that WebGL is required", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByTestId("webgl-required")).toBeVisible();
  await expect(page.getByText("3D graphics unavailable")).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to title" })).toBeVisible();
});
