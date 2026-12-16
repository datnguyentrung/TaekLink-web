import type { CombatStats, StudentPhysicalSnapshot } from '../contracts/adventure.types.ts';

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

const round3 = (value: number): number => Math.round(value * 1000) / 1000;

function piecewise(score: number, minVal: number, midVal: number, maxVal: number): number {
  const s = clamp(Number.isFinite(score) ? score : 50, 0, 100);
  if (s <= 50) {
    return minVal + (s / 50) * (midVal - minVal);
  }
  return midVal + ((s - 50) / 50) * (maxVal - midVal);
}

export function createDefaultPhysicalSnapshot(
  studentId = 'guest',
  updatedAt = new Date().toISOString()
): StudentPhysicalSnapshot {
  return {
    studentId,
    version: 1,
    source: 'default_baseline',
    updatedAt,
    strength: 50,
    endurance: 50,
    speed: 50,
    agility: 50,
  };
}

/**
 * Maps a student's physical assessment into bounded CombatStats.
 * Climb jump minHeight/maxHeight are invariant and NEVER modified here.
 */
export function mapPhysicalSnapshotToCombatStats(
  snapshot?: StudentPhysicalSnapshot | null
): CombatStats {
  const safe = snapshot ?? createDefaultPhysicalSnapshot();

  const damageMult = clamp(round3(piecewise(safe.strength, 0.9, 1.0, 1.3)), 0.9, 1.3);
  const maxHp = Math.round(clamp(piecewise(safe.endurance, 95, 100, 125), 95, 125));
  const speedMult = clamp(round3(piecewise(safe.speed, 0.95, 1.0, 1.15)), 0.95, 1.15);
  const cadenceMult = clamp(round3(piecewise(safe.speed, 1.05, 1.0, 0.92)), 0.92, 1.05);
  const climbRecoverMult = clamp(
    round3(1.0 - (clamp(Number.isFinite(safe.agility) ? safe.agility : 50, 0, 100) / 100) * 0.15),
    0.85,
    1.0
  );

  return {
    damageMult,
    maxHp,
    speedMult,
    cadenceMult,
    climbRecoverMult,
    sourceVersion: safe.version,
  };
}
