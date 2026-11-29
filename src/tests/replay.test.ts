import { describe, expect, it } from "vitest";
import { ENGINE_VERSION } from "@/game/core/GameConfig";
import { datan2, dcos, dhypot, dsin } from "@/game/core/dmath";
import type { GameEngine } from "@/game/core/GameEngine";
import {
  decodeFrames,
  encodeFrames,
  FRAME_BYTES,
  MAX_REPLAY_STEPS,
  parseReplay,
  ReplayError,
  ReplayRecorder,
  simulateReplay,
  type Replay,
} from "@/game/replay";
import { quantizeInput } from "@/game/replay/quantize";
import { createInput } from "@/game/types/GameTypes";
import { createDemoProfile } from "@/lib/github/demo";
import { LANDSCAPE, PORTRAIT, botInput, makeEngine } from "./helpers";

const weeks = createDemoProfile("replay-test").calendar.weeks;

/**
 * Plays a run the way the browser does: variable frame times through
 * `engine.update`, a bot pilot, and a reduced-effects toggle mid-run (which
 * changes hit-stop and therefore the simulation).
 */
function playRun(engine: GameEngine, maxFrames: number): ReplayRecorder {
  const recorder = new ReplayRecorder();
  engine.recorder = recorder;
  const input = createInput();
  const frameTimes = [1 / 60, 1 / 50, 1 / 144, 1 / 30, 0.004];
  for (let f = 0; f < maxFrames && engine.status === "running"; f++) {
    if (f === 400) engine.setHitStopEnabled(false);
    if (f === 900) engine.setHitStopEnabled(true);
    botInput(engine, input);
    // Analog wobble so quantization is actually exercised.
    input.moveX *= 0.9 + 0.1 * Math.sin(f * 0.37);
    engine.update(frameTimes[f % frameTimes.length], input);
  }
  return recorder;
}

function withFrames(replay: Replay, edit: (frames: Uint8Array) => Uint8Array, steps = replay.header.steps): Replay {
  const frames = edit(decodeFrames(replay.data, replay.header.steps));
  return { ...replay, header: { ...replay.header, steps }, data: encodeFrames(frames, steps) };
}

describe("deterministic math", () => {
  it("matches Math.* closely across a wide range", () => {
    for (let i = -20000; i <= 20000; i++) {
      const x = i * 0.0731;
      expect(Math.abs(dsin(x) - Math.sin(x))).toBeLessThan(1e-12);
      expect(Math.abs(dcos(x) - Math.cos(x))).toBeLessThan(1e-12);
    }
    for (let i = -60; i <= 60; i++) {
      for (let j = -60; j <= 60; j++) {
        const y = i * 0.37, x = j * 0.41;
        expect(Math.abs(datan2(y, x) - Math.atan2(y, x))).toBeLessThan(1e-12);
        expect(Math.abs(dhypot(x, y) - Math.hypot(x, y))).toBeLessThan(1e-12);
      }
    }
  });

  it("handles edge cases", () => {
    expect(datan2(0, 0)).toBe(0);
    expect(datan2(1, 0)).toBeCloseTo(Math.PI / 2, 15);
    expect(datan2(-1, 0)).toBeCloseTo(-Math.PI / 2, 15);
    expect(datan2(0, -1)).toBeCloseTo(Math.PI, 15);
    expect(datan2(1e-300, 1)).toBeCloseTo(0, 15);
    expect(datan2(1, 1e-300)).toBeCloseTo(Math.PI / 2, 15);
    expect(Number.isNaN(dsin(Infinity))).toBe(true);
    expect(Number.isNaN(datan2(NaN, 1))).toBe(true);
  });
});

describe("input quantization", () => {
  it("is idempotent and keeps the extremes exact", () => {
    const a = createInput();
    const b = createInput();
    for (const v of [-1, -0.73, -0.0001, 0, 0.5, 0.999, 1, 7, -Infinity, NaN]) {
      a.moveX = v;
      quantizeInput(a, b);
      const once = b.moveX;
      quantizeInput(b, a);
      expect(a.moveX).toBe(once);
    }
    a.moveX = 1;
    expect(quantizeInput(a, b).moveX).toBe(1);
    a.moveX = -1;
    expect(quantizeInput(a, b).moveX).toBe(-1);
  });
});

describe("replay codec", () => {
  it("round-trips frames, including long runs", () => {
    const steps = 5000;
    const frames = new Uint8Array(steps * FRAME_BYTES);
    for (let i = 0; i < steps; i++) {
      const hold = Math.floor(i / 700); // long identical runs
      frames[i * 3] = i < 3000 ? hold * 17 : i % 256;
      frames[i * 3 + 1] = 200;
      frames[i * 3 + 2] = (hold + (i > 4000 ? i : 0)) % 32;
    }
    const data = encodeFrames(frames, steps);
    expect(decodeFrames(data, steps)).toEqual(frames);
    expect(data.length).toBeLessThan(steps * FRAME_BYTES);
  });

  it("rejects malformed data", () => {
    const frames = new Uint8Array(30);
    const data = encodeFrames(frames, 10);
    expect(() => decodeFrames(data, 11)).toThrow(ReplayError);
    expect(() => decodeFrames(data, 9)).toThrow(ReplayError);
    expect(() => decodeFrames("not base64!", 10)).toThrow(ReplayError);
    expect(() => decodeFrames(data, MAX_REPLAY_STEPS + 1)).toThrow(ReplayError);
    frames[2] = 40; // mask out of range
    expect(() => decodeFrames(encodeFrames(frames, 10), 10)).toThrow(ReplayError);
  });

  it("validates untrusted replay objects", () => {
    expect(() => parseReplay(null)).toThrow(ReplayError);
    expect(() => parseReplay({ header: {}, data: "", checkpoints: [], final: "00000000" })).toThrow(ReplayError);
    const ok = {
      header: { v: 1, engine: 1, generator: 2, mode: "normal", portrait: false, steps: 0 },
      data: "",
      checkpoints: [],
      final: "0123abcd",
      extra: "ignored",
    };
    expect(parseReplay(ok)).not.toHaveProperty("extra");
    expect(() => parseReplay({ ...ok, header: { ...ok.header, mode: "god" } })).toThrow(ReplayError);
    expect(() => parseReplay({ ...ok, final: "<script>" })).toThrow(ReplayError);
  });
});

describe("record and replay", () => {
  // One full run shared by the tests below (about a minute of simulated play per sector).
  const engine = makeEngine(weeks, LANDSCAPE, "demo-pilot");
  engine.mode = "relaxed";
  engine.reset();
  const recorder = playRun(engine, 60 * 60 * 15);
  const replay = recorder.finish(engine);

  it("finishes the recorded run", () => {
    expect(engine.status).not.toBe("running");
    expect(replay.header.steps).toBeGreaterThan(600);
    expect(replay.checkpoints.length).toBe(Math.floor(replay.header.steps / 600));
  });

  it("reproduces the exact result and every checkpoint on a fresh engine", () => {
    const outcome = simulateReplay({ username: "demo-pilot", weeks, replay });
    expect(outcome.verdict).toBe("finished");
    expect(outcome.firstMismatch).toBeNull();
    expect(outcome.finalHash).toBe(replay.final);
    expect(outcome.result).toEqual(engine.result());
    expect(outcome.stepsRun).toBe(replay.header.steps);
  });

  it("survives a JSON round trip through parseReplay", () => {
    const parsed = parseReplay(JSON.parse(JSON.stringify(replay)));
    expect(simulateReplay({ username: "demo-pilot", weeks, replay: parsed }).result.score).toBe(engine.result().score);
  });

  it("detects a single tampered input", () => {
    const mid = Math.floor(replay.header.steps / 3);
    const tampered = withFrames(replay, (f) => {
      f[mid * 3] = (f[mid * 3] + 64) & 0xff;
      f[mid * 3 + 2] ^= 4; // toggle dash
      return f;
    });
    const outcome = simulateReplay({ username: "demo-pilot", weeks, replay: tampered });
    expect(outcome.firstMismatch).not.toBeNull();
  });

  it("does not trust a client-side score: the server result comes from inputs only", () => {
    const outcome = simulateReplay({ username: "demo-pilot", weeks, replay: { ...replay, final: "deadbeef" } });
    expect(outcome.result.score).toBe(engine.result().score);
    expect(outcome.firstMismatch).toBe(-1);
  });

  it("flags inputs that continue after the game ended", () => {
    const extra = 120;
    const padded = withFrames(
      replay,
      (f) => {
        const out = new Uint8Array(f.length + extra * 3);
        out.set(f);
        return out;
      },
      replay.header.steps + extra,
    );
    expect(simulateReplay({ username: "demo-pilot", weeks, replay: padded }).verdict).toBe("ended_early");
  });

  it("rejects replays from another engine version", () => {
    const old = { ...replay, header: { ...replay.header, engine: ENGINE_VERSION + 1 } };
    expect(() => simulateReplay({ username: "demo-pilot", weeks, replay: old })).toThrow(/different game version/);
  });

  it("depends on the battlefield: the same inputs on another calendar diverge", () => {
    const other = createDemoProfile("someone-else").calendar.weeks;
    expect(simulateReplay({ username: "demo-pilot", weeks: other, replay }).firstMismatch).not.toBeNull();
  });

  it("verifies a long run quickly", () => {
    const started = performance.now();
    simulateReplay({ username: "demo-pilot", weeks, replay });
    const ms = performance.now() - started;
    const perTenMinutes = (ms / replay.header.steps) * 36_000;
    console.info(`[replay] ${replay.header.steps} steps in ${ms.toFixed(0)} ms (~${perTenMinutes.toFixed(0)} ms per 10 min)`);
    expect(perTenMinutes).toBeLessThan(1500);
  });
});

describe("recorder lifecycle", () => {
  it("restarts with the run and matches a partial (incomplete) portrait run", () => {
    const engine = makeEngine(weeks, PORTRAIT, "demo-pilot");
    const recorder = playRun(engine, 300);
    expect(recorder.steps).toBeGreaterThan(0);
    engine.reset();
    expect(recorder.steps).toBe(0);

    playRun(engine, 1500);
    const replay = (engine.recorder as ReplayRecorder).finish(engine);
    expect(replay.header.portrait).toBe(true);
    const outcome = simulateReplay({ username: "demo-pilot", weeks, replay });
    expect(outcome.verdict).toBe(engine.status === "running" ? "incomplete" : "finished");
    expect(outcome.firstMismatch).toBeNull();
    expect(outcome.result.score).toBe(engine.result().score);
  });

  it("records nothing after the run ends", () => {
    const engine = makeEngine(weeks, LANDSCAPE, "demo-pilot");
    const recorder = playRun(engine, 120);
    engine.debugKillPlayer();
    const before = recorder.steps;
    for (let i = 0; i < 30; i++) engine.update(1 / 60, createInput());
    expect(recorder.steps).toBe(before);
  });
});
