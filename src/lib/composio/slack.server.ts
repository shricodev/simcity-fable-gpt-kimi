import "server-only";

import { execute, readString } from "./client.server";
import { getComposioEnv, type ComposioEnv } from "./env.server";

/**
 * Slack access, exclusively through Composio.
 *
 * Tool slugs and argument names were read from the live Composio schemas, not
 * guessed. Three details are easy to get wrong and are worth stating:
 *  - `SLACK_SEND_MESSAGE` (not `SLACK_CHAT_POST_MESSAGE`) has **no `text` argument**
 *    and rejects unknown properties; the body is `markdown_text`.
 *  - The update tool keys the message on `ts`, while the permalink tool uses
 *    `message_ts` for the same value.
 *  - The send response already carries `message_link`, so a permalink call is only a
 *    fallback.
 */

const SLUG = {
  send: "SLACK_SEND_MESSAGE",
  update: "SLACK_UPDATES_A_SLACK_MESSAGE",
  permalink: "SLACK_RETRIEVE_MESSAGE_PERMALINK_URL",
  listChannels: "SLACK_LIST_ALL_CHANNELS",
} as const;

function slackOptions(env: ComposioEnv) {
  return {
    toolkit: "slack" as const,
    connectedAccountId: env.slack.connectedAccountId,
    version: env.slack.toolkitVersion,
  };
}

export type SlackPostResult = {
  ok: boolean;
  ts?: string;
  permalink?: string;
  error?: string;
};

/** Posts a message. Supply `threadTs` to reply inside an existing thread. */
export async function postMessage(
  markdown: string,
  threadTs?: string,
  env: ComposioEnv = getComposioEnv(),
): Promise<SlackPostResult> {
  if (!env.slack.channelId) {
    return { ok: false, error: "SLACK_CHANNEL_ID is not configured." };
  }

  const result = await execute(
    SLUG.send,
    {
      channel: env.slack.channelId,
      markdown_text: markdown,
      ...(threadTs ? { thread_ts: threadTs } : {}),
    },
    slackOptions(env),
    env,
  );

  if (!result.ok) return { ok: false, error: result.error };

  const ts =
    readString(result.data, "ts") ??
    readString(result.data, "message", "ts") ??
    readString(result.data, "message_ts");

  return {
    ok: true,
    ts,
    // Comes back free on send; saves a second round trip in the common case.
    permalink: readString(result.data, "message_link"),
  };
}

/** Rewrites an existing message — used to flip the root to Resolved. */
export async function updateMessage(
  ts: string,
  markdown: string,
  env: ComposioEnv = getComposioEnv(),
): Promise<SlackPostResult> {
  if (!env.slack.channelId) {
    return { ok: false, error: "SLACK_CHANNEL_ID is not configured." };
  }

  const result = await execute(
    SLUG.update,
    {
      channel: env.slack.channelId,
      ts,
      markdown_text: markdown,
    },
    slackOptions(env),
    env,
  );

  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, ts: readString(result.data, "ts") ?? ts };
}

/** Fallback permalink lookup. Requires a channel **ID**, not a name. */
export async function getPermalink(
  ts: string,
  env: ComposioEnv = getComposioEnv(),
): Promise<string | undefined> {
  if (!env.slack.channelId) return undefined;
  const result = await execute(
    SLUG.permalink,
    { channel: env.slack.channelId, message_ts: ts },
    slackOptions(env),
    env,
  );
  if (!result.ok) return undefined;
  return readString(result.data, "permalink");
}

export type SlackHealth = {
  connected: boolean;
  channelAccessible: boolean;
  error?: string;
};

/**
 * Read-only connectivity probe. Lists the channels the connected account can see and
 * looks for the configured one. It never posts a message.
 */
export async function checkSlackHealth(
  env: ComposioEnv = getComposioEnv(),
): Promise<SlackHealth> {
  if (!env.slack.channelId) {
    return {
      connected: false,
      channelAccessible: false,
      error: "SLACK_CHANNEL_ID is not configured.",
    };
  }

  const result = await execute(
    SLUG.listChannels,
    {
      // The schema default for `limit` is 1, so it must always be supplied.
      limit: 1000,
      types: "public_channel,private_channel",
      exclude_archived: true,
    },
    slackOptions(env),
    env,
  );

  if (!result.ok) {
    return { connected: false, channelAccessible: false, error: result.error };
  }

  const channels = extractChannels(result.data);
  const target = env.slack.channelId;
  const found = channels.some(
    (c) => c.id === target || (c.name && c.name === target.replace(/^#/, "")),
  );

  return {
    connected: true,
    channelAccessible: found,
    error: found
      ? undefined
      : "The connected Slack app cannot see this channel. If it is private, invite the app to it.",
  };
}

type ChannelLike = { id?: string; name?: string };

function extractChannels(data: Record<string, unknown>): ChannelLike[] {
  // The payload has moved between shapes across toolkit versions; accept both.
  const candidates = [data.channels, (data.data as Record<string, unknown>)?.channels];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate.filter(
        (c): c is ChannelLike => typeof c === "object" && c !== null,
      );
    }
  }
  return [];
}
