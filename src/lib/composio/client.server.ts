import "server-only";
import { Composio } from "@composio/core";

export const TOOLKIT_VERSIONS = {
  slack: process.env.COMPOSIO_SLACK_TOOLKIT_VERSION || "20260702_00",
  googlesheets: process.env.COMPOSIO_GOOGLESHEETS_TOOLKIT_VERSION || "20260714_00",
} as const;

export function integrationConfig() {
  return {
    apiKey: process.env.COMPOSIO_API_KEY?.trim() || "",
    userId: process.env.COMPOSIO_USER_ID?.trim() || "",
    slackAccountId: process.env.COMPOSIO_SLACK_CONNECTED_ACCOUNT_ID?.trim() || "",
    sheetsAccountId: process.env.COMPOSIO_GOOGLESHEETS_CONNECTED_ACCOUNT_ID?.trim() || "",
    slackChannelId: process.env.SLACK_CHANNEL_ID?.trim() || "",
    spreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() || "",
    sheetRange: process.env.GOOGLE_SHEETS_RANGE?.trim() || "",
  };
}

let client: Composio | undefined;
export function composioClient() {
  const config = integrationConfig();
  if (!config.apiKey) throw new Error("Composio API key is missing.");
  client ??= new Composio({ apiKey: config.apiKey, toolkitVersions: TOOLKIT_VERSIONS, allowTracking: false });
  return client;
}

const schemaCache = new Map<string, Promise<Set<string>>>();
async function argumentNames(slug: string) {
  if (!schemaCache.has(slug)) schemaCache.set(slug, composioClient().tools.getRawComposioToolBySlug(slug).then((tool) => {
    const schema = tool.inputParameters as { properties?: Record<string, unknown> } | undefined;
    return new Set(Object.keys(schema?.properties ?? {}));
  }));
  return schemaCache.get(slug)!;
}

export type ArgumentValue = { names: string[]; value: unknown; optional?: boolean };

export async function executeTool(slug: string, values: ArgumentValue[], connectedAccountId?: string) {
  const config = integrationConfig();
  if (!config.userId) throw new Error("Composio user ID is missing.");
  const names = await argumentNames(slug);
  const args: Record<string, unknown> = {};
  values.forEach(({ names: candidates, value, optional }) => {
    const selected = candidates.find((candidate) => names.has(candidate));
    if (selected) args[selected] = value;
    else if (!optional) throw new Error(`${slug} schema does not expose ${candidates.join("/")}.`);
  });
  const result = await composioClient().tools.execute(slug, { userId: config.userId, connectedAccountId: connectedAccountId || undefined, arguments: args }, { signal: AbortSignal.timeout(15_000) });
  if (!result.successful) throw new Error(result.error || `${slug} failed.`);
  return result.data;
}

export async function resolveAccount(toolkit: "slack" | "googlesheets", configuredId: string) {
  const composio = composioClient();
  if (configuredId) {
    const account = await composio.connectedAccounts.get(configuredId, { signal: AbortSignal.timeout(10_000) });
    if (account.status !== "ACTIVE" || account.toolkit.slug !== toolkit) throw new Error(`Configured ${toolkit} account is not active.`);
    return account.id;
  }
  const config = integrationConfig();
  const accounts = await composio.connectedAccounts.list({ userIds: [config.userId], toolkitSlugs: [toolkit], statuses: ["ACTIVE"], limit: 10 }, { signal: AbortSignal.timeout(10_000) });
  const account = accounts.items[0];
  if (!account) throw new Error(`${toolkit === "slack" ? "Slack" : "Google Sheets"} account is not connected.`);
  return account.id;
}

export function findString(value: unknown, keys: string[]): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  for (const [key, child] of Object.entries(value)) if (keys.includes(key) && typeof child === "string") return child;
  for (const child of Object.values(value)) { const result = findString(child, keys); if (result) return result; }
  return undefined;
}

export function findRows(value: unknown): unknown[][] {
  if (Array.isArray(value) && value.every((item) => Array.isArray(item))) return value as unknown[][];
  if (value && typeof value === "object") for (const child of Object.values(value)) { const result = findRows(child); if (result.length) return result; }
  return [];
}

