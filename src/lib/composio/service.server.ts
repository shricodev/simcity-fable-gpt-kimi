import "server-only";
import { executeTool, findRows, findString, integrationConfig, resolveAccount } from "./client.server";
import { finalMessage, resolvedRoot, rootMessage, sheetRow, SHEET_HEADERS, updateMessage } from "./formatters";
import type { IncidentReportRequest } from "./schemas";

const eventLocks = new Map<string, Promise<IncidentReportResult>>();

type ProviderResult = { ok: boolean; messageTs?: string; permalink?: string; error?: string };
export type IncidentReportResult = {
  ok: boolean; eventId: string; incidentId: string; error?: string;
  slack?: ProviderResult;
  googleSheets?: { ok: boolean; appended?: boolean; duplicatePrevented?: boolean; error?: string };
};

const channelArg = (channel: string) => ({ names: ["channel", "channel_id", "channelId"], value: channel });
const textArg = (text: string) => ({ names: ["text", "message"], value: text });

async function findExistingRoot(accountId: string, channel: string, incidentId: string) {
  try {
    const data = await executeTool("SLACK_FETCH_CONVERSATION_HISTORY", [channelArg(channel), { names: ["limit"], value: 100, optional: true }], accountId);
    const visit = (value: unknown): string | undefined => {
      if (!value || typeof value !== "object") return undefined;
      if (!Array.isArray(value)) {
        const object = value as Record<string, unknown>;
        if (typeof object.text === "string" && object.text.includes(incidentId)) return findString(object, ["ts", "message_ts", "timestamp"]);
      }
      for (const child of Object.values(value)) { const found = visit(child); if (found) return found; }
      return undefined;
    };
    return visit(data);
  } catch { return undefined; }
}

async function postSlack(report: IncidentReportRequest, accountId: string, rootTs?: string) {
  const config = integrationConfig();
  if (report.eventType === "INCIDENT_STARTED") {
    const existing = await findExistingRoot(accountId, config.slackChannelId, report.incident.id);
    if (existing) return { ts: existing };
    const data = await executeTool("SLACK_CHAT_POST_MESSAGE", [channelArg(config.slackChannelId), textArg(rootMessage(report))], accountId);
    const ts = findString(data, ["ts", "message_ts", "messageTs", "timestamp"]);
    if (!ts) throw new Error("Slack accepted the request but did not return a message timestamp.");
    return { ts };
  }
  if (!rootTs) throw new Error("Slack root message is not available yet.");
  const message = updateMessage(report);
  if (!await threadContains(accountId, config.slackChannelId, rootTs, message)) await executeTool("SLACK_CHAT_POST_MESSAGE", [channelArg(config.slackChannelId), textArg(message), { names: ["thread_ts", "threadTs", "thread_timestamp"], value: rootTs }], accountId);
  return { ts: rootTs };
}

async function threadContains(accountId: string, channel: string, rootTs: string, message: string) {
  try {
    const data = await executeTool("SLACK_FETCH_MESSAGE_THREAD_FROM_A_CONVERSATION", [channelArg(channel), { names: ["ts", "message_ts", "thread_ts", "threadTs"], value: rootTs }], accountId);
    const compact = message.replaceAll(/\s+/g, " ").slice(0, 100);
    return JSON.stringify(data).replaceAll(/\\n|\s+/g, " ").includes(compact);
  } catch { return false; }
}

async function getPermalink(accountId: string, channel: string, ts: string) {
  const data = await executeTool("SLACK_RETRIEVE_MESSAGE_PERMALINK_URL", [channelArg(channel), { names: ["message_ts", "messageTs", "ts"], value: ts }], accountId);
  return findString(data, ["permalink", "url"]) ?? "";
}

const spreadsheetArg = (id: string) => ({ names: ["spreadsheetId", "spreadsheet_id", "spreadsheet"], value: id });
const rangeArg = (range: string) => ({ names: ["range", "range_name"], value: range });

async function incidentExists(accountId: string, incidentId: string) {
  const config = integrationConfig();
  const tab = config.sheetRange.split("!")[0];
  const data = await executeTool("GOOGLESHEETS_VALUES_GET", [spreadsheetArg(config.spreadsheetId), rangeArg(`${tab}!A:A`)], accountId);
  return findRows(data).some((row) => String(row[0] ?? "") === incidentId);
}

async function ensureSheet(accountId: string) {
  const config = integrationConfig();
  const tab = config.sheetRange.split("!")[0];
  const namesData = await executeTool("GOOGLESHEETS_GET_SHEET_NAMES", [spreadsheetArg(config.spreadsheetId)], accountId);
  if (JSON.stringify(namesData).includes(`"${tab}"`)) return;
  await executeTool("GOOGLESHEETS_ADD_SHEET", [spreadsheetArg(config.spreadsheetId), { names: ["title", "sheet_name", "sheetName"], value: tab }], accountId);
  await executeTool("GOOGLESHEETS_VALUES_UPDATE", [spreadsheetArg(config.spreadsheetId), rangeArg(`${tab}!A1:S1`), { names: ["values"], value: [SHEET_HEADERS] }, { names: ["valueInputOption", "value_input_option"], value: "RAW" }], accountId);
}

async function appendIncident(accountId: string, report: IncidentReportRequest, permalink: string) {
  const config = integrationConfig();
  await ensureSheet(accountId);
  if (await incidentExists(accountId, report.incident.id)) return { ok: true, duplicatePrevented: true };
  try {
    await executeTool("GOOGLESHEETS_SPREADSHEETS_VALUES_APPEND", [spreadsheetArg(config.spreadsheetId), rangeArg(config.sheetRange), { names: ["values"], value: [sheetRow(report, permalink, "complete")] }, { names: ["valueInputOption", "value_input_option"], value: "RAW" }, { names: ["insertDataOption", "insert_data_option"], value: "INSERT_ROWS", optional: true }], accountId);
    return { ok: true, appended: true };
  } catch (error) {
    if (await incidentExists(accountId, report.incident.id)) return { ok: true, duplicatePrevented: true };
    throw error;
  }
}

async function performReport(report: IncidentReportRequest): Promise<IncidentReportResult> {
  const config = integrationConfig();
  const result: IncidentReportResult = { ok: false, eventId: report.eventId, incidentId: report.incident.id };
  let slackAccount = ""; let rootTs = report.slackRootMessageTs; let permalink = "";
  try {
    slackAccount = await resolveAccount("slack", config.slackAccountId);
    const slack = await postSlack(report, slackAccount, rootTs); rootTs = slack.ts;
    result.slack = { ok: true, messageTs: rootTs };
  } catch (error) { result.slack = { ok: false, messageTs: rootTs, error: error instanceof Error ? error.message : "Slack reporting failed." }; }

  if (report.eventType === "INCIDENT_RESOLVED") {
    if (slackAccount && rootTs) {
      try { permalink = await getPermalink(slackAccount, config.slackChannelId, rootTs); if (result.slack) result.slack.permalink = permalink; }
      catch (error) { if (result.slack) result.slack.error = error instanceof Error ? error.message : "Slack permalink failed."; }
    }
    try {
      const sheetsAccount = await resolveAccount("googlesheets", config.sheetsAccountId);
      result.googleSheets = await appendIncident(sheetsAccount, report, permalink);
    } catch (error) { result.googleSheets = { ok: false, error: error instanceof Error ? error.message : "Google Sheets logging failed." }; }
    if (slackAccount && rootTs) {
      try {
        const summary = finalMessage(report, result.googleSheets?.ok === true);
        if (!await threadContains(slackAccount, config.slackChannelId, rootTs, summary)) await executeTool("SLACK_CHAT_POST_MESSAGE", [channelArg(config.slackChannelId), textArg(summary), { names: ["thread_ts", "threadTs", "thread_timestamp"], value: rootTs }], slackAccount);
        await executeTool("SLACK_UPDATES_A_SLACK_MESSAGE", [channelArg(config.slackChannelId), { names: ["ts", "message_ts", "messageTs"], value: rootTs }, textArg(resolvedRoot(report))], slackAccount);
        result.slack = { ...result.slack, ok: true, messageTs: rootTs, permalink };
      } catch (error) { result.slack = { ...result.slack, ok: false, messageTs: rootTs, permalink, error: error instanceof Error ? error.message : "Final Slack update failed." }; }
    }
  }
  result.ok = result.slack?.ok === true && (report.eventType !== "INCIDENT_RESOLVED" || result.googleSheets?.ok === true);
  if (!result.ok) result.error = result.slack?.error ?? result.googleSheets?.error ?? "External reporting failed.";
  return result;
}

export function reportIncident(report: IncidentReportRequest) {
  const existing = eventLocks.get(report.eventId);
  if (existing) return existing;
  const promise = performReport(report).finally(() => windowCleanup(report.eventId));
  eventLocks.set(report.eventId, promise);
  return promise;
}

function windowCleanup(eventId: string) { setTimeout(() => eventLocks.delete(eventId), 60_000); }

export async function integrationHealth() {
  const config = integrationConfig();
  const result = {
    configured: Boolean(config.apiKey && config.userId && config.slackChannelId && config.spreadsheetId && config.sheetRange),
    slack: { configured: Boolean(config.apiKey && config.userId && config.slackChannelId), connected: false, channelAccessible: false, error: undefined as string | undefined },
    googleSheets: { configured: Boolean(config.apiKey && config.userId && config.spreadsheetId && config.sheetRange), connected: false, spreadsheetAccessible: false, sheetAvailable: false, error: undefined as string | undefined },
  };
  if (!result.configured) return result;
  try {
    const account = await resolveAccount("slack", config.slackAccountId); result.slack.connected = true;
    await executeTool("SLACK_API_TEST", [], account);
    await executeTool("SLACK_RETRIEVE_CONVERSATION_INFORMATION", [channelArg(config.slackChannelId)], account);
    result.slack.channelAccessible = true;
  } catch (error) { result.slack.error = error instanceof Error ? error.message : "Slack health check failed."; }
  try {
    const account = await resolveAccount("googlesheets", config.sheetsAccountId); result.googleSheets.connected = true;
    await executeTool("GOOGLESHEETS_GET_SPREADSHEET_INFO", [spreadsheetArg(config.spreadsheetId)], account); result.googleSheets.spreadsheetAccessible = true;
    const names = await executeTool("GOOGLESHEETS_GET_SHEET_NAMES", [spreadsheetArg(config.spreadsheetId)], account);
    result.googleSheets.sheetAvailable = JSON.stringify(names).includes(`"${config.sheetRange.split("!")[0]}"`);
    if (!result.googleSheets.sheetAvailable) result.googleSheets.error = `Sheet tab ${config.sheetRange.split("!")[0]} does not exist yet.`;
  } catch (error) { result.googleSheets.error = error instanceof Error ? error.message : "Google Sheets health check failed."; }
  return result;
}
