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
    { name: "gitarcade-settings", version: 2, migrate: (state) => state as SettingsStore },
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
