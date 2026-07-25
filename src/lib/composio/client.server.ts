import "server-only";

import { Composio } from "@composio/core";
import { getComposioEnv, type ComposioEnv } from "./env.server";

/**
 * Server-only Composio client.
 *
 * Verified against the shipped type definitions of `@composio/core@0.14.0`:
 *  - `new Composio({ apiKey, toolkitVersions })`, where `toolkitVersions` is
 *    `Record<toolkit, "latest" | "YYYYMMDD_NN">`.
 *  - `tools.execute(slug, { userId, arguments, connectedAccountId?, version?,
 *    dangerouslySkipVersionCheck? })`.
 *  - The response is `{ data, error, successful, logId? }`.
 *
 * Toolkit versions: the SDK refuses a manual `tools.execute` when the version
 * resolves to "latest" unless the caller opts out explicitly. Since the correct pin
 * for a given Composio project cannot be known from here, versions are read from the
 * environment when supplied and pinned; when they are absent we opt out of the check
 * so the integration still works out of the box, and the health endpoint reports
 * that the toolkits are unpinned.
 */

let cached: { client: Composio; apiKey: string } | null = null;

export function getComposioClient(env: ComposioEnv = getComposioEnv()): Composio | null {
  if (!env.apiKey) return null;
  if (cached && cached.apiKey === env.apiKey) return cached.client;

  const toolkitVersions: Record<string, string> = {};
  if (env.slack.toolkitVersion) toolkitVersions.slack = env.slack.toolkitVersion;
  if (env.sheets.toolkitVersion) {
    toolkitVersions.googlesheets = env.sheets.toolkitVersion;
  }

  const client = new Composio({
    apiKey: env.apiKey,
    ...(Object.keys(toolkitVersions).length > 0 ? { toolkitVersions } : {}),
  });

  cached = { client, apiKey: env.apiKey };
  return client;
}

export type ToolResult = {
  ok: boolean;
  data: Record<string, unknown>;
  error?: string;
};

export type ExecuteOptions = {
  toolkit: "slack" | "googlesheets";
  connectedAccountId?: string;
  version?: string;
};

/**
 * Thin wrapper around `tools.execute` that normalises success and error handling so
 * callers never have to guess whether a failure was thrown or returned.
 */
export async function execute(
  slug: string,
  args: Record<string, unknown>,
  options: ExecuteOptions,
  env: ComposioEnv = getComposioEnv(),
): Promise<ToolResult> {
  const client = getComposioClient(env);
  if (!client) {
    return { ok: false, data: {}, error: "COMPOSIO_API_KEY is not configured." };
  }

  try {
    const response = await client.tools.execute(slug, {
      userId: env.userId,
      arguments: args,
      ...(options.connectedAccountId
        ? { connectedAccountId: options.connectedAccountId }
        : {}),
      ...(options.version
        ? { version: options.version }
        : { dangerouslySkipVersionCheck: true }),
    });

    if (!response.successful) {
      return {
        ok: false,
        data: (response.data ?? {}) as Record<string, unknown>,
        error: response.error ?? `${slug} did not succeed.`,
      };
    }
    return { ok: true, data: (response.data ?? {}) as Record<string, unknown> };
  } catch (err) {
    return { ok: false, data: {}, error: describeError(err, slug) };
  }
}

/**
 * Turns an SDK error into something a player can act on, without leaking a token or
 * dumping a raw provider payload into the game UI.
 */
export function describeError(err: unknown, context: string): string {
  if (err instanceof Error) {
    const message = err.message.replace(/\s+/g, " ").trim();
    if (/api ?key/i.test(message)) return "Composio API key is missing or invalid.";
    if (/not found/i.test(message) && /connected ?account/i.test(message)) {
      return "No active connected account for this toolkit.";
    }
    if (/version/i.test(message) && /toolkit/i.test(message)) {
      return "Toolkit version is not available. Pin a valid version in the environment.";
    }
    return message.slice(0, 240);
  }
  return `${context} failed.`;
}

/** Narrows an unknown value from a tool response to a string. */
export function readString(
  source: Record<string, unknown> | undefined,
  ...path: string[]
): string | undefined {
  let node: unknown = source;
  for (const key of path) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return typeof node === "string" && node.length > 0 ? node : undefined;
}

export function readNumber(
  source: Record<string, unknown> | undefined,
  ...path: string[]
): number | undefined {
  let node: unknown = source;
  for (const key of path) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return typeof node === "number" ? node : undefined;
}
