import { ENGINE_VERSION, GENERATOR_VERSION } from "../core/GameConfig";
import type { GameEngine, StepRecorder } from "../core/GameEngine";
import type { InputState } from "../types/GameTypes";
import {
  CHECKPOINT_INTERVAL,
  encodeFrames,
  FRAME_BYTES,
  MAX_REPLAY_STEPS,
  REPLAY_VERSION,
  stepToByte,
  type Replay,
} from "./codec";
import { stateHash } from "./hash";
import { axisToStep, buttonsToMask } from "./quantize";

/**
 * Records the quantized input of every simulated step of one run, plus a state
 * hash every CHECKPOINT_INTERVAL steps. Attach it as `engine.recorder`; the
 * engine resets it on restart and on difficulty change.
 */
export class ReplayRecorder implements StepRecorder {
  private frames = new Uint8Array(FRAME_BYTES * 60 * 60);
  private count = 0;
  private checkpoints: string[] = [];
  /** True when the run went past MAX_REPLAY_STEPS; such runs cannot be ranked. */
  overflow = false;

  get steps(): number {
    return this.count;
  }

  beforeStep(input: InputState, hitStopEnabled: boolean): void {
    if (this.count >= MAX_REPLAY_STEPS) {
      this.overflow = true;
      return;
    }
    const need = (this.count + 1) * FRAME_BYTES;
    if (need > this.frames.length) {
      const grown = new Uint8Array(Math.min(this.frames.length * 2, MAX_REPLAY_STEPS * FRAME_BYTES));
      grown.set(this.frames);
      this.frames = grown;
    }
    const o = this.count * FRAME_BYTES;
    this.frames[o] = stepToByte(axisToStep(input.moveX));
    this.frames[o + 1] = stepToByte(axisToStep(input.moveY));
    this.frames[o + 2] = buttonsToMask(input, hitStopEnabled);
    this.count++;
  }

  afterStep(engine: GameEngine): void {
    if (this.overflow) return;
    if (this.count % CHECKPOINT_INTERVAL === 0) this.checkpoints.push(stateHash(engine));
  }

  reset(): void {
    this.count = 0;
    this.checkpoints = [];
    this.overflow = false;
  }

  /** Packs the recording so far. Call when the run ends (or at any point, for tests). */
  finish(engine: GameEngine): Replay {
    return {
      header: {
        v: REPLAY_VERSION,
        engine: ENGINE_VERSION,
        generator: GENERATOR_VERSION,
        mode: engine.mode,
        portrait: engine.arena.portrait,
        steps: this.count,
      },
      data: encodeFrames(this.frames, this.count),
      checkpoints: [...this.checkpoints],
      final: stateHash(engine),
    };
  }
}
