import {
  Building2,
  Factory,
  Flame,
  MousePointer2,
  Route,
  Trash2,
  TreePine,
  Home,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { COSTS, type StructureKind } from "./balance";

export type ToolId =
  | "select"
  | "road"
  | "residential"
  | "commercial"
  | "industrial"
  | "power"
  | "fire"
  | "park"
  | "bulldoze";

export type ToolDef = {
  id: ToolId;
  label: string;
  short: string;
  icon: LucideIcon;
  shortcut: string;
  tooltip: string;
  cost: number;
  /** Which structure this tool places, if any. */
  kind?: StructureKind;
  footprint: [number, number];
  color: string;
};

export const TOOLS: ToolDef[] = [
  {
    id: "select",
    label: "Inspect",
    short: "Inspect",
    icon: MousePointer2,
    shortcut: "1",
    tooltip: "Click any building, road or park to see how it is doing.",
    cost: 0,
    footprint: [1, 1],
    color: "#9db0c4",
  },
  {
    id: "road",
    label: "Road",
    short: "Road",
    icon: Route,
    shortcut: "2",
    tooltip: "Drag to lay a run of road. Everything needs road access.",
    cost: COSTS.road,
    kind: "road",
    footprint: [1, 1],
    color: "#c3d0de",
  },
  {
    id: "residential",
    label: "Residential",
    short: "Homes",
    icon: Home,
    shortcut: "3",
    tooltip: "Zone for housing. Grows into homes once it has road and power.",
    cost: COSTS.residential,
    kind: "residential",
    footprint: [1, 1],
    color: "#5fd08a",
  },
  {
    id: "commercial",
    label: "Commercial",
    short: "Shops",
    icon: Building2,
    shortcut: "4",
    tooltip: "Zone for shops and offices. Creates jobs near your residents.",
    cost: COSTS.commercial,
    kind: "commercial",
    footprint: [1, 1],
    color: "#55a8f5",
  },
  {
    id: "industrial",
    label: "Industrial",
    short: "Industry",
    icon: Factory,
    shortcut: "5",
    tooltip: "Zone for industry. Lots of jobs, but keep it away from homes.",
    cost: COSTS.industrial,
    kind: "industrial",
    footprint: [1, 1],
    color: "#efb047",
  },
  {
    id: "power",
    label: "Power Plant",
    short: "Power",
    icon: Zap,
    shortcut: "6",
    tooltip: "Adds 900 MW of capacity. Buildings without power stop earning.",
    cost: COSTS.power,
    kind: "power",
    footprint: [2, 2],
    color: "#ffd166",
  },
  {
    id: "fire",
    label: "Fire Station",
    short: "Fire",
    icon: Flame,
    shortcut: "7",
    tooltip: "Civic cover for the surrounding blocks.",
    cost: COSTS.fire,
    kind: "fire",
    footprint: [1, 1],
    color: "#ef6560",
  },
  {
    id: "park",
    label: "Park",
    short: "Park",
    icon: TreePine,
    shortcut: "8",
    tooltip: "Lifts happiness for nearby homes.",
    cost: COSTS.park,
    kind: "park",
    footprint: [1, 1],
    color: "#7ed957",
  },
  {
    id: "bulldoze",
    label: "Bulldoze",
    short: "Clear",
    icon: Trash2,
    shortcut: "9",
    tooltip: "Demolish a tile. Buildings refund a quarter of their cost.",
    cost: 0,
    footprint: [1, 1],
    color: "#e8807c",
  },
];

export const TOOL_BY_ID: Record<ToolId, ToolDef> = Object.fromEntries(
  TOOLS.map((t) => [t.id, t]),
) as Record<ToolId, ToolDef>;

export const TOOL_BY_SHORTCUT: Record<string, ToolId> = Object.fromEntries(
  TOOLS.map((t) => [t.shortcut, t.id]),
);
