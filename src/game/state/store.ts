import { create } from "zustand";
import {
  BULLDOZE,
  COSTS,
  GROWTH,
  SPEEDS,
  START,
  TICK,
  formatMoney,
  type SpeedId,
  type StructureKind,
} from "../config/balance";
import type { ToolId } from "../config/tools";
import { emit } from "./events";
import type {
  Alert,
  Building,
  CityIncident,
  CityStats,
  Demand,
  DisasterType,
  Economy,
  HappinessReason,
  IntegrationHealth,
  RoadTile,
  Selection,
  TimeState,
} from "./types";
import { generateCity, makeBuilding, modelFor } from "../sim/generate";
import {
  facingRoad,
  hasRoadAccess,
  refreshAllMasks,
  refreshMasks,
  tileKey,
  yawToward,
  type RoadMap,
} from "../sim/roadGraph";
import { canBulldoze, canPlace, roadRun, type WorldSnapshot } from "../sim/placement";
import {
  createFireIncident,
  createRainIncident,
  pickFireTarget,
  stepIncident,
  stepRepairs,
  type IncidentContext,
} from "../sim/incidents";
import { DISASTER_LABEL, RAIN, SEVERITY_LABEL, phasesFor } from "../config/disasters";
import {
  queueIncidentReport,
  resetReporting,
  setReportStatusSink,
} from "../net/reporting";
import {
  applyPower,
  computeDemand,
  computeHappiness,
  computeStats,
  developAndUpgrade,
  growOccupancy,
  isZone,
  runEconomy,
  type PowerResult,
} from "../sim/tick";

const emptyEconomy = (): Economy => ({
  funds: START.funds,
  lastIncome: 0,
  lastExpenses: 0,
  net: 0,
  incomeByKind: { residential: 0, commercial: 0, industrial: 0 },
  expensesByKind: { road: 0, park: 0, power: 0, fire: 0, civic: 0 },
});

const emptyStats = (): CityStats => ({
  population: 0,
  housing: 0,
  jobs: 0,
  jobsFilled: 0,
  workforce: 0,
  unemployment: 0,
  happiness: START.happiness,
  powerCapacity: 0,
  powerUsage: 0,
  buildings: 0,
  roads: 0,
  parks: 0,
});

export type GameState = {
  // ── Structural: changes rarely, drives 3D rebuilds ──────────────────────
  seed: number;
  terrain: Uint8Array;
  roads: RoadMap;
  buildings: Map<string, Building>;
  /** every footprint tile -> owning building id */
  occupancy: Map<string, string>;
  structureVersion: number;

  // ── Numeric: changes every tick, read by UI only ─────────────────────────
  economy: Economy;
  stats: CityStats;
  demand: Demand;
  happinessReasons: HappinessReason[];
  power: PowerResult;
  time: TimeState;
  simVersion: number;

  // ── UI ───────────────────────────────────────────────────────────────────
  tool: ToolId;
  selection: Selection;
  showWelcome: boolean;
  confirmReset: boolean;
  alerts: Alert[];

  // ── Disaster response ────────────────────────────────────────────────────
  /** At most one major incident runs at a time. */
  incident: CityIncident | null;
  /** Most recent resolved incidents, newest first. */
  incidentHistory: CityIncident[];
  integration: IntegrationHealth | null;
  integrationChecking: boolean;

  // ── Actions ──────────────────────────────────────────────────────────────
  init: (seed: number) => void;
  resetCity: () => void;
  setTool: (tool: ToolId) => void;
  setSelection: (selection: Selection) => void;
  setSpeed: (speed: SpeedId) => void;
  togglePause: () => void;
  dismissWelcome: () => void;
  setConfirmReset: (open: boolean) => void;

  place: (kind: StructureKind, x: number, z: number) => boolean;
  placeRoadRun: (
    from: { x: number; z: number },
    to: { x: number; z: number },
  ) => boolean;
  bulldoze: (x: number, z: number) => boolean;

  advanceClock: (simSeconds: number) => void;
  cityTick: () => void;
  economyTick: () => void;

  triggerDisaster: (type: DisasterType) => boolean;
  /** Reason the trigger is unavailable, or null when it can be used. */
  disasterBlockedReason: (type: DisasterType) => string | null;
  setIntegration: (health: IntegrationHealth | null) => void;
  setIntegrationChecking: (checking: boolean) => void;
  markReportStatus: (
    incidentId: string,
    eventId: string,
    status: "sending" | "sent" | "failed",
    detail?: { slackTs?: string; permalink?: string; sheetLogged?: boolean; error?: string },
  ) => void;

  snapshot: () => WorldSnapshot;
};

function footprintFor(kind: StructureKind): [number, number] {
  return kind === "power" ? [2, 2] : [1, 1];
}

function rebuildOccupancy(buildings: Map<string, Building>): Map<string, string> {
  const map = new Map<string, string>();
  for (const b of buildings.values()) {
    for (let iz = b.origin.z; iz < b.origin.z + b.footprint[1]; iz++) {
      for (let ix = b.origin.x; ix < b.origin.x + b.footprint[0]; ix++) {
        map.set(tileKey(ix, iz), b.id);
      }
    }
  }
  return map;
}

/** Recomputes road access for every building — cheap at this grid size. */
function refreshRoadAccess(buildings: Map<string, Building>, roads: RoadMap) {
  for (const b of buildings.values()) {
    b.roadAccess = hasRoadAccess(
      roads,
      b.origin.x,
      b.origin.z,
      b.footprint[0],
      b.footprint[1],
    );
    // Face the road once one appears.
    if (b.roadAccess && b.assetId) {
      const road = facingRoad(
        roads,
        b.origin.x,
        b.origin.z,
        b.footprint[0],
        b.footprint[1],
      );
      if (road) {
        b.rotationY = yawToward(
          b.origin.x + (b.footprint[0] - 1) / 2,
          b.origin.z + (b.footprint[1] - 1) / 2,
          road.x,
          road.z,
        );
      }
    }
  }
}

export const useGame = create<GameState>((set, get) => ({
  seed: 42,
  terrain: new Uint8Array(0),
  roads: new Map(),
  buildings: new Map(),
  occupancy: new Map(),
  structureVersion: 0,

  economy: emptyEconomy(),
  stats: emptyStats(),
  demand: { residential: 0.5, commercial: 0.35, industrial: 0.3 },
  happinessReasons: [],
  power: { capacity: 0, usage: 0, shortage: false, unpowered: 0 },
  time: { hour: 9.2, day: 1, speed: "normal", ticks: 0 },
  simVersion: 0,

  tool: "select",
  selection: null,
  showWelcome: true,
  confirmReset: false,
  alerts: [],

  incident: null,
  incidentHistory: [],
  integration: null,
  integrationChecking: false,

  init: (seed) => {
    resetReporting();
    const city = generateCity(seed);
    const occupancy = rebuildOccupancy(city.buildings);
    refreshRoadAccess(city.buildings, city.roads);
    const power = applyPower(city.buildings);
    const stats = computeStats(city.buildings, city.roads, power, START.happiness);
    const economy = runEconomy(city.buildings, city.roads, emptyEconomy());
    economy.funds = START.funds;

    set({
      seed,
      terrain: city.terrain,
      roads: city.roads,
      buildings: city.buildings,
      occupancy,
      structureVersion: get().structureVersion + 1,
      economy,
      stats,
      power,
      demand: { residential: 0.62, commercial: 0.34, industrial: 0.28 },
      happinessReasons: [],
      time: { hour: 9.2, day: 1, speed: "normal", ticks: 0 },
      simVersion: 0,
      selection: null,
      tool: "select",
      alerts: [],
      incident: null,
      incidentHistory: [],
    });
  },

  resetCity: () => {
    get().init(get().seed);
    set({ confirmReset: false, showWelcome: false });
  },

  setTool: (tool) =>
    set((s) => ({ tool, selection: tool === "select" ? s.selection : null })),

  setSelection: (selection) => set({ selection }),

  setSpeed: (speed) => set((s) => ({ time: { ...s.time, speed } })),

  togglePause: () =>
    set((s) => ({
      time: {
        ...s.time,
        speed: s.time.speed === "pause" ? "normal" : "pause",
      },
    })),

  dismissWelcome: () => set({ showWelcome: false }),
  setConfirmReset: (confirmReset) => set({ confirmReset }),

  snapshot: () => {
    const s = get();
    return {
      terrain: s.terrain,
      roads: s.roads,
      occupancy: s.occupancy,
      buildings: s.buildings,
      funds: s.economy.funds,
    };
  },

  place: (kind, x, z) => {
    const s = get();
    const [w, d] = footprintFor(kind);
    const check = canPlace(s.snapshot(), kind, x, z, w, d);
    if (!check.ok) {
      emit({ type: "PLACEMENT_REJECTED", reason: check.reason ?? "Cannot build here" });
      return false;
    }

    if (kind === "road") {
      return s.placeRoadRun({ x, z }, { x, z });
    }

    const buildings = new Map(s.buildings);
    const now = performance.now();
    const b = makeBuilding({
      kind: kind as Building["kind"],
      x,
      z,
      w,
      d,
      roads: s.roads,
      now,
      status: isZone(kind as Building["kind"]) ? "zoned" : "operational",
      assetId: null,
    });
    if (isZone(b.kind)) {
      b.developTicks =
        GROWTH.developTicksMin +
        Math.round(
          (GROWTH.developTicksMax - GROWTH.developTicksMin) *
            (1 - s.demand[b.kind as "residential"]),
        );
    }
    buildings.set(b.id, b);

    const occupancy = rebuildOccupancy(buildings);
    refreshRoadAccess(buildings, s.roads);
    const power = applyPower(buildings);

    set({
      buildings,
      occupancy,
      power,
      structureVersion: s.structureVersion + 1,
      economy: { ...s.economy, funds: s.economy.funds - check.cost },
    });
    emit({ type: "BUILDING_PLACED", building: b });
    return true;
  },

  placeRoadRun: (from, to) => {
    const s = get();
    const snap = s.snapshot();
    const candidates = roadRun(from, to).filter((t) => {
      const check = canPlace(snap, "road", t.x, t.z, 1, 1);
      return check.ok;
    });

    if (candidates.length === 0) {
      const single = canPlace(snap, "road", to.x, to.z, 1, 1);
      emit({
        type: "PLACEMENT_REJECTED",
        reason: single.reason ?? "Cannot build a road here",
      });
      return false;
    }

    const affordable = Math.min(
      candidates.length,
      Math.floor(s.economy.funds / COSTS.road),
    );
    if (affordable === 0) {
      emit({ type: "PLACEMENT_REJECTED", reason: "Not enough funds" });
      return false;
    }

    const roads: RoadMap = new Map(s.roads);
    const now = performance.now();
    const placed: RoadTile[] = [];
    for (let i = 0; i < affordable; i++) {
      const { x, z } = candidates[i];
      const tile: RoadTile = {
        id: `r:${x},${z}`,
        x,
        z,
        mask: 0,
        traffic: 0,
        blocked: false,
        builtAt: now,
      };
      roads.set(tileKey(x, z), tile);
      placed.push(tile);
    }
    for (const t of placed) refreshMasks(roads, t.x, t.z);

    const buildings = new Map(s.buildings);
    refreshRoadAccess(buildings, roads);
    const cost = placed.length * COSTS.road;

    set({
      roads,
      buildings,
      structureVersion: s.structureVersion + 1,
      economy: { ...s.economy, funds: s.economy.funds - cost },
    });
    emit({ type: "ROAD_PLACED", roads: placed, cost });
    return true;
  },

  bulldoze: (x, z) => {
    const s = get();
    const check = canBulldoze(s.snapshot(), x, z);
    if (!check.ok) {
      emit({ type: "PLACEMENT_REJECTED", reason: check.reason ?? "Nothing here" });
      return false;
    }

    if (check.target === "road") {
      if (s.economy.funds < BULLDOZE.roadFee) {
        emit({ type: "PLACEMENT_REJECTED", reason: "Not enough funds" });
        return false;
      }
      const roads: RoadMap = new Map(s.roads);
      const key = tileKey(x, z);
      const removed = roads.get(key)!;
      roads.delete(key);
      refreshAllMasks(roads);
      const buildings = new Map(s.buildings);
      refreshRoadAccess(buildings, roads);
      set({
        roads,
        buildings,
        structureVersion: s.structureVersion + 1,
        economy: { ...s.economy, funds: s.economy.funds - BULLDOZE.roadFee },
        selection:
          s.selection?.type === "road" && s.selection.id === removed.id
            ? null
            : s.selection,
      });
      emit({ type: "ROAD_BULLDOZED", road: removed });
      return true;
    }

    const id = s.occupancy.get(tileKey(x, z))!;
    const target = s.buildings.get(id);
    if (!target) return false;
    // Founding landmarks are part of the city, not player scenery.
    if (target.kind === "civic") {
      emit({
        type: "PLACEMENT_REJECTED",
        reason: "Founding landmarks cannot be demolished",
      });
      return false;
    }

    const buildings = new Map(s.buildings);
    buildings.delete(id);
    const occupancy = rebuildOccupancy(buildings);
    refreshRoadAccess(buildings, s.roads);
    const power = applyPower(buildings);
    const refund = Math.round(COSTS[target.kind] * BULLDOZE.refund);

    set({
      buildings,
      occupancy,
      power,
      structureVersion: s.structureVersion + 1,
      economy: { ...s.economy, funds: s.economy.funds + refund },
      selection:
        s.selection?.type === "building" && s.selection.id === id
          ? null
          : s.selection,
    });
    emit({ type: "BUILDING_BULLDOZED", building: target, refund });
    return true;
  },

  disasterBlockedReason: (type) => {
    const s = get();
    if (s.incident && s.incident.status !== "resolved") {
      return `${DISASTER_LABEL[s.incident.type]} incident ${s.incident.id} is still active.`;
    }
    if (type === "fire") {
      const target = pickFireTarget(
        s.buildings,
        s.selection?.type === "building" ? s.selection.id : undefined,
        s.seed,
      );
      if (!target) return "No developed building is available to ignite.";
    }
    return null;
  },

  triggerDisaster: (type) => {
    const s = get();
    // Single source of truth for the guard, so a double click cannot race it.
    if (s.disasterBlockedReason(type)) return false;

    const ctx: IncidentContext = {
      buildings: s.buildings,
      roads: s.roads,
      terrain: s.terrain,
      seed: s.seed,
      stats: s.stats,
      economy: s.economy,
      now: Date.now(),
    };

    let incident: CityIncident;
    if (type === "rain") {
      incident = createRainIncident(ctx);
    } else {
      const target = pickFireTarget(
        s.buildings,
        s.selection?.type === "building" ? s.selection.id : undefined,
        s.seed,
      );
      if (!target) return false;
      incident = createFireIncident(ctx, target);
    }

    set({
      incident,
      structureVersion: s.structureVersion + 1,
      simVersion: s.simVersion + 1,
      // Show the player exactly what is burning.
      selection:
        type === "fire" && incident.targetBuildingId
          ? { type: "building", id: incident.targetBuildingId }
          : s.selection,
    });

    emit({ type: "INCIDENT_STARTED", incident });
    for (const entry of incident.timeline) {
      if (entry.externalReportStatus === "pending") {
        queueIncidentReport(incident, entry);
      }
    }
    return true;
  },

  setIntegration: (integration) => set({ integration }),
  setIntegrationChecking: (integrationChecking) => set({ integrationChecking }),

  markReportStatus: (incidentId, evtId, status, detail) =>
    set((s) => {
      const apply = (inc: CityIncident): CityIncident => {
        if (inc.id !== incidentId) return inc;
        const timeline = inc.timeline.map((e) =>
          e.id === evtId
            ? { ...e, externalReportStatus: status, error: detail?.error }
            : e,
        );
        const sent =
          status === "sent" && !inc.sentExternalEventIds.includes(evtId)
            ? [...inc.sentExternalEventIds, evtId]
            : inc.sentExternalEventIds;
        return {
          ...inc,
          timeline,
          sentExternalEventIds: sent,
          slackRootMessageTs: detail?.slackTs ?? inc.slackRootMessageTs,
          slackPermalink: detail?.permalink ?? inc.slackPermalink,
          sheetLogged: detail?.sheetLogged ?? inc.sheetLogged,
          reportingError: status === "failed" ? detail?.error : undefined,
        };
      };

      return {
        incident: s.incident ? apply(s.incident) : s.incident,
        incidentHistory: s.incidentHistory.map(apply),
        simVersion: s.simVersion + 1,
      };
    }),

  advanceClock: (simSeconds) =>
    set((s) => {
      const hours = (simSeconds * TICK.clockMinutesPerSecond) / 60;
      let hour = s.time.hour + hours;
      let day = s.time.day;
      while (hour >= 24) {
        hour -= 24;
        day += 1;
      }
      return { time: { ...s.time, hour, day } };
    }),

  cityTick: () => {
    const s = get();
    const buildings = s.buildings;
    const before = s.stats.population;
    const dt = TICK.city;

    // ── Disasters run first, so damage feeds power and the economy this tick ──
    let incident = s.incident;
    let incidentStructural = false;
    let resolvedIncident: CityIncident | null = null;
    const toReport: Array<{ incident: CityIncident; eventId: string }> = [];

    if (incident && incident.status !== "resolved") {
      const ctx: IncidentContext = {
        buildings,
        roads: s.roads,
        terrain: s.terrain,
        seed: s.seed,
        stats: s.stats,
        economy: s.economy,
        now: Date.now(),
      };
      // stepIncident mutates the incident object in place; clone so React sees it.
      const working: CityIncident = {
        ...incident,
        timeline: [...incident.timeline],
        affectedBuildingIds: [...incident.affectedBuildingIds],
        damagedBuildingIds: [...incident.damagedBuildingIds],
        blockedRoadIds: [...incident.blockedRoadIds],
        sentExternalEventIds: [...incident.sentExternalEventIds],
      };
      const step = stepIncident(working, ctx, dt);
      incident = working;
      incidentStructural = step.structural;
      for (const entry of step.reportable) {
        toReport.push({ incident: working, eventId: entry.id });
      }
      if (step.resolved) resolvedIncident = working;
    }

    const repairsChanged = stepRepairs(buildings, dt);

    const { developed, upgraded } = developAndUpgrade(
      buildings,
      s.demand,
      s.stats.happiness,
      performance.now(),
      modelFor,
    );

    growOccupancy(buildings, s.stats, s.demand);

    // A storm at its peak takes a slice of generating capacity off the grid.
    const capacityPenalty =
      incident && incident.type === "rain" && incident.status !== "resolved"
        ? RAIN.powerCapacityLossFactor * incident.intensity
        : 0;

    const power = applyPower(buildings, capacityPenalty);
    const stats = computeStats(buildings, s.roads, power, s.stats.happiness);
    const happiness = computeHappiness(
      buildings,
      stats,
      power,
      s.economy.funds,
      s.stats.happiness,
      incident && incident.status !== "resolved" ? incident : null,
    );
    stats.happiness = happiness.value;

    if (incident && incident.status !== "resolved") {
      incident.peakPowerCapacityLoss = Math.max(
        incident.peakPowerCapacityLoss,
        Math.round(
          (s.stats.powerCapacity || power.capacity) - power.capacity > 0
            ? (s.stats.powerCapacity || power.capacity) - power.capacity
            : incident.peakPowerCapacityLoss,
        ),
      );
      incident.happinessDelta =
        Math.round((stats.happiness - incident.baselineHappiness) * 10) / 10;
    }

    const structureChanged =
      developed.length > 0 || upgraded.length > 0 || incidentStructural || repairsChanged;

    const history =
      resolvedIncident !== null
        ? [resolvedIncident, ...s.incidentHistory].slice(0, 8)
        : s.incidentHistory;

    set({
      power,
      stats,
      happinessReasons: happiness.reasons,
      incident,
      incidentHistory: history,
      simVersion: s.simVersion + 1,
      structureVersion: structureChanged
        ? s.structureVersion + 1
        : s.structureVersion,
      time: { ...s.time, ticks: s.time.ticks + 1 },
    });

    // Reporting happens after the state write so the queue sees final numbers.
    for (const item of toReport) {
      const current = get().incident;
      const entry = current?.timeline.find((e) => e.id === item.eventId);
      if (current && entry) queueIncidentReport(current, entry);
    }
    if (resolvedIncident) {
      emit({ type: "INCIDENT_RESOLVED", incident: resolvedIncident });
    }

    developed.forEach((b) => emit({ type: "BUILDING_DEVELOPED", building: b }));
    upgraded.forEach((b) => emit({ type: "BUILDING_UPGRADED", building: b }));
    if (Math.round(stats.population) !== Math.round(before)) {
      emit({
        type: "POPULATION_CHANGED",
        population: stats.population,
        delta: stats.population - before,
      });
    }
  },

  economyTick: () => {
    const s = get();
    const economy = runEconomy(s.buildings, s.roads, s.economy);
    const demand = computeDemand(s.stats, s.demand, s.buildings);

    const alerts: Alert[] = [];
    // economyTick rebuilds this array from scratch, so an incident alert has to be
    // composed here rather than pushed from the disaster code.
    const active = s.incident;
    if (active && active.status !== "resolved") {
      const phase = phasesFor(active.type)[active.phase];
      alerts.push({
        id: `incident-${active.id}`,
        level: active.severity === "critical" || active.severity === "high" ? "critical" : "warn",
        title: `${DISASTER_LABEL[active.type]} — ${SEVERITY_LABEL[active.severity]}`,
        detail: `${active.id} · ${phase?.label ?? active.status}${
          active.targetName ? ` at ${active.targetName}` : ""
        }. Estimated loss ${formatMoney(active.economicLoss)}.`,
        at: performance.now(),
      });
    }
    if (s.power.shortage) {
      alerts.push({
        id: "power",
        level: "critical",
        title: "Power shortage",
        detail: `${s.power.unpowered} building${s.power.unpowered === 1 ? "" : "s"} have gone dark. Build another power plant.`,
        at: performance.now(),
      });
    }
    if (economy.net < 0 && economy.funds < 6000) {
      alerts.push({
        id: "budget",
        level: "warn",
        title: "Running a deficit",
        detail: "Expenses exceed tax income. Grow your tax base or demolish upkeep.",
        at: performance.now(),
      });
    }
    if (s.stats.unemployment > 0.2 && s.stats.workforce > 20) {
      alerts.push({
        id: "jobs",
        level: "warn",
        title: "Unemployment rising",
        detail: "Zone commercial or industrial land to create jobs.",
        at: performance.now(),
      });
    }
    if (s.stats.housing - s.stats.population < 12 && s.stats.housing > 0) {
      alerts.push({
        id: "housing",
        level: "info",
        title: "Housing is tight",
        detail: "Zone more residential land so new residents can move in.",
        at: performance.now(),
      });
    }

    set({ economy, demand, alerts, simVersion: s.simVersion + 1 });

    emit({
      type: "ECONOMY_TICK",
      income: economy.lastIncome,
      expenses: economy.lastExpenses,
      funds: economy.funds,
    });
    if (s.power.shortage) {
      emit({
        type: "POWER_SHORTAGE",
        usage: s.power.usage,
        capacity: s.power.capacity,
        affected: s.power.unpowered,
      });
    }
    emit({ type: "CITY_SNAPSHOT", stats: s.stats });
  },
}));

// The reporting queue reports back through the store without importing it.
setReportStatusSink((incidentId, evtId, status, detail) =>
  useGame.getState().markReportStatus(incidentId, evtId, status, detail),
);

export const speedMultiplier = (id: SpeedId) =>
  SPEEDS.find((s) => s.id === id)?.multiplier ?? 1;
