import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { ContributionWeek } from "@/game/types/ContributionTypes";

/**
 * Calendar attestation. The contributions API signs the calendar it served;
 * a leaderboard submission sends the calendar back with the signature, so the
 * server re-runs the replay on exactly the battlefield that was played, even
 * after GitHub's calendar has moved on, and without calling GitHub again.
 *
 * Token: `a1.<issued-at, base36 seconds>.<HMAC-SHA256, base64url>`.
 * Server-only: needs node:crypto and the secret.
 */

const VERSION = "a1";
/** How long a served calendar can be used for ranking. */
export const ATTESTATION_MAX_AGE_MS = 48 * 60 * 60 * 1000;
/** Allowed clock skew between server instances. */
const FUTURE_SKEW_MS = 5 * 60 * 1000;

/** Stable digest of everything world generation reads from the calendar. */
export function calendarDigest(weeks: ContributionWeek[]): string {
  const hash = createHash("sha256");
  for (const week of weeks) {
    hash.update("|");
    for (const day of week.days) hash.update(`${day.date}:${day.count}:${day.level};`);
  }
  return hash.digest("base64url");
}

function mac(secret: string, username: string, digest: string, iat: string): Buffer {
  return createHmac("sha256", secret).update(`${VERSION}\n${username}\n${digest}\n${iat}`).digest();
}

/** Signs a calendar for `username` (exact case, as used to generate the world). */
export function signCalendar(username: string, weeks: ContributionWeek[], secret: string, now = Date.now()): string {
  const iat = Math.floor(now / 1000).toString(36);
  return `${VERSION}.${iat}.${mac(secret, username, calendarDigest(weeks), iat).toString("base64url")}`;
}

export type AttestationCheck = { ok: true } | { ok: false; reason: "MALFORMED" | "EXPIRED" | "MISMATCH" };

export function verifyCalendar(
  token: unknown,
  username: string,
  weeks: ContributionWeek[],
  secret: string,
  now = Date.now(),
): AttestationCheck {
  if (typeof token !== "string" || token.length > 256) return { ok: false, reason: "MALFORMED" };
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== VERSION || !/^[0-9a-z]{1,10}$/.test(parts[1])) {
    return { ok: false, reason: "MALFORMED" };
  }
  const issued = parseInt(parts[1], 36) * 1000;
  const given = Buffer.from(parts[2], "base64url");
  const expected = mac(secret, username, calendarDigest(weeks), parts[1]);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: "MISMATCH" };
  if (issued > now + FUTURE_SKEW_MS || now - issued > ATTESTATION_MAX_AGE_MS) return { ok: false, reason: "EXPIRED" };
  return { ok: true };
}
