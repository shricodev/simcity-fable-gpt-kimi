"use client";

import { useEffect } from "react";
import { incidentSnapshot } from "./disasters";
import { useCityStore } from "./store";

const inFlight = new Set<string>();
let lastSentAt = 0;

export function IncidentReporting() {
  useEffect(() => {
    let disposed = false;
    const flush = async () => {
      if (disposed || Date.now() - lastSentAt < 1800) return;
      const state = useCityStore.getState();
      const incidents = [state.activeIncident, ...state.incidentHistory].filter((incident) => incident !== null);
      for (const incident of incidents) {
        const event = incident.timeline.find((item) => item.externalReportStatus === "pending" && !inFlight.has(item.id));
        if (!event) continue;
        if (!event.id.endsWith(":STARTED") && !incident.slackRootMessageTs) continue;
        inFlight.add(event.id);
        state.updateIncidentReport(event.id, { status: "sending" });
        try {
          const response = await fetch("/api/incidents/report", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ eventId: event.id, eventType: event.type, incident: incidentSnapshot(incident), slackRootMessageTs: incident.slackRootMessageTs }),
          });
          const result = await response.json() as {
            ok?: boolean;
            error?: string;
            slack?: { ok: boolean; messageTs?: string; permalink?: string; error?: string };
            googleSheets?: { ok: boolean; appended?: boolean; duplicatePrevented?: boolean; error?: string };
          };
          const needsSheet = event.type === "INCIDENT_RESOLVED";
          const ok = response.ok && result.slack?.ok === true && (!needsSheet || result.googleSheets?.ok === true);
          useCityStore.getState().updateIncidentReport(event.id, {
            status: ok ? "sent" : "failed",
            error: ok ? undefined : result.error ?? result.slack?.error ?? result.googleSheets?.error ?? "External report failed.",
            slackRootMessageTs: result.slack?.messageTs,
            slackPermalink: result.slack?.permalink,
            sheetLogged: result.googleSheets?.ok && (result.googleSheets.appended || result.googleSheets.duplicatePrevented),
          });
          lastSentAt = Date.now();
        } catch (error) {
          useCityStore.getState().updateIncidentReport(event.id, { status: "failed", error: error instanceof Error ? error.message : "External report failed." });
        } finally {
          inFlight.delete(event.id);
        }
        break;
      }
    };
    const timer = window.setInterval(flush, 900);
    void flush();
    return () => { disposed = true; window.clearInterval(timer); };
  }, []);
  return null;
}
