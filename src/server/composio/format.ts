/** Pure formatters: game state -> Slack markdown / Sheets rows. No secrets. */
import type { IncidentEventType, IncidentSnapshot } from "@/types/incidents";

const TYPE_LABEL = { rain: "Heavy Rain", fire: "Building Fire" } as const;
const TYPE_EMOJI = { rain: "🌧️", fire: "🚨" } as const;

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function fmtWhen(ms: number) {
  return new Date(ms).toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

export function formatSlackRoot(i: IncidentSnapshot): string {
  const header =
    i.type === "fire"
      ? `${TYPE_EMOJI.fire} **CITY INCIDENT DETECTED**`
      : `${TYPE_EMOJI.rain} **SEVERE WEATHER INCIDENT**`;
  const lines = [
    header,
    "",
    `**Incident:** \`${i.id}\``,
    `**Type:** ${TYPE_LABEL[i.type]}`,
    `**Severity:** ${cap(i.severity)}`,
    `**Status:** ${cap(i.status)}`,
    ...(i.targetName ? [`**Location:** ${i.targetName}`] : []),
    `**City:** ${i.cityName}`,
    `**Started:** ${fmtWhen(i.startedAtWall)}`,
    "",
    "**Initial impact**",
  ];
  if (i.type === "fire") {
    lines.push(
      `- ${Math.max(1, i.affectedBuildings)} building affected`,
      "- Fire response requested",
      `- Current estimated loss: $${i.economicLoss.toLocaleString()}`,
    );
  } else {
    lines.push(
      "- Heavy rainfall entering the city",
      "- Traffic speeds reduced",
      "- Drainage monitoring active",
      "- Power currently stable",
    );
  }
  lines.push("", "_Live updates will appear in this thread._");
  return lines.join("\n");
}

/** Root message rewritten once the incident is resolved. */
export function formatSlackRootResolved(i: IncidentSnapshot): string {
  return [
    `✅ **INCIDENT RESOLVED — ${TYPE_LABEL[i.type]}**`,
    "",
    `**Incident:** \`${i.id}\``,
    `**Severity (peak):** ${cap(i.severity)}`,
    ...(i.targetName ? [`**Location:** ${i.targetName}`] : []),
    `**City:** ${i.cityName}`,
    `**Started:** ${fmtWhen(i.startedAtWall)}`,
    ...(i.resolvedAtWall ? [`**Resolved:** ${fmtWhen(i.resolvedAtWall)}`] : []),
    `**Duration:** ${i.durationSimSec}s (sim)`,
    `**Economic loss:** $${i.economicLoss.toLocaleString()}`,
    "",
    "_Final summary in this thread._",
  ].join("\n");
}

const EVENT_EMOJI: Partial<Record<IncidentEventType, string>> = {
  ROAD_BLOCKED: "🚧",
  POWER_DISRUPTED: "⚡",
  RESPONSE_DISPATCHED: "🚒",
  FIRE_SPREAD: "🔥",
  BUILDING_DAMAGED: "🏚️",
  INCIDENT_CONTAINED: "🧯",
  INCIDENT_STATUS_CHANGED: "⚠️",
};

export function formatThreadUpdate(type: IncidentEventType, message: string): string {
  const emoji = EVENT_EMOJI[type] ?? "ℹ️";
  return `${emoji} ${message}`;
}

export function formatFinalSummary(i: IncidentSnapshot): string {
  const lines = [
    "✅ **INCIDENT RESOLVED**",
    "",
    `**Incident:** \`${i.id}\``,
    `**Final status:** Resolved`,
    `**Duration:** ${i.durationSimSec} seconds`,
    `**Peak severity:** ${cap(i.severity)}`,
    "",
    "**Impact**",
    `- Buildings affected: ${i.affectedBuildings}`,
    `- Buildings damaged: ${i.damagedBuildings}`,
    `- Peak roads blocked: ${i.peakBlockedRoads}`,
    `- Population affected: ${i.populationAffected}`,
    `- Power capacity lost: ${i.peakPowerLoss} MW`,
    `- Economic loss: $${i.economicLoss.toLocaleString()}`,
    `- Happiness change: ${i.happinessDelta}`,
  ];
  if (i.type === "fire") {
    lines.push(
      "",
      "**Response**",
      i.responseDispatched
        ? `- Fire station: Fire Station No. 1\n- Response time: ${i.responseTimeSec ?? "?"} seconds`
        : "- No fire response was available",
      ...(i.spreadCount ? [`- Fire spread to ${i.spreadCount} additional building(s)`] : []),
    );
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Google Sheets — 19 columns, range Incidents!A:S
// ---------------------------------------------------------------------------

export const SHEET_HEADER: string[] = [
  "Incident ID",
  "City Name",
  "Disaster Type",
  "Peak Severity",
  "Started At",
  "Resolved At",
  "Duration Seconds",
  "Target / Location",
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

export function formatSheetRow(
  i: IncidentSnapshot,
  slackPermalink: string | undefined,
  reportingStatus: string,
): (string | number)[] {
  return [
    i.id,
    i.cityName,
    TYPE_LABEL[i.type],
    cap(i.severity),
    new Date(i.startedAtWall).toISOString(),
    i.resolvedAtWall ? new Date(i.resolvedAtWall).toISOString() : "",
    i.durationSimSec,
    i.targetName ?? "",
    i.affectedBuildings,
    i.damagedBuildings,
    i.peakBlockedRoads,
    i.peakPowerLoss,
    i.populationAffected,
    i.economicLoss,
    i.happinessDelta,
    i.responseTimeSec ?? "",
    "Resolved",
    slackPermalink ?? "",
    reportingStatus,
  ];
}
