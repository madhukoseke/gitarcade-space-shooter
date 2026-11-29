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

export function fetchBoard(profile: ContributionProfile, mode: DifficultyMode, signal?: AbortSignal): Promise<BoardResponse> {
  const params = new URLSearchParams(profile.simulated ? { demo: "1", mode } : { username: profile.username, mode });
  return request<BoardResponse>(`/api/leaderboard?${params}`, { signal });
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
