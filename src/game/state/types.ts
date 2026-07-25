import type { CivicKind, SpeedId, StructureKind, ZoneKind } from "../config/balance";

export type { CivicKind, SpeedId, StructureKind, ZoneKind };

export type BuildStatus =
  | "zoned"
  | "construction"
  | "operational"
  | "unpowered"
  | "abandoned";

export type Vec2 = { x: number; z: number };

export type Building = {
  id: string;
  kind: Exclude<StructureKind, "road">;
  origin: Vec2;
  footprint: [number, number];
  /** Radians. Developed buildings turn to face their access road. */
  rotationY: number;
  /** null while the lot is still an undeveloped zone. */
  assetId: string | null;
  /** Stable per-tile seed driving deterministic prop composition and variation. */
  variantSeed: number;
  level: 1 | 2;
  status: BuildStatus;
  roadAccess: boolean;
  powered: boolean;
  capacity: number;
  occupancy: number;
  /** City ticks since the building finished. */
  ageTicks: number;
  /** City ticks remaining before an undeveloped zone can build. */
  developTicks: number;
  /** Always 1 in Section 1. Reserved so damage can be applied later. */
  integrity: number;
  /** Wall-clock ms when placed — drives the rise-in animation. */
  builtAt: number;
};

export type RoadTile = {
  id: string;
  x: number;
  z: number;
  /** N=1 E=2 S=4 W=8 connection bitmask against neighbouring road tiles. */
  mask: number;
  /** Smoothed 0-1, from vehicles that crossed this tile. */
  traffic: number;
  /** Always false in Section 1. Reserved for later road blocking. */
  blocked: boolean;
  builtAt: number;
};

export type Economy = {
  funds: number;
  lastIncome: number;
  lastExpenses: number;
  /** Per economy tick. */
  net: number;
  incomeByKind: Record<ZoneKind, number>;
  expensesByKind: Record<CivicKind | "road", number>;
};

export type Demand = Record<ZoneKind, number>;

export type CityStats = {
  population: number;
  housing: number;
  jobs: number;
  jobsFilled: number;
  workforce: number;
  unemployment: number;
  happiness: number;
  powerCapacity: number;
  powerUsage: number;
  buildings: number;
  roads: number;
  parks: number;
};

export type Alert = {
  id: string;
  level: "info" | "warn" | "critical";
  title: string;
  detail: string;
  at: number;
};

export type HappinessReason = {
  text: string;
  delta: number;
};

export type Selection =
  | { type: "building"; id: string }
  | { type: "road"; id: string }
  | null;

export type Toast = {
  id: number;
  text: string;
  tone: "cost" | "gain" | "error";
  /** Screen-space anchor captured at spawn time. */
  x: number;
  y: number;
  at: number;
};

export type TimeState = {
  /** In-game hours, 0-24. */
  hour: number;
  day: number;
  speed: SpeedId;
  /** Accumulated city ticks since the city was founded. */
  ticks: number;
};

