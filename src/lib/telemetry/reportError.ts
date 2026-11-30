/**
 * Sends a crash report to /api/client-errors (same origin, so the CSP allows
 * it). Fire and forget: reporting must never throw or block the fallback UI.
 * Only the error's name and message, its digest and the page path are sent.
 */

export type ClientErrorKind = "page" | "root" | "canvas";

const MAX_PER_PAGE = 5;
let sent = 0;

export function reportClientError(kind: ClientErrorKind, error: unknown): void {
  if (typeof window === "undefined" || sent >= MAX_PER_PAGE) return;
  sent++;
  const err = error as { name?: unknown; message?: unknown; digest?: unknown } | null;
  const body = JSON.stringify({
    kind,
    name: (typeof err?.name === "string" ? err.name : "Error").slice(0, 80),
    message: String(err?.message ?? error).slice(0, 500),
    digest: typeof err?.digest === "string" ? err.digest.slice(0, 100) : undefined,
    path: window.location.pathname.slice(0, 200),
  });
  try {
    if (navigator.sendBeacon?.("/api/client-errors", new Blob([body], { type: "application/json" }))) return;
  } catch {
    // Fall through to fetch.
  }
  fetch("/api/client-errors", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => undefined);
}
