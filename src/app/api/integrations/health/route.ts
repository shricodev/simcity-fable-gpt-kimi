import { integrationHealth } from "@/lib/composio/service.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try { return Response.json(await integrationHealth(), { headers: { "cache-control": "no-store" } }); }
  catch (error) {
    console.error("Integration health check failed", error instanceof Error ? error.message : "Unknown error");
    return Response.json({ configured: false, slack: { configured: false, connected: false, channelAccessible: false, error: "Integration health check failed." }, googleSheets: { configured: false, connected: false, spreadsheetAccessible: false, sheetAvailable: false, error: "Integration health check failed." } }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
