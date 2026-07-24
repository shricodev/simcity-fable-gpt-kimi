"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  CheckCircle2,
  CloudRain,
  CloudSun,
  Flame,
  PlugZap,
  RefreshCw,
  Siren,
  Table2,
  XCircle,
} from "lucide-react";
import { useCityStore } from "../store";
import { retryFailedReports } from "../incidents/reporter";
import type { IncidentStatus } from "../incidents/types";

interface Health {
  configured: boolean;
  slack: { configured: boolean; connected: boolean; error?: string };
  googleSheets: { configured: boolean; connected: boolean; sheetAvailable: boolean; error?: string };
}

const STATUS_LABEL: Record<IncidentStatus, string> = {
  detected: "Detected",
  active: "Active",
  escalating: "Escalating",
  responding: "Responding",
  contained: "Contained",
  recovering: "Recovering",
  resolved: "Resolved",
};

export function EmergencyPanel() {
  const incident = useCityStore((s) => s.incident);
  const triggerRain = useCityStore((s) => s.triggerRain);
  const triggerFire = useCityStore((s) => s.triggerFire);
  const selection = useCityStore((s) => s.selection);
  const [health, setHealth] = useState<Health | null>(null);
  const [healthNonce, setHealthNonce] = useState(0);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const res = await fetch("/api/integrations/health");
        const json = await res.json();
        if (!ignore) setHealth(json);
      } catch {
        if (!ignore) setHealth(null);
      }
    })();
    return () => {
      ignore = true;
    };
  }, [healthNonce]);

  // refresh health when an incident finishes reporting
  const reporting = incident?.timeline.some(
    (e) => e.externalReportStatus === "pending" || e.externalReportStatus === "sending",
  );
  const wasReporting = useRef(false);
  useEffect(() => {
    if (wasReporting.current && !reporting) {
      const id = requestAnimationFrame(() => setHealthNonce((n) => n + 1));
      return () => cancelAnimationFrame(id);
    }
    wasReporting.current = Boolean(reporting);
  }, [reporting]);

  const active = incident && incident.status !== "resolved";
  const selectedBuilding = selection?.type === "building";

  return (
    <aside className="emergency panel">
      <div className="em-header">
        <span className="em-title">
          <Siren size={14} color="#fca5a5" /> Emergency Ops
        </span>
        <button
          className="icon-btn em-refresh"
          onClick={() => setHealthNonce((n) => n + 1)}
          data-tip="Re-check integration status"
        >
          <RefreshCw size={12} />
        </button>
      </div>

      <div className="em-integrations">
        <IntegrationDot
          ok={health?.slack.connected}
          label="Slack"
          error={health?.slack.error}
          icon={<PlugZap size={11} />}
        />
        <IntegrationDot
          ok={health?.googleSheets.connected && health?.googleSheets.sheetAvailable}
          warn={health?.googleSheets.connected && !health?.googleSheets.sheetAvailable}
          label="Sheets"
          error={health?.googleSheets.error}
          icon={<Table2 size={11} />}
        />
      </div>

      {!active && (
        <div className="em-triggers">
          <button className="em-btn rain" onClick={triggerRain}>
            <CloudRain size={16} />
            <span>Heavy Rain</span>
          </button>
          <button className="em-btn fire" onClick={triggerFire} data-tip={selectedBuilding ? "Ignite the selected building" : "Auto-select a building"}>
            <Flame size={16} />
            <span>Building Fire</span>
          </button>
          <div className="em-hint">
            {selectedBuilding
              ? "Fire will target the selected building"
              : "Fire auto-targets a developed building"}
          </div>
        </div>
      )}

      {active && (
        <div className="em-triggers">
          <button className="em-btn rain" disabled data-tip="An incident is already active">
            <CloudRain size={16} />
            <span>Heavy Rain</span>
          </button>
          <button className="em-btn fire" disabled data-tip="An incident is already active">
            <Flame size={16} />
            <span>Building Fire</span>
          </button>
        </div>
      )}

      {incident && <IncidentCard key={incident.id} />}
    </aside>
  );
}

function IntegrationDot({
  ok,
  warn,
  label,
  error,
  icon,
}: {
  ok?: boolean;
  warn?: boolean;
  label: string;
  error?: string;
  icon: React.ReactNode;
}) {
  const cls = ok ? "ok" : warn ? "warn" : "bad";
  return (
    <span className={`em-integration ${cls}`} data-tip={error ?? `${label} integration`}>
      {icon} {label}
      {ok ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
    </span>
  );
}

function IncidentCard() {
  const incident = useCityStore((s) => s.incident)!;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (incident.status === "resolved") return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [incident.status]);

  const elapsed = Math.max(
    0,
    Math.round(((incident.resolvedAt ?? now) - incident.startedAt) / 1000),
  );
  const isRain = incident.type === "rain";
  const resolved = incident.status === "resolved";
  const damaged = incident.damagedBuildingIds.filter((id) => id !== "spread-checked").length;
  const failedReports = incident.timeline.filter((e) => e.externalReportStatus === "failed");
  const pendingReports = incident.timeline.filter(
    (e) => e.externalReportStatus === "pending" || e.externalReportStatus === "sending",
  );

  const truck = incident.responseVehicle;
  const responseLine = truck
    ? truck.status === "enroute"
      ? `Engine en route (${Math.floor(truck.progress)}/${truck.path.length - 1} segments)`
      : truck.status === "onsite"
        ? "Engine on scene — suppressing"
        : truck.status === "returning"
          ? "Engine returning to station"
          : "Response complete"
    : incident.responseDispatchedAt
      ? "Response requested…"
      : "Awaiting dispatch…";

  return (
    <div className={`em-incident ${isRain ? "rain" : "fire"} ${resolved ? "resolved" : ""}`}>
      <div className="em-incident-head">
        <span className={`em-type ${isRain ? "rain" : "fire"}`}>
          {isRain ? <CloudRain size={14} /> : <Flame size={14} />}
          {isRain ? "Heavy Rain" : "Building Fire"}
        </span>
        <span className={`em-status st-${incident.status}`}>
          {resolved ? <CheckCircle2 size={11} /> : <Activity size={11} />}
          {STATUS_LABEL[incident.status]}
        </span>
      </div>
      <div className="em-id" title={incident.id}>
        {incident.id}
      </div>
      <div className="em-sub">
        Severity {incident.severity} · {elapsed}s elapsed
        {incident.targetName ? ` · ${incident.targetName}` : ""}
      </div>

      <div className="em-metrics">
        <Metric label="Affected" value={incident.peakAffectedBuildingCount} />
        <Metric label="Damaged" value={damaged} />
        <Metric label="Roads blocked" value={incident.blockedRoadIds.length} peak={incident.peakBlockedRoadCount} />
        <Metric label="Power lost" value={`${incident.peakPowerCapacityLoss} MW`} />
        <Metric label="Pop. affected" value={incident.populationAffected} />
        <Metric label="Loss" value={`$${Math.round(incident.economicLoss).toLocaleString()}`} accent />
      </div>

      {!isRain && !resolved && <div className="em-response">{responseLine}</div>}

      <div className="em-timeline">
        {incident.timeline.slice(-6).map((e) => (
          <div key={e.id} className="em-event">
            <span className={`em-dot ${e.externalReportStatus}`} />
            <span className="em-event-text">{e.message}</span>
          </div>
        ))}
      </div>

      <div className="em-reporting">
        {pendingReports.length > 0 && (
          <span className="em-report pending">
            <RefreshCw size={10} className="spin" /> Reporting… ({pendingReports.length})
          </span>
        )}
        {incident.slackRootMessageTs && (
          <span className="em-report ok">
            <PlugZap size={10} /> Slack thread live
          </span>
        )}
        {incident.sheetLogged && (
          <span className="em-report ok">
            <Table2 size={10} /> Logged to Sheets
          </span>
        )}
        {failedReports.length > 0 && (
          <button className="em-report fail" onClick={retryFailedReports}>
            <XCircle size={10} /> {failedReports.length} report{failedReports.length === 1 ? "" : "s"} failed — retry
          </button>
        )}
        {incident.reportingError && !failedReports.length && (
          <span className="em-report fail">{incident.reportingError}</span>
        )}
      </div>

      {resolved && (
        <div className="em-resolved-note">
          <CloudSun size={12} /> City returning to normal. Triggers are re-armed.
        </div>
      )}
    </div>
  );
}

function Metric({ label, value, peak, accent }: { label: string; value: React.ReactNode; peak?: number; accent?: boolean }) {
  return (
    <div className={`em-metric ${accent ? "accent" : ""}`}>
      <span className="em-metric-value">
        {value}
        {peak !== undefined && peak > 0 ? <span className="em-metric-peak"> / {peak}</span> : null}
      </span>
      <span className="em-metric-label">{label}</span>
    </div>
  );
}
