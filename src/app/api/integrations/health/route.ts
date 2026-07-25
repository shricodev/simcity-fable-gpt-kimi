import { NextResponse } from "next/server";
import { checkConfig, getComposioEnv } from "@/lib/composio/env.server";
import { checkSlackHealth } from "@/lib/composio/slack.server";
import { checkSheetsHealth } from "@/lib/composio/sheets.server";

/**
 * Read-only integration health.
 *
 * This endpoint must never write: it lists Slack channels and Google Sheets tab
 * names and nothing else. No message is posted and no row is appended.
 *
 * The response contains booleans and human-readable errors only — never an API key,
 * a token, a connected-account id or a raw provider payload.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const env = getComposioEnv();
  const config = checkConfig(env);

  // Without an API key there is nothing to probe; report honestly and stop.
  if (!config.apiKey) {
    return NextResponse.json({
      configured: false,
      checkedAt: Date.now(),
      missing: config.missing,
      slack: {
        configured: config.slackConfigured,
        connected: false,
        channelAccessible: false,
        error: "COMPOSIO_API_KEY is not configured.",
      },
      googleSheets: {
        configured: config.sheetsConfigured,
        connected: false,
        spreadsheetAccessible: false,
        sheetAvailable: false,
        error: "COMPOSIO_API_KEY is not configured.",
      },
    });
  }

  const [slack, sheets] = await Promise.all([
    config.slackConfigured
      ? checkSlackHealth(env)
      : Promise.resolve({
          connected: false,
          channelAccessible: false,
          error: "SLACK_CHANNEL_ID is not configured.",
        }),
    config.sheetsConfigured
      ? checkSheetsHealth(env)
      : Promise.resolve({
          connected: false,
          spreadsheetAccessible: false,
          sheetAvailable: false,
          error: "GOOGLE_SHEETS_SPREADSHEET_ID is not configured.",
        }),
  ]);

  return NextResponse.json({
    configured: config.configured && slack.connected && sheets.connected,
    checkedAt: Date.now(),
    missing: config.missing,
    // Surfaced so the operator knows responses are parsed against a moving target.
    toolkitVersionsPinned: {
      slack: Boolean(env.slack.toolkitVersion),
      googleSheets: Boolean(env.sheets.toolkitVersion),
    },
    slack: {
      configured: config.slackConfigured,
      connected: slack.connected,
      channelAccessible: slack.channelAccessible,
      error: slack.error,
    },
    googleSheets: {
      configured: config.sheetsConfigured,
      connected: sheets.connected,
      spreadsheetAccessible: sheets.spreadsheetAccessible,
      sheetAvailable: sheets.sheetAvailable,
      error: sheets.error,
    },
  });
}
