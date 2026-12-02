import type { Replay } from "@/game/replay";
import type { ContributionProfile } from "@/game/types/ContributionTypes";
import type { DifficultyMode } from "@/game/types/GameTypes";
import type { BoardResponse, LeaderboardErrorCode, SubmitResponse } from "./types";

/** Browser-side calls to /api/leaderboard. */

export class LeaderboardRequestError extends Error {
  constructor(readonly code: LeaderboardErrorCode | "NETWORK", message: string) {
    super(message);
    this.name = "LeaderboardRequestError";
  }
}

const NETWORK_MESSAGE = "Couldn't reach the leaderboard. Check your connection and try again.";

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(input, init);
  } catch (error) {
    if ((error as DOMException)?.name === "AbortError") throw error;
    throw new LeaderboardRequestError("NETWORK", NETWORK_MESSAGE);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const err = (body as { error?: { code?: LeaderboardErrorCode; message?: string } } | null)?.error;
    throw new LeaderboardRequestError(err?.code ?? "STORE", typeof err?.message === "string" ? err.message : NETWORK_MESSAGE);
  }
  return body as T;
}

/** True when this profile's runs can be ranked: the demo, or live data the server signed. */
export function canRank(profile: ContributionProfile): boolean {
  return !!profile.simulated || !!profile.attestation;
}

/** A battlefield's board: a GitHub login, or the demo. */
export interface BoardTarget {
  username: string;
  demo: boolean;
}

export function fetchBoardFor(
  { username, demo }: BoardTarget,
  mode: DifficultyMode,
  { limit, signal }: { limit?: number; signal?: AbortSignal } = {},
): Promise<BoardResponse> {
  const params = new URLSearchParams(demo ? { demo: "1", mode } : { username, mode });
  if (limit) params.set("limit", String(limit));
  return request<BoardResponse>(`/api/leaderboard?${params}`, { signal });
}

export function fetchBoard(profile: ContributionProfile, mode: DifficultyMode, signal?: AbortSignal): Promise<BoardResponse> {
  return fetchBoardFor({ username: profile.username, demo: !!profile.simulated }, mode, { signal });
}

/** Page path for a battlefield's leaderboard. */
export function leaderboardPath({ username, demo }: BoardTarget): string {
  return demo ? "/demo/leaderboard" : `/play/${encodeURIComponent(username)}/leaderboard`;
}

export function submitScore(profile: ContributionProfile, replay: Replay, callsign: string): Promise<SubmitResponse> {
  const body = profile.simulated
    ? { username: profile.username, demo: true, callsign, replay }
    : { username: profile.username, weeks: profile.calendar.weeks, attestation: profile.attestation, callsign, replay };
  return request<SubmitResponse>("/api/leaderboard", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
