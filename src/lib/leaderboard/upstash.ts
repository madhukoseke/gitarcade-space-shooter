import { BANS_KEY, StoreError, type LeaderboardStore } from "./store";
import type { LeaderboardEntry, RankedEntry } from "./types";

/**
 * Leaderboard store on Redis through Upstash's REST API (also what Vercel's
 * Redis integration provides). Plain fetch, no client library.
 *
 * Each board is a sorted set (callsign -> best score) plus a hash
 * (callsign -> entry JSON). Board commands run as Lua scripts, so a submit is
 * one atomic round trip. Bans are one plain set shared by all boards.
 */

const SUBMIT = `
local key, hkey = KEYS[1], KEYS[2]
local member, score, entry, size = ARGV[1], tonumber(ARGV[2]), ARGV[3], tonumber(ARGV[4])
local old = redis.call('ZSCORE', key, member)
local improved = 0
if (not old) or tonumber(old) < score then
  redis.call('ZADD', key, score, member)
  redis.call('HSET', hkey, member, entry)
  improved = 1
end
local n = redis.call('ZCARD', key)
if n > size then
  local drop = redis.call('ZRANGE', key, 0, n - size - 1)
  redis.call('ZREMRANGEBYRANK', key, 0, n - size - 1)
  redis.call('HDEL', hkey, unpack(drop))
end
local rank = redis.call('ZREVRANK', key, member)
if rank == false then rank = -1 end
local best = redis.call('ZSCORE', key, member)
if best == false then best = old or score end
return {improved, rank, tonumber(best)}
`;

const TOP = `
local members = redis.call('ZREVRANGE', KEYS[1], 0, tonumber(ARGV[1]) - 1)
if #members == 0 then return {} end
return redis.call('HMGET', KEYS[2], unpack(members))
`;

const REMOVE = `
local n = redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('HDEL', KEYS[2], ARGV[1])
return n
`;

const TIMEOUT_MS = 5000;

export function createUpstashStore(url: string, token: string, fetchImpl: typeof fetch = fetch): LeaderboardStore {
  const base = url.replace(/\/+$/, "");

  async function command(args: (string | number)[]): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchImpl(base, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(args.map(String)),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new StoreError(`request failed: ${(error as Error)?.name ?? "error"}`);
    }
    const body = (await response.json().catch(() => null)) as { result?: unknown; error?: string } | null;
    if (!response.ok || !body || body.error !== undefined) {
      throw new StoreError(`HTTP ${response.status}${body?.error ? `: ${body.error}` : ""}`);
    }
    return body.result;
  }

  return {
    async submit(board, entry, size) {
      const result = await command(["EVAL", SUBMIT, 2, board, `${board}:e`, entry.callsign, entry.score, JSON.stringify(entry), size]);
      if (!Array.isArray(result) || result.length !== 3) throw new StoreError("unexpected submit reply");
      const [improved, rank, best] = result.map(Number);
      return { improved: improved === 1, rank: rank >= 0 ? rank + 1 : null, best };
    },
    async top(board, limit) {
      const result = await command(["EVAL", TOP, 2, board, `${board}:e`, limit]);
      if (!Array.isArray(result)) throw new StoreError("unexpected top reply");
      const entries: RankedEntry[] = [];
      for (const raw of result) {
        if (typeof raw !== "string") continue;
        try {
          entries.push({ ...(JSON.parse(raw) as LeaderboardEntry), rank: entries.length + 1 });
        } catch {
          // A corrupt entry is skipped rather than failing the whole board.
        }
      }
      return entries;
    },
    async remove(board, callsign) {
      return Number(await command(["EVAL", REMOVE, 2, board, `${board}:e`, callsign])) === 1;
    },
    async ban(key) {
      return Number(await command(["SADD", BANS_KEY, key])) === 1;
    },
    async unban(key) {
      return Number(await command(["SREM", BANS_KEY, key])) === 1;
    },
    async isBanned(key) {
      const result = await command(["SISMEMBER", BANS_KEY, key]);
      if (result !== 0 && result !== 1) throw new StoreError("unexpected ban reply");
      return result === 1;
    },
    async bans() {
      const result = await command(["SMEMBERS", BANS_KEY]);
      if (!Array.isArray(result)) throw new StoreError("unexpected bans reply");
      return result.map(String).sort();
    },
  };
}
