/** Every disaster tunable lives here (mirrors BALANCE for the base game). */
export const DISASTER = {
  rain: {
    /** Phase durations in sim-seconds at 1x. */
    phases: {
      detected: 3,
      building: 8,
      peak: 16,
      weakening: 8,
      drainage: 8,
    },
    /** Flooded (blocked) road tiles picked near the waterfront. */
    floodTiles: { min: 2, max: 4 },
    /** Roads eligible for flooding must have water within this Chebyshev distance. */
    floodWaterRadius: 3,
    /** Power capacity multiplier at peak rainfall. */
    powerCapacityMult: 0.75,
    /** Commercial + industrial income multiplier while the storm is active. */
    commerceIncomeMult: 0.55,
    /** Traffic speed multiplier at full intensity (lerped by intensity). */
    trafficSlowdown: 0.45,
    happinessPenalty: 9,
    happinessLabel: "The storm is disrupting daily life",
    /** One-time drainage crew cost per flooded tile (charged at recovery). */
    drainageCostPerTile: 120,
    /** Wetness dries this much slower than rain intensity fades. */
    dryingFactor: 0.35,
    lightning: { minGap: 3.5, maxGap: 7 },
  },

  fire: {
    phases: {
      detected: 2,
      assessment: 5,
      recovery: 6,
    },
    /** Damage 0..1 accrued per sim-second on the primary burning building. */
    burnDamageRate: 0.028,
    /** Damage rate for secondary (spread) buildings. */
    spreadDamageRate: 0.02,
    /** Fire intensity decay per sim-second once suppression starts. */
    suppressionRateInCoverage: 0.09,
    suppressionRateOutOfCoverage: 0.045,
    /** Damage keeps accruing (at reduced rate) while intensity is above this. */
    activeBurnThreshold: 0.35,
    /** Sim-seconds after ignition before fire spreads if not yet suppressed. */
    spreadDelay: 14,
    maxSpread: 2,
    /** Chebyshev tile radius for spread candidates. */
    spreadRadius: 2,
    /** Hard cap so a demo fire never levels the city. */
    maxDamage: 0.85,
    minDamage: 0.15,
    /** Emergency vehicle speed in tiles/sec (faster than ambient traffic). */
    vehicleSpeed: 2.1,
    /** One-time dispatch cost. */
    responseCost: 250,
    /** Damage repaired per economy tick (slow auto-recovery). */
    autoRepairRate: 0.004,
    /** Cost per full point of damage for the instant repair action. */
    repairCostPerDamage: 1800,
    happinessPenalty: 12,
    happinessLabel: "A fire emergency is alarming residents",
  },

  /** Severity thresholds evaluated on live metrics. */
  severity: {
    fire: { high: 0.45, critical: 0.7 }, // total damage across buildings
    rain: { high: 3, critical: 5 }, // blocked road count
  },

  reporting: {
    /** Minimum wall-clock ms between Slack sends regardless of sim speed. */
    minSlackGapMs: 4000,
    /** Flush cadence of the client reporter. */
    flushIntervalMs: 1200,
    /** Max external messages per incident (root + updates + summary). */
    maxMessages: 7,
  },
} as const;
