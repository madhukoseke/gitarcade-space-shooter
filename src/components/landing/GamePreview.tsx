"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { GameEngine } from "@/game/core/GameEngine";
import { generateWorld } from "@/game/generation/SectorGenerator";
import { autopilotInput } from "@/game/systems/Autopilot";
import { createInput } from "@/game/types/GameTypes";
import { createDemoProfile } from "@/lib/github/demo";
import { useMediaQuery } from "@/components/ui/useMediaQuery";
import type { SimulationMode } from "@/components/game/GameContext";
import { CanvasBoundary } from "@/components/game/CanvasBoundary";
import { useWebGLSupport } from "@/components/game/webgl";

const GameCanvas = dynamic(() => import("@/components/game/GameCanvas"), { ssr: false });

/**
 * Live preview: the real engine and renderer running the simulated demo
 * calendar on autopilot. Frozen when the visitor prefers reduced motion.
 */
export function GamePreview() {
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const coarse = useMediaQuery("(pointer: coarse)");
  const engine = useMemo(() => {
    const arena = { halfW: 13, halfH: 8, portrait: false };
    const profile = createDemoProfile();
    const world = generateWorld(profile.username, profile.calendar.weeks, arena);
    return new GameEngine({ sectors: world.sectors, arena, seed: world.seed, attract: true, particleCap: 220 });
  }, []);
  const input = useMemo(() => createInput(), []);
  const pilot = useRef({ targetId: "", retarget: 0 });
  const frame = useRef<HTMLDivElement>(null);
  // The WebGL bundle is the heaviest part of the landing page, so the canvas
  // mounts only once the preview is on screen and the browser is idle.
  const [mounted, setMounted] = useState(false);
  // Without WebGL (or if the renderer fails) the static poster stays, and the rest of the page keeps working.
  const webgl = useWebGLSupport();
  const [failed, setFailed] = useState(false);
  const onFail = useCallback(() => setFailed(true), []);
  const live = mounted && webgl && !failed;

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let idle = 0;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        const mount = () => setMounted(true);
        idle = w.requestIdleCallback ? w.requestIdleCallback(mount, { timeout: 1500 }) : window.setTimeout(mount, 200);
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (w.cancelIdleCallback) w.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, []);

  const getInput = useCallback(
    (dt: number) => {
      autopilotInput(engine, input, pilot.current, dt);
      return input;
    },
    [engine, input],
  );
  const mode = useCallback((): SimulationMode => (reduceMotion ? "frozen" : "run"), [reduceMotion]);

  return (
    <figure className="mx-auto w-full max-w-xl">
      <div
        ref={frame}
        data-testid="game-preview"
        data-mounted={live ? "true" : "false"}
        className="relative aspect-video overflow-hidden rounded-xl border border-line bg-black/60 shadow-[0_0_60px_rgba(57,211,83,0.12)]"
      >
        {live ? (
          <CanvasBoundary onFail={onFail}>
            <GameCanvas
              engine={engine}
              getInput={getInput}
              mode={mode}
              quality={coarse ? "low" : "high"}
              reducedEffects={reduceMotion}
              label="Game preview: an autopilot ship fighting a fleet built from simulated contribution data"
            />
          </CanvasBoundary>
        ) : (
          <PreviewPoster />
        )}
        <span className="pointer-events-none absolute left-3 top-3 rounded border border-amber/70 bg-black/60 px-2 py-0.5 text-[10px] font-bold tracking-widest text-amber">
          PREVIEW · SIMULATED DATA
        </span>
      </div>
      <figcaption className="mt-2 text-center text-[11px] text-muted">
        {!webgl || failed
          ? "Live preview needs WebGL, which this browser couldn't start."
          : reduceMotion
            ? "Preview paused because your system prefers reduced motion."
            : "Live preview running on autopilot."}
      </figcaption>
    </figure>
  );
}

/** Static stand-in shown until the live preview mounts: a contribution-style grid. */
function PreviewPoster() {
  const greens = ["#161b22", "#0e4429", "#006d32", "#26a641", "#39d353"];
  return (
    <div className="absolute inset-0 flex items-center justify-center" aria-hidden>
      <div className="grid grid-flow-col grid-rows-7 gap-[3px] opacity-70">
        {Array.from({ length: 7 * 20 }, (_, i) => (
          <span key={i} className="h-2.5 w-2.5 rounded-[2px]" style={{ background: greens[(i * 7 + (i % 7) * 3) % 5] }} />
        ))}
      </div>
    </div>
  );
}
