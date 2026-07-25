import { GRID } from "../config/balance";
import { wobble } from "./rng";

export const T_LAND = 0;
export const T_SAND = 1;
export const T_WATER = 2;

/** Where the harbour bay bites into the south-west shore. */
const BAY = { centre: 5.5, sigma: 3.4, depth: 3.6 };

/**
 * Water hugs the south and east edges and meets in a harbour at the south-east
 * corner, so every land tile stays connected — no bridges needed, and the default
 * camera (which sits to the south-east) looks across water into the city. A bay
 * carved into the south-west shore puts real water in the foreground.
 */
export function generateTerrain(seed: number): Uint8Array {
  const n = GRID.size;
  const cells = new Uint8Array(n * n);

  // Two octaves so the coast curves instead of running dead straight.
  const coast = (t: number, salt: number) =>
    (wobble(t, seed ^ salt, 6.5) - 0.5) * 2.6 +
    (wobble(t, seed ^ (salt + 17), 2.3) - 0.5) * 1.15;

  const bayPull = (x: number) =>
    BAY.depth * Math.exp(-Math.pow((x - BAY.centre) / BAY.sigma, 2));

  const southEdge = (x: number) => 20.4 + coast(x, 0x51) - bayPull(x);
  const eastEdge = (z: number) => 20.6 + coast(z, 0xa7);

  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      // Signed "how far into the water" — negative on land.
      const depth = Math.max(z - southEdge(x), x - eastEdge(z));
      let t: number = T_LAND;
      if (depth > 0) t = T_WATER;
      else if (depth > -1.15) t = T_SAND;
      cells[z * n + x] = t;
    }
  }

  return cells;
}

export function terrainAt(cells: Uint8Array, x: number, z: number): number {
  if (x < 0 || z < 0 || x >= GRID.size || z >= GRID.size) return T_WATER;
  return cells[z * GRID.size + x];
}

export function isBuildable(cells: Uint8Array, x: number, z: number): boolean {
  return terrainAt(cells, x, z) === T_LAND;
}
