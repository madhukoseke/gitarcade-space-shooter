import { describe, expect, it, vi } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { InputManager } from "@/game/core/InputManager";
import { FrameTimeWatch, SLOW_FOR_S, WARMUP_S } from "@/components/game/perfTier";
import { projectToNdc } from "@/components/game/TagLayer";
import { AudioManager } from "@/lib/audio/AudioManager";
import { isGitHubAvatarUrl, profileSchema } from "@/lib/github/validation";
import { normalizeUsername } from "@/lib/github/username";
import { sanitizeSettings } from "@/stores/settingsStore";

describe("avatar URLs", () => {
  it("accepts only https avatars.githubusercontent.com", () => {
    expect(isGitHubAvatarUrl("https://avatars.githubusercontent.com/u/1?v=4")).toBe(true);
    expect(isGitHubAvatarUrl("http://avatars.githubusercontent.com/u/1")).toBe(false);
    expect(isGitHubAvatarUrl("https://evil.githubusercontent.com/u/1")).toBe(false);
    expect(isGitHubAvatarUrl("https://avatars.githubusercontent.com.evil.example/u/1")).toBe(false);
    expect(isGitHubAvatarUrl("javascript:alert(1)")).toBe(false);
    expect(isGitHubAvatarUrl("not a url")).toBe(false);
  });

  it("drops other avatar URLs in the client schema instead of failing the profile", () => {
    const base = {
      username: "octocat",
      displayName: null,
      totalContributions: 0,
      calendar: { startDate: "2026-01-01", endDate: "2026-01-07", weeks: [] },
    };
    expect(profileSchema.parse({ ...base, avatarUrl: "http://avatars.githubusercontent.com/u/1" }).avatarUrl).toBeNull();
    expect(profileSchema.parse({ ...base, avatarUrl: "https://avatars.githubusercontent.com/u/1" }).avatarUrl).toBe(
      "https://avatars.githubusercontent.com/u/1",
    );
  });
});

describe("username module", () => {
  it("parses names without zod", () => {
    expect(normalizeUsername("github.com/octocat")).toEqual({ ok: true, username: "octocat" });
    expect(normalizeUsername("a--b").ok).toBe(false);
  });
});

describe("persisted settings", () => {
  it("keeps valid values and clamps volume", () => {
    expect(sanitizeSettings({ muted: true, volume: 3, quality: "low", difficulty: "hard", autoFire: "off", reducedEffects: true })).toEqual({
      muted: true,
      volume: 1,
      quality: "low",
      difficulty: "hard",
      autoFire: "off",
      reducedEffects: true,
    });
    expect(sanitizeSettings({ volume: -2 }).volume).toBe(0);
  });

  it("hydrates the store from localStorage, dropping invalid fields", async () => {
    const saved = { state: { muted: true, volume: 0.3, quality: "ultra", difficulty: "hard" }, version: 2 };
    const storage = { getItem: () => JSON.stringify(saved), setItem: () => undefined, removeItem: () => undefined };
    vi.resetModules();
    vi.stubGlobal("window", { localStorage: storage, matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("localStorage", storage);
    try {
      const { useSettingsStore } = await import("@/stores/settingsStore");
      expect(useSettingsStore.persist.hasHydrated()).toBe(true);
      const s = useSettingsStore.getState();
      expect([s.muted, s.volume, s.quality, s.difficulty]).toEqual([true, 0.3, "auto", "hard"]);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it("drops values of the wrong type or outside the allowed set", () => {
    expect(
      sanitizeSettings({ muted: "yes", volume: Number.NaN, quality: "ultra", difficulty: "nightmare", autoFire: 1, reducedEffects: null }),
    ).toEqual({});
    expect(sanitizeSettings(null)).toEqual({});
    expect(sanitizeSettings("corrupt")).toEqual({});
  });
});

describe("Escape in the pause menu", () => {
  type FakeEvent = { code: string; repeat: boolean; target: unknown; preventDefault: () => void };
  const press = (input: InputManager, code: string, target: unknown) => {
    const event: FakeEvent = { code, repeat: false, target, preventDefault: () => undefined };
    (input as unknown as { handleKeyDown: (e: FakeEvent) => void }).handleKeyDown(event);
  };
  const el = (tagName: string, type?: string) => ({ tagName, type, isContentEditable: false, closest: () => null });

  it("resumes from a select, checkbox or slider, but not from a text field", () => {
    const input = new InputManager();
    let pauses = 0;
    input.setPauseHandler(() => pauses++);
    press(input, "Escape", el("SELECT"));
    press(input, "Escape", el("INPUT", "checkbox"));
    press(input, "Escape", el("INPUT", "range"));
    expect(pauses).toBe(3);
    press(input, "Escape", el("INPUT", "text"));
    press(input, "Escape", el("TEXTAREA"));
    expect(pauses).toBe(3);
  });

  it("still ignores P inside form controls", () => {
    const input = new InputManager();
    let pauses = 0;
    input.setPauseHandler(() => pauses++);
    press(input, "KeyP", el("SELECT"));
    expect(pauses).toBe(0);
    press(input, "KeyP", el("DIV"));
    expect(pauses).toBe(1);
  });
});

describe("audio resume", () => {
  const withContext = (state: string) => {
    const manager = new AudioManager();
    const resume = vi.fn(() => Promise.resolve());
    (manager as unknown as { ctx: unknown }).ctx = { state, resume };
    return { manager, resume };
  };

  it("resumes an iOS 'interrupted' context as well as a suspended one", () => {
    for (const state of ["interrupted", "suspended"]) {
      const { manager, resume } = withContext(state);
      manager.resume();
      expect(resume).toHaveBeenCalledTimes(1);
    }
  });

  it("leaves running and closed contexts alone", () => {
    for (const state of ["running", "closed"]) {
      const { manager, resume } = withContext(state);
      manager.resume();
      expect(resume).not.toHaveBeenCalled();
    }
  });
});

describe("automatic quality step-down", () => {
  const run = (watch: FrameTimeWatch, delta: number, seconds: number) => {
    let fired = 0;
    for (let t = 0; t < seconds; t += delta) if (watch.sample(delta)) fired++;
    return fired;
  };

  it("steps down after frames stay above 20 ms for 2 s", () => {
    const watch = new FrameTimeWatch();
    expect(run(watch, 0.03, WARMUP_S + SLOW_FOR_S - 0.3)).toBe(0);
    expect(run(watch, 0.03, 1)).toBe(1);
  });

  it("does not step down at 60 fps, or for a single long frame", () => {
    const watch = new FrameTimeWatch();
    expect(run(watch, 1 / 60, 10)).toBe(0);
    watch.sample(0.2);
    expect(run(watch, 1 / 60, 5)).toBe(0);
  });

  it("ignores tab-switch gaps", () => {
    const watch = new FrameTimeWatch();
    expect(run(watch, 1, 20)).toBe(0);
  });
});

describe("kill tag projection", () => {
  it("matches three's Vector3.project", () => {
    const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 400);
    camera.position.set(1.5, -2, 26);
    camera.lookAt(0.5, 0.25, 0);
    camera.updateMatrixWorld();
    for (const [x, y] of [[0, 0], [8, -4], [-12, 6.5]]) {
      const expected = new Vector3(x, y, 0).project(camera);
      const [nx, ny] = projectToNdc(x, y, 0, camera);
      expect(nx).toBeCloseTo(expected.x, 6);
      expect(ny).toBeCloseTo(expected.y, 6);
    }
  });
});
