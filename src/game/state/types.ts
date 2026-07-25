import type { CivicKind, SpeedId, StructureKind, ZoneKind } from "../config/balance";

export type { CivicKind, SpeedId, StructureKind, ZoneKind };

export type BuildStatus =
  | "zoned"
  | "construction"
  | "operational"
  | "unpowered"
  | "abandoned"
  // ── Disaster states ──────────────────────────────────────────────────────
  /** Inside a fire's spread radius but not alight. */
  | "threatened"
  /** Actively on fire. */
  | "burning"
  /** Survived an incident but is operating below capacity while it repairs. */
  | "damaged"
  /** Too badly damaged to operate at all until repairs finish. */
  | "closed";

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
  /**
   * Structural condition, 1 = pristine. Damage is `1 - integrity`. This is
   * temporary incident state: the permanent definition (assetId, origin,
   * footprint, variantSeed) is never touched, so recovery is a plain reset.
   */
  integrity: number;
  /** Scales tax income and job capacity. 1 normally, 0 while burning or closed. */
  outputMultiplier: number;
  /** Set while this building is caught up in an incident. */
  incidentId?: string;
  /** Residents have been displaced; occupancy cannot grow until it clears. */
  temporarilyUninhabitable: boolean;
  /** Simulation seconds of repair work remaining after an incident. */
  repairSecondsLeft: number;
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
  /**
   * Excluded from routing and from road-access checks while true.
   * `findPath` and `hasRoadAccess` already honour this.
   */
  blocked: boolean;
  /** Why it is closed — drives the marker rendering and the inspector copy. */
  blockedReason?: "flood" | "incident";
  /** The incident that closed it, so recovery can reopen exactly its own tiles. */
  blockedByIncidentId?: string;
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

// ── Disaster / incident domain ─────────────────────────────────────────────

export type DisasterType = "rain" | "fire";

export type IncidentStatus =
  | "detected"
  | "active"
  | "escalating"
  | "responding"
  | "contained"
  | "recovering"
  | "resolved";

export type IncidentSeverity = "low" | "moderate" | "high" | "critical";

/** Whether an update has actually reached Slack/Sheets. Never optimistic. */
export type ExternalReportStatus =
  | "pending"
  | "sending"
  | "sent"
  | "failed"
  | "skipped";

export type IncidentTimelineEvent = {
  id: string;
  /** Matches ReportableEventType for reportable rows; free-form otherwise. */
  type: string;
  message: string;
  timestamp: number;
  /** Only reportable events carry a real status; the rest are "skipped". */
  externalReportStatus: ExternalReportStatus;
  error?: string;
};

export type ResponderState = {
  /** Fire station the unit came from. */
  stationId: string;
  /** Road tiles from the station to the incident. */
  path: Vec2[];
  /** Index of the leg currently being travelled. */
  leg: number;
  /** 0-1 progress along the current leg. */
  t: number;
  arrived: boolean;
  /** True once the incident is over and the unit is heading home. */
  returning: boolean;
  done: boolean;
};

export type CityIncident = {
  id: string;
  type: DisasterType;
  status: IncidentStatus;
  severity: IncidentSeverity;

  /** Index into the phase table, and seconds elapsed inside that phase. */
  phase: number;
  phaseElapsed: number;
  /** Total simulation seconds since ignition. */
  elapsed: number;
  /** Extra escalation seconds when a fire is outside fire-station coverage. */
  extraSeconds: number;

  startedAt: number;
  resolvedAt?: number;

  targetBuildingId?: string;
  targetName?: string;
  targetPosition?: { x: number; z: number };

  affectedBuildingIds: string[];
  damagedBuildingIds: string[];
  blockedRoadIds: string[];

  peakBlockedRoadCount: number;
  peakAffectedBuildingCount: number;
  peakPowerCapacityLoss: number;

  populationAffected: number;
  economicLoss: number;
  happinessDelta: number;

  /** Baseline captured at ignition so lost income is measured, not invented. */
  baselineIncome: number;
  baselineHappiness: number;

  responseDispatchedAt?: number;
  containedAt?: number;
  /** Whether the target sits inside a working fire station's coverage. */
  withinCoverage: boolean;
  responder?: ResponderState;

  /** 0-1, drives rain particle density and storm mood. */
  intensity: number;

  slackRootMessageTs?: string;
  slackPermalink?: string;
  sheetLogged: boolean;
  reportingError?: string;

  timeline: IncidentTimelineEvent[];
  /** Stable ids of every external event already accepted — the dedupe key. */
  sentExternalEventIds: string[];
};

export type IntegrationHealth = {
  configured: boolean;
  checkedAt?: number;
  slack: {
    configured: boolean;
    connected: boolean;
    channelAccessible: boolean;
    error?: string;
  };
  googleSheets: {
    configured: boolean;
    connected: boolean;
    spreadsheetAccessible: boolean;
    sheetAvailable: boolean;
    error?: string;
  };
};

