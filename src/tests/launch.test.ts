import { beforeEach, describe, expect, it, vi } from "vitest";
import { FLASH_DURATION, MIN_FLASH_INTERVAL, nextFlashStart, safeBlinkOn } from "@/components/game/flash";
import { clearContributionCache, getContributions, NOT_FOUND_TTL_MS } from "@/lib/github/contributions";
import { normalizeRouteUsername } from "@/lib/github/validation";

describe("route username decoding", () => {
  it("treats malformed percent-encoding as an invalid name instead of throwing", () => {
    for (const segment of ["%E0", "%E0%A4%A", "%", "abc%ZZ"]) {
      const result = normalizeRouteUsername(segment);
      expect(result.ok).toBe(false);
    }
  });

  it("still decodes valid encodings", () => {
    expect(normalizeRouteUsername("%40octocat")).toEqual({ ok: true, username: "octocat" });
    expect(normalizeRouteUsername("octo-cat")).toEqual({ ok: true, username: "octo-cat" });
  });
});

describe("unknown-user caching", () => {
  beforeEach(() => clearContributionCache());

  const notFound = () =>
    vi.fn(async () => new Response(JSON.stringify({ data: { user: null } }), { status: 200 })) as unknown as typeof fetch;

  it("remembers an unknown user for five minutes, then asks GitHub again", async () => {
    let now = 1_000;
    const fetchImpl = notFound();
    const options = { token: "t", fetchImpl, now: () => now };
    await expect(getContributions("ghost", options)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getContributions("GHOST", options)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    now += NOT_FOUND_TTL_MS + 1;
    await expect(getContributions("ghost", options)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

/** Counts how many flashes start in one second of sustained hits at the given rate. */
function flashesPerSecond(hitRateHz: number): number {
  let start = -10;
  let flashes = 0;
  const dt = 1 / 120;
  let nextHit = 0;
  for (let t = 0; t < 1; t += dt) {
    const hitNow = t >= nextHit;
    if (hitNow) nextHit += 1 / hitRateHz;
    const before = start;
    start = nextFlashStart(start, hitNow, t);
    if (start !== before) flashes++;
  }
  return flashes;
}

describe("photosensitivity limits", () => {
  it("never starts more than three flashes a second, even under rapid fire", () => {
    for (const rate of [3, 7, 14, 30, 60]) expect(flashesPerSecond(rate)).toBeLessThanOrEqual(3);
  });

  it("keeps each flash shorter than the gap between flashes", () => {
    expect(FLASH_DURATION).toBeLessThan(MIN_FLASH_INTERVAL);
  });

  it("blinks at most three times a second", () => {
    let switchesOn = 0;
    let prev = safeBlinkOn(0);
    for (let t = 0; t < 1; t += 1 / 240) {
      const on = safeBlinkOn(t);
      if (on && !prev) switchesOn++;
      prev = on;
    }
    expect(switchesOn).toBeLessThanOrEqual(3);
  });
});
