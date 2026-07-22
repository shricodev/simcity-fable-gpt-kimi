import { z } from "zod";

export const incidentEventTypes = ["INCIDENT_STARTED", "INCIDENT_STATUS_CHANGED", "ROAD_BLOCKED", "POWER_DISRUPTED", "BUILDING_DAMAGED", "RESPONSE_DISPATCHED", "FIRE_SPREAD", "INCIDENT_CONTAINED", "INCIDENT_RESOLVED"] as const;

export const IncidentReportSchema = z.object({
  eventId: z.string().min(8).max(180).regex(/^[A-Z0-9:,._-]+$/),
  eventType: z.enum(incidentEventTypes),
  slackRootMessageTs: z.string().max(64).optional(),
  incident: z.object({
    id: z.string().min(8).max(80), type: z.enum(["rain", "fire"]), status: z.string().max(32), severity: z.string().max(32),
    cityName: z.string().min(1).max(80), startedAt: z.string().datetime(), resolvedAt: z.string().datetime().optional(),
    targetName: z.string().max(120).optional(), targetPosition: z.string().max(80).optional(),
    affectedBuildings: z.number().int().min(0).max(10000), damagedBuildings: z.number().int().min(0).max(10000), blockedRoads: z.number().int().min(0).max(10000),
    powerCapacityLost: z.number().min(0).max(1_000_000), populationAffected: z.number().int().min(0).max(100_000_000), economicLoss: z.number().min(0).max(1_000_000_000_000),
    happinessDelta: z.number().min(-100).max(100), responseTimeSeconds: z.number().min(0).max(100_000).optional(),
  }).strict(),
}).strict();

export type IncidentReportRequest = z.infer<typeof IncidentReportSchema>;

