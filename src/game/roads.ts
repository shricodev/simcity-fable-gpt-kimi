import { gridKey, type GridPosition, type RoadEntity } from "./types";

export const NORTH = 1;
export const EAST = 2;
export const SOUTH = 4;
export const WEST = 8;

const directions = [
  { dx: 0, dz: -1, bit: NORTH },
  { dx: 1, dz: 0, bit: EAST },
  { dx: 0, dz: 1, bit: SOUTH },
  { dx: -1, dz: 0, bit: WEST },
] as const;

export function updateRoadConnections(roads: Record<string, RoadEntity>): Record<string, RoadEntity> {
  const next: Record<string, RoadEntity> = {};
  Object.values(roads).forEach((road) => {
    let connections = 0;
    directions.forEach(({ dx, dz, bit }) => {
      const neighbor = roads[gridKey(road.x + dx, road.z + dz)];
      if (neighbor && !neighbor.blocked) connections |= bit;
    });
    next[road.id] = { ...road, connections };
  });
  return next;
}

export function roadVisual(mask: number): { assetId: string; rotation: number } {
  const count = directions.filter(({ bit }) => mask & bit).length;
  if (count === 4) return { assetId: "road-four-way", rotation: 0 };
  if (count === 3) {
    if (!(mask & NORTH)) return { assetId: "road-t-junction", rotation: Math.PI };
    if (!(mask & EAST)) return { assetId: "road-t-junction", rotation: -Math.PI / 2 };
    if (!(mask & SOUTH)) return { assetId: "road-t-junction", rotation: 0 };
    return { assetId: "road-t-junction", rotation: Math.PI / 2 };
  }
  if (count === 2) {
    if ((mask & NORTH) && (mask & SOUTH)) return { assetId: "road-straight", rotation: 0 };
    if ((mask & EAST) && (mask & WEST)) return { assetId: "road-straight", rotation: Math.PI / 2 };
    if ((mask & NORTH) && (mask & EAST)) return { assetId: "road-corner", rotation: 0 };
    if ((mask & EAST) && (mask & SOUTH)) return { assetId: "road-corner", rotation: Math.PI / 2 };
    if ((mask & SOUTH) && (mask & WEST)) return { assetId: "road-corner", rotation: Math.PI };
    return { assetId: "road-corner", rotation: -Math.PI / 2 };
  }
  if (mask & NORTH) return { assetId: "road-dead-end", rotation: Math.PI };
  if (mask & EAST) return { assetId: "road-dead-end", rotation: -Math.PI / 2 };
  if (mask & SOUTH) return { assetId: "road-dead-end", rotation: 0 };
  if (mask & WEST) return { assetId: "road-dead-end", rotation: Math.PI / 2 };
  return { assetId: "road-dead-end", rotation: 0 };
}

export function findRoute(roads: Record<string, RoadEntity>, start: GridPosition, end: GridPosition): GridPosition[] {
  const startKey = gridKey(start.x, start.z);
  const endKey = gridKey(end.x, end.z);
  if (!roads[startKey] || !roads[endKey] || roads[startKey].blocked || roads[endKey].blocked) return [];
  const queue = [startKey];
  const previous = new Map<string, string | null>([[startKey, null]]);
  while (queue.length) {
    const current = queue.shift()!;
    if (current === endKey) break;
    const road = roads[current];
    directions.forEach(({ dx, dz, bit }) => {
      const key = gridKey(road.x + dx, road.z + dz);
      if ((road.connections & bit) && roads[key] && !roads[key].blocked && !previous.has(key)) {
        previous.set(key, current);
        queue.push(key);
      }
    });
  }
  if (!previous.has(endKey)) return [];
  const path: GridPosition[] = [];
  let cursor: string | null = endKey;
  while (cursor) {
    const road = roads[cursor];
    path.unshift({ x: road.x, z: road.z });
    cursor = previous.get(cursor) ?? null;
  }
  return path;
}
