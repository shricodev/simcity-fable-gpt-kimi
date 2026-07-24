import { hash01, mulberry32 } from "../rng";
import type { ZoneKind } from "../types";

/**
 * Hand-authored, seed-varied starter city: a downtown around Main Avenue,
 * west/east residential neighborhoods, an industrial district in the
 * north-east, parks, and a waterfront boulevard along the bay.
 */

export interface StarterRoad { x: number; y: number }
export interface StarterZone { kind: ZoneKind; x: number; y: number; developed: boolean }
export interface StarterService { kind: "power" | "fire" | "park" | "cityHall"; x: number; y: number }
export interface StarterProp {
  asset: string;
  x: number; // world units (not tiles)
  z: number;
  rot?: number;
  scale?: number;
}

function line(out: StarterRoad[], x0: number, y0: number, x1: number, y1: number) {
  const dx = Math.sign(x1 - x0);
  const dy = Math.sign(y1 - y0);
  let x = x0;
  let y = y0;
  out.push({ x, y });
  while (x !== x1 || y !== y1) {
    x += dx;
    y += dy;
    out.push({ x, y });
  }
}

const R = (kind: ZoneKind, x: number, y: number, developed = true): StarterZone => ({
  kind, x, y, developed,
});

export function generateStarterCity(seed: number) {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const roads: StarterRoad[] = [];
  const zones: StarterZone[] = [];
  const services: StarterService[] = [];
  const props: StarterProp[] = [];

  // ---------------- Roads ----------------
  line(roads, 4, 6, 21, 6); // H1 north street
  line(roads, 3, 12, 21, 12); // H2 Main Avenue
  line(roads, 2, 17, 20, 17); // H3 Waterfront Boulevard
  line(roads, 6, 4, 6, 17); // V1 west avenue
  line(roads, 12, 3, 12, 17); // V2 central avenue
  line(roads, 18, 4, 18, 17); // V3 east avenue
  line(roads, 9, 13, 9, 16); // lane: south-west block
  line(roads, 15, 7, 15, 11); // lane: downtown

  // ---------------- Downtown (commercial) ----------------
  zones.push(
    R("commercial", 13, 7),
    R("commercial", 16, 7),
    R("commercial", 13, 8),
    R("commercial", 16, 8),
    R("commercial", 16, 11),
    R("commercial", 17, 10),
    R("commercial", 17, 11, false), // empty lot: develops live
  );
  services.push({ kind: "cityHall", x: 13, y: 10 });

  // ---------------- Residential west block (7..11, 7..11) ----------------
  const westLots: [number, number][] = [
    [7, 7], [8, 7], [9, 7], [10, 7],
    [7, 8], [7, 10], [7, 11],
    [11, 7], [11, 8], [11, 10], [11, 11],
    [8, 11], [9, 11],
  ];
  for (const [x, y] of westLots) zones.push(R("residential", x, y));
  services.push({ kind: "park", x: 8, y: 9 }, { kind: "park", x: 9, y: 9 });

  // ---------------- Residential south-west (7..11, 13..16) ----------------
  const swLots: [number, number][] = [
    [7, 13], [8, 13], [7, 14], [8, 14], [7, 15], [7, 16], [8, 16],
    [10, 13], [11, 13], [11, 14], [10, 14], [11, 15], [11, 16], [10, 16],
  ];
  for (const [x, y] of swLots) zones.push(R("residential", x, y));
  zones.push(R("residential", 8, 15, false)); // empty lot
  zones.push(R("residential", 10, 15, false)); // empty lot

  // ---------------- Residential east (13..17, 13..16) ----------------
  const eastLots: [number, number][] = [
    [14, 13], [16, 13], [17, 13],
    [13, 15], [13, 16], [14, 16], [15, 16], [16, 16], [17, 16],
    [17, 14], [17, 15],
  ];
  for (const [x, y] of eastLots) zones.push(R("residential", x, y));
  services.push({ kind: "fire", x: 13, y: 14 });
  services.push({ kind: "park", x: 15, y: 14 });

  // ---------------- Far west homes ----------------
  const farWest: [number, number][] = [
    [4, 7], [5, 7], [5, 8], [5, 10], [4, 11], [5, 11],
  ];
  for (const [x, y] of farWest) zones.push(R("residential", x, y));

  // ---------------- Industrial north-east ----------------
  zones.push(
    R("industrial", 19, 5),
    R("industrial", 20, 5),
    R("industrial", 19, 7),
    R("industrial", 19, 8),
    R("industrial", 20, 8, false), // empty lot
  );
  services.push({ kind: "power", x: 20, y: 7 });

  // ---------------- Bayfront park ----------------
  services.push({ kind: "park", x: 3, y: 16 }, { kind: "park", x: 4, y: 16 });

  // ---------------- Trees / decoration ----------------
  // North-west woodland
  for (let i = 0; i < 9; i++) {
    const x = 1.2 + rng() * 4.4;
    const z = 1.2 + rng() * 3.4;
    props.push(treeProp(rng, x, z));
  }
  // North-center greens
  for (let i = 0; i < 5; i++) {
    props.push(treeProp(rng, 7.3 + rng() * 4.2, 3.4 + rng() * 2.0));
  }
  // North of downtown / east expansion greenery
  for (let i = 0; i < 4; i++) {
    props.push(treeProp(rng, 13.4 + rng() * 3.8, 3.4 + rng() * 1.8));
  }
  // East shore trees
  for (let i = 0; i < 3; i++) {
    props.push(treeProp(rng, 21.4 + rng() * 1.2, 13.5 + rng() * 2.6));
  }
  // West courtyards
  for (const [x, z] of [[4.3, 8.4], [4.6, 9.5], [10.5, 9.4]] as const) {
    props.push(treeProp(rng, x + rng() * 0.4, z + rng() * 0.4));
  }
  // Waterfront promenade planters + trees (tile y=16, gaps on land side)
  for (const wx of [2.5, 5.5, 8.5, 11.5]) {
    props.push({ asset: "planter-01", x: wx - 12, z: 16.5 - 12, rot: 0, scale: 1 });
  }
  for (const wx of [2.2, 5.2]) {
    props.push(treeProp(rng, wx, 16.3 + rng() * 0.4));
  }
  // Downtown planters
  for (const [wx, wz] of [[14.5, 12.6], [13.5, 12.6], [16.5, 12.6]] as const) {
    props.push({ asset: "planter-01", x: wx - 12, z: wz - 12, rot: Math.PI, scale: 1 });
  }
  // Construction cones near the industrial empty lot
  props.push({ asset: "cone-01", x: 20.3 - 12, z: 8.75 - 12, rot: rng() * 3, scale: 1 });
  props.push({ asset: "cone-01", x: 20.7 - 12, z: 8.8 - 12, rot: rng() * 3, scale: 1 });
  // Street sign at Main & Central
  props.push({ asset: "sign-01", x: 12.62 - 12, z: 12.62 - 12, rot: Math.PI / 2, scale: 1 });

  // Seed-varied skipping: a few developed lots start empty for organic feel.
  const tuned = zones.map((z) => {
    if (!z.developed) return z;
    if (z.kind === "residential" && hash01(seed, z.x, z.y, 5) < 0.08) {
      return { ...z, developed: false };
    }
    return z;
  });

  return { roads, zones: tuned, services, props };
}

function treeProp(rng: () => number, tx: number, tz: number): StarterProp {
  return {
    asset: rng() < 0.55 ? "tree-large-01" : "tree-small-01",
    x: tx - 12,
    z: tz - 12,
    rot: rng() * Math.PI * 2,
    scale: 1.2 + rng() * 0.7,
  };
}
