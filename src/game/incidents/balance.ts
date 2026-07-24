/** Disaster tuning values, centralized. */

export const RAIN = {
  // phase times in game-seconds at 1x
  peakAt: 11,
  weakenAt: 24,
  recoverAt: 31,
  resolveAt: 42,

  trafficFactorMin: 0.55,
  powerCapFactorMin: 0.8,
  incomeFactorMin: 0.72,
  happinessPenalty: 9,

  maxBlockedRoads: 3,
  minBlockedRoads: 1,

  // economic loss
  commerceLossShare: 0.55, // share of (income lost) attributed to the storm
  roadRecoveryCostPerTile: 140,
  powerInterruptionCostPerBuilding: 60,

  severity: "moderate" as const,
};

export const FIRE = {
  escalateAt: 9, // spread check if response hasn't arrived
  spreadEscalateAt: 18, // second spread check without coverage
  suppressSecondsCovered: 9,
  suppressSecondsUncovered: 20,
  containedSmokeSeconds: 4,
  recoverSeconds: 6,

  truckSpeed: 1.9, // tiles per second at 1x
  fallbackSuppressAt: 26, // no station: fire crews arrive late anyway

  responseCost: 450,
  roadRepairCost: 160,
  repairCostPerDamagePoint: 38,

  // damage applied to the primary target by resolution
  targetDamageCovered: 45,
  targetDamageUncovered: 72,
  spreadDamage: 38,
  targetOutputMultiplier: 0.45, // while damaged, before repair
  spreadOutputMultiplier: 0.6,

  repairSeconds: 220, // gradual auto-repair after resolution

  happinessPenaltyBurning: 12,
  happinessPenaltyRecovering: 5,

  severity: "high" as const,
};

/** Human-readable incident id: FIRE-1721648095123-A4C2 style. */
export function makeIncidentId(type: "rain" | "fire", serial: number): string {
  const tag = type === "rain" ? "RAIN" : "FIRE";
  const rand = Math.floor(Math.random() * 0xffff)
    .toString(16)
    .toUpperCase()
    .padStart(4, "0");
  return `${tag}-${Date.now()}-${rand}-${String(serial).padStart(2, "0")}`;
}
