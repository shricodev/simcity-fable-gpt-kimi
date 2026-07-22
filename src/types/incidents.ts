/**
 * Incident domain model shared by the game client and the server reporting
 * layer. Keep this file free of three.js / zustand imports.
 */

export type IncidentType = "rain" | "fire";

export type IncidentStatus =
  | "detected"
  | "active"
  | "escalating"
  | "responding"
  | "contained"
  | "recovering"
  | "resolved";

export type IncidentSeverity = "low" | "moderate" | "high" | "critical";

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

export type ExternalReportStatus = "pending" | "sending" | "sent" | "failed" | "skipped";

export interface IncidentTimelineEvent {
  /** Stable id: `${incidentId}:${seq}:${type}` — used for external dedupe. */
  id: string;
  type: IncidentEventType;
  message: string;
  simTime: number;
  wallTime: number;
  /** Whether this event should be reported to Slack (set once at creation). */
  external: boolean;
  externalReportStatus: ExternalReportStatus;
}

export interface CityIncident {
  id: string;
  type: IncidentType;
  status: IncidentStatus;
  severity: IncidentSeverity;

  startedAtWall: number;
  resolvedAtWall?: number;
  startedAtSim: number;
  /** Sim-seconds since start; synced coarsely for the UI. */
  elapsedSim: number;

  targetBuildingId?: string;
  targetName?: string;

  affectedBuildingIds: string[];
  damagedBuildingIds: string[];
  blockedRoadIdx: number[];

  peakBlockedRoads: number;
  peakAffectedBuildings: number;
  peakPowerLoss: number;

  populationAffected: number;
  economicLoss: number;
  happinessStart: number;
  happinessMin: number;

  responseDispatched: boolean;
  responseTimeSec?: number;
  containedAtSim?: number;
  spreadCount: number;

  slackRootMessageTs?: string;
  slackPermalink?: string;
  sheetLogged: boolean;

  timeline: IncidentTimelineEvent[];
}

/** Happiness delta measured from real state (min during − at start). */
export function happinessDelta(i: CityIncident): number {
  return Math.round(i.happinessMin - i.happinessStart);
}

// ---------------------------------------------------------------------------
// Reporting API contract (client -> POST /api/incidents/report)
// ---------------------------------------------------------------------------

/** Flat snapshot of incident metrics sent to the server. No ids of external systems. */
export interface IncidentSnapshot {
  id: string;
  type: IncidentType;
  status: IncidentStatus;
  severity: IncidentSeverity;
  cityName: string;
  seed: number;
  startedAtWall: number;
  resolvedAtWall?: number;
  durationSimSec: number;
  targetName?: string;
  affectedBuildings: number;
  damagedBuildings: number;
  peakBlockedRoads: number;
  peakPowerLoss: number;
  populationAffected: number;
  economicLoss: number;
  happinessDelta: number;
  responseDispatched: boolean;
  responseTimeSec?: number;
  spreadCount: number;
}

export interface IncidentReportRequest {
  incident: IncidentSnapshot;
  events: { id: string; type: IncidentEventType; message: string; wallTime: number }[];
  /** Root Slack ts already known by the client (helps after server restarts). */
  slackRootMessageTs?: string;
}

export interface IncidentReportEventResult {
  eventId: string;
  ok: boolean;
  skipped?: boolean;
  error?: string;
}

export interface IncidentReportResponse {
  ok: boolean;
  incidentId: string;
  results: IncidentReportEventResult[];
  slackRootMessageTs?: string;
  slackPermalink?: string;
  sheetLogged?: boolean;
  sheetDuplicatePrevented?: boolean;
  sheetError?: string;
}

// ---------------------------------------------------------------------------
// Integration health (GET /api/integrations/health)
// ---------------------------------------------------------------------------

export interface IntegrationHealth {
  configured: boolean;
  missingEnv: string[];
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
}
