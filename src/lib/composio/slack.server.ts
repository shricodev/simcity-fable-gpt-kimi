import "server-only";

import { envConfig, executeTool } from "./client.server";
import type { IncidentSnapshot } from "./schemas";
import { finalSummary, resolvedRootText, rootMessage, updateMessage } from "./formatters";
import type { ReportEventType } from "./schemas";

export interface SlackActionResult {
  ok: boolean;
  messageTs?: string;
  permalink?: string;
  skipped?: boolean;
  error?: string;
}

function tsFrom(data: unknown): string | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const d = data as Record<string, unknown>;
  return (d.ts ?? d.message_ts ?? (d.message as Record<string, unknown> | undefined)?.ts) as
    | string
    | undefined;
}

export async function slackApiTest(): Promise<{ ok: boolean; error?: string }> {
  const res = await executeTool("SLACK_API_TEST", {}, {
    connectedAccountId: envConfig().slackAccount,
  });
  return res.ok ? { ok: true } : { ok: false, error: res.error };
}

export async function slackPostRoot(inc: IncidentSnapshot): Promise<SlackActionResult> {
  const cfg = envConfig();
  if (!cfg.slackChannelId) return { ok: false, error: "SLACK_CHANNEL_ID is not configured" };
  const res = await executeTool(
    "SLACK_CHAT_POST_MESSAGE",
    { channel: cfg.slackChannelId, text: rootMessage(inc) },
    { connectedAccountId: cfg.slackAccount },
  );
  if (!res.ok) return { ok: false, error: res.error };
  const ts = tsFrom(res.data);
  if (!ts) return { ok: false, error: "Slack response did not include a message timestamp" };
  const permalink = await slackPermalink(cfg.slackChannelId, ts);
  return { ok: true, messageTs: ts, permalink };
}

export async function slackPostUpdate(
  rootTs: string | undefined,
  eventType: ReportEventType,
  message: string,
  inc: IncidentSnapshot,
): Promise<SlackActionResult> {
  const cfg = envConfig();
  if (!cfg.slackChannelId) return { ok: false, error: "SLACK_CHANNEL_ID is not configured" };
  if (!rootTs) return { ok: false, skipped: true, error: "No Slack root message yet" };
  const res = await executeTool(
    "SLACK_CHAT_POST_MESSAGE",
    {
      channel: cfg.slackChannelId,
      text: updateMessage(eventType, message, inc),
      threadTs: rootTs,
    },
    { connectedAccountId: cfg.slackAccount },
  );
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, messageTs: tsFrom(res.data) };
}

export async function slackPostFinalSummary(
  rootTs: string | undefined,
  inc: IncidentSnapshot,
  sheetLogged: boolean | null,
): Promise<SlackActionResult> {
  const cfg = envConfig();
  if (!cfg.slackChannelId) return { ok: false, error: "SLACK_CHANNEL_ID is not configured" };
  // final thread summary
  if (rootTs) {
    const reply = await executeTool(
      "SLACK_CHAT_POST_MESSAGE",
      {
        channel: cfg.slackChannelId,
        text: finalSummary(inc, sheetLogged),
        threadTs: rootTs,
      },
      { connectedAccountId: cfg.slackAccount },
    );
    if (!reply.ok) return { ok: false, error: reply.error };
    // update the root message status
    const upd = await executeTool(
      "SLACK_UPDATES_A_SLACK_MESSAGE",
      { channel: cfg.slackChannelId, ts: rootTs, text: resolvedRootText(inc) },
      { connectedAccountId: cfg.slackAccount },
    );
    if (!upd.ok) return { ok: false, error: upd.error, messageTs: tsFrom(reply.data) };
    return { ok: true, messageTs: tsFrom(reply.data) ?? rootTs };
  }
  return { ok: false, skipped: true, error: "No Slack root message to update" };
}

export async function slackPermalink(
  channel: string,
  ts: string,
): Promise<string | undefined> {
  const res = await executeTool(
    "SLACK_RETRIEVE_MESSAGE_PERMALINK_URL",
    { channel, ts },
    { connectedAccountId: envConfig().slackAccount },
  );
  if (!res.ok) return undefined;
  const d = res.data as Record<string, unknown> | undefined;
  return (d?.permalink ?? d?.url ?? d?.link) as string | undefined;
}
