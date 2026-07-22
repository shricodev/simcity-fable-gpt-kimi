import { NextResponse } from "next/server";
import { getComposio } from "@/server/composio/client.server";
import { getSpreadsheetInfo } from "@/server/composio/sheets.server";
import { checkChannelAccess } from "@/server/composio/slack.server";
import { readIntegrationEnv } from "@/server/env";
import type { IntegrationHealth } from "@/types/incidents";

export const dynamic = "force-dynamic";

// Read-only health check — never posts a Slack message or writes a sheet row.
let cached: { at: number; health: IntegrationHealth } | null = null;
const CACHE_MS = 30_000;

async function connectedToolkits(userId: string): Promise<{ slack: boolean; googlesheets: boolean; error?: string }> {
  try {
    const res = await getComposio().connectedAccounts.list({
      userIds: [userId],
      toolkitSlugs: ["slack", "googlesheets"],
    });
    const items = (res as { items?: { toolkit?: { slug?: string }; status?: string }[] }).items ?? [];
    const active = (slug: string) =>
      items.some((a) => a.toolkit?.slug?.toLowerCase() === slug && a.status?.toUpperCase() === "ACTIVE");
    return { slack: active("slack"), googlesheets: active("googlesheets") };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { slack: false, googlesheets: false, error: msg };
  }
}

export async function GET() {
  if (cached && Date.now() - cached.at < CACHE_MS) return NextResponse.json(cached.health);

  const { env, missing, ok } = readIntegrationEnv();
  const health: IntegrationHealth = {
    configured: ok,
    missingEnv: missing,
    slack: { configured: !!env.slackChannelId && !!env.apiKey, connected: false, channelAccessible: false },
    googleSheets: {
      configured: !!env.spreadsheetId && !!env.apiKey,
      connected: false,
      spreadsheetAccessible: false,
      sheetAvailable: false,
    },
  };

  if (!env.apiKey || !env.userId) {
    health.slack.error = health.googleSheets.error = `Missing environment: ${missing.join(", ")}`;
    cached = { at: Date.now(), health };
    return NextResponse.json(health);
  }

  const conns = await connectedToolkits(env.userId);
  // Explicit connected-account ids take precedence over user-scoped lookup.
  health.slack.connected = conns.slack || !!env.slackAccountId;
  health.googleSheets.connected = conns.googlesheets || !!env.sheetsAccountId;
  if (conns.error) {
    health.slack.error = conns.error;
    health.googleSheets.error = conns.error;
  }

  if (health.slack.connected && env.slackChannelId) {
    const ch = await checkChannelAccess();
    health.slack.channelAccessible = ch.ok;
    if (!ch.ok) health.slack.error = ch.error;
  } else if (!health.slack.connected) {
    health.slack.error ??= "No active Slack connected account for this Composio user.";
  }

  if (health.googleSheets.connected && env.spreadsheetId) {
    const info = await getSpreadsheetInfo();
    health.googleSheets.spreadsheetAccessible = info.ok;
    health.googleSheets.sheetAvailable = info.ok && info.sheetTitles.includes(env.sheetTab);
    if (!info.ok) health.googleSheets.error = info.error;
    else if (!health.googleSheets.sheetAvailable)
      health.googleSheets.error = `Sheet tab "${env.sheetTab}" not found (it will be created on first incident).`;
  } else if (!health.googleSheets.connected) {
    health.googleSheets.error ??= "No active Google Sheets connected account for this Composio user.";
  }

  cached = { at: Date.now(), health };
  return NextResponse.json(health);
}
