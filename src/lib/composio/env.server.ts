import "server-only";

/**
 * Server-only environment access.
 *
 * Nothing here is ever imported from a client component, and no value read here is
 * ever placed in an API response, a log line, a Slack message or a spreadsheet cell.
 * The health endpoint reports booleans about configuration, never the values.
 */

function read(name: string): string | undefined {
  const value = process.env[name];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export type ComposioEnv = {
  apiKey?: string;
  userId: string;
  slack: {
    channelId?: string;
    connectedAccountId?: string;
    /** `YYYYMMDD_NN`, or undefined to fall back to latest. */
    toolkitVersion?: string;
  };
  sheets: {
    spreadsheetId?: string;
    /** e.g. `Incidents!A:S` */
    range: string;
    sheetName: string;
    connectedAccountId?: string;
    toolkitVersion?: string;
  };
};

const DEFAULT_RANGE = "Incidents!A:S";

/** Splits `Incidents!A:S` into its tab name; falls back to the sheet default. */
function sheetNameFromRange(range: string): string {
  const bang = range.indexOf("!");
  const raw = bang === -1 ? range : range.slice(0, bang);
  return raw.replace(/^'/, "").replace(/'$/, "") || "Incidents";
}

export function getComposioEnv(): ComposioEnv {
  const range = read("GOOGLE_SHEETS_RANGE") ?? DEFAULT_RANGE;
  return {
    apiKey: read("COMPOSIO_API_KEY"),
    // One stable id for both connected accounts; never regenerated per request.
    userId: read("COMPOSIO_USER_ID") ?? "city-disaster-benchmark",
    slack: {
      channelId: read("SLACK_CHANNEL_ID"),
      connectedAccountId: read("COMPOSIO_SLACK_CONNECTED_ACCOUNT_ID"),
      toolkitVersion: read("COMPOSIO_SLACK_TOOLKIT_VERSION"),
    },
    sheets: {
      spreadsheetId: read("GOOGLE_SHEETS_SPREADSHEET_ID"),
      range,
      sheetName: sheetNameFromRange(range),
      connectedAccountId: read("COMPOSIO_GOOGLESHEETS_CONNECTED_ACCOUNT_ID"),
      toolkitVersion: read("COMPOSIO_GOOGLESHEETS_TOOLKIT_VERSION"),
    },
  };
}

export type ConfigStatus = {
  apiKey: boolean;
  slackConfigured: boolean;
  sheetsConfigured: boolean;
  /** True when every required variable for both integrations is present. */
  configured: boolean;
  missing: string[];
};

export function checkConfig(env: ComposioEnv): ConfigStatus {
  const missing: string[] = [];
  if (!env.apiKey) missing.push("COMPOSIO_API_KEY");
  if (!env.slack.channelId) missing.push("SLACK_CHANNEL_ID");
  if (!env.sheets.spreadsheetId) missing.push("GOOGLE_SHEETS_SPREADSHEET_ID");

  const apiKey = Boolean(env.apiKey);
  const slackConfigured = apiKey && Boolean(env.slack.channelId);
  const sheetsConfigured = apiKey && Boolean(env.sheets.spreadsheetId);

  return {
    apiKey,
    slackConfigured,
    sheetsConfigured,
    configured: slackConfigured && sheetsConfigured,
    missing,
  };
}
