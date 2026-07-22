export const MAP_SIZE = 24;
export const WATER_START = 20;

export type Tool =
  | "select"
  | "road"
  | "residential"
  | "commercial"
  | "industrial"
  | "power"
  | "fire"
  | "park"
  | "bulldoze";

export type ZoneCategory = "residential" | "commercial" | "industrial";
export type BuildingKind = ZoneCategory | "power" | "fire" | "park" | "cityHall";
export type SimSpeed = 0 | 1 | 2 | 4;
export type TimeMode = "auto" | "day" | "night";

export type GridPosition = { x: number; z: number };
export type Footprint = readonly [number, number];

export type RoadEntity = GridPosition & {
  id: string;
  connections: number;
  traffic: number;
  blocked: boolean;
  condition: number;
};

export type BuildingEntity = GridPosition & {
  id: string;
  kind: BuildingKind;
  name: string;
  assetId: string;
  footprint: Footprint;
  rotation: number;
  level: 1 | 2;
  roadAccess: boolean;
  powered: boolean;
  operational: boolean;
  occupancy: number;
  capacity: number;
  jobs: number;
  jobsFilled: number;
  powerUse: number;
  age: number;
  constructionCost: number;
  condition: number;
};

export type ZoneEntity = GridPosition & {
  id: string;
  category: ZoneCategory;
  progress: number;
  roadAccess: boolean;
  powered: boolean;
  assetId: string;
  rotation: number;
};

export type Selection = { kind: "road" | "building" | "zone"; id: string } | null;

export type CityEventType =
  | "BUILDING_PLACED"
  | "BUILDING_DEVELOPED"
  | "BUILDING_UPGRADED"
  | "BUILDING_BULLDOZED"
  | "ROAD_PLACED"
  | "ECONOMY_TICK"
  | "POPULATION_CHANGED"
  | "POWER_SHORTAGE"
  | "CITY_SNAPSHOT";

export type CityEvent = {
  id: number;
  type: CityEventType;
  entityId?: string;
  value?: number;
};

export type Feedback = GridPosition & {
  id: number;
  text: string;
  tone: "good" | "bad" | "neutral";
};

export type Demand = { residential: number; commercial: number; industrial: number };

export const gridKey = (x: number, z: number) => `${x}:${z}`;

export const toWorld = (x: number, z: number): [number, number, number] => [
  x - MAP_SIZE / 2 + 0.5,
  0,
  z - MAP_SIZE / 2 + 0.5,
];

