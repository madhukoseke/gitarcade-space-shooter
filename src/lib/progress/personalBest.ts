import type { DifficultyMode, GameResult } from "@/game/types/GameTypes";

export interface BestRecord {
  score: number;
  rating: string;
  sectorReached: number;
  victory: boolean;
  /** ISO timestamp of the run that set it. */
  at: string;
}

export interface BestOutcome {
  previous: BestRecord | null;
  best: BestRecord;
  isNew: boolean;
}

/** Minimal Storage subset so tests can pass a plain object. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const BEST_KEY = "commitfall-best-v1";
const MAX_ENTRIES = 200;

function defaultStore(): KeyValueStore | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

const entryKey = (username: string, mode: DifficultyMode) => `${username.toLowerCase()}|${mode}`;

function isRecord(value: unknown): value is BestRecord {
  const r = value as BestRecord;
  return !!r && typeof r === "object" && Number.isFinite(r.score) && typeof r.rating === "string" &&
    Number.isFinite(r.sectorReached) && typeof r.victory === "boolean" && typeof r.at === "string";
}

function readAll(store: KeyValueStore | null): Record<string, BestRecord> {
  if (!store) return {};
  try {
    const parsed: unknown = JSON.parse(store.getItem(BEST_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, BestRecord> = {};
    for (const [k, v] of Object.entries(parsed)) if (isRecord(v)) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

/** Personal best for a profile and difficulty, or null. Never throws. */
export function loadBest(username: string, mode: DifficultyMode, store = defaultStore()): BestRecord | null {
  return readAll(store)[entryKey(username, mode)] ?? null;
}

/**
 * Records a finished run and reports whether it beat the stored best. Scores
 * live only in this browser: they are not verified or shared anywhere.
 */
export function recordResult(
  username: string,
  mode: DifficultyMode,
  result: GameResult,
  store = defaultStore(),
  now: () => Date = () => new Date(),
): BestOutcome {
  const all = readAll(store);
  const key = entryKey(username, mode);
  const previous = all[key] ?? null;
  const candidate: BestRecord = {
    score: result.score,
    rating: result.rating,
    sectorReached: result.sectorReached,
    victory: result.victory,
    at: now().toISOString(),
  };
  const isNew = !previous || candidate.score > previous.score;
  const best = isNew ? candidate : previous;
  if (isNew && store) {
    all[key] = candidate;
    const keys = Object.keys(all);
    if (keys.length > MAX_ENTRIES) {
      keys.sort((a, b) => all[a].at.localeCompare(all[b].at));
      for (const k of keys.slice(0, keys.length - MAX_ENTRIES)) delete all[k];
    }
    try {
      store.setItem(BEST_KEY, JSON.stringify(all));
    } catch {
      // Storage full or blocked: the result screen still shows this run.
    }
  }
  return { previous, best, isNew };
}
