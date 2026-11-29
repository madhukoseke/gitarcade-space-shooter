import { CONFIG } from "../core/GameConfig";
import type {
  AttackPattern,
  ContributionWeek,
  PeakDay,
  PowerUpType,
  Sector,
} from "../types/ContributionTypes";
import type { Arena } from "../types/GameTypes";
import { flattenCalendar } from "./ContributionParser";
import { contributionBonus, difficultyForSector, enemyHealth } from "./DifficultyScaler";
import { generateFormation, generatePatrol } from "./FormationGenerator";
import { mulberry32, seedFromCalendar } from "./SeedGenerator";

const PATTERNS: AttackPattern[] = ["column", "row", "random"];
const POWER_UPS: PowerUpType[] = ["rapid", "shield", "double"];

export interface GeneratedWorld {
  seed: number;
  sectors: Sector[];
  /** Total enemies that correspond to real contribution days. */
  contributionEnemies: number;
  peak: PeakDay | null;
}

/**
 * Splits the calendar into sectors of `weeksPerSector` weeks and builds each
 * formation. Deterministic: identical input and generator version always give
 * identical output.
 */
export function generateWorld(
  username: string,
  weeks: ContributionWeek[],
  arena: Arena,
  weeksPerSector: number = CONFIG.sector.weeks,
): GeneratedWorld {
  const seed = seedFromCalendar(username, weeks);
  const rng = mulberry32(seed);
  const cells = flattenCalendar(weeks);
  const sectors: Sector[] = [];
  let contributionEnemies = 0;

  for (let start = 0, index = 0; start < weeks.length; start += weeksPerSector, index++) {
    const end = Math.min(weeks.length, start + weeksPerSector);
    const columns = end - start;
    const sectorCells = cells.filter((c) => c.week >= start && c.week < end);
    const difficulty = difficultyForSector(index);
    const formation = generateFormation(sectorCells, start, columns, index, difficulty, arena);
    const synthetic = formation.length === 0;
    const enemies = synthetic ? generatePatrol(index, difficulty, arena) : formation;
    if (!synthetic) contributionEnemies += enemies.length;

    // Always draw both values so the stream stays aligned across sectors.
    const patternRoll = rng();
    const powerRoll = rng();
    const first = sectorCells[0]?.day.date ?? "";
    const last = sectorCells[sectorCells.length - 1]?.day.date ?? "";

    sectors.push({
      index,
      weekStart: start,
      weekEnd: end,
      startDate: first,
      endDate: last,
      contributionTotal: sectorCells.reduce((sum, c) => sum + c.day.count, 0),
      synthetic,
      enemies,
      waveCount: enemies.reduce((max, e) => Math.max(max, e.wave), 0) + 1,
      attackPattern: PATTERNS[Math.floor(patternRoll * PATTERNS.length)],
      difficulty,
      powerUp:
        !synthetic && enemies.length >= 8 && powerRoll < 0.6
          ? POWER_UPS[Math.floor((powerRoll / 0.6) * POWER_UPS.length)]
          : null,
      peak: null,
    });
  }

  markPeakDay(sectors);

  if (sectors.length === 0) {
    const difficulty = difficultyForSector(0);
    sectors.push({
      index: 0,
      weekStart: 0,
      weekEnd: 0,
      startDate: "",
      endDate: "",
      contributionTotal: 0,
      synthetic: true,
      enemies: generatePatrol(0, difficulty, arena),
      waveCount: 1,
      attackPattern: "column",
      difficulty,
      powerUp: null,
      peak: null,
    });
  }

  return { seed, sectors, contributionEnemies, peak: sectors.find((s) => s.peak)?.peak ?? null };
}

/**
 * Finds the single busiest contribution day (highest count, earliest date on a
 * tie) and turns its ship into a marked elite. Its health is a fixed multiple
 * of the elite's, never derived from the count, so heavy calendars stay fair.
 */
export function markPeakDay(sectors: Sector[]): PeakDay | null {
  let best: { sector: Sector; index: number } | null = null;
  for (const sector of sectors) {
    sector.enemies.forEach((e, index) => {
      if (e.synthetic || e.contributionCount <= 0) return;
      const current = best ? best.sector.enemies[best.index] : null;
      if (
        !current ||
        e.contributionCount > current.contributionCount ||
        (e.contributionCount === current.contributionCount && e.date < current.date)
      ) {
        best = { sector, index };
      }
    });
  }
  if (!best) return null;
  const { sector, index } = best as { sector: Sector; index: number };
  const e = sector.enemies[index];
  sector.enemies[index] = {
    ...e,
    type: "elite",
    peak: true,
    health: Math.round(enemyHealth("elite", sector.difficulty) * CONFIG.peakHealthMul),
    scoreBonus: contributionBonus(e.contributionCount) + CONFIG.score.peakBonus,
  };
  const peak: PeakDay = { date: e.date, count: e.contributionCount, sectorIndex: sector.index };
  sector.peak = peak;
  return peak;
}

export function arenaForAspect(aspect: number): Arena {
  const portrait = aspect < 0.85;
  const size = portrait ? CONFIG.arena.portrait : CONFIG.arena.landscape;
  return { halfW: size.halfW, halfH: size.halfH, portrait };
}
