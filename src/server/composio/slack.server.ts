import "server-only";
import { executeTool, type ToolResult } from "@/server/composio/client.server";
import { readIntegrationEnv } from "@/server/env";

// Tool slugs verified against the live Composio Slack toolkit schemas.
const POST_MESSAGE = "SLACK_CHAT_POST_MESSAGE";
const UPDATE_MESSAGE = "SLACK_UPDATES_A_SLACK_MESSAGE";
const GET_PERMALINK = "SLACK_RETRIEVE_MESSAGE_PERMALINK_URL";
const CONVERSATION_INFO = "SLACK_RETRIEVE_CONVERSATION_INFORMATION";

function accountOpts() {
  const { env } = readIntegrationEnv();
  return env.slackAccountId ? { connectedAccountId: env.slackAccountId } : undefined;
}

function extractTs(data: Record<string, unknown>): string | undefined {
  if (typeof data.ts === "string") return data.ts;
  const msg = data.message as Record<string, unknown> | undefined;
  if (msg && typeof msg.ts === "string") return msg.ts;
  return undefined;
}

/** Post the incident root message; returns its ts. */
export async function postRootMessage(markdown: string): Promise<{ ok: boolean; ts?: string; error?: string }> {
  const { env } = readIntegrationEnv();
  const res = await executeTool(POST_MESSAGE, { channel: env.slackChannelId, markdown_text: markdown }, accountOpts());
  if (!res.ok) return { ok: false, error: res.error };
  const ts = extractTs(res.data);
  return ts ? { ok: true, ts } : { ok: false, error: "Slack response contained no message ts." };
}

/** Post an update into the root message's thread. */
export async function postThreadReply(rootTs: string, markdown: string): Promise<{ ok: boolean; error?: string }> {
  const { env } = readIntegrationEnv();
  const res = await executeTool(
    POST_MESSAGE,
    { channel: env.slackChannelId, markdown_text: markdown, thread_ts: rootTs },
    accountOpts(),
  );
  return { ok: res.ok, error: res.error };
}

/** Rewrite the root message (e.g. mark it Resolved). */
export async function updateRootMessage(rootTs: string, markdown: string): Promise<{ ok: boolean; error?: string }> {
  const { env } = readIntegrationEnv();
  const res = await executeTool(
    UPDATE_MESSAGE,
    { channel: env.slackChannelId, ts: rootTs, markdown_text: markdown },
    accountOpts(),
  );
  return { ok: res.ok, error: res.error };
}

/** Best-effort permalink retrieval (requires a channel ID, not a name). */
export async function getPermalink(rootTs: string): Promise<string | undefined> {
  const { env } = readIntegrationEnv();
  if (!env.slackChannelId || !/^[CDG]/.test(env.slackChannelId)) return undefined;
  const res = await executeTool(GET_PERMALINK, { channel: env.slackChannelId, message_ts: rootTs }, accountOpts());
  const link = res.ok ? res.data.permalink : undefined;
  return typeof link === "string" ? link : undefined;
}

/** Read-only channel probe for the health check (never posts). */
export async function checkChannelAccess(): Promise<{ ok: boolean; error?: string }> {
  const { env } = readIntegrationEnv();
  if (!env.slackChannelId) return { ok: false, error: "SLACK_CHANNEL_ID is not configured." };
  const res: ToolResult = await executeTool(CONVERSATION_INFO, { channel: env.slackChannelId }, accountOpts());
  if (!res.ok) return { ok: false, error: res.error };
  const ch = res.data.channel as Record<string, unknown> | undefined;
  if (ch?.is_archived) return { ok: false, error: "Slack channel is archived." };
  return { ok: true };
}
