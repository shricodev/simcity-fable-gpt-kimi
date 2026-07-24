import "server-only";

import { envConfig, executeTool } from "./client.server";
import type { IncidentSnapshot } from "./schemas";

export const SHEET_HEADERS = [
  "Incident ID",
  "City Name",
  "Disaster Type",
  "Peak Severity",
  "Started At",
  "Resolved At",
  "Duration Seconds",
  "Target or Location",
  "Buildings Affected",
  "Buildings Damaged",
  "Peak Roads Blocked",
  "Peak Power Capacity Lost",
  "Population Affected",
  "Economic Loss",
  "Happiness Change",
  "Response Time Seconds",
  "Final Status",
  "Slack Permalink",
  "External Reporting Status",
];

export interface SheetsResult {
  ok: boolean;
  appended?: boolean;
  duplicatePrevented?: boolean;
  error?: string;
}

function rangeFor(suffix: string): string {
  const base = envConfig().range ?? "Incidents!A:S";
  const tab = base.includes("!") ? base.split("!")[0] : "Incidents";
  return `${tab}!${suffix}`;
}

export async function sheetsGetInfo(): Promise<{
  ok: boolean;
  sheetNames?: string[];
  error?: string;
}> {
  const cfg = envConfig();
  if (!cfg.spreadsheetId) return { ok: false, error: "GOOGLE_SHEETS_SPREADSHEET_ID is not configured" };
  const res = await executeTool(
    "GOOGLESHEETS_GET_SPREADSHEET_INFO",
    { spreadsheetId: cfg.spreadsheetId },
    { connectedAccountId: cfg.sheetsAccount },
  );
  if (!res.ok) return { ok: false, error: res.error };
  const names = new Set<string>();
  const collect = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(collect);
    else if (typeof v === "object" && v !== null) {
      const o = v as Record<string, unknown>;
      if (typeof o.title === "string") names.add(o.title);
      if (typeof o.name === "string") names.add(o.name);
      Object.values(o).forEach(collect);
    }
  };
  collect(res.data);
  return { ok: true, sheetNames: [...names] };
}

export async function sheetsEnsureIncidentsTab(): Promise<{ ok: boolean; error?: string }> {
  const info = await sheetsGetInfo();
  if (!info.ok) return { ok: false, error: info.error };
  const tab = (envConfig().range ?? "Incidents!A:S").split("!")[0];
  if (info.sheetNames?.includes(tab)) return { ok: true };
  const cfg = envConfig();
  const add = await executeTool(
    "GOOGLESHEETS_ADD_SHEET",
    { spreadsheetId: cfg.spreadsheetId, title: tab },
    { connectedAccountId: cfg.sheetsAccount },
  );
  if (!add.ok) return { ok: false, error: add.error ?? "Could not create Incidents sheet" };
  const header = await executeTool(
    "GOOGLESHEETS_VALUES_UPDATE",
    {
      spreadsheetId: cfg.spreadsheetId,
      range: rangeFor("A1:S1"),
      values: [SHEET_HEADERS],
      valueInputOption: "USER_ENTERED",
    },
    { connectedAccountId: cfg.sheetsAccount },
  );
  if (!header.ok) return { ok: false, error: header.error ?? "Could not write header row" };
  return { ok: true };
}

/** Read existing incident IDs from column A (for duplicate prevention). */
async function sheetsExistingIds(): Promise<Set<string> | null> {
  const cfg = envConfig();
  const res = await executeTool(
    "GOOGLESHEETS_VALUES_GET",
    { spreadsheetId: cfg.spreadsheetId, range: rangeFor("A2:A10000") },
    { connectedAccountId: cfg.sheetsAccount },
  );
  if (!res.ok) return null;
  const ids = new Set<string>();
  const d = res.data as Record<string, unknown> | undefined;
  const values = (d?.values ?? d?.data ?? []) as unknown;
  if (Array.isArray(values)) {
    for (const row of values) {
      if (Array.isArray(row) && typeof row[0] === "string" && row[0]) ids.add(row[0]);
    }
  }
  return ids;
}

export async function sheetsAppendIncident(
  inc: IncidentSnapshot,
  permalink: string | undefined,
): Promise<SheetsResult> {
  const cfg = envConfig();
  if (!cfg.spreadsheetId) return { ok: false, error: "GOOGLE_SHEETS_SPREADSHEET_ID is not configured" };

  const ensured = await sheetsEnsureIncidentsTab();
  if (!ensured.ok) return { ok: false, error: ensured.error };

  const existing = await sheetsExistingIds();
  if (existing?.has(inc.id)) {
    return { ok: true, appended: false, duplicatePrevented: true };
  }

  const row = [
    inc.id,
    inc.cityName,
    inc.type === "rain" ? "Heavy Rain" : "Building Fire",
    inc.severity,
    inc.startedAt,
    inc.resolvedAt ?? "",
    inc.durationSeconds ?? "",
    inc.targetName ?? "",
    inc.affectedBuildings,
    inc.damagedBuildings,
    inc.blockedRoads,
    inc.powerCapacityLost,
    inc.populationAffected,
    inc.economicLoss,
    inc.happinessDelta,
    inc.responseTimeSeconds ?? "",
    "Resolved",
    permalink ?? "",
    "reported",
  ];

  const res = await executeTool(
    "GOOGLESHEETS_SPREADSHEETS_VALUES_APPEND",
    {
      spreadsheetId: cfg.spreadsheetId,
      range: rangeFor("A:S"),
      values: [row],
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
    },
    { connectedAccountId: cfg.sheetsAccount },
  );
  if (!res.ok) return { ok: false, error: res.error ?? "Append failed" };
  return { ok: true, appended: true };
}
