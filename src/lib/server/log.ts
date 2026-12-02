/**
 * One JSON object per line, so host logs (Vercel → Logs) can be searched and
 * filtered by field, e.g. `"event":"api"` or `"status":502`. Server-only.
 * Never pass tokens, secrets or request headers.
 */
export function logEvent(event: string, fields: Record<string, string | number | boolean | null | undefined>, level: "info" | "warn" | "error" = "info"): void {
  const line = JSON.stringify({ event, ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

/** Milliseconds since `start` (a performance.now() reading), rounded. */
export const elapsed = (start: number): number => Math.round(performance.now() - start);

/** Coarse browser family from a user agent, for error reports: no versions, no device model. */
export function browserFamily(userAgent: string | null): string {
  const ua = userAgent ?? "";
  const mobile = /Mobi|Android|iPhone|iPad/i.test(ua) ? " mobile" : "";
  const name = /Edg\//.test(ua) ? "edge" : /Firefox\//.test(ua) ? "firefox" : /Chrome\//.test(ua) ? "chrome" : /Safari\//.test(ua) ? "safari" : "other";
  return name + mobile;
}
