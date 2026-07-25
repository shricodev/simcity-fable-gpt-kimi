import { z } from "zod";

/**
 * The contract between the browser and the server.
 *
 * The client may describe *what happened in the game*. It may not choose a Composio
 * tool, a Slack channel, a spreadsheet, a connected account or a message body — the
 * server owns all of that. Every string is length-capped so a malformed or hostile
 * payload cannot be used to push arbitrary content into Slack.
 */

export const REPORTABLE_EVENT_TYPES = [
  "INCIDENT_STARTED",
  "INCIDENT_STATUS_CHANGED",
  "ROAD_BLOCKED",
  "POWER_DISRUPTED",
  "BUILDING_DAMAGED",
  "RESPONSE_DISPATCHED",
  "FIRE_SPREAD",
  "INCIDENT_CONTAINED",
  "INCIDENT_RESOLVED",
] as const;

const shortText = z.string().trim().min(1).max(120);
const longText = z.string().trim().max(500);
const count = z.number().finite().min(0).max(100_000);

export const incidentPayloadSchema = z.object({
  id: z
    .string()
    .trim()
    .min(4)
    .max(64)
    // Matches the ids the game mints: RAIN-<ms>-<hex> / FIRE-<ms>-<hex>.
    .regex(/^[A-Z]+-\d+-[A-Z0-9]+$/, "Malformed incident id"),
  type: z.enum(["rain", "fire"]),
  status: shortText,
  severity: shortText,
  typeLabel: shortText,
  severityLabel: shortText,
  cityName: shortText,
  startedAt: z.string().datetime(),
  resolvedAt: z.string().datetime().optional(),
  targetName: shortText.optional(),
  targetPosition: shortText.optional(),
  affectedBuildings: count,
  damagedBuildings: count,
  blockedRoads: count,
  powerCapacityLost: count,
  populationAffected: count,
  economicLoss: z.number().finite().min(0).max(100_000_000),
  happinessDelta: z.number().finite().min(-100).max(100),
  responseTimeSeconds: count.optional(),
  durationSeconds: count.optional(),
  slackPermalink: z.string().url().max(500).optional(),
});

export type IncidentPayload = z.infer<typeof incidentPayloadSchema>;

export const reportRequestSchema = z.object({
  /** Stable, so the same transition can never be reported twice. */
  eventId: z.string().trim().min(4).max(160),
  eventType: z.enum(REPORTABLE_EVENT_TYPES),
  message: longText,
  /** Present once the root exists, so updates land in the right thread. */
  slackRootMessageTs: z.string().trim().max(64).optional(),
  incident: incidentPayloadSchema,
});

export type ReportRequest = z.infer<typeof reportRequestSchema>;

export type ReportResponse = {
  ok: boolean;
  eventId: string;
  incidentId: string;
  error?: string;
  slack?: {
    ok: boolean;
    messageTs?: string;
    permalink?: string;
    error?: string;
  };
  googleSheets?: {
    ok: boolean;
    appended?: boolean;
    duplicatePrevented?: boolean;
    error?: string;
  };
};
