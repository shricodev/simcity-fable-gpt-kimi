"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  CloudRain,
  Flame,
  Loader2,
  RefreshCw,
  Siren,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { formatMoney } from "../config/balance";
import { DISASTER_LABEL, SEVERITY_LABEL, phasesFor } from "../config/disasters";
import { retryIncidentReport } from "../net/reporting";
import { useGame } from "../state/store";
import type {
  CityIncident,
  DisasterType,
  ExternalReportStatus,
  IntegrationHealth,
} from "../state/types";

const SEVERITY_COLOR: Record<string, string> = {
  low: "var(--hb-text-dim)",
  moderate: "var(--hb-warn)",
  high: "var(--hb-crit)",
  critical: "var(--hb-crit)",
};

/**
 * Emergency Operations Centre.
 *
 * Sits in the existing right-hand rail and reuses the Section 1 panel language
 * (`hb-panel hb-card`, `hb-row`, `hb-chip`) so it reads as part of the game rather
 * than a debug console bolted on.
 */
export function EmergencyPanel() {
  const incident = useGame((s) => s.incident);
  const trigger = useGame((s) => s.triggerDisaster);
  const blockedReason = useGame((s) => s.disasterBlockedReason);
  const integration = useGame((s) => s.integration);
  // Keeps the live metrics ticking while an incident runs.
  useGame((s) => s.simVersion);

  const active = incident && incident.status !== "resolved" ? incident : null;

  return (
    <div className="hb-panel hb-card hb-eoc">
      <div className="hb-card-head">
        <div>
          <div className="hb-card-title">
            <Siren size={14} strokeWidth={2.3} style={{ verticalAlign: "-2px" }} />{" "}
            Emergency Operations
          </div>
          <div className="hb-card-sub">Trigger and monitor city incidents</div>
        </div>
        <IntegrationChip health={integration} />
      </div>

      <div className="hb-eoc-triggers">
        <TriggerButton
          type="rain"
          label="Heavy Rain"
          icon={<CloudRain size={17} strokeWidth={2.1} />}
          reason={blockedReason("rain")}
          onTrigger={trigger}
        />
        <TriggerButton
          type="fire"
          label="Building Fire"
          icon={<Flame size={17} strokeWidth={2.1} />}
          reason={blockedReason("fire")}
          onTrigger={trigger}
        />
      </div>

      {active ? (
        <ActiveIncident incident={active} />
      ) : (
        <IdleState last={useGame.getState().incidentHistory[0]} />
      )}
    </div>
  );
}

function TriggerButton({
  type,
  label,
  icon,
  reason,
  onTrigger,
}: {
  type: DisasterType;
  label: string;
  icon: React.ReactNode;
  reason: string | null;
  onTrigger: (t: DisasterType) => boolean;
}) {
  const [busy, setBusy] = useState(false);
  const disabled = reason !== null || busy;

  return (
    <button
      className="hb-eoc-trigger"
      data-kind={type}
      disabled={disabled}
      // The store re-checks the guard itself, so a fast double click cannot race it.
      onClick={() => {
        if (busy) return;
        setBusy(true);
        onTrigger(type);
        window.setTimeout(() => setBusy(false), 700);
      }}
      title={reason ?? `Start a ${label.toLowerCase()} incident`}
      aria-label={label}
    >
      <span className="hb-eoc-trigger-icon">{icon}</span>
      <span className="hb-eoc-trigger-label">{label}</span>
      {reason && <span className="hb-eoc-trigger-reason">{reason}</span>}
    </button>
  );
}

function IdleState({ last }: { last?: CityIncident }) {
  return (
    <div className="hb-eoc-idle">
      {last ? (
        <>
          <div className="hb-label">Last incident</div>
          <div className="hb-rows" style={{ marginTop: 4 }}>
            <Row label="Incident" value={last.id} mono />
            <Row
              label="Outcome"
              value={`${last.damagedBuildingIds.length} damaged · ${formatMoney(last.economicLoss)}`}
            />
            <Row
              label="Logged to Sheets"
              value={last.sheetLogged ? "Yes" : "No"}
              tone={last.sheetLogged ? "good" : "dim"}
            />
          </div>
        </>
      ) : (
        <p className="hb-eoc-hint">
          No active incidents. Select a building before starting a fire to choose the
          target, or let dispatch pick one.
        </p>
      )}
    </div>
  );
}

function ActiveIncident({ incident }: { incident: CityIncident }) {
  const phase = phasesFor(incident.type)[incident.phase];
  const elapsed = Math.round(incident.elapsed);
  const responder = incident.responder;

  const responseText = responder
    ? responder.done
      ? "Returned to station"
      : responder.arrived
        ? "On scene — suppressing"
        : "En route"
    : incident.type === "fire"
      ? "Awaiting dispatch"
      : "Not required";

  return (
    <div className="hb-eoc-active">
      <div className="hb-eoc-headline">
        <span
          className="hb-eoc-pulse"
          style={{ background: SEVERITY_COLOR[incident.severity] }}
        />
        <span className="hb-eoc-id">{incident.id}</span>
        <span
          className="hb-chip"
          style={{ color: SEVERITY_COLOR[incident.severity] }}
        >
          {SEVERITY_LABEL[incident.severity]}
        </span>
      </div>

      <div className="hb-eoc-stage">
        {DISASTER_LABEL[incident.type]} · {phase?.label ?? incident.status}
      </div>

      <div className="hb-rows">
        <Row label="Elapsed" value={`${elapsed}s`} />
        {incident.targetName && <Row label="Location" value={incident.targetName} />}
        <Row
          label="Buildings affected"
          value={`${incident.peakAffectedBuildingCount}`}
          tone={incident.peakAffectedBuildingCount > 0 ? "warn" : "dim"}
        />
        <Row
          label="Buildings damaged"
          value={`${incident.damagedBuildingIds.length}`}
          tone={incident.damagedBuildingIds.length > 0 ? "bad" : "dim"}
        />
        <Row
          label="Roads blocked"
          value={`${incident.blockedRoadIds.length} (peak ${incident.peakBlockedRoadCount})`}
          tone={incident.blockedRoadIds.length > 0 ? "warn" : "dim"}
        />
        <Row
          label="Power capacity lost"
          value={`${Math.round(incident.peakPowerCapacityLoss)} MW`}
          tone={incident.peakPowerCapacityLoss > 0 ? "warn" : "dim"}
        />
        <Row
          label="Economic loss"
          value={formatMoney(incident.economicLoss)}
          tone="bad"
        />
        <Row
          label="Happiness change"
          value={`${incident.happinessDelta > 0 ? "+" : ""}${incident.happinessDelta}`}
          tone={incident.happinessDelta < 0 ? "bad" : "good"}
        />
        {incident.type === "fire" && (
          <>
            <Row label="Response" value={responseText} />
            <Row
              label="Station coverage"
              value={incident.withinCoverage ? "In range" : "Out of range"}
              tone={incident.withinCoverage ? "good" : "warn"}
            />
          </>
        )}
      </div>

      <Timeline incident={incident} />
    </div>
  );
}

function Timeline({ incident }: { incident: CityIncident }) {
  // Only meaningful transitions, newest first, and never one row per tick.
  const entries = [...incident.timeline]
    .filter((e) => e.externalReportStatus !== "skipped" || e.type === "INCIDENT_STATUS_CHANGED")
    .slice(-6)
    .reverse();

  if (entries.length === 0) return null;

  return (
    <div className="hb-eoc-timeline">
      <div className="hb-label">Timeline</div>
      {entries.map((entry) => (
        <div className="hb-eoc-event" key={entry.id}>
          <ReportBadge status={entry.externalReportStatus} />
          <div className="hb-eoc-event-body">
            <span>{entry.message}</span>
            {entry.externalReportStatus === "failed" && (
              <button
                className="hb-eoc-retry"
                onClick={() => retryIncidentReport(incident, entry)}
                title={entry.error ?? "Retry sending this update"}
              >
                <RefreshCw size={10} /> Retry
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Never shows "sent" unless the server confirmed a real external action. */
function ReportBadge({ status }: { status: ExternalReportStatus }) {
  if (status === "sent") {
    return (
      <span className="hb-eoc-badge" data-status="sent" title="Reported to Slack">
        <CheckCircle2 size={11} />
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="hb-eoc-badge" data-status="failed" title="Reporting failed">
        <XCircle size={11} />
      </span>
    );
  }
  if (status === "sending" || status === "pending") {
    return (
      <span className="hb-eoc-badge" data-status="pending" title="Reporting…">
        <Loader2 size={11} className="hb-spin" />
      </span>
    );
  }
  return <span className="hb-eoc-badge" data-status="skipped" />;
}

function IntegrationChip({ health }: { health: IntegrationHealth | null }) {
  if (!health) {
    return (
      <span className="hb-chip" title="Checking Composio integration">
        <Loader2 size={10} className="hb-spin" /> Checking
      </span>
    );
  }

  const slackOk = health.slack.connected && health.slack.channelAccessible;
  const sheetsOk = health.googleSheets.connected && health.googleSheets.spreadsheetAccessible;

  if (slackOk && sheetsOk) {
    return (
      <span className="hb-chip" style={{ color: "var(--hb-res)" }} title="Slack and Google Sheets connected through Composio">
        <CheckCircle2 size={10} /> Connected
      </span>
    );
  }

  const detail =
    health.slack.error ?? health.googleSheets.error ?? "Integration incomplete";
  const configured = health.slack.configured || health.googleSheets.configured;

  return (
    <span
      className="hb-chip"
      style={{ color: configured ? "var(--hb-warn)" : "var(--hb-text-faint)" }}
      title={detail}
    >
      <TriangleAlert size={10} /> {configured ? "Degraded" : "Not configured"}
    </span>
  );
}

function Row({
  label,
  value,
  tone,
  mono,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad" | "warn" | "dim";
  mono?: boolean;
}) {
  return (
    <div className="hb-row">
      <span className="hb-row-key">{label}</span>
      <span
        className={`hb-row-val${tone ? ` ${tone}` : ""}`}
        style={mono ? { fontFamily: "var(--hb-mono)", fontSize: 11 } : undefined}
      >
        {value}
      </span>
    </div>
  );
}

/**
 * Polls the read-only health endpoint once on load and then occasionally, so the
 * chip reflects reality rather than an assumption. Never triggers a write.
 */
export function IntegrationHealthProbe() {
  const setIntegration = useGame((s) => s.setIntegration);

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      try {
        const res = await fetch("/api/integrations/health", { cache: "no-store" });
        const json = (await res.json()) as IntegrationHealth;
        if (!cancelled) setIntegration(json);
      } catch {
        if (!cancelled) {
          setIntegration({
            configured: false,
            slack: {
              configured: false,
              connected: false,
              channelAccessible: false,
              error: "Could not reach the integration health endpoint.",
            },
            googleSheets: {
              configured: false,
              connected: false,
              spreadsheetAccessible: false,
              sheetAvailable: false,
              error: "Could not reach the integration health endpoint.",
            },
          });
        }
      }
    };

    void check();
    const id = window.setInterval(check, 90_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [setIntegration]);

  return null;
}
