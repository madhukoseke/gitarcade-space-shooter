import { describe, expect, it } from "vitest";
import { CONFIG } from "@/game/core/GameConfig";
import { InputManager, type PadLike } from "@/game/core/InputManager";
import { applyDifficultyMode, difficultyForSector, enemyHealth, modeEnemyHealth } from "@/game/generation/DifficultyScaler";
import { generateWorld } from "@/game/generation/SectorGenerator";
import { seedFromCalendar } from "@/game/generation/SeedGenerator";
import { damagePlayer } from "@/game/systems/DamageSystem";
import { createInput, type DifficultyMode, type GameEvent } from "@/game/types/GameTypes";
import { ENEMY_TYPES } from "@/game/types/EnemyTypes";
import { shortDate } from "@/components/game/TagLayer";
import { createDemoProfile } from "@/lib/github/demo";
import { BEST_KEY, loadBest, recordResult, type KeyValueStore } from "@/lib/progress/personalBest";
import { playUrl, resultText } from "@/lib/share/resultCard";
import { DT, LANDSCAPE, botInput, makeEngine, makeWeeks, stepFor } from "./helpers";

const MODES: DifficultyMode[] = ["relaxed", "normal", "hard"];

function memoryStore(initial?: string): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(BEST_KEY, initial);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

function playToEnd(mode: DifficultyMode) {
  const profile = createDemoProfile();
  const world = generateWorld(profile.username, profile.calendar.weeks, LANDSCAPE);
  const engine = makeEngine(profile.calendar.weeks, LANDSCAPE, profile.username);
  engine.setMode(mode);
  const input = createInput();
  let steps = 0;
  while (engine.status === "running" && steps < 60 * 60 * 25) {
    engine.step(DT, botInput(engine, input));
    steps++;
  }
  return { engine, world, result: engine.result() };
}

describe("Peak Day", () => {
  it("marks the busiest day as a crowned elite with fixed extra health", () => {
    // Week 5 / Tuesday is the busiest day; it is level 2 but still becomes an elite.
    const weeks = makeWeeks(8, (w, d) => (w === 5 && d === 2 ? 2 : (w + d) % 3 === 0 ? 1 : 0), (l) => l * 3);
    weeks[5].days[2].count = 40;
    const world = generateWorld("t", weeks, LANDSCAPE);
    const peaks = world.sectors.flatMap((s) => s.enemies.filter((e) => e.peak));
    expect(peaks).toHaveLength(1);
    const peak = peaks[0];
    expect(peak.date).toBe(weeks[5].days[2].date);
    expect(peak.type).toBe("elite");
    expect(world.peak).toEqual({ date: peak.date, count: 40, sectorIndex: 1 });
    expect(world.sectors[1].peak).toEqual(world.peak);
    expect(world.sectors[0].peak).toBeNull();
    const sector = world.sectors[1];
    expect(peak.health).toBe(Math.round(enemyHealth("elite", sector.difficulty) * CONFIG.peakHealthMul));
    expect(peak.scoreBonus).toBe(CONFIG.sector.contributionBonusCap + CONFIG.score.peakBonus);
  });

  it("does not scale with the contribution count", () => {
    const make = (count: number) => {
      const weeks = makeWeeks(4, (w, d) => (w === 1 && d === 1 ? 4 : 0));
      weeks[1].days[1].count = count;
      return generateWorld("t", weeks, LANDSCAPE).sectors[0].enemies.find((e) => e.peak)!;
    };
    expect(make(20).health).toBe(make(2000).health);
  });

  it("breaks ties by the earliest date and is absent for empty calendars", () => {
    const weeks = makeWeeks(8, (w, d) => ((w === 2 && d === 4) || (w === 6 && d === 0) ? 3 : 0), () => 9);
    const world = generateWorld("t", weeks, LANDSCAPE);
    expect(world.peak?.date).toBe(weeks[2].days[4].date);
    expect(generateWorld("t", makeWeeks(8, () => 0), LANDSCAPE).peak).toBeNull();
  });

  it("uses generator version 2, so seeds differ from version 1", () => {
    const weeks = makeWeeks(8, (w, d) => ((w + d) % 5) as 0 | 1 | 2 | 3 | 4);
    expect(CONFIG.difficultyModes).toBeDefined();
    expect(seedFromCalendar("t", weeks)).toBe(seedFromCalendar("t", weeks, 2));
    expect(seedFromCalendar("t", weeks, 1)).not.toBe(seedFromCalendar("t", weeks, 2));
  });
});

describe("difficulty modes", () => {
  it("orders the modes and stays within caps", () => {
    for (const index of [0, 6, 12, 500]) {
      const base = difficultyForSector(index);
      const [relaxed, normal, hard] = MODES.map((m) => applyDifficultyMode(base, m));
      expect(normal).toEqual(base);
      expect(relaxed.fireRateMul).toBeLessThan(normal.fireRateMul);
      expect(hard.fireRateMul).toBeGreaterThanOrEqual(normal.fireRateMul);
      for (const d of [relaxed, normal, hard]) {
        expect(d.fireRateMul).toBeLessThanOrEqual(2.4);
        expect(d.bulletSpeedMul).toBeLessThanOrEqual(1.7);
        expect(d.attackInterval).toBeGreaterThanOrEqual(1);
        expect(d.maxAttackers).toBeGreaterThanOrEqual(1);
        expect(d.maxAttackers).toBeLessThanOrEqual(5);
      }
      for (const type of ENEMY_TYPES) {
        for (const mode of MODES) {
          const m = CONFIG.difficultyModes[mode].enemyHealth;
          const huge = modeEnemyHealth(type, 1e6, mode);
          expect(huge).toBeLessThanOrEqual(CONFIG.enemies[type].health * CONFIG.enemyHealthCapMul * m);
        }
      }
    }
  });

  it("scales damage taken", () => {
    const taken = MODES.map((mode) => {
      const engine = makeEngine(makeWeeks(4, () => 0));
      engine.setMode(mode);
      damagePlayer(engine, 20);
      return engine.stats.damageTaken;
    });
    expect(taken).toEqual([12, 20, 25]);
  });

  it("changing mode restarts the run with the same formation", () => {
    const engine = makeEngine(createDemoProfile().calendar.weeks);
    stepFor(engine, 2);
    const before = engine.enemies.filter((e) => e.active).map((e) => [e.id, e.homeX, e.homeY]);
    engine.setMode("hard");
    expect(engine.stats.time).toBe(0);
    expect(engine.enemies.filter((e) => e.active).map((e) => [e.id, e.homeX, e.homeY])).toEqual(before);
    expect(engine.result().difficulty).toBe("hard");
  });

  it("Relaxed and Hard are both finishable, and Hard costs more damage", () => {
    const relaxed = playToEnd("relaxed").result;
    const hard = playToEnd("hard").result;
    expect(relaxed.victory).toBe(true);
    expect(hard.victory).toBe(true);
    expect(hard.damageTaken).toBeGreaterThan(relaxed.damageTaken);
  }, 30_000);
});

describe("combat events and feel", () => {
  it("kill events carry the contribution date and count; patrol kills do not", () => {
    const weeks = makeWeeks(8, (w, d) => (w === 1 && d === 3 ? 1 : w >= 4 ? 0 : 0));
    weeks[1].days[3].count = 7;
    const engine = makeEngine(weeks);
    const events: GameEvent[] = [];
    engine.on((e) => e.type === "enemyDown" && events.push(e));
    const enemy = engine.enemies.find((e) => e.active)!;
    expect(enemy.date).toBe(weeks[1].days[3].date);
    expect(enemy.count).toBe(7);
    engine.player.x = enemy.x;
    engine.attackTimer = 999;
    const input = createInput();
    input.fire = true;
    stepFor(engine, 3, input);
    expect(events[0]).toMatchObject({ date: weeks[1].days[3].date, count: 7, peak: true });
    expect(engine.result().destroyedDates).toEqual([weeks[1].days[3].date]);
    expect(engine.result().activeDays).toBe(1);

    // Sector 2 is empty, so it is a generated patrol: its kills have no date.
    const patrolEngine = makeEngine(makeWeeks(4, () => 0));
    const patrolEvents: GameEvent[] = [];
    patrolEngine.on((e) => e.type === "enemyDown" && patrolEvents.push(e));
    const patrol = patrolEngine.enemies.find((e) => e.active)!;
    patrolEngine.player.x = patrol.x;
    patrolEngine.attackTimer = 999;
    stepFor(patrolEngine, 3, input);
    expect(patrolEvents.length).toBeGreaterThan(0);
    expect(patrolEvents[0].date).toBeUndefined();
    expect(patrolEngine.result().destroyedDates).toEqual([]);
  });

  it("hit-stop freezes the simulation for a few steps, and can be turned off", () => {
    const engine = makeEngine(makeWeeks(4, () => 0));
    engine.triggerHitStop(3);
    const t0 = engine.stats.time;
    stepFor(engine, 3 * DT);
    expect(engine.stats.time).toBe(t0);
    engine.step(DT, createInput());
    expect(engine.stats.time).toBeGreaterThan(t0);

    engine.setHitStopEnabled(false);
    engine.triggerHitStop(10);
    expect(engine.hitStop).toBe(0);
  });

  it("a player hit triggers hit-stop", () => {
    const engine = makeEngine(makeWeeks(4, () => 0));
    engine.player.shield = 0;
    damagePlayer(engine, 10);
    expect(engine.hitStop).toBe(CONFIG.hitStop.playerHit);
  });

  it("dive shots count against the enemy bullet cap", () => {
    const engine = makeEngine(createDemoProfile().calendar.weeks);
    const input = createInput();
    let maxSeen = 0;
    for (let i = 0; i < 60 * 60; i++) {
      engine.step(DT, botInput(engine, input));
      // A shot fired this step is counted before the next step's recount.
      maxSeen = Math.max(maxSeen, engine.activeBullets - engine.difficulty.maxEnemyBullets);
    }
    expect(maxSeen).toBeLessThanOrEqual(2); // an elite spread may add a couple in one shot
  });

  it("hasTargetAhead sees enemies in line with the ship only", () => {
    const engine = makeEngine(makeWeeks(4, (w, d) => (w === 1 && d === 3 ? 1 : 0)));
    const enemy = engine.enemies.find((e) => e.active)!;
    engine.player.x = enemy.x;
    expect(engine.hasTargetAhead()).toBe(true);
    engine.player.x = enemy.x + 5;
    expect(engine.hasTargetAhead()).toBe(false);
  });
});

describe("gamepad input", () => {
  const pad = (over: Partial<{ axes: number[]; pressed: number[] }> = {}): PadLike => ({
    connected: true,
    axes: over.axes ?? [0, 0],
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: (over.pressed ?? []).includes(i) })),
  });

  it("maps the stick, d-pad and buttons", () => {
    const input = new InputManager();
    input.pollGamepad([pad({ axes: [0.8, -0.6], pressed: [0, 2] })]);
    expect(input.state.moveX).toBeCloseTo(0.8);
    expect(input.state.moveY).toBeCloseTo(0.6);
    expect(input.state.fire).toBe(true);
    expect(input.state.dash).toBe(true);
    input.pollGamepad([pad({ axes: [0.1, 0.1], pressed: [14, 1, 7] })]);
    expect(input.state.moveX).toBe(-1); // d-pad left; stick inside dead zone
    expect(input.state.moveY).toBe(0);
    expect(input.state.plasma).toBe(true);
    expect(input.state.special).toBe(true);
    expect(input.state.fire).toBe(false);
  });

  it("toggles pause on the Start press edge only, and ignores play input while disabled", () => {
    const input = new InputManager();
    let pauses = 0;
    input.setPauseHandler(() => pauses++);
    input.pollGamepad([pad({ pressed: [9] })]);
    input.pollGamepad([pad({ pressed: [9] })]);
    expect(pauses).toBe(1);
    input.pollGamepad([pad()]);
    input.pollGamepad([pad({ pressed: [9] })]);
    expect(pauses).toBe(2);

    input.setEnabled(false);
    input.pollGamepad([pad({ pressed: [0], axes: [1, 0] })]);
    expect(input.state.fire).toBe(false);
    expect(input.state.moveX).toBe(0);
  });

  it("does nothing without a connected pad", () => {
    const input = new InputManager();
    input.pollGamepad([null, { ...pad({ pressed: [0] }), connected: false }]);
    input.pollGamepad(undefined);
    expect(input.state.fire).toBe(false);
  });
});

describe("personal best", () => {
  const result = (score: number) => ({ ...makeEngine(makeWeeks(4, () => 0)).result(), score });

  it("records a first run and reports later runs against it", () => {
    const store = memoryStore();
    const first = recordResult("Octo", "normal", result(1000), store);
    expect(first).toMatchObject({ isNew: true, previous: null });
    const worse = recordResult("octo", "normal", result(400), store);
    expect(worse.isNew).toBe(false);
    expect(worse.best.score).toBe(1000);
    const better = recordResult("OCTO", "normal", result(1500), store);
    expect(better.isNew).toBe(true);
    expect(better.previous?.score).toBe(1000);
    expect(loadBest("octo", "normal", store)?.score).toBe(1500);
    expect(loadBest("octo", "hard", store)).toBeNull();
  });

  it("survives corrupt, missing or failing storage", () => {
    expect(loadBest("x", "normal", memoryStore("{not json"))).toBeNull();
    expect(loadBest("x", "normal", memoryStore('{"x|normal":{"score":"lots"}}'))).toBeNull();
    expect(loadBest("x", "normal", null)).toBeNull();
    const failing: KeyValueStore = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadBest("x", "normal", failing)).toBeNull();
    expect(recordResult("x", "normal", result(10), failing).isNew).toBe(true);
  });
});

describe("sharing", () => {
  it("links back to the profile's battlefield, or the demo for simulated data", () => {
    expect(playUrl("https://example.dev", "octo-cat", false)).toBe("https://example.dev/play/octo-cat");
    expect(playUrl("https://example.dev", "demo-pilot", true)).toBe("https://example.dev/demo");
    const engine = makeEngine(makeWeeks(4, () => 0));
    const text = resultText({ username: "octo-cat", simulated: false, result: engine.result(), url: "https://example.dev/play/octo-cat" });
    expect(text).toContain("https://example.dev/play/octo-cat");
    expect(text).toContain("Normal");
    expect(text).toContain("active days");
  });

  it("formats dates without time-zone drift", () => {
    expect(shortDate("2026-03-14")).toBe("Mar 14");
    expect(shortDate("2025-12-01")).toBe("Dec 1");
  });
});
