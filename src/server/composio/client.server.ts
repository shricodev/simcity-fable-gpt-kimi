import "server-only";
import { Composio } from "@composio/core";
import { readIntegrationEnv } from "@/server/env";

let client: Composio | null = null;

/** Lazy server-only Composio client. Toolkit versions can be pinned via env. */
export function getComposio(): Composio {
  if (client) return client;
  const { env } = readIntegrationEnv();
  const toolkitVersions: Record<string, string> = {};
  if (env.slackToolkitVersion) toolkitVersions.slack = env.slackToolkitVersion;
  if (env.sheetsToolkitVersion) toolkitVersions.googlesheets = env.sheetsToolkitVersion;
  client = new Composio({
    apiKey: env.apiKey,
    ...(Object.keys(toolkitVersions).length ? { toolkitVersions } : {}),
  });
  return client;
}

export interface ToolResult {
  ok: boolean;
  data: Record<string, unknown>;
  error?: string;
}

/**
 * Execute one Composio tool with a hard timeout. Never throws; never retries
 * automatically (a timeout may have landed the write — blind retries could
 * duplicate Slack messages or sheet rows).
 */
export async function executeTool(
  slug: string,
  args: Record<string, unknown>,
  opts?: { connectedAccountId?: string; timeoutMs?: number },
): Promise<ToolResult> {
  const { env } = readIntegrationEnv();
  if (!env.apiKey || !env.userId) {
    return { ok: false, data: {}, error: "Composio API key or user id is not configured." };
  }
  const timeoutMs = opts?.timeoutMs ?? 15_000;
  // Use the pinned toolkit version when configured; otherwise the SDK resolves
  // "latest", which requires dangerouslySkipVersionCheck for manual execution.
  const pinned = slug.startsWith("SLACK_")
    ? env.slackToolkitVersion
    : slug.startsWith("GOOGLESHEETS_")
      ? env.sheetsToolkitVersion
      : undefined;
  try {
    const exec = getComposio().tools.execute(slug, {
      userId: env.userId,
      arguments: args,
      ...(pinned ? { version: pinned } : { dangerouslySkipVersionCheck: true }),
      ...(opts?.connectedAccountId ? { connectedAccountId: opts.connectedAccountId } : {}),
    });
    const res = await Promise.race([
      exec,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Composio call ${slug} timed out after ${timeoutMs}ms`)), timeoutMs),
      ),
    ]);
    if (!res.successful) {
      return { ok: false, data: res.data ?? {}, error: res.error ?? `${slug} failed` };
    }
    return { ok: true, data: res.data ?? {} };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[composio] ${slug} error:`, msg);
    return { ok: false, data: {}, error: msg };
  }
}
