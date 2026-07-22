import "server-only";

/** Typed, never-throwing reader for all integration environment variables. */
export interface IntegrationEnv {
  apiKey: string | undefined;
  userId: string | undefined;
  slackChannelId: string | undefined;
  spreadsheetId: string | undefined;
  /** A1 range for the incident log, e.g. "Incidents!A:S". */
  sheetsRange: string;
  /** Tab name derived from the range ("Incidents"). */
  sheetTab: string;
  slackAccountId: string | undefined;
  sheetsAccountId: string | undefined;
  slackToolkitVersion: string | undefined;
  sheetsToolkitVersion: string | undefined;
}

const REQUIRED = [
  "COMPOSIO_API_KEY",
  "COMPOSIO_USER_ID",
  "SLACK_CHANNEL_ID",
  "GOOGLE_SHEETS_SPREADSHEET_ID",
] as const;

export function readIntegrationEnv(): { env: IntegrationEnv; missing: string[]; ok: boolean } {
  const range = process.env.GOOGLE_SHEETS_RANGE?.trim() || "Incidents!A:S";
  const sheetTab = range.includes("!") ? range.split("!")[0].replace(/^'|'$/g, "") : "Incidents";
  const env: IntegrationEnv = {
    apiKey: process.env.COMPOSIO_API_KEY?.trim() || undefined,
    userId: process.env.COMPOSIO_USER_ID?.trim() || undefined,
    slackChannelId: process.env.SLACK_CHANNEL_ID?.trim() || undefined,
    spreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() || undefined,
    sheetsRange: range,
    sheetTab,
    slackAccountId: process.env.COMPOSIO_SLACK_CONNECTED_ACCOUNT_ID?.trim() || undefined,
    sheetsAccountId: process.env.COMPOSIO_GOOGLESHEETS_CONNECTED_ACCOUNT_ID?.trim() || undefined,
    slackToolkitVersion: process.env.COMPOSIO_SLACK_TOOLKIT_VERSION?.trim() || undefined,
    sheetsToolkitVersion: process.env.COMPOSIO_GOOGLESHEETS_TOOLKIT_VERSION?.trim() || undefined,
  };
  const missing = REQUIRED.filter((k) => !process.env[k]?.trim());
  return { env, missing, ok: missing.length === 0 };
}
