import { ASSET_VARIANTS, BALANCE, BUILDING_NAMES } from "./config";
import { updateRoadConnections } from "./roads";
import {
  gridKey,
  type BuildingEntity,
  type BuildingKind,
  type Footprint,
  type RoadEntity,
  type ZoneCategory,
} from "./types";

export function hash(seed: number, x: number, z: number, salt = 0) {
  let value = seed ^ (x * 374761393) ^ (z * 668265263) ^ (salt * 1442695041);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return (value ^ (value >>> 16)) >>> 0;
}

export function pick<T>(items: readonly T[], seed: number, x: number, z: number, salt = 0): T {
  return items[hash(seed, x, z, salt) % items.length];
}

export function createBuilding(
  seed: number,
  id: string,
  kind: BuildingKind,
  x: number,
  z: number,
  options: Partial<BuildingEntity> = {},
): BuildingEntity {
  const category = kind === "residential" || kind === "commercial" || kind === "industrial" ? kind : null;
  const level = options.level ?? 1;
  const stats = category
    ? level === 2 && category !== "industrial"
      ? BALANCE.level2[category]
      : BALANCE.level1[category]
    : { capacity: 0, jobs: kind === "cityHall" ? 18 : kind === "fire" ? 14 : kind === "power" ? 22 : 0, power: kind === "cityHall" ? 6 : kind === "fire" ? 6 : kind === "power" ? 0 : 0 };
  const civicAssets: Record<Exclude<BuildingKind, ZoneCategory>, string> = {
    power: "industrial-utility-01",
    fire: "civic-hospital-01",
    park: "tree-large-01",
    cityHall: "civic-city-hall-01",
  };
  const assetId = options.assetId ?? (category
    ? pick(level === 2 ? ASSET_VARIANTS[category].level2 : ASSET_VARIANTS[category].level1, seed, x, z, level)
    : civicAssets[kind as Exclude<BuildingKind, ZoneCategory>]);
  const footprint: Footprint = options.footprint ?? (kind === "power" || kind === "fire" || kind === "park" || kind === "cityHall" ? [2, 2] : [1, 1]);
  return {
    id,
    kind,
    name: options.name ?? pick(BUILDING_NAMES[kind], seed, x, z),
    assetId,
    x,
    z,
    footprint,
    rotation: options.rotation ?? (hash(seed, x, z, 8) % 4) * (Math.PI / 2),
    level,
    roadAccess: true,
    powered: true,
    operational: true,
    occupancy: options.occupancy ?? (kind === "residential" ? Math.round(stats.capacity * 0.82) : 0),
    capacity: options.capacity ?? stats.capacity,
    jobs: options.jobs ?? stats.jobs,
    jobsFilled: options.jobsFilled ?? (stats.jobs ? Math.round(stats.jobs * 0.8) : 0),
    powerUse: options.powerUse ?? stats.power,
    age: options.age ?? 24 + (hash(seed, x, z, 9) % 40),
    constructionCost: options.constructionCost ?? 0,
    condition: 100,
    disasterStatus: "normal",
    damage: 0,
    outputMultiplier: 1,
    temporarilyUninhabitable: false,
    recoveryProgress: 1,
  };
}

export function generateStarterCity(seed: number) {
  let roads: Record<string, RoadEntity> = {};
  const addRoad = (x: number, z: number) => {
    const id = gridKey(x, z);
    roads[id] = { id, x, z, connections: 0, traffic: 0, blocked: false, condition: 100 };
  };
  const horizontal = (z: number, from: number, to: number) => {
    for (let x = from; x <= to; x += 1) addRoad(x, z);
  };
  const vertical = (x: number, from: number, to: number) => {
    for (let z = from; z <= to; z += 1) addRoad(x, z);
  };
  horizontal(5, 2, 21);
  horizontal(10, 2, 21);
  horizontal(15, 2, 21);
  horizontal(18, 4, 21);
  vertical(5, 2, 18);
  vertical(10, 2, 18);
  vertical(15, 2, 18);
  vertical(21, 5, 18);
  roads = updateRoadConnections(roads);

  const buildings: Record<string, BuildingEntity> = {};
  const add = (kind: BuildingKind, x: number, z: number, options: Partial<BuildingEntity> = {}) => {
    const id = `starter-${kind}-${x}-${z}`;
    buildings[id] = createBuilding(seed, id, kind, x, z, options);
  };

  [2, 3, 4, 6, 7, 8, 9, 11, 12, 13, 14].forEach((x) => add("residential", x, 4));
  [6, 7, 8, 9, 11, 12, 13, 14].forEach((z) => add("residential", 4, z));
  [6, 7, 8, 9, 11, 12, 13, 14].forEach((x) => add("commercial", x, 9));
  [6, 7, 8, 9, 11, 12, 13, 14].forEach((z) => add("commercial", 11, z, z === 12 ? { level: 2, assetId: "commercial-tower-01" } : {}));
  [16, 17, 18, 19, 20].forEach((x) => add("industrial", x, 6));
  [16, 17, 18, 19, 20].forEach((x) => add("industrial", x, 14));
  add("cityHall", 8, 7, { rotation: Math.PI });
  add("fire", 12, 11, { rotation: -Math.PI / 2 });
  add("power", 19, 11, { rotation: Math.PI / 2 });
  add("park", 6, 11);
  add("park", 16, 16);

  return { roads, buildings, zones: {}, funds: BALANCE.startingFunds };
}
