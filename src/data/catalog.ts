import catalogJson from "../../public/assets/city/catalog.json";

export interface BuildingAsset {
  id: string;
  name: string;
  path: string;
  category: "residential" | "commercial" | "industrial" | "civic";
  level: number;
  footprint: [number, number];
  scale: number;
  rotationY: number;
}
export interface RoadAsset {
  id: string;
  name: string;
  path: string;
  connections: ("north" | "south" | "east" | "west")[];
  scale: number;
  rotationY: number;
}
export interface SimpleAsset {
  id: string;
  name: string;
  path: string;
  scale: number;
  rotationY: number;
}

interface Catalog {
  buildings: BuildingAsset[];
  roads: RoadAsset[];
  vehicles: SimpleAsset[];
  environment: SimpleAsset[];
}

export const catalog = catalogJson as unknown as Catalog;

const byId = new Map<string, BuildingAsset | RoadAsset | SimpleAsset>();
for (const group of [catalog.buildings, catalog.roads, catalog.vehicles, catalog.environment])
  for (const a of group) byId.set(a.id, a);

export function getAsset(id: string) {
  return byId.get(id);
}
export function assetPath(id: string) {
  return byId.get(id)?.path ?? "";
}

export const ALL_MODEL_PATHS = [...byId.values()].map((a) => a.path);

const is1x1 = (a: BuildingAsset) => a.footprint[0] === 1 && a.footprint[1] === 1;

/** Pools used for zone development + upgrades (1x1 lots only). */
export const ZONE_POOLS = {
  residential: {
    1: catalog.buildings
      .filter((a) => a.category === "residential" && is1x1(a))
      .filter((a) => !["residential-house-07", "residential-house-08", "residential-house-09", "residential-house-10"].includes(a.id))
      .map((a) => a.id),
    2: ["residential-house-07", "residential-house-08", "residential-house-09", "residential-house-10"],
  },
  commercial: {
    1: ["commercial-shop-01", "commercial-corner-shop-01", "commercial-shop-02"],
    2: ["commercial-office-01", "commercial-tower-01"],
  },
  industrial: {
    1: ["industrial-utility-01", "industrial-factory-01"],
    2: ["industrial-utility-01", "industrial-factory-01"],
  },
} as const;

/** Role mappings for tools with no dedicated model in the pack. */
export const POWER_PLANT_ASSET = "industrial-factory-01";
export const FIRE_STATION_ASSET = "civic-tower-01";
export const CITY_HALL_ASSET = "civic-city-hall-01";
export const HOSPITAL_ASSET = "civic-hospital-01";
export const WAREHOUSE_ASSET = "industrial-warehouse-01";
export const WAREHOUSE2_ASSET = "industrial-warehouse-02";

export const VEHICLE_IDS = catalog.vehicles.map((a) => a.id);
export const TREE_IDS = ["tree-large-01", "tree-small-01"];
