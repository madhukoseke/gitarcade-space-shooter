"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CONFIG } from "@/game/core/GameConfig";
import type { ContributionProfile } from "@/game/types/ContributionTypes";
import { shortDate } from "@/lib/dates";
import type { BestOutcome } from "@/lib/progress/personalBest";
import type { GameResult } from "@/game/types/GameTypes";
import { useGameStore } from "@/stores/gameStore";
import { LeaderboardPanel } from "./LeaderboardPanel";
import { useInertBackground } from "./useInertBackground";
import { cardToBlob, drawResultCard, formatScore, formatTime, playUrl, resultText, type ShareInfo } from "@/lib/share/resultCard";

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Result card preview with copy, download and native share. Client-side only. */
function SharePanel({ info }: { info: ShareInfo }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState("");
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  useEffect(() => {
    if (canvasRef.current) drawResultCard(canvasRef.current, info);
  }, [info]);

  const fileName = `commitfall-${info.username}.png`;

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(resultText(info));
      setStatus("Result text copied.");
    } catch {
      setStatus("Copy was blocked by the browser. Select the text below instead.");
    }
  };

  const download = async () => {
    if (!canvasRef.current) return;
    const blob = await cardToBlob(canvasRef.current);
    if (!blob) {
      setStatus("Could not create the image.");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Safari and Firefox can cancel the download if the URL is revoked straight away.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("Image downloaded.");
  };

  const nativeShare = async () => {
    if (!canvasRef.current) return;
    const text = resultText(info);
    try {
      const blob = await cardToBlob(canvasRef.current);
      const file = blob ? new File([blob], fileName, { type: "image/png" }) : null;
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: "Commitfall: Space Shooter", text, files: [file] });
      } else {
        await navigator.share({ title: "Commitfall: Space Shooter", text });
      }
      setStatus("Shared.");
    } catch (error) {
      if ((error as DOMException)?.name !== "AbortError") setStatus("Sharing isn't available here. Use copy or download.");
    }
  };

  return (
    <div className="mt-5 border-t border-line pt-5" data-testid="share-panel">
      <canvas ref={canvasRef} className="w-full rounded border border-line" aria-label="Result card image preview" role="img" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn" onClick={copyText}>
          Copy text
        </button>
        <button type="button" className="btn" onClick={download}>
          Download image
        </button>
        {canNativeShare ? (
          <button type="button" className="btn" onClick={nativeShare}>
            Share…
          </button>
        ) : null}
      </div>
      <p className="mt-2 min-h-4 text-center text-[11px] text-neon" role="status" aria-live="polite">
        {status}
      </p>
      <pre className="mt-1 select-text whitespace-pre-wrap rounded bg-black/40 p-2 text-left text-[11px] text-muted">{resultText(info)}</pre>
    </div>
  );
}

const LEVEL_FILL = ["#1b2330", "#0e4429", "#006d32", "#26a641", "#39d353"];

/**
 * The whole calendar after the run. Destroyed days are filled; days whose
 * ships survived are hollow outlines, so the state does not depend on colour.
 */
function CalendarRecap({ profile, destroyed }: { profile: ContributionProfile; destroyed: Set<string> }) {
  const weeks = profile.calendar.weeks;
  const cell = 7;
  const gap = 2;
  const step = cell + gap;
  return (
    <svg
      viewBox={`0 0 ${weeks.length * step} ${7 * step}`}
      className="mx-auto w-full max-w-sm"
      role="img"
      aria-label={`Calendar recap: ${destroyed.size} contribution days destroyed`}
      data-testid="calendar-recap"
    >
      {weeks.map((week, w) =>
        week.days.map((day) => {
          const d = new Date(`${day.date}T00:00:00Z`).getUTCDay();
          const x = w * step;
          const y = d * step;
          if (day.level === 0) return <rect key={day.date} x={x} y={y} width={cell} height={cell} rx={1} fill="#121821" />;
          return destroyed.has(day.date) ? (
            <rect key={day.date} x={x} y={y} width={cell} height={cell} rx={1} fill={LEVEL_FILL[day.level]} />
          ) : (
            <rect key={day.date} x={x + 0.75} y={y + 0.75} width={cell - 1.5} height={cell - 1.5} rx={1} fill="none" stroke="#6b7c95" strokeWidth={1.2} />
          );
        }),
      )}
    </svg>
  );
}

function busiestDestroyed(profile: ContributionProfile, destroyed: Set<string>): { date: string; count: number } | null {
  let best: { date: string; count: number } | null = null;
  for (const week of profile.calendar.weeks) {
    for (const day of week.days) {
      if (destroyed.has(day.date) && (!best || day.count > best.count)) best = { date: day.date, count: day.count };
    }
  }
  return best;
}

interface ResultProps {
  profile: ContributionProfile;
  result: GameResult;
  best: BestOutcome | null;
  onPlayAgain: () => void;
  onQuit: () => void;
}

function ResultScreen({ profile, result, best, onPlayAgain, onQuit }: ResultProps) {
  const [sharing, setSharing] = useState(false);
  const replay = useGameStore((s) => s.replay);
  // Keeps Tab inside the result dialog; the game view behind it is inert.
  const overlay = useRef<HTMLDivElement>(null);
  useInertBackground(overlay);
  const username = profile.username;
  const simulated = !!profile.simulated;
  const destroyed = useMemo(() => new Set(result.destroyedDates), [result]);
  const busiest = useMemo(() => busiestDestroyed(profile, destroyed), [profile, destroyed]);
  const shareInfo = useMemo<ShareInfo>(
    () => ({ username, simulated, result, url: playUrl(window.location.origin, username, simulated) }),
    [username, simulated, result],
  );
  const title = result.victory ? "Victory" : "Game Over";
  const stats: [string, string][] = [
    ["Score", formatScore(result.score)],
    ["Sector", `${pad2(result.sectorReached)}/${pad2(result.sectorCount)}`],
    ["Enemies", String(result.kills)],
    ["Accuracy", `${Math.round(result.accuracy * 100)}%`],
    ["Highest combo", String(result.maxCombo)],
    ["Damage taken", String(result.damageTaken)],
    ["Survival time", formatTime(result.time)],
    ["Rating", result.rating],
    ["Difficulty", CONFIG.difficultyModes[result.difficulty].label],
  ];
  return (
    <div ref={overlay} className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/70 p-4">
      <div className="panel pop-in my-auto w-full max-w-md p-6 text-center" role="dialog" aria-modal="true" aria-labelledby="result-title">
        <h2 id="result-title" className={`display text-3xl font-black ${result.victory ? "text-neon" : "text-danger"}`}>
          {title}
        </h2>
        {result.victory ? <p className="mt-1 text-xs text-muted">Merge Conflict resolved.</p> : null}
        <p className="mt-3 font-bold text-cyan">@{username}</p>
        {simulated ? <p className="text-[11px] font-bold tracking-widest text-amber">SIMULATED DATA</p> : null}

        {best ? (
          <p className="mt-2 text-xs" data-testid="best-line">
            {best.isNew ? (
              <span className="font-bold text-amber">★ New personal best{best.previous ? ` (was ${formatScore(best.previous.score)})` : ""}</span>
            ) : (
              <span className="text-muted">
                Personal best {formatScore(best.best.score)} · {formatScore(best.best.score - result.score)} short
              </span>
            )}
          </p>
        ) : null}

        <dl className="mx-auto mt-5 grid max-w-xs grid-cols-2 gap-x-4 gap-y-2 text-left text-sm">
          {stats.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-xs uppercase tracking-widest text-muted">{label}</dt>
              <dd className="text-right font-bold tabular-nums text-text">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-5">
          <CalendarRecap profile={profile} destroyed={destroyed} />
          <p className="mt-2 text-xs text-text" data-testid="recap-line">
            You cleared {destroyed.size} of {result.activeDays} active days.
          </p>
          {busiest ? (
            <p className="text-[11px] text-muted">
              Busiest day destroyed: {shortDate(busiest.date)} ({busiest.count} contributions)
            </p>
          ) : null}
          <p className="mt-1 text-[11px] text-muted">Filled: destroyed · Outlined: survived</p>
        </div>

        <p className="mt-3 text-[11px] text-muted">
          Rating compares your score with a combo-free full clear of this calendar.
        </p>

        <LeaderboardPanel profile={profile} mode={result.difficulty} replay={replay} />

        <div className="mt-5 flex flex-col gap-3">
          <button type="button" className="btn btn-primary" onClick={onPlayAgain} autoFocus>
            Play again
          </button>
          <button type="button" className="btn" onClick={() => setSharing((s) => !s)} aria-expanded={sharing}>
            Share result
          </button>
          <button type="button" className="btn" onClick={onQuit}>
            Quit to title
          </button>
        </div>
        {sharing ? <SharePanel info={shareInfo} /> : null}
      </div>
    </div>
  );
}

export function GameOver(props: ResultProps) {
  return <ResultScreen {...props} />;
}

export function VictoryScreen(props: ResultProps) {
  return <ResultScreen {...props} />;
}
