import type { DifficultyMode } from "@/game/types/GameTypes";

/** Entries kept per board. Lower scores fall off the bottom. */
export const BOARD_SIZE = 100;
/** Entries returned to the client by default (result screen). */
export const TOP_LIMIT = 10;
/** Most entries one GET may ask for (leaderboard page). */
export const PAGE_LIMIT = 50;

/** One ranked run. Only server-computed values: nothing here is taken from the client's claim. */
export interface LeaderboardEntry {
  callsign: string;
  score: number;
  rating: string;
  victory: boolean;
  sectorReached: number;
  sectorCount: number;
  kills: number;
  /** Survival time in seconds. */
  time: number;
  /** Submission time, ms since epoch. */
  at: number;
}

export interface RankedEntry extends LeaderboardEntry {
  /** 1-based position on the board. */
  rank: number;
}

/** GET /api/leaderboard response. */
export interface BoardResponse {
  mode: DifficultyMode;
  entries: RankedEntry[];
}

/** POST /api/leaderboard response. */
export interface SubmitResponse extends BoardResponse {
  /** Score the server computed by re-running the replay. */
  score: number;
  /** True when this run beat the callsign's previous best on this board. */
  improved: boolean;
  /** The callsign's best score on this board (this run's score when improved). */
  best: number;
  /** 1-based rank of the callsign's best, or null when it is below the top BOARD_SIZE. */
  rank: number | null;
}

export type LeaderboardErrorCode =
  | "INVALID"
  | "CALLSIGN"
  | "CALLSIGN_BLOCKED"
  | "TOO_LARGE"
  | "CALENDAR"
  | "VERSION"
  | "NOT_FINISHED"
  | "REJECTED"
  | "TOO_MANY_REQUESTS"
  | "NOT_CONFIGURED"
  | "STORE";

/** User-facing copy. Details stay in server logs. */
export const LEADERBOARD_ERRORS: Record<LeaderboardErrorCode, { status: number; message: string }> = {
  INVALID: { status: 400, message: "That submission couldn't be read." },
  CALLSIGN: { status: 400, message: "Callsigns are 2-12 letters, digits, - or _." },
  CALLSIGN_BLOCKED: { status: 400, message: "That callsign isn't allowed. Pick another." },
  TOO_LARGE: { status: 413, message: "That run is too long to rank." },
  CALENDAR: {
    status: 403,
    message: "This battlefield's data has expired for ranking. Reload the page and play again to submit.",
  },
  VERSION: { status: 409, message: "The game was updated since this run started. Reload to play the new version." },
  NOT_FINISHED: { status: 422, message: "Only finished runs can be ranked." },
  REJECTED: { status: 422, message: "This run couldn't be verified, so it wasn't ranked." },
  TOO_MANY_REQUESTS: { status: 429, message: "Too many submissions from your connection. Wait a minute and try again." },
  NOT_CONFIGURED: { status: 503, message: "The leaderboard isn't available on this server." },
  STORE: { status: 503, message: "The leaderboard couldn't be reached. Try again in a moment." },
};
