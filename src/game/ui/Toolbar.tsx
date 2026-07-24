"use client";

import {
  Factory,
  Flame,
  Hammer,
  Home,
  MousePointer2,
  Route,
  Store,
  Trees,
  Zap,
} from "lucide-react";
import type { ToolId } from "../types";
import { TOOL_COSTS, useCityStore } from "../store";
import { COLORS } from "../constants";

interface ToolDef {
  id: ToolId;
  label: string;
  icon: React.ReactNode;
  hotkey: string;
  tip: string;
  color?: string;
}

const TOOLS: ToolDef[] = [
  { id: "select", label: "Select", icon: <MousePointer2 size={18} />, hotkey: "1", tip: "Inspect buildings, roads and zones" },
  { id: "road", label: "Road", icon: <Route size={18} />, hotkey: "2", tip: "Lay roads — click & drag to paint" },
  { id: "residential", label: "Res", icon: <Home size={18} />, hotkey: "3", tip: "Zone residential housing", color: COLORS.residential },
  { id: "commercial", label: "Com", icon: <Store size={18} />, hotkey: "4", tip: "Zone commercial business", color: COLORS.commercial },
  { id: "industrial", label: "Ind", icon: <Factory size={18} />, hotkey: "5", tip: "Zone industrial jobs", color: COLORS.industrial },
  { id: "power", label: "Power", icon: <Zap size={18} />, hotkey: "6", tip: "Power Plant — +60 MW capacity", color: COLORS.power },
  { id: "fire", label: "Fire", icon: <Flame size={18} />, hotkey: "7", tip: "Fire Station — covers nearby homes", color: "#fca5a5" },
  { id: "park", label: "Park", icon: <Trees size={18} />, hotkey: "8", tip: "Park — boosts nearby happiness", color: COLORS.park },
  { id: "bulldoze", label: "Raze", icon: <Hammer size={18} />, hotkey: "9", tip: "Demolish roads & buildings" },
];

export function Toolbar() {
  const activeTool = useCityStore((s) => s.activeTool);
  const setTool = useCityStore((s) => s.setTool);
  const funds = useCityStore((s) => s.funds);

  return (
    <nav className="toolbar panel">
      {TOOLS.map((t, i) => {
        const cost = t.id === "select" ? 0 : TOOL_COSTS[t.id as Exclude<ToolId, "select">];
        const disabled = t.id !== "select" && funds < cost;
        const sepAfter = i === 1 || i === 5;
        return (
          <div key={t.id} style={{ display: "contents" }}>
            <button
              className={`tool-btn ${activeTool === t.id ? "active" : ""}`}
              onClick={() => setTool(t.id)}
              disabled={disabled}
              data-tip={`${t.tip}${t.id !== "select" ? ` · $${cost}` : ""}`}
              style={t.color && activeTool === t.id ? { color: t.color, borderColor: t.color + "88", background: t.color + "18" } : undefined}
            >
              <span className="hotkey">{t.hotkey}</span>
              {t.icon}
              <span className="tool-label">{t.label}</span>
              {t.id !== "select" && <span className="tool-cost">${cost}</span>}
            </button>
            {sepAfter && <div className="tool-sep" />}
          </div>
        );
      })}
    </nav>
  );
}
