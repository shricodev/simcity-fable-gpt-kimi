/** Deterministic seeded RNG helpers (mulberry32 + hashing). */

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash a small set of integers into a uint32. */
export function hashInts(...vals: number[]): number {
  let h = 2166136261 >>> 0;
  for (const v of vals) {
    h ^= (v * 2654435761) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 16777619);
    h >>>= 0;
  }
  h ^= h >>> 16;
  return h >>> 0;
}

/** Deterministic 0..1 value for a coordinate + salt. */
export function hash01(seed: number, x: number, y: number, salt = 0): number {
  return hashInts(seed, x, y, salt) / 4294967296;
}

export function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
}
