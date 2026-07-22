import { GRID, HALF, TILE } from "@/config/constants";

export const idx = (x: number, z: number) => z * GRID + x;
export const inBounds = (x: number, z: number) => x >= 0 && x < GRID && z >= 0 && z < GRID;

/** World-space center of tile (x, z). */
export const tileCenter = (x: number, z: number): [number, number] => [
  x * TILE - HALF,
  z * TILE - HALF,
];

/** Tile coords from world position. */
export const worldToTile = (wx: number, wz: number): [number, number] => [
  Math.round((wx + HALF) / TILE),
  Math.round((wz + HALF) / TILE),
];

export function footprintTiles(x: number, z: number, w: number, d: number): [number, number][] {
  const out: [number, number][] = [];
  for (let dz = 0; dz < d; dz++)
    for (let dx = 0; dx < w; dx++) out.push([x + dx, z + dz]);
  return out;
}

/** N, E, S, W neighbor deltas — order matters for road masks (N=1, E=2, S=4, W=8). */
export const DIRS: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
