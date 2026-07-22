"use client";

import { create } from "zustand";
import { ASSET_VARIANTS, BALANCE, TOOL_COSTS, TOOL_FOOTPRINTS, toolToKind } from "./config";
import { createBuilding, generateStarterCity, hash, pick } from "./generator";
import { DISASTER_BALANCE, adjacentRoads, chooseFireTarget, chooseRainRoads, createFireResponse, makeIncidentId, peakSeverity } from "./disasters";
import { updateRoadConnections } from "./roads";
import {
  MAP_SIZE,
  WATER_START,
  gridKey,
  type BuildingEntity,
  type CityIncident,
  type CityEvent,
  type Demand,
  type Feedback,
  type GridPosition,
  type IncidentEventType,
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

export type CityState = {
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
  activeIncident: CityIncident | null;
  incidentHistory: CityIncident[];
  stormIntensity: number;
  trafficMultiplier: number;
  disasterPowerLoss: number;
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
  startRain: () => void;
  startFire: () => void;
  updateIncidentReport: (eventId: string, update: {
    status: "sending" | "sent" | "failed";
    error?: string;
    slackRootMessageTs?: string;
    slackPermalink?: string;
    sheetLogged?: boolean;
  }) => void;
  retryIncidentEvent: (eventId: string) => void;
  tick: (seconds: number) => void;
};

const hasTimelineEvent = (incident: CityIncident, suffix: string) => incident.timeline.some((event) => event.id.endsWith(suffix));

const addTimelineEvent = (incident: CityIncident, type: IncidentEventType, suffix: string, message: string, external = true) => {
  const id = `${incident.id}:${suffix}`;
  if (incident.timeline.some((event) => event.id === id)) return;
  incident.timeline.push({ id, type, message, timestamp: Date.now(), externalReportStatus: external ? "pending" : "skipped" });
};

const incidentBase = (type: "rain" | "fire", happiness: number): CityIncident => ({
  id: makeIncidentId(type), type, status: "detected", phase: type === "rain" ? "Storm detected" : "Fire detected",
  severity: type === "rain" ? "moderate" : "high", peakSeverity: type === "rain" ? "moderate" : "high",
  startedAt: Date.now(), elapsed: 0, affectedBuildingIds: [], damagedBuildingIds: [], blockedRoadIds: [],
  peakBlockedRoadCount: 0, peakAffectedBuildingCount: 0, peakPowerCapacityLoss: 0, populationAffected: 0,
  economicLoss: 0, happinessAtStart: happiness, happinessDelta: 0, slackStatus: "pending", sheetStatus: "pending",
  sheetLogged: false, timeline: [], sentExternalEventIds: [],
});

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
    if ((roads[gridKey(x, building.z - 1)] && !roads[gridKey(x, building.z - 1)].blocked) || (roads[gridKey(x, building.z + building.footprint[1])] && !roads[gridKey(x, building.z + building.footprint[1])].blocked)) return true;
  }
  for (let z = building.z; z < building.z + building.footprint[1]; z += 1) {
    if ((roads[gridKey(building.x - 1, z)] && !roads[gridKey(building.x - 1, z)].blocked) || (roads[gridKey(building.x + building.footprint[0], z)] && !roads[gridKey(building.x + building.footprint[0], z)].blocked)) return true;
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
  activeIncident: null,
  incidentHistory: [],
  stormIntensity: 0,
  trafficMultiplier: 1,
  disasterPowerLoss: 0,

  initialize: (seed) => {
    if (get().seed === seed) return;
    const city = generateStarterCity(seed);
    set({ ...city, seed, selection: null, feedback: [], events: [], nextEventId: 1, economyAccumulator: 0, activeIncident: null, incidentHistory: [], stormIntensity: 0, trafficMultiplier: 1, disasterPowerLoss: 0 });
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
      activeIncident: null,
      incidentHistory: [],
      stormIntensity: 0,
      trafficMultiplier: 1,
      disasterPowerLoss: 0,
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
  startRain: () => {
    const state = get();
    if (state.activeIncident) return;
    const incident = incidentBase("rain", state.happiness);
    addTimelineEvent(incident, "INCIDENT_STARTED", "STARTED", "Severe weather detected over Meridian Bay.");
    set({ activeIncident: incident, alert: "Heavy rain warning: Emergency Operations is monitoring the city." });
  },
  startFire: () => {
    const state = get();
    if (state.activeIncident) return;
    const preferred = state.selection?.kind === "building" ? state.selection.id : undefined;
    const target = chooseFireTarget(state.buildings, preferred);
    if (!target) return;
    const incident = incidentBase("fire", state.happiness);
    incident.targetBuildingId = target.id;
    incident.targetName = target.name;
    incident.targetPosition = { x: target.x, z: target.z };
    incident.affectedBuildingIds = [target.id];
    incident.peakAffectedBuildingCount = 1;
    incident.populationAffected = Math.round(target.occupancy);
    addTimelineEvent(incident, "INCIDENT_STARTED", "STARTED", `Fire detected at ${target.name}.`);
    const buildings = { ...state.buildings, [target.id]: {
      ...target, disasterStatus: "burning" as const, incidentId: incident.id, outputMultiplier: 0,
      temporarilyUninhabitable: target.kind === "residential", powered: false, operational: false,
    } };
    set({ buildings, activeIncident: incident, selection: { kind: "building", id: target.id }, alert: `Building fire reported at ${target.name}.` });
  },
  updateIncidentReport: (eventId, update) => set((state) => {
    const apply = (source: CityIncident) => {
      const incident = { ...source, timeline: source.timeline.map((event) => event.id === eventId ? {
        ...event, externalReportStatus: update.status, reportingError: update.error,
      } : event) };
      if (update.slackRootMessageTs) incident.slackRootMessageTs = update.slackRootMessageTs;
      if (update.slackPermalink) incident.slackPermalink = update.slackPermalink;
      if (update.sheetLogged) { incident.sheetLogged = true; incident.sheetStatus = "sent"; }
      else if (eventId.endsWith(":RESOLVED") && update.status === "failed") incident.sheetStatus = "failed";
      if (eventId.endsWith(":STARTED")) incident.slackStatus = update.status;
      if (update.error) incident.reportingError = update.error;
      if (update.status === "sent" && !incident.sentExternalEventIds.includes(eventId)) incident.sentExternalEventIds = [...incident.sentExternalEventIds, eventId];
      return incident;
    };
    if (state.activeIncident?.timeline.some((event) => event.id === eventId)) return { activeIncident: apply(state.activeIncident) };
    return { incidentHistory: state.incidentHistory.map((incident) => incident.timeline.some((event) => event.id === eventId) ? apply(incident) : incident) };
  }),
  retryIncidentEvent: (eventId) => set((state) => {
    const retry = (incident: CityIncident) => ({ ...incident, reportingError: undefined, timeline: incident.timeline.map((event) => event.id === eventId ? { ...event, externalReportStatus: "pending" as const, reportingError: undefined } : event) });
    if (state.activeIncident?.timeline.some((event) => event.id === eventId)) return { activeIncident: retry(state.activeIncident) };
    return { incidentHistory: state.incidentHistory.map((incident) => incident.timeline.some((event) => event.id === eventId) ? retry(incident) : incident) };
  }),
  tick: (seconds) => {
    const state = get();
    if (!state.speed) return;
    const dt = Math.min(seconds, 0.75) * state.speed;
    const buildings = Object.fromEntries(Object.entries(state.buildings).map(([id, building]) => [id, { ...building, age: building.age + dt }])) as Record<string, BuildingEntity>;
    const zones = Object.fromEntries(Object.entries(state.zones).map(([id, zone]) => [id, { ...zone }])) as Record<string, ZoneEntity>;
    let roads = { ...state.roads };
    let activeIncident = state.activeIncident ? {
      ...state.activeIncident,
      affectedBuildingIds: [...state.activeIncident.affectedBuildingIds],
      damagedBuildingIds: [...state.activeIncident.damagedBuildingIds],
      blockedRoadIds: [...state.activeIncident.blockedRoadIds],
      timeline: state.activeIncident.timeline.map((event) => ({ ...event })),
      response: state.activeIncident.response ? { ...state.activeIncident.response, route: [...state.activeIncident.response.route] } : undefined,
    } : null;
    let incidentHistory = state.incidentHistory;
    let stormIntensity = state.stormIntensity;
    let trafficMultiplier = state.trafficMultiplier;
    let disasterPowerLoss = 0;

    Object.values(buildings).forEach((building) => {
      if (!building.incidentId && building.damage > 0) {
        building.damage = Math.max(0, building.damage - dt * (100 / DISASTER_BALANCE.fire.repairSeconds));
        building.recoveryProgress = 1 - building.damage / 100;
        building.outputMultiplier = Math.min(1, 0.45 + building.recoveryProgress * 0.55);
        building.condition = Math.max(25, 100 - building.damage);
        if (building.damage <= 0.5) {
          building.damage = 0; building.disasterStatus = "normal"; building.outputMultiplier = 1;
          building.temporarilyUninhabitable = false; building.recoveryProgress = 1;
        }
      }
    });

    if (activeIncident) {
      activeIncident.elapsed += dt;
      const elapsed = activeIncident.elapsed;
      if (activeIncident.type === "rain") {
        stormIntensity = elapsed < 5 ? elapsed / 5 : elapsed < 22 ? 1 : elapsed < 37 ? Math.max(0.12, 1 - (elapsed - 22) / 15) : Math.max(0, 1 - (elapsed - 37) / 5);
        trafficMultiplier = 1 - (1 - DISASTER_BALANCE.rain.trafficMultiplier) * stormIntensity;
        disasterPowerLoss = Math.round(BALANCE.powerCapacity * DISASTER_BALANCE.rain.powerLossRate * Math.min(1, stormIntensity));
        activeIncident.peakPowerCapacityLoss = Math.max(activeIncident.peakPowerCapacityLoss, disasterPowerLoss);
        if (elapsed >= 3 && !hasTimelineEvent(activeIncident, "RAIN_BEGINS")) {
          activeIncident.status = "active"; activeIncident.phase = "Rain beginning";
          addTimelineEvent(activeIncident, "INCIDENT_STATUS_CHANGED", "RAIN_BEGINS", "Heavy rain is reducing visibility and traffic speed.");
        }
        if (elapsed >= 10 && !hasTimelineEvent(activeIncident, "PEAK")) {
          activeIncident.status = "escalating"; activeIncident.phase = "Peak rainfall"; activeIncident.severity = "high";
          activeIncident.peakSeverity = peakSeverity(activeIncident.peakSeverity, "high");
          const blocked = chooseRainRoads(roads, state.seed);
          blocked.forEach((id) => { roads[id] = { ...roads[id], blocked: true, blockedByIncidentId: activeIncident!.id }; });
          roads = updateRoadConnections(roads);
          activeIncident.blockedRoadIds = blocked;
          activeIncident.peakBlockedRoadCount = blocked.length;
          const affected = Object.values(buildings).filter((building) => blocked.some((id) => Math.hypot(building.x - roads[id].x, building.z - roads[id].z) <= 3));
          activeIncident.affectedBuildingIds = affected.map((building) => building.id);
          activeIncident.peakAffectedBuildingCount = affected.length;
          activeIncident.populationAffected = Math.round(affected.reduce((sum, building) => sum + building.occupancy, 0));
          affected.forEach((building) => {
            if (building.kind === "commercial" || building.kind === "industrial") building.outputMultiplier = 0.58;
            building.incidentId = activeIncident!.id;
            if (building.kind !== "park" && building.kind !== "power") building.disasterStatus = "unpowered";
          });
          activeIncident.economicLoss += blocked.length * DISASTER_BALANCE.rain.recoveryCostPerRoad;
          addTimelineEvent(activeIncident, "ROAD_BLOCKED", `ROAD_BLOCKED:${blocked.join(",")}`, `${blocked.length} low-lying road ${blocked.length === 1 ? "tile is" : "tiles are"} temporarily flooded.`);
          addTimelineEvent(activeIncident, "POWER_DISRUPTED", "POWER_DISRUPTED", `Available grid capacity has fallen by ${disasterPowerLoss} MW.`);
        }
        if (elapsed >= 24 && !hasTimelineEvent(activeIncident, "RECOVERY")) {
          activeIncident.status = "recovering"; activeIncident.phase = "Drainage and recovery"; activeIncident.severity = "moderate";
          addTimelineEvent(activeIncident, "INCIDENT_STATUS_CHANGED", "RECOVERY", "Rain is weakening and drainage crews are clearing flooded streets.");
        }
        if (elapsed >= 31 && activeIncident.blockedRoadIds.length) {
          activeIncident.blockedRoadIds.forEach((id) => { if (roads[id]) roads[id] = { ...roads[id], blocked: false, blockedByIncidentId: undefined }; });
          roads = updateRoadConnections(roads);
          activeIncident.blockedRoadIds = [];
          Object.values(buildings).forEach((building) => {
            if (building.incidentId === activeIncident!.id) { building.incidentId = undefined; building.disasterStatus = "normal"; building.outputMultiplier = 1; }
          });
          addTimelineEvent(activeIncident, "INCIDENT_STATUS_CHANGED", "ROADS_REOPENED", "All flooded roads have reopened and power restoration is underway.");
        }
        if (elapsed >= DISASTER_BALANCE.rain.duration && !hasTimelineEvent(activeIncident, "RESOLVED")) {
          activeIncident.status = "resolved"; activeIncident.phase = "Resolved"; activeIncident.severity = "low";
          activeIncident.resolvedAt = Date.now(); activeIncident.happinessDelta = state.happiness - activeIncident.happinessAtStart;
          addTimelineEvent(activeIncident, "INCIDENT_RESOLVED", "RESOLVED", "The storm has cleared and normal city operations have resumed.");
        }
      } else {
        stormIntensity = 0; trafficMultiplier = 1;
        const target = activeIncident.targetBuildingId ? buildings[activeIncident.targetBuildingId] : undefined;
        if (target) {
          const covered = activeIncident.response?.coverage ?? false;
          const damageRate = covered ? 0.72 : 1.18;
          if (activeIncident.status !== "contained" && activeIncident.status !== "recovering" && activeIncident.status !== "resolved") {
            const priorDamage = target.damage;
            target.damage = Math.min(92, target.damage + dt * damageRate);
            target.condition = Math.max(8, 100 - target.damage);
            activeIncident.economicLoss += (target.damage - priorDamage) * DISASTER_BALANCE.fire.repairCostPerDamage;
          }
          if (elapsed >= 2 && !hasTimelineEvent(activeIncident, "RESPONSE_DISPATCHED")) {
            activeIncident.status = "responding"; activeIncident.phase = "Emergency response dispatched";
            const candidates = adjacentRoads(target, roads);
            const initialResponse = createFireResponse(target, buildings, roads);
            const routeEnd = initialResponse?.route.at(-1);
            const closure = candidates.find((road) => !routeEnd || road.x !== routeEnd.x || road.z !== routeEnd.z) ?? candidates[0];
            if (closure) {
              roads[closure.id] = { ...closure, blocked: true, blockedByIncidentId: activeIncident.id };
              roads = updateRoadConnections(roads); activeIncident.blockedRoadIds = [closure.id]; activeIncident.peakBlockedRoadCount = 1;
              addTimelineEvent(activeIncident, "ROAD_BLOCKED", `ROAD_BLOCKED:${closure.id}`, "A nearby street has been closed for emergency access.");
            }
            activeIncident.response = createFireResponse(target, buildings, roads) ?? initialResponse;
            activeIncident.responseDispatchedAt = Date.now();
            activeIncident.economicLoss += DISASTER_BALANCE.fire.responseCost;
            addTimelineEvent(activeIncident, "RESPONSE_DISPATCHED", "RESPONSE_DISPATCHED", activeIncident.response ? `${activeIncident.response.stationName} dispatched an emergency unit.` : "No road-accessible fire station is available; local crews are responding slowly.");
          }
          if (activeIncident.response && activeIncident.response.status !== "onscene" && activeIncident.response.status !== "complete") {
            activeIncident.response.status = "enroute";
            activeIncident.response.progress += dt * (activeIncident.response.coverage ? 2.2 : 1.5);
            if (activeIncident.response.progress >= Math.max(1, activeIncident.response.route.length - 1)) {
              activeIncident.response.progress = Math.max(1, activeIncident.response.route.length - 1);
              activeIncident.response.status = "onscene";
              activeIncident.response.responseTimeSeconds = Math.round(elapsed);
              addTimelineEvent(activeIncident, "INCIDENT_STATUS_CHANGED", "SUPPRESSION", "Emergency crews have arrived; suppression is underway.");
            }
          }
          if (elapsed >= 11 && !activeIncident.response?.coverage && !hasTimelineEvent(activeIncident, "FIRE_SPREAD")) {
            const secondary = Object.values(buildings).filter((building) => building.id !== target.id && (building.kind === "residential" || building.kind === "commercial" || building.kind === "industrial") && Math.hypot(building.x - target.x, building.z - target.z) <= 2.6).sort((a, b) => a.id.localeCompare(b.id))[0];
            if (secondary) {
              secondary.disasterStatus = "threatened"; secondary.damage = Math.max(secondary.damage, 24); secondary.condition = 76;
              secondary.outputMultiplier = 0.55; secondary.incidentId = activeIncident.id;
              activeIncident.affectedBuildingIds.push(secondary.id); activeIncident.damagedBuildingIds.push(secondary.id);
              activeIncident.peakAffectedBuildingCount = activeIncident.affectedBuildingIds.length;
              activeIncident.economicLoss += 24 * DISASTER_BALANCE.fire.repairCostPerDamage;
              addTimelineEvent(activeIncident, "FIRE_SPREAD", "FIRE_SPREAD", `Heat damage spread to ${secondary.name}, but remained controlled.`);
            }
          }
          const containment = activeIncident.response?.coverage ? DISASTER_BALANCE.fire.coveredContainment : DISASTER_BALANCE.fire.uncoveredContainment;
          if (elapsed >= containment && !hasTimelineEvent(activeIncident, "CONTAINED")) {
            activeIncident.status = "contained"; activeIncident.phase = "Fire contained"; activeIncident.containedAt = Date.now();
            target.disasterStatus = "damaged"; target.outputMultiplier = 0.35; target.temporarilyUninhabitable = target.kind === "residential";
            if (!activeIncident.damagedBuildingIds.includes(target.id)) activeIncident.damagedBuildingIds.push(target.id);
            addTimelineEvent(activeIncident, "INCIDENT_CONTAINED", "CONTAINED", "The fire is contained. Damage assessment has begun.");
          }
          if (elapsed >= containment + 4 && activeIncident.status === "contained") {
            activeIncident.status = "recovering"; activeIncident.phase = "Damage assessment";
            activeIncident.blockedRoadIds.forEach((id) => { if (roads[id]) roads[id] = { ...roads[id], blocked: false, blockedByIncidentId: undefined }; });
            roads = updateRoadConnections(roads); activeIncident.blockedRoadIds = [];
          }
          if (elapsed >= containment + 10 && !hasTimelineEvent(activeIncident, "RESOLVED")) {
            activeIncident.status = "resolved"; activeIncident.phase = "Resolved"; activeIncident.resolvedAt = Date.now();
            target.incidentId = undefined; target.disasterStatus = "damaged"; target.recoveryProgress = 1 - target.damage / 100;
            Object.values(buildings).forEach((building) => { if (building.id !== target.id && building.incidentId === activeIncident!.id) { building.incidentId = undefined; building.disasterStatus = "damaged"; } });
            activeIncident.happinessDelta = state.happiness - activeIncident.happinessAtStart;
            if (activeIncident.response) activeIncident.response.status = "complete";
            addTimelineEvent(activeIncident, "INCIDENT_RESOLVED", "RESOLVED", "The fire incident is resolved; building repairs will continue.");
          }
        }
      }
    } else {
      stormIntensity = Math.max(0, stormIntensity - dt * 0.3); trafficMultiplier = 1;
    }

    const basePowerCapacity = Object.values(buildings).filter((item) => item.kind === "power" && item.operational && item.roadAccess).length * BALANCE.powerCapacity;
    const powerCapacity = Math.max(0, basePowerCapacity - disasterPowerLoss);
    let remainingPower = powerCapacity;
    const priority = { power: 0, cityHall: 1, fire: 1, residential: 2, commercial: 3, industrial: 4, park: 5 } as const;
    Object.values(buildings)
      .sort((a, b) => priority[a.kind] - priority[b.kind] || a.id.localeCompare(b.id))
      .forEach((building) => {
        building.roadAccess = hasAdjacentRoad(roads, building);
        const disasterOffline = building.disasterStatus === "burning" || building.disasterStatus === "closed";
        building.powered = !disasterOffline && (building.kind === "power" || building.kind === "park" || (building.roadAccess && remainingPower >= building.powerUse));
        building.operational = !disasterOffline && building.condition > 20 && building.roadAccess && building.powered && building.outputMultiplier > 0;
        if (building.powered && building.kind !== "power") remainingPower -= building.powerUse;
      });
    const powerUsage = powerCapacity - remainingPower;
    const powerShortage = Object.values(buildings).some((item) => item.kind !== "park" && item.kind !== "power" && !item.powered);

    Object.values(zones).forEach((zone) => {
      zone.roadAccess = hasAdjacentRoad(roads, { ...zone, footprint: [1, 1] });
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
    const incidentPenalty = activeIncident
      ? activeIncident.type === "rain" ? DISASTER_BALANCE.rain.happinessPenalty * stormIntensity : activeIncident.status === "contained" || activeIncident.status === "recovering" || activeIncident.status === "resolved" ? 4 : DISASTER_BALANCE.fire.happinessPenalty
      : 0;
    const targetHappiness = Math.max(20, Math.min(95, 55 + parkBenefits * 0.45 + employmentRate * 12 + powerRate * 14 + roadRate * 8 - industryPenalty * 0.7 - (state.funds < 1000 ? 12 : 0) - incidentPenalty));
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
      const potentialIncome = Math.round(Object.values(buildings).reduce((sum, building) => {
        if (building.kind === "residential") return sum + building.occupancy * BALANCE.tax.residential;
        if (building.kind === "commercial") return sum + building.jobsFilled * BALANCE.tax.commercial;
        if (building.kind === "industrial") return sum + building.jobsFilled * BALANCE.tax.industrial;
        return sum;
      }, 0));
      income = Math.round(Object.values(buildings).reduce((sum, building) => {
        if (!building.operational) return sum;
        if (building.kind === "residential") return sum + building.occupancy * BALANCE.tax.residential * building.outputMultiplier;
        if (building.kind === "commercial") return sum + building.jobsFilled * BALANCE.tax.commercial * building.outputMultiplier;
        if (building.kind === "industrial") return sum + building.jobsFilled * BALANCE.tax.industrial * building.outputMultiplier;
        return sum;
      }, 0));
      if (activeIncident) activeIncident.economicLoss += Math.max(0, potentialIncome - income);
      expenses = Math.round(Object.keys(roads).length * BALANCE.maintenance.road + Object.values(buildings).reduce((sum, building) => {
        if (building.kind === "power") return sum + BALANCE.maintenance.power;
        if (building.kind === "fire") return sum + BALANCE.maintenance.fire;
        if (building.kind === "park") return sum + BALANCE.maintenance.park;
        return sum;
      }, 0));
      funds += income - expenses;
    }
    const timeOfDay = state.timeMode === "auto" ? (state.timeOfDay + dt * 0.055) % 24 : state.timeMode === "day" ? 10.5 : 21;
    if (activeIncident) activeIncident.happinessDelta = happiness - activeIncident.happinessAtStart;
    const resolvedIncident = activeIncident?.status === "resolved" ? activeIncident : null;
    if (resolvedIncident) {
      incidentHistory = [resolvedIncident, ...incidentHistory.filter((incident) => incident.id !== resolvedIncident.id)].slice(0, 8);
      activeIncident = null;
    }
    const alert = activeIncident ? `${activeIncident.id} · ${activeIncident.phase}` : powerShortage ? "Power demand exceeds capacity. Build another energy works." : funds < 1000 ? "Treasury reserves are running low." : null;
    const happinessReason = activeIncident
      ? activeIncident.type === "rain" ? "Severe weather is disrupting travel and essential services." : "Emergency crews are protecting residents near the fire."
      : powerShortage
      ? "Power shortages are reducing happiness."
      : employmentRate < 0.78
        ? "Unemployment is weighing on confidence."
        : parkBenefits > 5
          ? "Residents enjoy nearby parks and the waterfront."
          : "New jobs are improving confidence.";
    set({ buildings, roads, zones, population, jobs, jobsFilled, demand, happiness, powerCapacity, powerUsage, funds, income, expenses, economyAccumulator, timeOfDay, alert, happinessReason, activeIncident, incidentHistory, stormIntensity, trafficMultiplier, disasterPowerLoss });
  },
}));

export const getSelectedEntity = (state: CityState) => {
  if (!state.selection) return null;
  if (state.selection.kind === "road") return state.roads[state.selection.id] ?? null;
  if (state.selection.kind === "zone") return state.zones[state.selection.id] ?? null;
  return state.buildings[state.selection.id] ?? null;
};
