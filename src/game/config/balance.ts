/**
 * Every tuning number in Harborline lives here. Nothing gameplay-numeric should be
 * hard-coded in a component.
 */

export const CITY_NAME = "Harborline";
export const CITY_TAGLINE = "Build the city on the water's edge";

export const GRID = {
  size: 24,
  tile: 1,
  /** World position of a tile centre = (x - half, 0, z - half). */
  half: 11.5,
} as const;

export const START = {
  funds: 30_000,
  happiness: 72,
} as const;

/** Seconds of real time per tick at 1x speed. */
export const TICK = {
  economy: 2.5,
  /** Development / growth / upgrade evaluation. */
  city: 1.0,
  /** In-game minutes advanced per real second at 1x. A full day = 6 real minutes. */
  clockMinutesPerSecond: 4,
} as const;

export const SPEEDS = [
  { id: "pause", label: "Pause", multiplier: 0 },
  { id: "normal", label: "1×", multiplier: 1 },
  { id: "fast", label: "2×", multiplier: 2.5 },
  { id: "ultra", label: "3×", multiplier: 5 },
] as const;

export type SpeedId = (typeof SPEEDS)[number]["id"];

export type ZoneKind = "residential" | "commercial" | "industrial";
export type CivicKind = "park" | "power" | "fire" | "civic";
export type StructureKind = ZoneKind | CivicKind | "road";

export const COSTS: Record<StructureKind, number> = {
  road: 100,
  residential: 500,
  commercial: 750,
  industrial: 900,
  park: 350,
  fire: 2_500,
  power: 4_500,
  /** Landmarks exist from the city's founding; no tool places them. */
  civic: 0,
};

/** Per economy tick. */
export const UPKEEP: Record<StructureKind, number> = {
  road: 0.35,
  residential: 0,
  commercial: 0,
  industrial: 0,
  park: 6,
  fire: 32,
  power: 55,
  civic: 22,
};

export const BULLDOZE = {
  roadFee: 20,
  /** Fraction of build cost returned when demolishing a structure. */
  refund: 0.25,
} as const;

/** Capacity is residents for R, jobs for C/I. */
export const CAPACITY: Record<ZoneKind, [number, number]> = {
  residential: [8, 22],
  commercial: [5, 16],
  industrial: [9, 22],
};

export const POWER_USE: Record<ZoneKind, [number, number]> = {
  residential: [5, 11],
  commercial: [8, 18],
  industrial: [20, 38],
};

export const CIVIC_POWER: Record<CivicKind, number> = {
  park: 2,
  fire: 12,
  power: 0,
  civic: 20,
};

export const POWER_PLANT_CAPACITY = 1_000;

/**
 * Fire-station service area, in tiles (Chebyshev). Section 1 hard-coded this as a
 * bare `5` in SelectionFx and the Inspector and nothing consumed it; the disaster
 * system makes it real — fires inside coverage are contained faster and spread less.
 */
export const FIRE_STATION = {
  coverageRadius: 5,
} as const;

/** Money per occupied unit per economy tick. */
export const TAX: Record<ZoneKind, number> = {
  residential: 1.15,
  commercial: 1.9,
  industrial: 2.2,
};

export const GROWTH = {
  /** Fraction of the remaining gap closed per city tick. */
  occupancyRate: 0.16,
  /** Occupancy never creeps below this fraction once a building is established. */
  minOccupancyFraction: 0.1,
  /** City ticks a fresh zone waits before it can develop (scaled by demand). */
  developTicksMin: 2,
  developTicksMax: 8,
  /** Requirements for the single upgrade step. */
  upgradeMinAgeTicks: 46,
  upgradeMinOccupancy: 0.82,
  upgradeMinHappiness: 60,
  upgradeMinDemand: 0.25,
} as const;

export const WORKFORCE_FRACTION = 0.5;

export const DEMAND = {
  /** Fraction of the gap toward the target closed per economy tick — keeps bars calm. */
  ease: 0.22,
  min: 0.04,
  max: 1,
} as const;

export const HAPPINESS = {
  base: 66,
  ease: 0.12,
  parkRadius: 4,
  parkBonusPer: 5.5,
  parkBonusMax: 14,
  industrialRadius: 3,
  industrialPenaltyPer: 2.6,
  industrialPenaltyMax: 14,
  powerShortagePenalty: 26,
  unemploymentPenaltyScale: 34,
  jobSurplusBonusMax: 7,
  brokePenalty: 10,
  brokeThreshold: 1_500,
  noRoadPenaltyPer: 0.9,
  noRoadPenaltyMax: 12,
  min: 0,
  max: 100,
} as const;

export const TRAFFIC = {
  minVehicles: 14,
  maxVehicles: 34,
  /** One vehicle per this many road tiles, then clamped, then scaled by population. */
  roadTilesPerVehicle: 7,
  populationPerVehicle: 26,
  /** Tiles per second at 1x speed. */
  speedMin: 1.05,
  speedMax: 1.55,
  /** Sideways offset from tile centre so opposing traffic does not overlap. */
  laneOffset: 0.17,
  scale: 0.2,
} as const;

/**
 * Order in which buildings are served when capacity runs short. Civic services and
 * homes keep the lights on; whatever is left at the end of the list goes dark first.
 */
export const POWER_PRIORITY: StructureKind[] = [
  "power",
  "fire",
  "civic",
  "park",
  "residential",
  "commercial",
  "industrial",
  "road",
];

export function formatMoney(value: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  // Per-tile upkeep is fractions of a dollar; rounding it would just read "$0".
  if (abs > 0 && abs < 10) return `${sign}$${abs.toFixed(2)}`;
  return `${sign}$${Math.round(abs).toLocaleString("en-US")}`;
}

export function formatCompact(value: number): string {
  const n = Math.round(value);
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}k`;
  return n.toLocaleString("en-US");
}
