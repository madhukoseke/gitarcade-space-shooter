/**
 * Automatic quality step-down for the "Auto" graphics setting. If frames stay
 * slow, the renderer first drops the pixel ratio to 1, then turns bloom off.
 * The reached tier is remembered in localStorage so the next visit starts there.
 */
export type PerfTier = 0 | 1 | 2;

export const SLOW_FRAME_S = 0.02;
export const SLOW_FOR_S = 2;
/** Ignore the first moments after mount, when shader compilation causes hitches. */
export const WARMUP_S = 1.5;
/** A frame this long is a tab switch or a debugger pause, not slow rendering. */
const OUTLIER_S = 0.25;

const KEY = "commitfall-perf-tier";

export function loadPerfTier(): PerfTier {
  try {
    const raw = Number(window.localStorage.getItem(KEY));
    return raw === 1 || raw === 2 ? raw : 0;
  } catch {
    return 0;
  }
}

export function savePerfTier(tier: PerfTier): void {
  try {
    window.localStorage.setItem(KEY, String(tier));
  } catch {
    // Storage blocked: the step-down still applies for this visit.
  }
}

/**
 * Tracks frame times and says when to step down. Uses a smoothed frame time
 * so one long frame (garbage collection, a new effect) doesn't count.
 */
export class FrameTimeWatch {
  private avg = 1 / 60;
  private slowFor = 0;
  private age = 0;

  /** Feed one frame's duration in seconds. Returns true once frames have been slow for long enough. */
  sample(delta: number): boolean {
    if (delta <= 0 || delta > OUTLIER_S) return false;
    this.age += delta;
    this.avg += (delta - this.avg) * 0.1;
    if (this.age < WARMUP_S) return false;
    this.slowFor = this.avg > SLOW_FRAME_S ? this.slowFor + delta : 0;
    if (this.slowFor < SLOW_FOR_S) return false;
    this.reset();
    return true;
  }

  /** Starts over, for example after a step-down or a pause. */
  reset(): void {
    this.avg = 1 / 60;
    this.slowFor = 0;
    this.age = 0;
  }
}
