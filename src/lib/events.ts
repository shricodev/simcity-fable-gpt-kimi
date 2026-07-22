import type { Building, BuildingKind, GameStats } from "@/types/game";
import type { CityIncident, IncidentTimelineEvent } from "@/types/incidents";

/** Typed event bus — Section 2 (disasters, Composio) subscribes here. */
export interface GameEvents {
  /** A disaster timeline event was recorded (incident is a live snapshot). */
  INCIDENT_EVENT: { incident: CityIncident; event: IncidentTimelineEvent };
  BUILDING_PLACED: { building: Building };
  BUILDING_DEVELOPED: { building: Building };
  BUILDING_UPGRADED: { building: Building };
  BUILDING_BULLDOZED: { id: string; kind: BuildingKind };
  ROAD_PLACED: { tiles: { x: number; z: number }[] };
  ROAD_REMOVED: { x: number; z: number };
  ECONOMY_TICK: { stats: GameStats; cash: number };
  POPULATION_CHANGED: { population: number };
  POWER_SHORTAGE: { deficit: number };
  CITY_SNAPSHOT: { population: number; cash: number; happiness: number };
}

type Handler<K extends keyof GameEvents> = (payload: GameEvents[K]) => void;

const handlers = new Map<string, Set<Handler<never>>>();

export const gameEvents = {
  on<K extends keyof GameEvents>(event: K, fn: Handler<K>) {
    if (!handlers.has(event)) handlers.set(event, new Set());
    handlers.get(event)!.add(fn as Handler<never>);
    return () => handlers.get(event)?.delete(fn as Handler<never>);
  },
  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]) {
    handlers.get(event)?.forEach((fn) => (fn as Handler<K>)(payload));
  },
};
