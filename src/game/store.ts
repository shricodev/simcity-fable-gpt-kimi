"use client";

import { create } from "zustand";
import {
  createRoadTile,
  createService,
  createZoneTile,
  developZoneAt,
  type Draft,
  emit,
  hasRoadAccess,
  isBuildable,
  occupancyAt,
  powerUseOf,
  removeBuilding,
  removeRoadAt,
  removeZoneAt,
  settleEconomy,
  tickSim,
} from "./city/engine";
import { isWater, key, tileToWorld } from "./city/grid";
import { generateStarterCity } from "./city/starter";
import {
  pickFireTarget,
  startFireIncident,
  startRainIncident,
  tickIncident,
} from "./incidents/engine";
import { NEUTRAL_MODS, type CityIncident, type IncidentMods } from "./incidents/types";
import { BALANCE, DEFAULT_SEED, SPEED_MULTIPLIERS } from "./constants";
import type {
  Building,
  CameraFocus,
  Cashflow,
  Demand,
  Fx,
  GameEvent,
  RoadTile,
  Selection,
  Toast,
  ToolId,
  ZoneKind,
  ZoneTile,
} from "./types";

interface CityState {
  seed: number;
  roads: Record<string, RoadTile>;
  zones: Record<string, ZoneTile>;
  buildings: Record<string, Building>;

  funds: number;
  population: number;
  happiness: number;
  powerUsed: number;
  powerCap: number;
  demand: Demand;
  cashflow: Cashflow;
  jobsFilled: number;
  jobsTotal: number;

  timeOfDay: number; // hours 0..24
  dayCount: number;
  autoCycle: boolean;
  speed: number; // 0=paused 1..3

  activeTool: ToolId;
  selection: Selection;
  welcomeOpen: boolean;
  resetOpen: boolean;

  events: GameEvent[];
  toasts: Toast[];
  fx: Fx[];
  nextId: number;
  fxId: number;
  gameTime: number;
  econAccum: number;
  camResetToken: number;
  camFocus: CameraFocus | null;
  lastFundsWarn: number;
  incident: CityIncident | null;
  incidentMods: IncidentMods;
  incidentSerial: number;

  // actions
  initFromLocation: () => void;
  setTool: (t: ToolId) => void;
  placeAt: (x: number, y: number) => void;
  canAfford: (tool: ToolId) => boolean;
  select: (sel: Selection) => void;
  setSpeed: (s: number) => void;
  togglePause: () => void;
  setTimeOfDay: (h: number) => void;
  setAutoCycle: (b: boolean) => void;
  tick: (dt: number) => void;
  resetCity: () => void;
  setWelcomeOpen: (b: boolean) => void;
  setResetOpen: (b: boolean) => void;
  dismissToast: (id: number) => void;
  pushFx: (fx: Omit<Fx, "id">) => void;
  removeFx: (id: number) => void;
  resetCamera: () => void;
  focusCamera: (target: [number, number], zoom: number) => void;
  pushToast: (kind: Toast["kind"], text: string) => void;
  triggerRain: () => void;
  triggerFire: () => void;
  markEventSending: (eventId: string) => void;
  markEventSent: (eventId: string) => void;
  markEventFailed: (eventId: string, error: string) => void;
  setSlackRoot: (ts: string, permalink?: string) => void;
  setSheetLogged: () => void;
  setIncidentReportingError: (msg: string) => void;
}

function draftFrom(s: CityState): Draft {
  // Records are passed by reference; the engine is copy-on-write and will
  // replace them only when something actually changes (identity-preserving).
  return {
    seed: s.seed,
    roads: s.roads,
    zones: s.zones,
    buildings: s.buildings,
    funds: s.funds,
    population: s.population,
    happiness: s.happiness,
    powerUsed: s.powerUsed,
    powerCap: s.powerCap,
    demand: s.demand,
    cashflow: s.cashflow,
    timeOfDay: s.timeOfDay,
    dayCount: s.dayCount,
    econAccum: s.econAccum,
    nextId: s.nextId,
    events: s.events,
    toasts: s.toasts,
    gameTime: s.gameTime,
    incident: s.incident,
    incidentMods: { ...s.incidentMods },
    incidentLossAcc: 0,
    incidentSerial: s.incidentSerial,
  };
}

function applyDraft(s: CityState, d: Draft): Partial<CityState> {
  return {
    seed: d.seed,
    roads: d.roads,
    zones: d.zones,
    buildings: d.buildings,
    funds: d.funds,
    population: d.population,
    happiness: d.happiness,
    powerUsed: d.powerUsed,
    powerCap: d.powerCap,
    demand: d.demand,
    cashflow: d.cashflow,
    timeOfDay: d.timeOfDay,
    dayCount: d.dayCount,
    econAccum: d.econAccum,
    nextId: d.nextId,
    events: d.events,
    toasts: d.toasts,
    gameTime: d.gameTime,
    incident: d.incident ? { ...d.incident } : null,
    incidentMods: d.incidentMods,
    incidentSerial: d.incidentSerial,
    ...computeJobTotals(d),
  };
}

function computeJobTotals(d: Draft) {
  let jobsTotal = 0;
  let jobsFilled = 0;
  for (const b of Object.values(d.buildings)) {
    jobsTotal += b.jobs;
    jobsFilled += b.jobsFilled;
  }
  return { jobsTotal, jobsFilled };
}

function buildInitialCity(seed: number): Partial<CityState> {
  const d: Draft = {
    seed,
    roads: {},
    zones: {},
    buildings: {},
    funds: BALANCE.startingFunds,
    population: 0,
    happiness: 72,
    powerUsed: 0,
    powerCap: 0,
    demand: { r: 55, c: 35, i: 35 },
    cashflow: { income: 0, expenses: 0 },
    timeOfDay: 9.6,
    dayCount: 1,
    econAccum: 0,
    nextId: 1,
    events: [],
    toasts: [],
    gameTime: 0,
    incident: null,
    incidentMods: { ...NEUTRAL_MODS },
    incidentLossAcc: 0,
    incidentSerial: 1,
  };

  const starter = generateStarterCity(seed);
  for (const r of starter.roads) createRoadTile(d, r.x, r.y);
  for (const z of starter.zones) createZoneTile(d, z.kind, z.x, z.y);
  for (const s of starter.services) {
    createService(d, s.kind, s.x, s.y);
  }
  // Develop pre-built zones with varied occupancy (roads must exist first).
  for (const z of starter.zones) {
    if (!z.developed) continue;
    const b = developZoneAt(d, z.x, z.y);
    if (b && b.kind === "residential") {
      const ratio = 0.55 + 0.3 * ((z.x * 7 + z.y * 13 + seed) % 10) / 10;
      d.buildings[b.id] = {
        ...d.buildings[b.id],
        occupancy: Math.round(b.capacity * ratio),
        age: 5 + ((z.x * 31 + z.y * 17) % 120),
      };
    } else if (b) {
      d.buildings[b.id] = { ...d.buildings[b.id], age: 5 + ((z.x * 31 + z.y * 17) % 120) };
    }
  }
  // Run one economy tick to settle power/jobs/cashflow.
  settleEconomy(d);

  return {
    seed,
    ...applyDraft({} as CityState, d),
    timeOfDay: 9.6,
    dayCount: 1,
    speed: 1,
    selection: null,
    activeTool: "select",
    fx: [],
    camFocus: null,
  };
}

export const TOOL_COSTS: Record<Exclude<ToolId, "select">, number> = {
  road: BALANCE.costs.road,
  residential: BALANCE.costs.residential,
  commercial: BALANCE.costs.commercial,
  industrial: BALANCE.costs.industrial,
  power: BALANCE.costs.power,
  fire: BALANCE.costs.fire,
  park: BALANCE.costs.park,
  bulldoze: BALANCE.costs.bulldoze,
};

let toastCounter = 1000;

export const useCityStore = create<CityState>((set, get) => ({
  seed: DEFAULT_SEED,
  roads: {},
  zones: {},
  buildings: {},
  funds: BALANCE.startingFunds,
  population: 0,
  happiness: 72,
  powerUsed: 0,
  powerCap: 0,
  demand: { r: 55, c: 35, i: 35 },
  cashflow: { income: 0, expenses: 0 },
  jobsFilled: 0,
  jobsTotal: 0,
  timeOfDay: 9.6,
  dayCount: 1,
  autoCycle: true,
  speed: 1,
  activeTool: "select",
  selection: null,
  welcomeOpen: true,
  resetOpen: false,
  events: [],
  toasts: [],
  fx: [],
  nextId: 1,
  fxId: 1,
  gameTime: 0,
  econAccum: 0,
  camResetToken: 0,
  camFocus: null,
  lastFundsWarn: 0,
  incident: null,
  incidentMods: { ...NEUTRAL_MODS },
  incidentSerial: 1,
  ...buildInitialCity(DEFAULT_SEED),

  initFromLocation: () => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("seed");
    const seed = raw ? Math.abs(Math.floor(Number(raw))) || DEFAULT_SEED : DEFAULT_SEED;
    if (seed !== get().seed) {
      set((s) => ({ ...buildInitialCity(seed), welcomeOpen: s.welcomeOpen }));
    }
  },

  setTool: (t) => set({ activeTool: t, selection: t === "select" ? get().selection : null }),

  canAfford: (tool) => {
    if (tool === "select") return true;
    return get().funds >= TOOL_COSTS[tool];
  },

  placeAt: (x, y) => {
    const s = get();
    const tool = s.activeTool;
    if (tool === "select") return;
    const cost = TOOL_COSTS[tool];

    const fail = (reason: string) => {
      const now = Date.now();
      if (now - s.lastFundsWarn > 1500) {
        set({ lastFundsWarn: now });
        get().pushToast(reason === "funds" ? "error" : "warn", reason === "funds" ? "Insufficient funds" : reason);
      }
    };

    if (tool === "bulldoze") {
      const d = draftFrom(s);
      const occ = occupancyAt(d, x, y);
      if (!occ) return;
      if (s.funds < cost) return fail("funds");
      let removedName = "";
      if (occ.type === "road") {
        removeRoadAt(d, x, y);
        emit(d, "ROAD_BULLDOZED");
      } else if (occ.type === "zone") {
        removeZoneAt(d, x, y);
      } else {
        const b = removeBuilding(d, occ.id);
        removedName = b?.name ?? "";
        emit(d, "BUILDING_BULLDOZED", removedName);
      }
      d.funds -= cost;
      const [wx, wz] = tileToWorld(x, y);
      set((st) => ({
        ...applyDraft(st, d),
        selection: null,
        fx: [
          ...st.fx,
          { id: st.fxId, kind: "puff" as const, pos: [wx, 0.3, wz] as [number, number, number] },
          { id: st.fxId + 1, kind: "cost" as const, pos: [wx, 0.7, wz] as [number, number, number], text: `-$${cost}` },
        ],
        fxId: st.fxId + 2,
      }));
      return;
    }

    // Placement tools
    if (s.funds < cost) return fail("funds");
    const d = draftFrom(s);

    if (tool === "road") {
      if (!isBuildable(d, x, y)) return;
      if (!createRoadTile(d, x, y)) return;
      emit(d, "ROAD_PLACED");
    } else if (tool === "residential" || tool === "commercial" || tool === "industrial") {
      if (!isBuildable(d, x, y)) return;
      if (!createZoneTile(d, tool as ZoneKind, x, y)) return;
      emit(d, "BUILDING_PLACED");
    } else if (tool === "power" || tool === "fire" || tool === "park") {
      if (!isBuildable(d, x, y)) return;
      const b = createService(d, tool, x, y);
      if (!b) return;
      emit(d, "BUILDING_PLACED", b.name);
    } else {
      return;
    }

    d.funds -= cost;
    const [wx, wz] = tileToWorld(x, y);
    const fxKind = tool === "road" || tool === "residential" || tool === "commercial" || tool === "industrial" ? "cost" : "puff";
    set((st) => ({
      ...applyDraft(st, d),
      fx: [
        ...st.fx,
        { id: st.fxId, kind: "cost" as const, pos: [wx, 0.7, wz] as [number, number, number], text: `-$${cost}` },
        ...(fxKind === "puff"
          ? [{ id: st.fxId + 1, kind: "puff" as const, pos: [wx, 0.25, wz] as [number, number, number] }]
          : []),
      ],
      fxId: st.fxId + 2,
    }));
  },

  select: (sel) => set({ selection: sel }),

  setSpeed: (sp) => set({ speed: Math.max(0, Math.min(3, sp)) }),
  togglePause: () => set((s) => ({ speed: s.speed === 0 ? 1 : 0 })),

  setTimeOfDay: (h) => set({ timeOfDay: ((h % 24) + 24) % 24 }),
  setAutoCycle: (b) => set({ autoCycle: b }),

  tick: (dt) => {
    const s = get();
    const mult = SPEED_MULTIPLIERS[s.speed] ?? 0;
    if (mult === 0) return;
    const d = draftFrom(s);
    tickIncident(d, dt * mult);
    tickSim(d, dt * mult);
    if (s.autoCycle) {
      d.timeOfDay = (d.timeOfDay + (dt * mult * 24) / 160) % 24;
      if (d.timeOfDay < s.timeOfDay) d.dayCount = s.dayCount + 1;
    }
    set(applyDraft(s, d));
  },

  resetCity: () => {
    const seed = get().seed;
    set((s) => ({
      ...buildInitialCity(seed),
      welcomeOpen: s.welcomeOpen,
      resetOpen: false,
      toasts: [{ id: ++toastCounter, kind: "info", text: "City reset to its founding state" }],
    }));
  },

  setWelcomeOpen: (b) => set({ welcomeOpen: b }),
  setResetOpen: (b) => set({ resetOpen: b }),
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  pushToast: (kind, text) =>
    set((s) => {
      const rest = s.toasts.filter((t) => t.text !== text);
      return { toasts: [...rest.slice(-3), { id: ++toastCounter, kind, text }] };
    }),
  pushFx: (fx) => set((s) => ({ fx: [...s.fx, { ...fx, id: s.fxId }], fxId: s.fxId + 1 })),
  removeFx: (id) => set((s) => ({ fx: s.fx.filter((f) => f.id !== id) })),
  triggerRain: () => {
    const s = get();
    if (s.incident && s.incident.status !== "resolved") {
      get().pushToast("warn", "An incident is already active — let it resolve first");
      return;
    }
    const d = draftFrom(s);
    if (!startRainIncident(d)) return;
    set((st) => ({
      ...applyDraft(st, d),
      toasts: [...st.toasts.slice(-2), { id: ++toastCounter, kind: "info", text: "Heavy rain front approaching Metrovale" }],
    }));
  },

  triggerFire: () => {
    const s = get();
    if (s.incident && s.incident.status !== "resolved") {
      get().pushToast("warn", "An incident is already active — let it resolve first");
      return;
    }
    const d = draftFrom(s);
    const preferred =
      s.selection?.type === "building" ? s.selection.id : undefined;
    const target = pickFireTarget(d, preferred);
    if (!target) {
      get().pushToast("warn", "No developed building available as a fire target");
      return;
    }
    startFireIncident(d, target);
    set((st) => ({
      ...applyDraft(st, d),
      toasts: [...st.toasts.slice(-2), { id: ++toastCounter, kind: "error", text: `Fire reported at ${target.name}` }],
    }));
    // frame the incident
    get().focusCamera([target.x + target.w / 2 - 12, target.y + target.d / 2 - 12], 55);
  },

  markEventSending: (eventId) =>
    set((s) => updateEventStatus(s, eventId, "sending")),
  markEventSent: (eventId) =>
    set((s) => updateEventStatus(s, eventId, "sent")),
  markEventFailed: (eventId, error) =>
    set((s) => updateEventStatus(s, eventId, "failed", error)),
  setSlackRoot: (ts, permalink) =>
    set((s) =>
      s.incident
        ? {
            incident: {
              ...s.incident,
              slackRootMessageTs: ts,
              slackPermalink: permalink ?? s.incident.slackPermalink,
            },
          }
        : {},
    ),
  setSheetLogged: () =>
    set((s) => (s.incident ? { incident: { ...s.incident, sheetLogged: true } } : {})),
  setIncidentReportingError: (msg) =>
    set((s) => (s.incident ? { incident: { ...s.incident, reportingError: msg } } : {})),

  resetCamera: () => set((s) => ({ camResetToken: s.camResetToken + 1 })),
  focusCamera: (target, zoom) =>
    set((s) => ({ camFocus: { target, zoom, token: (s.camFocus?.token ?? 0) + 1 } })),
}));

function updateEventStatus(
  s: CityState,
  eventId: string,
  status: "sending" | "sent" | "failed",
  error?: string,
): Partial<CityState> {
  if (!s.incident) return {};
  const timeline = s.incident.timeline.map((e) =>
    e.id === eventId ? { ...e, externalReportStatus: status, error } : e,
  );
  const sent =
    status === "sent"
      ? [...s.incident.sentExternalEventIds, eventId]
      : s.incident.sentExternalEventIds;
  return {
    incident: { ...s.incident, timeline, sentExternalEventIds: sent },
  };
}

/** Is a tile next to a road (used by placement hints in UI). */
export function selectRoadAccessForSelection(s: CityState): boolean | null {
  const sel = s.selection;
  if (!sel) return null;
  if (sel.type === "building") {
    const b = s.buildings[sel.id];
    return b ? b.roadAccess : null;
  }
  if (sel.type === "zone") {
    const z = Object.values(s.zones).find((zz) => zz.id === sel.id);
    return z ? hasRoadAccess(s.roads, z.x, z.y, 1, 1) : null;
  }
  return null;
}

if (typeof window !== "undefined") {
  (window as unknown as { __city: typeof useCityStore }).__city = useCityStore;
}

export { isWater, key, powerUseOf };
