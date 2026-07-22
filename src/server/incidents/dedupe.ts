import "server-only";

/**
 * In-memory idempotency fast path. NOTE: this state is wiped by dev-server
 * restarts/HMR — it is only the first line of defense. Durable guards are:
 * the client echoing the known Slack root ts, the client's sent-event set,
 * and the read-before-append incident-id check against the sheet itself.
 */
const handledEvents = new Map<string, { ok: boolean }>();
const rootTsByIncident = new Map<string, string>();
const permalinkByIncident = new Map<string, string>();
const sheetLoggedIncidents = new Set<string>();

export const dedupe = {
  hasEvent: (eventId: string) => handledEvents.get(eventId)?.ok === true,
  markEvent: (eventId: string, ok: boolean) => {
    // Only successful events are cached — failures stay retryable.
    if (ok) handledEvents.set(eventId, { ok });
  },
  rootTs: (incidentId: string) => rootTsByIncident.get(incidentId),
  setRootTs: (incidentId: string, ts: string) => rootTsByIncident.set(incidentId, ts),
  permalink: (incidentId: string) => permalinkByIncident.get(incidentId),
  setPermalink: (incidentId: string, url: string) => permalinkByIncident.set(incidentId, url),
  sheetLogged: (incidentId: string) => sheetLoggedIncidents.has(incidentId),
  markSheetLogged: (incidentId: string) => sheetLoggedIncidents.add(incidentId),
};
