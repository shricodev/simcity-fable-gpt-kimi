import type { BuildingKind, Tool } from "@/types/game";

/** Every tunable number in the game lives here. */
export const BALANCE = {
  startCash: 30000,
  bulldozeFee: 25,

  costs: {
    road: 100,
    residential: 500,
    commercial: 750,
    industrial: 900,
    park: 350,
    fire: 2500,
    power: 4500,
  },

  /** Maintenance per economy tick. */
  maintenance: {
    road: 0.75, // per tile
    park: 4,
    fire: 20,
    power: 40,
    civic: 12,
  },

  /** Per-building stats by kind and level. */
  buildings: {
    residential: {
      1: { capacity: 6, powerUse: 1, tax: 2 },
      2: { capacity: 11, powerUse: 2, tax: 4 },
    },
    commercial: {
      1: { capacity: 6, powerUse: 2, tax: 4 },
      2: { capacity: 12, powerUse: 3, tax: 8 },
    },
    industrial: {
      1: { capacity: 12, powerUse: 4, tax: 7 },
      2: { capacity: 20, powerUse: 6, tax: 11 },
    },
  } as Record<string, Record<number, { capacity: number; powerUse: number; tax: number }>>,

  powerUse: { park: 0, power: 0, fire: 2, civic: 3 } as Record<BuildingKind, number>,
  powerPlantCapacity: 240,

  roadAccessRadius: 3,
  devDelay: [2.5, 8] as [number, number],
  devDemandThreshold: 0.15,

  upgrade: {
    minAge: 35, // sim-seconds
    minHappiness: 60,
    minOccupancy: 0.75,
    minDemand: 0.4,
  },

  /** Occupancy drift toward target per economy tick. */
  occupancyDrift: 0.14,
  employmentRate: 0.6, // workers per resident

  happiness: {
    base: 60,
    parkRadius: 4,
    parkBonusMax: 10,
    industryRadius: 2,
    industryPenaltyMax: 8,
    powerShortagePenalty: 15,
    lowFundsPenalty: 6,
    lerp: 0.12,
  },

  fireCoverageRadius: 6,
  parkCoverageRadius: 4,
} as const;

export const TOOL_COSTS: Partial<Record<Tool, number>> = {
  road: BALANCE.costs.road,
  "zone-r": BALANCE.costs.residential,
  "zone-c": BALANCE.costs.commercial,
  "zone-i": BALANCE.costs.industrial,
  power: BALANCE.costs.power,
  fire: BALANCE.costs.fire,
  park: BALANCE.costs.park,
};
