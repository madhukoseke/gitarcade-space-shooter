"use client";

import { useCallback, useMemo, useRef } from "react";
import { GameEngine } from "@/game/core/GameEngine";
import { generateWorld } from "@/game/generation/SectorGenerator";
import { autopilotInput } from "@/game/systems/Autopilot";
import { createInput } from "@/game/types/GameTypes";
import { createDemoProfile } from "@/lib/github/demo";
import type { SimulationMode } from "@/components/game/GameContext";
import GameCanvas, { type Frameloop } from "@/components/game/GameCanvas";

interface PreviewCanvasProps {
  quality: "high" | "low";
  reduceMotion: boolean;
  frameloop: Frameloop;
}

/**
 * The landing preview's engine and renderer. Loaded lazily by GamePreview, so
 * the engine, world generator and three.js stay out of the landing page's first load.
 */
export default function PreviewCanvas({ quality, reduceMotion, frameloop }: PreviewCanvasProps) {
  const engine = useMemo(() => {
    const arena = { halfW: 13, halfH: 8, portrait: false };
    const profile = createDemoProfile();
    const world = generateWorld(profile.username, profile.calendar.weeks, arena);
    return new GameEngine({ sectors: world.sectors, arena, seed: world.seed, attract: true, particleCap: 220 });
  }, []);
  const input = useMemo(() => createInput(), []);
  const pilot = useRef({ targetId: "", retarget: 0 });

  const getInput = useCallback(
    (dt: number) => {
      autopilotInput(engine, input, pilot.current, dt);
      return input;
    },
    [engine, input],
  );
  const mode = useCallback((): SimulationMode => (reduceMotion ? "frozen" : "run"), [reduceMotion]);

  return (
    <GameCanvas
      engine={engine}
      getInput={getInput}
      mode={mode}
      quality={quality}
      reducedEffects={reduceMotion}
      variant="preview"
      frameloop={frameloop}
      label="Game preview: an autopilot ship fighting a fleet built from simulated contribution data"
    />
  );
}
