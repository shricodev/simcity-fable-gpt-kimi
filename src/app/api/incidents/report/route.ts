import { NextResponse } from "next/server";
import { parseReportRequest, type IncidentReportResponse } from "@/lib/composio/schemas";
import { envConfig } from "@/lib/composio/client.server";
import {
  slackPostFinalSummary,
  slackPostRoot,
  slackPostUpdate,
} from "@/lib/composio/slack.server";
import { sheetsAppendIncident } from "@/lib/composio/sheets.server";

export const dynamic = "force-dynamic";

/**
 * Incident reporting endpoint. The browser reports typed incident events;
 * the server decides how they map to Composio actions. Channel, spreadsheet
 * and account identifiers never come from the client.
 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  const report = parseReportRequest(body);
  if (!report) {
    return NextResponse.json({ ok: false, error: "Malformed incident report" }, { status: 400 });
  }

  const cfg = envConfig();
  const res: IncidentReportResponse = {
    ok: true,
    eventId: report.eventId,
    incidentId: report.incident.id,
  };

  if (!cfg.apiKey || !cfg.userId) {
    res.ok = false;
    res.error = "Composio is not configured on the server";
    res.slack = { ok: false, error: "Composio not configured" };
    res.googleSheets = { ok: false, error: "Composio not configured" };
    return NextResponse.json(res, { status: 200 });
  }

  const inc = report.incident;

  switch (report.eventType) {
    case "INCIDENT_STARTED": {
      res.slack = await slackPostRoot(inc);
      break;
    }
    case "INCIDENT_RESOLVED": {
      // Sheets first so the Slack summary can state the truth about logging.
      const sheets = await sheetsAppendIncident(inc, report.slackPermalink);
      res.googleSheets = sheets;
      res.slack = await slackPostFinalSummary(
        report.slackRootMessageTs,
        inc,
        sheets.ok ? Boolean(sheets.appended || sheets.duplicatePrevented) : false,
      );
      break;
    }
    default: {
      res.slack = await slackPostUpdate(
        report.slackRootMessageTs,
        report.eventType,
        report.message,
        inc,
      );
      break;
    }
  }

  res.ok = Boolean(res.slack?.ok || res.googleSheets?.ok);
  return NextResponse.json(res);
}
