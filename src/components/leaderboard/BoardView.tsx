"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import Link from "next/link";
import { CONFIG } from "@/game/core/GameConfig";
import type { DifficultyMode } from "@/game/types/GameTypes";
import { fetchBoardFor, LeaderboardRequestError, type BoardTarget } from "@/lib/leaderboard/client";
import { PAGE_LIMIT, type RankedEntry } from "@/lib/leaderboard/types";
import { formatScore, formatTime } from "@/lib/share/resultCard";
import { useSettingsStore } from "@/stores/settingsStore";

const MODES: readonly DifficultyMode[] = ["relaxed", "normal", "hard"];
const CALLSIGN_KEY = "commitfall-callsign";

/** Result for one difficulty; anything for another difficulty means that one is still loading. */
type Loaded = { mode: DifficultyMode } & ({ status: "ready"; entries: RankedEntry[] } | { status: "error"; message: string });
type State = { status: "loading" } | Loaded;

const noopSubscribe = () => () => {};

function savedCallsign(): string | null {
  try {
    return window.localStorage.getItem(CALLSIGN_KEY);
  } catch {
    return null;
  }
}

const shortDay = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** One battlefield's boards, one tab per difficulty. */
export function BoardView({ target }: { target: BoardTarget }) {
  // Opens on the difficulty the player last chose (Normal while server rendering), and marks their callsign.
  const preferred = useSyncExternalStore(useSettingsStore.subscribe, () => useSettingsStore.getState().difficulty, () => "normal" as const);
  const mine = useSyncExternalStore(noopSubscribe, savedCallsign, () => null);
  const [chosen, setChosen] = useState<DifficultyMode | null>(null);
  const mode = chosen ?? preferred;
  const setMode = setChosen;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const state: State = loaded && loaded.mode === mode ? loaded : { status: "loading" };
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetchBoardFor(target, mode, { limit: PAGE_LIMIT, signal: controller.signal })
      .then((res) => setLoaded({ mode, status: "ready", entries: res.entries }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoaded({ mode, status: "error", message: error instanceof LeaderboardRequestError ? error.message : "Couldn't load the leaderboard." });
      });
    return () => controller.abort();
  }, [target, mode]);

  const onTabKey = (event: KeyboardEvent, index: number) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const next = event.key === "Home" ? 0 : event.key === "End" ? MODES.length - 1 : step ? (index + step + MODES.length) % MODES.length : -1;
    if (next < 0) return;
    event.preventDefault();
    setMode(MODES[next]);
    tabs.current[next]?.focus();
  };

  return (
    <section aria-labelledby="board-heading" className="panel w-full p-4 sm:p-6">
      <h2 id="board-heading" className="sr-only">
        Top scores
      </h2>
      <div role="tablist" aria-label="Difficulty" className="grid grid-cols-3 gap-2">
        {MODES.map((m, i) => (
          <button
            key={m}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${m}`}
            aria-selected={mode === m}
            aria-controls="board-panel"
            tabIndex={mode === m ? 0 : -1}
            onClick={() => setMode(m)}
            onKeyDown={(e) => onTabKey(e, i)}
            className={`min-h-11 rounded-md border px-2 text-xs font-bold tracking-widest ${
              mode === m ? "border-neon bg-neon/10 text-text" : "border-edge text-muted hover:text-text"
            }`}
          >
            {CONFIG.difficultyModes[m].label.toUpperCase()}
          </button>
        ))}
      </div>

      <div id="board-panel" role="tabpanel" aria-labelledby={`tab-${mode}`} className="mt-4" aria-busy={state.status === "loading"}>
        {state.status === "loading" ? (
          <p className="py-8 text-center text-sm text-muted">Loading scores…</p>
        ) : state.status === "error" ? (
          <p className="py-8 text-center text-sm text-muted" role="alert">
            {state.message}
          </p>
        ) : state.entries.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">No ranked runs on {CONFIG.difficultyModes[mode].label} yet. Be the first.</p>
        ) : (
          <table className="w-full text-left text-sm tabular-nums" data-testid="board-table">
            <caption className="sr-only">Top {state.entries.length} scores on {CONFIG.difficultyModes[mode].label}</caption>
            <thead className="text-[11px] uppercase tracking-widest text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="w-10 py-2 pr-2 text-right font-normal">#</th>
                <th scope="col" className="py-2 pr-2 font-normal">Callsign</th>
                <th scope="col" className="py-2 pr-2 text-right font-normal">Score</th>
                <th scope="col" className="py-2 pl-4 pr-2 font-normal">Reached</th>
                <th scope="col" className="hidden py-2 pr-2 text-right font-normal sm:table-cell">Kills</th>
                <th scope="col" className="hidden py-2 pr-2 text-right font-normal sm:table-cell">Time</th>
                <th scope="col" className="hidden py-2 text-right font-normal sm:table-cell">Date</th>
              </tr>
            </thead>
            <tbody>
              {state.entries.map((e) => {
                const isMine = mine !== null && e.callsign === mine;
                return (
                  <tr key={e.callsign} className={`border-b border-line/50 ${isMine ? "font-bold text-amber" : "text-text"}`} aria-current={isMine ? "true" : undefined}>
                    <td className="py-1.5 pr-2 text-right text-muted">{e.rank}</td>
                    <td className="max-w-[9rem] truncate py-1.5 pr-2">{e.callsign}</td>
                    <td className="py-1.5 pr-2 text-right">{formatScore(e.score)}</td>
                    <td className="py-1.5 pl-4 pr-2 text-muted">
                      {e.victory ? <span className="text-neon">★ Victory</span> : `Sector ${String(e.sectorReached).padStart(2, "0")}/${String(e.sectorCount).padStart(2, "0")}`}
                    </td>
                    <td className="hidden py-1.5 pr-2 text-right sm:table-cell">{e.kills}</td>
                    <td className="hidden py-1.5 pr-2 text-right sm:table-cell">{formatTime(e.time)}</td>
                    <td className="hidden py-1.5 text-right text-muted sm:table-cell">{shortDay(e.at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
        <Link href={target.demo ? "/demo" : `/play/${encodeURIComponent(target.username)}`} className="btn btn-primary">
          Play this battlefield
        </Link>
      </div>
      <p className="mt-4 text-center text-[11px] text-muted">
        Every score here was re-played on the server from the run&apos;s recorded controls. Each callsign keeps its best run.
      </p>
    </section>
  );
}
