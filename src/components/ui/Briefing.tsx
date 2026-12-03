"use client";

import { useMemo, useRef, type KeyboardEvent } from "react";
import Link from "next/link";
import { CONFIG } from "@/game/core/GameConfig";
import type { ContributionProfile, PeakDay } from "@/game/types/ContributionTypes";
import type { DifficultyMode } from "@/game/types/GameTypes";
import { shortDate } from "@/lib/dates";
import { canRank, leaderboardPath } from "@/lib/leaderboard/client";
import { formatScore } from "@/lib/share/resultCard";
import { loadBest } from "@/lib/progress/personalBest";
import { ControlsList } from "./ControlsList";
import { MuteButton } from "./MuteButton";

const MODES: DifficultyMode[] = ["relaxed", "normal", "hard"];
const MODE_NOTES: Record<DifficultyMode, string> = {
  relaxed: "Fewer shots, softer hits",
  normal: "The intended balance",
  hard: "Tougher fleet, harder hits",
};

interface BriefingProps {
  profile: ContributionProfile;
  sectorCount: number;
  running: boolean;
  touch: boolean;
  difficulty: DifficultyMode;
  autoFire: boolean;
  peak: PeakDay | null;
  onDifficulty: (mode: DifficultyMode) => void;
  onLaunch: () => void;
  onSkip: () => void;
}

/** Pre-flight panel shown over the floating contribution graph. */
export function Briefing({
  profile, sectorCount, running, touch, difficulty, autoFire, peak, onDifficulty, onLaunch, onSkip,
}: BriefingProps) {
  const best = useMemo(() => loadBest(profile.username, difficulty), [profile.username, difficulty]);
  const radios = useRef<(HTMLButtonElement | null)[]>([]);
  // Radio group keyboard pattern: one tab stop, arrow keys move and select.
  const onRadioKey = (event: KeyboardEvent, index: number) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + MODES.length) % MODES.length;
    onDifficulty(MODES[next]);
    radios.current[next]?.focus();
  };
  if (running) {
    return (
      <div className="safe-pad absolute inset-x-0 bottom-0 z-20 flex justify-center gap-2 pb-8">
        {/* Launch unmounts the button that had focus; move focus here instead of letting it fall to <body>. */}
        <button type="button" className="btn pointer-events-auto" onClick={onSkip} autoFocus>
          Skip intro
        </button>
        <MuteButton />
      </div>
    );
  }
  const { calendar, totalContributions } = profile;
  return (
    <div className="safe-pad absolute inset-x-0 bottom-0 z-20 flex justify-center">
      {/* Scrolls within the viewport on landscape phones; short screens get tighter spacing. */}
      <section
        className="panel pop-in mb-2 max-h-[calc(100dvh-2.5rem)] w-full max-w-2xl overflow-y-auto p-5 sm:p-6 short:p-3 short:text-[11px]"
        aria-labelledby="briefing-title"
      >
        <div className="flex items-center gap-4">
          {profile.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- remote avatar; no image optimisation config needed
            <img src={profile.avatarUrl} alt="" width={52} height={52} className="h-13 w-13 shrink-0 rounded-full border border-line" referrerPolicy="no-referrer" />
          ) : (
            <div className="display flex h-13 w-13 shrink-0 items-center justify-center rounded-full border border-line text-neon" aria-hidden>
              {profile.username.slice(0, 1)}
            </div>
          )}
          <div className="min-w-0">
            <h1 id="briefing-title" className="display truncate text-base text-text">
              @{profile.username}
            </h1>
            <p className="truncate text-xs text-muted">
              {profile.displayName ? `${profile.displayName} · ` : ""}
              {totalContributions.toLocaleString("en-US")} contributions · {calendar.startDate} → {calendar.endDate}
            </p>
          </div>
          {profile.simulated ? (
            <span className="ml-auto shrink-0 rounded border border-amber px-2 py-1 text-[11px] font-bold tracking-widest text-amber">
              SIMULATED DATA
            </span>
          ) : null}
        </div>

        <p className="mt-4 text-xs leading-relaxed text-muted short:mt-2">
          Each square above is one day. Active days become enemy ships: brighter squares are tougher classes. The
          calendar is split into <span className="text-text">{sectorCount} sectors</span> of four weeks, then a boss.
          {totalContributions === 0 ? " No activity was found in this range, so every sector is a generated patrol." : ""}
          {profile.simulated ? "" : " GitHub's calendar counts qualifying activity; it is not a record of everything you've built."}
        </p>

        {peak ? (
          <p className="mt-3 text-xs text-muted">
            <span aria-hidden className="text-amber">♛ </span>
            <span className="text-amber">Peak day:</span> {shortDate(peak.date)} with {peak.count} contributions becomes a
            crowned elite in sector {String(peak.sectorIndex + 1).padStart(2, "0")}.
          </p>
        ) : null}

        <fieldset className="mt-4 short:mt-2">
          <legend className="mb-2 text-[11px] tracking-widest text-muted">DIFFICULTY</legend>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Difficulty">
            {MODES.map((mode, i) => (
              <button
                key={mode}
                ref={(el) => {
                  radios.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={difficulty === mode}
                tabIndex={difficulty === mode ? 0 : -1}
                onClick={() => onDifficulty(mode)}
                onKeyDown={(e) => onRadioKey(e, i)}
                className={`pointer-events-auto rounded-md border px-2 py-2 text-left text-xs ${
                  difficulty === mode ? "border-neon bg-neon/10 text-text" : "border-edge text-muted hover:text-text"
                }`}
              >
                <span className="display block text-[11px] font-bold">
                  {difficulty === mode ? "● " : "○ "}
                  {CONFIG.difficultyModes[mode].label}
                </span>
                <span className="block text-[11px] text-muted">{MODE_NOTES[mode]}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {touch ? (
          <p className="mt-4 text-xs text-muted short:mt-2">
            Left thumb: move. Right side: <span className="text-text">FIRE</span>, <span className="text-text">PLASMA</span>,{" "}
            <span className="text-text">DASH</span> and <span className="text-text">STORM</span>.
            {autoFire ? " Auto-fire is on: the laser fires whenever an enemy is lined up (change it in the pause menu)." : ""}
          </p>
        ) : (
          <div className="mt-4 short:mt-2">
            <ControlsList />
          </div>
        )}

        <div className="mt-5 flex items-center justify-between gap-3 short:mt-3">
          <p className="text-[11px] text-muted">
            3 lives · shield absorbs damage first
            {best ? (
              <span className="block text-text" data-testid="briefing-best">
                Your best ({CONFIG.difficultyModes[difficulty].label}): {formatScore(best.score)} · {best.rating}
              </span>
            ) : null}
            {canRank(profile) ? (
              <Link
                href={leaderboardPath({ username: profile.username, demo: !!profile.simulated })}
                className="pointer-events-auto mt-1 block w-fit text-cyan underline underline-offset-4 hover:text-text"
              >
                Leaderboard
              </Link>
            ) : null}
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <MuteButton />
            <button type="button" className="btn btn-primary pointer-events-auto" onClick={onLaunch} autoFocus>
              Launch
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
