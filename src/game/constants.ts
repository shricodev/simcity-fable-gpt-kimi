export const GAME_NAME = "Metrovale";
export const TAGLINE = "Found a city on the bay.";

export const MAP_SIZE = 24;
export const TILE = 1;

export const DEFAULT_SEED = 7;

// One economy tick every N game-seconds.
export const ECONOMY_TICK_SECONDS = 3;
// A full day-night cycle at 1x speed, in game-seconds.
export const DAY_LENGTH_SECONDS = 160;
// Simulation speeds (multipliers). Index = speed setting.
export const SPEED_MULTIPLIERS = [0, 1, 2.5, 5] as const;

export const BALANCE = {
  startingFunds: 30000,

  costs: {
    road: 100,
    residential: 500,
    commercial: 750,
    industrial: 900,
    park: 350,
    fire: 2500,
    power: 4500,
    bulldoze: 25,
  },

  // Power capacity per plant
  powerPlantCapacity: 90,

  // Per-building simulation values. tax = income per economy tick at full
  // occupancy / jobs. powerUse = capacity units consumed. jobs = job slots.
  residential: {
    1: { capacity: 6, tax: 5, powerUse: 1 },
    2: { capacity: 11, tax: 12, powerUse: 2 },
  },
  commercial: {
    1: { jobs: 8, tax: 9, powerUse: 2 },
    2: { jobs: 20, tax: 18, powerUse: 3 },
  },
  industrial: { jobs: 14, tax: 11, powerUse: 4 },

  upkeep: {
    road: 0.3, // per tile per tick
    park: 2,
    fire: 10,
    power: 18,
    civic: 12,
  },

  // Seconds (game time) for a served zone to develop.
  developSeconds: { residential: 3, commercial: 4.5, industrial: 6 },

  // Upgrade (level 1 -> 2) requirements
  upgrade: {
    minAgeSeconds: 40,
    minOccupancy: 0.88,
    minHappiness: 60,
    minDemand: 35,
  },

  happiness: {
    base: 66,
    powerBonus: 6,
    blackoutPenalty: 18,
    unemploymentPenalty: 26,
    parkBonus: 12, // scaled by share of homes near a park
    fireCoverageBonus: 4,
    industrialPenalty: 9, // scaled by share of homes near industry
    bankruptPenalty: 14,
    min: 25,
    max: 95,
  },

  workerShare: 0.52, // share of population that works
  carBaseCount: 7,
  carPerRoadTiles: 0.09,
  carMax: 30,
} as const;

export const COLORS = {
  residential: "#4ade80",
  commercial: "#60a5fa",
  industrial: "#fbbf24",
  power: "#fde047",
  civic: "#c4b5fd",
  park: "#86efac",
  danger: "#f87171",
  warning: "#fb923c",
  ui: {
    panel: "rgba(15, 20, 28, 0.78)",
    panelBorder: "rgba(255, 255, 255, 0.09)",
    text: "#e8edf5",
    textDim: "#9aa7ba",
    accent: "#7cc4ff",
  },
} as const;
