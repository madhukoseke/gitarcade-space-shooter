import { ENGINE_VERSION, GENERATOR_VERSION } from "@/game/core/GameConfig";
import type { DifficultyMode } from "@/game/types/GameTypes";
import type { LeaderboardEntry, RankedEntry } from "./types";

export interface StoreSubmitResult {
  improved: boolean;
  /** 1-based rank of the callsign's best, or null when it fell below the board size. */
  rank: number | null;
  /** The callsign's best score on the board. */
  best: number;
}

/**
 * Keeps one entry per callsign per board: its best score. Ordered by score,
 * highest first; equal scores order by callsign, Z to A (Redis's order).
 */
export interface LeaderboardStore {
  submit(board: string, entry: LeaderboardEntry, size: number): Promise<StoreSubmitResult>;
  top(board: string, limit: number): Promise<RankedEntry[]>;
  /** Removes a callsign's entry. Returns true when there was one. */
  remove(board: string, callsign: string): Promise<boolean>;
  /** Bans cover every board. Keys are in `banKey` form. Returns false when already banned. */
  ban(key: string): Promise<boolean>;
  /** Returns false when the key wasn't banned. */
  unban(key: string): Promise<boolean>;
  isBanned(key: string): Promise<boolean>;
  /** All banned keys, sorted. */
  bans(): Promise<string[]>;
}

/** Where bans live. Not versioned: a ban outlives engine updates. */
export const BANS_KEY = "lb:bans";

export class StoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreError";
  }
}

/**
 * Board key. Real profiles and the demo never share a board (a GitHub user may
 * be called `demo-pilot`). Engine and generator versions are part of the key:
 * a version bump changes the game, so it starts fresh boards.
 */
export function boardKey(username: string, mode: DifficultyMode, demo: boolean): string {
  const battlefield = demo ? "demo" : `gh:${username.toLowerCase()}`;
  return `lb:v${ENGINE_VERSION}.${GENERATOR_VERSION}:${battlefield}:${mode}`;
}

const order = (a: LeaderboardEntry, b: LeaderboardEntry) =>
  b.score - a.score || (a.callsign < b.callsign ? 1 : a.callsign > b.callsign ? -1 : 0);

/** In-process store for development and tests. Lost on restart; not shared between instances. */
export function createMemoryStore(): LeaderboardStore & { clear(): void } {
  const boards = new Map<string, Map<string, LeaderboardEntry>>();
  const banned = new Set<string>();
  return {
    async submit(board, entry, size) {
      let entries = boards.get(board);
      if (!entries) boards.set(board, (entries = new Map()));
      const old = entries.get(entry.callsign);
      const improved = !old || old.score < entry.score;
      if (improved) entries.set(entry.callsign, entry);
      const sorted = [...entries.values()].sort(order);
      for (const dropped of sorted.slice(size)) entries.delete(dropped.callsign);
      const index = sorted.findIndex((e) => e.callsign === entry.callsign);
      return {
        improved,
        rank: index >= 0 && index < size ? index + 1 : null,
        best: improved ? entry.score : old!.score,
      };
    },
    async top(board, limit) {
      const entries = [...(boards.get(board)?.values() ?? [])].sort(order).slice(0, limit);
      return entries.map((e, i) => ({ ...e, rank: i + 1 }));
    },
    async remove(board, callsign) {
      return boards.get(board)?.delete(callsign) ?? false;
    },
    async ban(key) {
      if (banned.has(key)) return false;
      banned.add(key);
      return true;
    },
    async unban(key) {
      return banned.delete(key);
    },
    async isBanned(key) {
      return banned.has(key);
    },
    async bans() {
      return [...banned].sort();
    },
    clear() {
      boards.clear();
      banned.clear();
    },
  };
}
