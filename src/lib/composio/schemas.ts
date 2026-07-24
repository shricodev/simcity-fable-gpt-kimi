/** Shared request/response types for the incident reporting API. */

export const REPORT_EVENT_TYPES = [
  "INCIDENT_STARTED",
  "RAIN_PEAK",
  "ROAD_BLOCKED",
  "POWER_DISRUPTED",
  "BUILDING_DAMAGED",
  "RESPONSE_DISPATCHED",
  "FIRE_SPREAD",
  "INCIDENT_CONTAINED",
  "RECOVERY_STARTED",
  "INCIDENT_RESOLVED",
] as const;

export type ReportEventType = (typeof REPORT_EVENT_TYPES)[number];

export interface IncidentSnapshot {
  id: string;
  type: "rain" | "fire";
  status: string;
  severity: string;
  cityName: string;
  startedAt: string;
  resolvedAt?: string;
  targetName?: string;
  affectedBuildings: number;
  damagedBuildings: number;
  blockedRoads: number;
  powerCapacityLost: number;
  populationAffected: number;
  economicLoss: number;
  happinessDelta: number;
  responseTimeSeconds?: number;
  containedAfterSeconds?: number;
  durationSeconds?: number;
}

export interface IncidentReportRequest {
  eventId: string;
  eventType: ReportEventType;
  message: string;
  incident: IncidentSnapshot;
  slackRootMessageTs?: string;
  slackPermalink?: string;
}

export interface IncidentReportResponse {
  ok: boolean;
  eventId: string;
  incidentId: string;
  slack?: {
    ok: boolean;
    messageTs?: string;
    permalink?: string;
    skipped?: boolean;
    error?: string;
  };
  googleSheets?: {
    ok: boolean;
    appended?: boolean;
    duplicatePrevented?: boolean;
    error?: string;
  };
  error?: string;
}

const MAX_LEN = 220;

function clampStr(v: unknown, max = MAX_LEN): string | undefined {
  if (typeof v !== "string") return undefined;
  return v.slice(0, max);
}

function clampNum(v: unknown, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.min(max, Math.max(min, n));
}

/** Validate + sanitize an incoming report request. Returns null when invalid. */
export function parseReportRequest(body: unknown): IncidentReportRequest | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  const eventId = clampStr(b.eventId, 180);
  const eventType = clampStr(b.eventType, 40) as ReportEventType | undefined;
  const message = clampStr(b.message, 280);
  if (!eventId || !eventType || !message) return null;
  if (!REPORT_EVENT_TYPES.includes(eventType)) return null;

  const inc = b.incident as Record<string, unknown> | undefined;
  if (!inc || typeof inc !== "object") return null;
  const id = clampStr(inc.id, 80);
  const type = clampStr(inc.type, 10);
  if (!id || (type !== "rain" && type !== "fire")) return null;

  const snapshot: IncidentSnapshot = {
    id,
    type,
    status: clampStr(inc.status, 20) ?? "active",
    severity: clampStr(inc.severity, 12) ?? "moderate",
    cityName: clampStr(inc.cityName, 60) ?? "Metrovale",
    startedAt: clampStr(inc.startedAt, 40) ?? new Date().toISOString(),
    resolvedAt: clampStr(inc.resolvedAt, 40),
    targetName: clampStr(inc.targetName, 80),
    affectedBuildings: clampNum(inc.affectedBuildings, 0, 100000),
    damagedBuildings: clampNum(inc.damagedBuildings, 0, 100000),
    blockedRoads: clampNum(inc.blockedRoads, 0, 100000),
    powerCapacityLost: clampNum(inc.powerCapacityLost, 0, 100000),
    populationAffected: clampNum(inc.populationAffected, 0, 1000000),
    economicLoss: clampNum(inc.economicLoss, 0, 100000000),
    happinessDelta: clampNum(inc.happinessDelta, -100, 100),
    responseTimeSeconds:
      inc.responseTimeSeconds === undefined
        ? undefined
        : clampNum(inc.responseTimeSeconds, 0, 100000),
    containedAfterSeconds:
      inc.containedAfterSeconds === undefined
        ? undefined
        : clampNum(inc.containedAfterSeconds, 0, 100000),
    durationSeconds:
      inc.durationSeconds === undefined
        ? undefined
        : clampNum(inc.durationSeconds, 0, 1000000),
  };

  return {
    eventId,
    eventType,
    message,
    incident: snapshot,
    slackRootMessageTs: clampStr(b.slackRootMessageTs, 60),
    slackPermalink: clampStr(b.slackPermalink, 300),
  };
}
