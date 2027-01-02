import { expect, test } from "@playwright/test";
import { mockProfile } from "./fixtures";

/** Launch blockers: malformed URLs, social-image caching, error pages. The WebGL fallback is in no-webgl.spec.ts. */

test("malformed profile URLs show a friendly page, not a server error", async ({ page, request }) => {
  // "%25E0" is what a browser sends when someone types "/play/%E0": the name decodes to a
  // broken escape. (Raw invalid bytes in the path fail inside Next's router before any app code.)
  const response = await page.goto("/play/%25E0");
  expect(response?.status()).toBeLessThan(500);
  await expect(page.getByText("Unknown pilot")).toBeVisible();

  const image = await request.get("/play/%25E0/opengraph-image");
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/png");
});

test("social images are cached at the CDN, briefly when GitHub data was unavailable", async ({ request }) => {
  // An invalid name always gets the same placeholder, so it can be cached for a long time.
  const stable = await request.get("/play/a--b/opengraph-image");
  expect(stable.status()).toBe(200);
  expect(stable.headers()["cache-control"]).toContain("s-maxage=86400");

  // The e2e server has no GitHub token, so a valid name falls back to the placeholder: cache it briefly.
  const transient = await request.get("/play/octo-tester/opengraph-image");
  expect(transient.status()).toBe(200);
  expect(transient.headers()["cache-control"]).toContain("s-maxage=300");
});

test("unknown pages show the branded 404", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByText("Lost in space")).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to title" })).toBeVisible();
});

test("the renderer downloads while GitHub data is still loading", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/github/contributions**", async (route) => {
    await held;
    await route.fulfill({ json: mockProfile("slow-pilot") });
  });
  const scripts: { url: string; bytes: number }[] = [];
  page.on("response", async (response) => {
    if (response.request().resourceType() !== "script") return;
    const body = await response.body().catch(() => null);
    if (body) scripts.push({ url: response.url(), bytes: body.length });
  });

  await page.goto("/play/slow-pilot");
  await expect(page.getByTestId("game-root")).toHaveAttribute("data-phase", "LOADING_GITHUB");
  // three.js is the only chunk this large; it must arrive before the profile does.
  await expect.poll(() => scripts.some((s) => s.bytes > 300_000), { timeout: 30_000 }).toBe(true);
  release();
  await expect(page.getByRole("button", { name: "Launch" })).toBeVisible();
});

test("with Data Saver on, the landing preview waits for the visitor", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true }));
  await page.goto("/");
  const preview = page.getByTestId("game-preview");
  await preview.scrollIntoViewIfNeeded();
  await expect(page.getByText(/Data Saver is on/)).toBeVisible();
  await page.waitForTimeout(2500); // longer than the idle-mount timeout
  await expect(preview).toHaveAttribute("data-mounted", "false");
  await page.getByRole("button", { name: "Start live preview" }).click();
  await expect(preview).toHaveAttribute("data-mounted", "true");
});

test("the virtual joystick moves the ship", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto("/demo");
  await page.getByRole("button", { name: "Launch" }).click();
  await page.getByRole("button", { name: "Skip intro" }).click();
  await expect(page.getByTestId("game-root")).toHaveAttribute("data-phase", "PLAYING", { timeout: 15_000 });
  const stick = page.getByRole("application", { name: /Virtual joystick/ });
  const box = (await stick.boundingBox())!;
  const x0 = await page.evaluate(() => (window as unknown as { __COMMITFALL__: { engine: { player: { x: number } } } }).__COMMITFALL__.engine.player.x);
  // Drag right with a pointer: the knob follows and the ship moves.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 4, box.y + box.height / 2, { steps: 4 });
  await expect(stick.locator("div")).toHaveAttribute("style", /translate\(calc\(-50% \+ [1-9]/);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __COMMITFALL__: { engine: { player: { x: number } } } }).__COMMITFALL__.engine.player.x))
    .toBeGreaterThan(x0 + 0.5);
  await page.mouse.up();
  await expect(stick.locator("div")).toHaveAttribute("style", /translate\(calc\(-50% \+ 0px\)/);
  await context.close();
});
