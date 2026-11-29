/** Arcade-style name shown on the board: 2-12 of A-Z, 0-9, - and _, starting with a letter or digit. */
export const CALLSIGN_PATTERN = /^[A-Z0-9][A-Z0-9_-]{1,11}$/;
export const CALLSIGN_MAX = 12;

/** Uppercases, turns spaces into `_`, and returns null when the result isn't a valid callsign. */
export function normalizeCallsign(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const callsign = raw.trim().toUpperCase().replace(/\s+/g, "_");
  return CALLSIGN_PATTERN.test(callsign) ? callsign : null;
}
