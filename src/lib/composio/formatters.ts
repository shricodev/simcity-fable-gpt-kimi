import type { IncidentSnapshot, ReportEventType } from "./schemas";

const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const time = (iso?: string) =>
  iso ? iso.replace("T", " ").slice(0, 19) + " UTC" : "—";

const TYPE_LABEL: Record<string, string> = {
  rain: "Heavy Rain",
  fire: "Building Fire",
};

const EVENT_ICON: Partial<Record<ReportEventType, string>> = {
  RAIN_PEAK: "🌧️",
  ROAD_BLOCKED: "🚧",
  POWER_DISRUPTED: "⚡",
  BUILDING_DAMAGED: "🔥",
  RESPONSE_DISPATCHED: "🚒",
  FIRE_SPREAD: "⚠️",
  INCIDENT_CONTAINED: "🧯",
  RECOVERY_STARTED: "🔧",
};

export function rootMessage(inc: IncidentSnapshot): string {
  if (inc.type === "rain") {
    return [
      "🌧️ *SEVERE WEATHER INCIDENT*",
      "",
      `*Incident:* \`${inc.id}\``,
      `*Type:* Heavy Rain`,
      `*Severity:* ${cap(inc.severity)}`,
      `*Status:* Active`,
      `*Started:* ${time(inc.startedAt)}`,
      "",
      "*Initial conditions*",
      "• Heavy rainfall entering the city",
      "• Traffic speeds reduced",
      "• Drainage monitoring active",
      `• Current estimated loss: ${money(inc.economicLoss)}`,
      "",
      "Live updates will appear in this thread.",
    ].join("\n");
  }
  return [
    "🚨 *CITY INCIDENT DETECTED*",
    "",
    `*Incident:* \`${inc.id}\``,
    `*Type:* Building Fire`,
    `*Severity:* ${cap(inc.severity)}`,
    `*Status:* Active`,
    `*Location:* ${inc.targetName ?? "Unknown building"}`,
    `*Started:* ${time(inc.startedAt)}`,
    "",
    "*Initial impact*",
    `• ${inc.affectedBuildings} building affected`,
    `• ${inc.blockedRoads} nearby road restricted`,
    "• Fire response requested",
    `• Current estimated loss: ${money(inc.economicLoss)}`,
    "",
    "Live updates will appear in this thread.",
  ].join("\n");
}

export function updateMessage(
  eventType: ReportEventType,
  message: string,
  inc: IncidentSnapshot,
): string {
  const icon = EVENT_ICON[eventType] ?? "ℹ️";
  return `${icon} *${cap(eventType.replace(/_/g, " ").toLowerCase())}* — ${message}\n_Loss so far: ${money(inc.economicLoss)} · Roads blocked: ${inc.blockedRoads} · Buildings affected: ${inc.affectedBuildings}_`;
}

export function finalSummary(inc: IncidentSnapshot, sheetLogged: boolean | null): string {
  const lines = [
    "✅ *INCIDENT RESOLVED*",
    "",
    `*Incident:* \`${inc.id}\``,
    `*Type:* ${TYPE_LABEL[inc.type] ?? inc.type}`,
    `*Final status:* Resolved`,
    `*Duration:* ${inc.durationSeconds ?? "—"} seconds`,
    `*Peak severity:* ${cap(inc.severity)}`,
    "",
    "*Impact*",
    `• Buildings affected: ${inc.affectedBuildings}`,
    `• Buildings damaged: ${inc.damagedBuildings}`,
    `• Peak roads blocked: ${inc.blockedRoads}`,
    `• Population affected: ${inc.populationAffected}`,
    `• Power capacity lost: ${inc.powerCapacityLost} MW`,
    `• Economic loss: ${money(inc.economicLoss)}`,
    `• Happiness change: ${inc.happinessDelta}`,
  ];
  if (inc.responseTimeSeconds !== undefined) {
    lines.push(
      "",
      "*Response*",
      `• Response time: ${inc.responseTimeSeconds}s`,
      `• Fire contained after: ${inc.containedAfterSeconds ?? "—"}s`,
    );
  }
  lines.push(
    "",
    sheetLogged === true
      ? "The final results have been logged to Google Sheets."
      : sheetLogged === false
        ? "Google Sheets logging failed — the row will be retried."
        : "Logging to Google Sheets…",
  );
  return lines.join("\n");
}

export function resolvedRootText(inc: IncidentSnapshot): string {
  if (inc.type === "rain") {
    return [
      "🌧️ *WEATHER INCIDENT — RESOLVED*",
      "",
      `*Incident:* \`${inc.id}\``,
      `*Type:* Heavy Rain`,
      `*Status:* ✅ Resolved`,
      `*Duration:* ${inc.durationSeconds ?? "—"}s · *Loss:* ${money(inc.economicLoss)} · *Peak roads blocked:* ${inc.blockedRoads}`,
      "",
      "See the thread for the full incident timeline.",
    ].join("\n");
  }
  return [
    "🚨 *CITY INCIDENT — RESOLVED*",
    "",
    `*Incident:* \`${inc.id}\``,
    `*Type:* Building Fire`,
    `*Location:* ${inc.targetName ?? "Unknown building"}`,
    `*Status:* ✅ Resolved`,
    `*Duration:* ${inc.durationSeconds ?? "—"}s · *Loss:* ${money(inc.economicLoss)} · *Buildings damaged:* ${inc.damagedBuildings}`,
    "",
    "See the thread for the full incident timeline.",
  ].join("\n");
}

function cap(s: string): string {
  return s.length === 0 ? s : s[0].toUpperCase() + s.slice(1);
}
