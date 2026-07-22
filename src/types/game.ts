export type ZoneType = "residential" | "commercial" | "industrial";
export type BuildingKind = ZoneType | "park" | "power" | "fire" | "civic";
export type TileKind = "grass" | "water" | "road";

export enum Tool {
  Select = "select",
  Road = "road",
  ZoneResidential = "zone-r",
  ZoneCommercial = "zone-c",
  ZoneIndustrial = "zone-i",
  PowerPlant = "power",
  FireStation = "fire",
  Park = "park",
  Bulldoze = "bulldoze",
}

export interface Tile {
  x: number;
  z: number;
  kind: TileKind;
  zone: ZoneType | null;
  buildingId: string | null;
  roadMask: number;
  /** Reserved for Section 2 (blocked roads, fire damage). */
  blocked: boolean;
  /** Sim-seconds until a zoned lot develops. -1 = inactive. */
  devTimer: number;
  /** Roundabout flag for the starter hub tile. */
  roundabout?: boolean;
}

export interface Building {
  id: string;
  kind: BuildingKind;
  assetId: string;
  x: number;
  z: number;
  w: number;
  d: number;
  rotY: number;
  level: 1 | 2 | 3;
  powered: boolean;
  hasRoadAccess: boolean;
  capacity: number;
  occupancy: number;
  /** Sim-seconds timestamp of construction (drives rise animation + upgrade age). */
  builtAt: number;
  variantSeed: number;
  /** Disaster state (Section 2). */
  status: BuildingStatus;
  /** Fire damage 0..1 — persists after an incident until repaired. */
  damage: number;
}

export type BuildingStatus = "ok" | "burning" | "damaged";

export interface HappinessFactor {
  label: string;
  delta: number;
}

export interface GameStats {
  population: number;
  jobs: number;
  jobCapacity: number;
  happiness: number;
  happinessFactors: HappinessFactor[];
  demand: { r: number; c: number; i: number };
  power: { capacity: number; usage: number };
  income: number;
  expenses: number;
  netIncome: number;
}

export interface Alert {
  id: number;
  kind: "warn" | "info";
  text: string;
}

export interface GameState extends GameStats {
  seed: number;
  tiles: Tile[];
  buildings: Record<string, Building>;
  /** Trees etc. that live on grass tiles; keyed by tile index. */
  trees: Record<number, { assetId: string; scale: number; rotY: number; offX: number; offZ: number }>;
  roadVersion: number;
  propVersion: number;
  cash: number;
  speed: 0 | 1 | 2 | 3;
  /** Coarse time-of-day (hours 0-24) synced a few times per second for the HUD. */
  timeOfDay: number;
  day: number;
  autoDayNight: boolean;
  tool: Tool;
  selectedId: string | null;
  selectedRoad: number | null;
  alerts: Alert[];
  simTime: number;
  started: boolean;
}
