/**
 * Client-side external reporting queue.
 *
 * Subscribes to INCIDENT_EVENT, batches nothing into the simulation path, and
 * posts one event at a time to /api/incidents/report on a WALL-CLOCK cadence,
 * so 3x sim speed can never spam Slack. Statuses shown in the UI only reflect
 * real server responses. Failed events wait for a manual retry — no blind
 * auto-retries that could duplicate Slack messages or sheet rows.
 */
import { CITY_NAME } from "@/config/constants";
import { DISASTER } from "@/config/disasters";
import { gameEvents } from "@/lib/events";
import { useGameStore } from "@/store/gameStore";
import { useIncidentStore } from "@/store/incidentStore";
import { happinessDelta } from "@/types/incidents";
import type {
  CityIncident,
  IncidentEventType,
  IncidentReportRequest,
  IncidentReportResponse,
  IncidentSnapshot,
  IncidentTimelineEvent,
} from "@/types/incidents";

interface QueueItem {
  incidentId: string;
  event: { id: string; type: IncidentEventType; message: string; wallTime: number };
  snapshot: IncidentSnapshot;
}

const MANDATORY = new Set<IncidentEventType>([
  "INCIDENT_STARTED",
  "RESPONSE_DISPATCHED",
  "INCIDENT_CONTAINED",
  "INCIDENT_RESOLVED",
]);

let initialized = false;
let timer: ReturnType<typeof setInterval> | null = null;
const queue: QueueItem[] = [];
const failed: QueueItem[] = [];
let inFlight = false;
let lastSendAt = 0;
const sentIds = new Set<string>();
const sentCount = new Map<string, number>();
const knownRootTs = new Map<string, string>();

function toSnapshot(i: CityIncident): IncidentSnapshot {
  return {
    id: i.id,
    type: i.type,
    status: i.status,
    severity: i.severity,
    cityName: CITY_NAME,
    seed: useGameStore.getState().seed,
    startedAtWall: i.startedAtWall,
    resolvedAtWall: i.resolvedAtWall,
    durationSimSec: Math.round(i.elapsedSim),
    targetName: i.targetName,
    affectedBuildings: Math.max(i.peakAffectedBuildings, i.affectedBuildingIds.length),
    damagedBuildings: i.damagedBuildingIds.length,
    peakBlockedRoads: i.peakBlockedRoads,
    peakPowerLoss: i.peakPowerLoss,
    populationAffected: i.populationAffected,
    economicLoss: Math.round(i.economicLoss),
    happinessDelta: happinessDelta(i),
    responseDispatched: i.responseDispatched,
    responseTimeSec: i.responseTimeSec,
    spreadCount: i.spreadCount,
  };
}

function setStatus(eventId: string, status: "pending" | "sending" | "sent" | "failed" | "skipped") {
  useIncidentStore.getState().setReportStatus(eventId, status);
}

function onIncidentEvent({ incident, event }: { incident: CityIncident; event: IncidentTimelineEvent }) {
  if (!event.external) return;
  if (sentIds.has(event.id)) return;
  if (queue.some((q) => q.event.id === event.id) || failed.some((q) => q.event.id === event.id)) return;
  queue.push({
    incidentId: incident.id,
    event: { id: event.id, type: event.type, message: event.message, wallTime: event.wallTime },
    snapshot: toSnapshot(incident),
  });
  setStatus(event.id, "pending");
}

async function flush() {
  if (inFlight || !queue.length) return;
  if (Date.now() - lastSendAt < DISASTER.reporting.minSlackGapMs) return;

  const item = queue[0];
  // Message budget: optional updates are dropped when the budget is needed
  // for mandatory events still to come (started/contained/resolved always send).
  if (!MANDATORY.has(item.event.type)) {
    const used = sentCount.get(item.incidentId) ?? 0;
    const mandatoryPending = queue.filter(
      (q) => q.incidentId === item.incidentId && MANDATORY.has(q.event.type),
    ).length;
    // Resolved may not be queued yet — always reserve a slot for it.
    const reserve = Math.max(mandatoryPending, 1);
    if (used + 1 + reserve > DISASTER.reporting.maxMessages) {
      queue.shift();
      sentIds.add(item.event.id);
      setStatus(item.event.id, "skipped");
      return;
    }
  }

  queue.shift();
  inFlight = true;
  lastSendAt = Date.now();
  setStatus(item.event.id, "sending");
  const store = useIncidentStore.getState();

  try {
    const body: IncidentReportRequest = {
      incident: item.snapshot,
      events: [item.event],
      slackRootMessageTs: knownRootTs.get(item.incidentId),
    };
    const res = await fetch("/api/incidents/report", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as IncidentReportResponse;

    if (data.slackRootMessageTs) {
      knownRootTs.set(item.incidentId, data.slackRootMessageTs);
      store.setSlackInfo(item.incidentId, { rootTs: data.slackRootMessageTs, permalink: data.slackPermalink });
    }
    const r = data.results?.find((x) => x.eventId === item.event.id) ?? data.results?.[0];
    if (r?.ok || r?.skipped) {
      sentIds.add(item.event.id);
      if (r.ok && !r.skipped) sentCount.set(item.incidentId, (sentCount.get(item.incidentId) ?? 0) + 1);
      setStatus(item.event.id, r.skipped ? "skipped" : "sent");
    } else {
      failed.push(item);
      setStatus(item.event.id, "failed");
    }
    if (item.event.type === "INCIDENT_RESOLVED") {
      if (data.sheetLogged || data.sheetDuplicatePrevented) {
        store.setSheetStatus(item.incidentId, {
          logged: true,
          duplicatePrevented: data.sheetDuplicatePrevented,
        });
      } else {
        store.setSheetStatus(item.incidentId, { logged: false, error: data.sheetError ?? r?.error ?? "Not logged" });
        if (r?.ok) {
          // Slack summary went out but the sheet append failed — keep the
          // event retryable so the row can still be logged.
          failed.push(item);
          setStatus(item.event.id, "failed");
        }
      }
    }
  } catch (err) {
    failed.push(item);
    setStatus(item.event.id, "failed");
    console.warn("[reporter] incident report failed:", err);
  } finally {
    inFlight = false;
    useIncidentStore.getState().setFailedCount(failed.length);
  }
}

/** Re-queue every failed event (manual action from the EOC panel). */
export function retryFailedReports() {
  while (failed.length) {
    const item = failed.shift()!;
    sentIds.delete(item.event.id);
    queue.push(item);
    setStatus(item.event.id, "pending");
  }
  useIncidentStore.getState().setFailedCount(0);
  // Allow an immediate attempt
  lastSendAt = 0;
}

/** Drop all queued work (city reset). Sent-id memory is kept for dedupe. */
export function clearReporterQueue() {
  queue.length = 0;
  failed.length = 0;
  useIncidentStore.getState().setFailedCount(0);
}

export function initReporter() {
  if (initialized) return; // Strict Mode / HMR guard
  initialized = true;
  gameEvents.on("INCIDENT_EVENT", onIncidentEvent);
  timer = setInterval(flush, DISASTER.reporting.flushIntervalMs);
  void timer;
}
