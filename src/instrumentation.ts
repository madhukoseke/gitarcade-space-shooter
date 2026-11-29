/**
 * Runs once when a server instance starts. A production deploy without a
 * GitHub token can only serve the demo, so say so loudly in the logs.
 * A revoked token shows up later as `[github] NO_TOKEN` on each request.
 */
export function register(): void {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.VERCEL_ENV === "production" && !process.env.GITHUB_TOKEN) {
    console.error(
      "[github] NO_TOKEN: GITHUB_TOKEN is not set in production. Live mode is off; only /demo works. Set it in Vercel → Settings → Environment Variables and redeploy.",
    );
  }
}
