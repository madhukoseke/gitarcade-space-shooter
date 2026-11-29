"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import type { GameEngine } from "@/game/core/GameEngine";
import type { ContributionWeek } from "@/game/types/ContributionTypes";
import type { InputState } from "@/game/types/GameTypes";
import { audio } from "@/lib/audio/AudioManager";
import { useGameStore } from "@/stores/gameStore";
import { useSettingsStore, type QualityPreset } from "@/stores/settingsStore";
import { CameraRig, GameContext, type GameContextValue, type SimulationMode } from "./GameContext";
import type { DebugStats } from "./DebugStats";
import { GameScene } from "./GameScene";
import { FrameTimeWatch, loadPerfTier, savePerfTier, type PerfTier } from "./perfTier";
import type { TagLayer } from "./TagLayer";

export type Frameloop = "always" | "demand" | "never";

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
  /**
   * "game" (default) follows the play session: it renders on demand while
   * paused or on the result screen, pauses on graphics loss and steps quality
   * down when frames are slow. "preview" is the landing page's autoplay.
   */
  variant?: "game" | "preview";
  /** Preview only: "never" while off-screen, "demand" for a still frame. */
  frameloop?: Frameloop;
}

/** Feeds frame times to the step-down watcher while the simulation is running. */
function AdaptiveQuality({ watch, onSlow, mode }: { watch: FrameTimeWatch; onSlow: () => void; mode: () => SimulationMode }) {
  useFrame((_, delta) => {
    if (mode() !== "run") return;
    if (watch.sample(delta)) onSlow();
  });
  return null;
}

type GraphicsState = "ok" | "lost";

/** WebGL canvas. All HUD text lives in HTML overlays outside this component. */
export default function GameCanvas({
  engine, getInput, mode, quality, reducedEffects, weeks, label, tags, debug, variant = "game", frameloop,
}: GameCanvasProps) {
  const isGame = variant === "game";
  const rig = useMemo(() => new CameraRig(), []);

  // Automatic step-down applies only to the "Auto" setting, and only in the game.
  const autoQuality = useSettingsStore((s) => s.quality === "auto") && isGame;
  const [tier, setTier] = useState<PerfTier>(() => (typeof window === "undefined" ? 0 : loadPerfTier()));
  const effectiveTier: PerfTier = autoQuality ? tier : 0;
  const watch = useMemo(() => new FrameTimeWatch(), []);
  const stepDown = useCallback(() => {
    setTier((t) => {
      const next = Math.min(2, t + 1) as PerfTier;
      savePerfTier(next);
      return next;
    });
  }, []);

  const bloom = quality === "high" && !reducedEffects && effectiveTier < 2;
  // The bloom composer renders into its own buffers, so canvas MSAA would be thrown away.
  // `gl` options apply only when the context is created.
  const [antialias] = useState(() => quality === "high" && !bloom);
  const dpr: number | [number, number] = effectiveTier >= 1 ? 1 : quality === "high" ? [1, 2] : [1, 1.5];

  // Render only when something moves: a still frame while paused or on the result screen.
  const phase = useGameStore((s) => s.phase);
  const idlePhase = phase === "PAUSED" || phase === "GAME_OVER" || phase === "VICTORY";
  const [graphics, setGraphics] = useState<GraphicsState>("ok");
  const [generation, setGeneration] = useState(0);
  const loop: Frameloop = isGame ? (idlePhase || graphics === "lost" ? "demand" : "always") : (frameloop ?? "always");

  useEffect(() => {
    if (idlePhase) watch.reset();
  }, [idlePhase, watch]);

  const value = useMemo<GameContextValue>(
    () => ({ engine, rig, quality, reducedEffects, getInput, mode, tags, debug }),
    [engine, rig, quality, reducedEffects, getInput, mode, tags, debug],
  );

  // Mobile Safari can drop the WebGL context while the page is in the background.
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanup.current?.(), []);
  const watchContext = useCallback(
    (canvas: HTMLCanvasElement) => {
      cleanup.current?.();
      const onLost = (event: Event) => {
        event.preventDefault(); // allows the browser to restore the context
        setGraphics("lost");
        if (isGame && useGameStore.getState().phase === "PLAYING" && useGameStore.getState().setPhase("PAUSED")) {
          audio.suspend();
        }
      };
      // A restored context has lost every buffer and texture; a fresh canvas rebuilds them.
      const onRestored = () => {
        setGraphics("ok");
        setGeneration((g) => g + 1);
      };
      canvas.addEventListener("webglcontextlost", onLost);
      canvas.addEventListener("webglcontextrestored", onRestored);
      cleanup.current = () => {
        canvas.removeEventListener("webglcontextlost", onLost);
        canvas.removeEventListener("webglcontextrestored", onRestored);
      };
    },
    [isGame],
  );

  return (
    <>
      <Canvas
        key={generation}
        aria-label={label ?? "Game view"}
        role="img"
        dpr={dpr}
        frameloop={loop}
        camera={{ fov: 50, near: 0.1, far: 400, position: [0, 0, 26] }}
        gl={{ antialias, powerPreference: isGame ? "high-performance" : "default" }}
        style={{ touchAction: "none" }}
        onCreated={({ gl }) => {
          // With post-processing a frame renders several passes; the debug probe
          // resets the counters itself so it reports the whole frame.
          if (debug) gl.info.autoReset = false;
          watchContext(gl.domElement);
        }}
      >
        <GameContext.Provider value={value}>
          <GameScene weeks={weeks} bloom={bloom} />
          {autoQuality && effectiveTier < 2 ? <AdaptiveQuality watch={watch} onSlow={stepDown} mode={mode} /> : null}
        </GameContext.Provider>
      </Canvas>
      {graphics === "lost" ? (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 p-4" data-testid="graphics-lost">
          <div className="panel max-w-sm p-5 text-center text-sm" role="status">
            <p className="display text-amber">Graphics reset</p>
            <p className="mt-2 text-xs text-muted">The browser paused the 3D view. It should come back on its own.</p>
            <button
              type="button"
              className="btn mt-4"
              onClick={() => {
                setGraphics("ok");
                setGeneration((g) => g + 1);
              }}
            >
              Tap to continue
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
