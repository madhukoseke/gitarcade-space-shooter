import type { WebGLRenderer } from "three";
import type { GameEngine } from "@/game/core/GameEngine";

const WINDOW = 240;

/**
 * On-screen performance readout for `?debug=1`. Samples frame time and the
 * renderer's draw calls every frame and writes plain text to a DOM node four
 * times a second. Costs nothing when the flag is off because it is never created.
 */
export class DebugStats {
  el: HTMLPreElement | null = null;
  private readonly times = new Float32Array(WINDOW);
  private readonly sorted = new Float32Array(WINDOW);
  private count = 0;
  private cursor = 0;
  private sinceWrite = 0;
  calls = 0;
  triangles = 0;

  attach(el: HTMLPreElement | null): void {
    this.el = el;
  }

  /** Call at the start of every frame, before anything renders. */
  frame(dt: number, gl: WebGLRenderer, engine: GameEngine): void {
    // Totals from the previous frame (all passes, including post-processing).
    this.calls = gl.info.render.calls;
    this.triangles = gl.info.render.triangles;
    gl.info.reset();

    this.times[this.cursor] = dt * 1000;
    this.cursor = (this.cursor + 1) % WINDOW;
    this.count = Math.min(WINDOW, this.count + 1);
    this.sinceWrite += dt;
    if (this.sinceWrite < 0.25 || !this.el) return;
    this.sinceWrite = 0;

    const n = this.count;
    this.sorted.set(this.times);
    const view = this.sorted.subarray(0, n).sort();
    const p50 = view[Math.floor(n * 0.5)] ?? 0;
    const p95 = view[Math.floor(n * 0.95)] ?? 0;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += view[i];
    const fps = sum > 0 ? (n * 1000) / sum : 0;
    let enemies = 0;
    let shots = 0;
    let bullets = 0;
    let particles = 0;
    for (const e of engine.enemies) if (e.active) enemies++;
    for (const s of engine.shots) if (s.active) shots++;
    for (const b of engine.bullets) if (b.active) bullets++;
    for (const q of engine.particles) if (q.active) particles++;

    this.el.dataset.calls = String(this.calls);
    this.el.dataset.fps = fps.toFixed(1);
    this.el.textContent =
      `FPS ${fps.toFixed(0)}  frame p50 ${p50.toFixed(1)} ms  p95 ${p95.toFixed(1)} ms\n` +
      `draw calls ${this.calls}  triangles ${this.triangles}\n` +
      `enemies ${enemies}  shots ${shots}  bullets ${bullets}  particles ${particles}\n` +
      `dpr ${gl.getPixelRatio().toFixed(2)}  hit-stop ${engine.hitStopEnabled ? "on" : "off"}`;
  }
}
