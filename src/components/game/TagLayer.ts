import type { Camera } from "three";
import { Vector3 } from "three";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-03-14" -> "Mar 14", independent of the viewer's time zone. */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return m >= 1 && m <= 12 && d ? `${MONTHS[m - 1]} ${d}` : iso;
}

export type TagTone = "day" | "peak" | "plain";

interface Slot {
  el: HTMLDivElement | null;
  active: boolean;
  x: number;
  y: number;
  age: number;
}

export const TAG_SLOTS = 6;
const LIFETIME = 0.9;
const RISE = 1.1;

/**
 * Floating kill labels ("Mar 14 · 9  +400 ×3"). A fixed pool of DOM nodes,
 * written directly each frame, so React never re-renders for them.
 */
export class TagLayer {
  readonly slots: Slot[] = Array.from({ length: TAG_SLOTS }, () => ({ el: null, active: false, x: 0, y: 0, age: 0 }));
  private next = 0;
  private readonly v = new Vector3();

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
      this.v.set(slot.x, slot.y + 0.6 + k * RISE, 0).project(camera);
      const sx = (this.v.x * 0.5 + 0.5) * width;
      const sy = (-this.v.y * 0.5 + 0.5) * height;
      slot.el.style.transform = `translate(-50%, -100%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
      slot.el.style.opacity = String(k < 0.15 ? k / 0.15 : 1 - Math.max(0, (k - 0.6) / 0.4));
    }
  }
}
