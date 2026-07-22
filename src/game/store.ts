"use client";

import { create } from "zustand";
import { ASSET_VARIANTS, BALANCE, TOOL_COSTS, TOOL_FOOTPRINTS, toolToKind } from "./config";
import { createBuilding, generateStarterCity, hash, pick } from "./generator";
import { updateRoadConnections } from "./roads";
import {
  MAP_SIZE,
  WATER_START,
  gridKey,
  type BuildingEntity,
  type CityEvent,
  type Demand,
  type Feedback,
  type GridPosition,
  type RoadEntity,
  type Selection,
  type SimSpeed,
  type TimeMode,
  type Tool,
  type ZoneCategory,
  type ZoneEntity,
} from "./types";

type CameraPreset = "overview" | "downtown" | "homes" | "industry" | "waterfront";
type Validation = { valid: boolean; reason: string; cost: number };

type CityState = {
  seed: number;
  roads: Record<string, RoadEntity>;
  buildings: Record<string, BuildingEntity>;
  zones: Record<string, ZoneEntity>;
  funds: number;
  population: number;
  jobs: number;
  jobsFilled: number;
  happiness: number;
  powerCapacity: number;
  powerUsage: number;
  income: number;
  expenses: number;
  demand: Demand;
  speed: SimSpeed;
  previousSpeed: Exclude<SimSpeed, 0>;
  timeOfDay: number;
  timeMode: TimeMode;
  activeTool: Tool;
  hoveredTile: GridPosition | null;
  selection: Selection;
  feedback: Feedback[];
  events: CityEvent[];
  nextEventId: number;
  economyAccumulator: number;
  onboarding: boolean;
  resetConfirm: boolean;
  cameraCommand: { id: number; preset: CameraPreset };
  alert: string | null;
  happinessReason: string;
  initialize: (seed: number) => void;
  reset: () => void;
  setTool: (tool: Tool) => void;
  setHoveredTile: (position: GridPosition | null) => void;
  setSelection: (selection: Selection) => void;
  validatePlacement: (x: number, z: number, tool?: Tool) => Validation;
  useToolAt: (x: number, z: number) => void;
  setSpeed: (speed: SimSpeed) => void;
  togglePause: () => void;
  setTimeMode: (mode: TimeMode) => void;
  setOnboarding: (value: boolean) => void;
  setResetConfirm: (value: boolean) => void;
  commandCamera: (preset: CameraPreset) => void;
  tick: (seconds: number) => void;
};

const entityAt = (
  buildings: Record<string, BuildingEntity>,
  zones: Record<string, ZoneEntity>,
  roads: Record<string, RoadEntity>,
  x: number,
  z: number,
): Selection => {
  const road = roads[gridKey(x, z)];
  if (road) return { kind: "road", id: road.id };
  const zone = Object.values(zones).find((item) => item.x === x && item.z === z);
  if (zone) return { kind: "zone", id: zone.id };
  const building = Object.values(buildings).find((item) =>
    x >= item.x && x < item.x + item.footprint[0] && z >= item.z && z < item.z + item.footprint[1],
  );
  return building ? { kind: "building", id: building.id } : null;
};

const hasAdjacentRoad = (roads: Record<string, RoadEntity>, building: Pick<BuildingEntity, "x" | "z" | "footprint">) => {
  for (let x = building.x; x < building.x + building.footprint[0]; x += 1) {
    if (roads[gridKey(x, building.z - 1)] || roads[gridKey(x, building.z + building.footprint[1])]) return true;
  }
  for (let z = building.z; z < building.z + building.footprint[1]; z += 1) {
    if (roads[gridKey(building.x - 1, z)] || roads[gridKey(building.x + building.footprint[0], z)]) return true;
  }
  return false;
};

const initial = generateStarterCity(42);

export const useCityStore = create<CityState>((set, get) => ({
  seed: 42,
  ...initial,
  population: 220,
  jobs: 0,
  jobsFilled: 0,
  happiness: 74,
  powerCapacity: BALANCE.powerCapacity,
  powerUsage: 0,
  income: 0,
  expenses: 0,
  demand: { residential: 58, commercial: 51, industrial: 46 },
  speed: 1,
  previousSpeed: 1,
  timeOfDay: 9.5,
  timeMode: "auto",
  activeTool: "select",
  hoveredTile: null,
  selection: null,
  feedback: [],
  events: [],
  nextEventId: 1,
  economyAccumulator: 0,
  onboarding: true,
  resetConfirm: false,
  cameraCommand: { id: 0, preset: "overview" },
  alert: null,
  happinessReason: "Residents enjoy the waterfront parks.",

  initialize: (seed) => {
    if (get().seed === seed) return;
    const city = generateStarterCity(seed);
    set({ ...city, seed, selection: null, feedback: [], events: [], nextEventId: 1, economyAccumulator: 0 });
  },
  reset: () => {
    const city = generateStarterCity(get().seed);
    set({
      ...city,
      population: 220,
      happiness: 74,
      demand: { residential: 58, commercial: 51, industrial: 46 },
      speed: 1,
      timeOfDay: 9.5,
      timeMode: "auto",
      activeTool: "select",
      selection: null,
      feedback: [],
      events: [],
      nextEventId: 1,
      economyAccumulator: 0,
      resetConfirm: false,
      cameraCommand: { id: get().cameraCommand.id + 1, preset: "overview" },
    });
  },
  setTool: (activeTool) => set({ activeTool, selection: activeTool === "select" ? get().selection : null }),
  setHoveredTile: (hoveredTile) => set({ hoveredTile }),
  setSelection: (selection) => set({ selection }),
  validatePlacement: (x, z, requestedTool) => {
    const state = get();
    const tool = requestedTool ?? state.activeTool;
    const cost = TOOL_COSTS[tool];
    if (tool === "select") return { valid: true, reason: "", cost };
    if (state.funds < cost) return { valid: false, reason: "Not enough funds", cost };
    if (tool === "bulldoze") {
      return entityAt(state.buildings, state.zones, state.roads, x, z)
        ? { valid: true, reason: "", cost }
        : { valid: false, reason: "Nothing to remove", cost };
    }
    const footprint = TOOL_FOOTPRINTS[tool] ?? [1, 1];
    for (let dx = 0; dx < footprint[0]; dx += 1) {
      for (let dz = 0; dz < footprint[1]; dz += 1) {
        const tx = x + dx;
        const tz = z + dz;
        if (tx < 0 || tz < 0 || tx >= MAP_SIZE || tz >= WATER_START) return { valid: false, reason: "Outside buildable land", cost };
        if (entityAt(state.buildings, state.zones, state.roads, tx, tz)) return { valid: false, reason: "Tile is occupied", cost };
      }
    }
    if (tool === "power" || tool === "fire" || tool === "park") {
      if (!hasAdjacentRoad(state.roads, { x, z, footprint })) return { valid: false, reason: "Needs road access", cost };
    }
    return { valid: true, reason: "", cost };
  },
  useToolAt: (x, z) => {
    const state = get();
    const tool = state.activeTool;
    if (tool === "select") {
      set({ selection: entityAt(state.buildings, state.zones, state.roads, x, z) });
      return;
    }
    const validation = state.validatePlacement(x, z);
    if (!validation.valid) {
      set({ feedback: [...state.feedback.slice(-3), { id: state.nextEventId, x, z, text: validation.reason, tone: "bad" }], nextEventId: state.nextEventId + 1 });
      return;
    }
    if (tool === "bulldoze") {
      const target = entityAt(state.buildings, state.zones, state.roads, x, z)!;
      const roads = { ...state.roads };
      const zones = { ...state.zones };
      const buildings = { ...state.buildings };
      let refund = 0;
      if (target.kind === "road") delete roads[target.id];
      if (target.kind === "zone") delete zones[target.id];
      if (target.kind === "building") {
        refund = Math.round(buildings[target.id].constructionCost * 0.15);
        delete buildings[target.id];
      }
      set({
        roads: updateRoadConnections(roads), zones, buildings,
        funds: state.funds - TOOL_COSTS.bulldoze + refund,
        selection: null,
        feedback: [...state.feedback.slice(-3), { id: state.nextEventId, x, z, text: refund ? `+$${refund - TOOL_COSTS.bulldoze}` : "Cleared", tone: "neutral" }],
        nextEventId: state.nextEventId + 1,
      });
      return;
    }
    if (tool === "road") {
      const id = gridKey(x, z);
      const roads = updateRoadConnections({ ...state.roads, [id]: { id, x, z, connections: 0, traffic: 0, blocked: false, condition: 100 } });
      set({ roads, funds: state.funds - validation.cost, feedback: [...state.feedback.slice(-3), { id: state.nextEventId, x, z, text: "−$100", tone: "neutral" }], nextEventId: state.nextEventId + 1 });
      return;
    }
    if (tool === "residential" || tool === "commercial" || tool === "industrial") {
      const category = tool as ZoneCategory;
      const id = `zone-${state.nextEventId}`;
      const zone: ZoneEntity = {
        id, category, x, z, progress: 0, roadAccess: false, powered: false,
        assetId: pick(ASSET_VARIANTS[category].level1, state.seed, x, z),
        rotation: (hash(state.seed, x, z, 11) % 4) * Math.PI / 2,
      };
      set({ zones: { ...state.zones, [id]: zone }, funds: state.funds - validation.cost, feedback: [...state.feedback.slice(-3), { id: state.nextEventId, x, z, text: `−$${validation.cost.toLocaleString()}`, tone: "neutral" }], nextEventId: state.nextEventId + 1 });
      return;
    }
    const kind = toolToKind(tool);
    if (!kind) return;
    const id = `${kind}-${state.nextEventId}`;
    const building = createBuilding(state.seed, id, kind, x, z, { constructionCost: validation.cost, age: 0, occupancy: 0, jobsFilled: 0 });
    set({ buildings: { ...state.buildings, [id]: building }, funds: state.funds - validation.cost, feedback: [...state.feedback.slice(-3), { id: state.nextEventId, x, z, text: `−$${validation.cost.toLocaleString()}`, tone: "neutral" }], nextEventId: state.nextEventId + 1 });
  },
  setSpeed: (speed) => set({ speed, previousSpeed: speed === 0 ? get().previousSpeed : speed }),
  togglePause: () => set({ speed: get().speed === 0 ? get().previousSpeed : 0, previousSpeed: get().speed === 0 ? get().previousSpeed : get().speed as Exclude<SimSpeed, 0> }),
  setTimeMode: (timeMode) => set({ timeMode }),
  setOnboarding: (onboarding) => set({ onboarding }),
  setResetConfirm: (resetConfirm) => set({ resetConfirm }),
  commandCamera: (preset) => set({ cameraCommand: { id: get().cameraCommand.id + 1, preset } }),
  tick: (seconds) => {
    const state = get();
    if (!state.speed) return;
    const dt = Math.min(seconds, 0.75) * state.speed;
    const buildings = Object.fromEntries(Object.entries(state.buildings).map(([id, building]) => [id, { ...building, age: building.age + dt }])) as Record<string, BuildingEntity>;
    const zones = Object.fromEntries(Object.entries(state.zones).map(([id, zone]) => [id, { ...zone }])) as Record<string, ZoneEntity>;

    const powerCapacity = Object.values(buildings).filter((item) => item.kind === "power" && item.operational && item.roadAccess).length * BALANCE.powerCapacity;
    let remainingPower = powerCapacity;
    const priority = { power: 0, cityHall: 1, fire: 1, residential: 2, commercial: 3, industrial: 4, park: 5 } as const;
    Object.values(buildings)
      .sort((a, b) => priority[a.kind] - priority[b.kind] || a.id.localeCompare(b.id))
      .forEach((building) => {
        building.roadAccess = hasAdjacentRoad(state.roads, building);
        building.powered = building.kind === "power" || building.kind === "park" || (building.roadAccess && remainingPower >= building.powerUse);
        building.operational = building.condition > 20 && building.roadAccess && building.powered;
        if (building.powered && building.kind !== "power") remainingPower -= building.powerUse;
      });
    const powerUsage = powerCapacity - remainingPower;
    const powerShortage = Object.values(buildings).some((item) => item.kind !== "park" && item.kind !== "power" && !item.powered);

    Object.values(zones).forEach((zone) => {
      zone.roadAccess = hasAdjacentRoad(state.roads, { ...zone, footprint: [1, 1] });
      zone.powered = !powerShortage && powerCapacity > powerUsage;
      const demand = state.demand[zone.category];
      zone.progress = zone.roadAccess && zone.powered && demand > 20 ? zone.progress + dt / BALANCE.developmentSeconds : zone.progress;
      if (!zone.roadAccess || !zone.powered) zone.progress = Math.max(0, zone.progress - dt * 0.05);
    });
    Object.values(zones).filter((zone) => zone.progress >= 1).forEach((zone) => {
      const id = `developed-${zone.id}`;
      buildings[id] = createBuilding(state.seed, id, zone.category, zone.x, zone.z, {
        assetId: zone.assetId, rotation: zone.rotation, constructionCost: TOOL_COSTS[zone.category], age: 0, occupancy: 0, jobsFilled: 0,
      });
      delete zones[zone.id];
    });

    Object.values(buildings).forEach((building) => {
      if (building.kind === "residential" && building.operational) building.occupancy = Math.min(building.capacity, building.occupancy + dt * 0.32);
    });
    const population = Math.round(Object.values(buildings).reduce((sum, building) => sum + building.occupancy, 0));
    const jobBuildings = Object.values(buildings).filter((item) => item.jobs > 0 && item.operational);
    const jobs = jobBuildings.reduce((sum, item) => sum + item.jobs, 0);
    const availableWorkers = Math.round(population * 0.52);
    let workersRemaining = availableWorkers;
    jobBuildings.forEach((building) => {
      building.jobsFilled = Math.min(building.jobs, workersRemaining);
      workersRemaining -= building.jobsFilled;
    });
    const jobsFilled = jobBuildings.reduce((sum, item) => sum + item.jobsFilled, 0);
    const housingCapacity = Object.values(buildings).reduce((sum, item) => sum + item.capacity, 0);
    const commercialJobs = Object.values(buildings).filter((item) => item.kind === "commercial").reduce((sum, item) => sum + item.jobs, 0);
    const industrialJobs = Object.values(buildings).filter((item) => item.kind === "industrial").reduce((sum, item) => sum + item.jobs, 0);
    const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));
    const demand = {
      residential: clamp(28 + (population / Math.max(housingCapacity, 1)) * 42 + ((jobs - availableWorkers) / Math.max(population, 1)) * 65 + (state.happiness - 60) * 0.5),
      commercial: clamp(25 + (population / Math.max(commercialJobs, 10) - 1.6) * 24 + (state.happiness - 60) * 0.35),
      industrial: clamp(22 + (availableWorkers / Math.max(jobs, 10) - 0.8) * 38 + (population / Math.max(industrialJobs, 10)) * 7),
    };

    let parkBenefits = 0;
    let industryPenalty = 0;
    const homes = Object.values(buildings).filter((item) => item.kind === "residential");
    const parks = Object.values(buildings).filter((item) => item.kind === "park");
    const industries = Object.values(buildings).filter((item) => item.kind === "industrial");
    homes.forEach((home) => {
      if (parks.some((park) => Math.hypot(home.x - park.x, home.z - park.z) <= 5)) parkBenefits += 1;
      if (industries.some((industry) => Math.hypot(home.x - industry.x, home.z - industry.z) <= 4)) industryPenalty += 1;
    });
    const employmentRate = availableWorkers ? Math.min(1, jobsFilled / availableWorkers) : 1;
    const powerRate = Object.values(buildings).filter((item) => item.kind !== "park").filter((item) => item.powered).length / Math.max(1, Object.values(buildings).filter((item) => item.kind !== "park").length);
    const roadRate = Object.values(buildings).filter((item) => item.roadAccess).length / Math.max(1, Object.values(buildings).length);
    const targetHappiness = Math.max(20, Math.min(95, 55 + parkBenefits * 0.45 + employmentRate * 12 + powerRate * 14 + roadRate * 8 - industryPenalty * 0.7 - (state.funds < 1000 ? 12 : 0)));
    const happiness = state.happiness + (targetHappiness - state.happiness) * Math.min(1, dt * 0.18);

    Object.values(buildings).forEach((building) => {
      const category = building.kind === "residential" || building.kind === "commercial" ? building.kind : null;
      const utilization = building.kind === "residential" ? building.occupancy / Math.max(1, building.capacity) : building.jobsFilled / Math.max(1, building.jobs);
      if (category && building.level === 1 && building.age >= BALANCE.upgradeAge && building.operational && utilization >= 0.8 && happiness >= 65 && demand[category] >= 55) {
        const stats = BALANCE.level2[category];
        building.level = 2;
        building.assetId = pick(ASSET_VARIANTS[category].level2, state.seed, building.x, building.z, 2);
        building.capacity = stats.capacity;
        building.jobs = stats.jobs;
        building.powerUse = stats.power;
        building.age = 0;
      }
    });

    let economyAccumulator = state.economyAccumulator + dt;
    let funds = state.funds;
    let income = state.income;
    let expenses = state.expenses;
    if (economyAccumulator >= BALANCE.economyTick) {
      economyAccumulator %= BALANCE.economyTick;
      income = Math.round(Object.values(buildings).reduce((sum, building) => {
        if (!building.operational) return sum;
        if (building.kind === "residential") return sum + building.occupancy * BALANCE.tax.residential;
        if (building.kind === "commercial") return sum + building.jobsFilled * BALANCE.tax.commercial;
        if (building.kind === "industrial") return sum + building.jobsFilled * BALANCE.tax.industrial;
        return sum;
      }, 0));
      expenses = Math.round(Object.keys(state.roads).length * BALANCE.maintenance.road + Object.values(buildings).reduce((sum, building) => {
        if (building.kind === "power") return sum + BALANCE.maintenance.power;
        if (building.kind === "fire") return sum + BALANCE.maintenance.fire;
        if (building.kind === "park") return sum + BALANCE.maintenance.park;
        return sum;
      }, 0));
      funds += income - expenses;
    }
    const timeOfDay = state.timeMode === "auto" ? (state.timeOfDay + dt * 0.055) % 24 : state.timeMode === "day" ? 10.5 : 21;
    const alert = powerShortage ? "Power demand exceeds capacity. Build another energy works." : funds < 1000 ? "Treasury reserves are running low." : null;
    const happinessReason = powerShortage
      ? "Power shortages are reducing happiness."
      : employmentRate < 0.78
        ? "Unemployment is weighing on confidence."
        : parkBenefits > 5
          ? "Residents enjoy nearby parks and the waterfront."
          : "New jobs are improving confidence.";
    set({ buildings, zones, population, jobs, jobsFilled, demand, happiness, powerCapacity, powerUsage, funds, income, expenses, economyAccumulator, timeOfDay, alert, happinessReason });
  },
}));

export const getSelectedEntity = (state: CityState) => {
  if (!state.selection) return null;
  if (state.selection.kind === "road") return state.roads[state.selection.id] ?? null;
  if (state.selection.kind === "zone") return state.zones[state.selection.id] ?? null;
  return state.buildings[state.selection.id] ?? null;
};
