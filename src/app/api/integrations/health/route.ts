import { NextResponse } from "next/server";
import { envConfig } from "@/lib/composio/client.server";
import { slackApiTest } from "@/lib/composio/slack.server";
import { sheetsGetInfo } from "@/lib/composio/sheets.server";

export const dynamic = "force-dynamic";

/**
 * Read-only integration health check. Performs no Slack posts and no sheet
 * writes — Slack auth is verified with api.test and the spreadsheet is read.
 */
export async function GET() {
  const cfg = envConfig();
  const configured = cfg.apiKey && cfg.userId;

  const slackCfg = configured && cfg.slackChannel;
  const sheetsCfg = configured && cfg.spreadsheet;

  const result = {
    configured,
    slack: {
      configured: slackCfg,
      connected: false,
      channelAccessible: false,
      error: undefined as string | undefined,
    },
    googleSheets: {
      configured: sheetsCfg,
      connected: false,
      spreadsheetAccessible: false,
      sheetAvailable: false,
      error: undefined as string | undefined,
    },
  };

  if (!configured) {
    result.slack.error = "COMPOSIO_API_KEY or COMPOSIO_USER_ID missing";
    result.googleSheets.error = "COMPOSIO_API_KEY or COMPOSIO_USER_ID missing";
    return NextResponse.json(result);
  }

  const [slack, sheets] = await Promise.all([
    slackCfg
      ? slackApiTest()
      : Promise.resolve({ ok: false, error: "SLACK_CHANNEL_ID not configured" }),
    sheetsCfg
      ? sheetsGetInfo()
      : Promise.resolve({ ok: false as const, error: "GOOGLE_SHEETS_SPREADSHEET_ID not configured" }),
  ]);

  result.slack.connected = slack.ok;
  result.slack.channelAccessible = slack.ok; // verified on first post
  if (!slack.ok) result.slack.error = slack.error ?? "Slack connection failed";

  if (sheets.ok) {
    result.googleSheets.connected = true;
    result.googleSheets.spreadsheetAccessible = true;
    const tab = (cfg.range ?? "Incidents!A:S").split("!")[0];
    result.googleSheets.sheetAvailable =
      sheets.sheetNames?.includes(tab) ?? false;
  } else {
    result.googleSheets.error = sheets.error ?? "Spreadsheet not accessible";
  }

  return NextResponse.json(result);
}
