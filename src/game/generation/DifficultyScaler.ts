import { CONFIG } from "../core/GameConfig";
import type { SectorDifficulty } from "../types/ContributionTypes";
import type { DifficultyMode } from "../types/GameTypes";
import type { EnemyType } from "../types/EnemyTypes";

/**
 * Difficulty depends only on how far the player has progressed, never on how
 * many contributions the developer has. Every value is clamped.
 */
export function difficultyForSector(index: number): SectorDifficulty {
  const i = Math.max(0, index);
  return {
    healthMul: Math.min(CONFIG.enemyHealthCapMul, 1 + 0.04 * i),
    fireRateMul: Math.min(1.8, 1 + 0.06 * i),
    bulletSpeedMul: Math.min(1.4, 1 + 0.03 * i),
    attackInterval: Math.max(1.2, 3.4 - 0.2 * i),
    maxAttackers: Math.min(4, 1 + Math.floor(i / 2)),
    maxEnemyBullets: Math.min(34, Math.round(14 + 1.6 * i)),
  };
}

/** Health comes from the enemy class and sector progress, capped at base * cap. */
export function enemyHealth(type: EnemyType, difficulty: SectorDifficulty): number {
  const base = CONFIG.enemies[type].health;
  const cap = base * CONFIG.enemyHealthCapMul;
  return Math.min(cap, Math.round(base * difficulty.healthMul));
}

/** Small capped score bonus from the day's contribution count. */
export function contributionBonus(count: number): number {
  const c = Math.max(0, Math.floor(count));
  return Math.min(CONFIG.sector.contributionBonusCap, c * CONFIG.sector.contributionBonusPerCount);
}

/**
 * Applies a player-chosen difficulty mode on top of a sector's difficulty.
 * Generation never depends on the mode, so formations and seeds are identical
 * across modes; only combat numbers change, and every value stays clamped.
 */
export function applyDifficultyMode(d: SectorDifficulty, mode: DifficultyMode): SectorDifficulty {
  const m = CONFIG.difficultyModes[mode];
  return {
    healthMul: d.healthMul * m.enemyHealth,
    fireRateMul: Math.min(2.4, d.fireRateMul * m.fireRate),
    bulletSpeedMul: Math.min(1.7, d.bulletSpeedMul * m.bulletSpeed),
    attackInterval: Math.max(1, d.attackInterval * m.attackInterval),
    maxAttackers: Math.max(1, Math.min(5, d.maxAttackers + m.attackers)),
    maxEnemyBullets: d.maxEnemyBullets,
  };
}

/** Enemy health for a mode: generated health scaled by the mode, never above the mode's cap. */
export function modeEnemyHealth(type: EnemyType, generated: number, mode: DifficultyMode, peak = false): number {
  const m = CONFIG.difficultyModes[mode].enemyHealth;
  const cap = CONFIG.enemies[type].health * CONFIG.enemyHealthCapMul * (peak ? CONFIG.peakHealthMul : 1) * m;
  return Math.max(1, Math.min(cap, Math.round(generated * m)));
}
