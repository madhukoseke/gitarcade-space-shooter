import type { Camera } from "three";

// Type-only three import: GameClient loads this module up front, and a value
// import would pull the three.js core into the /play first load.
export { shortDate } from "@/lib/dates";

export type TagTone = "day" | "peak" | "plain";

interface Slot {
  el: HTMLDivElement | null;
  active: boolean;
  x: number;
  y: number;
  age: number;
}

export const TAG_SLOTS = 6;

/**
 * Same result as three's `Vector3.project(camera)` for x and y: world space to
 * normalized device coordinates, using the camera's matrices directly.
 */
export function projectToNdc(x: number, y: number, z: number, camera: Camera): [number, number] {
  const v = camera.matrixWorldInverse.elements;
  const vx = v[0] * x + v[4] * y + v[8] * z + v[12];
  const vy = v[1] * x + v[5] * y + v[9] * z + v[13];
  const vz = v[2] * x + v[6] * y + v[10] * z + v[14];
  const vw = v[3] * x + v[7] * y + v[11] * z + v[15];
  const p = camera.projectionMatrix.elements;
  const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12] * vw;
  const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13] * vw;
  const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15] * vw;
  const inv = cw !== 0 ? 1 / cw : 0;
  return [cx * inv, cy * inv];
}
const LIFETIME = 0.9;
const RISE = 1.1;

/**
 * Floating kill labels ("Mar 14 · 9  +400 ×3"). A fixed pool of DOM nodes,
 * written directly each frame, so React never re-renders for them.
 */
export class TagLayer {
  readonly slots: Slot[] = Array.from({ length: TAG_SLOTS }, () => ({ el: null, active: false, x: 0, y: 0, age: 0 }));
  private next = 0;

  attach(index: number, el: HTMLDivElement | null): void {
    this.slots[index].el = el;
  }

  /** Newest replaces oldest once the pool is full. */
  spawn(x: number, y: number, primary: string, secondary: string, tone: TagTone): void {
    const slot = this.slots[this.next];
    this.next = (this.next + 1) % TAG_SLOTS;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.age = 0;
    const el = slot.el;
    if (!el) return;
    el.dataset.tone = tone;
    const [a, b] = el.children as unknown as [HTMLElement, HTMLElement];
    if (a) a.textContent = primary;
    if (b) b.textContent = secondary;
    el.style.opacity = "0";
  }

  clear(): void {
    for (const slot of this.slots) {
      slot.active = false;
      if (slot.el) slot.el.style.opacity = "0";
    }
  }

  /** Projects each live tag from world to screen space. Call once per frame. */
  update(dt: number, camera: Camera, width: number, height: number): void {
    for (const slot of this.slots) {
      if (!slot.active || !slot.el) continue;
      slot.age += dt;
      if (slot.age >= LIFETIME) {
        slot.active = false;
        slot.el.style.opacity = "0";
        continue;
      }
      const k = slot.age / LIFETIME;
      const [nx, ny] = projectToNdc(slot.x, slot.y + 0.6 + k * RISE, 0, camera);
      const sx = (nx * 0.5 + 0.5) * width;
      const sy = (-ny * 0.5 + 0.5) * height;
      slot.el.style.transform = `translate(-50%, -100%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
      slot.el.style.opacity = String(k < 0.15 ? k / 0.15 : 1 - Math.max(0, (k - 0.6) / 0.4));
    }
  }
}
