import { calendarRange, levelFromGitHub } from "@/game/generation/ContributionParser";
import type { ContributionProfile, ContributionWeek } from "@/game/types/ContributionTypes";
import { fetchContributionCalendar, GitHubError, type FetchOptions, type GitHubUser } from "./client";
import { isGitHubAvatarUrl } from "./validation";

/** GitHub returns up to 53 partial weeks for a rolling year. */
export const MAX_WEEKS = 53;
export const CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

function safeAvatarUrl(url: string | null | undefined): string | null {
  if (!url || !isGitHubAvatarUrl(url)) return null;
  return new URL(url).toString();
}

/** Converts the validated GraphQL user into the normalized shape the game uses. */
export function normalizeUser(user: GitHubUser): ContributionProfile {
  const calendar = user.contributionsCollection.contributionCalendar;
  const weeks: ContributionWeek[] = calendar.weeks
    .map((week) => ({
      days: week.contributionDays.map((day) => ({
        date: day.date,
        count: day.contributionCount,
        level: levelFromGitHub(day.contributionLevel),
      })),
    }))
    .filter((week) => week.days.length > 0)
    .slice(-MAX_WEEKS);
  return {
    username: user.login,
    displayName: user.name?.trim() || null,
    avatarUrl: safeAvatarUrl(user.avatarUrl),
    totalContributions: calendar.totalContributions,
    calendar: { ...calendarRange(weeks), weeks },
  };
}

/** Unknown users are remembered briefly so probing random names doesn't spend a GitHub call each time. */
export const NOT_FOUND_TTL_MS = 5 * 60 * 1000;

type CacheEntry = { expires: number } & ({ profile: ContributionProfile } | { error: GitHubError });

const cache = new Map<string, CacheEntry>();

/** True when a lookup for `username` would be answered from this instance's memory cache. */
export function isContributionCached(username: string, now: number = Date.now()): boolean {
  const hit = cache.get(username.toLowerCase());
  return !!hit && hit.expires > now;
}

/** While GitHub says the token is rate-limited, don't spend requests finding that out again. */
let blockedUntil = 0;

export function clearContributionCache(): void {
  cache.clear();
  blockedUntil = 0;
}

function remember(key: string, entry: CacheEntry): void {
  cache.delete(key);
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, entry);
}

export interface GetOptions extends FetchOptions {
  now?: () => number;
}

/**
 * Returns a user's normalized contribution calendar. Successful results are
 * cached in memory for an hour and unknown users for five minutes; other
 * failures (outages, timeouts) are never cached. A rate limit blocks new
 * lookups on this instance until GitHub's reset time; cached ones still work.
 */
export async function getContributions(username: string, options: GetOptions): Promise<ContributionProfile> {
  const now = options.now ?? Date.now;
  const key = username.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.expires > now()) {
    if ("error" in hit) throw hit.error;
    return hit.profile;
  }

  if (blockedUntil > now()) {
    const wait = Math.ceil((blockedUntil - now()) / 1000);
    throw new GitHubError("RATE_LIMITED", "GitHub API rate limit reached (waiting for reset)", wait);
  }

  let user: GitHubUser;
  try {
    user = await fetchContributionCalendar(username, options);
  } catch (error) {
    if (error instanceof GitHubError && error.code === "NOT_FOUND") {
      remember(key, { expires: now() + NOT_FOUND_TTL_MS, error });
    }
    if (error instanceof GitHubError && error.code === "RATE_LIMITED" && error.retryAfterSeconds) {
      blockedUntil = now() + error.retryAfterSeconds * 1000;
    }
    throw error;
  }
  const profile = normalizeUser(user);
  remember(key, { expires: now() + CACHE_TTL_MS, profile });
  return profile;
}
