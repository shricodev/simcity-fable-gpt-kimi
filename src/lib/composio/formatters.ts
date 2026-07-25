/**
 * Message and row formatting. Pure functions — no secrets, no network, no state.
 *
 * Slack's `markdown_text` argument takes **standard Markdown**, not the older Slack
 * mrkdwn dialect, so bold is `**bold**` rather than `*bold*`. That was confirmed from
 * the SLACK_SEND_MESSAGE schema, which also has no `text` parameter at all.
 */

import type { IncidentPayload } from "./schemas";

const RAIN_ICON = "🌧️";
const FIRE_ICON = "🔥";

function money(value: number): string {
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

function utc(iso: string | undefined): string {
  if (!iso) return "—";
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`;
}

function icon(type: string): string {
  return type === "rain" ? RAIN_ICON : FIRE_ICON;
}

/** The single root message per incident. Updated in place when it resolves. */
export function formatRootMessage(incident: IncidentPayload): string {
  const heading =
    incident.type === "rain"
      ? `${RAIN_ICON} **SEVERE WEATHER INCIDENT**`
      : `${FIRE_ICON} **CITY INCIDENT DETECTED**`;

  const lines = [
    heading,
    "",
    `**Incident:** \`${incident.id}\``,
    `**Type:** ${incident.typeLabel}`,
    `**Severity:** ${incident.severityLabel}`,
    `**Status:** Active`,
    `**City:** ${incident.cityName}`,
  ];

  if (incident.targetName) {
    lines.push(`**Location:** ${incident.targetName}`);
  }
  lines.push(`**Started:** ${utc(incident.startedAt)}`);
  lines.push("");
  lines.push("**Initial impact**");

  if (incident.type === "rain") {
    lines.push("• Heavy rainfall entering the city");
    lines.push("• Traffic speeds reduced");
    lines.push("• Drainage monitoring active");
  } else {
    lines.push(`• ${incident.affectedBuildings} building(s) affected`);
    lines.push("• Fire response requested");
  }
  lines.push(`• Current estimated loss: ${money(incident.economicLoss)}`);
  lines.push("");
  lines.push("_Live updates will appear in this thread._");

  return lines.join("\n");
}

/** Rewrites the root once the incident closes, so the channel shows the outcome. */
export function formatResolvedRoot(incident: IncidentPayload): string {
  const lines = [
    `✅ ${icon(incident.type)} **INCIDENT RESOLVED**`,
    "",
    `**Incident:** \`${incident.id}\``,
    `**Type:** ${incident.typeLabel}`,
    `**Peak severity:** ${incident.severityLabel}`,
    `**Status:** Resolved`,
    `**City:** ${incident.cityName}`,
  ];
  if (incident.targetName) lines.push(`**Location:** ${incident.targetName}`);
  lines.push(`**Started:** ${utc(incident.startedAt)}`);
  lines.push(`**Resolved:** ${utc(incident.resolvedAt)}`);
  lines.push(`**Duration:** ${incident.durationSeconds ?? 0} seconds`);
  lines.push("");
  lines.push(
    `**Impact:** ${incident.damagedBuildings} damaged · ${incident.blockedRoads} road closure(s) · ${money(incident.economicLoss)} lost`,
  );
  lines.push("");
  lines.push("_See the thread for the full timeline._");
  return lines.join("\n");
}

/** A live thread update. One per meaningful transition, never per tick. */
export function formatUpdateMessage(
  eventType: string,
  message: string,
  incident: IncidentPayload,
): string {
  const bullet = UPDATE_ICONS[eventType] ?? "•";
  const suffix =
    incident.economicLoss > 0
      ? `\n_Running loss: ${money(incident.economicLoss)}_`
      : "";
  return `${bullet} ${message}${suffix}`;
}

const UPDATE_ICONS: Record<string, string> = {
  ROAD_BLOCKED: "🚧",
  POWER_DISRUPTED: "💡",
  RESPONSE_DISPATCHED: "🚒",
  FIRE_SPREAD: "🔥",
  BUILDING_DAMAGED: "🏚️",
  INCIDENT_CONTAINED: "🧯",
};

/**
 * The final thread reply. `sheetLogged` is passed in from the actual append result —
 * this never claims the spreadsheet was written unless it really was.
 */
export function formatSummaryMessage(
  incident: IncidentPayload,
  sheetLogged: boolean,
  sheetError?: string,
): string {
  const lines = [
    `✅ **INCIDENT RESOLVED**`,
    "",
    `**Incident:** \`${incident.id}\``,
    `**Final status:** Resolved`,
    `**Duration:** ${incident.durationSeconds ?? 0} seconds`,
    `**Peak severity:** ${incident.severityLabel}`,
    "",
    "**Impact**",
    `• Buildings affected: ${incident.affectedBuildings}`,
    `• Buildings damaged: ${incident.damagedBuildings}`,
    `• Peak roads blocked: ${incident.blockedRoads}`,
    `• Population affected: ${incident.populationAffected}`,
    `• Power capacity lost: ${incident.powerCapacityLost} MW`,
    `• Economic loss: ${money(incident.economicLoss)}`,
    `• Happiness change: ${incident.happinessDelta > 0 ? "+" : ""}${incident.happinessDelta}`,
  ];

  if (incident.type === "fire") {
    lines.push("");
    lines.push("**Response**");
    lines.push(
      incident.responseTimeSeconds !== undefined
        ? `• Response time: ${incident.responseTimeSeconds} seconds`
        : "• No fire response was available",
    );
  }

  lines.push("");
  lines.push(
    sheetLogged
      ? "The final results have been logged to Google Sheets."
      : `⚠️ Google Sheets logging is pending${sheetError ? `: ${sheetError}` : "."}`,
  );
  return lines.join("\n");
}

/** Column order must match SHEET_HEADERS exactly. */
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
] as const;

/**
 * One row per resolved incident. Numbers stay numeric — no dollar signs — so the
 * spreadsheet can format and total the column itself. Optional values are empty
 * cells rather than the string "undefined".
 */
export function buildSheetRow(
  incident: IncidentPayload,
  permalink: string | undefined,
  reportingStatus: string,
): Array<string | number> {
  return [
    incident.id,
    incident.cityName,
    incident.typeLabel,
    incident.severityLabel,
    incident.startedAt,
    incident.resolvedAt ?? "",
    incident.durationSeconds ?? 0,
    incident.targetName ?? "",
    incident.affectedBuildings,
    incident.damagedBuildings,
    incident.blockedRoads,
    incident.powerCapacityLost,
    incident.populationAffected,
    incident.economicLoss,
    incident.happinessDelta,
    incident.responseTimeSeconds ?? "",
    "Resolved",
    permalink ?? "",
    reportingStatus,
  ];
}
