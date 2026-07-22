import { BRAND } from "./config";
import { findRoute } from "./roads";
import { gridKey, type BuildingEntity, type CityIncident, type GridPosition, type IncidentSeverity, type RoadEntity } from "./types";

export const DISASTER_BALANCE = {
  rain: {
    duration: 42,
    trafficMultiplier: 0.54,
    powerLossRate: 0.2,
    happinessPenalty: 9,
    recoveryCostPerRoad: 420,
  },
  fire: {
    responseCost: 850,
    repairCostPerDamage: 42,
    happinessPenalty: 12,
    coverageRadius: 6.5,
    coveredContainment: 27,
    uncoveredContainment: 38,
    repairSeconds: 65,
  },
} as const;

const severityRank: Record<IncidentSeverity, number> = { low: 0, moderate: 1, high: 2, critical: 3 };
export const peakSeverity = (current: IncidentSeverity, next: IncidentSeverity) => severityRank[next] > severityRank[current] ? next : current;

export function makeIncidentId(type: "rain" | "fire") {
  const now = Date.now();
  const suffix = Math.floor(Math.random() * 0xffff).toString(16).padStart(4, "0").toUpperCase();
  return `${type.toUpperCase()}-${now}-${suffix}`;
}

export function isFireTarget(building: BuildingEntity) {
  return building.kind === "residential" || building.kind === "commercial" || building.kind === "industrial";
}

export function adjacentRoads(building: Pick<BuildingEntity, "x" | "z" | "footprint">, roads: Record<string, RoadEntity>) {
  const result: RoadEntity[] = [];
  for (let x = building.x; x < building.x + building.footprint[0]; x += 1) {
    [building.z - 1, building.z + building.footprint[1]].forEach((z) => { if (roads[gridKey(x, z)]) result.push(roads[gridKey(x, z)]); });
  }
  for (let z = building.z; z < building.z + building.footprint[1]; z += 1) {
    [building.x - 1, building.x + building.footprint[0]].forEach((x) => { if (roads[gridKey(x, z)]) result.push(roads[gridKey(x, z)]); });
  }
  return [...new Map(result.map((road) => [road.id, road])).values()];
}

function connectedCount(roads: Record<string, RoadEntity>, origin: RoadEntity) {
  const open = Object.values(roads).filter((road) => !road.blocked);
  if (!open.length) return 0;
  const queue = [origin];
  const visited = new Set([origin.id]);
  while (queue.length) {
    const road = queue.shift()!;
    [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dz]) => {
      const next = roads[gridKey(road.x + dx, road.z + dz)];
      if (next && !next.blocked && !visited.has(next.id)) { visited.add(next.id); queue.push(next); }
    });
  }
  return visited.size;
}

export function chooseRainRoads(roads: Record<string, RoadEntity>, seed: number) {
  const candidates = Object.values(roads)
    .filter((road) => road.z >= 15 && road.connections !== 0)
    .sort((a, b) => b.z - a.z || ((a.x * 31 + seed) % 17) - ((b.x * 31 + seed) % 17));
  const selected: string[] = [];
  let trial = { ...roads };
  for (const candidate of candidates) {
    if (selected.length >= 2) break;
    const next = { ...trial, [candidate.id]: { ...candidate, blocked: true } };
    const origin = Object.values(next).find((road) => !road.blocked);
    if (!origin) continue;
    const openCount = Object.values(next).filter((road) => !road.blocked).length;
    if (connectedCount(next, origin) === openCount) { selected.push(candidate.id); trial = next; }
  }
  return selected.length ? selected : candidates.slice(0, 1).map((road) => road.id);
}

export function chooseFireTarget(buildings: Record<string, BuildingEntity>, preferredId?: string) {
  if (preferredId && buildings[preferredId] && isFireTarget(buildings[preferredId])) return buildings[preferredId];
  return Object.values(buildings).filter(isFireTarget).sort((a, b) => (b.occupancy + b.jobsFilled) - (a.occupancy + a.jobsFilled) || a.id.localeCompare(b.id))[0];
}

export function createFireResponse(
  target: BuildingEntity,
  buildings: Record<string, BuildingEntity>,
  roads: Record<string, RoadEntity>,
) {
  const targets = adjacentRoads(target, roads).filter((road) => !road.blocked);
  let best: { station: BuildingEntity; route: GridPosition[] } | undefined;
  Object.values(buildings).filter((building) => building.kind === "fire" && building.operational).forEach((station) => {
    adjacentRoads(station, roads).filter((road) => !road.blocked).forEach((start) => targets.forEach((end) => {
      const route = findRoute(roads, start, end);
      if (route.length > 1 && (!best || route.length < best.route.length)) best = { station, route };
    }));
  });
  if (!best) return undefined;
  return {
    stationId: best.station.id,
    stationName: best.station.name,
    route: best.route,
    progress: 0,
    status: "dispatched" as const,
    coverage: Math.hypot(best.station.x - target.x, best.station.z - target.z) <= DISASTER_BALANCE.fire.coverageRadius,
  };
}

export function incidentSnapshot(incident: CityIncident) {
  return {
    id: incident.id,
    type: incident.type,
    status: incident.status,
    severity: incident.peakSeverity,
    cityName: BRAND,
    startedAt: new Date(incident.startedAt).toISOString(),
    resolvedAt: incident.resolvedAt ? new Date(incident.resolvedAt).toISOString() : undefined,
    targetName: incident.targetName,
    targetPosition: incident.targetPosition ? `${incident.targetPosition.x}, ${incident.targetPosition.z}` : undefined,
    affectedBuildings: incident.peakAffectedBuildingCount,
    damagedBuildings: incident.damagedBuildingIds.length,
    blockedRoads: incident.peakBlockedRoadCount,
    powerCapacityLost: incident.peakPowerCapacityLoss,
    populationAffected: incident.populationAffected,
    economicLoss: Math.round(incident.economicLoss),
    happinessDelta: Math.round(incident.happinessDelta),
    responseTimeSeconds: incident.response?.responseTimeSeconds,
  };
}
