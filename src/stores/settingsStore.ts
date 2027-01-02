import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { DifficultyMode } from "@/game/types/GameTypes";

export type QualitySetting = "auto" | "high" | "low";
/** "auto" means on for touch devices and off for keyboard. */
export type AutoFireSetting = "auto" | "on" | "off";

interface SettingsStore {
  muted: boolean;
  volume: number;
  reducedEffects: boolean;
  quality: QualitySetting;
  difficulty: DifficultyMode;
  autoFire: AutoFireSetting;
  setMuted: (muted: boolean) => void;
  setVolume: (volume: number) => void;
  setReducedEffects: (reduced: boolean) => void;
  setQuality: (quality: QualitySetting) => void;
  setDifficulty: (difficulty: DifficultyMode) => void;
  setAutoFire: (autoFire: AutoFireSetting) => void;
}

export type PersistedSettings = Pick<SettingsStore, "muted" | "volume" | "reducedEffects" | "quality" | "difficulty" | "autoFire">;

const QUALITIES: readonly QualitySetting[] = ["auto", "high", "low"];
const DIFFICULTIES: readonly DifficultyMode[] = ["relaxed", "normal", "hard"];
const AUTO_FIRE: readonly AutoFireSetting[] = ["auto", "on", "off"];

const oneOf = <T extends string>(allowed: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (allowed as readonly string[]).includes(value);

/**
 * Keeps only the saved fields that have an allowed type and value; the rest fall back to defaults.
 * Declared before the store: persist hydrates synchronously while the store is created.
 */
export function sanitizeSettings(raw: unknown): Partial<PersistedSettings> {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: Partial<PersistedSettings> = {};
  if (typeof r.muted === "boolean") out.muted = r.muted;
  if (typeof r.reducedEffects === "boolean") out.reducedEffects = r.reducedEffects;
  if (typeof r.volume === "number" && Number.isFinite(r.volume)) out.volume = Math.max(0, Math.min(1, r.volume));
  if (oneOf(QUALITIES, r.quality)) out.quality = r.quality;
  if (oneOf(DIFFICULTIES, r.difficulty)) out.difficulty = r.difficulty;
  if (oneOf(AUTO_FIRE, r.autoFire)) out.autoFire = r.autoFire;
  return out;
}

/** Player preferences only. Never holds tokens or any GitHub data. */
export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      muted: false,
      volume: 0.6,
      // First visit follows the OS "reduce motion" setting; a saved choice wins after that.
      reducedEffects: prefersReducedMotion(),
      quality: "auto",
      difficulty: "normal",
      autoFire: "auto",
      setMuted: (muted) => set({ muted }),
      setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)) }),
      setReducedEffects: (reducedEffects) => set({ reducedEffects }),
      setQuality: (quality) => set({ quality }),
      setDifficulty: (difficulty) => set({ difficulty }),
      setAutoFire: (autoFire) => set({ autoFire }),
    }),
    // v2 adds difficulty and autoFire; older saved settings merge with the new defaults.
    // Saved values are checked field by field, so a hand-edited or corrupt entry can't break the game.
    {
      name: "commitfall-settings",
      version: 2,
      migrate: (state) => state as SettingsStore,
      merge: (persisted, current) => ({ ...current, ...sanitizeSettings(persisted) }),
    },
  ),
);

export type QualityPreset = "high" | "low";

/** Picks a rendering preset; weaker or touch-first devices get the low preset. */
export function resolveQuality(setting: QualitySetting): QualityPreset {
  if (setting !== "auto") return setting;
  if (typeof window === "undefined") return "high";
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const lowMemory = typeof nav.deviceMemory === "number" && nav.deviceMemory <= 4;
  const fewCores = typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 4;
  return coarse || lowMemory || fewCores ? "low" : "high";
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

export function resolveAutoFire(setting: AutoFireSetting, touch: boolean): boolean {
  return setting === "auto" ? touch : setting === "on";
}
