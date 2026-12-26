import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ENGINE_VERSION } from "@/game/core/GameConfig";
import { decodeFrames, encodeFrames, FRAME_BYTES, type Replay } from "@/game/replay";
import type { ContributionWeek } from "@/game/types/ContributionTypes";
import { createDemoProfile, DEMO_USERNAME } from "@/lib/github/demo";
import { calendarDigest, signCalendar, verifyCalendar, ATTESTATION_MAX_AGE_MS } from "@/lib/leaderboard/attestation";
import { normalizeCallsign } from "@/lib/leaderboard/callsign";
import { leaderboardSecret, leaderboardStore, resetLeaderboardConfig } from "@/lib/leaderboard/config";
import { boardKey, createMemoryStore, StoreError } from "@/lib/leaderboard/store";
import { MAX_SUBMIT_BYTES, submitRun, SubmitError, type SubmitBody } from "@/lib/leaderboard/submit";
import type { LeaderboardEntry } from "@/lib/leaderboard/types";
import { createUpstashStore } from "@/lib/leaderboard/upstash";
import { LANDSCAPE, makeEngine, makeWeeks, playRun } from "./helpers";

const SECRET = "test-secret-0123456789";
const demoWeeks = createDemoProfile().calendar.weeks;

/** Plays a bot run to the end (or for `frames` frames) and returns the replay and the client's own result. */
function record(weeks: ContributionWeek[], username: string, frames = 60 * 60 * 15) {
  const engine = makeEngine(weeks, LANDSCAPE, username);
  engine.mode = "relaxed";
  engine.reset();
  const recorder = playRun(engine, frames);
  return { replay: recorder.finish(engine), result: engine.result(), status: engine.status };
}

// Full runs shared by the tests: the demo battlefield and a short live one.
const demoRun = record(demoWeeks, DEMO_USERNAME);
const liveWeeks = makeWeeks(8, (w, d) => ((w * 2 + d) % 5) as 0 | 1 | 2 | 3 | 4);
const liveRun = record(liveWeeks, "Octocat");

const json = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function demoBody(overrides: Partial<SubmitBody> = {}): SubmitBody {
  return { username: DEMO_USERNAME, demo: true, callsign: "ace", replay: json(demoRun.replay), ...overrides };
}

function liveBody(overrides: Partial<SubmitBody> = {}, now = Date.now()): SubmitBody {
  return {
    username: "Octocat",
    weeks: json(liveWeeks),
    attestation: signCalendar("Octocat", liveWeeks, SECRET, now),
    callsign: "ace",
    replay: json(liveRun.replay),
    ...overrides,
  };
}

/** Pads a replay with idle steps after the run ended: the server must notice. */
function padded(replay: Replay, extra: number): Replay {
  const steps = replay.header.steps + extra;
  const frames = new Uint8Array(steps * FRAME_BYTES);
  frames.set(decodeFrames(replay.data, replay.header.steps));
  return { ...replay, header: { ...replay.header, steps }, data: encodeFrames(frames, steps) };
}

const entry = (callsign: string, score: number): LeaderboardEntry => ({
  callsign,
  score,
  rating: "B",
  victory: false,
  sectorReached: 3,
  sectorCount: 13,
  kills: 10,
  time: 60,
  at: 1,
});

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetLeaderboardConfig();
});

describe("fixtures", () => {
  it("both bot runs reach the end", () => {
    expect(demoRun.status).not.toBe("running");
    expect(liveRun.status).not.toBe("running");
    expect(demoRun.result.score).toBeGreaterThan(0);
  });
});

describe("callsigns", () => {
  it("normalizes and validates", () => {
    expect(normalizeCallsign(" ace pilot ")).toBe("ACE_PILOT");
    expect(normalizeCallsign("x-1")).toBe("X-1");
    for (const bad of ["", "a", "-ace", "way_too_long_name", "ace!", "<b>", 42, null]) {
      expect(normalizeCallsign(bad)).toBeNull();
    }
  });
});

describe("calendar attestation", () => {
  const now = Date.UTC(2026, 10, 29);
  const token = signCalendar("Octocat", liveWeeks, SECRET, now);

  it("verifies the calendar it signed", () => {
    expect(verifyCalendar(token, "Octocat", json(liveWeeks), SECRET, now + 60_000)).toEqual({ ok: true });
  });

  it("rejects a changed calendar, user or secret", () => {
    const edited = json(liveWeeks);
    edited[3].days[2].count += 1;
    expect(verifyCalendar(token, "Octocat", edited, SECRET, now)).toEqual({ ok: false, reason: "MISMATCH" });
    expect(verifyCalendar(token, "octocat", liveWeeks, SECRET, now)).toEqual({ ok: false, reason: "MISMATCH" });
    expect(verifyCalendar(token, "Octocat", liveWeeks, "other-secret", now)).toEqual({ ok: false, reason: "MISMATCH" });
  });

  it("expires", () => {
    expect(verifyCalendar(token, "Octocat", liveWeeks, SECRET, now + ATTESTATION_MAX_AGE_MS + 1000)).toEqual({ ok: false, reason: "EXPIRED" });
    const future = signCalendar("Octocat", liveWeeks, SECRET, now + 60 * 60_000);
    expect(verifyCalendar(future, "Octocat", liveWeeks, SECRET, now)).toEqual({ ok: false, reason: "EXPIRED" });
  });

  it("rejects malformed tokens", () => {
    for (const bad of [undefined, 7, "", "a1", "a2.x.y", "a1.!!.abc", `${token}.x`, "a1." + "z".repeat(300)]) {
      expect(verifyCalendar(bad, "Octocat", liveWeeks, SECRET, now).ok).toBe(false);
    }
  });

  it("digests only what world generation reads, in order", () => {
    const reordered = json(liveWeeks).reverse();
    expect(calendarDigest(reordered)).not.toBe(calendarDigest(liveWeeks));
    expect(calendarDigest(json(liveWeeks))).toBe(calendarDigest(liveWeeks));
  });
});

describe("memory store", () => {
  it("keeps each callsign's best, ranks by score and trims the board", async () => {
    const store = createMemoryStore();
    expect(await store.submit("b", entry("AAA", 100), 3)).toEqual({ improved: true, rank: 1, best: 100 });
    expect(await store.submit("b", entry("BBB", 300), 3)).toEqual({ improved: true, rank: 1, best: 300 });
    expect(await store.submit("b", entry("AAA", 50), 3)).toEqual({ improved: false, rank: 2, best: 100 });
    expect(await store.submit("b", entry("CCC", 200), 3)).toEqual({ improved: true, rank: 2, best: 200 });
    // Below the board: accepted, but trimmed away straight after.
    expect(await store.submit("b", entry("DDD", 10), 3)).toEqual({ improved: true, rank: null, best: 10 });
    expect((await store.top("b", 10)).map((e) => [e.rank, e.callsign, e.score])).toEqual([
      [1, "BBB", 300],
      [2, "CCC", 200],
      [3, "AAA", 100],
    ]);
    expect(await store.top("other", 10)).toEqual([]);
  });

  it("orders ties like Redis (callsign Z to A)", async () => {
    const store = createMemoryStore();
    await store.submit("b", entry("ALPHA", 100), 10);
    await store.submit("b", entry("BRAVO", 100), 10);
    expect((await store.top("b", 10)).map((e) => e.callsign)).toEqual(["BRAVO", "ALPHA"]);
  });

  it("separates battlefields, the demo and versions in board keys", () => {
    expect(boardKey("Octocat", "normal", false)).toBe(boardKey("octocat", "normal", false));
    expect(boardKey(DEMO_USERNAME, "normal", false)).not.toBe(boardKey(DEMO_USERNAME, "normal", true));
    expect(boardKey("octocat", "hard", false)).not.toBe(boardKey("octocat", "normal", false));
    expect(boardKey("octocat", "hard", false)).toContain(`v${ENGINE_VERSION}.`);
  });
});

describe("Upstash store", () => {
  const reply = (result: unknown, status = 200) =>
    vi.fn(async () => new Response(JSON.stringify(status === 200 ? { result } : { error: "ERR boom" }), { status })) as unknown as typeof fetch;

  it("submits with one atomic script call", async () => {
    const fetchImpl = reply([1, 0, 4200]);
    const store = createUpstashStore("https://redis.example/", "tok", fetchImpl);
    expect(await store.submit("lb:x", entry("ACE", 4200), 100)).toEqual({ improved: true, rank: 1, best: 4200 });
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("https://redis.example");
    expect(init.headers.Authorization).toBe("Bearer tok");
    const args = JSON.parse(init.body);
    expect(args[0]).toBe("EVAL");
    expect(args.slice(2, 6)).toEqual(["2", "lb:x", "lb:x:e", "ACE"]);
    expect(args.every((a: unknown) => typeof a === "string")).toBe(true);
    expect(JSON.parse(args[7])).toMatchObject({ callsign: "ACE", score: 4200 });
  });

  it("maps a missing rank to null and reads boards in order", async () => {
    expect(await createUpstashStore("https://r", "t", reply([1, -1, 5])).submit("b", entry("ACE", 5), 100)).toEqual({ improved: true, rank: null, best: 5 });
    const rows = [JSON.stringify(entry("BBB", 300)), null, "{bad", JSON.stringify(entry("AAA", 100))];
    const top = await createUpstashStore("https://r", "t", reply(rows)).top("b", 10);
    expect(top.map((e) => [e.rank, e.callsign])).toEqual([
      [1, "BBB"],
      [2, "AAA"],
    ]);
  });

  it("turns HTTP and Redis errors into StoreError", async () => {
    await expect(createUpstashStore("https://r", "t", reply(null, 500)).top("b", 10)).rejects.toBeInstanceOf(StoreError);
    const offline = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(createUpstashStore("https://r", "t", offline).submit("b", entry("A1", 1), 1)).rejects.toBeInstanceOf(StoreError);
    await expect(createUpstashStore("https://r", "t", reply("OK")).submit("b", entry("A1", 1), 1)).rejects.toBeInstanceOf(StoreError);
  });
});

describe("submitRun", () => {
  const deps = (now = Date.now()): Parameters<typeof submitRun>[1] & { store: ReturnType<typeof createMemoryStore> } => ({
    store: createMemoryStore(),
    secret: SECRET,
    now: () => now,
  });

  const rejects = async (body: unknown, code: string, d = deps()) => {
    const error = await submitRun(body, d).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SubmitError);
    expect((error as SubmitError).code).toBe(code);
  };

  it("ranks a demo run with the server's own score", async () => {
    const d = deps();
    const res = await submitRun({ ...demoBody(), score: 99_999_999 }, d);
    expect(res.score).toBe(demoRun.result.score);
    expect(res).toMatchObject({ improved: true, rank: 1, best: demoRun.result.score, mode: "relaxed" });
    expect(res.entries[0]).toMatchObject({ rank: 1, callsign: "ACE", score: demoRun.result.score, kills: demoRun.result.kills });
    // Same run again: verified, but not an improvement.
    expect(await submitRun(demoBody(), d)).toMatchObject({ improved: false, rank: 1 });
  });

  it("ignores any calendar sent with a demo run", async () => {
    await expect(submitRun(demoBody({ weeks: json(liveWeeks) }), deps())).resolves.toMatchObject({ score: demoRun.result.score });
  });

  it("ranks a live run on the calendar the server signed", async () => {
    const d = deps();
    const res = await submitRun(liveBody(), d);
    expect(res.score).toBe(liveRun.result.score);
    // Live and demo boards never mix.
    expect(await d.store.top(boardKey("octocat", "relaxed", false), 10)).toHaveLength(1);
    expect(await d.store.top(boardKey(DEMO_USERNAME, "relaxed", true), 10)).toHaveLength(0);
  });

  it("rejects live runs without a valid, current attestation", async () => {
    const edited = json(liveWeeks);
    edited[1].days[1].level = 4;
    await rejects(liveBody({ weeks: edited }), "CALENDAR");
    await rejects(liveBody({ attestation: undefined }), "CALENDAR");
    await rejects(liveBody({ username: "someone-else" }), "CALENDAR");
    await rejects(liveBody({}, Date.now() - ATTESTATION_MAX_AGE_MS - 60_000), "CALENDAR");
    await rejects(liveBody(), "NOT_CONFIGURED", { ...deps(), secret: null });
  });

  it("only ranks finished runs that match the battlefield", async () => {
    const partial = record(demoWeeks, DEMO_USERNAME, 300);
    await rejects(demoBody({ replay: json(partial.replay) }), "NOT_FINISHED");
    await rejects(demoBody({ replay: json(padded(demoRun.replay, 120)) }), "REJECTED");
    // A live run replayed on the demo battlefield doesn't fit it: it ends at the wrong step, or not at all.
    const foreign = await submitRun(demoBody({ replay: json(liveRun.replay) }), deps()).catch((e: unknown) => e);
    expect(["REJECTED", "NOT_FINISHED"]).toContain((foreign as SubmitError).code);
  });

  it("rejects bad input", async () => {
    await rejects(demoBody({ callsign: "!" }), "CALLSIGN");
    await rejects(demoBody({ username: "octocat" }), "INVALID");
    await rejects(demoBody({ replay: { header: {} } }), "INVALID");
    await rejects({ ...demoBody(), replay: { ...demoRun.replay, header: { ...demoRun.replay.header, engine: ENGINE_VERSION + 1 } } }, "VERSION");
    await rejects(null, "INVALID");
    await rejects({ ...demoBody(), username: "bad name" }, "INVALID");
  });
});

describe("/api/leaderboard", () => {
  const route = () => import("@/app/api/leaderboard/route");
  const post = async (body: unknown, ip = "10.1.0.1") => {
    const { POST } = await route();
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return POST(new NextRequest("http://localhost/api/leaderboard", { method: "POST", body: text, headers: { "x-forwarded-for": ip, "content-type": "application/json" } }));
  };
  const get = async (query: string, ip = "10.1.0.1") => {
    const { GET } = await route();
    return GET(new NextRequest(`http://localhost/api/leaderboard${query}`, { headers: { "x-forwarded-for": ip } }));
  };

  it("submits and reads a demo board", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    expect((await (await get("?demo=1&mode=relaxed", "10.1.1.1")).json()).entries).toEqual([]);
    const response = await post(demoBody({ callsign: "route-ace" }), "10.1.1.1");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect((await response.json()).rank).toBe(1);
    const board = await get("?demo=1&mode=relaxed", "10.1.1.1");
    expect(board.headers.get("Cache-Control")).toContain("s-maxage=15");
    expect((await board.json()).entries[0]).toMatchObject({ callsign: "ROUTE-ACE", score: demoRun.result.score });
  });

  it("accepts a live run signed by its own contributions route", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const token = signCalendar("Octocat", liveWeeks, leaderboardSecret()!);
    const response = await post(liveBody({ attestation: token }), "10.1.2.1");
    expect(response.status).toBe(200);
    const board = await (await get("?username=octocat&mode=relaxed", "10.1.2.1")).json();
    expect(board.entries).toHaveLength(1);
  });

  it("rejects bad requests with safe errors", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const bad = await post("{not json", "10.1.3.1");
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe("INVALID");
    const big = await post({ ...demoBody(), pad: "x".repeat(MAX_SUBMIT_BYTES) }, "10.1.3.2");
    expect(big.status).toBe(413);
    const rejected = await post(demoBody({ replay: json(padded(demoRun.replay, 60)) }), "10.1.3.3");
    expect(rejected.status).toBe(422);
    expect((await rejected.json()).error).toEqual({ code: "REJECTED", message: expect.stringContaining("couldn't be verified") });
    for (const query of ["", "?mode=normal", "?username=octocat", "?username=octocat&mode=insane", "?username=bad%20name&mode=normal"]) {
      expect((await get(query, "10.1.3.4")).status).toBe(400);
    }
  });

  it("returns up to 50 entries when asked, and rejects bad limits", async () => {
    const store = leaderboardStore()!;
    for (let i = 0; i < 60; i++) await store.submit(boardKey("many", "hard", false), entry(`P${i}`, 1000 + i), 100);
    const read = async (q: string) => get(`?username=many&mode=hard${q}`, "10.1.6.1");
    expect((await (await read("")).json()).entries).toHaveLength(10);
    const page = await (await read("&limit=50")).json();
    expect(page.entries).toHaveLength(50);
    expect(page.entries[0]).toMatchObject({ rank: 1, callsign: "P59" });
    for (const bad of ["&limit=0", "&limit=51", "&limit=2.5", "&limit=x"]) expect((await read(bad)).status).toBe(400);
  });

  it("rate-limits submissions per client", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    let last = await post({}, "10.1.4.1");
    for (let i = 0; i < 6; i++) last = await post({}, "10.1.4.1");
    expect(last.status).toBe(429);
    expect(last.headers.get("Retry-After")).toBeTruthy();
  });

  it("is off on Vercel until the secret and store are configured", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("LEADERBOARD_SECRET", "");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("KV_REST_API_URL", "");
    vi.stubEnv("KV_REST_API_TOKEN", "");
    expect(leaderboardSecret()).toBeNull();
    expect(leaderboardStore()).toBeNull();
    const response = await get("?demo=1&mode=normal", "10.1.5.1");
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("NOT_CONFIGURED");
    expect((await post(demoBody(), "10.1.5.1")).status).toBe(503);
  });
});

describe("GET /api/github/contributions attestation", () => {
  it("signs the calendar it serves", async () => {
    vi.stubEnv("GITHUB_TOKEN", "t");
    const user = {
      login: "Octocat",
      name: null,
      avatarUrl: null,
      contributionsCollection: {
        contributionCalendar: {
          totalContributions: 0,
          weeks: demoWeeks.map((w) => ({
            contributionDays: w.days.map((d) => ({ date: d.date, contributionCount: d.count, contributionLevel: ["NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"][d.level] })),
          })),
        },
      },
    };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: { user } }))));
    const { clearContributionCache } = await import("@/lib/github/contributions");
    clearContributionCache();
    const { GET } = await import("@/app/api/github/contributions/route");
    const response = await GET(new NextRequest("http://localhost/api/github/contributions?username=octocat", { headers: { "x-forwarded-for": "10.2.0.1" } }));
    const profile = await response.json();
    expect(typeof profile.attestation).toBe("string");
    expect(verifyCalendar(profile.attestation, profile.username, profile.calendar.weeks, leaderboardSecret()!)).toEqual({ ok: true });
  });
});

describe("moderation", () => {
  it("blocks obvious abuse, look-alike spellings and reserved names", async () => {
    const { isCallsignAllowed } = await import("@/lib/leaderboard/moderation");
    for (const bad of ["FUCKER", "SH1T", "5H-1-T", "X_ASS_X", "ASS", "ADMIN", "GITHUB", "MOD", "N4ZI"]) {
      expect(isCallsignAllowed(bad), bad).toBe(false);
    }
    // Fragment matching has the classic false positive; accepted for the worst words.
    expect(isCallsignAllowed("SCUNTHORPE")).toBe(false);
    // Ordinary words that contain a short blocked word are fine.
    for (const ok of ["ACE", "PASSWORD", "CLASSIC", "GRAPES", "MODULO", "COCKPIT", "ASSASSIN", "TITAN", "HOEDOWN", "SPICE"]) {
      expect(isCallsignAllowed(ok), ok).toBe(true);
    }
  });

  it("takes extra fragments from LEADERBOARD_BLOCKLIST", async () => {
    const { isCallsignAllowed } = await import("@/lib/leaderboard/moderation");
    expect(isCallsignAllowed("BADWORD99")).toBe(true);
    vi.stubEnv("LEADERBOARD_BLOCKLIST", " badword , x ,");
    expect(isCallsignAllowed("BADWORD99")).toBe(false);
    expect(isCallsignAllowed("B4DW0RD")).toBe(false);
    expect(isCallsignAllowed("XRAY")).toBe(true); // single letters are ignored
  });

  it("refuses blocked callsigns at submission, as a retryable error", async () => {
    const error = await submitRun(demoBody({ callsign: "sh1t" }), { store: createMemoryStore(), secret: SECRET }).catch((e: unknown) => e);
    expect((error as SubmitError).code).toBe("CALLSIGN_BLOCKED");
  });

  it("stores remove entries", async () => {
    const store = createMemoryStore();
    await store.submit("b", entry("AAA", 1), 10);
    expect(await store.remove("b", "AAA")).toBe(true);
    expect(await store.remove("b", "AAA")).toBe(false);
    expect(await store.top("b", 10)).toEqual([]);
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ result: 1 }))) as unknown as typeof fetch;
    expect(await createUpstashStore("https://r", "t", fetchImpl).remove("lb:x", "AAA")).toBe(true);
    const args = JSON.parse((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
    expect(args.slice(2)).toEqual(["2", "lb:x", "lb:x:e", "AAA"]);
  });

  it("DELETE /api/leaderboard removes a callsign for an admin only", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const { DELETE, POST } = await import("@/app/api/leaderboard/route");
    const del = (query: string, token?: string) =>
      DELETE(new NextRequest(`http://localhost/api/leaderboard${query}`, { method: "DELETE", headers: token ? { authorization: `Bearer ${token}` } : {} }));
    await POST(new NextRequest("http://localhost/api/leaderboard", { method: "POST", body: JSON.stringify(demoBody({ callsign: "victim" })), headers: { "x-forwarded-for": "10.3.0.1" } }));

    // Off without a configured token, whatever is sent.
    expect((await del("?demo=1&callsign=victim", "anything")).status).toBe(404);
    vi.stubEnv("LEADERBOARD_ADMIN_TOKEN", "admin-token-0123456789");
    expect((await del("?demo=1&callsign=victim")).status).toBe(404);
    expect((await del("?demo=1&callsign=victim", "wrong-token-0123456789")).status).toBe(404);
    expect((await del("?demo=1", "admin-token-0123456789")).status).toBe(400);
    expect((await del("?demo=1&callsign=victim&mode=insane", "admin-token-0123456789")).status).toBe(400);

    const ok = await del("?demo=1&callsign=victim", "admin-token-0123456789");
    expect(await ok.json()).toEqual({ removed: 1 });
    expect((await leaderboardStore()!.top(boardKey(DEMO_USERNAME, "relaxed", true), 10)).map((e) => e.callsign)).not.toContain("VICTIM");
    expect(await (await del("?demo=1&callsign=victim&mode=relaxed", "admin-token-0123456789")).json()).toEqual({ removed: 0 });
  });

  it("stores keep bans", async () => {
    const store = createMemoryStore();
    expect(await store.ban("BADGUY")).toBe(true);
    expect(await store.ban("BADGUY")).toBe(false);
    expect(await store.isBanned("BADGUY")).toBe(true);
    expect(await store.bans()).toEqual(["BADGUY"]);
    expect(await store.unban("BADGUY")).toBe(true);
    expect(await store.unban("BADGUY")).toBe(false);
    expect(await store.isBanned("BADGUY")).toBe(false);

    const sent: string[][] = [];
    const replies: unknown[] = [1, 0, 1, ["B", "A"], 1, null];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string));
      return new Response(JSON.stringify({ result: replies.shift() }));
    }) as unknown as typeof fetch;
    const redis = createUpstashStore("https://r", "t", fetchImpl);
    expect(await redis.ban("A")).toBe(true);
    expect(await redis.isBanned("A")).toBe(false);
    expect(await redis.isBanned("A")).toBe(true);
    expect(await redis.bans()).toEqual(["A", "B"]);
    expect(await redis.unban("A")).toBe(true);
    // An unreadable reply must not let a banned callsign through.
    await expect(redis.isBanned("A")).rejects.toBeInstanceOf(StoreError);
    expect(sent.slice(0, 5)).toEqual([
      ["SADD", "lb:bans", "A"],
      ["SISMEMBER", "lb:bans", "A"],
      ["SISMEMBER", "lb:bans", "A"],
      ["SMEMBERS", "lb:bans"],
      ["SREM", "lb:bans", "A"],
    ]);
  });

  it("refuses a banned callsign and its look-alikes until the ban is lifted", async () => {
    const { banKey } = await import("@/lib/leaderboard/moderation");
    const store = createMemoryStore();
    await store.ban(banKey("BADGUY"));
    for (const callsign of ["badguy", "B4D-GUY", "bad_guy"]) {
      const error = await submitRun(demoBody({ callsign }), { store, secret: SECRET }).catch((e: unknown) => e);
      expect((error as SubmitError).code, callsign).toBe("CALLSIGN_BLOCKED");
    }
    // Only the whole callsign is banned, not names that contain it.
    expect((await submitRun(demoBody({ callsign: "badguy2" }), { store, secret: SECRET })).rank).toBe(1);
    await store.unban(banKey("BADGUY"));
    expect((await submitRun(demoBody({ callsign: "badguy" }), { store, secret: SECRET })).rank).not.toBeNull();
  });

  it("/api/leaderboard/bans bans, lists and unbans for an admin only", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const route = await import("@/app/api/leaderboard/bans/route");
    const token = "admin-token-0123456789";
    const call = (method: "GET" | "PUT" | "DELETE", query = "", bearer: string | null = token) =>
      route[method](new NextRequest(`http://localhost/api/leaderboard/bans${query}`, { method, headers: bearer ? { authorization: `Bearer ${bearer}` } : {} }));

    expect((await call("PUT", "?callsign=badguy")).status).toBe(404); // no token configured
    vi.stubEnv("LEADERBOARD_ADMIN_TOKEN", token);
    for (const method of ["GET", "PUT", "DELETE"] as const) {
      expect((await call(method, "?callsign=badguy", null)).status).toBe(404);
      expect((await call(method, "?callsign=badguy", "wrong-token-0123456789")).status).toBe(404);
    }
    expect((await call("PUT")).status).toBe(400);
    expect(await leaderboardStore()!.bans()).toEqual([]);

    expect(await (await call("PUT", "?callsign=b4d-guy")).json()).toEqual({ callsign: "BADGUY", added: true });
    expect(await (await call("PUT", "?callsign=badguy")).json()).toEqual({ callsign: "BADGUY", added: false });
    expect(await (await call("GET")).json()).toEqual({ banned: ["BADGUY"] });
    expect(await (await call("DELETE", "?callsign=bad_guy")).json()).toEqual({ callsign: "BADGUY", lifted: true });
    expect(await (await call("GET")).json()).toEqual({ banned: [] });

    vi.stubEnv("VERCEL_ENV", "production");
    resetLeaderboardConfig();
    expect((await call("GET")).status).toBe(503);
  });
});
