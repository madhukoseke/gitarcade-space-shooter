import { NextResponse, type NextRequest } from "next/server";
import { normalizeCallsign } from "@/lib/leaderboard/callsign";
import { isLeaderboardAdmin, leaderboardStore } from "@/lib/leaderboard/config";
import { banKey } from "@/lib/leaderboard/moderation";
import { StoreError, type LeaderboardStore } from "@/lib/leaderboard/store";
import { LEADERBOARD_ERRORS, type LeaderboardErrorCode } from "@/lib/leaderboard/types";
import { logEvent } from "@/lib/server/log";

/**
 * Callsign bans, for the admin only (`Authorization: Bearer <LEADERBOARD_ADMIN_TOKEN>`,
 * 404 otherwise). A ban covers every battlefield and look-alike spellings.
 * It stops new submissions; entries already on a board are removed with
 * `DELETE /api/leaderboard`.
 *
 * - GET: lists bans, in folded form (see `banKey`)
 * - PUT ?callsign=<callsign>: bans
 * - DELETE ?callsign=<callsign>: lifts the ban
 */

const NO_STORE = { "Cache-Control": "no-store" };

function errorResponse(code: LeaderboardErrorCode) {
  const { status, message } = LEADERBOARD_ERRORS[code];
  return NextResponse.json({ error: { code, message } }, { status, headers: NO_STORE });
}

async function handle(request: NextRequest, action: string, run: (store: LeaderboardStore) => Promise<object>) {
  if (!isLeaderboardAdmin(request.headers)) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Not found." } }, { status: 404, headers: NO_STORE });
  }
  const store = leaderboardStore();
  if (!store) return errorResponse("NOT_CONFIGURED");
  try {
    const body = await run(store);
    logEvent("leaderboard_ban", { action, ...body });
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof InvalidCallsign) return errorResponse("CALLSIGN");
    logEvent("leaderboard_ban", { action, outcome: "store_error", detail: error instanceof StoreError ? error.message : String(error) }, "error");
    return errorResponse("STORE");
  }
}

class InvalidCallsign extends Error {}

function requestedKey(request: NextRequest): string {
  const callsign = normalizeCallsign(request.nextUrl.searchParams.get("callsign"));
  if (!callsign) throw new InvalidCallsign();
  return banKey(callsign);
}

export async function GET(request: NextRequest) {
  return handle(request, "list", async (store) => ({ banned: await store.bans() }));
}

export async function PUT(request: NextRequest) {
  return handle(request, "ban", async (store) => {
    const key = requestedKey(request);
    return { callsign: key, added: await store.ban(key) };
  });
}

export async function DELETE(request: NextRequest) {
  return handle(request, "unban", async (store) => {
    const key = requestedKey(request);
    return { callsign: key, lifted: await store.unban(key) };
  });
}
