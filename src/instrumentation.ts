import type { Instrumentation } from "next";

/**
 * Runs once when a server instance starts. A production deploy without a
 * GitHub token can only serve the demo, so say so loudly in the logs.
 * A revoked token shows up later as `[github] NO_TOKEN` on each request.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.VERCEL_ENV === "production" && !process.env.GITHUB_TOKEN) {
    console.error(
      "[github] NO_TOKEN: GITHUB_TOKEN is not set in production. Live mode is off; only /demo works. Set it in Vercel → Settings → Environment Variables and redeploy.",
    );
  }
  if (process.env.VERCEL_ENV === "production") {
    const { missingLeaderboardConfig } = await import("./lib/leaderboard/config");
    const missing = missingLeaderboardConfig();
    if (missing.length) {
      console.error(
        `[leaderboard] NOT_CONFIGURED: ${missing.join(", ")} not set in production. The leaderboard is off. Set them in Vercel → Settings → Environment Variables and redeploy.`,
      );
    }
  }
}

/**
 * Every server error Next.js catches (pages, route handlers, server actions),
 * as one JSON log line. Headers are left out: they carry IPs and cookies.
 * Point a log drain (Vercel → Settings → Log Drains) at an alerting tool and
 * filter on `"event":"server_error"`.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const err = error as { name?: unknown; message?: unknown; digest?: unknown; stack?: unknown } | null;
  console.error(
    JSON.stringify({
      event: "server_error",
      method: request.method,
      path: request.path.split("?")[0].slice(0, 300),
      route: context.routePath,
      routeType: context.routeType,
      name: typeof err?.name === "string" ? err.name : typeof error,
      message: String(err?.message ?? error).slice(0, 500),
      digest: typeof err?.digest === "string" ? err.digest : undefined,
      stack: typeof err?.stack === "string" ? err.stack.split("\n").slice(0, 6).join("\n") : undefined,
    }),
  );
};
