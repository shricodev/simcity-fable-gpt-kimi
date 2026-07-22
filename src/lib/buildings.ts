import { BALANCE } from "@/config/balance";
import type { Building, BuildingKind } from "@/types/game";

export function capacityFor(kind: BuildingKind, level: number): number {
  const zone = BALANCE.buildings[kind];
  return zone ? zone[Math.min(level, 2)]?.capacity ?? 0 : 0;
}

export function powerUseOf(kind: BuildingKind, level: number): number {
  const zone = BALANCE.buildings[kind];
  if (zone) return zone[Math.min(level, 2)]?.powerUse ?? 0;
  return BALANCE.powerUse[kind] ?? 0;
}

export function taxOf(kind: BuildingKind, level: number): number {
  const zone = BALANCE.buildings[kind];
  return zone ? zone[Math.min(level, 2)]?.tax ?? 0 : 0;
}

export function maintenanceOf(kind: BuildingKind): number {
  if (kind === "park") return BALANCE.maintenance.park;
  if (kind === "fire") return BALANCE.maintenance.fire;
  if (kind === "power") return BALANCE.maintenance.power;
  if (kind === "civic") return BALANCE.maintenance.civic;
  return 0;
}

let counter = 0;
export function nextBuildingId() {
  return `b${++counter}`;
}

export function makeBuilding(
  kind: BuildingKind,
  assetId: string,
  x: number,
  z: number,
  w: number,
  d: number,
  rotY: number,
  level: 1 | 2 | 3,
  builtAt: number,
  variantSeed: number,
): Building {
  return {
    id: nextBuildingId(),
    kind,
    assetId,
    x,
    z,
    w,
    d,
    rotY,
    level,
    powered: true,
    hasRoadAccess: true,
    capacity: capacityFor(kind, level),
    occupancy: 0,
    builtAt,
    variantSeed,
    status: "ok",
    damage: 0,
  };
}

export const KIND_LABEL: Record<BuildingKind, string> = {
  residential: "Residential",
  commercial: "Commercial",
  industrial: "Industrial",
  park: "Park",
  power: "Power Plant",
  fire: "Fire Station",
  civic: "Civic",
};
