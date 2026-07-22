import { IncidentReportSchema } from "@/lib/composio/schemas";
import { reportIncident } from "@/lib/composio/service.server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); }
  catch { return Response.json({ ok: false, error: "Request body must be valid JSON." }, { status: 400 }); }
  const parsed = IncidentReportSchema.safeParse(body);
  if (!parsed.success) return Response.json({ ok: false, error: "Incident report is malformed.", issues: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })) }, { status: 400 });
  if (!parsed.data.eventId.startsWith(`${parsed.data.incident.id}:`)) return Response.json({ ok: false, error: "Event ID does not match the incident." }, { status: 400 });
  const result = await reportIncident(parsed.data);
  return Response.json(result, { status: result.ok ? 200 : 207, headers: { "cache-control": "no-store" } });
}

