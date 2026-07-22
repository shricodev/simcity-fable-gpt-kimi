"use client";

import { useGameStore } from "@/store/gameStore";

export default function DemandWidget() {
  const demand = useGameStore((s) => s.demand);
  const bars = [
    { key: "R", value: demand.r, cls: "demand--r", label: "Residential demand" },
    { key: "C", value: demand.c, cls: "demand--c", label: "Commercial demand" },
    { key: "I", value: demand.i, cls: "demand--i", label: "Industrial demand" },
  ];
  return (
    <div className="demand" title="Zone demand">
      {bars.map((b) => (
        <div key={b.key} className="demand-col" title={b.label}>
          <div className="demand-track">
            <div className={`demand-fill ${b.cls}`} style={{ height: `${Math.round(b.value * 100)}%` }} />
          </div>
          <span className="demand-key">{b.key}</span>
        </div>
      ))}
    </div>
  );
}
