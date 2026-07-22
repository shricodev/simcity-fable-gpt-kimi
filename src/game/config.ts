import type { BuildingKind, Footprint, Tool, ZoneCategory } from "./types";

export const BRAND = "Meridian Bay";

export const TOOL_COSTS: Record<Tool, number> = {
  select: 0,
  road: 100,
  residential: 500,
  commercial: 750,
  industrial: 900,
  power: 4500,
  fire: 2500,
  park: 350,
  bulldoze: 50,
};

export const TOOL_FOOTPRINTS: Partial<Record<Tool, Footprint>> = {
  road: [1, 1],
  residential: [1, 1],
  commercial: [1, 1],
  industrial: [1, 1],
  power: [2, 2],
  fire: [2, 2],
  park: [2, 2],
};

export const BALANCE = {
  startingFunds: 30000,
  economyTick: 3,
  developmentSeconds: 4,
  upgradeAge: 45,
  powerCapacity: 180,
  maintenance: { road: 0.6, power: 60, fire: 20, park: 8 },
  tax: {
    residential: 0.35,
    commercial: 0.8,
    industrial: 0.6,
  },
  level1: {
    residential: { capacity: 12, jobs: 0, power: 2 },
    commercial: { capacity: 0, jobs: 10, power: 4 },
    industrial: { capacity: 0, jobs: 18, power: 7 },
  },
  level2: {
    residential: { capacity: 28, jobs: 0, power: 4 },
    commercial: { capacity: 0, jobs: 24, power: 7 },
  },
} as const;

export const BUILDING_NAMES: Record<BuildingKind, string[]> = {
  residential: ["Harborview Homes", "Juniper House", "Canal Row", "Maple Court"],
  commercial: ["Market House", "Bluebird Shops", "Meridian Offices", "Bay Exchange"],
  industrial: ["Foundry Works", "Northline Depot", "Atlas Fabrication", "Cargo House"],
  power: ["Meridian Energy Works"],
  fire: ["Station No. 4"],
  park: ["Juniper Commons", "Waterside Green"],
  cityHall: ["Meridian City Hall"],
};

export const ASSET_VARIANTS: Record<ZoneCategory, { level1: string[]; level2: string[] }> = {
  residential: {
    level1: Array.from({ length: 11 }, (_, index) => `residential-house-${String(index + 1).padStart(2, "0")}`),
    level2: ["residential-house-07", "residential-house-08", "residential-house-09", "residential-house-10"],
  },
  commercial: {
    level1: ["commercial-shop-01", "commercial-corner-shop-01", "commercial-shop-02"],
    level2: ["commercial-office-01", "commercial-tower-01"],
  },
  industrial: {
    level1: ["industrial-factory-01", "industrial-utility-01"],
    level2: ["industrial-factory-01"],
  },
};

export const toolToKind = (tool: Tool): BuildingKind | null => {
  if (tool === "power" || tool === "fire" || tool === "park") return tool;
  return null;
};

