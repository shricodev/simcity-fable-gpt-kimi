import "server-only";
import { executeTool } from "@/server/composio/client.server";
import { SHEET_HEADER } from "@/server/composio/format";
import { readIntegrationEnv } from "@/server/env";

// Tool slugs verified against the live Composio Google Sheets toolkit schemas.
// Note: VALUES_APPEND uses camelCase args; the read/info tools use snake_case.
const VALUES_APPEND = "GOOGLESHEETS_SPREADSHEETS_VALUES_APPEND";
const BATCH_GET = "GOOGLESHEETS_BATCH_GET";
const SPREADSHEET_INFO = "GOOGLESHEETS_GET_SPREADSHEET_INFO";
const ADD_SHEET = "GOOGLESHEETS_ADD_SHEET";

function accountOpts() {
  const { env } = readIntegrationEnv();
  return env.sheetsAccountId ? { connectedAccountId: env.sheetsAccountId } : undefined;
}

interface SheetInfo {
  ok: boolean;
  sheetTitles: string[];
  error?: string;
}

/** Read-only spreadsheet metadata (used by the health check too). */
export async function getSpreadsheetInfo(): Promise<SheetInfo> {
  const { env } = readIntegrationEnv();
  if (!env.spreadsheetId) return { ok: false, sheetTitles: [], error: "GOOGLE_SHEETS_SPREADSHEET_ID is not configured." };
  const res = await executeTool(
    SPREADSHEET_INFO,
    { spreadsheet_id: env.spreadsheetId, fields: "properties.title,sheets.properties(sheetId,title)" },
    accountOpts(),
  );
  if (!res.ok) return { ok: false, sheetTitles: [], error: res.error };
  const sheets = (res.data.sheets ?? (res.data.response_data as Record<string, unknown> | undefined)?.sheets) as
    | { properties?: { title?: string } }[]
    | undefined;
  const titles = Array.isArray(sheets)
    ? sheets.map((s) => s.properties?.title).filter((t): t is string => typeof t === "string")
    : [];
  return { ok: true, sheetTitles: titles };
}

/** Make sure the Incidents tab exists (creates it + header row if missing). */
export async function ensureIncidentsSheet(): Promise<{ ok: boolean; created?: boolean; error?: string }> {
  const { env } = readIntegrationEnv();
  const info = await getSpreadsheetInfo();
  if (!info.ok) return { ok: false, error: info.error };
  if (info.sheetTitles.includes(env.sheetTab)) return { ok: true };
  const add = await executeTool(
    ADD_SHEET,
    { spreadsheet_id: env.spreadsheetId, title: env.sheetTab, force_unique: false },
    accountOpts(),
  );
  if (!add.ok) return { ok: false, error: add.error };
  const header = await executeTool(
    VALUES_APPEND,
    {
      spreadsheetId: env.spreadsheetId,
      range: env.sheetsRange,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      values: [SHEET_HEADER],
    },
    accountOpts(),
  );
  if (!header.ok) return { ok: false, error: `Sheet created but header append failed: ${header.error}` };
  return { ok: true, created: true };
}

/**
 * Durable duplicate check: read column A and look for the incident id.
 * Survives dev-server restarts wiping the in-memory dedupe maps.
 */
export async function incidentAlreadyLogged(incidentId: string): Promise<{ ok: boolean; logged: boolean; error?: string }> {
  const { env } = readIntegrationEnv();
  const res = await executeTool(
    BATCH_GET,
    { spreadsheet_id: env.spreadsheetId, ranges: [`'${env.sheetTab}'!A1:A10000`] },
    accountOpts(),
  );
  if (!res.ok) return { ok: false, logged: false, error: res.error };
  const valueRanges = (res.data.valueRanges ?? res.data.value_ranges) as { values?: unknown[][] }[] | undefined;
  const values = valueRanges?.[0]?.values ?? [];
  const logged = values.some((row) => Array.isArray(row) && String(row[0]).trim() === incidentId);
  return { ok: true, logged };
}

/** Append exactly one final row for a resolved incident. */
export async function appendIncidentRow(row: (string | number)[]): Promise<{ ok: boolean; error?: string }> {
  const { env } = readIntegrationEnv();
  const res = await executeTool(
    VALUES_APPEND,
    {
      spreadsheetId: env.spreadsheetId,
      range: env.sheetsRange,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      values: [row],
    },
    accountOpts(),
  );
  return { ok: res.ok, error: res.error };
}
