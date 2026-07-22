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
export type DisasterType = "rain" | "fire";
export type IncidentStatus = "detected" | "active" | "escalating" | "responding" | "contained" | "recovering" | "resolved";
export type IncidentSeverity = "low" | "moderate" | "high" | "critical";
export type BuildingDisasterStatus = "normal" | "unpowered" | "threatened" | "burning" | "damaged" | "closed";
export type ExternalReportStatus = "pending" | "sending" | "sent" | "failed" | "skipped";
export type IncidentEventType =
  | "INCIDENT_STARTED"
  | "INCIDENT_STATUS_CHANGED"
  | "ROAD_BLOCKED"
  | "POWER_DISRUPTED"
  | "BUILDING_DAMAGED"
  | "RESPONSE_DISPATCHED"
  | "FIRE_SPREAD"
  | "INCIDENT_CONTAINED"
  | "INCIDENT_RESOLVED";

export type GridPosition = { x: number; z: number };
export type Footprint = readonly [number, number];

export type RoadEntity = GridPosition & {
  id: string;
  connections: number;
  traffic: number;
  blocked: boolean;
  condition: number;
  blockedByIncidentId?: string;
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
  disasterStatus: BuildingDisasterStatus;
  damage: number;
  incidentId?: string;
  outputMultiplier: number;
  temporarilyUninhabitable: boolean;
  recoveryProgress: number;
};

export type IncidentTimelineEvent = {
  id: string;
  type: IncidentEventType;
  message: string;
  timestamp: number;
  externalReportStatus: ExternalReportStatus;
  reportingError?: string;
};

export type EmergencyResponse = {
  stationId: string;
  stationName: string;
  route: GridPosition[];
  progress: number;
  status: "dispatched" | "enroute" | "onscene" | "returning" | "complete";
  coverage: boolean;
  responseTimeSeconds?: number;
};

export type CityIncident = {
  id: string;
  type: DisasterType;
  status: IncidentStatus;
  phase: string;
  severity: IncidentSeverity;
  peakSeverity: IncidentSeverity;
  startedAt: number;
  elapsed: number;
  resolvedAt?: number;
  targetBuildingId?: string;
  targetName?: string;
  targetPosition?: GridPosition;
  affectedBuildingIds: string[];
  damagedBuildingIds: string[];
  blockedRoadIds: string[];
  peakBlockedRoadCount: number;
  peakAffectedBuildingCount: number;
  peakPowerCapacityLoss: number;
  populationAffected: number;
  economicLoss: number;
  happinessAtStart: number;
  happinessDelta: number;
  responseDispatchedAt?: number;
  containedAt?: number;
  response?: EmergencyResponse;
  slackRootMessageTs?: string;
  slackPermalink?: string;
  slackStatus: ExternalReportStatus;
  sheetStatus: ExternalReportStatus;
  sheetLogged: boolean;
  reportingError?: string;
  timeline: IncidentTimelineEvent[];
  sentExternalEventIds: string[];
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
