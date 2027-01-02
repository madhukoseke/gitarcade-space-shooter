import { ImageResponse } from "next/og";
import { weekdayOf } from "@/game/generation/ContributionParser";
import type { ContributionWeek } from "@/game/types/ContributionTypes";
import { GitHubError } from "@/lib/github/client";
import { getContributions } from "@/lib/github/contributions";
import { normalizeRouteUsername } from "@/lib/github/validation";

export const alt = "A GitHub contribution calendar turned into a space shooter battlefield";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * Link unfurlers and crawlers fetch this image often, and each render may call
 * GitHub, so the CDN keeps it. A placeholder caused by a GitHub failure is kept
 * only briefly so the real image replaces it soon after GitHub recovers.
 */
const CACHE_OK = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";
const CACHE_TRANSIENT = "public, max-age=60, s-maxage=300";

const LEVELS = ["#161b22", "#0e4429", "#006d32", "#26a641", "#39d353"];

/** Placeholder calendar for when GitHub data is unavailable. Not presented as anyone's data. */
function placeholderWeeks(): ContributionWeek[] {
  return Array.from({ length: 52 }, (_, w) => ({
    days: Array.from({ length: 7 }, (_, d) => ({ date: "", count: 0, level: (((w * 7 + d * 3) % 9) % 5) as 0 | 1 | 2 | 3 | 4 })),
  }));
}

/** Calendar as a 7-row grid; Sunday on top like GitHub. */
function grid(weeks: ContributionWeek[], cell: number, gap: number) {
  const rows = Array.from({ length: 7 }, () => [] as string[]);
  weeks.forEach((week) => {
    const col = Array<string>(7).fill("transparent");
    for (const day of week.days) {
      const d = day.date ? weekdayOf(day.date) : week.days.indexOf(day);
      col[d] = LEVELS[day.level] ?? LEVELS[0];
    }
    col.forEach((color, d) => rows[d].push(color));
  });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap }}>
      {rows.map((row, r) => (
        <div key={r} style={{ display: "flex", gap }}>
          {row.map((color, c) => (
            <div key={c} style={{ width: cell, height: cell, borderRadius: 3, background: color }} />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Social preview for /play/<username>: the profile's real contribution
 * calendar drawn as the enemy formation. Falls back to a labelled placeholder
 * if the name is invalid or GitHub can't be reached. Never shows a score.
 */
export default async function Image({ params }: { params: Promise<{ username: string }> }) {
  const { username: raw } = await params;
  const normalized = normalizeRouteUsername(raw);
  let weeks: ContributionWeek[] | null = null;
  let login = normalized.ok ? normalized.username : null;
  let total: number | null = null;
  let transientFailure = false;
  if (normalized.ok) {
    try {
      const profile = await getContributions(normalized.username, { token: process.env.GITHUB_TOKEN });
      weeks = profile.calendar.weeks;
      login = profile.username;
      total = profile.totalContributions;
    } catch (error) {
      weeks = null;
      // An unknown user is a stable answer; anything else (outage, rate limit) is not.
      transientFailure = !(error instanceof GitHubError && error.code === "NOT_FOUND");
    }
  }
  const shown = weeks ?? placeholderWeeks();
  const cell = Math.floor((1200 - 140) / Math.max(shown.length, 1)) - 4;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 70px",
          background: "linear-gradient(135deg, #04070f 0%, #07122a 60%, #0a1f1a 100%)",
          color: "#dbe7f7",
          fontFamily: "monospace",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "#39d353", letterSpacing: 4 }}>
            COMMITFALL: SPACE SHOOTER
          </div>
          <div style={{ display: "flex", fontSize: 64, fontWeight: 900, marginTop: 12 }}>
            {login ? `@${login}` : "Your contributions."}
          </div>
          <div style={{ display: "flex", fontSize: 26, color: "#56e0ff", marginTop: 8 }}>
            {weeks && total !== null
              ? `${total.toLocaleString("en-US")} contributions became an enemy fleet`
              : "Your battlefield."}
          </div>
        </div>
        <div style={{ display: "flex", opacity: weeks ? 1 : 0.45 }}>{grid(shown, Math.max(6, Math.min(cell, 16)), 4)}</div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: "#8b9bb3" }}>
          <span>{weeks ? "Play this calendar as a 3D arcade shooter" : "Illustration, not real contribution data"}</span>
          <span style={{ color: "#56e0ff" }}>Fly through it →</span>
        </div>
      </div>
    ),
    { ...size, headers: { "Cache-Control": transientFailure ? CACHE_TRANSIENT : CACHE_OK } },
  );
}
