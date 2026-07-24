"use client";

import { useCityStore } from "../store";
import { COLORS } from "../constants";

/** Compact demand bars (R/C/I) + budget summary, hidden while inspecting. */
export function CityPanel() {
  const demand = useCityStore((s) => s.demand);
  const cashflow = useCityStore((s) => s.cashflow);
  const selection = useCityStore((s) => s.selection);

  if (selection) return null;
  const net = cashflow.income - cashflow.expenses;

  const bars = [
    { label: "R", value: demand.r, color: COLORS.residential, tip: "Residential demand" },
    { label: "C", value: demand.c, color: COLORS.commercial, tip: "Commercial demand" },
    { label: "I", value: demand.i, color: COLORS.industrial, tip: "Industrial demand" },
  ];

  return (
    <aside className="city-panel panel">
      <div className="panel-title">
        <span>Zone Demand</span>
      </div>
      <div className="demand-row">
        {bars.map((b) => (
          <div className="demand-col" key={b.label} data-tip={b.tip}>
            <div className="demand-track">
              <div
                className="demand-fill"
                style={{ height: `${Math.round(b.value)}%`, background: b.color }}
              />
            </div>
            <span className="dl" style={{ color: b.color }}>
              {b.label}
            </span>
            <span className="dv">{Math.round(b.value)}%</span>
          </div>
        ))}
      </div>
      <div className="panel-title">
        <span>Budget / cycle</span>
      </div>
      <div className="budget-rows">
        <div className="budget-row">
          <span>Income</span>
          <b style={{ color: "#86efac" }}>+${Math.round(cashflow.income)}</b>
        </div>
        <div className="budget-row">
          <span>Expenses</span>
          <b style={{ color: "#fca5a5" }}>-${Math.round(cashflow.expenses)}</b>
        </div>
        <div className="budget-row net">
          <span>Net</span>
          <b className={net >= 0 ? "pos" : "neg"}>
            {net >= 0 ? "+" : "-"}${Math.abs(Math.round(net))}
          </b>
        </div>
      </div>
    </aside>
  );
}
