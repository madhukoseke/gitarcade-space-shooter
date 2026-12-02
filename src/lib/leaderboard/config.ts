import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createMemoryStore, type LeaderboardStore } from "./store";
import { createUpstashStore } from "./upstash";

/**
 * Server configuration for the leaderboard.
 *
 * - `LEADERBOARD_SECRET`: signs served calendars. Required on Vercel. Off
 *   Vercel (local dev, `next start`, tests) a random per-process secret is used.
 * - `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (or Vercel's
 *   `KV_REST_API_URL` + `KV_REST_API_TOKEN`): the shared store. Required on
 *   Vercel. Off Vercel an in-memory store is used.
 *
 * On Vercel, a missing value turns the leaderboard off (503) rather than
 * silently using per-instance state that would lose scores.
 */

const deployed = () => !!process.env.VERCEL_ENV;

let devSecret: string | null = null;

export function leaderboardSecret(): string | null {
  const secret = process.env.LEADERBOARD_SECRET;
  if (secret) return secret;
  if (deployed()) return null;
  return (devSecret ??= randomBytes(32).toString("base64url"));
}

let cached: { id: string; store: LeaderboardStore } | null = null;

export function leaderboardStore(): LeaderboardStore | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  const id = url && token ? `upstash:${url}` : deployed() ? "" : "memory";
  if (!id) return null;
  if (cached?.id !== id) {
    cached = { id, store: url && token ? createUpstashStore(url, token) : createMemoryStore() };
  }
  return cached.store;
}

/**
 * True when the request carries `Authorization: Bearer <LEADERBOARD_ADMIN_TOKEN>`.
 * Always false when no admin token is configured.
 */
export function isLeaderboardAdmin(headers: Headers): boolean {
  const expected = process.env.LEADERBOARD_ADMIN_TOKEN;
  if (!expected || expected.length < 16) return false;
  const given = headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "";
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/** Missing leaderboard settings on a deploy, for the startup log. */
export function missingLeaderboardConfig(): string[] {
  const missing: string[] = [];
  if (!process.env.LEADERBOARD_SECRET) missing.push("LEADERBOARD_SECRET");
  if (!(process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL)) missing.push("UPSTASH_REDIS_REST_URL");
  if (!(process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)) missing.push("UPSTASH_REDIS_REST_TOKEN");
  return missing;
}

/** Test hook. */
export function resetLeaderboardConfig(): void {
  devSecret = null;
  cached = null;
}
