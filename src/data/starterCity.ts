import { GRID } from "@/config/constants";
import {
  CITY_HALL_ASSET,
  FIRE_STATION_ASSET,
  HOSPITAL_ASSET,
  POWER_PLANT_ASSET,
  WAREHOUSE_ASSET,
  WAREHOUSE2_ASSET,
  ZONE_POOLS,
} from "@/data/catalog";
import { makeBuilding } from "@/lib/buildings";
import { DIRS, idx, inBounds } from "@/lib/grid";
import { hash2, mulberry32, pick } from "@/lib/random";
import { computeMask } from "@/lib/roadGraph";
import type { Building, GameState, Tile, ZoneType } from "@/types/game";

/**
 * Hand-authored starter layout (36x36). Legend:
 * ~ water   . grass   # road   O roundabout   t tree
 * r/c/i developed zone   P park   V city hall (2x2)   M hospital (2x2)
 * H power plant   F fire station   W warehouse (2x2)   X large warehouse (3x2)
 */
const TEMPLATE = [
  ".....t.......t..........t.......t~~~",
  "..t..........t..........t........~~~",
  ".t.....t..........t.........t...~~~~",
  "..##########################....~~~~",
  "..#rrrrr#rrrrr#ccccc#rr.trr#....~~~~",
  "..#rrPrr#rrrrr#ccccc#rr..rr#...~~~~~",
  "..#rrrrr#rrPrr#ccccc#rr..rr#...~~~~~",
  "..#rrrrr#rrrrr#ccccc#rrtrrr#...~~~~~",
  "..##########################..~~~~~~",
  "..#rrrrr#ccccc#ccccc#iWW.ii#..~~~~~~",
  "..#rrPrr#cVVcc#cMMcc#iWW.Hi#..~~~~~~",
  "..#rrrrr#cVVcc#cMMcc#ii..ii#.~~~~~~~",
  "..#rrrrr#ccccc#ccccc#ii.iii#.~~~~~~~",
  "..############O#############.~~~~~~~",
  "..#rrrrr#Fcccc#ccccc#ii..ii#..~~~~~~",
  "..#rrPrr#ccccc#ccccc#XXX.ii#..~~~~~~",
  "..#rrrrr#ccccc#ccPcc#XXX.Hi#..~~~~~~",
  "..#rrrrr#ccccc#ccccc#ii..ii#...~~~~~",
  "..##########################...~~~~~",
  "..#rrrrr#rrrrr#ccccc#ii..ii#...~~~~~",
  "..#rrPrr#rrrrr#ccccc#ii..H.#....~~~~",
  "..#rrrrr#rrPrr#rrrrr#..F...#....~~~~",
  "..#rrrrr#rrrrr#rrrrr#......#....~~~~",
  "..##########################.....~~~",
  "..#rr.rr#rrrrr#.t.t.#..t...#.....~~~",
  "..#rrrrr#rrPrr#t...t#......#..t..~~~",
  "..#.rrr.#rrrrr#.t.t.#...t..#....t.~~",
  "..#.....#.r.r.#.....#......#.t....~~",
  "..##########################......~~",
  "...t.........t..........t.........~~",
  ".........t.............t..........t~",
  "..t..........t............t........~",
  "......t..........t........t........~",
  "....t...........t..............t...~",
  ".t...........t............t........~",
  "...................................~",
];

/** Rotation so a building's +Z front faces the nearest adjacent road. */
function facingRot(tiles: Tile[], x: number, z: number, w: number, d: number): number {
  const rots = [Math.PI, Math.PI / 2, 0, -Math.PI / 2]; // N, E, S, W
  for (let i = 0; i < 4; i++) {
    const [dx, dz] = DIRS[i];
    for (let fz = 0; fz < d; fz++)
      for (let fx = 0; fx < w; fx++) {
        const nx = x + fx + dx, nz = z + fz + dz;
        if (inBounds(nx, nz) && tiles[idx(nx, nz)].kind === "road") return rots[i];
      }
  }
  return 0;
}

export interface StarterCity {
  tiles: Tile[];
  buildings: Record<string, Building>;
  trees: GameState["trees"];
}

export function buildStarterCity(seed: number): StarterCity {
  const rng = mulberry32(seed);
  const tiles: Tile[] = [];
  for (let z = 0; z < GRID; z++)
    for (let x = 0; x < GRID; x++) {
      const ch = TEMPLATE[z][x];
      tiles.push({
        x,
        z,
        kind: ch === "~" ? "water" : ch === "#" || ch === "O" ? "road" : "grass",
        zone: null,
        buildingId: null,
        roadMask: 0,
        blocked: false,
        devTimer: -1,
        roundabout: ch === "O" || undefined,
      });
    }

  // Road masks
  for (const t of tiles)
    if (t.kind === "road") t.roadMask = computeMask(tiles, t.x, t.z);

  const buildings: Record<string, Building> = {};
  const trees: GameState["trees"] = {};
  const placed = new Set<number>();

  const addBuilding = (b: Building) => {
    buildings[b.id] = b;
    for (let dz = 0; dz < b.d; dz++)
      for (let dx = 0; dx < b.w; dx++) {
        const i = idx(b.x + dx, b.z + dz);
        tiles[i].buildingId = b.id;
        placed.add(i);
      }
  };

  for (let z = 0; z < GRID; z++)
    for (let x = 0; x < GRID; x++) {
      const i = idx(x, z);
      if (placed.has(i)) continue;
      const ch = TEMPLATE[z][x];
      const h = hash2(x, z, seed);

      if (ch === "r" || ch === "c" || ch === "i") {
        const zone: ZoneType = ch === "r" ? "residential" : ch === "c" ? "commercial" : "industrial";
        tiles[i].zone = zone;
        const level: 1 | 2 = zone !== "industrial" && h < (zone === "residential" ? 0.18 : 0.16) ? 2 : 1;
        const pool = ZONE_POOLS[zone][level];
        const b = makeBuilding(zone, pick(hash2(x, z, seed + 7), pool), x, z, 1, 1, facingRot(tiles, x, z, 1, 1), level, -100, Math.floor(h * 1e6));
        b.occupancy = Math.round(b.capacity * (0.5 + h * 0.35));
        addBuilding(b);
      } else if (ch === "P") {
        addBuilding(makeBuilding("park", "", x, z, 1, 1, 0, 1, -100, Math.floor(h * 1e6)));
      } else if (ch === "V") {
        addBuilding(makeBuilding("civic", CITY_HALL_ASSET, x, z, 2, 2, Math.PI, 1, -100, Math.floor(h * 1e6)));
      } else if (ch === "M") {
        addBuilding(makeBuilding("civic", HOSPITAL_ASSET, x, z, 2, 2, Math.PI, 1, -100, Math.floor(h * 1e6)));
      } else if (ch === "H") {
        addBuilding(makeBuilding("power", POWER_PLANT_ASSET, x, z, 1, 1, facingRot(tiles, x, z, 1, 1), 1, -100, Math.floor(h * 1e6)));
      } else if (ch === "F") {
        addBuilding(makeBuilding("fire", FIRE_STATION_ASSET, x, z, 1, 1, facingRot(tiles, x, z, 1, 1), 1, -100, Math.floor(h * 1e6)));
      } else if (ch === "W") {
        addBuilding(makeBuilding("industrial", WAREHOUSE_ASSET, x, z, 2, 2, facingRot(tiles, x, z, 2, 2), 1, -100, Math.floor(h * 1e6)));
        const b = Object.values(buildings).at(-1)!;
        b.capacity = 20;
        b.occupancy = 13;
      } else if (ch === "X") {
        addBuilding(makeBuilding("industrial", WAREHOUSE2_ASSET, x, z, 3, 2, facingRot(tiles, x, z, 3, 2), 1, -100, Math.floor(h * 1e6)));
        const b = Object.values(buildings).at(-1)!;
        b.capacity = 30;
        b.occupancy = 19;
      } else if (ch === "t") {
        trees[i] = {
          assetId: h < 0.6 ? "tree-large-01" : "tree-small-01",
          scale: 0.85 + h * 0.4,
          rotY: h * Math.PI * 2,
          offX: (hash2(x, z, seed + 3) - 0.5) * 0.5,
          offZ: (hash2(x, z, seed + 5) - 0.5) * 0.5,
        };
      }
    }

  // Seed occupancy for jobs
  for (const b of Object.values(buildings))
    if (b.kind === "commercial" || b.kind === "industrial")
      b.occupancy = b.occupancy || Math.round(b.capacity * (0.45 + rng() * 0.3));

  // Extra scattered trees on open grass (south expansion area + fringes)
  let extra = 0;
  for (let attempts = 0; attempts < 900 && extra < 64; attempts++) {
    const x = Math.floor(rng() * GRID);
    const z = Math.floor(rng() * GRID);
    const i = idx(x, z);
    const t = tiles[i];
    if (t.kind !== "grass" || t.buildingId || t.zone || trees[i]) continue;
    // Keep the buildable core fairly clear
    if (z >= 3 && z <= 28 && x >= 2 && x <= 27) continue;
    const h = hash2(x, z, seed + 11);
    trees[i] = {
      assetId: h < 0.55 ? "tree-large-01" : "tree-small-01",
      scale: 0.8 + h * 0.45,
      rotY: h * Math.PI * 2,
      offX: (rng() - 0.5) * 0.6,
      offZ: (rng() - 0.5) * 0.6,
    };
    extra++;
  }

  return { tiles, buildings, trees };
}
