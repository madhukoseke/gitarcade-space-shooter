import { z } from "zod";
import { USERNAME_PATTERN } from "./username";

export { USERNAME_PATTERN, normalizeRouteUsername, normalizeUsername, type NormalizeResult } from "./username";

// Skip zod's `new Function` probe: under a CSP without 'unsafe-eval' it is
// reported as a violation even though zod catches the error.
z.config({ jitless: true });

export const usernameSchema = z.string().regex(USERNAME_PATTERN);

/** Avatars are only ever served from GitHub's avatar host, over HTTPS. */
export function isGitHubAvatarUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "avatars.githubusercontent.com";
  } catch {
    return false;
  }
}

const levelSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);

/** Calendar weeks as served by the API and sent back with leaderboard submissions. */
export const calendarWeeksSchema = z
  .array(
    z.object({
      days: z
        .array(
          z.object({
            date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            count: z.number().int().nonnegative(),
            level: levelSchema,
          }),
        )
        .max(7),
    }),
  )
  .max(60);

/** Shape of a successful /api/github/contributions response, validated on the client too. */
export const profileSchema = z.object({
  username: z.string().regex(USERNAME_PATTERN),
  displayName: z.string().max(300).nullable(),
  // Anything other than an HTTPS GitHub avatar is dropped, not rendered.
  avatarUrl: z
    .string()
    .nullable()
    .transform((url) => (url && isGitHubAvatarUrl(url) ? url : null)),
  totalContributions: z.number().int().nonnegative(),
  calendar: z.object({
    startDate: z.string(),
    endDate: z.string(),
    weeks: calendarWeeksSchema,
  }),
  /** Server signature over the calendar, sent back with leaderboard submissions. Opaque to the client. */
  attestation: z.string().max(256).optional(),
});
