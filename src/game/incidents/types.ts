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

export type ReportableEventType =
  | "INCIDENT_STARTED"
  | "RAIN_PEAK"
  | "ROAD_BLOCKED"
  | "POWER_DISRUPTED"
  | "BUILDING_DAMAGED"
  | "RESPONSE_DISPATCHED"
  | "FIRE_SPREAD"
  | "INCIDENT_CONTAINED"
  | "RECOVERY_STARTED"
  | "INCIDENT_RESOLVED";

export type ExternalReportStatus =
  | "pending"
  | "sending"
  | "sent"
  | "failed"
  | "skipped";

export interface IncidentTimelineEvent {
  id: string;
  type: ReportableEventType | "INFO";
  message: string;
  timestamp: number;
  externalReportStatus: ExternalReportStatus;
  error?: string;
}

export type ResponseVehicleStatus = "enroute" | "onsite" | "returning" | "done";

export interface ResponseVehicle {
  path: string[]; // road tile keys
  progress: number; // tiles traveled along path
  status: ResponseVehicleStatus;
  stationId: string;
}

export interface CityIncident {
  id: string;
  type: DisasterType;
  status: IncidentStatus;
  severity: IncidentSeverity;

  startedAt: number; // wall clock ms
  startedGameTime: number; // sim seconds
  resolvedAt?: number;

  targetBuildingId?: string;
  targetName?: string;
  targetPosition?: [number, number]; // world x,z

  affectedBuildingIds: string[];
  damagedBuildingIds: string[];
  blockedRoadIds: string[];

  peakBlockedRoadCount: number;
  peakAffectedBuildingCount: number;
  peakPowerCapacityLoss: number;

  populationAffected: number;
  economicLoss: number;
  happinessAtStart: number;
  happinessMin: number;

  responseDispatchedAt?: number; // sim seconds since start
  responseArrivedAt?: number;
  containedAt?: number;
  responseVehicle?: ResponseVehicle;
  responseStationName?: string;
  suppressProgress?: number;
  lastDispatchTry?: number;
  eventSerial?: number;

  slackRootMessageTs?: string;
  slackPermalink?: string;

  sheetLogged: boolean;
  reportingError?: string;

  timeline: IncidentTimelineEvent[];
  sentExternalEventIds: string[];
}

/** Runtime modifiers the incident applies to the city simulation. */
export interface IncidentMods {
  trafficFactor: number; // 1 = normal
  powerCapFactor: number; // 1 = normal
  incomeFactor: number; // 1 = normal
  happinessPenalty: number; // subtracted from happiness target
  stormFactor: number; // 0..1 visual storm intensity target
}

export const NEUTRAL_MODS: IncidentMods = {
  trafficFactor: 1,
  powerCapFactor: 1,
  incomeFactor: 1,
  happinessPenalty: 0,
  stormFactor: 0,
};
