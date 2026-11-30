import { NextResponse, type NextRequest } from "next/server";
import type { DifficultyMode } from "@/game/types/GameTypes";
import { DEMO_USERNAME } from "@/lib/github/demo";
import { clientKey, createRateLimiter } from "@/lib/github/rateLimit";
import { USERNAME_PATTERN } from "@/lib/github/validation";
import { normalizeCallsign } from "@/lib/leaderboard/callsign";
import { isLeaderboardAdmin, leaderboardSecret, leaderboardStore } from "@/lib/leaderboard/config";
import { boardKey, StoreError } from "@/lib/leaderboard/store";
import { MAX_SUBMIT_BYTES, submitRun, SubmitError } from "@/lib/leaderboard/submit";
import { LEADERBOARD_ERRORS, TOP_LIMIT, type BoardResponse, type LeaderboardErrorCode } from "@/lib/leaderboard/types";

// Verifying a submission re-runs the whole game (up to ~0.3 s of CPU), so
// submissions get a much tighter budget than reads. Per instance; add an edge
// rate limit in front of this route in production.
const submitLimiter = createRateLimiter(6, 60_000);
const readLimiter = createRateLimiter(60, 60_000);
const MODES: readonly DifficultyMode[] = ["relaxed", "normal", "hard"];

function errorResponse(code: LeaderboardErrorCode, headers?: Record<string, string>) {
  const info = LEADERBOARD_ERRORS[code];
  return NextResponse.json({ error: { code, message: info.message } }, { status: info.status, headers: { "Cache-Control": "no-store", ...headers } });
}

/** Reads at most `max` bytes of the body; null when it is longer. */
async function readBody(request: NextRequest, max: number): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/** GET /api/leaderboard?username=<login>&mode=<relaxed|normal|hard>[&demo=1] */
export async function GET(request: NextRequest) {
  const limit = readLimiter.check(clientKey(request.headers));
  if (!limit.allowed) return errorResponse("TOO_MANY_REQUESTS", { "Retry-After": String(limit.retryAfterSeconds) });

  const params = request.nextUrl.searchParams;
  const demo = params.get("demo") === "1";
  const username = demo ? DEMO_USERNAME : (params.get("username") ?? "");
  const mode = params.get("mode") as DifficultyMode;
  if (!USERNAME_PATTERN.test(username) || !MODES.includes(mode)) return errorResponse("INVALID");

  const store = leaderboardStore();
  if (!store) return errorResponse("NOT_CONFIGURED");
  try {
    const body: BoardResponse = { mode, entries: await store.top(boardKey(username, mode, demo), TOP_LIMIT) };
    // Short CDN cache: boards change, but a burst of result screens shouldn't each hit the store.
    return NextResponse.json(body, { headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=45" } });
  } catch (error) {
    console.error("[leaderboard] read failed", error instanceof StoreError ? error.message : error);
    return errorResponse("STORE");
  }
}

/** POST /api/leaderboard: { username, demo?, weeks?, attestation?, callsign, replay } */
export async function POST(request: NextRequest) {
  const limit = submitLimiter.check(clientKey(request.headers));
  if (!limit.allowed) return errorResponse("TOO_MANY_REQUESTS", { "Retry-After": String(limit.retryAfterSeconds) });

  const store = leaderboardStore();
  if (!store) return errorResponse("NOT_CONFIGURED");

  const text = await readBody(request, MAX_SUBMIT_BYTES);
  if (text === null) return errorResponse("TOO_LARGE");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return errorResponse("INVALID");
  }

  const started = performance.now();
  try {
    const result = await submitRun(raw, { store, secret: leaderboardSecret() });
    console.info(
      `[leaderboard] ranked score=${result.score} rank=${result.rank ?? "-"} improved=${result.improved} mode=${result.mode} ms=${Math.round(performance.now() - started)}`,
    );
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof SubmitError) {
      console.info(`[leaderboard] rejected ${error.code}: ${error.message}`);
      return errorResponse(error.code);
    }
    if (error instanceof StoreError) {
      console.error(`[leaderboard] store failed: ${error.message}`);
      return errorResponse("STORE");
    }
    console.error("[leaderboard] unexpected error", error);
    return errorResponse("STORE");
  }
}

/**
 * DELETE /api/leaderboard?username=<login>|demo=1&callsign=<callsign>[&mode=<mode>]
 * Moderation: removes a callsign from a battlefield's boards (all difficulties
 * unless `mode` is given). Needs `Authorization: Bearer <LEADERBOARD_ADMIN_TOKEN>`;
 * answers 404 when no admin token is configured or it doesn't match.
 */
export async function DELETE(request: NextRequest) {
  if (!isLeaderboardAdmin(request.headers)) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Not found." } }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const params = request.nextUrl.searchParams;
  const demo = params.get("demo") === "1";
  const username = demo ? DEMO_USERNAME : (params.get("username") ?? "");
  const callsign = normalizeCallsign(params.get("callsign"));
  const mode = params.get("mode");
  if (!USERNAME_PATTERN.test(username) || !callsign || (mode !== null && !MODES.includes(mode as DifficultyMode))) {
    return errorResponse("INVALID");
  }
  const store = leaderboardStore();
  if (!store) return errorResponse("NOT_CONFIGURED");
  try {
    const boards = mode ? [mode as DifficultyMode] : MODES;
    let removed = 0;
    for (const m of boards) if (await store.remove(boardKey(username, m, demo), callsign)) removed++;
    console.info(`[leaderboard] admin removed ${callsign} from ${demo ? "demo" : username} (${boards.join(",")}): ${removed}`);
    return NextResponse.json({ removed }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[leaderboard] remove failed", error instanceof StoreError ? error.message : error);
    return errorResponse("STORE");
  }
}
