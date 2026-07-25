/**
 * Client-side outbound reporting queue.
 *
 * Nothing here blocks the simulation: events are appended to a queue and drained on
 * a timer, well off the render path. Failures never roll back city state — the
 * incident continues and the timeline entry is marked `failed` with a retry option.
 *
 * Duplicate protection is layered:
 *  1. `inFlight` / `settled` reject the same eventId twice inside this tab.
 *  2. The incident's own `sentExternalEventIds` survives re-renders.
 *  3. The server keeps its own idempotency map and, for Sheets, re-reads the
 *     spreadsheet before appending.
 */

import { DISASTER_LABEL, REPORT_MIN_INTERVAL_MS, SEVERITY_LABEL } from "../config/disasters";
import { CITY_NAME } from "../config/balance";
import type { CityIncident, IncidentTimelineEvent } from "../state/types";

type QueueItem = {
  eventId: string;
  incidentId: string;
  body: unknown;
};

const queue: QueueItem[] = [];
const inFlight = new Set<string>();
const settled = new Set<string>();
let draining = false;
let lastSentAt = 0;

type StatusFn = (
  incidentId: string,
  eventId: string,
  status: "sending" | "sent" | "failed",
  detail?: {
    slackTs?: string;
    permalink?: string;
    sheetLogged?: boolean;
    error?: string;
  },
) => void;

let onStatus: StatusFn | null = null;

/** Wired once from the store so this module stays free of store imports. */
export function setReportStatusSink(fn: StatusFn | null) {
  onStatus = fn;
}

function iso(ms: number | undefined): string | undefined {
  return ms === undefined ? undefined : new Date(ms).toISOString();
}

/** Builds the strict payload the server expects. No secrets, no tool slugs. */
export function buildReportBody(
  incident: CityIncident,
  entry: IncidentTimelineEvent,
): unknown {
  const responseTime =
    incident.responseDispatchedAt !== undefined
      ? Math.round((incident.responseDispatchedAt - incident.startedAt) / 1000)
      : undefined;

  return {
    eventId: entry.id,
    eventType: entry.type,
    message: entry.message.slice(0, 500),
    slackRootMessageTs: incident.slackRootMessageTs,
    incident: {
      id: incident.id,
      type: incident.type,
      status: incident.status,
      severity: incident.severity,
      typeLabel: DISASTER_LABEL[incident.type],
      severityLabel: SEVERITY_LABEL[incident.severity],
      cityName: CITY_NAME,
      startedAt: new Date(incident.startedAt).toISOString(),
      resolvedAt: iso(incident.resolvedAt),
      targetName: incident.targetName,
      targetPosition: incident.targetPosition
        ? `${incident.targetPosition.x}, ${incident.targetPosition.z}`
        : undefined,
      affectedBuildings: incident.peakAffectedBuildingCount,
      damagedBuildings: incident.damagedBuildingIds.length,
      blockedRoads: incident.peakBlockedRoadCount,
      powerCapacityLost: Math.round(incident.peakPowerCapacityLoss),
      populationAffected: Math.round(incident.populationAffected),
      economicLoss: Math.round(incident.economicLoss),
      happinessDelta: incident.happinessDelta,
      responseTimeSeconds: responseTime,
      durationSeconds:
        incident.resolvedAt !== undefined
          ? Math.round((incident.resolvedAt - incident.startedAt) / 1000)
          : Math.round(incident.elapsed),
      slackPermalink: incident.slackPermalink,
    },
  };
}

export function queueIncidentReport(
  incident: CityIncident,
  entry: IncidentTimelineEvent,
) {
  if (entry.externalReportStatus === "skipped") return;
  if (settled.has(entry.id) || inFlight.has(entry.id)) return;
  if (incident.sentExternalEventIds.includes(entry.id)) return;
  if (queue.some((q) => q.eventId === entry.id)) return;

  queue.push({
    eventId: entry.id,
    incidentId: incident.id,
    body: buildReportBody(incident, entry),
  });
  void drain();
}

/** Manual retry from the UI. Clears only the failed marker, never the sent one. */
export function retryIncidentReport(
  incident: CityIncident,
  entry: IncidentTimelineEvent,
) {
  if (incident.sentExternalEventIds.includes(entry.id)) return;
  settled.delete(entry.id);
  queueIncidentReport(incident, entry);
}

async function drain() {
  if (draining) return;
  draining = true;
  try {
    while (queue.length > 0) {
      // Smooth bursts so a 3x-speed incident cannot machine-gun Slack.
      const wait = REPORT_MIN_INTERVAL_MS - (Date.now() - lastSentAt);
      if (wait > 0) await sleep(wait);

      const item = queue.shift();
      if (!item) break;
      if (settled.has(item.eventId) || inFlight.has(item.eventId)) continue;

      inFlight.add(item.eventId);
      onStatus?.(item.incidentId, item.eventId, "sending");
      lastSentAt = Date.now();

      try {
        const res = await fetch("/api/incidents/report", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(item.body),
        });
        const json = (await res.json().catch(() => null)) as ReportResponse | null;

        if (!res.ok || !json || json.ok === false) {
          const error =
            json?.error ??
            json?.slack?.error ??
            json?.googleSheets?.error ??
            `Report failed (${res.status})`;
          onStatus?.(item.incidentId, item.eventId, "failed", {
            error: String(error).slice(0, 240),
            slackTs: json?.slack?.messageTs,
            permalink: json?.slack?.permalink,
          });
        } else {
          settled.add(item.eventId);
          onStatus?.(item.incidentId, item.eventId, "sent", {
            slackTs: json.slack?.messageTs,
            permalink: json.slack?.permalink,
            sheetLogged: json.googleSheets?.appended === true ? true : undefined,
          });
        }
      } catch (err) {
        onStatus?.(item.incidentId, item.eventId, "failed", {
          error: err instanceof Error ? err.message.slice(0, 240) : "Network error",
        });
      } finally {
        inFlight.delete(item.eventId);
      }
    }
  } finally {
    draining = false;
  }
}

type ReportResponse = {
  ok: boolean;
  error?: string;
  slack?: { ok: boolean; messageTs?: string; permalink?: string; error?: string };
  googleSheets?: {
    ok: boolean;
    appended?: boolean;
    duplicatePrevented?: boolean;
    error?: string;
  };
};

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** Called when the city resets so a fresh session starts with a clean slate. */
export function resetReporting() {
  queue.length = 0;
  inFlight.clear();
  settled.clear();
  lastSentAt = 0;
}
