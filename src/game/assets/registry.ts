/**
 * Typed asset layer. Paths appear exactly once, here.
 *
 * This mirrors the supplied catalog minus two pieces the layout never places: the
 * 3x3 roundabout (which would need bespoke multi-tile road handling) and the highway
 * gantry sign (no road here is wide enough for it to span). Listing them would only
 * preload geometry that never reaches the screen.
 *
 * `size` is the real mesh bounding box measured from each .glb (the catalog's own
 * `footprint` values disagree with the geometry, so they are not used). `scale` is
 * hand-authored from the intended real-world height rather than fit-to-lot, because
 * normalising footprint to the lot makes towers and silos absurdly tall next to houses.
 * One tile = 1 world unit ~= 8 metres.
 */

export type AssetCategory =
  | "residential"
  | "commercial"
  | "industrial"
  | "civic"
  | "road"
  | "vehicle"
  | "prop";

export type AssetDef = {
  id: string;
  name: string;
  path: string;
  category: AssetCategory;
  /** Native bounding box [w, h, d] in glb units. */
  size: [number, number, number];
  scale: number;
  /** Lot footprint in tiles. */
  lot?: [number, number];
  /** Development level this model represents. */
  level?: 1 | 2;
};

const B = "/assets/city/buildings";
const R = "/assets/city/roads";
const V = "/assets/city/vehicles";
const E = "/assets/city/environment";

export const ASSETS: AssetDef[] = [
  // ── Residential ───────────────────────────────────────────────────────────
  { id: "residential-house-01", name: "Bayside Bungalow", path: `${B}/residential/residential-house-01.glb`, category: "residential", size: [1.3, 0.83, 1.03], scale: 0.7, lot: [1, 1], level: 1 },
  { id: "residential-house-03", name: "Willow Cottage", path: `${B}/residential/residential-house-03.glb`, category: "residential", size: [1.29, 1.03, 1.03], scale: 0.66, lot: [1, 1], level: 1 },
  { id: "residential-house-05", name: "Gable House", path: `${B}/residential/residential-house-05.glb`, category: "residential", size: [1.3, 1.14, 1.03], scale: 0.64, lot: [1, 1], level: 1 },
  { id: "residential-house-06", name: "Dockside Cabin", path: `${B}/residential/residential-house-06.glb`, category: "residential", size: [1.3, 0.74, 0.92], scale: 0.72, lot: [1, 1], level: 1 },
  { id: "residential-house-09", name: "Modern Villa", path: `${B}/residential/residential-house-09.glb`, category: "residential", size: [1.24, 0.92, 0.99], scale: 0.7, lot: [1, 1], level: 1 },
  { id: "residential-house-10", name: "Flatroof House", path: `${B}/residential/residential-house-10.glb`, category: "residential", size: [1.24, 0.92, 0.89], scale: 0.7, lot: [1, 1], level: 1 },

  { id: "residential-house-07", name: "Terrace Townhouse", path: `${B}/residential/residential-house-07.glb`, category: "residential", size: [0.92, 1.15, 1.02], scale: 0.82, lot: [1, 1], level: 2 },
  { id: "residential-house-08", name: "Brick Townhouse", path: `${B}/residential/residential-house-08.glb`, category: "residential", size: [1.03, 1.05, 1.02], scale: 0.84, lot: [1, 1], level: 2 },
  { id: "residential-house-11", name: "Harbour Residence", path: `${B}/residential/residential-house-11.glb`, category: "residential", size: [1.31, 1.16, 1.41], scale: 0.7, lot: [1, 1], level: 2 },
  { id: "residential-house-02", name: "Garden Duplex", path: `${B}/residential/residential-house-02.glb`, category: "residential", size: [1.83, 1.14, 1.14], scale: 0.78, lot: [2, 1], level: 2 },
  { id: "residential-house-04", name: "Row Apartments", path: `${B}/residential/residential-house-04.glb`, category: "residential", size: [1.76, 1.24, 1.03], scale: 0.82, lot: [2, 1], level: 2 },

  // ── Commercial ────────────────────────────────────────────────────────────
  { id: "commercial-shop-01", name: "Corner Shop", path: `${B}/commercial/commercial-shop-01.glb`, category: "commercial", size: [0.88, 1.29, 0.94], scale: 0.8, lot: [1, 1], level: 1 },
  { id: "commercial-shop-02", name: "Awning Store", path: `${B}/commercial/commercial-shop-02.glb`, category: "commercial", size: [0.88, 1.29, 1.01], scale: 0.78, lot: [1, 1], level: 1 },
  { id: "commercial-store-01", name: "Quayside Storefront", path: `${B}/commercial/commercial-store-01.glb`, category: "commercial", size: [0.88, 0.89, 1.09], scale: 0.82, lot: [1, 1], level: 1 },
  { id: "commercial-corner-shop-01", name: "Grocer", path: `${B}/commercial/commercial-corner-shop-01.glb`, category: "commercial", size: [0.84, 1.29, 0.9], scale: 0.82, lot: [1, 1], level: 1 },

  { id: "commercial-office-01", name: "Office Block", path: `${B}/commercial/commercial-office-01.glb`, category: "commercial", size: [0.97, 1.29, 0.94], scale: 0.95, lot: [1, 1], level: 2 },
  { id: "commercial-tower-01", name: "Meridian Tower", path: `${B}/commercial/commercial-tower-01.glb`, category: "commercial", size: [1.36, 2.88, 1.36], scale: 0.72, lot: [1, 1], level: 2 },
  { id: "commercial-market-01", name: "Market Hall", path: `${B}/commercial/commercial-market-01.glb`, category: "commercial", size: [2.08, 1.47, 0.94], scale: 0.86, lot: [2, 1], level: 2 },

  // ── Industrial (small parts, composed into prefabs) ────────────────────────
  { id: "industrial-warehouse-01", name: "Warehouse", path: `${B}/industrial/industrial-warehouse-01.glb`, category: "industrial", size: [1.0, 1.1, 0.5], scale: 0.82, lot: [1, 1], level: 1 },
  { id: "industrial-warehouse-02", name: "Freight Depot", path: `${B}/industrial/industrial-warehouse-02.glb`, category: "industrial", size: [1.0, 1.15, 0.5], scale: 0.82, lot: [1, 1], level: 1 },
  { id: "industrial-factory-01", name: "Smokestack", path: `${B}/industrial/industrial-factory-01.glb`, category: "industrial", size: [0.5, 1.75, 0.5], scale: 0.62, lot: [1, 1], level: 2 },
  { id: "industrial-utility-01", name: "Utility Silo", path: `${B}/industrial/industrial-utility-01.glb`, category: "industrial", size: [0.5, 2.25, 0.5], scale: 0.56, lot: [1, 1], level: 2 },

  // ── Civic ─────────────────────────────────────────────────────────────────
  { id: "civic-city-hall-01", name: "City Hall", path: `${B}/civic/civic-city-hall-01.glb`, category: "civic", size: [2.32, 2.48, 1.82], scale: 0.8, lot: [2, 2] },
  { id: "civic-tower-01", name: "Harborline Civic Tower", path: `${B}/civic/civic-tower-01.glb`, category: "civic", size: [1.29, 4.08, 1.24], scale: 0.8, lot: [2, 2] },
  // Reads as a slim high-rise from the isometric camera, so it earns its place in the
  // downtown skyline rather than sitting unused.
  { id: "civic-hospital-01", name: "Harbour Tower", path: `${B}/civic/civic-hospital-01.glb`, category: "commercial", size: [1.24, 3.15, 1.24], scale: 0.62, lot: [1, 1], level: 2 },

  // ── Roads ─────────────────────────────────────────────────────────────────
  { id: "road-straight", name: "Straight Road", path: `${R}/road-straight.glb`, category: "road", size: [1, 0.02, 1], scale: 1 },
  { id: "road-corner", name: "Corner Road", path: `${R}/road-corner.glb`, category: "road", size: [1, 0.02, 1], scale: 1 },
  { id: "road-t-junction", name: "T-Junction", path: `${R}/road-t-junction.glb`, category: "road", size: [1, 0.02, 1], scale: 1 },
  { id: "road-four-way", name: "Crossroads", path: `${R}/road-four-way.glb`, category: "road", size: [1, 0.02, 1], scale: 1 },
  { id: "road-dead-end", name: "Dead End", path: `${R}/road-dead-end.glb`, category: "road", size: [1, 0.02, 1], scale: 1 },
  { id: "road-crossing", name: "Pedestrian Crossing", path: `${R}/road-crossing.glb`, category: "road", size: [1, 0.02, 1], scale: 1 },

  // ── Vehicles (authored ~5x too large for a 1-unit tile) ────────────────────
  { id: "vehicle-sedan", name: "Sedan", path: `${V}/vehicle-sedan.glb`, category: "vehicle", size: [1.5, 1.3, 2.55], scale: 0.2 },
  { id: "vehicle-suv", name: "SUV", path: `${V}/vehicle-suv.glb`, category: "vehicle", size: [1.5, 1.3, 2.7], scale: 0.2 },
  { id: "vehicle-taxi", name: "Taxi", path: `${V}/vehicle-taxi.glb`, category: "vehicle", size: [1.5, 1.5, 2.75], scale: 0.2 },
  { id: "vehicle-van", name: "Van", path: `${V}/vehicle-van.glb`, category: "vehicle", size: [1.5, 1.35, 2.75], scale: 0.2 },
  { id: "vehicle-police", name: "Patrol Car", path: `${V}/vehicle-police.glb`, category: "vehicle", size: [1.5, 1.3, 3.1], scale: 0.2 },
  { id: "vehicle-delivery", name: "Delivery Truck", path: `${V}/vehicle-delivery.glb`, category: "vehicle", size: [1.5, 1.65, 3.25], scale: 0.2 },

  // ── Props ─────────────────────────────────────────────────────────────────
  { id: "tree-large-01", name: "Large Tree", path: `${E}/tree-large-01.glb`, category: "prop", size: [0.21, 0.77, 0.24], scale: 1 },
  { id: "tree-small-01", name: "Small Tree", path: `${E}/tree-small-01.glb`, category: "prop", size: [0.21, 0.57, 0.24], scale: 1 },
  { id: "planter-01", name: "Planter", path: `${E}/planter-01.glb`, category: "prop", size: [0.4, 0.18, 0.3], scale: 1 },
  { id: "fence-01", name: "Fence", path: `${E}/fence-01.glb`, category: "prop", size: [0.48, 0.27, 0.08], scale: 1 },
  { id: "streetlight-square-01", name: "Street Light", path: `${E}/streetlight-square-01.glb`, category: "prop", size: [0.05, 0.6, 0.24], scale: 1 },
  { id: "streetlight-curved-01", name: "Curved Street Light", path: `${E}/streetlight-curved-01.glb`, category: "prop", size: [0.05, 0.67, 0.23], scale: 1 },
  { id: "cone-01", name: "Traffic Cone", path: `${E}/cone-01.glb`, category: "prop", size: [0.08, 0.09, 0.08], scale: 1 },
];

export const ASSET_BY_ID: Record<string, AssetDef> = Object.fromEntries(
  ASSETS.map((a) => [a.id, a]),
);

export const ASSET_PATHS = ASSETS.map((a) => a.path);

export function assetsIn(category: AssetCategory, level?: 1 | 2): AssetDef[] {
  return ASSETS.filter(
    (a) => a.category === category && (level === undefined || a.level === level),
  );
}

export const VEHICLE_IDS = assetsIn("vehicle").map((a) => a.id);

/**
 * Zone kind → models a 1x1 lot can develop into, by level. Only models whose scaled
 * footprint stays within one tile appear here; the wider 2x1 models are reserved for
 * WIDE_MODELS, which the starter layout places on authored double lots.
 */
export const ZONE_MODELS: Record<
  "residential" | "commercial" | "industrial",
  Record<1 | 2, string[]>
> = {
  residential: {
    1: [
      "residential-house-01",
      "residential-house-03",
      "residential-house-05",
      "residential-house-06",
      "residential-house-09",
      "residential-house-10",
    ],
    2: ["residential-house-07", "residential-house-08", "residential-house-11"],
  },
  commercial: {
    1: [
      "commercial-shop-01",
      "commercial-shop-02",
      "commercial-store-01",
      "commercial-corner-shop-01",
    ],
    2: ["commercial-office-01", "commercial-tower-01", "civic-hospital-01"],
  },
  industrial: {
    1: ["industrial-warehouse-01", "industrial-warehouse-02"],
    2: ["industrial-warehouse-02", "industrial-warehouse-01"],
  },
};

/** 2x1 models, used on authored double lots in the starter city. */
export const WIDE_MODELS: Record<"residential" | "commercial", string[]> = {
  residential: ["residential-house-02", "residential-house-04"],
  commercial: ["commercial-market-01"],
};
