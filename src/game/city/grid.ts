import { MAP_SIZE } from "../constants";

export const key = (x: number, y: number) => `${x},${y}`;
export const parseKey = (k: string): [number, number] => {
  const i = k.indexOf(",");
  return [Number(k.slice(0, i)), Number(k.slice(i + 1))];
};

export const inBounds = (x: number, y: number) =>
  x >= 0 && y >= 0 && x < MAP_SIZE && y < MAP_SIZE;

/** World-space center of a tile. Map is centered on the origin. */
export function tileToWorld(x: number, y: number): [number, number] {
  return [x - MAP_SIZE / 2 + 0.5, y - MAP_SIZE / 2 + 0.5];
}

export function worldToTile(wx: number, wz: number): [number, number] {
  return [Math.floor(wx + MAP_SIZE / 2), Math.floor(wz + MAP_SIZE / 2)];
}

/**
 * Organic bay shoreline along the south edge. Returns the first water row
 * for a given column; tiles with y >= shore are water. Deterministic per
 * seed so resets reproduce the same map.
 */
export function shoreRow(seed: number, x: number): number {
  const s = seed * 0.137;
  const wave =
    0.9 * Math.sin(x * 0.34 + s) +
    0.4 * Math.sin(x * 0.13 + s * 2.7) +
    0.35 * Math.sin(x * 0.71 + s * 1.3);
  return 18.9 + wave;
}

export function isWater(seed: number, x: number, y: number): boolean {
  if (!inBounds(x, y)) return true;
  return y >= shoreRow(seed, x) - 0.5;
}

/** Distance (in tiles, can be fractional) from the shoreline on land. */
export function shoreDistance(seed: number, x: number, y: number): number {
  return shoreRow(seed, x) - 0.5 - y;
}

export const DIRS = [
  { dx: 0, dy: -1, bit: 1, name: "N" },
  { dx: 1, dy: 0, bit: 2, name: "E" },
  { dx: 0, dy: 1, bit: 4, name: "S" },
  { dx: -1, dy: 0, bit: 8, name: "W" },
] as const;
