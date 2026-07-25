"use client";

import { useState } from "react";
import { TOOLS } from "../config/tools";
import { formatMoney } from "../config/balance";
import { ZONE_COLORS } from "../config/theme";
import { useGame } from "../state/store";

export function Toolbar() {
  const tool = useGame((s) => s.tool);
  const setTool = useGame((s) => s.setTool);
  const funds = useGame((s) => s.economy.funds);
  const [hovered, setHovered] = useState<string | null>(null);

  return (
    <div className="hb-panel hb-toolbar" role="toolbar" aria-label="Build tools">
      {TOOLS.map((t) => {
        const Icon = t.icon;
        const unaffordable = t.cost > funds;
        const active = tool === t.id;
        return (
          <button
            key={t.id}
            className="hb-tool"
            data-active={active}
            disabled={unaffordable}
            style={{ ["--tool-color" as string]: t.color }}
            onClick={() => setTool(t.id)}
            onMouseEnter={() => setHovered(t.id)}
            onMouseLeave={() => setHovered((h) => (h === t.id ? null : h))}
            onFocus={() => setHovered(t.id)}
            onBlur={() => setHovered((h) => (h === t.id ? null : h))}
            aria-pressed={active}
            aria-label={`${t.label}${t.cost ? `, ${formatMoney(t.cost)}` : ""}`}
          >
            <span className="hb-key">{t.shortcut}</span>
            <Icon className="hb-tool-icon" size={19} strokeWidth={2} />
            <span className="hb-tool-label">{t.short}</span>
            <span className="hb-tool-cost">
              {t.cost > 0
                ? formatMoney(t.cost)
                : t.id === "bulldoze"
                  ? "+25% back"
                  : "Free"}
            </span>
            {hovered === t.id && (
              <span className="hb-tip" role="tooltip">
                <strong>{t.label}</strong>
                {t.tooltip}
                {unaffordable && (
                  <>
                    <br />
                    <span style={{ color: "var(--hb-crit)" }}>
                      You cannot afford this yet.
                    </span>
                  </>
                )}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function DemandPanel() {
  const demand = useGame((s) => s.demand);
  const bars = [
    { key: "R", value: demand.residential, color: ZONE_COLORS.residential, name: "Residential" },
    { key: "C", value: demand.commercial, color: ZONE_COLORS.commercial, name: "Commercial" },
    { key: "I", value: demand.industrial, color: ZONE_COLORS.industrial, name: "Industrial" },
  ];

  return (
    <div className="hb-panel hb-demand" aria-label="Zone demand">
      <span className="hb-demand-caption">Demand</span>
      {bars.map((b) => (
        <div
          key={b.key}
          className="hb-demand-col"
          title={`${b.name} demand: ${Math.round(b.value * 100)}%`}
        >
          <div className="hb-demand-track">
            <div
              className="hb-demand-fill"
              style={{
                height: `${Math.max(4, Math.min(100, b.value * 100))}%`,
                background: `linear-gradient(180deg, ${b.color}, ${b.color}99)`,
                boxShadow: `0 0 10px ${b.color}66`,
              }}
            />
          </div>
          <span className="hb-demand-key" style={{ color: b.color }}>
            {b.key}
          </span>
        </div>
      ))}
    </div>
  );
}
