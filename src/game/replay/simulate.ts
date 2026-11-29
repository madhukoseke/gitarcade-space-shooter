import { ENGINE_VERSION, GENERATOR_VERSION } from "../core/GameConfig";
import { GameEngine } from "../core/GameEngine";
import { arenaForAspect, generateWorld } from "../generation/SectorGenerator";
import type { ContributionWeek } from "../types/ContributionTypes";
import { createInput, type GameResult } from "../types/GameTypes";
import { byteToStep, decodeFrames, FRAME_BYTES, REPLAY_VERSION, ReplayError, type Replay } from "./codec";
import { applyMask, FLAG_HITSTOP, stepToAxis } from "./quantize";
import { ReplayRecorder } from "./recorder";

export interface SimulateOptions {
  /** Battlefield owner, exactly as the client used it to generate the world. */
  username: string;
  weeks: ContributionWeek[];
  replay: Replay;
}

export type ReplayVerdict =
  /** The run ended (game over or victory) on its last recorded step. */
  | "finished"
  /** Every step ran but the game is still in progress (the player quit or the upload was cut). */
  | "incomplete"
  /** The game ended before the last recorded step: the replay does not match this world. */
  | "ended_early";

export interface SimulateOutcome {
  verdict: ReplayVerdict;
  /** Server-computed result. This, not the client's claim, is what gets ranked. */
  result: GameResult;
  stepsRun: number;
  finalHash: string;
  /** Index of the first client checkpoint that differs from the server's, or null. -1 = only `final` differs. */
  firstMismatch: number | null;
}

/** Arena for a recorded layout; matches what `arenaForAspect` picks in the browser. */
export function arenaForLayout(portrait: boolean) {
  return arenaForAspect(portrait ? 0.5 : 16 / 9);
}

/**
 * Re-runs a recorded run on a fresh engine and reports what actually happened.
 * Pure and synchronous: the same arguments give the same outcome in Node and
 * in every browser. Throws ReplayError for malformed or wrong-version replays.
 */
export function simulateReplay({ username, weeks, replay }: SimulateOptions): SimulateOutcome {
  const { header } = replay;
  if (header.v !== REPLAY_VERSION || header.engine !== ENGINE_VERSION || header.generator !== GENERATOR_VERSION) {
    throw new ReplayError("VERSION", "This replay was recorded by a different game version.");
  }
  const frames = decodeFrames(replay.data, header.steps);
  const arena = arenaForLayout(header.portrait);
  const world = generateWorld(username, weeks, arena);
  // No particles: they are cosmetic, and skipping them makes verification cheaper.
  const engine = new GameEngine({ sectors: world.sectors, arena, seed: world.seed, particleCap: 0, mode: header.mode });
  const recorder = new ReplayRecorder();
  engine.recorder = recorder;

  const input = createInput();
  let stepsRun = 0;
  let endedEarly = false;
  for (let i = 0; i < header.steps; i++) {
    if (engine.status !== "running") {
      endedEarly = true;
      break;
    }
    const o = i * FRAME_BYTES;
    input.moveX = stepToAxis(byteToStep(frames[o]));
    input.moveY = stepToAxis(byteToStep(frames[o + 1]));
    const mask = frames[o + 2];
    applyMask(mask, input);
    engine.setHitStopEnabled((mask & FLAG_HITSTOP) !== 0);
    engine.tick(input);
    stepsRun++;
  }

  const ours = recorder.finish(engine);
  let firstMismatch: number | null = null;
  const n = Math.max(ours.checkpoints.length, replay.checkpoints.length);
  for (let i = 0; i < n; i++) {
    if (ours.checkpoints[i] !== replay.checkpoints[i]) {
      firstMismatch = i;
      break;
    }
  }
  if (firstMismatch === null && ours.final !== replay.final) firstMismatch = -1;

  const verdict: ReplayVerdict = endedEarly ? "ended_early" : engine.status === "running" ? "incomplete" : "finished";
  return { verdict, result: engine.result(), stepsRun, finalHash: ours.final, firstMismatch };
}
