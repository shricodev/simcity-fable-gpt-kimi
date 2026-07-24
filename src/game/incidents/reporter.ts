"use client";

import { useEffect } from "react";
import { useCityStore } from "../store";
import type { CityIncident, IncidentTimelineEvent } from "./types";

const inFlight = new Set<string>();
let lastSentAt = 0;
let queueRunning = false;

function snapshot(incident: CityIncident) {
  const durationSeconds =
    incident.resolvedAt && incident.status === "resolved"
      ? Math.round((incident.resolvedAt - incident.startedAt) / 1000)
      : undefined;
  return {
    id: incident.id,
    type: incident.type,
    status: incident.status,
    severity: incident.severity,
    cityName: "Metrovale",
    startedAt: new Date(incident.startedAt).toISOString(),
    resolvedAt: incident.resolvedAt ? new Date(incident.resolvedAt).toISOString() : undefined,
    targetName: incident.targetName,
    affectedBuildings: incident.peakAffectedBuildingCount,
    damagedBuildings: incident.damagedBuildingIds.filter((id) => id !== "spread-checked")
      .length,
    blockedRoads: incident.peakBlockedRoadCount,
    powerCapacityLost: incident.peakPowerCapacityLoss,
    populationAffected: incident.populationAffected,
    economicLoss: Math.round(incident.economicLoss),
    happinessDelta: Math.round(incident.happinessMin - incident.happinessAtStart),
    responseTimeSeconds:
      incident.responseArrivedAt !== undefined
        ? Math.round(incident.responseArrivedAt)
        : undefined,
    containedAfterSeconds:
      incident.containedAt !== undefined ? Math.round(incident.containedAt) : undefined,
    durationSeconds,
  };
}

async function sendEvent(incident: CityIncident, ev: IncidentTimelineEvent) {
  const s = useCityStore.getState();
  s.markEventSending(ev.id);
  inFlight.add(ev.id);
  try {
    const res = await fetch("/api/incidents/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId: ev.id,
        eventType: ev.type,
        message: ev.message,
        incident: snapshot(incident),
        slackRootMessageTs: incident.slackRootMessageTs,
        slackPermalink: incident.slackPermalink,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) {
      throw new Error(`Report endpoint failed (${res.status})`);
    }
    const st = useCityStore.getState();
    // Slack is the primary channel for all events; Sheets only for RESOLVED.
    const slackOk = data.slack?.ok;
    const sheetsOk = ev.type !== "INCIDENT_RESOLVED" ? true : data.googleSheets?.ok || data.googleSheets?.duplicatePrevented;
    if (slackOk && sheetsOk) {
      st.markEventSent(ev.id);
      if (ev.type === "INCIDENT_STARTED" && data.slack?.messageTs) {
        st.setSlackRoot(data.slack.messageTs, data.slack?.permalink);
      }
      if (ev.type === "INCIDENT_RESOLVED" && (data.googleSheets?.appended || data.googleSheets?.duplicatePrevented)) {
        st.setSheetLogged();
      }
    } else {
      const err =
        data.slack?.error ?? data.googleSheets?.error ?? data.error ?? "External report failed";
      st.markEventFailed(ev.id, String(err).slice(0, 160));
    }
  } catch (e) {
    useCityStore
      .getState()
      .markEventFailed(ev.id, e instanceof Error ? e.message.slice(0, 160) : "Network error");
  } finally {
    inFlight.delete(ev.id);
  }
}

async function pumpQueue() {
  if (queueRunning) return;
  queueRunning = true;
  try {
    for (;;) {
      const incident = useCityStore.getState().incident;
      if (!incident) return;
      const next = incident.timeline.find(
        (e) => e.externalReportStatus === "pending" && !inFlight.has(e.id),
      );
      if (!next) return;
      // rate-limit external calls so fast simulation can't spam providers
      const wait = Math.max(0, 750 - (Date.now() - lastSentAt));
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      lastSentAt = Date.now();
      await sendEvent(incident, next);
    }
  } finally {
    queueRunning = false;
  }
}

/** Watches the incident timeline and reports pending events to the server. */
export function IncidentReporter() {
  const timeline = useCityStore((s) => s.incident?.timeline);
  useEffect(() => {
    void pumpQueue();
  }, [timeline]);
  return null;
}

/** Requeue failed events (manual retry from the UI). */
export function retryFailedReports() {
  const s = useCityStore.getState();
  if (!s.incident) return;
  const timeline = s.incident.timeline.map((e) =>
    e.externalReportStatus === "failed"
      ? { ...e, externalReportStatus: "pending" as const, error: undefined }
      : e,
  );
  useCityStore.setState({
    incident: { ...s.incident, timeline, reportingError: undefined },
  });
  void pumpQueue();
}
