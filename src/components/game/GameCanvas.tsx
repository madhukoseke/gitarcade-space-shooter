"use client";

import { useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import type { GameEngine } from "@/game/core/GameEngine";
import type { ContributionWeek } from "@/game/types/ContributionTypes";
import type { InputState } from "@/game/types/GameTypes";
import type { QualityPreset } from "@/stores/settingsStore";
import { CameraRig, GameContext, type GameContextValue, type SimulationMode } from "./GameContext";
import type { DebugStats } from "./DebugStats";
import { GameScene } from "./GameScene";
import type { TagLayer } from "./TagLayer";

export interface GameCanvasProps {
  engine: GameEngine;
  getInput: (dt: number) => InputState;
  mode: () => SimulationMode;
  quality: QualityPreset;
  reducedEffects: boolean;
  /** When provided, the contribution-graph intro is rendered. */
  weeks?: ContributionWeek[];
  label?: string;
  tags?: TagLayer;
  debug?: DebugStats;
}

/** WebGL canvas. All HUD text lives in HTML overlays outside this component. */
export default function GameCanvas({ engine, getInput, mode, quality, reducedEffects, weeks, label, tags, debug }: GameCanvasProps) {
  const rig = useMemo(() => new CameraRig(), []);
  const value = useMemo<GameContextValue>(
    () => ({ engine, rig, quality, reducedEffects, getInput, mode, tags, debug }),
    [engine, rig, quality, reducedEffects, getInput, mode, tags, debug],
  );

  return (
    <Canvas
      aria-label={label ?? "Game view"}
      role="img"
      dpr={quality === "high" ? [1, 2] : [1, 1.5]}
      camera={{ fov: 50, near: 0.1, far: 400, position: [0, 0, 26] }}
      gl={{ antialias: quality === "high", powerPreference: "high-performance" }}
      style={{ touchAction: "none" }}
      onCreated={({ gl }) => {
        // With post-processing a frame renders several passes; the debug probe
        // resets the counters itself so it reports the whole frame.
        if (debug) gl.info.autoReset = false;
      }}
    >
      <GameContext.Provider value={value}>
        <GameScene weeks={weeks} />
      </GameContext.Provider>
    </Canvas>
  );
}
