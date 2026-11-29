import { createInput, type InputState } from "../types/GameTypes";

type VirtualButton = "fire" | "plasma" | "dash" | "special";

const MOVE_KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1],
  KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

/** Standard-mapping gamepad: A fire, B plasma, X dash, Y / RT storm, d-pad moves, Start pauses. */
export const PAD_BUTTONS: Record<VirtualButton, number[]> = {
  fire: [0],
  plasma: [1],
  dash: [2, 6],
  special: [3, 7],
};
const PAD_START = 9;
const PAD_DPAD = { up: 12, down: 13, left: 14, right: 15 };
const STICK_DEADZONE = 0.22;

/** Minimal shape of a Gamepad that the input reads; lets tests pass plain objects. */
export interface PadLike {
  connected: boolean;
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value?: number }[];
}

const TEXT_INPUT_TYPES = new Set(["text", "search", "email", "url", "password", "tel", "number"]);

const BUTTON_KEYS: Record<string, VirtualButton> = {
  Space: "fire",
  KeyQ: "plasma",
  KeyF: "plasma",
  ShiftLeft: "dash",
  ShiftRight: "dash",
  KeyE: "special",
};

/**
 * Collects keyboard and touch input into one InputState that the engine reads
 * each fixed step. Owns its listeners and removes them in detach().
 */
export class InputManager {
  readonly state: InputState = createInput();
  onPause: (() => void) | null = null;
  enabled = true;

  private readonly keys = new Set<string>();
  private readonly virtual: Record<VirtualButton, boolean> = { fire: false, plasma: false, dash: false, special: false };
  private axisX = 0;
  private axisY = 0;
  private readonly pad = { x: 0, y: 0, fire: false, plasma: false, dash: false, special: false, start: false };
  private attached = false;

  setPauseHandler(handler: (() => void) | null): void {
    this.onPause = handler;
  }

  /** Enables or disables gameplay keys. Pause keys always work. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.clear();
    else this.refresh();
  }

  attach(): void {
    if (this.attached || typeof window === "undefined") return;
    this.attached = true;
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleBlur);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleBlur);
    this.clear();
  }

  clear(): void {
    this.keys.clear();
    this.axisX = 0;
    this.axisY = 0;
    this.virtual.fire = this.virtual.plasma = this.virtual.dash = this.virtual.special = false;
    // Keep `start` so a held Start button doesn't re-toggle pause.
    Object.assign(this.pad, { x: 0, y: 0, fire: false, plasma: false, dash: false, special: false });
    this.refresh();
  }

  setAxis(x: number, y: number): void {
    this.axisX = x;
    this.axisY = y;
    this.refresh();
  }

  setButton(button: VirtualButton, down: boolean): void {
    this.virtual[button] = down;
    this.refresh();
  }

  private isTyping(event: KeyboardEvent): boolean {
    const el = event.target as HTMLElement | null;
    if (!el) return false;
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
  }

  /**
   * Reads the first connected gamepad. Call once per animation frame. Start is
   * edge-triggered and always toggles pause; other input only applies while enabled.
   */
  pollGamepad(pads: readonly (PadLike | null)[] | null | undefined = typeof navigator !== "undefined" ? navigator.getGamepads?.() : null): void {
    const pad = pads?.find((p): p is PadLike => !!p && p.connected) ?? null;
    const prev = this.pad;
    const pressed = (i: number) => {
      const b = pad?.buttons[i];
      return !!b && (b.pressed || (b.value ?? 0) > 0.5);
    };
    const any = (ids: number[]) => ids.some(pressed);
    let x = 0;
    let y = 0;
    if (pad) {
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      x = Math.abs(ax) > STICK_DEADZONE ? ax : 0;
      y = Math.abs(ay) > STICK_DEADZONE ? -ay : 0;
      if (pressed(PAD_DPAD.left)) x = -1;
      if (pressed(PAD_DPAD.right)) x = 1;
      if (pressed(PAD_DPAD.up)) y = 1;
      if (pressed(PAD_DPAD.down)) y = -1;
    }
    const start = pressed(PAD_START);
    if (start && !prev.start) this.onPause?.();
    const next = {
      x,
      y,
      fire: any(PAD_BUTTONS.fire),
      plasma: any(PAD_BUTTONS.plasma),
      dash: any(PAD_BUTTONS.dash),
      special: any(PAD_BUTTONS.special),
      start,
    };
    const changed =
      next.x !== prev.x || next.y !== prev.y || next.fire !== prev.fire || next.plasma !== prev.plasma ||
      next.dash !== prev.dash || next.special !== prev.special;
    Object.assign(this.pad, next);
    if (changed) this.refresh();
  }

  /** Fields where Escape belongs to the text being edited. */
  private isTextEntry(event: KeyboardEvent): boolean {
    const el = event.target as HTMLElement | null;
    if (!el) return false;
    if (el.tagName === "TEXTAREA" || el.isContentEditable) return true;
    return el.tagName === "INPUT" && TEXT_INPUT_TYPES.has((el as HTMLInputElement).type);
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    // Escape resumes from the pause menu even while a select, checkbox or slider there has focus.
    if (event.code === "Escape") {
      if (!event.repeat && !this.isTextEntry(event)) this.onPause?.();
      return;
    }
    if (this.isTyping(event)) return;
    if (event.code === "KeyP") {
      if (!event.repeat) this.onPause?.();
      return;
    }
    if (!this.enabled) return;
    if (event.code in MOVE_KEYS || event.code in BUTTON_KEYS) {
      // Space on a focused button must still activate it.
      const onControl = (event.target as HTMLElement | null)?.closest?.("button, a, [role='slider']");
      if (onControl && event.code === "Space") return;
      event.preventDefault();
      this.keys.add(event.code);
      this.refresh();
    }
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    if (this.keys.delete(event.code)) this.refresh();
  };

  private handleBlur = (): void => {
    this.clear();
  };

  private refresh(): void {
    const usePad = this.enabled;
    let x = this.axisX + (usePad ? this.pad.x : 0);
    let y = this.axisY + (usePad ? this.pad.y : 0);
    const pressed: Record<VirtualButton, boolean> = { ...this.virtual };
    if (usePad) {
      pressed.fire ||= this.pad.fire;
      pressed.plasma ||= this.pad.plasma;
      pressed.dash ||= this.pad.dash;
      pressed.special ||= this.pad.special;
    }
    for (const code of this.keys) {
      const move = MOVE_KEYS[code];
      if (move) {
        x += move[0];
        y += move[1];
      }
      const button = BUTTON_KEYS[code];
      if (button) pressed[button] = true;
    }
    const s = this.state;
    s.moveX = Math.max(-1, Math.min(1, x));
    s.moveY = Math.max(-1, Math.min(1, y));
    s.fire = pressed.fire;
    s.plasma = pressed.plasma;
    s.dash = pressed.dash;
    s.special = pressed.special;
  }
}
