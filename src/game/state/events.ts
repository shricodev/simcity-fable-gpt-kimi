/**
 * Minimal synchronous event bus. Section 1 uses it for feedback (toasts, alerts);
 * Section 2 will hang incident reporting off the same names without touching callers.
 */

import type {
  Building,
  CityIncident,
  CityStats,
  RoadTile,
} from "./types";

export type GameEvent =
  | { type: "BUILDING_PLACED"; building: Building }
  | { type: "BUILDING_DEVELOPED"; building: Building }
  | { type: "BUILDING_UPGRADED"; building: Building }
  | { type: "BUILDING_BULLDOZED"; building: Building; refund: number }
  | { type: "ROAD_PLACED"; roads: RoadTile[]; cost: number }
  | { type: "ROAD_BULLDOZED"; road: RoadTile }
  | { type: "ECONOMY_TICK"; income: number; expenses: number; funds: number }
  | { type: "POPULATION_CHANGED"; population: number; delta: number }
  | { type: "POWER_SHORTAGE"; usage: number; capacity: number; affected: number }
  | { type: "POWER_RESTORED" }
  | { type: "CITY_SNAPSHOT"; stats: CityStats }
  | { type: "PLACEMENT_REJECTED"; reason: string }
  // ── Section 2: disaster response ─────────────────────────────────────────
  | { type: "INCIDENT_STARTED"; incident: CityIncident }
  | { type: "INCIDENT_STATUS_CHANGED"; incident: CityIncident }
  | { type: "ROAD_BLOCKED"; incident: CityIncident; roads: RoadTile[] }
  | { type: "ROAD_REOPENED"; incident: CityIncident }
  | { type: "POWER_DISRUPTED"; incident: CityIncident; capacityLost: number }
  | { type: "BUILDING_DAMAGED"; incident: CityIncident; building: Building }
  | { type: "RESPONSE_DISPATCHED"; incident: CityIncident; stationName: string }
  | { type: "FIRE_SPREAD"; incident: CityIncident; building: Building }
  | { type: "INCIDENT_CONTAINED"; incident: CityIncident }
  | { type: "INCIDENT_RESOLVED"; incident: CityIncident };

export type EventType = GameEvent["type"];

type Handler = (event: GameEvent) => void;

const handlers = new Map<EventType | "*", Set<Handler>>();

export function on(type: EventType | "*", handler: Handler): () => void {
  let set = handlers.get(type);
  if (!set) {
    set = new Set();
    handlers.set(type, set);
  }
  set.add(handler);
  return () => {
    set!.delete(handler);
  };
}

export function emit(event: GameEvent) {
  handlers.get(event.type)?.forEach((h) => h(event));
  handlers.get("*")?.forEach((h) => h(event));
}

export function resetEvents() {
  handlers.clear();
}
