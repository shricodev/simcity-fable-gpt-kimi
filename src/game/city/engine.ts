import { ASSETS, BUILDING_NAMES, VARIANTS, asset } from "../assets";
import { BALANCE, ECONOMY_TICK_SECONDS } from "../constants";
import { hash01, hashInts } from "../rng";
import type {
  Building,
  BuildingKind,
  Demand,
  GameEvent,
  RoadTile,
  Toast,
  ZoneKind,
  ZoneTile,
} from "../types";
import { DIRS, inBounds, isWater, key } from "./grid";
import { computeMask } from "./roads";

/** Mutable working state passed through engine functions (store-owned). */
export interface Draft {
  seed: number;
  roads: Record<string, RoadTile>;
  zones: Record<string, ZoneTile>;
  buildings: Record<string, Building>;
  funds: number;
  population: number;
  happiness: number;
  powerUsed: number;
  powerCap: number;
  demand: Demand;
  cashflow: { income: number; expenses: number };
  timeOfDay: number;
  dayCount: number;
  econAccum: number;
  nextId: number;
  events: GameEvent[];
  toasts: Toast[];
  gameTime: number;
  incident: import("../incidents/types").CityIncident | null;
  incidentMods: import("../incidents/types").IncidentMods;
  incidentLossAcc: number;
  incidentSerial: number;
}

export function emit(draft: Draft, type: GameEvent["type"], message?: string) {
  draft.events = [...draft.events.slice(-79), { type, at: Date.now(), message }];
}

let toastId = 1;
export function toast(draft: Draft, kind: Toast["kind"], text: string) {
  // Replace an identical toast instead of stacking duplicates.
  const rest = draft.toasts.filter((t) => t.text !== text);
  draft.toasts = [...rest.slice(-3), { id: toastId++, kind, text }];
}

export function nextEntityId(draft: Draft, prefix: string): string {
  return `${prefix}${draft.nextId++}`;
}

/** Copy-on-write setters: preserve record identity when nothing changes. */
function setRoad(draft: Draft, k: string, r: RoadTile) {
  draft.roads = { ...draft.roads, [k]: r };
}
function setZone(draft: Draft, k: string, z: ZoneTile) {
  draft.zones = { ...draft.zones, [k]: z };
}
function setBuilding(draft: Draft, id: string, b: Building) {
  draft.buildings = { ...draft.buildings, [id]: b };
}

// ---------------------------------------------------------------- queries

export function hasRoadAccess(
  roads: Record<string, RoadTile>,
  x: number,
  y: number,
  w: number,
  d: number,
): boolean {
  for (let ty = y; ty < y + d; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      for (const dir of DIRS) {
        if (roads[key(tx + dir.dx, ty + dir.dy)]) return true;
      }
    }
  }
  return false;
}

/** What occupies a tile (for placement validation / bulldoze). */
export function occupancyAt(
  draft: Draft,
  x: number,
  y: number,
): { type: "road" | "zone" | "building"; id: string } | null {
  const k = key(x, y);
  const road = draft.roads[k];
  if (road) return { type: "road", id: road.id };
  const zone = draft.zones[k];
  if (zone) {
    if (zone.buildingId) return { type: "building", id: zone.buildingId };
    return { type: "zone", id: zone.id };
  }
  // buildings that are not zone-covered (civic/services/parks)
  for (const b of Object.values(draft.buildings)) {
    if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.d) {
      return { type: "building", id: b.id };
    }
  }
  return null;
}

export function isBuildable(draft: Draft, x: number, y: number): boolean {
  if (!inBounds(x, y)) return false;
  if (isWater(draft.seed, x, y)) return false;
  return occupancyAt(draft, x, y) === null;
}

// ---------------------------------------------------------------- creation

export function createRoadTile(draft: Draft, x: number, y: number): RoadTile | null {
  if (!isBuildable(draft, x, y)) return null;
  const road: RoadTile = {
    id: nextEntityId(draft, "rd"),
    x,
    y,
    mask: 0,
    placedAt: draft.gameTime,
    blocked: false,
  };
  draft.roads = { ...draft.roads, [key(x, y)]: road };
  refreshMasks(draft, x, y);
  return road;
}

function refreshMasks(draft: Draft, x: number, y: number) {
  const update = (tx: number, ty: number) => {
    const k = key(tx, ty);
    const r = draft.roads[k];
    if (r) {
      const mask = computeMask(tx, ty, draft.roads);
      if (mask !== r.mask) setRoad(draft, k, { ...r, mask });
    }
  };
  update(x, y);
  for (const d of DIRS) update(x + d.dx, y + d.dy);
}

export function removeRoadAt(draft: Draft, x: number, y: number): boolean {
  const k = key(x, y);
  if (!draft.roads[k]) return false;
  const roads = { ...draft.roads };
  delete roads[k];
  draft.roads = roads;
  refreshMasks(draft, x, y);
  // Road access may have changed.
  for (const b of Object.values(draft.buildings)) {
    const access = hasRoadAccess(draft.roads, b.x, b.y, b.w, b.d);
    if (access !== b.roadAccess) {
      setBuilding(draft, b.id, { ...draft.buildings[b.id], roadAccess: access });
    }
  }
  return true;
}

export function createZoneTile(draft: Draft, kind: ZoneKind, x: number, y: number): ZoneTile | null {
  if (!isBuildable(draft, x, y)) return null;
  const zone: ZoneTile = {
    id: nextEntityId(draft, "z"),
    kind,
    x,
    y,
    progress: 0,
    buildingId: null,
    placedAt: draft.gameTime,
  };
  draft.zones = { ...draft.zones, [key(x, y)]: zone };
  return zone;
}

export function removeZoneAt(draft: Draft, x: number, y: number): boolean {
  const k = key(x, y);
  const z = draft.zones[k];
  if (!z || z.buildingId) return false;
  const zones = { ...draft.zones };
  delete zones[k];
  draft.zones = zones;
  return true;
}

function buildingStats(kind: BuildingKind, level: number, wide: boolean) {
  const B = BALANCE;
  if (kind === "residential") {
    const s = B.residential[level as 1 | 2];
    return { capacity: Math.round(s.capacity * (wide ? 1.8 : 1)), jobs: 0, powerUse: s.powerUse, tax: s.tax * (wide ? 1.8 : 1) };
  }
  if (kind === "commercial") {
    const s = B.commercial[level as 1 | 2];
    return { capacity: 0, jobs: Math.round(s.jobs * (wide ? 1.8 : 1)), powerUse: s.powerUse, tax: s.tax * (wide ? 1.8 : 1) };
  }
  if (kind === "industrial") {
    return { capacity: 0, jobs: Math.round(B.industrial.jobs * (wide ? 1.7 : 1)), powerUse: B.industrial.powerUse, tax: B.industrial.tax * (wide ? 1.7 : 1) };
  }
  return { capacity: 0, jobs: 0, powerUse: 0, tax: 0 };
}

export function createBuilding(
  draft: Draft,
  opts: {
    kind: BuildingKind;
    assetId: string;
    level: number;
    x: number;
    y: number;
    w: number;
    d: number;
    rot?: number;
    name?: string;
    occupancyRatio?: number;
  },
): Building {
  const wide = opts.w * opts.d > 1;
  const stats = buildingStats(opts.kind, opts.level, wide);
  const name =
    opts.name ??
    BUILDING_NAMES[opts.kind][
      hashInts(draft.seed, opts.x, opts.y, opts.level) % BUILDING_NAMES[opts.kind].length
    ];
  const b: Building = {
    id: nextEntityId(draft, "b"),
    kind: opts.kind,
    assetId: opts.assetId,
    name,
    level: opts.level,
    x: opts.x,
    y: opts.y,
    w: opts.w,
    d: opts.d,
    rot: opts.rot ?? 0,
    age: 0,
    powered: true,
    roadAccess: hasRoadAccess(draft.roads, opts.x, opts.y, opts.w, opts.d),
    capacity: stats.capacity,
    occupancy: Math.round(stats.capacity * (opts.occupancyRatio ?? 0)),
    jobs: stats.jobs,
    jobsFilled: 0,
    status: "active",
    placedAt: draft.gameTime,
    animKey: 1,
    disasterStatus: "normal",
    damage: 0,
    outputMultiplier: 1,
  };
  draft.buildings = { ...draft.buildings, [b.id]: b };
  return b;
}

export function removeBuilding(draft: Draft, id: string): Building | null {
  const b = draft.buildings[id];
  if (!b) return null;
  const buildings = { ...draft.buildings };
  delete buildings[id];
  draft.buildings = buildings;
  // Free any zone tiles it covered.
  const zones = { ...draft.zones };
  let changed = false;
  for (let ty = b.y; ty < b.y + b.d; ty++) {
    for (let tx = b.x; tx < b.x + b.w; tx++) {
      const k = key(tx, ty);
      if (zones[k]) {
        delete zones[k];
        changed = true;
      }
    }
  }
  if (changed) draft.zones = zones;
  return b;
}

/** Develop a zone tile into a building (used by the sim and the starter). */
export function developZoneAt(draft: Draft, x: number, y: number): Building | null {
  const k = key(x, y);
  const zone = draft.zones[k];
  if (!zone || zone.buildingId) return null;

  const h = hash01(draft.seed, x, y, 11);
  const widePool = VARIANTS[zone.kind].level1Wide;
  const wantWide = widePool.length > 0 && h < (zone.kind === "industrial" ? 0.55 : 0.3);

  if (wantWide) {
    // Try to merge with an east or south neighbor of the same undeveloped kind.
    const candidates: { dx: number; dy: number; rot: number }[] = [
      { dx: 1, dy: 0, rot: 0 },
      { dx: 0, dy: 1, rot: 1 },
    ];
    for (const c of candidates) {
      const nk = key(x + c.dx, y + c.dy);
      const nz = draft.zones[nk];
      if (!nz || nz.kind !== zone.kind || nz.buildingId) continue;
      const assetId = widePool[hashInts(draft.seed, x, y, 21) % widePool.length];
      const b = createBuilding(draft, {
        kind: zone.kind,
        assetId,
        level: 1,
        x,
        y,
        w: c.dx === 1 ? 2 : 1,
        d: c.dy === 1 ? 2 : 1,
        rot: c.rot,
        occupancyRatio: zone.kind === "residential" ? 0.12 : 0,
      });
      claimZone(draft, x, y, b.id);
      claimZone(draft, x + c.dx, y + c.dy, b.id);
      emit(draft, "BUILDING_DEVELOPED", b.name);
      return b;
    }
  }

  const pool = VARIANTS[zone.kind].level1;
  const assetId = pool[hashInts(draft.seed, x, y, 13) % pool.length];
  const b = createBuilding(draft, {
    kind: zone.kind,
    assetId,
    level: 1,
    x,
    y,
    w: 1,
    d: 1,
    rot: 0,
    occupancyRatio: zone.kind === "residential" ? 0.12 : 0,
  });
  claimZone(draft, x, y, b.id);
  emit(draft, "BUILDING_DEVELOPED", b.name);
  return b;
}

function claimZone(draft: Draft, x: number, y: number, buildingId: string) {
  const k = key(x, y);
  const z = draft.zones[k];
  if (z) setZone(draft, k, { ...z, buildingId, progress: 1 });
}

// ---------------------------------------------------------------- services

export function createService(
  draft: Draft,
  kind: "power" | "fire" | "park" | "cityHall",
  x: number,
  y: number,
): Building | null {
  const footprints: Record<string, [number, number]> = {
    power: [1, 1],
    fire: [1, 1],
    park: [1, 1],
    cityHall: [2, 2],
  };
  const assetIds: Record<string, string> = {
    power: "industrial-factory-01",
    fire: "civic-hospital-01",
    park: "",
    cityHall: "civic-city-hall-01",
  };
  const [w, d] = footprints[kind];
  for (let ty = y; ty < y + d; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      if (!isBuildable(draft, tx, ty)) return null;
    }
  }
  return createBuilding(draft, {
    kind: kind === "cityHall" ? "civic" : kind,
    assetId: assetIds[kind],
    level: kind === "cityHall" ? 2 : 1,
    x,
    y,
    w,
    d,
    name:
      kind === "park"
        ? BUILDING_NAMES.park[hashInts(draft.seed, x, y) % BUILDING_NAMES.park.length]
        : undefined,
  });
}

// ---------------------------------------------------------------- simulation

export function powerUseOf(b: Building): number {
  if (b.kind === "residential") return BALANCE.residential[b.level as 1 | 2].powerUse;
  if (b.kind === "commercial") return BALANCE.commercial[b.level as 1 | 2].powerUse;
  if (b.kind === "industrial") return BALANCE.industrial.powerUse;
  if (b.kind === "civic") return 3;
  if (b.kind === "fire") return 3;
  return 0;
}

const POWER_PRIORITY: Record<BuildingKind, number> = {
  civic: 0,
  fire: 1,
  residential: 2,
  commercial: 3,
  industrial: 4,
  power: 5,
  park: 6,
};

export function tickSim(draft: Draft, dt: number) {
  draft.gameTime += dt;

  // --- Zone development ---
  const powerSurplus = draft.powerUsed <= draft.powerCap;
  for (const z of Object.values(draft.zones)) {
    if (z.buildingId) continue;
    const roadOk = hasRoadAccess(draft.roads, z.x, z.y, 1, 1);
    const demandOk =
      draft.demand[z.kind === "residential" ? "r" : z.kind === "commercial" ? "c" : "i"] > 15;
    if (roadOk && powerSurplus && demandOk) {
      const need = BALANCE.developSeconds[z.kind];
      const progress = Math.min(1, z.progress + dt / need);
      if (progress >= 1) {
        developZoneAt(draft, z.x, z.y);
      } else if (progress !== z.progress) {
        setZone(draft, key(z.x, z.y), { ...z, progress });
      }
    } else if (z.progress > 0) {
      setZone(draft, key(z.x, z.y), { ...z, progress: Math.max(0, z.progress - dt * 0.1) });
    }
  }

  // --- Building aging + residential growth ---
  const rDemandFactor = Math.min(1.4, Math.max(0.15, draft.demand.r / 55));
  for (const b of Object.values(draft.buildings)) {
    let nb: Building | null = null;
    if (b.age < 100) nb = { ...(nb ?? b), age: Math.min(100, b.age + dt) };
    if (b.kind === "residential" && b.occupancy < b.capacity - 0.01 && b.powered && b.roadAccess) {
      const growth = (b.capacity - b.occupancy) * dt * 0.02 * rDemandFactor;
      const occ = Math.min(b.capacity, b.occupancy + growth);
      nb = { ...(nb ?? b), occupancy: occ };
    }
    if (nb) setBuilding(draft, b.id, nb);
  }

  // --- Economy ---
  draft.econAccum += dt;
  while (draft.econAccum >= ECONOMY_TICK_SECONDS) {
    draft.econAccum -= ECONOMY_TICK_SECONDS;
    economyTick(draft);
  }
}

/** Run a single economy settle (used once when founding the city). */
export function settleEconomy(draft: Draft) {
  economyTick(draft);
}

function economyTick(draft: Draft) {
  const B = BALANCE;
  const buildings = Object.values(draft.buildings);

  // ---------- power ----------
  const plants = buildings.filter((b) => b.kind === "power");
  draft.powerCap = Math.round(
    plants.length * B.powerPlantCapacity * draft.incidentMods.powerCapFactor,
  );
  const sorted = [...buildings].sort(
    (a, b2) =>
      POWER_PRIORITY[a.kind] - POWER_PRIORITY[b2.kind] || a.placedAt - b2.placedAt,
  );
  let budget = draft.powerCap;
  let used = 0;
  const hadUnpowered = buildings.some((b) => !b.powered && powerUseOf(b) > 0);
  for (const b of sorted) {
    const use = powerUseOf(b);
    if (use === 0) {
      if (!b.powered) setBuilding(draft, b.id, { ...draft.buildings[b.id], powered: true });
      continue;
    }
    const on = use <= budget;
    if (on) {
      budget -= use;
      used += use;
    }
    if (on !== b.powered) setBuilding(draft, b.id, { ...draft.buildings[b.id], powered: on });
  }
  draft.powerUsed = used;
  const hasUnpowered = Object.values(draft.buildings).some(
    (b) => !b.powered && powerUseOf(b) > 0,
  );
  if (hasUnpowered && !hadUnpowered) {
    emit(draft, "POWER_SHORTAGE", "Power shortage");
    toast(draft, "warn", "Power shortage — build another Power Plant");
  } else if (!hasUnpowered && hadUnpowered) {
    emit(draft, "POWER_RESTORED");
    toast(draft, "success", "Power supply restored");
  }

  // ---------- jobs ----------
  const pop = Math.round(
    Object.values(draft.buildings)
      .filter((b) => b.kind === "residential")
      .reduce((s, b) => s + b.occupancy, 0),
  );
  const workers = Math.floor(pop * B.workerShare);
  const jobBuildings = Object.values(draft.buildings).filter((b) => b.jobs > 0);
  const jobsTotal = jobBuildings.reduce((s, b) => s + b.jobs, 0);
  let remaining = workers;
  const fills = new Map<string, number>();
  for (const b of jobBuildings) {
    const eff = (b.powered && b.roadAccess ? 1 : 0.4) * b.outputMultiplier;
    const want = Math.min(b.jobs, Math.round(b.jobs * eff));
    const fill = Math.min(want, remaining);
    fills.set(b.id, fill);
    remaining -= fill;
  }
  for (const b of jobBuildings) {
    const f = fills.get(b.id)!;
    if (f !== b.jobsFilled) {
      setBuilding(draft, b.id, { ...draft.buildings[b.id], jobsFilled: f });
    }
  }
  const unemployment = workers > 0 ? Math.max(0, workers - jobsTotal) / workers : 0;

  // ---------- money ----------
  let income = 0;
  let expenses = 0;
  let incidentLoss = 0;
  const incMods = draft.incidentMods;
  for (const b of Object.values(draft.buildings)) {
    const ratio =
      b.kind === "residential"
        ? b.capacity > 0
          ? b.occupancy / b.capacity
          : 0
        : b.jobs > 0
          ? b.jobsFilled / b.jobs
          : 0;
    const wide = b.w * b.d > 1;
    const wideMult = b.kind === "industrial" ? 1.7 : 1.8;
    const base =
      b.kind === "residential"
        ? B.residential[b.level as 1 | 2].tax * (wide ? wideMult : 1)
        : b.kind === "commercial"
          ? B.commercial[b.level as 1 | 2].tax * (wide ? wideMult : 1)
          : b.kind === "industrial"
            ? B.industrial.tax * (wide ? wideMult : 1)
            : 0;
    const powerFactor = b.powered ? 1 : 0.25;
    const roadFactor = b.roadAccess ? 1 : 0.5;
    const incidentFactor =
      (b.kind === "commercial" || b.kind === "industrial" ? incMods.incomeFactor : 1) *
      b.outputMultiplier;
    const gross = base * ratio * powerFactor * roadFactor;
    income += gross * incidentFactor;
    // real measured loss attributed to the incident
    if (incidentFactor < 1) incidentLoss += gross * (1 - incidentFactor);

    if (b.kind === "park") expenses += B.upkeep.park;
    else if (b.kind === "fire") expenses += B.upkeep.fire;
    else if (b.kind === "power") expenses += B.upkeep.power;
    else if (b.kind === "civic") expenses += B.upkeep.civic;
  }
  expenses += Object.keys(draft.roads).length * B.upkeep.road;
  draft.funds += income - expenses;
  draft.cashflow = { income, expenses };
  draft.incidentLossAcc += incidentLoss;

  // ---------- demand ----------
  const housingCap = Object.values(draft.buildings)
    .filter((b) => b.kind === "residential")
    .reduce((s, b) => s + b.capacity, 0);
  const vacancyRate = housingCap > 0 ? (housingCap - pop) / housingCap : 0;
  const unfilledJobs = Math.max(0, jobsTotal - workers);
  const comJobs = jobBuildings.filter((b) => b.kind === "commercial").reduce((s, b) => s + b.jobs, 0);
  const indJobs = jobBuildings.filter((b) => b.kind === "industrial").reduce((s, b) => s + b.jobs, 0);

  const rTarget = clamp(
    42 + unfilledJobs * 0.7 - vacancyRate * 40 + (draft.happiness - 62) * 0.6,
    0,
    100,
  );
  const cTarget = clamp(
    28 + pop * 0.18 - comJobs * 0.7 + unfilledJobs * 0.15,
    0,
    100,
  );
  const iTarget = clamp(
    34 + (workers - jobsTotal) * 0.35 + pop * 0.08 - indJobs * 0.22,
    0,
    100,
  );
  draft.demand = {
    r: lerp(draft.demand.r, rTarget, 0.3),
    c: lerp(draft.demand.c, cTarget, 0.3),
    i: lerp(draft.demand.i, iTarget, 0.3),
  };

  // ---------- happiness ----------
  const res = Object.values(draft.buildings).filter((b) => b.kind === "residential");
  const parks = Object.values(draft.buildings).filter((b) => b.kind === "park");
  const stations = Object.values(draft.buildings).filter((b) => b.kind === "fire");
  const industries = Object.values(draft.buildings).filter((b) => b.kind === "industrial");
  let parkCovered = 0;
  let fireCovered = 0;
  let indAdjacent = 0;
  for (const h of res) {
    const hx = h.x + h.w / 2;
    const hy = h.y + h.d / 2;
    if (parks.some((p) => dist(hx, hy, p.x + p.w / 2, p.y + p.d / 2) <= 3.5)) parkCovered++;
    if (stations.some((p) => dist(hx, hy, p.x + p.w / 2, p.y + p.d / 2) <= 6.5)) fireCovered++;
    if (industries.some((p) => dist(hx, hy, p.x + p.w / 2, p.y + p.d / 2) <= 2.6)) indAdjacent++;
  }
  const n = Math.max(1, res.length);
  const unpoweredShare =
    Object.values(draft.buildings).filter((b) => !b.powered && powerUseOf(b) > 0).length /
    Math.max(1, Object.values(draft.buildings).length);
  let target =
    B.happiness.base +
    (unpoweredShare > 0 ? -B.happiness.blackoutPenalty * Math.min(1, unpoweredShare * 4) : B.happiness.powerBonus) +
    B.happiness.parkBonus * (parkCovered / n) +
    B.happiness.fireCoverageBonus * (fireCovered / n) -
    B.happiness.industrialPenalty * (indAdjacent / n) -
    B.happiness.unemploymentPenalty * unemployment +
    (draft.funds < 0 ? -B.happiness.bankruptPenalty : 2) -
    draft.incidentMods.happinessPenalty;
  target = clamp(target, B.happiness.min, B.happiness.max);
  draft.happiness = lerp(draft.happiness, target, 0.25);

  // ---------- upgrades ----------
  for (const b of Object.values(draft.buildings)) {
    if (b.level !== 1) continue;
    if (b.kind !== "residential" && b.kind !== "commercial") continue;
    if (b.disasterStatus !== "normal") continue;
    if (b.age < B.upgrade.minAgeSeconds) continue;
    if (!b.powered || !b.roadAccess) continue;
    if (draft.happiness < B.upgrade.minHappiness) continue;
    const demand = b.kind === "residential" ? draft.demand.r : draft.demand.c;
    if (demand < B.upgrade.minDemand) continue;
    const usage = b.kind === "residential" ? b.occupancy / Math.max(1, b.capacity) : b.jobsFilled / Math.max(1, b.jobs);
    if (usage < B.upgrade.minOccupancy) continue;
    const pool = VARIANTS[b.kind].level2;
    if (pool.length === 0) continue;
    const assetId = pool[hashInts(draft.seed, b.x, b.y, 31) % pool.length];
    setBuilding(draft, b.id, {
      ...b,
      level: 2,
      assetId,
      capacity:
        b.kind === "residential"
          ? Math.round(B.residential[2].capacity * (b.w * b.d > 1 ? 1.8 : 1))
          : b.capacity,
      jobs:
        b.kind === "commercial"
          ? Math.round(B.commercial[2].jobs * (b.w * b.d > 1 ? 1.8 : 1))
          : b.jobs,
      animKey: b.animKey + 1,
    });
    emit(draft, "BUILDING_UPGRADED", b.name);
  }

  // ---------- population events ----------
  if (pop !== draft.population) {
    draft.population = pop;
    emit(draft, "POPULATION_CHANGED");
  }
  emit(draft, "ECONOMY_TICK");
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}
function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
function dist(x0: number, y0: number, x1: number, y1: number) {
  return Math.hypot(x0 - x1, y0 - y1);
}

/** Sanity helper for the asset layer (referenced by UI). */
export function footprintOf(assetId: string): [number, number] {
  return ASSETS[assetId]?.footprint ?? asset(assetId).footprint;
}
