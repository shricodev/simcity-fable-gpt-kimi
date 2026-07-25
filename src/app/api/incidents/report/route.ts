import { NextResponse } from "next/server";
import { checkConfig, getComposioEnv } from "@/lib/composio/env.server";
import {
  buildSheetRow,
  formatResolvedRoot,
  formatRootMessage,
  formatSummaryMessage,
  formatUpdateMessage,
} from "@/lib/composio/formatters";
import {
  reportRequestSchema,
  type ReportResponse,
} from "@/lib/composio/schemas";
import { getPermalink, postMessage, updateMessage } from "@/lib/composio/slack.server";
import { appendIncidentRow } from "@/lib/composio/sheets.server";

/**
 * The only write path to Slack and Google Sheets.
 *
 * The browser sends a typed game event. It cannot choose a tool, a channel, a
 * spreadsheet or a message body — the server decides all of that from `eventType`.
 *
 * Idempotency is layered: `handledEvents` rejects a repeated eventId inside this
 * process, `roots` guarantees one Slack root per incident, and the Sheets writer
 * re-reads the spreadsheet before appending so a restart cannot duplicate a row.
 * Nothing is retried blindly — a timeout may mean the provider already accepted it.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** eventId -> the response we already produced. */
const handledEvents = new Map<string, ReportResponse>();
/** incidentId -> Slack root message ts, so updates always find their thread. */
const roots = new Map<string, { ts: string; permalink?: string }>();
/** incidentIds already written to the sheet in this process. */
const loggedIncidents = new Set<string>();

function remember(eventId: string, response: ReportResponse): ReportResponse {
  handledEvents.set(eventId, response);
  // Bounded so a long-running server cannot grow this forever.
  if (handledEvents.size > 500) {
    const oldest = handledEvents.keys().next().value;
    if (oldest) handledEvents.delete(oldest);
  }
  return response;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Request body must be JSON." },
      { status: 400 },
    );
  }

  const parsed = reportRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid incident report payload." },
      { status: 400 },
    );
  }

  const { eventId, eventType, message, incident } = parsed.data;

  // Same event twice: return the original outcome rather than acting again.
  const previous = handledEvents.get(eventId);
  if (previous) return NextResponse.json(previous);

  const env = getComposioEnv();
  const config = checkConfig(env);
  if (!config.apiKey) {
    return NextResponse.json(
      remember(eventId, {
        ok: false,
        eventId,
        incidentId: incident.id,
        error: "Composio is not configured on the server (COMPOSIO_API_KEY missing).",
      }),
      { status: 503 },
    );
  }

  const response: ReportResponse = { ok: true, eventId, incidentId: incident.id };

  // ── Slack ────────────────────────────────────────────────────────────────
  const knownRoot = roots.get(incident.id);
  const rootTs = knownRoot?.ts ?? parsed.data.slackRootMessageTs;

  if (!config.slackConfigured) {
    response.slack = { ok: false, error: "Slack is not configured." };
  } else if (eventType === "INCIDENT_STARTED") {
    if (knownRoot) {
      // A duplicate start (double click, retry) must not create a second root.
      response.slack = {
        ok: true,
        messageTs: knownRoot.ts,
        permalink: knownRoot.permalink,
      };
    } else {
      const posted = await postMessage(formatRootMessage(incident), undefined, env);
      if (posted.ok && posted.ts) {
        let permalink = posted.permalink;
        if (!permalink) permalink = await getPermalink(posted.ts, env);
        roots.set(incident.id, { ts: posted.ts, permalink });
        response.slack = { ok: true, messageTs: posted.ts, permalink };
      } else {
        response.slack = { ok: false, error: posted.error ?? "Slack post failed." };
      }
    }
  } else if (eventType === "INCIDENT_RESOLVED") {
    // Order matters: log the sheet first so the summary can tell the truth about it.
    const sheetOutcome = await logIncident(incident.id, incident, knownRoot?.permalink);
    response.googleSheets = sheetOutcome.result;

    const summary = formatSummaryMessage(
      incident,
      sheetOutcome.result.appended === true || sheetOutcome.result.duplicatePrevented === true,
      sheetOutcome.result.error,
    );
    const reply = await postMessage(summary, rootTs, env);
    if (rootTs) {
      // Flip the root so the channel shows the outcome without opening the thread.
      await updateMessage(rootTs, formatResolvedRoot(incident), env);
    }
    response.slack = reply.ok
      ? { ok: true, messageTs: rootTs ?? reply.ts, permalink: knownRoot?.permalink }
      : { ok: false, error: reply.error };
  } else {
    const text = formatUpdateMessage(eventType, message, incident);
    const posted = await postMessage(text, rootTs, env);
    response.slack = posted.ok
      ? { ok: true, messageTs: posted.ts, permalink: knownRoot?.permalink }
      : { ok: false, error: posted.error };
  }

  response.ok = response.slack?.ok !== false || response.googleSheets?.ok === true;
  if (!response.ok) {
    response.error = response.slack?.error ?? response.googleSheets?.error;
  }

  return NextResponse.json(remember(eventId, response));
}

async function logIncident(
  incidentId: string,
  incident: Parameters<typeof buildSheetRow>[0],
  permalink: string | undefined,
): Promise<{ result: NonNullable<ReportResponse["googleSheets"]> }> {
  const env = getComposioEnv();
  const config = checkConfig(env);

  if (!config.sheetsConfigured) {
    return { result: { ok: false, error: "Google Sheets is not configured." } };
  }
  if (loggedIncidents.has(incidentId)) {
    return { result: { ok: true, appended: false, duplicatePrevented: true } };
  }

  const row = buildSheetRow(incident, permalink, "Reported");
  const appended = await appendIncidentRow(incidentId, row, env);

  if (appended.ok) loggedIncidents.add(incidentId);
  return {
    result: {
      ok: appended.ok,
      appended: appended.appended,
      duplicatePrevented: appended.duplicatePrevented,
      error: appended.error,
    },
  };
}
