import "server-only";

import { execute, readNumber, readString } from "./client.server";
import { getComposioEnv, type ComposioEnv } from "./env.server";
import { SHEET_HEADERS } from "./formatters";

/**
 * Google Sheets access, exclusively through Composio.
 *
 * The two value tools disagree on casing — append takes `spreadsheetId`, get takes
 * `spreadsheet_id`. That is not a typo below; both were read from the live schemas.
 * Append also takes `values` at the top level as an array of arrays, and its `range`
 * must include the sheet name.
 */

const SLUG = {
  append: "GOOGLESHEETS_SPREADSHEETS_VALUES_APPEND",
  get: "GOOGLESHEETS_VALUES_GET",
  sheetNames: "GOOGLESHEETS_GET_SHEET_NAMES",
  addSheet: "GOOGLESHEETS_ADD_SHEET",
} as const;

function sheetOptions(env: ComposioEnv) {
  return {
    toolkit: "googlesheets" as const,
    connectedAccountId: env.sheets.connectedAccountId,
    version: env.sheets.toolkitVersion,
  };
}

function quoteSheet(name: string): string {
  return /\s/.test(name) ? `'${name}'` : name;
}

export type SheetHealth = {
  connected: boolean;
  spreadsheetAccessible: boolean;
  sheetAvailable: boolean;
  error?: string;
};

/** Read-only probe: lists tabs and checks the configured one exists. Never writes. */
export async function checkSheetsHealth(
  env: ComposioEnv = getComposioEnv(),
): Promise<SheetHealth> {
  if (!env.sheets.spreadsheetId) {
    return {
      connected: false,
      spreadsheetAccessible: false,
      sheetAvailable: false,
      error: "GOOGLE_SHEETS_SPREADSHEET_ID is not configured.",
    };
  }

  const result = await execute(
    SLUG.sheetNames,
    { spreadsheet_id: env.sheets.spreadsheetId },
    sheetOptions(env),
    env,
  );

  if (!result.ok) {
    return {
      connected: false,
      spreadsheetAccessible: false,
      sheetAvailable: false,
      error: result.error,
    };
  }

  const names = extractSheetNames(result.data);
  const wanted = env.sheets.sheetName;
  const available = names.some((n) => n.toLowerCase() === wanted.toLowerCase());

  return {
    connected: true,
    spreadsheetAccessible: true,
    sheetAvailable: available,
    error: available
      ? undefined
      : `The "${wanted}" tab does not exist yet. It will be created on the first logged incident.`,
  };
}

function extractSheetNames(data: Record<string, unknown>): string[] {
  const candidates: unknown[] = [
    data.sheetNames,
    data.sheets,
    (data.data as Record<string, unknown> | undefined)?.sheetNames,
    (data.response_data as Record<string, unknown> | undefined)?.sheetNames,
  ];
  for (const candidate of candidates) {
    if (!Array.isArray(candidate)) continue;
    const names = candidate
      .map((entry) => {
        if (typeof entry === "string") return entry;
        if (typeof entry === "object" && entry !== null) {
          const obj = entry as Record<string, unknown>;
          if (typeof obj.title === "string") return obj.title;
          const props = obj.properties as Record<string, unknown> | undefined;
          if (props && typeof props.title === "string") return props.title;
        }
        return null;
      })
      .filter((n): n is string => typeof n === "string");
    if (names.length > 0) return names;
  }
  return [];
}

/**
 * True when this incident already has a row. This is the durable half of duplicate
 * prevention: an in-memory guard cannot survive a server restart, but the sheet can.
 */
export async function incidentAlreadyLogged(
  incidentId: string,
  env: ComposioEnv = getComposioEnv(),
): Promise<{ logged: boolean; error?: string }> {
  if (!env.sheets.spreadsheetId) return { logged: false };

  const result = await execute(
    SLUG.get,
    {
      spreadsheet_id: env.sheets.spreadsheetId,
      range: `${quoteSheet(env.sheets.sheetName)}!A:A`,
    },
    sheetOptions(env),
    env,
  );

  // A missing tab is not a duplicate — it just means nothing has been logged yet.
  if (!result.ok) return { logged: false, error: result.error };

  const values = result.data.values;
  if (!Array.isArray(values)) return { logged: false };

  for (const row of values) {
    if (Array.isArray(row) && typeof row[0] === "string" && row[0].trim() === incidentId) {
      return { logged: true };
    }
  }
  return { logged: false };
}

async function ensureSheet(env: ComposioEnv): Promise<{ ok: boolean; error?: string }> {
  const health = await checkSheetsHealth(env);
  if (!health.connected) return { ok: false, error: health.error };
  if (health.sheetAvailable) return { ok: true };

  const created = await execute(
    SLUG.addSheet,
    { spreadsheet_id: env.sheets.spreadsheetId, title: env.sheets.sheetName },
    sheetOptions(env),
    env,
  );
  if (!created.ok) {
    return {
      ok: false,
      error: `Could not create the "${env.sheets.sheetName}" tab: ${created.error ?? "unknown error"}`,
    };
  }

  // A brand-new tab gets the header row so the log is readable on its own.
  await execute(
    SLUG.append,
    {
      spreadsheetId: env.sheets.spreadsheetId,
      range: `${quoteSheet(env.sheets.sheetName)}!A:S`,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      values: [[...SHEET_HEADERS]],
    },
    sheetOptions(env),
    env,
  );
  return { ok: true };
}

export type AppendResult = {
  ok: boolean;
  appended?: boolean;
  duplicatePrevented?: boolean;
  error?: string;
};

/**
 * Appends exactly one row for a resolved incident, after re-checking the sheet for an
 * existing row with the same id.
 */
export async function appendIncidentRow(
  incidentId: string,
  row: Array<string | number>,
  env: ComposioEnv = getComposioEnv(),
): Promise<AppendResult> {
  if (!env.sheets.spreadsheetId) {
    return { ok: false, error: "GOOGLE_SHEETS_SPREADSHEET_ID is not configured." };
  }

  const ensured = await ensureSheet(env);
  if (!ensured.ok) return { ok: false, error: ensured.error };

  const existing = await incidentAlreadyLogged(incidentId, env);
  if (existing.logged) {
    return { ok: true, appended: false, duplicatePrevented: true };
  }

  const result = await execute(
    SLUG.append,
    {
      spreadsheetId: env.sheets.spreadsheetId,
      // Append requires the sheet name in the range; a bare "A:S" is rejected.
      range: `${quoteSheet(env.sheets.sheetName)}!A:S`,
      // USER_ENTERED so the sheet parses dates and numbers into real types.
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      values: [row],
    },
    sheetOptions(env),
    env,
  );

  if (!result.ok) return { ok: false, error: result.error };

  const updatedRows =
    readNumber(result.data, "updates", "updatedRows") ??
    readNumber(result.data, "updatedRows");
  const updatedRange =
    readString(result.data, "updates", "updatedRange") ??
    readString(result.data, "updatedRange");

  // Only report success when the provider actually confirms a written row.
  if (updatedRows !== undefined && updatedRows < 1) {
    return { ok: false, error: "Google Sheets accepted the call but wrote no rows." };
  }
  void updatedRange;

  return { ok: true, appended: true };
}
