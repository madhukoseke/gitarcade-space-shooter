"use client";

import { useEffect } from "react";
import { CONFIG } from "@/game/core/GameConfig";
import type { GameEngine } from "@/game/core/GameEngine";
import { ReplayRecorder } from "@/game/replay";
import type { GameEvent } from "@/game/types/GameTypes";
import { audio } from "@/lib/audio/AudioManager";
import { recordResult } from "@/lib/progress/personalBest";
import { useGameStore } from "@/stores/gameStore";
import { shortDate } from "@/lib/dates";
import type { TagLayer } from "./TagLayer";

const pad2 = (n: number) => String(n).padStart(2, "0");
const POWER_UP_NAMES: Record<string, string> = { rapid: "Rapid fire", shield: "Shield recharged", double: "Double laser" };

/**
 * Turns engine events into sounds, banners, floating kill tags and phase
 * changes, and records the run against the personal best when it ends.
 * Also pushes the HUD snapshot to the store at 10 Hz.
 */
export function useEngineEvents(engine: GameEngine | null, username: string | undefined, tags: TagLayer): void {
  useEffect(() => {
    if (!engine) return;
    const store = useGameStore.getState;

    const finish = (phase: "VICTORY" | "GAME_OVER") => {
      const result = engine.result();
      const best = username ? recordResult(username, engine.mode, result) : null;
      // Runs longer than the replay limit can't be verified, so they can't be ranked.
      const recorder = engine.recorder;
      const replay = recorder instanceof ReplayRecorder && !recorder.overflow ? recorder.finish(engine) : null;
      store().setResult(result, best, replay);
      store().setPhase(phase);
    };

    const handle = (event: GameEvent) => {
      switch (event.type) {
        case "laser": audio.play("laser"); break;
        case "plasma": audio.play("plasma"); break;
        case "plasmaBurst": audio.play("explosion"); break;
        case "enemyHit": audio.play("hit"); break;
        case "enemyDown": {
          audio.play(event.label === "elite" || event.label === "armored" ? "bigExplosion" : "explosion");
          const mult = event.multiplier ?? 1;
          const points = `+${(event.value ?? 0).toLocaleString("en-US")}${mult > 1 ? ` ×${mult}` : ""}`;
          if (event.date) {
            const count = `${event.count ?? 0} ${event.count === 1 ? "contribution" : "contributions"}`;
            tags.spawn(event.x ?? 0, event.y ?? 0, `${shortDate(event.date)} · ${count}`, points, event.peak ? "peak" : "day");
          } else {
            tags.spawn(event.x ?? 0, event.y ?? 0, points, "", "plain");
          }
          if (event.peak) store().showBanner("Peak day destroyed", event.date ? shortDate(event.date) : undefined, "good");
          break;
        }
        case "playerHit":
          audio.play("playerHit");
          store().markDamage();
          break;
        case "shieldHit": audio.play("shield"); break;
        case "lifeLost":
          store().showBanner("Ship destroyed", `${event.value ?? 0} ${event.value === 1 ? "life" : "lives"} left`, "warn");
          break;
        case "powerUp":
          audio.play("powerUp");
          store().showBanner(POWER_UP_NAMES[event.label ?? ""] ?? "Power-up", undefined, "good");
          break;
        case "dash": audio.play("dash"); break;
        case "diveStart": audio.play("dive"); break;
        case "codeStorm": audio.play("storm"); break;
        case "sectorStart": {
          const index = event.value ?? 0;
          if (index === 0) break; // Sector 1 is announced by the ready countdown and briefing.
          const sector = engine.sectors[index];
          const subtitle = sector.peak
            ? `Peak day ahead: ${shortDate(sector.peak.date)} · ${sector.peak.count} contributions`
            : sector.synthetic
              ? "No activity · generated patrol"
              : `${sector.startDate} → ${sector.endDate}`;
          store().showBanner(`Sector ${pad2(index + 1)}`, subtitle);
          break;
        }
        case "sectorClear":
          audio.play("sectorClear");
          store().showBanner("Sector clear", `+${CONFIG.score.sectorClear.toLocaleString("en-US")}`, "good");
          break;
        case "bossWarning":
          audio.play("bossWarning");
          store().showBanner("Warning", "Merge Conflict detected", "warn");
          break;
        case "bossAppear": audio.play("bossAppear"); break;
        case "bossPhase":
          audio.play("bossAppear");
          store().showBanner(`Phase ${event.value}`, event.value === 2 ? "Sweeping lasers" : "Drones inbound", "warn");
          break;
        case "beamWarn": audio.play("ready"); break;
        case "beamFire": audio.play("beam"); break;
        case "bossDown": audio.play("bigExplosion"); break;
        case "victory":
          audio.play("victory");
          finish("VICTORY");
          break;
        case "gameOver":
          audio.play("gameOver");
          finish("GAME_OVER");
          break;
        default:
          break;
      }
    };

    const unsubscribe = engine.on(handle);
    const hudTimer = window.setInterval(() => store().setHud(engine.hud()), 100);
    // Debug handle for automated tests: dev builds, or production builds made with NEXT_PUBLIC_E2E=1.
    if (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_E2E === "1") {
      (window as unknown as { __COMMITFALL__?: unknown }).__COMMITFALL__ = { engine, store: useGameStore };
    }
    return () => {
      unsubscribe();
      window.clearInterval(hudTimer);
      tags.clear();
      delete (window as unknown as { __COMMITFALL__?: unknown }).__COMMITFALL__;
    };
  }, [engine, username, tags]);
}
