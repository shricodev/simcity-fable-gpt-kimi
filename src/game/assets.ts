import type { BuildingKind, ZoneKind } from "./types";

/**
 * Typed asset layer. Every model used by the game is registered here with a
 * tuned scale and footprint so the rest of the app never touches raw paths.
 *
 * `size` is the measured model bounding box [w, h, d] at scale 1 (used for
 * night-window generation and placement ghosts).
 */
export interface AssetDef {
  id: string;
  path: string;
  scale: number;
  footprint: [number, number];
  size: [number, number, number];
}

const B = "/assets/city/buildings";
const E = "/assets/city/environment";
const R = "/assets/city/roads";
const V = "/assets/city/vehicles";

function def(
  id: string,
  path: string,
  scale: number,
  footprint: [number, number],
  size: [number, number, number],
): AssetDef {
  return { id, path, scale, footprint, size };
}

export const ASSETS: Record<string, AssetDef> = {
  // --- Residential level 1 (1x1 lots) ---
  "residential-house-01": def("residential-house-01", `${B}/residential/residential-house-01.glb`, 0.78, [1, 1], [1.3, 0.834, 1.028]),
  "residential-house-03": def("residential-house-03", `${B}/residential/residential-house-03.glb`, 0.78, [1, 1], [1.286, 1.034, 1.028]),
  "residential-house-05": def("residential-house-05", `${B}/residential/residential-house-05.glb`, 0.78, [1, 1], [1.3, 1.138, 1.028]),
  "residential-house-06": def("residential-house-06", `${B}/residential/residential-house-06.glb`, 0.84, [1, 1], [1.3, 0.737, 0.916]),
  "residential-house-09": def("residential-house-09", `${B}/residential/residential-house-09.glb`, 0.8, [1, 1], [1.24, 0.918, 0.99]),
  "residential-house-10": def("residential-house-10", `${B}/residential/residential-house-10.glb`, 0.8, [1, 1], [1.24, 0.918, 0.886]),
  "residential-house-11": def("residential-house-11", `${B}/residential/residential-house-11.glb`, 0.74, [1, 1], [1.314, 1.156, 1.406]),
  // --- Residential level 2 (two-story, still 1x1) ---
  "residential-house-07": def("residential-house-07", `${B}/residential/residential-house-07.glb`, 0.95, [1, 1], [0.921, 1.15, 1.02]),
  "residential-house-08": def("residential-house-08", `${B}/residential/residential-house-08.glb`, 0.92, [1, 1], [1.034, 1.049, 1.02]),
  // --- Residential 2x1 merged lots ---
  "residential-house-02": def("residential-house-02", `${B}/residential/residential-house-02.glb`, 0.98, [2, 1], [1.828, 1.138, 1.14]),
  "residential-house-04": def("residential-house-04", `${B}/residential/residential-house-04.glb`, 0.98, [2, 1], [1.756, 1.238, 1.028]),

  // --- Commercial level 1 ---
  "commercial-shop-01": def("commercial-shop-01", `${B}/commercial/commercial-shop-01.glb`, 0.95, [1, 1], [0.884, 1.293, 0.94]),
  "commercial-corner-shop-01": def("commercial-corner-shop-01", `${B}/commercial/commercial-corner-shop-01.glb`, 0.95, [1, 1], [0.84, 1.293, 0.9]),
  "commercial-shop-02": def("commercial-shop-02", `${B}/commercial/commercial-shop-02.glb`, 0.92, [1, 1], [0.884, 1.293, 1.008]),
  "commercial-store-01": def("commercial-store-01", `${B}/commercial/commercial-store-01.glb`, 0.9, [1, 1], [0.884, 0.893, 1.09]),
  // --- Commercial 2x1 ---
  "commercial-market-01": def("commercial-market-01", `${B}/commercial/commercial-market-01.glb`, 0.92, [2, 1], [2.084, 1.47, 0.942]),
  // --- Commercial level 2 ---
  "commercial-office-01": def("commercial-office-01", `${B}/commercial/commercial-office-01.glb`, 0.95, [1, 1], [0.97, 1.293, 0.94]),
  "commercial-tower-01": def("commercial-tower-01", `${B}/commercial/commercial-tower-01.glb`, 0.62, [1, 1], [1.36, 2.88, 1.36]),

  // --- Industrial ---
  "industrial-factory-01": def("industrial-factory-01", `${B}/industrial/industrial-factory-01.glb`, 1.5, [1, 1], [0.5, 1.75, 0.5]),
  "industrial-utility-01": def("industrial-utility-01", `${B}/industrial/industrial-utility-01.glb`, 1.35, [1, 1], [0.5, 2.25, 0.5]),
  "industrial-warehouse-01": def("industrial-warehouse-01", `${B}/industrial/industrial-warehouse-01.glb`, 1.85, [2, 1], [1.0, 1.1, 0.5]),
  "industrial-warehouse-02": def("industrial-warehouse-02", `${B}/industrial/industrial-warehouse-02.glb`, 1.9, [2, 1], [1.0, 1.15, 0.5]),

  // --- Civic / services ---
  "civic-city-hall-01": def("civic-city-hall-01", `${B}/civic/civic-city-hall-01.glb`, 0.9, [2, 2], [2.32, 2.48, 1.82]),
  "civic-hospital-01": def("civic-hospital-01", `${B}/civic/civic-hospital-01.glb`, 0.6, [1, 1], [1.24, 3.15, 1.24]),
  "civic-tower-01": def("civic-tower-01", `${B}/civic/civic-tower-01.glb`, 0.5, [1, 1], [1.295, 4.08, 1.242]),

  // --- Roads ---
  "road-straight": def("road-straight", `${R}/road-straight.glb`, 1, [1, 1], [1, 0.02, 1]),
  "road-corner": def("road-corner", `${R}/road-corner.glb`, 1, [1, 1], [1, 0.02, 1]),
  "road-t-junction": def("road-t-junction", `${R}/road-t-junction.glb`, 1, [1, 1], [1, 0.02, 1]),
  "road-four-way": def("road-four-way", `${R}/road-four-way.glb`, 1, [1, 1], [1, 0.02, 1]),
  "road-dead-end": def("road-dead-end", `${R}/road-dead-end.glb`, 1, [1, 1], [1, 0.02, 1]),
  "road-crossing": def("road-crossing", `${R}/road-crossing.glb`, 1, [1, 1], [1, 0.02, 1]),

  // --- Vehicles ---
  "vehicle-sedan": def("vehicle-sedan", `${V}/vehicle-sedan.glb`, 0.28, [1, 1], [1.5, 1.3, 2.55]),
  "vehicle-suv": def("vehicle-suv", `${V}/vehicle-suv.glb`, 0.27, [1, 1], [1.5, 1.3, 2.7]),
  "vehicle-taxi": def("vehicle-taxi", `${V}/vehicle-taxi.glb`, 0.27, [1, 1], [1.5, 1.5, 2.75]),
  "vehicle-van": def("vehicle-van", `${V}/vehicle-van.glb`, 0.27, [1, 1], [1.5, 1.35, 2.75]),
  "vehicle-delivery": def("vehicle-delivery", `${V}/vehicle-delivery.glb`, 0.24, [1, 1], [1.5, 1.65, 3.25]),

  // --- Environment ---
  "tree-large-01": def("tree-large-01", `${E}/tree-large-01.glb`, 1, [1, 1], [0.21, 0.767, 0.243]),
  "tree-small-01": def("tree-small-01", `${E}/tree-small-01.glb`, 1.1, [1, 1], [0.21, 0.567, 0.243]),
  "streetlight-square-01": def("streetlight-square-01", `${E}/streetlight-square-01.glb`, 1, [1, 1], [0.05, 0.6, 0.237]),
  "streetlight-curved-01": def("streetlight-curved-01", `${E}/streetlight-curved-01.glb`, 1, [1, 1], [0.05, 0.675, 0.225]),
  "planter-01": def("planter-01", `${E}/planter-01.glb`, 1, [1, 1], [0.4, 0.177, 0.3]),
  "fence-01": def("fence-01", `${E}/fence-01.glb`, 1, [1, 1], [0.475, 0.27, 0.075]),
  "sign-01": def("sign-01", `${E}/sign-01.glb`, 0.9, [1, 1], [0.132, 0.707, 1]),
  "cone-01": def("cone-01", `${E}/cone-01.glb`, 1.4, [1, 1], [0.075, 0.094, 0.075]),
};

export function asset(id: string): AssetDef {
  const a = ASSETS[id];
  if (!a) throw new Error(`Unknown asset: ${id}`);
  return a;
}

/** Development variant pools per zone kind. 2x1 entries merge adjacent lots. */
export const VARIANTS: Record<
  ZoneKind,
  { level1: string[]; level1Wide: string[]; level2: string[] }
> = {
  residential: {
    level1: [
      "residential-house-01",
      "residential-house-03",
      "residential-house-05",
      "residential-house-06",
      "residential-house-09",
      "residential-house-10",
      "residential-house-11",
    ],
    level1Wide: ["residential-house-02", "residential-house-04"],
    level2: ["residential-house-07", "residential-house-08"],
  },
  commercial: {
    level1: [
      "commercial-shop-01",
      "commercial-corner-shop-01",
      "commercial-shop-02",
      "commercial-store-01",
    ],
    level1Wide: ["commercial-market-01"],
    level2: ["commercial-office-01", "commercial-tower-01"],
  },
  industrial: {
    level1: ["industrial-utility-01"],
    level1Wide: ["industrial-warehouse-01", "industrial-warehouse-02"],
    level2: [],
  },
};

export const SERVICE_ASSETS: Record<string, string> = {
  power: "industrial-factory-01",
  fire: "civic-hospital-01",
  cityHall: "civic-city-hall-01",
};

export const VEHICLE_IDS = [
  "vehicle-sedan",
  "vehicle-suv",
  "vehicle-taxi",
  "vehicle-van",
  "vehicle-delivery",
] as const;

export const BUILDING_NAMES: Record<BuildingKind, string[]> = {
  residential: ["Maple House", "Birch Cottage", "Harbor View Home", "Cedar Residence", "Willow House", "Juniper Home"],
  commercial: ["Corner Shop", "Bay Market", "Union Store", "Central Office", "Harbor Goods", "Metro Plaza"],
  industrial: ["Northworks Factory", "Foundry Hall", "Bay Warehouse", "Union Depot", "Steelworks"],
  civic: ["City Hall", "Government Tower"],
  power: ["Metrovale Power Plant"],
  fire: ["Fire Station No. 1"],
  park: ["Neighborhood Park"],
};
