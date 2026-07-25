"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, RotateCcw, TriangleAlert } from "lucide-react";
import { CITY_NAME, CITY_TAGLINE, formatMoney } from "../config/balance";
import { ZONE_COLORS } from "../config/theme";
import { CAMERA_VIEWS, requestCameraView, resetCamera } from "../three/CameraRig";
import { hoverStore, type HoverInfo } from "../three/Placement";
import { useGame } from "../state/store";

export function BudgetPanel() {
  const economy = useGame((s) => s.economy);
  const reasons = useGame((s) => s.happinessReasons);

  const entries = [
    { label: "Residential tax", value: economy.incomeByKind.residential, color: ZONE_COLORS.residential },
    { label: "Commercial tax", value: economy.incomeByKind.commercial, color: ZONE_COLORS.commercial },
    { label: "Industrial tax", value: economy.incomeByKind.industrial, color: ZONE_COLORS.industrial },
  ];
  const costs = [
    { label: "Roads", value: economy.expensesByKind.road },
    { label: "Power", value: economy.expensesByKind.power },
    { label: "Fire service", value: economy.expensesByKind.fire },
    { label: "Parks", value: economy.expensesByKind.park },
    { label: "Civic", value: economy.expensesByKind.civic },
  ].filter((c) => c.value > 0);

  return (
    <div className="hb-panel hb-card">
      <div className="hb-card-head">
        <div>
          <div className="hb-card-title">City Budget</div>
          <div className="hb-card-sub">Per economy tick</div>
        </div>
        <span
          className="hb-chip"
          style={{ color: economy.net >= 0 ? "var(--hb-cash)" : "var(--hb-crit)" }}
        >
          {economy.net >= 0 ? "+" : ""}
          {formatMoney(economy.net)}
        </span>
      </div>

      <div className="hb-rows">
        {entries.map((e) => (
          <div className="hb-row" key={e.label}>
            <span className="hb-row-key">
              <span
                className="hb-bullet"
                style={{
                  background: e.color,
                  display: "inline-block",
                  marginRight: 7,
                  marginTop: 0,
                  verticalAlign: "middle",
                }}
              />
              {e.label}
            </span>
            <span className="hb-row-val good">+{formatMoney(e.value)}</span>
          </div>
        ))}
        {costs.map((c) => (
          <div className="hb-row" key={c.label}>
            <span className="hb-row-key">{c.label} upkeep</span>
            <span className="hb-row-val bad">−{formatMoney(c.value)}</span>
          </div>
        ))}
      </div>

      {reasons.length > 0 && (
        <div style={{ marginTop: 11, paddingTop: 10, borderTop: "1px solid var(--hb-line)" }}>
          <div className="hb-label" style={{ marginBottom: 5 }}>
            Mood of the city
          </div>
          {reasons.map((r) => (
            <div className="hb-reason" key={r.text}>
              <span
                className="hb-reason-dot"
                style={{
                  background: r.delta >= 0 ? "var(--hb-res)" : "var(--hb-warn)",
                }}
              />
              <span>{r.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Alerts() {
  const alerts = useGame((s) => s.alerts);
  if (alerts.length === 0) return null;
  return (
    <div className="hb-alerts">
      {alerts.slice(0, 3).map((a) => (
        <div className="hb-alert" key={a.id} data-level={a.level} role="status">
          <span
            className="hb-alert-icon"
            style={{
              color:
                a.level === "critical"
                  ? "var(--hb-crit)"
                  : a.level === "warn"
                    ? "var(--hb-warn)"
                    : "var(--hb-text-dim)",
            }}
          >
            {a.level === "critical" ? (
              <TriangleAlert size={15} />
            ) : (
              <AlertTriangle size={15} />
            )}
          </span>
          <div>
            <div className="hb-alert-title">{a.title}</div>
            <div className="hb-alert-detail">{a.detail}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function CameraViews() {
  const setConfirmReset = useGame((s) => s.setConfirmReset);
  return (
    <div className="hb-panel hb-views">
      <div className="hb-label" style={{ padding: "3px 9px 5px" }}>
        Views
      </div>
      {CAMERA_VIEWS.map((v) => (
        <button
          key={v.id}
          className="hb-view"
          onClick={() => requestCameraView(v)}
        >
          <span className="hb-view-dot" />
          {v.label}
        </button>
      ))}
      <div className="hb-views-divider" />
      <div className="hb-label" style={{ padding: "3px 9px 5px" }}>
        Reset
      </div>
      <button className="hb-view" onClick={resetCamera} title="Shortcut: R">
        <RotateCcw size={12} />
        Camera
      </button>
      <button
        className="hb-view"
        onClick={() => setConfirmReset(true)}
        style={{ color: "var(--hb-crit)" }}
        title="Restore the founding city"
      >
        <RotateCcw size={12} />
        Whole city
      </button>
    </div>
  );
}

export function HoverReadout() {
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const tool = useGame((s) => s.tool);

  useEffect(() => hoverStore.subscribe(setHover), []);

  if (!hover || tool === "select") return null;

  return (
    <div className="hb-hover" data-valid={hover.valid}>
      {hover.valid ? (
        <>
          <span>
            {tool === "bulldoze"
              ? "Demolish"
              : hover.tiles > 1
                ? `${hover.tiles} road tiles`
                : "Build here"}
          </span>
          {hover.cost > 0 && (
            <span className="hb-hover-cost">{formatMoney(hover.cost)}</span>
          )}
        </>
      ) : (
        <span>{hover.reason}</span>
      )}
    </div>
  );
}

export function WelcomePanel() {
  const show = useGame((s) => s.showWelcome);
  const dismiss = useGame((s) => s.dismissWelcome);
  if (!show) return null;

  const points: Array<{ lead: string; rest: string; color: string }> = [
    { lead: "Drag the Road tool", rest: "to extend your street grid.", color: ZONE_COLORS.road },
    { lead: "Zone homes, shops and industry", rest: "beside a road.", color: ZONE_COLORS.residential },
    { lead: "Keep power capacity", rest: "ahead of demand.", color: ZONE_COLORS.power },
    { lead: "Balance jobs and housing,", rest: "and plant parks for happiness.", color: ZONE_COLORS.park },
  ];

  return (
    <div className="hb-modal-wrap">
      <div className="hb-panel hb-welcome">
        <div className="hb-welcome-title">Welcome to {CITY_NAME}</div>
        <div className="hb-welcome-sub">
          {CITY_TAGLINE}. The harbour town is already running — your job is to grow it
          without letting the lights go out.
        </div>

        <div className="hb-welcome-list">
          {points.map((p) => (
            <div className="hb-welcome-item" key={p.lead}>
              <span className="hb-bullet" style={{ background: p.color }} />
              <span>
                <b>{p.lead}</b> {p.rest}
              </span>
            </div>
          ))}
        </div>

        <div className="hb-welcome-foot">
          <div className="hb-hints">
            <span className="hb-kbd">Scroll</span> zoom ·{" "}
            <span className="hb-kbd">Right-drag</span> rotate ·{" "}
            <span className="hb-kbd">WASD</span> pan
            <br />
            <span className="hb-kbd">1</span>–<span className="hb-kbd">9</span> tools ·{" "}
            <span className="hb-kbd">Space</span> pause ·{" "}
            <span className="hb-kbd">R</span> reset camera ·{" "}
            <span className="hb-kbd">Esc</span> cancel
          </div>
          <button className="hb-btn hb-btn-primary" onClick={dismiss} autoFocus>
            Start building
          </button>
        </div>
      </div>
    </div>
  );
}

export function ResetConfirm() {
  const open = useGame((s) => s.confirmReset);
  const setOpen = useGame((s) => s.setConfirmReset);
  const resetCity = useGame((s) => s.resetCity);
  if (!open) return null;

  return (
    <div className="hb-modal-wrap">
      <div className="hb-scrim" onClick={() => setOpen(false)} />
      <div className="hb-panel hb-confirm">
        <div className="hb-confirm-title">Reset {CITY_NAME}?</div>
        <div className="hb-confirm-body">
          Everything you have built will be demolished and the founding city restored.
          This cannot be undone.
        </div>
        <div className="hb-confirm-foot">
          <button className="hb-btn hb-btn-ghost" onClick={() => setOpen(false)}>
            Keep building
          </button>
          <button
            className="hb-btn hb-btn-danger"
            onClick={() => {
              resetCity();
              resetCamera();
            }}
          >
            Reset city
          </button>
        </div>
      </div>
    </div>
  );
}
