"use client";

import {
  Building2,
  Factory,
  Hammer,
  Home,
  MousePointer2,
  Route,
  Siren,
  Trees,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { BALANCE, TOOL_COSTS } from "@/config/balance";
import { useGameStore } from "@/store/gameStore";
import { Tool } from "@/types/game";

interface ToolDef {
  tool: Tool;
  icon: LucideIcon;
  label: string;
  hotkey: string;
  desc: string;
  accent?: string;
}

const TOOLS: ToolDef[] = [
  { tool: Tool.Select, icon: MousePointer2, label: "Select", hotkey: "1", desc: "Inspect buildings and roads" },
  { tool: Tool.Road, icon: Route, label: "Road", hotkey: "2", desc: "Drag to lay connected roads" },
  { tool: Tool.ZoneResidential, icon: Home, label: "Homes", hotkey: "3", desc: "Zone land for housing", accent: "res" },
  { tool: Tool.ZoneCommercial, icon: Building2, label: "Shops", hotkey: "4", desc: "Zone land for commerce", accent: "com" },
  { tool: Tool.ZoneIndustrial, icon: Factory, label: "Industry", hotkey: "5", desc: "Zone land for industry", accent: "ind" },
  { tool: Tool.PowerPlant, icon: Zap, label: "Power", hotkey: "6", desc: `Adds ${BALANCE.powerPlantCapacity} MW of capacity`, accent: "pow" },
  { tool: Tool.FireStation, icon: Siren, label: "Fire Dept.", hotkey: "7", desc: "Protects nearby blocks", accent: "fire" },
  { tool: Tool.Park, icon: Trees, label: "Park", hotkey: "8", desc: "Boosts nearby happiness", accent: "res" },
  { tool: Tool.Bulldoze, icon: Hammer, label: "Bulldoze", hotkey: "9", desc: "Demolish anything", accent: "doze" },
];

export default function Toolbar() {
  const active = useGameStore((s) => s.tool);
  const setTool = useGameStore((s) => s.setTool);
  const cash = useGameStore((s) => s.cash);

  return (
    <nav className="toolbar">
      {TOOLS.map(({ tool, icon: Icon, label, hotkey, desc, accent }) => {
        const cost = TOOL_COSTS[tool];
        const disabled = cost !== undefined && cash < cost;
        return (
          <button
            key={tool}
            className={`tool ${active === tool ? "tool--active" : ""} ${disabled ? "tool--disabled" : ""} ${accent ? `tool--${accent}` : ""}`}
            onClick={() => !disabled && setTool(tool)}
            aria-label={label}
          >
            <Icon size={19} />
            <span className="tool-label">{label}</span>
            {cost !== undefined && <span className="tool-cost">${cost.toLocaleString()}</span>}
            <span className="tool-tooltip">
              <b>
                {label} <kbd>{hotkey}</kbd>
              </b>
              <span>{desc}</span>
              {disabled && <span className="tool-tooltip-warn">Not enough funds</span>}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
