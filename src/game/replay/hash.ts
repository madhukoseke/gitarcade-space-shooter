import type { GameEngine } from "../core/GameEngine";

const view = new DataView(new ArrayBuffer(8));
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function mixByte(h: number, b: number): number {
  return Math.imul(h ^ b, FNV_PRIME) >>> 0;
}

/** Mixes the exact 64-bit pattern of a number, so a one-bit drift changes the hash. */
function mixNumber(h: number, v: number): number {
  view.setFloat64(0, v);
  for (let i = 0; i < 8; i++) h = mixByte(h, view.getUint8(i));
  return h;
}

function mixString(h: number, s: string): number {
  for (let i = 0; i < s.length; i++) h = mixByte(h, s.charCodeAt(i) & 0xff);
  return mixByte(h, 0);
}

function mixValue(h: number, v: unknown): number {
  if (typeof v === "number") return mixNumber(h, v);
  if (typeof v === "boolean") return mixByte(h, v ? 1 : 0);
  if (typeof v === "string") return mixString(h, v);
  return h;
}

/** Mixes every own number, boolean and string field of a plain object, in key order. */
function mixObject(h: number, o: object): number {
  for (const value of Object.values(o)) h = mixValue(h, value);
  return h;
}

/**
 * FNV-1a hash of the gameplay state. Cosmetic state (particles, screen shake,
 * the Code Storm visual timer, the intro reveal) is left out, so the hash stops
 * changing once a run has ended.
 */
export function stateHash(g: GameEngine): string {
  let h = FNV_OFFSET;
  h = mixString(h, g.status);
  h = mixString(h, g.sectorPhase);
  h = mixNumber(h, g.sectorIndex);
  h = mixNumber(h, g.sectorTimer);
  h = mixNumber(h, g.wave);
  h = mixNumber(h, g.time);
  h = mixNumber(h, g.sway);
  h = mixNumber(h, g.attackTimer);
  h = mixNumber(h, g.powerUpTimer);
  h = mixNumber(h, g.hitStop);
  h = mixObject(h, g.player);
  h = mixObject(h, g.stats);
  h = mixObject(h, g.boss);
  for (let i = 0; i < g.enemies.length; i++) {
    const e = g.enemies[i];
    if (!e.active) continue;
    h = mixNumber(h, i);
    h = mixObject(h, e);
  }
  for (const pool of [g.shots, g.bullets]) {
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;
      h = mixNumber(h, i);
      h = mixObject(h, p);
    }
  }
  for (const u of g.powerUps) if (u.active) h = mixObject(h, u);
  return h.toString(16).padStart(8, "0");
}
