/**
 * Photosensitivity limits for everything that flashes in the 3D view.
 *
 * WCAG 2.3.1 ("three flashes or below threshold") asks for no more than three
 * flashes in any one second. Hit feedback, warnings and blinks therefore start
 * a new flash at most every MIN_FLASH_INTERVAL seconds, whatever the fire rate,
 * and with reduced effects on they don't flash at all.
 */
export const MIN_FLASH_INTERVAL = 1 / 3;

/** How long one hit flash stays lit. */
export const FLASH_DURATION = 0.08;

/**
 * Rate-limits a flash. Pass the time the current flash started and whether
 * the game wants a flash now; returns the new start time.
 */
export function nextFlashStart(lastStart: number, wanted: boolean, now: number): number {
  return wanted && now - lastStart >= MIN_FLASH_INTERVAL ? now : lastStart;
}

/** A square-wave blink at a photosensitivity-safe rate (on, then off, 1.5 times a second). */
export function safeBlinkOn(now: number): boolean {
  return Math.floor(now / MIN_FLASH_INTERVAL) % 2 === 0;
}
