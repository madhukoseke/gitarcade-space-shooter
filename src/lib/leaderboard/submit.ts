import { z } from "zod";
import { MAX_REPLAY_DATA_CHARS, parseReplay, ReplayError, simulateReplay, type Replay } from "@/game/replay";
import type { ContributionWeek } from "@/game/types/ContributionTypes";
import { createDemoProfile, DEMO_USERNAME } from "@/lib/github/demo";
import { calendarWeeksSchema, USERNAME_PATTERN } from "@/lib/github/validation";
import { verifyCalendar } from "./attestation";
import { normalizeCallsign } from "./callsign";
import { banKey, isCallsignAllowed } from "./moderation";
import { logEvent } from "@/lib/server/log";
import { boardKey, type LeaderboardStore } from "./store";
import { BOARD_SIZE, TOP_LIMIT, type LeaderboardEntry, type LeaderboardErrorCode, type SubmitResponse } from "./types";

/** The largest accepted replay plus calendar JSON (~20 KB), checkpoints and headroom. */
export const MAX_SUBMIT_BYTES = MAX_REPLAY_DATA_CHARS + 64 * 1024;

const bodySchema = z.object({
  username: z.string().regex(USERNAME_PATTERN),
  demo: z.boolean().optional(),
  weeks: calendarWeeksSchema.optional(),
  attestation: z.string().max(256).optional(),
  callsign: z.string().max(40),
  replay: z.unknown(),
});

export type SubmitBody = z.input<typeof bodySchema>;

export class SubmitError extends Error {
  constructor(readonly code: LeaderboardErrorCode, detail: string) {
    super(detail);
    this.name = "SubmitError";
  }
}

let demoWeeks: ContributionWeek[] | null = null;

interface SubmitDeps {
  store: LeaderboardStore;
  /** Null when no secret is configured: only the demo can be ranked then. */
  secret: string | null;
  now?: () => number;
}

/**
 * Verifies a run and ranks it. The score always comes from re-running the
 * replay on the server; the client never sends one. Throws SubmitError.
 */
export async function submitRun(raw: unknown, { store, secret, now = Date.now }: SubmitDeps): Promise<SubmitResponse> {
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) throw new SubmitError("INVALID", "body failed validation");
  const body = parsed.data;

  const callsign = normalizeCallsign(body.callsign);
  if (!callsign) throw new SubmitError("CALLSIGN", "invalid callsign");
  if (!isCallsignAllowed(callsign)) throw new SubmitError("CALLSIGN_BLOCKED", "blocked callsign");

  let replay: Replay;
  try {
    replay = parseReplay(body.replay);
  } catch (error) {
    if (error instanceof ReplayError && error.code === "TOO_LONG") throw new SubmitError("TOO_LARGE", error.message);
    throw new SubmitError("INVALID", error instanceof Error ? error.message : "bad replay");
  }

  // The battlefield: the fixed demo calendar, or a calendar this server signed.
  const demo = body.demo === true;
  let weeks: ContributionWeek[];
  if (demo) {
    if (body.username !== DEMO_USERNAME) throw new SubmitError("INVALID", "demo run with a non-demo username");
    weeks = demoWeeks ??= createDemoProfile().calendar.weeks;
  } else {
    if (!secret) throw new SubmitError("NOT_CONFIGURED", "no leaderboard secret");
    if (!body.weeks || !body.attestation) throw new SubmitError("CALENDAR", "missing calendar or attestation");
    weeks = body.weeks as ContributionWeek[];
    const check = verifyCalendar(body.attestation, body.username, weeks, secret, now());
    if (!check.ok) throw new SubmitError("CALENDAR", `attestation ${check.reason}`);
  }

  // Last check before the expensive part: it costs a store round trip.
  if (await store.isBanned(banKey(callsign))) throw new SubmitError("CALLSIGN_BLOCKED", "banned callsign");

  let outcome;
  try {
    outcome = simulateReplay({ username: body.username, weeks, replay });
  } catch (error) {
    if (error instanceof ReplayError) {
      throw new SubmitError(error.code === "VERSION" ? "VERSION" : error.code === "TOO_LONG" ? "TOO_LARGE" : "INVALID", error.message);
    }
    throw error;
  }
  if (outcome.verdict === "incomplete") throw new SubmitError("NOT_FINISHED", "run still in progress");
  if (outcome.verdict === "ended_early") throw new SubmitError("REJECTED", `ended at step ${outcome.stepsRun} of ${replay.header.steps}`);
  if (outcome.firstMismatch !== null) {
    // Ranked anyway (the server's own result is what counts), but worth knowing about:
    // an honest client should never diverge.
    logEvent("leaderboard_checkpoint_mismatch", { checkpoint: outcome.firstMismatch, username: body.username, mode: replay.header.mode }, "warn");
  }

  const { result } = outcome;
  const entry: LeaderboardEntry = {
    callsign,
    score: result.score,
    rating: result.rating,
    victory: result.victory,
    sectorReached: result.sectorReached,
    sectorCount: result.sectorCount,
    kills: result.kills,
    time: Math.round(result.time * 10) / 10,
    at: now(),
  };
  const board = boardKey(body.username, replay.header.mode, demo);
  const ranked = await store.submit(board, entry, BOARD_SIZE);
  const entries = await store.top(board, TOP_LIMIT);
  return { mode: replay.header.mode, entries, score: entry.score, ...ranked };
}
