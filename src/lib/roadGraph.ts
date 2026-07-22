import { GRID, TILE } from "@/config/constants";
import { DIRS, idx, inBounds } from "@/lib/grid";
import type { Tile } from "@/types/game";

/** Connection bitmask: N=1, E=2, S=4, W=8. */
export const N = 1, E = 2, S = 4, W = 8;

export function computeMask(tiles: Tile[], x: number, z: number): number {
  let mask = 0;
  DIRS.forEach(([dx, dz], i) => {
    const nx = x + dx, nz = z + dz;
    if (inBounds(nx, nz) && tiles[idx(nx, nz)].kind === "road") mask |= 1 << i;
  });
  return mask;
}

const connToMask = (conns: readonly string[]) => {
  let m = 0;
  for (const c of conns) {
    if (c === "north") m |= N;
    if (c === "east") m |= E;
    if (c === "south") m |= S;
    if (c === "west") m |= W;
  }
  return m;
};

const rotateMaskCW = (m: number) => ((m << 1) | (m >> 3)) & 0b1111;

const CANONICAL: { assetId: string; mask: number }[] = [
  { assetId: "road-dead-end", mask: N },
  { assetId: "road-straight", mask: N | S },
  { assetId: "road-corner", mask: N | E },
  { assetId: "road-t-junction", mask: N | S | E },
  { assetId: "road-four-way", mask: N | E | S | W },
];

export interface RoadPiece {
  assetId: string;
  rotY: number;
}

/** mask (0-15) -> { assetId, rotY }. Built by rotating canonical pieces. */
export const ROAD_LUT: RoadPiece[] = (() => {
  const lut: RoadPiece[] = new Array(16);
  for (const { assetId, mask } of CANONICAL) {
    let m = mask;
    for (let k = 0; k < 4; k++) {
      if (lut[m] === undefined) lut[m] = { assetId, rotY: -k * (Math.PI / 2) };
      m = rotateMaskCW(m);
    }
  }
  lut[0] = { assetId: "road-dead-end", rotY: 0 };
  return lut;
})();

/**
 * BFS shortest path between two road tile indices. Honors tile.blocked.
 * `allowBlockedIdx` exempts one tile (e.g. a cordoned incident tile that an
 * emergency vehicle is allowed to enter).
 */
export function bfsPath(tiles: Tile[], from: number, to: number, allowBlockedIdx?: number): number[] | null {
  if (from === to) return [from];
  const prev = new Int32Array(GRID * GRID).fill(-1);
  const queue = [from];
  prev[from] = from;
  while (queue.length) {
    const cur = queue.shift()!;
    const cx = cur % GRID, cz = Math.floor(cur / GRID);
    for (const [dx, dz] of DIRS) {
      const nx = cx + dx, nz = cz + dz;
      if (!inBounds(nx, nz)) continue;
      const ni = idx(nx, nz);
      const t = tiles[ni];
      if (t.kind !== "road" || (t.blocked && ni !== allowBlockedIdx) || prev[ni] !== -1) continue;
      prev[ni] = cur;
      if (ni === to) {
        const path = [ni];
        let p = cur;
        while (p !== from) {
          path.push(p);
          p = prev[p];
        }
        path.push(from);
        path.reverse();
        return path;
      }
      queue.push(ni);
    }
  }
  return null;
}

/** Distance (in tiles, manhattan BFS through anything) from each tile to the nearest road. */
export function roadDistanceField(tiles: Tile[]): Uint8Array {
  const dist = new Uint8Array(GRID * GRID).fill(255);
  const queue: number[] = [];
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i].kind === "road" && !tiles[i].blocked) {
      dist[i] = 0;
      queue.push(i);
    }
  }
  while (queue.length) {
    const cur = queue.shift()!;
    const cx = cur % GRID, cz = Math.floor(cur / GRID);
    for (const [dx, dz] of DIRS) {
      const nx = cx + dx, nz = cz + dz;
      if (!inBounds(nx, nz)) continue;
      const ni = idx(nx, nz);
      if (dist[ni] > dist[cur] + 1) {
        dist[ni] = dist[cur] + 1;
        queue.push(ni);
      }
    }
  }
  return dist;
}

export function hasRoadAccess(distField: Uint8Array, x: number, z: number, w: number, d: number, radius: number) {
  for (let dz = 0; dz < d; dz++)
    for (let dx = 0; dx < w; dx++) {
      const nx = x + dx, nz = z + dz;
      if (inBounds(nx, nz) && distField[idx(nx, nz)] <= radius) return true;
    }
  return false;
}

export const connToMaskExport = connToMask;
export const laneOffset = 0.16 * TILE;
