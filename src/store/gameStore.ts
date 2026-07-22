import { create } from "zustand";
import { BALANCE } from "@/config/balance";
import { buildStarterCity } from "@/data/starterCity";
import type { GameState, Tool as ToolT } from "@/types/game";
import { Tool } from "@/types/game";

interface Actions {
  init: (seed: number) => void;
  resetCity: () => void;
  setTool: (tool: ToolT) => void;
  setSpeed: (speed: 0 | 1 | 2 | 3) => void;
  togglePause: () => void;
  select: (buildingId: string | null, roadIdx?: number | null) => void;
  setAutoDayNight: (v: boolean) => void;
  syncTimeOfDay: (hours: number, day: number) => void;
  pushAlert: (kind: "warn" | "info", text: string) => void;
  dismissAlert: (id: number) => void;
  setStarted: (v: boolean) => void;
}

let alertId = 0;
let lastSpeed: 1 | 2 | 3 = 1;

const emptyStats = () => ({
  population: 0,
  jobs: 0,
  jobCapacity: 0,
  happiness: 72,
  happinessFactors: [],
  demand: { r: 0.5, c: 0.35, i: 0.3 },
  power: { capacity: 0, usage: 0 },
  income: 0,
  expenses: 0,
  netIncome: 0,
});

export const useGameStore = create<GameState & Actions>((set, get) => ({
  seed: 42,
  tiles: [],
  buildings: {},
  trees: {},
  roadVersion: 0,
  propVersion: 0,
  cash: BALANCE.startCash,
  speed: 1,
  timeOfDay: 9.5,
  day: 1,
  autoDayNight: true,
  tool: Tool.Select,
  selectedId: null,
  selectedRoad: null,
  alerts: [],
  simTime: 0,
  started: false,
  ...emptyStats(),

  init: (seed) => {
    const { tiles, buildings, trees } = buildStarterCity(seed);
    set({
      seed,
      tiles,
      buildings,
      trees,
      roadVersion: get().roadVersion + 1,
      propVersion: get().propVersion + 1,
      cash: BALANCE.startCash,
      speed: 1,
      day: 1,
      tool: Tool.Select,
      selectedId: null,
      selectedRoad: null,
      alerts: [],
      simTime: 0,
      ...emptyStats(),
    });
  },

  resetCity: () => get().init(get().seed),

  setTool: (tool) => set({ tool, selectedId: null, selectedRoad: null }),

  setSpeed: (speed) => {
    if (speed > 0) lastSpeed = speed as 1 | 2 | 3;
    set({ speed });
  },

  togglePause: () => {
    const s = get().speed;
    set({ speed: s === 0 ? lastSpeed : 0 });
    if (s > 0) lastSpeed = s as 1 | 2 | 3;
  },

  select: (buildingId, roadIdx = null) => set({ selectedId: buildingId, selectedRoad: roadIdx }),

  setAutoDayNight: (v) => set({ autoDayNight: v }),

  syncTimeOfDay: (hours, day) => set({ timeOfDay: hours, day }),

  pushAlert: (kind, text) => {
    const id = ++alertId;
    set((s) => ({ alerts: [...s.alerts.slice(-3), { id, kind, text }] }));
    setTimeout(() => get().dismissAlert(id), 6000);
  },

  dismissAlert: (id) => set((s) => ({ alerts: s.alerts.filter((a) => a.id !== id) })),

  setStarted: (v) => set({ started: v }),
}));
