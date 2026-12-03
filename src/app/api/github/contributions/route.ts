import { NextResponse, type NextRequest } from "next/server";
import { GitHubError } from "@/lib/github/client";
import { getContributions, isContributionCached } from "@/lib/github/contributions";
import { API_ERRORS, rateLimitedMessage, type ApiErrorCode } from "@/lib/github/errors";
import { clientKey, createRateLimiter } from "@/lib/github/rateLimit";
import { normalizeUsername } from "@/lib/github/validation";
import { signCalendar } from "@/lib/leaderboard/attestation";
import { leaderboardSecret } from "@/lib/leaderboard/config";
import { elapsed, logEvent } from "@/lib/server/log";

const limiter = createRateLimiter(30, 60_000);

function errorResponse(code: ApiErrorCode, headers?: Record<string, string>, message = API_ERRORS[code].message) {
  const info = API_ERRORS[code];
  return NextResponse.json(
    { error: { code, message } },
    {
      status: info.status || 500,
      // An unknown user is a stable answer worth caching briefly; other errors are not.
      headers: { "Cache-Control": code === "NOT_FOUND" ? "public, s-maxage=300" : "no-store", ...headers },
    },
  );
}

/** GET /api/github/contributions?username=<username or profile URL> */
export async function GET(request: NextRequest) {
  const limit = limiter.check(clientKey(request.headers));
  if (!limit.allowed) {
    return errorResponse("TOO_MANY_REQUESTS", { "Retry-After": String(limit.retryAfterSeconds) });
  }

  const normalized = normalizeUsername(request.nextUrl.searchParams.get("username"));
  if (!normalized.ok) {
    return NextResponse.json(
      { error: { code: "INVALID", message: normalized.message } },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  // One log line per lookup that reaches this function (CDN hits never do).
  const started = performance.now();
  const cache = isContributionCached(normalized.username) ? "hit" : "miss";
  const log = (status: number, code?: string) =>
    logEvent("api", { route: "contributions", username: normalized.username, status, code, cache, ms: elapsed(started) }, status >= 500 ? "error" : "info");

  try {
    // The token is read on the server only and is never sent to the client.
    const profile = await getContributions(normalized.username, { token: process.env.GITHUB_TOKEN });
    // Signed so a leaderboard submission can prove which calendar it was played on.
    const secret = leaderboardSecret();
    const body = secret ? { ...profile, attestation: signCalendar(profile.username, profile.calendar.weeks, secret) } : profile;
    log(200);
    return NextResponse.json(body, {
      headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=600" },
    });
  } catch (error) {
    if (error instanceof GitHubError) {
      console.error(`[github] ${error.code}: ${error.message}`);
      log(API_ERRORS[error.code].status, error.code);
      if (error.code === "RATE_LIMITED" && error.retryAfterSeconds) {
        return errorResponse("RATE_LIMITED", { "Retry-After": String(error.retryAfterSeconds) }, rateLimitedMessage(error.retryAfterSeconds));
      }
      return errorResponse(error.code);
    }
    console.error("[github] unexpected error", error);
    log(502, "UNEXPECTED");
    return errorResponse("UPSTREAM");
  }
}
