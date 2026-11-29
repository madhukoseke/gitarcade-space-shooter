import type { DifficultyMode } from "../types/GameTypes";
import { MASK_LIMIT } from "./quantize";

/** Bump when the replay format changes. */
export const REPLAY_VERSION = 1;
/** 20 minutes of fixed steps. Longer runs are not accepted for ranking. */
export const MAX_REPLAY_STEPS = 20 * 60 * 60;
/** A state hash is recorded after every this-many steps. */
export const CHECKPOINT_INTERVAL = 600;
/** Bytes per step in the unpacked frame buffer: moveX, moveY, button mask. */
export const FRAME_BYTES = 3;
/**
 * Upper bound on the encoded input string (base64url characters): the worst
 * case of MAX_REPLAY_STEPS, where every step is its own run (one varint byte
 * plus a frame). Analog sticks and touch joysticks change nearly every step,
 * so a real run can get close to this; keyboard runs are far smaller.
 */
export const MAX_REPLAY_DATA_CHARS = Math.ceil((MAX_REPLAY_STEPS * (1 + FRAME_BYTES) * 4) / 3);

const MODES: readonly DifficultyMode[] = ["relaxed", "normal", "hard"];

export interface ReplayHeader {
  /** Replay format version (REPLAY_VERSION). */
  v: number;
  /** ENGINE_VERSION that recorded the run. */
  engine: number;
  /** GENERATOR_VERSION used to build the world. */
  generator: number;
  mode: DifficultyMode;
  /** Arena layout; the other source of variation besides input. */
  portrait: boolean;
  /** Number of recorded fixed steps. */
  steps: number;
}

export interface Replay {
  header: ReplayHeader;
  /** Run-length encoded frames, base64url. */
  data: string;
  /** State hashes after every CHECKPOINT_INTERVAL steps (diagnostics only). */
  checkpoints: string[];
  /** State hash when the run ended (diagnostics only). */
  final: string;
}

export type ReplayErrorCode = "MALFORMED" | "VERSION" | "TOO_LONG";

export class ReplayError extends Error {
  constructor(readonly code: ReplayErrorCode, message: string) {
    super(message);
    this.name = "ReplayError";
  }
}

// ---- base64url (works in browsers and Node 16+, no Buffer needed) ----

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new ReplayError("MALFORMED", "Replay data is not base64url.");
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  let binary: string;
  try {
    binary = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  } catch {
    throw new ReplayError("MALFORMED", "Replay data is not base64url.");
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

// ---- run-length encoding of 3-byte frames: [varint run][x][y][mask] ----

/** Packs `steps` frames from `frames` into the encoded string. */
export function encodeFrames(frames: Uint8Array, steps: number): string {
  const out: number[] = [];
  let i = 0;
  while (i < steps) {
    const o = i * FRAME_BYTES;
    const x = frames[o], y = frames[o + 1], m = frames[o + 2];
    let run = 1;
    while (i + run < steps) {
      const p = (i + run) * FRAME_BYTES;
      if (frames[p] !== x || frames[p + 1] !== y || frames[p + 2] !== m) break;
      run++;
    }
    let v = run;
    while (v >= 0x80) {
      out.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    out.push(v, x, y, m);
    i += run;
  }
  return toBase64Url(Uint8Array.from(out));
}

/** Unpacks and validates the encoded frames. Throws ReplayError on bad input. */
export function decodeFrames(data: string, steps: number): Uint8Array {
  if (typeof data !== "string" || data.length > MAX_REPLAY_DATA_CHARS) {
    throw new ReplayError("TOO_LONG", "Replay data is too large.");
  }
  if (!Number.isInteger(steps) || steps < 0 || steps > MAX_REPLAY_STEPS) {
    throw new ReplayError("TOO_LONG", "Replay is too long.");
  }
  const bytes = fromBase64Url(data);
  const frames = new Uint8Array(steps * FRAME_BYTES);
  let pos = 0;
  let written = 0;
  while (pos < bytes.length) {
    let run = 0;
    let shift = 0;
    for (;;) {
      if (pos >= bytes.length || shift > 21) throw new ReplayError("MALFORMED", "Replay run length is invalid.");
      const b = bytes[pos++];
      run |= (b & 0x7f) << shift;
      if (b < 0x80) break;
      shift += 7;
    }
    if (run <= 0 || pos + 3 > bytes.length) throw new ReplayError("MALFORMED", "Replay frame is truncated.");
    const x = bytes[pos], y = bytes[pos + 1], m = bytes[pos + 2];
    pos += 3;
    if (m >= MASK_LIMIT) throw new ReplayError("MALFORMED", "Replay button mask is invalid.");
    if (written + run > steps) throw new ReplayError("MALFORMED", "Replay has more frames than its header says.");
    for (let k = 0; k < run; k++) {
      const o = (written + k) * FRAME_BYTES;
      frames[o] = x;
      frames[o + 1] = y;
      frames[o + 2] = m;
    }
    written += run;
  }
  if (written !== steps) throw new ReplayError("MALFORMED", "Replay has fewer frames than its header says.");
  return frames;
}

/** Signed axis step stored in one byte (two's complement). */
export const byteToStep = (b: number): number => (b > 127 ? b - 256 : b);
export const stepToByte = (s: number): number => s & 0xff;

const isHash = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}$/.test(v);

/**
 * Checks an untrusted value (e.g. a request body) and returns a typed Replay.
 * Only structure is checked here; versions are checked by `simulateReplay`.
 */
export function parseReplay(value: unknown): Replay {
  const r = value as Replay;
  const h = r?.header;
  if (
    !r || typeof r !== "object" || !h || typeof h !== "object" ||
    !Number.isInteger(h.v) || !Number.isInteger(h.engine) || !Number.isInteger(h.generator) ||
    !MODES.includes(h.mode) || typeof h.portrait !== "boolean" || !Number.isInteger(h.steps) ||
    typeof r.data !== "string" || !Array.isArray(r.checkpoints) || !r.checkpoints.every(isHash) || !isHash(r.final)
  ) {
    throw new ReplayError("MALFORMED", "Replay is malformed.");
  }
  if (h.steps < 0 || h.steps > MAX_REPLAY_STEPS || r.data.length > MAX_REPLAY_DATA_CHARS) {
    throw new ReplayError("TOO_LONG", "Replay is too long.");
  }
  if (r.checkpoints.length > Math.floor(MAX_REPLAY_STEPS / CHECKPOINT_INTERVAL)) {
    throw new ReplayError("MALFORMED", "Replay has too many checkpoints.");
  }
  return {
    header: { v: h.v, engine: h.engine, generator: h.generator, mode: h.mode, portrait: h.portrait, steps: h.steps },
    data: r.data,
    checkpoints: [...r.checkpoints],
    final: r.final,
  };
}
