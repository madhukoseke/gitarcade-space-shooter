"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { useMediaQuery } from "@/components/ui/useMediaQuery";
import { CanvasBoundary } from "@/components/game/CanvasBoundary";
import type { Frameloop } from "@/components/game/GameCanvas";
import { useWebGLSupport } from "@/components/game/webgl";

const PreviewCanvas = dynamic(() => import("./PreviewCanvas"), { ssr: false });

const noopSubscribe = () => () => {};
/** Data Saver (Chrome on Android and others): the browser asks sites to skip optional downloads. */
const readSaveData = () => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

/**
 * Live preview: the real engine and renderer running the simulated demo
 * calendar on autopilot. Frozen when the visitor prefers reduced motion, and
 * not rendering at all while scrolled out of view.
 */
export function GamePreview() {
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const coarse = useMediaQuery("(pointer: coarse)");
  const frame = useRef<HTMLDivElement>(null);
  // The WebGL bundle is the heaviest part of the landing page, so the canvas
  // mounts only once the preview is on screen and the browser is idle.
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  // Without WebGL (or if the renderer fails) the static poster stays, and the rest of the page keeps working.
  const webgl = useWebGLSupport();
  const [failed, setFailed] = useState(false);
  const onFail = useCallback(() => setFailed(true), []);
  // With Data Saver on, the WebGL bundle only downloads when the visitor asks for it.
  const saveData = useSyncExternalStore(noopSubscribe, readSaveData, () => false);
  const live = mounted && webgl && !failed;

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let idle = 0;
    let scheduled = false;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    // Stays attached: visibility also decides whether the preview renders frames.
    const observer = new IntersectionObserver((entries) => {
      const onScreen = entries.some((e) => e.isIntersecting);
      setVisible(onScreen);
      if (!onScreen || scheduled || readSaveData()) return;
      scheduled = true;
      const mount = () => setMounted(true);
      idle = w.requestIdleCallback ? w.requestIdleCallback(mount, { timeout: 1500 }) : window.setTimeout(mount, 200);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (w.cancelIdleCallback) w.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, []);

  // Reduced motion: one still frame. Off-screen: no frames at all.
  const frameloop: Frameloop = !visible ? "never" : reduceMotion ? "demand" : "always";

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
            <PreviewCanvas quality={coarse ? "low" : "high"} reduceMotion={reduceMotion} frameloop={frameloop} />
          </CanvasBoundary>
        ) : (
          <PreviewPoster />
        )}
        {saveData && webgl && !failed && !mounted ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <button type="button" className="btn" onClick={() => setMounted(true)}>
              Start live preview
            </button>
          </div>
        ) : null}
        <span className="pointer-events-none absolute left-3 top-3 rounded border border-amber/70 bg-black/60 px-2 py-0.5 text-[11px] font-bold tracking-widest text-amber">
          PREVIEW · SIMULATED DATA
        </span>
      </div>
      <figcaption className="mt-2 text-center text-[11px] text-muted">
        {!webgl || failed
          ? "Live preview needs WebGL, which this browser couldn't start."
          : saveData && !mounted
            ? "Data Saver is on, so the live preview waits until you start it."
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
