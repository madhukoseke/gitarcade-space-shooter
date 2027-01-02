/**
 * Callsign moderation. A short built-in list catches the obvious cases; the
 * owner extends it with `LEADERBOARD_BLOCKLIST` (comma-separated fragments,
 * matched anywhere in the callsign) without a deploy of new code. Anything that
 * slips through is removed with `DELETE /api/leaderboard`, and a callsign is
 * banned for good with `PUT /api/leaderboard/bans` (see the routes).
 *
 * Matching runs on a folded form: look-alike digits become letters (0→O, 1→I,
 * 3→E, 4→A, 5→S, 7→T, 8→B) and `-`/`_` are dropped, so `SH-1T` is `SHIT`.
 */

/**
 * Blocked anywhere in the callsign. Chosen to rarely occur inside ordinary
 * words; the odd false positive (SCUNTHORPE) is accepted for these.
 */
const FRAGMENTS = [
  "FUCK", "SHIT", "CUNT", "NIGGA", "NIGGE", "FAGGOT", "WHORE", "SLUT", "BITCH", "PUSSY", "PENIS", "VAGINA",
  "DILDO", "COCKSUCK", "MOTHERF", "JIZZ", "RETARD", "NAZI", "HITLER", "PEDOPHIL", "KIKE", "WANKER", "ASSHOLE",
];

/** Blocked as a whole word (a part between `-`/`_`, or the whole callsign): too short to match inside words. */
const WORDS = ["ASS", "FAG", "RAPE", "RAPIST", "COCK", "DICK", "TWAT", "PORN", "SEX", "KKK", "SPIC", "CUM", "TIT", "TITS", "HOE"];

/** Names that would look official. */
const RESERVED = ["ADMIN", "ADMINISTRATOR", "MOD", "MODERATOR", "STAFF", "OFFICIAL", "SYSTEM", "ROOT", "COMMITFALL", "GITHUB"];

const LOOKALIKES: Record<string, string> = { "0": "O", "1": "I", "3": "E", "4": "A", "5": "S", "7": "T", "8": "B" };

export function foldCallsign(text: string): string {
  return text.toUpperCase().replace(/[0134578]/g, (d) => LOOKALIKES[d]);
}

/** The form a ban is stored and matched in, so `B4D-GUY` can't get around a ban on `BADGUY`. */
export function banKey(callsign: string): string {
  return foldCallsign(callsign).replace(/[-_]/g, "");
}

function extraFragments(): string[] {
  return (process.env.LEADERBOARD_BLOCKLIST ?? "")
    .split(",")
    .map((s) => foldCallsign(s.trim()).replace(/[^A-Z0-9]/g, ""))
    .filter((s) => s.length >= 2);
}

/** True when a (normalized) callsign may be shown on a public board. */
export function isCallsignAllowed(callsign: string): boolean {
  const folded = foldCallsign(callsign);
  const joined = folded.replace(/[-_]/g, "");
  const words = folded.split(/[-_]+/).filter(Boolean);
  if (RESERVED.includes(joined)) return false;
  if (words.some((w) => WORDS.includes(w)) || WORDS.includes(joined)) return false;
  return ![...FRAGMENTS, ...extraFragments()].some((f) => joined.includes(f));
}
