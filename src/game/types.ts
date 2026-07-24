export type ZoneKind = "residential" | "commercial" | "industrial";
export type ServiceKind = "power" | "fire" | "park";
export type BuildingKind = ZoneKind | "civic" | ServiceKind;

export type ToolId =
  | "select"
  | "road"
  | ZoneKind
  | "power"
  | "fire"
  | "park"
  | "bulldoze";

export interface RoadTile {
  id: string;
  x: number;
  y: number;
  /** Connection bitmask: 1=N(-z) 2=E(+x) 4=S(+z) 8=W(-x) */
  mask: number;
  placedAt: number;
  /** Reserved for Section 2 (disasters). */
  blocked: boolean;
}

export interface ZoneTile {
  id: string;
  kind: ZoneKind;
  x: number;
  y: number;
  /** 0..1 development progress toward a building. */
  progress: number;
  /** Set once this tile is covered by a developed building. */
  buildingId: string | null;
  placedAt: number;
}

export type BuildingStatus = "active";

export type BuildingDisasterStatus =
  | "normal"
  | "threatened"
  | "burning"
  | "damaged"
  | "closed";

export interface Building {
  id: string;
  kind: BuildingKind;
  assetId: string;
  name: string;
  level: number;
  /** Anchor tile (min corner). */
  x: number;
  y: number;
  /** Footprint in tiles. */
  w: number;
  d: number;
  /** Yaw in quarter turns (0..3), applied to the model. */
  rot: number;
  age: number;
  powered: boolean;
  roadAccess: boolean;
  /** Housing capacity (residential). */
  capacity: number;
  /** Current residents (residential). */
  occupancy: number;
  /** Job slots (commercial / industrial). */
  jobs: number;
  jobsFilled: number;
  status: BuildingStatus;
  placedAt: number;
  /** True while the spawn/upgrade animation plays (visual only). */
  animKey: number;
  /** Disaster state (Section 2). */
  disasterStatus: BuildingDisasterStatus;
  /** 0..100 structural damage. */
  damage: number;
  /** Economic output multiplier from damage (1 = full). */
  outputMultiplier: number;
  /** Incident that damaged this building, if any. */
  incidentId?: string;
}

export type Selection =
  | { type: "building"; id: string }
  | { type: "road"; id: string }
  | { type: "zone"; id: string }
  | null;

export interface Demand {
  r: number;
  c: number;
  i: number;
}

export interface Cashflow {
  income: number;
  expenses: number;
}

export type EventType =
  | "BUILDING_PLACED"
  | "BUILDING_DEVELOPED"
  | "BUILDING_UPGRADED"
  | "BUILDING_BULLDOZED"
  | "ROAD_PLACED"
  | "ROAD_BULLDOZED"
  | "ECONOMY_TICK"
  | "POPULATION_CHANGED"
  | "POWER_SHORTAGE"
  | "POWER_RESTORED"
  | "CITY_SNAPSHOT";

export interface GameEvent {
  type: EventType;
  at: number;
  message?: string;
}

export interface Toast {
  id: number;
  kind: "info" | "warn" | "error" | "success";
  text: string;
}

export interface Fx {
  id: number;
  kind: "cost" | "puff" | "upgrade";
  pos: [number, number, number];
  text?: string;
}

export interface CameraFocus {
  target: [number, number];
  zoom: number;
  token: number;
}
