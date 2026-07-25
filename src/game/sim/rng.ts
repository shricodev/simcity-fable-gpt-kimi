/** Deterministic helpers — same seed always rebuilds the same city. */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable hash of a tile coordinate — used for per-tile variation without state. */
export function hash2(x: number, z: number, seed = 0): number {
  let h = (x * 374761393 + z * 668265263 + seed * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** 0..1 from a tile coordinate. */
export function noise2(x: number, z: number, seed = 0): number {
  return hash2(x, z, seed) / 4294967296;
}

export function pick<T>(items: readonly T[], r: number): T {
  return items[Math.min(items.length - 1, Math.floor(r * items.length))];
}

/** Smooth 1-D value noise, used for the shoreline. */
export function wobble(t: number, seed: number, scale: number): number {
  const i = Math.floor(t / scale);
  const f = t / scale - i;
  const a = noise2(i, 0, seed);
  const b = noise2(i + 1, 0, seed);
  const s = f * f * (3 - 2 * f);
  return a + (b - a) * s;
}
