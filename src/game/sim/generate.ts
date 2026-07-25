import { CAPACITY, type CivicKind, type ZoneKind } from "../config/balance";
import { WIDE_MODELS, ZONE_MODELS } from "../assets/registry";
import type { Building } from "../state/types";
import { hash2, noise2, pick } from "./rng";
import {
  computeMask,
  facingRoad,
  hasRoadAccess,
  tileKey,
  yawToward,
  type RoadMap,
} from "./roadGraph";
import { generateTerrain, isBuildable } from "./terrain";

type Rect = [number, number, number, number]; // x1, z1, x2, z2 inclusive

/**
 * The starter city is authored, not scattered: a waterfront downtown in the
 * south-east, residential neighbourhoods to the west, a port-industrial district in
 * the north-east, and open land in the north-west to expand into.
 */
const ROAD_SEGMENTS: Rect[] = [
  // East-west avenues
  [3, 4, 17, 4],
  [0, 8, 17, 8],
  [2, 12, 17, 12],
  [2, 15, 17, 15],
  [8, 17, 16, 17], // waterfront promenade, stopping where the bay begins
  // North-south avenues
  [3, 4, 3, 15],
  [7, 1, 7, 17], // continues north as an expansion stub
  [11, 4, 11, 17],
  [14, 4, 14, 17],
  [17, 4, 17, 15],
];

type District = { kind: ZoneKind; rect: Rect; fill: number; level2: number };

const DISTRICTS: District[] = [
  // Port industry, north-east, well away from the neighbourhoods.
  { kind: "industrial", rect: [12, 5, 13, 7], fill: 0.82, level2: 0.15 },
  { kind: "industrial", rect: [15, 5, 16, 7], fill: 0.82, level2: 0.15 },
  // Downtown, on the water.
  { kind: "commercial", rect: [12, 9, 13, 11], fill: 0.85, level2: 0.4 },
  { kind: "commercial", rect: [15, 9, 16, 11], fill: 0.85, level2: 0.5 },
  { kind: "commercial", rect: [15, 13, 16, 14], fill: 0.9, level2: 0.55 },
  { kind: "commercial", rect: [12, 16, 13, 16], fill: 0.85, level2: 0.2 },
  { kind: "commercial", rect: [15, 16, 16, 16], fill: 0.85, level2: 0.2 },
  // Neighbourhoods.
  { kind: "residential", rect: [4, 5, 6, 7], fill: 0.72, level2: 0.1 },
  { kind: "residential", rect: [8, 5, 10, 7], fill: 0.72, level2: 0.1 },
  { kind: "residential", rect: [4, 9, 6, 11], fill: 0.78, level2: 0.15 },
  { kind: "residential", rect: [8, 9, 10, 11], fill: 0.78, level2: 0.15 },
  { kind: "residential", rect: [4, 13, 6, 14], fill: 0.8, level2: 0.24 },
  { kind: "residential", rect: [8, 13, 10, 14], fill: 0.8, level2: 0.24 },
  { kind: "residential", rect: [4, 16, 6, 16], fill: 0.8, level2: 0.2 },
  { kind: "residential", rect: [1, 9, 2, 11], fill: 0.7, level2: 0.08 },
  { kind: "residential", rect: [1, 13, 2, 14], fill: 0.7, level2: 0.08 },
];

/** Carved out of their surrounding blocks. */
const PARK_TILES: Array<[number, number]> = [
  [8, 10],
  [9, 10],
  [8, 11],
  [9, 11],
  [8, 16],
  [9, 16],
  [10, 16],
];

type Landmark = {
  kind: CivicKind;
  x: number;
  z: number;
  w: number;
  d: number;
  assetId: string | null;
};

const LANDMARKS: Landmark[] = [
  { kind: "civic", x: 12, z: 13, w: 2, d: 2, assetId: "civic-city-hall-01" },
  { kind: "civic", x: 15, z: 9, w: 2, d: 2, assetId: "civic-tower-01" },
  { kind: "power", x: 15, z: 5, w: 2, d: 2, assetId: null },
  { kind: "fire", x: 10, z: 13, w: 1, d: 1, assetId: null },
];

/** Authored double lots that show off the wider models. */
const WIDE_LOTS: Array<{ kind: "residential" | "commercial"; x: number; z: number }> = [
  { kind: "residential", x: 4, z: 6 },
  { kind: "residential", x: 8, z: 14 },
  { kind: "residential", x: 5, z: 10 },
  { kind: "commercial", x: 12, z: 10 },
];

export type GeneratedCity = {
  seed: number;
  terrain: Uint8Array;
  roads: RoadMap;
  buildings: Map<string, Building>;
};

function eachTile(rect: Rect, fn: (x: number, z: number) => void) {
  const [x1, z1, x2, z2] = rect;
  for (let z = z1; z <= z2; z++) for (let x = x1; x <= x2; x++) fn(x, z);
}

export function modelFor(
  kind: ZoneKind,
  level: 1 | 2,
  variantSeed: number,
): string {
  const list = ZONE_MODELS[kind][level];
  return pick(list, (variantSeed % 1000) / 1000);
}

export function makeBuilding(params: {
  kind: Building["kind"];
  x: number;
  z: number;
  w?: number;
  d?: number;
  level?: 1 | 2;
  assetId?: string | null;
  status?: Building["status"];
  roads?: RoadMap;
  now?: number;
}): Building {
  const {
    kind,
    x,
    z,
    w = 1,
    d = 1,
    level = 1,
    assetId = null,
    status = "zoned",
    roads,
    now = 0,
  } = params;

  const variantSeed = hash2(x, z, 0x9e37);
  let rotationY = 0;
  if (roads) {
    const road = facingRoad(roads, x, z, w, d);
    if (road) {
      rotationY = yawToward(
        x + (w - 1) / 2,
        z + (d - 1) / 2,
        road.x,
        road.z,
      );
    }
  }

  const capacity =
    kind === "residential" || kind === "commercial" || kind === "industrial"
      ? CAPACITY[kind][level - 1]
      : 0;

  return {
    id: `b:${x},${z}`,
    kind,
    origin: { x, z },
    footprint: [w, d],
    rotationY,
    assetId,
    variantSeed,
    level,
    status,
    roadAccess: false,
    powered: true,
    capacity,
    occupancy: 0,
    ageTicks: 0,
    developTicks: 0,
    integrity: 1,
    outputMultiplier: 1,
    temporarilyUninhabitable: false,
    repairSecondsLeft: 0,
    builtAt: now,
  };
}

export function generateCity(seed: number): GeneratedCity {
  const terrain = generateTerrain(seed);
  const roads: RoadMap = new Map();
  const buildings = new Map<string, Building>();
  /** tile key -> owning building id, including every tile of a footprint. */
  const claimed = new Set<string>();

  // ── Roads ────────────────────────────────────────────────────────────────
  for (const [x1, z1, x2, z2] of ROAD_SEGMENTS) {
    const dx = Math.sign(x2 - x1);
    const dz = Math.sign(z2 - z1);
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(z2 - z1));
    for (let i = 0; i <= steps; i++) {
      const x = x1 + dx * i;
      const z = z1 + dz * i;
      if (!isBuildable(terrain, x, z)) continue;
      const key = tileKey(x, z);
      if (roads.has(key)) continue;
      roads.set(key, {
        id: `r:${x},${z}`,
        x,
        z,
        mask: 0,
        traffic: 0.2 + noise2(x, z, seed) * 0.3,
        blocked: false,
        builtAt: 0,
      });
    }
  }
  for (const tile of roads.values()) {
    tile.mask = computeMask(roads, tile.x, tile.z);
  }

  const claim = (x: number, z: number, w: number, d: number) => {
    for (let iz = z; iz < z + d; iz++)
      for (let ix = x; ix < x + w; ix++) claimed.add(tileKey(ix, iz));
  };
  const free = (x: number, z: number, w: number, d: number) => {
    for (let iz = z; iz < z + d; iz++) {
      for (let ix = x; ix < x + w; ix++) {
        const key = tileKey(ix, iz);
        if (claimed.has(key) || roads.has(key)) return false;
        if (!isBuildable(terrain, ix, iz)) return false;
      }
    }
    return true;
  };

  const add = (b: Building) => {
    buildings.set(b.id, b);
    claim(b.origin.x, b.origin.z, b.footprint[0], b.footprint[1]);
  };

  // ── Landmarks first: they get the prime blocks ────────────────────────────
  for (const lm of LANDMARKS) {
    if (!free(lm.x, lm.z, lm.w, lm.d)) continue;
    add(
      makeBuilding({
        kind: lm.kind,
        x: lm.x,
        z: lm.z,
        w: lm.w,
        d: lm.d,
        assetId: lm.assetId,
        status: "operational",
        roads,
      }),
    );
  }

  // ── Parks ────────────────────────────────────────────────────────────────
  for (const [x, z] of PARK_TILES) {
    if (!free(x, z, 1, 1)) continue;
    add(
      makeBuilding({ kind: "park", x, z, status: "operational", roads }),
    );
  }

  // ── Authored double lots ─────────────────────────────────────────────────
  for (const lot of WIDE_LOTS) {
    if (!free(lot.x, lot.z, 2, 1)) continue;
    const variantSeed = hash2(lot.x, lot.z, 0x9e37);
    const options = WIDE_MODELS[lot.kind];
    const b = makeBuilding({
      kind: lot.kind,
      x: lot.x,
      z: lot.z,
      w: 2,
      d: 1,
      level: 2,
      assetId: pick(options, (variantSeed % 997) / 997),
      status: "operational",
      roads,
    });
    b.capacity = CAPACITY[lot.kind][1];
    b.ageTicks = 8 + (variantSeed % 14);
    add(b);
  }

  // ── Zoned districts ──────────────────────────────────────────────────────
  for (const district of DISTRICTS) {
    eachTile(district.rect, (x, z) => {
      if (!free(x, z, 1, 1)) return;
      // Block interiors touch no road, so they stay green rather than spawning
      // buildings that could never be served.
      if (!hasRoadAccess(roads, x, z, 1, 1)) return;
      const roll = noise2(x, z, seed ^ 0x1234);
      if (roll > district.fill) return;

      const variantSeed = hash2(x, z, 0x9e37);
      const level: 1 | 2 =
        noise2(x, z, seed ^ 0x77aa) < district.level2 ? 2 : 1;
      const b = makeBuilding({
        kind: district.kind,
        x,
        z,
        level,
        assetId: modelFor(district.kind, level, variantSeed),
        status: "operational",
        roads,
      });
      // Established buildings start partly occupied and old enough to upgrade soon.
      b.occupancy = Math.round(
        b.capacity * (0.34 + noise2(x, z, seed ^ 0x5150) * 0.3),
      );
      b.ageTicks = Math.round(noise2(x, z, seed ^ 0x2ee1) * 16);
      add(b);
    });
  }

  return { seed, terrain, roads, buildings };
}

