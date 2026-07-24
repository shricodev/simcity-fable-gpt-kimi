import type { RoadTile } from "../types";
import { DIRS, key, parseKey } from "./grid";

/** Recompute connection masks for a road tile and its 4 neighbors. */
export function computeMask(x: number, y: number, roads: Record<string, RoadTile>): number {
  let mask = 0;
  for (const d of DIRS) {
    if (roads[key(x + d.dx, y + d.dy)]) mask |= d.bit;
  }
  return mask;
}

export function refreshMasksAround(
  x: number,
  y: number,
  roads: Record<string, RoadTile>,
): void {
  const tiles = [
    [x, y],
    ...DIRS.map((d) => [x + d.dx, y + d.dy]),
  ];
  for (const [tx, ty] of tiles) {
    const r = roads[key(tx, ty)];
    if (r) r.mask = computeMask(tx, ty, roads);
  }
}

/**
 * Map a connection mask to a road model + rotation (radians about Y).
 * Model default orientations (verified visually):
 *  - straight: runs E-W (along X)
 *  - corner: connects N+E
 *  - t-junction: connects W+E+S (missing N)
 *  - dead-end: opens toward E
 *  - four-way: symmetric
 */
export function roadVariant(mask: number): { asset: string; rot: number } {
  const H = Math.PI / 2;
  const count = [1, 2, 4, 8].reduce((n, b) => n + (mask & b ? 1 : 0), 0);
  if (count === 0) return { asset: "road-straight", rot: 0 };
  if (count === 4) return { asset: "road-four-way", rot: 0 };
  if (count === 1) {
    // dead-end opens toward its single connection
    if (mask & 1) return { asset: "road-dead-end", rot: H }; // opens N
    if (mask & 2) return { asset: "road-dead-end", rot: 0 }; // opens E
    if (mask & 4) return { asset: "road-dead-end", rot: -H }; // opens S
    return { asset: "road-dead-end", rot: Math.PI }; // opens W
  }
  if (count === 2) {
    const straight = mask === (1 | 4) || mask === (2 | 8);
    if (straight) return { asset: "road-straight", rot: mask === (1 | 4) ? H : 0 };
    // corners: model connects N+E at rot 0
    if (mask === (1 | 2)) return { asset: "road-corner", rot: 0 };
    if (mask === (2 | 4)) return { asset: "road-corner", rot: -H };
    if (mask === (4 | 8)) return { asset: "road-corner", rot: Math.PI };
    return { asset: "road-corner", rot: H }; // W+N
  }
  // t-junction: model missing N at rot 0
  if (!(mask & 1)) return { asset: "road-t-junction", rot: 0 };
  if (!(mask & 2)) return { asset: "road-t-junction", rot: H };
  if (!(mask & 4)) return { asset: "road-t-junction", rot: Math.PI };
  return { asset: "road-t-junction", rot: -H };
}

/** BFS shortest path on the road graph. Returns tile keys inclusive, or null. */
export function findPath(
  roads: Record<string, RoadTile>,
  fromKey: string,
  toKey: string,
): string[] | null {
  if (fromKey === toKey) return [fromKey];
  if (!roads[fromKey] || !roads[toKey]) return null;
  const prev = new Map<string, string | null>();
  prev.set(fromKey, null);
  const queue = [fromKey];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === toKey) break;
    const [cx, cy] = parseKey(cur);
    for (const d of DIRS) {
      const nk = key(cx + d.dx, cy + d.dy);
      if (prev.has(nk)) continue;
      const tile = roads[nk];
      if (!tile || tile.blocked) continue;
      prev.set(nk, cur);
      queue.push(nk);
    }
  }
  if (!prev.has(toKey)) return null;
  const path: string[] = [];
  let cur: string | null = toKey;
  while (cur !== null) {
    path.push(cur);
    cur = prev.get(cur) ?? null;
  }
  return path.reverse();
}

/** All road keys reachable from a start tile. */
export function reachableKeys(
  roads: Record<string, RoadTile>,
  fromKey: string,
): string[] {
  const seen = new Set<string>([fromKey]);
  const queue = [fromKey];
  while (queue.length > 0) {
    const [cx, cy] = parseKey(queue.shift()!);
    for (const d of DIRS) {
      const nk = key(cx + d.dx, cy + d.dy);
      if (seen.has(nk)) continue;
      const t = roads[nk];
      if (!t || t.blocked) continue;
      seen.add(nk);
      queue.push(nk);
    }
  }
  return [...seen];
}
