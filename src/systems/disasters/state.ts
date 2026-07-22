/**
 * Shared incident-engine state and helpers. The engine owns ONE mutable
 * CityIncident; the zustand incident store only ever receives immutable
 * snapshots at meaningful transitions (never per frame).
 */
import { gameEvents } from "@/lib/events";
import { mulberry32 } from "@/lib/random";
import { simClock } from "@/systems/dayClock";
import { lossAccumulator } from "@/systems/disasters/fx";
import { useGameStore } from "@/store/gameStore";
import { useIncidentStore } from "@/store/incidentStore";
import type { Building } from "@/types/game";
import type {
  CityIncident,
  IncidentEventType,
  IncidentStatus,
  IncidentType,
} from "@/types/incidents";
import { DISASTER } from "@/config/disasters";

export const engine = {
  incident: null as CityIncident | null,
  rng: Math.random as () => number,
  eventSeq: 0,
  incidentCounter: 0,
};

const HEX = "0123456789ABCDEF";

export function createIncident(type: IncidentType): CityIncident {
  const s = useGameStore.getState();
  engine.incidentCounter += 1;
  engine.eventSeq = 0;
  engine.rng = mulberry32((s.seed * 7919 + engine.incidentCounter * 104729 + (type === "fire" ? 13 : 29)) >>> 0);
  let suffix = "";
  for (let i = 0; i < 4; i++) suffix += HEX[Math.floor(engine.rng() * 16)];
  const incident: CityIncident = {
    id: `${type.toUpperCase()}-${Date.now()}-${suffix}`,
    type,
    status: "detected",
    severity: type === "fire" ? "moderate" : "low",
    startedAtWall: Date.now(),
    startedAtSim: simClock.t,
    elapsedSim: 0,
    affectedBuildingIds: [],
    damagedBuildingIds: [],
    blockedRoadIdx: [],
    peakBlockedRoads: 0,
    peakAffectedBuildings: 0,
    peakPowerLoss: 0,
    populationAffected: 0,
    economicLoss: 0,
    happinessStart: s.happiness,
    happinessMin: s.happiness,
    responseDispatched: false,
    spreadCount: 0,
    sheetLogged: false,
    timeline: [],
  };
  engine.incident = incident;
  lossAccumulator.pending = 0; // don't attribute stale pre-incident losses
  return incident;
}

/** Push an immutable snapshot of the live incident into the UI store. */
export function syncUI() {
  const i = engine.incident;
  if (!i) return;
  useIncidentStore.getState().setActive({
    ...i,
    affectedBuildingIds: [...i.affectedBuildingIds],
    damagedBuildingIds: [...i.damagedBuildingIds],
    blockedRoadIdx: [...i.blockedRoadIdx],
    timeline: i.timeline.map((e) => ({ ...e })),
  });
}

/** Record a timeline event; `external` events are queued for Slack reporting. */
export function addEvent(type: IncidentEventType, message: string, external: boolean) {
  const i = engine.incident;
  if (!i) return;
  engine.eventSeq += 1;
  const event = {
    id: `${i.id}:${engine.eventSeq}:${type}`,
    type,
    message,
    simTime: simClock.t - i.startedAtSim,
    wallTime: Date.now(),
    external,
    externalReportStatus: external ? ("pending" as const) : ("skipped" as const),
  };
  i.timeline.push(event);
  syncUI();
  gameEvents.emit("INCIDENT_EVENT", { incident: snapshotForReporting(), event: { ...event } });
}

export function setStatus(status: IncidentStatus) {
  const i = engine.incident;
  if (!i || i.status === status) return;
  i.status = status;
  syncUI();
}

function snapshotForReporting(): CityIncident {
  const i = engine.incident!;
  return {
    ...i,
    affectedBuildingIds: [...i.affectedBuildingIds],
    damagedBuildingIds: [...i.damagedBuildingIds],
    blockedRoadIdx: [...i.blockedRoadIdx],
    timeline: [],
  };
}

/** Drain suppressed-income losses accumulated by the economy tick. */
export function drainLoss() {
  const i = engine.incident;
  if (!i) return;
  if (lossAccumulator.pending > 0) {
    i.economicLoss += lossAccumulator.pending;
    lossAccumulator.pending = 0;
  }
}

export function trackHappiness() {
  const i = engine.incident;
  if (!i) return;
  const h = useGameStore.getState().happiness;
  if (h < i.happinessMin) i.happinessMin = h;
}

export function updateSeverity() {
  const i = engine.incident;
  if (!i) return;
  if (i.type === "fire") {
    const s = useGameStore.getState();
    let totalDamage = 0;
    for (const id of i.affectedBuildingIds) totalDamage += s.buildings[id]?.damage ?? 0;
    const t = DISASTER.severity.fire;
    i.severity = totalDamage >= t.critical ? "critical" : totalDamage >= t.high ? "high" : "moderate";
  } else {
    const t = DISASTER.severity.rain;
    const blocked = i.peakBlockedRoads;
    i.severity = blocked >= t.critical ? "critical" : blocked >= t.high ? "high" : "moderate";
  }
}

/** One-time cost charged to the city and attributed to the incident. */
export function chargeCost(amount: number) {
  if (amount <= 0) return;
  const s = useGameStore.getState();
  useGameStore.setState({ cash: s.cash - amount });
  if (engine.incident) engine.incident.economicLoss += amount;
}

// ---------------------------------------------------------------------------
// Store mutation helpers (immutability matches placement.ts conventions)
// ---------------------------------------------------------------------------

export function setRoadsBlocked(indices: number[], blocked: boolean) {
  if (!indices.length) return;
  const s = useGameStore.getState();
  const tiles = [...s.tiles];
  let changed = false;
  for (const i of indices) {
    const t = tiles[i];
    if (t && t.kind === "road" && t.blocked !== blocked) {
      tiles[i] = { ...t, blocked };
      changed = true;
    }
  }
  if (changed) useGameStore.setState({ tiles, roadVersion: s.roadVersion + 1 });
}

export function updateBuilding(id: string, patch: Partial<Building>) {
  const s = useGameStore.getState();
  const b = s.buildings[id];
  if (!b) return;
  useGameStore.setState({ buildings: { ...s.buildings, [id]: { ...b, ...patch } } });
}

export function updateBuildings(patches: Record<string, Partial<Building>>) {
  const s = useGameStore.getState();
  const buildings = { ...s.buildings };
  let changed = false;
  for (const [id, patch] of Object.entries(patches)) {
    const b = buildings[id];
    if (!b) continue;
    buildings[id] = { ...b, ...patch };
    changed = true;
  }
  if (changed) useGameStore.setState({ buildings });
}
