import { NextResponse } from "next/server";
import {
  formatFinalSummary,
  formatSheetRow,
  formatSlackRoot,
  formatSlackRootResolved,
  formatThreadUpdate,
} from "@/server/composio/format";
import {
  appendIncidentRow,
  ensureIncidentsSheet,
  incidentAlreadyLogged,
} from "@/server/composio/sheets.server";
import {
  getPermalink,
  postRootMessage,
  postThreadReply,
  updateRootMessage,
} from "@/server/composio/slack.server";
import { dedupe } from "@/server/incidents/dedupe";
import { readIntegrationEnv } from "@/server/env";
import type {
  IncidentEventType,
  IncidentReportResponse,
  IncidentSnapshot,
} from "@/types/incidents";

export const dynamic = "force-dynamic";

const EVENT_TYPES: IncidentEventType[] = [
  "INCIDENT_STARTED",
  "INCIDENT_STATUS_CHANGED",
  "ROAD_BLOCKED",
  "POWER_DISRUPTED",
  "BUILDING_DAMAGED",
  "RESPONSE_DISPATCHED",
  "FIRE_SPREAD",
  "INCIDENT_CONTAINED",
  "INCIDENT_RESOLVED",
];

const INCIDENT_ID_RE = /^(RAIN|FIRE)-\d{10,17}-[0-9A-F]{4}$/;

interface ParsedEvent {
  id: string;
  type: IncidentEventType;
  message: string;
}

function num(v: unknown, max = 1e9): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(-max, Math.min(max, Math.round(n))) : 0;
}

function str(v: unknown, maxLen: number): string | undefined {
  return typeof v === "string" && v.length > 0 ? v.slice(0, maxLen) : undefined;
}

/**
 * Strict validation. The client may only send a typed incident snapshot and
 * whitelisted event types — never channels, spreadsheet ids, or tool slugs.
 */
function parseBody(raw: unknown): { snapshot: IncidentSnapshot; events: ParsedEvent[]; rootTs?: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  const inc = b.incident as Record<string, unknown> | undefined;
  if (!inc || typeof inc !== "object") return null;
  const id = str(inc.id, 40);
  if (!id || !INCIDENT_ID_RE.test(id)) return null;
  const type = inc.type === "rain" || inc.type === "fire" ? inc.type : null;
  if (!type) return null;

  const snapshot: IncidentSnapshot = {
    id,
    type,
    status: str(inc.status, 20) ?? "active",
    severity: (str(inc.severity, 12) as IncidentSnapshot["severity"]) ?? "moderate",
    cityName: str(inc.cityName, 40) ?? "Rivermont",
    seed: num(inc.seed),
    startedAtWall: num(inc.startedAtWall, Date.now() + 8.64e7),
    resolvedAtWall: inc.resolvedAtWall !== undefined ? num(inc.resolvedAtWall, Date.now() + 8.64e7) : undefined,
    durationSimSec: num(inc.durationSimSec, 1e6),
    targetName: str(inc.targetName, 80),
    affectedBuildings: num(inc.affectedBuildings, 1e4),
    damagedBuildings: num(inc.damagedBuildings, 1e4),
    peakBlockedRoads: num(inc.peakBlockedRoads, 1e4),
    peakPowerLoss: num(inc.peakPowerLoss, 1e6),
    populationAffected: num(inc.populationAffected, 1e6),
    economicLoss: num(inc.economicLoss, 1e9),
    happinessDelta: num(inc.happinessDelta, 100),
    responseDispatched: inc.responseDispatched === true,
    responseTimeSec: inc.responseTimeSec !== undefined ? num(inc.responseTimeSec, 1e5) : undefined,
    spreadCount: num(inc.spreadCount, 100),
  } as IncidentSnapshot;

  const rawEvents = Array.isArray(b.events) ? b.events.slice(0, 5) : [];
  const events: ParsedEvent[] = [];
  for (const e of rawEvents) {
    if (!e || typeof e !== "object") return null;
    const ev = e as Record<string, unknown>;
    const eid = str(ev.id, 120);
    const etype = EVENT_TYPES.find((t) => t === ev.type);
    const message = str(ev.message, 600);
    if (!eid || !eid.startsWith(id) || !etype || !message) return null;
    events.push({ id: eid, type: etype, message });
  }
  if (!events.length) return null;

  const rootTs = str(b.slackRootMessageTs, 32);
  if (rootTs && !/^\d+\.\d+$/.test(rootTs)) return null;
  return { snapshot, events, rootTs };
}

/** Get (or create) the Slack root for this incident. */
async function ensureRoot(
  snapshot: IncidentSnapshot,
  clientRootTs: string | undefined,
): Promise<{ ts?: string; created?: boolean; error?: string }> {
  const known = dedupe.rootTs(snapshot.id) ?? clientRootTs;
  if (known) {
    dedupe.setRootTs(snapshot.id, known);
    return { ts: known };
  }
  const root = await postRootMessage(formatSlackRoot(snapshot));
  if (!root.ok || !root.ts) return { error: root.error ?? "Failed to post Slack root message." };
  dedupe.setRootTs(snapshot.id, root.ts);
  const link = await getPermalink(root.ts);
  if (link) dedupe.setPermalink(snapshot.id, link);
  return { ts: root.ts, created: true };
}

async function logSheetRow(snapshot: IncidentSnapshot): Promise<{
  logged: boolean;
  duplicatePrevented?: boolean;
  error?: string;
}> {
  if (dedupe.sheetLogged(snapshot.id)) return { logged: true, duplicatePrevented: true };
  const ensured = await ensureIncidentsSheet();
  if (!ensured.ok) return { logged: false, error: ensured.error };
  if (!ensured.created) {
    const existing = await incidentAlreadyLogged(snapshot.id);
    if (!existing.ok) return { logged: false, error: existing.error };
    if (existing.logged) {
      dedupe.markSheetLogged(snapshot.id);
      return { logged: true, duplicatePrevented: true };
    }
  }
  const row = formatSheetRow(snapshot, dedupe.permalink(snapshot.id), "sent");
  const appended = await appendIncidentRow(row);
  if (!appended.ok) return { logged: false, error: appended.error };
  dedupe.markSheetLogged(snapshot.id);
  return { logged: true };
}

export async function POST(req: Request) {
  const { missing, ok: envOk } = readIntegrationEnv();
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = parseBody(raw);
  if (!parsed) return NextResponse.json({ ok: false, error: "Malformed incident report." }, { status: 400 });
  const { snapshot, events, rootTs: clientRootTs } = parsed;

  const response: IncidentReportResponse = { ok: true, incidentId: snapshot.id, results: [] };

  if (!envOk) {
    response.ok = false;
    for (const e of events)
      response.results.push({ eventId: e.id, ok: false, error: `Integration not configured (missing: ${missing.join(", ")}).` });
    return NextResponse.json(response);
  }

  for (const event of events) {
    // Idempotency fast path — a successfully handled event is never re-sent.
    if (dedupe.hasEvent(event.id) && event.type !== "INCIDENT_RESOLVED") {
      response.results.push({ eventId: event.id, ok: true, skipped: true });
      continue;
    }

    if (event.type === "INCIDENT_STARTED") {
      const root = await ensureRoot(snapshot, clientRootTs);
      if (root.ts && !root.created) {
        // A root already exists — never create a second one.
        dedupe.markEvent(event.id, true);
        response.results.push({ eventId: event.id, ok: true, skipped: true });
      } else if (root.ts) {
        dedupe.markEvent(event.id, true);
        response.results.push({ eventId: event.id, ok: true });
      } else {
        response.results.push({ eventId: event.id, ok: false, error: root.error });
      }
      continue;
    }

    // Every other event needs a root (heals a missed/failed STARTED).
    const root = await ensureRoot(snapshot, clientRootTs);
    if (!root.ts) {
      response.results.push({ eventId: event.id, ok: false, error: root.error });
      continue;
    }

    if (event.type === "INCIDENT_RESOLVED") {
      let slackOk = dedupe.hasEvent(event.id);
      let slackErr: string | undefined;
      if (!slackOk) {
        const summary = await postThreadReply(root.ts, formatFinalSummary(snapshot));
        if (summary.ok) {
          await updateRootMessage(root.ts, formatSlackRootResolved(snapshot));
          slackOk = true;
          dedupe.markEvent(event.id, true);
        } else {
          slackErr = summary.error;
        }
      }
      const sheet = await logSheetRow(snapshot);
      response.sheetLogged = sheet.logged && !sheet.duplicatePrevented;
      response.sheetDuplicatePrevented = sheet.duplicatePrevented;
      response.sheetError = sheet.error;
      response.results.push({ eventId: event.id, ok: slackOk, error: slackErr });
      continue;
    }

    const reply = await postThreadReply(root.ts, formatThreadUpdate(event.type, event.message));
    dedupe.markEvent(event.id, reply.ok);
    response.results.push({ eventId: event.id, ok: reply.ok, error: reply.error });
  }

  response.slackRootMessageTs = dedupe.rootTs(snapshot.id);
  response.slackPermalink = dedupe.permalink(snapshot.id);
  response.ok = response.results.every((r) => r.ok);
  return NextResponse.json(response);
}
