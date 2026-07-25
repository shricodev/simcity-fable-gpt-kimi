import type { RoadTile } from "../state/types";

/** north = -Z, east = +X, south = +Z, west = -X. */
export const DIR_N = 1;
export const DIR_E = 2;
export const DIR_S = 4;
export const DIR_W = 8;

export const DIR_OFFSETS: ReadonlyArray<readonly [number, number, number]> = [
  [DIR_N, 0, -1],
  [DIR_E, 1, 0],
  [DIR_S, 0, 1],
  [DIR_W, -1, 0],
];

export function tileKey(x: number, z: number): string {
  return `${x},${z}`;
}

/**
 * mask -> road model + Y rotation. Derived from each piece's base connections
 * (straight = N|S, corner = N|E, T = N|S|E, dead-end = N) and verified by rotating
 * the real direction vectors: rotateY(+90°) maps E->N, i.e. N->W->S->E->N.
 */
export const ROAD_TILE_LOOKUP: ReadonlyArray<{ asset: string; rotation: number }> = [
  { asset: "road-straight", rotation: 0 }, //  0  isolated
  { asset: "road-dead-end", rotation: 0 }, //  1  N
  { asset: "road-dead-end", rotation: 270 }, //  2  E
  { asset: "road-corner", rotation: 0 }, //  3  N E
  { asset: "road-dead-end", rotation: 180 }, //  4  S
  { asset: "road-straight", rotation: 0 }, //  5  N S
  { asset: "road-corner", rotation: 270 }, //  6  E S
  { asset: "road-t-junction", rotation: 0 }, //  7  N E S
  { asset: "road-dead-end", rotation: 90 }, //  8  W
  { asset: "road-corner", rotation: 90 }, //  9  N W
  { asset: "road-straight", rotation: 90 }, // 10  E W
  { asset: "road-t-junction", rotation: 90 }, // 11  N E W
  { asset: "road-corner", rotation: 180 }, // 12  S W
  { asset: "road-t-junction", rotation: 180 }, // 13  N S W
  { asset: "road-t-junction", rotation: 270 }, // 14  E S W
  { asset: "road-four-way", rotation: 0 }, // 15  all
];

export type RoadMap = Map<string, RoadTile>;

export function computeMask(roads: RoadMap, x: number, z: number): number {
  let mask = 0;
  for (const [bit, dx, dz] of DIR_OFFSETS) {
    if (roads.has(tileKey(x + dx, z + dz))) mask |= bit;
  }
  return mask;
}

/** Recomputes masks for a tile and its four neighbours after an edit. */
export function refreshMasks(roads: RoadMap, x: number, z: number) {
  const touch = [[x, z], ...DIR_OFFSETS.map(([, dx, dz]) => [x + dx, z + dz])];
  for (const [tx, tz] of touch) {
    const tile = roads.get(tileKey(tx, tz));
    if (tile) tile.mask = computeMask(roads, tx, tz);
  }
}

export function refreshAllMasks(roads: RoadMap) {
  for (const tile of roads.values()) {
    tile.mask = computeMask(roads, tile.x, tile.z);
  }
}

/** True when any orthogonally adjacent tile of the footprint carries a road. */
export function hasRoadAccess(
  roads: RoadMap,
  x: number,
  z: number,
  w = 1,
  d = 1,
): boolean {
  for (let ix = x; ix < x + w; ix++) {
    for (let iz = z; iz < z + d; iz++) {
      for (const [, dx, dz] of DIR_OFFSETS) {
        const nx = ix + dx;
        const nz = iz + dz;
        // Skip neighbours inside our own footprint.
        if (nx >= x && nx < x + w && nz >= z && nz < z + d) continue;
        const tile = roads.get(tileKey(nx, nz));
        if (tile && !tile.blocked) return true;
      }
    }
  }
  return false;
}

/** The adjacent road tile a building should face, or null. */
export function facingRoad(
  roads: RoadMap,
  x: number,
  z: number,
  w = 1,
  d = 1,
): { x: number; z: number } | null {
  for (const [, dx, dz] of DIR_OFFSETS) {
    for (let ix = x; ix < x + w; ix++) {
      for (let iz = z; iz < z + d; iz++) {
        const nx = ix + dx;
        const nz = iz + dz;
        if (nx >= x && nx < x + w && nz >= z && nz < z + d) continue;
        if (roads.has(tileKey(nx, nz))) return { x: nx, z: nz };
      }
    }
  }
  return null;
}

/**
 * Yaw that turns a model's front toward the given neighbour tile, assuming the model
 * is authored facing +Z. FRONT_OFFSET corrects for the pack's actual authored facing
 * and is confirmed by looking at the rendered city.
 */
export const FRONT_OFFSET = Math.PI;

export function yawToward(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
): number {
  return Math.atan2(toX - fromX, toZ - fromZ) + FRONT_OFFSET;
}

/** Unit vector from a footprint centre toward its access road, or null. */
export function roadDirection(
  roads: RoadMap,
  x: number,
  z: number,
  w = 1,
  d = 1,
): { x: number; z: number } | null {
  const road = facingRoad(roads, x, z, w, d);
  if (!road) return null;
  const cx = x + (w - 1) / 2;
  const cz = z + (d - 1) / 2;
  const dx = road.x - cx;
  const dz = road.z - cz;
  const len = Math.hypot(dx, dz) || 1;
  return { x: dx / len, z: dz / len };
}

export type PathOptions = {
  /** Emergency traffic may cross a closure; civilian traffic may not. */
  ignoreBlocked?: boolean;
  maxNodes?: number;
};

/** Breadth-first path between two road tiles. Returns tile coords, or null. */
export function findPath(
  roads: RoadMap,
  from: { x: number; z: number },
  to: { x: number; z: number },
  options: PathOptions = {},
): Array<{ x: number; z: number }> | null {
  const { ignoreBlocked = false, maxNodes = 2400 } = options;
  const startKey = tileKey(from.x, from.z);
  const goalKey = tileKey(to.x, to.z);
  if (startKey === goalKey) return [{ ...from }];
  if (!roads.has(startKey) || !roads.has(goalKey)) return null;

  const cameFrom = new Map<string, string | null>([[startKey, null]]);
  const queue: Array<{ x: number; z: number }> = [{ x: from.x, z: from.z }];
  let head = 0;
  let visited = 0;

  while (head < queue.length && visited < maxNodes) {
    const cur = queue[head++];
    visited++;
    const curKey = tileKey(cur.x, cur.z);
    if (curKey === goalKey) break;

    for (const [, dx, dz] of DIR_OFFSETS) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      const nKey = tileKey(nx, nz);
      if (cameFrom.has(nKey)) continue;
      const tile = roads.get(nKey);
      if (!tile) continue;
      if (tile.blocked && !ignoreBlocked) continue;
      cameFrom.set(nKey, curKey);
      queue.push({ x: nx, z: nz });
    }
  }

  if (!cameFrom.has(goalKey)) return null;

  const path: Array<{ x: number; z: number }> = [];
  let cursor: string | null = goalKey;
  while (cursor) {
    const [px, pz] = cursor.split(",").map(Number);
    path.push({ x: px, z: pz });
    cursor = cameFrom.get(cursor) ?? null;
  }
  path.reverse();
  return path;
}
