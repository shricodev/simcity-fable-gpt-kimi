import "server-only";

import { Composio } from "@composio/core";

/**
 * Server-only Composio client. Toolkit versions are pinned via env when
 * provided; otherwise the SDK's "latest" schema is used (see .env.example).
 */
let client: Composio | null = null;

export function getComposio(): Composio {
  if (!client) {
    const apiKey = process.env.COMPOSIO_API_KEY;
    if (!apiKey) throw new Error("COMPOSIO_API_KEY is not configured");
    const toolkitVersions: Record<string, string> = {};
    if (process.env.COMPOSIO_SLACK_TOOLKIT_VERSION) {
      toolkitVersions.slack = process.env.COMPOSIO_SLACK_TOOLKIT_VERSION;
    }
    if (process.env.COMPOSIO_GOOGLESHEETS_TOOLKIT_VERSION) {
      toolkitVersions.googlesheets = process.env.COMPOSIO_GOOGLESHEETS_TOOLKIT_VERSION;
    }
    client = new Composio({
      apiKey,
      ...(Object.keys(toolkitVersions).length > 0 ? { toolkitVersions } : {}),
    });
  }
  return client;
}

export function getUserId(): string {
  const userId = process.env.COMPOSIO_USER_ID;
  if (!userId) throw new Error("COMPOSIO_USER_ID is not configured");
  return userId;
}

export function envConfig() {
  return {
    apiKey: Boolean(process.env.COMPOSIO_API_KEY),
    userId: Boolean(process.env.COMPOSIO_USER_ID),
    slackChannel: Boolean(process.env.SLACK_CHANNEL_ID),
    spreadsheet: Boolean(process.env.GOOGLE_SHEETS_SPREADSHEET_ID),
    sheetsRange: Boolean(process.env.GOOGLE_SHEETS_RANGE),
    slackAccount: process.env.COMPOSIO_SLACK_CONNECTED_ACCOUNT_ID || null,
    sheetsAccount: process.env.COMPOSIO_GOOGLESHEETS_CONNECTED_ACCOUNT_ID || null,
    slackChannelId: process.env.SLACK_CHANNEL_ID || null,
    spreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID || null,
    range: process.env.GOOGLE_SHEETS_RANGE || "Incidents!A:S",
  };
}

export interface ExecResult {
  ok: boolean;
  data?: unknown;
  error?: string;
}

const ARG_ALIASES: Record<string, string[]> = {
  channel: ["channel", "channel_id", "channelId"],
  text: ["text", "message"],
  threadTs: ["thread_ts", "threadTs", "parent_message_ts"],
  ts: ["ts", "message_ts", "messageTs"],
  spreadsheetId: ["spreadsheet_id", "spreadsheetId"],
  range: ["range", "sheet_range", "sheetRange"],
  values: ["values"],
  valueInputOption: ["value_input_option", "valueInputOption"],
  insertDataOption: ["insert_data_option", "insertDataOption"],
  title: ["title", "sheet_title", "sheetTitle", "name"],
};

const schemaCache = new Map<string, Set<string> | null>();

async function toolArgNames(slug: string): Promise<Set<string> | null> {
  if (schemaCache.has(slug)) return schemaCache.get(slug)!;
  let names: Set<string> | null = null;
  try {
    const tools = await getComposio().tools.getRawComposioTools({ tools: [slug] });
    const tool = Array.isArray(tools) ? tools[0] : undefined;
    const params = (tool as { inputParameters?: { properties?: Record<string, unknown> } })
      ?.inputParameters;
    if (params?.properties) names = new Set(Object.keys(params.properties));
  } catch {
    names = null;
  }
  schemaCache.set(slug, names);
  return names;
}

/**
 * Execute a Composio tool with semantic arguments resolved against the tool's
 * actual schema (falls back to common names when the schema is unavailable).
 */
export async function executeTool(
  slug: string,
  semanticArgs: Record<string, unknown>,
  opts: { connectedAccountId?: string | null } = {},
): Promise<ExecResult> {
  try {
    const schemaNames = await toolArgNames(slug);
    const args: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(semanticArgs)) {
      if (value === undefined) continue;
      const aliases = ARG_ALIASES[key] ?? [key];
      const chosen = schemaNames
        ? aliases.find((a) => schemaNames.has(a))
        : aliases[0];
      if (chosen) args[chosen] = value;
    }
    const res = await getComposio().tools.execute(slug, {
      userId: getUserId(),
      ...(opts.connectedAccountId ? { connectedAccountId: opts.connectedAccountId } : {}),
      arguments: args,
    });
    const anyRes = res as unknown as {
      successful?: boolean;
      error?: unknown;
      data?: unknown;
    };
    if (anyRes?.successful === false || anyRes?.error) {
      return {
        ok: false,
        error: typeof anyRes.error === "string" ? anyRes.error : JSON.stringify(anyRes.error),
        data: anyRes?.data,
      };
    }
    return { ok: true, data: anyRes?.data ?? res };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
