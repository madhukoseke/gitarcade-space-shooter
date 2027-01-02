import { expect, test } from "@playwright/test";

/** P1 launch hardening: headers, SEO files, privacy page, dialogs and sound controls. */

test("every page sends the security headers, with the CSP in report-only mode", async ({ request }) => {
  for (const path of ["/", "/demo", "/play/octocat", "/privacy", "/api/github/contributions?username=octocat"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["content-security-policy-report-only"], path).toContain("img-src 'self' data: blob: https://avatars.githubusercontent.com");
    expect(headers["content-security-policy-report-only"], path).toContain("frame-ancestors 'none'");
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    expect(headers["strict-transport-security"], path).toContain("max-age=63072000");
    expect(headers["permissions-policy"], path).toContain("camera=()");
    expect(headers["x-powered-by"], path).toBeUndefined();
  }
});

test("pages load without CSP violations", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (msg) => {
    if (/Content Security Policy|Content-Security-Policy/i.test(msg.text())) violations.push(msg.text());
  });
  for (const path of ["/", "/demo", "/play/octocat", "/privacy"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  expect(violations).toEqual([]);
});

test("landing page has social tags, a canonical URL and icons", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Commitfall: Space Shooter");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/opengraph-image/);
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/$/);
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);

  const image = await request.get("/opengraph-image");
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/png");
  for (const icon of ["/icon.svg", "/apple-icon.png", "/favicon.ico", "/icon-192.png", "/icon-512.png"]) {
    expect((await request.get(icon)).status(), icon).toBe(200);
  }
});

test("robots, sitemap and manifest are served", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /api/");
  expect(robots).toContain("Sitemap:");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/demo</loc>");
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.name).toBe("Commitfall: Space Shooter");
});

test("an invalid pilot name is a not-found page that crawlers skip", async ({ page }) => {
  await page.goto("/play/a--b");
  await expect(page.getByRole("heading", { name: "Unknown pilot" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
});

test("privacy page is linked from the landing page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { name: "Privacy" })).toBeVisible();
  await expect(page.getByText("The site sets no cookies.")).toBeVisible();
});

test("briefing, pause menu and sound controls work from the keyboard", async ({ page }) => {
  await page.goto("/demo");
  const root = page.getByTestId("game-root");
  await expect(root).toHaveAttribute("data-phase", "INTRO");

  // M toggles sound, and the mute button reflects it.
  const mute = page.getByTestId("mute-button");
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("m");
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "false");

  // After Launch, focus lands on "Skip intro" instead of falling to <body>.
  await page.getByRole("button", { name: "Launch" }).click();
  await expect(page.getByRole("button", { name: "Skip intro" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(root).toHaveAttribute("data-phase", "PLAYING", { timeout: 30_000 });

  // Tab stays inside the pause menu.
  await page.keyboard.press("Escape");
  await expect(root).toHaveAttribute("data-phase", "PAUSED");
  const dialog = page.getByRole("dialog");
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }

  // Escape resumes even with a select in the menu focused.
  await dialog.locator("select").first().focus();
  await page.keyboard.press("Escape");
  await expect(root).toHaveAttribute("data-phase", "PLAYING");
  await expect(page.locator("[inert]")).toHaveCount(0);
});

test("landscape phone: the briefing fits and scrolls", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 640, height: 360 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto("/demo");
  const briefing = page.locator("section[aria-labelledby=briefing-title]");
  await expect(briefing).toBeVisible();
  const box = await briefing.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(360);
  await expect(page.getByRole("button", { name: "Launch" })).toBeInViewport();
  await context.close();
});

test("the difficulty picker is a radio group: one tab stop, arrow keys select", async ({ page }) => {
  await page.goto("/demo");
  const normal = page.getByRole("radio", { name: /Normal/ });
  await expect(normal).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: /Hard/ })).toHaveAttribute("tabindex", "-1");
  await normal.focus();
  await page.keyboard.press("ArrowRight");
  const hard = page.getByRole("radio", { name: /Hard/ });
  await expect(hard).toBeFocused();
  await expect(hard).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowRight"); // wraps around
  await expect(page.getByRole("radio", { name: /Relaxed/ })).toHaveAttribute("aria-checked", "true");
});

test("How to play explains private contributions", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "How to play" }).click();
  await expect(page.getByText(/Include private contributions on my profile/)).toBeVisible();
});
