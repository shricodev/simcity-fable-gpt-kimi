import { COSTS, GRID, type StructureKind } from "../config/balance";
import type { Building } from "../state/types";
import { tileKey, type RoadMap } from "./roadGraph";
import { terrainAt, T_LAND } from "./terrain";

export type PlacementCheck = {
  ok: boolean;
  reason: string | null;
  cost: number;
};

export type WorldSnapshot = {
  terrain: Uint8Array;
  roads: RoadMap;
  occupancy: Map<string, string>;
  buildings: Map<string, Building>;
  funds: number;
};

export function canPlace(
  world: WorldSnapshot,
  kind: StructureKind,
  x: number,
  z: number,
  w = 1,
  d = 1,
): PlacementCheck {
  const cost = COSTS[kind];

  if (x < 0 || z < 0 || x + w > GRID.size || z + d > GRID.size) {
    return { ok: false, reason: "Outside the city limits", cost };
  }

  for (let iz = z; iz < z + d; iz++) {
    for (let ix = x; ix < x + w; ix++) {
      if (terrainAt(world.terrain, ix, iz) !== T_LAND) {
        return { ok: false, reason: "Cannot build on water or shoreline", cost };
      }
      const key = tileKey(ix, iz);
      if (world.roads.has(key)) {
        return {
          ok: false,
          reason: kind === "road" ? "There is already a road here" : "A road is in the way",
          cost,
        };
      }
      if (world.occupancy.has(key)) {
        return { ok: false, reason: "This land is already occupied", cost };
      }
    }
  }

  if (cost > world.funds) {
    return { ok: false, reason: "Not enough funds", cost };
  }

  return { ok: true, reason: null, cost };
}

export function canBulldoze(
  world: WorldSnapshot,
  x: number,
  z: number,
): { ok: boolean; reason: string | null; target: "road" | "building" | null } {
  const key = tileKey(x, z);
  if (world.roads.has(key)) return { ok: true, reason: null, target: "road" };
  if (world.occupancy.has(key)) return { ok: true, reason: null, target: "building" };
  return { ok: false, reason: "Nothing to demolish here", target: null };
}

/**
 * An L-shaped run between two tiles: along X first, then Z. Matches how players
 * expect drag-to-draw to behave in a city builder.
 */
export function roadRun(
  from: { x: number; z: number },
  to: { x: number; z: number },
): Array<{ x: number; z: number }> {
  const tiles: Array<{ x: number; z: number }> = [];
  const stepX = Math.sign(to.x - from.x);
  let x = from.x;
  while (x !== to.x) {
    tiles.push({ x, z: from.z });
    x += stepX;
  }
  const stepZ = Math.sign(to.z - from.z);
  let z = from.z;
  while (z !== to.z) {
    tiles.push({ x: to.x, z });
    z += stepZ;
  }
  tiles.push({ x: to.x, z: to.z });
  return tiles;
}
