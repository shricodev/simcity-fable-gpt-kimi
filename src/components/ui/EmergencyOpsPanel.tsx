"use client";

import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Flame,
  Loader2,
  RefreshCw,
  Siren,
  SkipForward,
  Table2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { buildingDisplayName, fireTargetPreview } from "@/systems/disasters/fire";
import { triggerFire, triggerRain } from "@/systems/disasters/incidentEngine";
import { retryFailedReports } from "@/systems/reporting/reporter";
import { useGameStore } from "@/store/gameStore";
import { useIncidentStore } from "@/store/incidentStore";
import type { CityIncident, ExternalReportStatus, IntegrationHealth } from "@/types/incidents";
import { happinessDelta } from "@/types/incidents";

const STATUS_LABEL: Record<CityIncident["status"], string> = {
  detected: "Detected",
  active: "Active",
  escalating: "Escalating",
  responding: "Responding",
  contained: "Contained",
  recovering: "Recovering",
  resolved: "Resolved",
};

const STATUS_CLASS: Record<CityIncident["status"], string> = {
  detected: "amber",
  active: "amber",
  escalating: "red",
  responding: "blue",
  contained: "teal",
  recovering: "teal",
  resolved: "green",
};

function fmtElapsed(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

function ReportIcon({ status }: { status: ExternalReportStatus | undefined }) {
  if (status === "sent") return <Check size={11} className="eoc-ev--sent" />;
  if (status === "sending") return <Loader2 size={11} className="eoc-ev--sending eoc-spin" />;
  if (status === "failed") return <AlertTriangle size={11} className="eoc-ev--failed" />;
  if (status === "pending") return <Loader2 size={11} className="eoc-ev--pending" />;
  if (status === "skipped") return <SkipForward size={11} className="eoc-ev--skipped" />;
  return null;
}

function HealthDot({ ok, label, warn }: { ok: boolean | undefined; label: string; warn?: string }) {
  const cls = ok === undefined ? "unknown" : ok ? "ok" : "bad";
  return (
    <span className={`eoc-health eoc-health--${cls}`} title={warn ?? label}>
      <span className="eoc-dot" />
      {label}
    </span>
  );
}

export default function EmergencyOpsPanel() {
  const active = useIncidentStore((s) => s.active);
  const history = useIncidentStore((s) => s.history);
  const reportStatus = useIncidentStore((s) => s.reportStatus);
  const failedCount = useIncidentStore((s) => s.failedCount);
  const health = useIncidentStore((s) => s.health);
  const slackInfo = useIncidentStore((s) => s.slackInfo);
  const sheetStatus = useIncidentStore((s) => s.sheetStatus);
  const setHealth = useIncidentStore((s) => s.setHealth);
  const selectedId = useGameStore((s) => s.selectedId);
  const pushAlert = useGameStore((s) => s.pushAlert);
  const started = useGameStore((s) => s.started);
  const [collapsed, setCollapsed] = useState(false);

  // Poll the read-only health endpoint (mount + every 60s)
  useEffect(() => {
    let dead = false;
    const check = async () => {
      try {
        const res = await fetch("/api/integrations/health");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as IntegrationHealth;
        if (!dead) setHealth(data);
      } catch {
        if (!dead) setHealth(null);
      }
    };
    check();
    const t = setInterval(check, 60_000);
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, [setHealth]);

  if (!started) return null;

  const incident = active ?? history[0] ?? null;
  const busy = !!active;
  void selectedId; // re-render so the fire target preview tracks selection
  const fireTarget = busy ? null : fireTargetPreview();
  const busyReason = active
    ? `${active.id} is still ${STATUS_LABEL[active.status].toLowerCase()} — one major incident at a time.`
    : undefined;

  const slack = incident ? slackInfo[incident.id] : undefined;
  const sheet = incident ? sheetStatus[incident.id] : undefined;
  const timeline = incident ? incident.timeline.slice(-6).reverse() : [];

  const onRain = () => {
    const r = triggerRain();
    if (!r.ok && r.reason) pushAlert("warn", r.reason);
  };
  const onFire = () => {
    const r = triggerFire();
    if (!r.ok && r.reason) pushAlert("warn", r.reason);
  };

  return (
    <aside className={`eoc ${collapsed ? "eoc--collapsed" : ""}`}>
      <div className="eoc-head">
        <div className="eoc-title">
          <Siren size={15} />
          <span>Emergency Ops</span>
        </div>
        <div className="eoc-head-right">
          {health ? (
            <>
              <HealthDot
                ok={health.slack.configured ? health.slack.connected && health.slack.channelAccessible : false}
                label="Slack"
                warn={health.slack.error}
              />
              <HealthDot
                ok={
                  health.googleSheets.configured
                    ? health.googleSheets.connected && health.googleSheets.spreadsheetAccessible
                    : false
                }
                label="Sheets"
                warn={health.googleSheets.error}
              />
            </>
          ) : (
            <HealthDot ok={undefined} label="Integrations" warn="Integration status unavailable" />
          )}
          <button className="hud-btn" onClick={() => setCollapsed((c) => !c)} aria-label="Toggle panel">
            {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          <div className="eoc-triggers">
            <button
              className="eoc-btn eoc-btn--rain"
              disabled={busy}
              title={busy ? busyReason : "Trigger a heavy-rain event over the city"}
              onClick={onRain}
            >
              <CloudRain size={15} />
              Heavy Rain
            </button>
            <button
              className="eoc-btn eoc-btn--fire"
              disabled={busy || !fireTarget}
              title={
                busy
                  ? busyReason
                  : fireTarget
                    ? `Start a fire at ${fireTarget.kind === "civic" ? "the civic building" : "the selected/most occupied building"}`
                    : "No eligible building"
              }
              onClick={onFire}
            >
              <Flame size={15} />
              Start Fire
            </button>
          </div>
          {!busy && fireTarget && (
            <div className="eoc-target">
              Fire target: <b>{buildingDisplayName(fireTarget)}</b>
              {fireTarget.id === selectedId ? " (selected)" : " (auto)"}
            </div>
          )}

          {incident && (
            <div className="eoc-card">
              <div className="eoc-card-top">
                <span className="eoc-id">{incident.id}</span>
                <span className={`eoc-badge eoc-badge--${STATUS_CLASS[incident.status]}`}>
                  {STATUS_LABEL[incident.status]}
                </span>
              </div>
              <div className="eoc-sub">
                {incident.type === "rain" ? "Heavy Rain" : `Building Fire${incident.targetName ? ` — ${incident.targetName}` : ""}`}
                {" · "}
                <span className={`eoc-sev eoc-sev--${incident.severity}`}>{incident.severity}</span>
                {" · "}
                {fmtElapsed(incident.elapsedSim)}
              </div>
              <div className="eoc-metrics">
                <div><span>{incident.blockedRoadIdx.length}<em>/{incident.peakBlockedRoads} pk</em></span><label>Roads blocked</label></div>
                <div><span>{Math.max(incident.peakAffectedBuildings, incident.affectedBuildingIds.length)}</span><label>Bldgs affected</label></div>
                <div><span>{incident.peakPowerLoss} MW</span><label>Power lost</label></div>
                <div><span>{incident.populationAffected}</span><label>Pop. affected</label></div>
                <div><span>${Math.round(incident.economicLoss).toLocaleString()}</span><label>Econ. loss</label></div>
                <div><span>{happinessDelta(incident)}</span><label>Happiness</label></div>
              </div>
              <div className="eoc-pills">
                <span className={`pill ${slack?.rootTs ? "pill--good" : failedCount > 0 ? "pill--bad" : ""}`}>
                  {slack?.rootTs ? "Slack ✓" : failedCount > 0 ? "Slack failed" : "Slack …"}
                </span>
                <span
                  className={`pill ${sheet?.logged ? "pill--good" : sheet?.error ? "pill--bad" : ""}`}
                  title={sheet?.error}
                >
                  <Table2 size={11} style={{ marginRight: 3 }} />
                  {sheet?.logged ? "Sheet logged" : sheet?.error ? "Sheet failed" : incident.status === "resolved" ? "Sheet …" : "Sheet on resolve"}
                </span>
                {incident.responseDispatched && (
                  <span className="pill pill--blue">
                    🚒 {incident.responseTimeSec != null ? `On scene ${incident.responseTimeSec}s` : "En route"}
                  </span>
                )}
              </div>
            </div>
          )}

          {failedCount > 0 && (
            <button className="eoc-btn eoc-btn--retry" onClick={() => retryFailedReports()}>
              <RefreshCw size={13} /> Retry {failedCount} failed report{failedCount === 1 ? "" : "s"}
            </button>
          )}

          {timeline.length > 0 && (
            <div className="eoc-timeline">
              {timeline.map((e) => (
                <div key={e.id} className="eoc-ev">
                  <span className="eoc-ev-time">{fmtElapsed(e.simTime)}</span>
                  <span className="eoc-ev-msg">{e.message}</span>
                  {e.external && <ReportIcon status={reportStatus[e.id] ?? e.externalReportStatus} />}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </aside>
  );
}
