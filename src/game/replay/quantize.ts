import type { InputState } from "../types/GameTypes";

/** Analog axes are stored as signed 8-bit steps: -127..127 maps to -1..1. */
export const AXIS_STEPS = 127;

export const BUTTON_FIRE = 1;
export const BUTTON_PLASMA = 2;
export const BUTTON_DASH = 4;
export const BUTTON_SPECIAL = 8;
/** Not a button: whether hit-stop was enabled for this step (it changes the simulation). */
export const FLAG_HITSTOP = 16;
export const MASK_LIMIT = 32;

const clampAxis = (v: number) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);

/** -1..1 → integer step. Idempotent on values that are already quantized. */
export function axisToStep(v: number): number {
  return Math.round(clampAxis(v) * AXIS_STEPS);
}

export function stepToAxis(step: number): number {
  return step / AXIS_STEPS;
}

/**
 * Writes the quantized form of `input` into `out`. The live game and replays
 * both run on quantized input, so a recorded run reproduces exactly.
 */
export function quantizeInput(input: InputState, out: InputState): InputState {
  out.moveX = stepToAxis(axisToStep(input.moveX));
  out.moveY = stepToAxis(axisToStep(input.moveY));
  out.fire = !!input.fire;
  out.plasma = !!input.plasma;
  out.dash = !!input.dash;
  out.special = !!input.special;
  return out;
}

export function buttonsToMask(input: InputState, hitStopEnabled: boolean): number {
  return (
    (input.fire ? BUTTON_FIRE : 0) |
    (input.plasma ? BUTTON_PLASMA : 0) |
    (input.dash ? BUTTON_DASH : 0) |
    (input.special ? BUTTON_SPECIAL : 0) |
    (hitStopEnabled ? FLAG_HITSTOP : 0)
  );
}

export function applyMask(mask: number, out: InputState): void {
  out.fire = (mask & BUTTON_FIRE) !== 0;
  out.plasma = (mask & BUTTON_PLASMA) !== 0;
  out.dash = (mask & BUTTON_DASH) !== 0;
  out.special = (mask & BUTTON_SPECIAL) !== 0;
}
