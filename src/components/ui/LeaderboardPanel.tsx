"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { CONFIG } from "@/game/core/GameConfig";
import type { Replay } from "@/game/replay";
import type { ContributionProfile } from "@/game/types/ContributionTypes";
import type { DifficultyMode } from "@/game/types/GameTypes";
import { CALLSIGN_MAX, normalizeCallsign } from "@/lib/leaderboard/callsign";
import { canRank, fetchBoard, LeaderboardRequestError, leaderboardPath, submitScore } from "@/lib/leaderboard/client";
import type { RankedEntry, SubmitResponse } from "@/lib/leaderboard/types";
import { formatScore } from "@/lib/share/resultCard";

const CALLSIGN_KEY = "commitfall-callsign";

function loadCallsign(): string {
  try {
    return window.localStorage.getItem(CALLSIGN_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveCallsign(callsign: string): void {
  try {
    window.localStorage.setItem(CALLSIGN_KEY, callsign);
  } catch {
    // Storage blocked: the callsign just isn't remembered.
  }
}

const messageOf = (error: unknown) =>
  error instanceof LeaderboardRequestError ? error.message : "Something went wrong. Try again.";

type BoardState = { status: "loading" } | { status: "ready"; entries: RankedEntry[] } | { status: "error"; message: string; off: boolean };
type SubmitState =
  | { status: "idle" }
  | { status: "sending" }
  | { status: "done"; outcome: SubmitResponse }
  /** `final`: retrying the same run can't succeed (it was verified and refused). */
  | { status: "error"; message: string; final: boolean };

const RETRYABLE = new Set(["NETWORK", "STORE", "TOO_MANY_REQUESTS", "CALLSIGN", "CALLSIGN_BLOCKED"]);

function outcomeText({ improved, rank, best, score }: SubmitResponse): string {
  const place = rank ? `#${rank}` : `outside the top 100`;
  if (improved) return `Verified: ${formatScore(score)}. You're ${place} on this board.`;
  return `Verified: ${formatScore(score)}. Your best here is still ${formatScore(best)} (${place}).`;
}

interface LeaderboardPanelProps {
  profile: ContributionProfile;
  mode: DifficultyMode;
  /** The finished run's recording; null when it can't be ranked. */
  replay: Replay | null;
}

/**
 * Top scores for this battlefield and difficulty, and a form to submit the
 * finished run. The server re-runs the replay and ranks its own score.
 */
export function LeaderboardPanel({ profile, mode, replay }: LeaderboardPanelProps) {
  const inputId = useId();
  const hintId = useId();
  const [board, setBoard] = useState<BoardState>({ status: "loading" });
  const [submit, setSubmit] = useState<SubmitState>({ status: "idle" });
  const [callsign, setCallsign] = useState(loadCallsign);
  const rankable = canRank(profile);

  useEffect(() => {
    if (!rankable) return;
    const controller = new AbortController();
    fetchBoard(profile, mode, controller.signal)
      .then((res) => setBoard({ status: "ready", entries: res.entries }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const off = error instanceof LeaderboardRequestError && error.code === "NOT_CONFIGURED";
        setBoard({ status: "error", message: messageOf(error), off });
      });
    return () => controller.abort();
  }, [profile, mode, rankable]);

  if (!rankable) {
    return (
      <p className="mt-4 text-[11px] text-muted" data-testid="leaderboard-off">
        Ranking isn&apos;t available for this battlefield right now.
      </p>
    );
  }
  if (board.status === "error" && board.off) {
    return (
      <p className="mt-4 text-[11px] text-muted" data-testid="leaderboard-off">
        {board.message}
      </p>
    );
  }

  const done = submit.status === "done";
  const refused = submit.status === "error" && submit.final;
  const sending = submit.status === "sending";
  const normalized = normalizeCallsign(callsign);
  const mine = done ? submit.outcome.entries.find((e) => e.callsign === normalizeCallsign(callsign)) : undefined;
  const entries = done ? submit.outcome.entries : board.status === "ready" ? board.entries : [];

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!replay || !normalized || sending || done || refused) return;
    setSubmit({ status: "sending" });
    saveCallsign(normalized);
    setCallsign(normalized);
    try {
      setSubmit({ status: "done", outcome: await submitScore(profile, replay, normalized) });
    } catch (error) {
      const final = !(error instanceof LeaderboardRequestError) || !RETRYABLE.has(error.code);
      setSubmit({ status: "error", message: messageOf(error), final });
    }
  };

  return (
    <section className="mt-5 border-t border-line pt-4 text-left" aria-labelledby={`${inputId}-title`} data-testid="leaderboard">
      <h3 id={`${inputId}-title`} className="display text-center text-xs font-bold tracking-widest text-cyan">
        LEADERBOARD · {CONFIG.difficultyModes[mode].label.toUpperCase()}
      </h3>

      {board.status === "loading" && !done ? (
        <p className="mt-2 text-center text-[11px] text-muted">Loading scores…</p>
      ) : board.status === "error" && !done ? (
        <p className="mt-2 text-center text-[11px] text-muted">{board.message}</p>
      ) : entries.length === 0 ? (
        <p className="mt-2 text-center text-[11px] text-muted">No ranked runs yet. Be the first.</p>
      ) : (
        <ol className="mx-auto mt-2 max-w-xs text-xs tabular-nums" data-testid="leaderboard-entries">
          {entries.map((e) => (
            <li
              key={e.callsign}
              className={`flex gap-2 py-0.5 ${e === mine ? "font-bold text-amber" : "text-text"}`}
              aria-current={e === mine ? "true" : undefined}
            >
              <span className="w-6 text-right text-muted">{e.rank}</span>
              <span className="flex-1 truncate">{e.callsign}</span>
              <span className="text-muted" title={e.victory ? "Merge Conflict resolved" : `Reached sector ${e.sectorReached}`}>
                {e.victory ? "★" : `S${String(e.sectorReached).padStart(2, "0")}`}
              </span>
              <span className="w-20 text-right">{formatScore(e.score)}</span>
            </li>
          ))}
        </ol>
      )}

      {replay ? (
        <form className="mx-auto mt-3 flex max-w-xs flex-col gap-2" onSubmit={onSubmit}>
          <label htmlFor={inputId} className="text-[11px] uppercase tracking-widest text-muted">
            Callsign
          </label>
          <div className="flex gap-2">
            <input
              id={inputId}
              name="callsign"
              type="text"
              autoComplete="nickname"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={CALLSIGN_MAX}
              value={callsign}
              onChange={(e) => setCallsign(e.target.value)}
              disabled={sending || done || refused}
              aria-describedby={hintId}
              aria-invalid={callsign && !normalized ? true : undefined}
              className="h-11 min-w-0 flex-1 rounded-md border border-edge bg-black/50 px-3 text-sm uppercase text-text placeholder:text-muted focus:border-cyan disabled:opacity-60"
              placeholder="ACE"
            />
            <button type="submit" className="btn btn-primary" disabled={!normalized || sending || done || refused}>
              {sending ? "Verifying…" : done ? "Submitted" : refused ? "Not ranked" : "Submit score"}
            </button>
          </div>
          <p id={hintId} className="text-[11px] text-muted">
            2-12 letters, digits, - or _. Shown publicly. Your run is replayed on the server before it&apos;s ranked.
          </p>
        </form>
      ) : (
        <p className="mt-3 text-center text-[11px] text-muted">This run was too long to verify, so it can&apos;t be ranked.</p>
      )}
      <p className="mt-2 min-h-4 text-center text-[11px] text-neon" role="status" aria-live="polite" data-testid="leaderboard-status">
        {submit.status === "done" ? outcomeText(submit.outcome) : submit.status === "error" ? <span className="text-danger">{submit.message}</span> : null}
      </p>
      <p className="mt-1 text-center text-[11px]">
        <Link href={leaderboardPath({ username: profile.username, demo: !!profile.simulated })} className="text-cyan underline underline-offset-4 hover:text-text">
          Full leaderboard (all difficulties)
        </Link>
      </p>
    </section>
  );
}
