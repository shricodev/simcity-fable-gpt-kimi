import type { IncidentReportRequest } from "./schemas";

const money = (value: number) => `$${Math.round(value).toLocaleString("en-US")}`;
const label = (type: "rain" | "fire") => type === "rain" ? "Heavy Rain" : "Building Fire";

export function rootMessage(report: IncidentReportRequest) {
  const { incident } = report;
  const icon = incident.type === "rain" ? "🌧️" : "🚨";
  return `${icon} *${incident.type === "rain" ? "SEVERE WEATHER INCIDENT" : "CITY INCIDENT DETECTED"}*

*Incident:* \`${incident.id}\`
*Type:* ${label(incident.type)}
*Severity:* ${incident.severity}
*Status:* Active${incident.targetName ? `\n*Location:* ${incident.targetName}` : ""}
*Started:* ${incident.startedAt}

*Initial impact*
• ${incident.affectedBuildings} building(s) affected
• ${incident.blockedRoads} road closure(s)
• Current estimated loss: ${money(incident.economicLoss)}

Live updates will appear in this thread.`;
}

const updateCopy: Record<IncidentReportRequest["eventType"], string> = {
  INCIDENT_STARTED: "Incident detected.",
  INCIDENT_STATUS_CHANGED: "Incident operations have entered a new stage.",
  ROAD_BLOCKED: "🚧 Road access has been restricted and traffic is rerouting.",
  POWER_DISRUPTED: "⚡ Available power capacity has been reduced.",
  BUILDING_DAMAGED: "🏚️ Building damage has been recorded.",
  RESPONSE_DISPATCHED: "🚒 Emergency response has been dispatched.",
  FIRE_SPREAD: "🔥 Heat damage spread to one nearby building.",
  INCIDENT_CONTAINED: "🧯 The fire is contained. Damage assessment is underway.",
  INCIDENT_RESOLVED: "Incident resolved.",
};

export function updateMessage(report: IncidentReportRequest) {
  const { incident } = report;
  return `${updateCopy[report.eventType]}
*Incident:* \`${incident.id}\` · *Status:* ${incident.status}
Affected: ${incident.affectedBuildings} · Roads blocked: ${incident.blockedRoads} · Loss: ${money(incident.economicLoss)}`;
}

export function finalMessage(report: IncidentReportRequest, sheetLogged: boolean) {
  const { incident } = report;
  const duration = incident.resolvedAt ? Math.max(0, Math.round((Date.parse(incident.resolvedAt) - Date.parse(incident.startedAt)) / 1000)) : 0;
  return `✅ *INCIDENT RESOLVED*

*Incident:* \`${incident.id}\`
*Duration:* ${duration} seconds
*Peak severity:* ${incident.severity}

*Impact*
• Buildings affected: ${incident.affectedBuildings}
• Buildings damaged: ${incident.damagedBuildings}
• Peak roads blocked: ${incident.blockedRoads}
• Population affected: ${incident.populationAffected}
• Power capacity lost: ${incident.powerCapacityLost} MW
• Economic loss: ${money(incident.economicLoss)}
• Happiness change: ${incident.happinessDelta}
${incident.responseTimeSeconds === undefined ? "" : `• Response time: ${incident.responseTimeSeconds} seconds\n`}
${sheetLogged ? "The final results were logged to Google Sheets." : "Google Sheets logging is pending or failed."}`;
}

export function resolvedRoot(report: IncidentReportRequest) {
  return `✅ *RESOLVED · ${label(report.incident.type).toUpperCase()}*
*Incident:* \`${report.incident.id}\` · *Final loss:* ${money(report.incident.economicLoss)}
See the incident thread for the complete response summary.`;
}

export const SHEET_HEADERS = ["Incident ID", "City Name", "Disaster Type", "Peak Severity", "Started At", "Resolved At", "Duration Seconds", "Target or Location", "Buildings Affected", "Buildings Damaged", "Peak Roads Blocked", "Peak Power Capacity Lost", "Population Affected", "Economic Loss", "Happiness Change", "Response Time Seconds", "Final Status", "Slack Permalink", "External Reporting Status"];

export function sheetRow(report: IncidentReportRequest, permalink: string, status: string) {
  const incident = report.incident;
  const duration = incident.resolvedAt ? Math.max(0, Math.round((Date.parse(incident.resolvedAt) - Date.parse(incident.startedAt)) / 1000)) : 0;
  return [incident.id, incident.cityName, incident.type, incident.severity, incident.startedAt, incident.resolvedAt ?? "", duration, incident.targetName ?? incident.targetPosition ?? "Citywide", incident.affectedBuildings, incident.damagedBuildings, incident.blockedRoads, incident.powerCapacityLost, incident.populationAffected, incident.economicLoss, incident.happinessDelta, incident.responseTimeSeconds ?? "", "Resolved", permalink, status];
}
