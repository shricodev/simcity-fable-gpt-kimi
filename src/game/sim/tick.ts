import {
  CAPACITY,
  CIVIC_POWER,
  DEMAND,
  GROWTH,
  HAPPINESS,
  POWER_PLANT_CAPACITY,
  POWER_PRIORITY,
  POWER_USE,
  TAX,
  UPKEEP,
  WORKFORCE_FRACTION,
  type CivicKind,
  type ZoneKind,
} from "../config/balance";
import type {
  Building,
  CityIncident,
  CityStats,
  Demand,
  Economy,
  HappinessReason,
} from "../state/types";
import type { RoadMap } from "./roadGraph";
import { FIRE, RAIN } from "../config/disasters";

export function isZone(kind: Building["kind"]): kind is ZoneKind {
  return kind === "residential" || kind === "commercial" || kind === "industrial";
}

export function buildingPower(b: Building): number {
  if (b.status === "zoned") return 0;
  // A burning or closed building is off the grid entirely.
  if (b.status === "burning" || b.status === "closed") return 0;
  const base = isZone(b.kind)
    ? POWER_USE[b.kind][b.level - 1]
    : (CIVIC_POWER[b.kind as CivicKind] ?? 0);
  // A damaged building running at reduced output also draws less.
  return b.status === "damaged" ? Math.round(base * b.outputMultiplier) : base;
}

/** Chebyshev distance between two building footprint centres, in tiles. */
function tileDistance(a: Building, b: Building): number {
  const ax = a.origin.x + (a.footprint[0] - 1) / 2;
  const az = a.origin.z + (a.footprint[1] - 1) / 2;
  const bx = b.origin.x + (b.footprint[0] - 1) / 2;
  const bz = b.origin.z + (b.footprint[1] - 1) / 2;
  return Math.max(Math.abs(ax - bx), Math.abs(az - bz));
}

export type PowerResult = {
  capacity: number;
  usage: number;
  shortage: boolean;
  unpowered: number;
};

/**
 * Citywide capacity, no grid to wire. When demand exceeds supply the lowest-priority
 * buildings go dark first, so the player can see which districts to fix.
 */
export function applyPower(
  buildings: Map<string, Building>,
  /** Fraction of generating capacity knocked out by an active incident. */
  capacityPenalty = 0,
): PowerResult {
  let capacity = 0;
  const consumers: Building[] = [];

  for (const b of buildings.values()) {
    if (b.kind === "power" && b.status !== "zoned" && b.integrity > 0) {
      // Damage scales output rather than switching it off outright.
      capacity += POWER_PLANT_CAPACITY * b.integrity;
    }
    if (b.status === "zoned" || b.status === "burning" || b.status === "closed") {
      b.powered = false;
      continue;
    }
    consumers.push(b);
  }

  const rank = (kind: Building["kind"]) => {
    const i = POWER_PRIORITY.indexOf(kind);
    return i === -1 ? POWER_PRIORITY.length : i;
  };
  consumers.sort((a, b) => rank(a.kind) - rank(b.kind));

  capacity = Math.round(capacity * (1 - capacityPenalty));

  let usage = 0;
  let unpowered = 0;
  for (const b of consumers) {
    const draw = buildingPower(b);
    if (usage + draw <= capacity) {
      usage += draw;
      b.powered = true;
      if (b.status === "unpowered") b.status = "operational";
    } else {
      b.powered = false;
      unpowered++;
      if (b.status === "operational") b.status = "unpowered";
    }
  }

  return { capacity, usage, shortage: unpowered > 0, unpowered };
}

export function computeStats(
  buildings: Map<string, Building>,
  roads: RoadMap,
  power: PowerResult,
  happiness: number,
): CityStats {
  let population = 0;
  let housing = 0;
  let jobs = 0;
  let jobsFilled = 0;
  let parks = 0;
  let built = 0;

  for (const b of buildings.values()) {
    if (b.kind === "park") parks++;
    if (b.status === "zoned") continue;
    built++;
    const offline = b.status === "burning" || b.status === "closed";
    if (b.kind === "residential") {
      // Displaced residents are not counted while the building is uninhabitable.
      population += offline ? 0 : b.occupancy;
      housing += offline ? 0 : Math.round(b.capacity * b.outputMultiplier);
    } else if (b.kind === "commercial" || b.kind === "industrial") {
      jobs += offline ? 0 : Math.round(b.capacity * b.outputMultiplier);
      jobsFilled += offline ? 0 : b.occupancy;
    }
  }

  const workforce = Math.round(population * WORKFORCE_FRACTION);
  const unemployment =
    workforce <= 0 ? 0 : Math.max(0, (workforce - jobsFilled) / workforce);

  return {
    population: Math.round(population),
    housing,
    jobs,
    jobsFilled: Math.round(jobsFilled),
    workforce,
    unemployment,
    happiness,
    powerCapacity: power.capacity,
    powerUsage: power.usage,
    buildings: built,
    roads: roads.size,
    parks,
  };
}

/**
 * Occupancy eases toward what the city can actually support, so population never
 * jumps to maximum the moment a building appears.
 */
export function growOccupancy(
  buildings: Map<string, Building>,
  stats: CityStats,
  demand: Demand,
) {
  const jobsAvailable = Math.max(0, stats.jobs - stats.jobsFilled);
  const workersAvailable = Math.max(0, stats.workforce - stats.jobsFilled);

  for (const b of buildings.values()) {
    if (b.status === "zoned" || !isZone(b.kind)) continue;
    b.ageTicks++;

    if (b.status === "burning" || b.status === "closed" || b.temporarilyUninhabitable) {
      // Occupants have left; they come back once the building reopens.
      b.occupancy = Math.max(0, b.occupancy - b.capacity * 0.35);
      continue;
    }

    if (!b.powered || !b.roadAccess) {
      // Dark or cut off: people and businesses drift away, but never to zero.
      const floor = b.capacity * GROWTH.minOccupancyFraction;
      b.occupancy = Math.max(floor, b.occupancy - b.capacity * 0.05);
      continue;
    }

    let target = b.capacity;
    if (b.kind === "residential") {
      // Homes fill faster when there is work and the city is pleasant.
      const appeal =
        0.45 +
        0.3 * Math.min(1, jobsAvailable / Math.max(1, b.capacity * 2)) +
        0.25 * (stats.happiness / 100);
      target = b.capacity * Math.min(1, appeal + demand.residential * 0.3);
    } else {
      // Jobs fill only if there are people to fill them.
      const supply = Math.min(1, workersAvailable / Math.max(1, b.capacity));
      target = b.capacity * Math.min(1, 0.35 + supply * 0.65);
    }

    target = Math.min(target, b.capacity * b.outputMultiplier);
    b.occupancy += (target - b.occupancy) * GROWTH.occupancyRate;
    if (Math.abs(b.occupancy - target) < 0.05) b.occupancy = target;
    b.occupancy = Math.max(0, Math.min(b.capacity, b.occupancy));
  }
}

export type DevelopResult = {
  developed: Building[];
  upgraded: Building[];
};

export function developAndUpgrade(
  buildings: Map<string, Building>,
  demand: Demand,
  happiness: number,
  now: number,
  modelFor: (kind: ZoneKind, level: 1 | 2, seed: number) => string,
): DevelopResult {
  const developed: Building[] = [];
  const upgraded: Building[] = [];

  for (const b of buildings.values()) {
    if (!isZone(b.kind)) continue;
    // Nothing develops or upgrades while it is caught up in an incident.
    if (b.status === "burning" || b.status === "closed" || b.status === "damaged") continue;
    const d = demand[b.kind];

    if (b.status === "zoned") {
      if (!b.roadAccess || !b.powered || d < 0.08) continue;
      b.developTicks -= 1;
      if (b.developTicks > 0) continue;
      b.status = "operational";
      b.level = 1;
      b.capacity = CAPACITY[b.kind][0];
      b.occupancy = Math.max(1, Math.round(b.capacity * 0.2));
      b.assetId = modelFor(b.kind, 1, b.variantSeed);
      b.ageTicks = 0;
      b.builtAt = now;
      developed.push(b);
      continue;
    }

    if (
      b.level === 1 &&
      b.status === "operational" &&
      b.roadAccess &&
      b.powered &&
      b.ageTicks >= GROWTH.upgradeMinAgeTicks &&
      b.capacity > 0 &&
      b.occupancy / b.capacity >= GROWTH.upgradeMinOccupancy &&
      happiness >= GROWTH.upgradeMinHappiness &&
      d >= GROWTH.upgradeMinDemand &&
      b.footprint[0] === 1 &&
      b.footprint[1] === 1
    ) {
      const before = b.occupancy;
      b.level = 2;
      b.capacity = CAPACITY[b.kind][1];
      b.occupancy = before;
      b.assetId = modelFor(b.kind, 2, b.variantSeed);
      b.ageTicks = 0;
      b.builtAt = now;
      upgraded.push(b);
    }
  }

  return { developed, upgraded };
}

export function runEconomy(
  buildings: Map<string, Building>,
  roads: RoadMap,
  economy: Economy,
): Economy {
  const incomeByKind: Record<ZoneKind, number> = {
    residential: 0,
    commercial: 0,
    industrial: 0,
  };
  const expensesByKind: Record<CivicKind | "road", number> = {
    road: roads.size * UPKEEP.road,
    park: 0,
    power: 0,
    fire: 0,
    civic: 0,
  };

  for (const b of buildings.values()) {
    if (b.status === "zoned") continue;
    if (isZone(b.kind)) {
      if (b.powered && b.roadAccess && b.status !== "burning" && b.status !== "closed") {
        incomeByKind[b.kind] += b.occupancy * TAX[b.kind] * b.outputMultiplier;
      }
    } else {
      expensesByKind[b.kind as CivicKind] += UPKEEP[b.kind];
    }
  }

  const income =
    incomeByKind.residential + incomeByKind.commercial + incomeByKind.industrial;
  const expenses =
    expensesByKind.road +
    expensesByKind.park +
    expensesByKind.power +
    expensesByKind.fire +
    expensesByKind.civic;

  return {
    funds: economy.funds + income - expenses,
    lastIncome: income,
    lastExpenses: expenses,
    net: income - expenses,
    incomeByKind,
    expensesByKind,
  };
}

export function computeDemand(
  stats: CityStats,
  current: Demand,
  buildings: Map<string, Building>,
): Demand {
  let zonedR = 0;
  let zonedC = 0;
  let zonedI = 0;
  for (const b of buildings.values()) {
    if (b.status !== "zoned") continue;
    if (b.kind === "residential") zonedR++;
    else if (b.kind === "commercial") zonedC++;
    else if (b.kind === "industrial") zonedI++;
  }

  const pop = Math.max(1, stats.population);
  const housingHeadroom = (stats.housing - stats.population) / Math.max(1, stats.housing);
  const jobHeadroom = (stats.jobs - stats.jobsFilled) / Math.max(1, stats.jobs);

  // Homes are wanted when there is work going spare and the city is liveable.
  const targetR =
    0.28 +
    0.5 * Math.min(1, Math.max(0, stats.jobs - stats.workforce) / Math.max(20, pop * 0.4)) +
    0.28 * (stats.happiness / 100) -
    0.55 * Math.max(0, housingHeadroom) -
    0.05 * zonedR;

  // Shops follow people, and cool off when retail jobs already sit empty.
  const targetC =
    0.2 +
    0.55 * Math.min(1, pop / Math.max(60, stats.jobs * 3 + 60)) -
    0.5 * Math.max(0, jobHeadroom - 0.15) -
    0.05 * zonedC;

  // Industry follows the workforce and cools when jobs go unfilled.
  const targetI =
    0.16 +
    0.6 * Math.min(1, stats.workforce / Math.max(40, stats.jobs + 40)) -
    0.45 * Math.max(0, jobHeadroom - 0.2) -
    0.05 * zonedI;

  const ease = (from: number, to: number) =>
    Math.max(
      DEMAND.min,
      Math.min(DEMAND.max, from + (Math.max(0, Math.min(1, to)) - from) * DEMAND.ease),
    );

  return {
    residential: ease(current.residential, targetR),
    commercial: ease(current.commercial, targetC),
    industrial: ease(current.industrial, targetI),
  };
}

export type HappinessResult = {
  value: number;
  reasons: HappinessReason[];
};

export function computeHappiness(
  buildings: Map<string, Building>,
  stats: CityStats,
  power: PowerResult,
  funds: number,
  current: number,
  /** Active incident, so the disruption shows up as a real happiness reason. */
  incident?: CityIncident | null,
): HappinessResult {
  const homes: Building[] = [];
  const parks: Building[] = [];
  const industry: Building[] = [];

  for (const b of buildings.values()) {
    if (b.status === "zoned") continue;
    if (b.kind === "residential") homes.push(b);
    else if (b.kind === "park") parks.push(b);
    else if (b.kind === "industrial") industry.push(b);
  }

  const reasons: HappinessReason[] = [];
  let value = HAPPINESS.base;

  // Parks, averaged across homes so a single park in a big city is not decisive.
  if (homes.length > 0 && parks.length > 0) {
    let covered = 0;
    for (const home of homes) {
      const near = parks.filter(
        (p) => tileDistance(home, p) <= HAPPINESS.parkRadius,
      ).length;
      if (near > 0) covered += Math.min(1, near / 2);
    }
    const bonus = Math.min(
      HAPPINESS.parkBonusMax,
      (covered / homes.length) * HAPPINESS.parkBonusPer * 2,
    );
    if (bonus > 0.5) {
      value += bonus;
      reasons.push({ text: "Residents enjoy nearby parks", delta: bonus });
    }
  }

  // Industry next to housing.
  if (homes.length > 0 && industry.length > 0) {
    let affected = 0;
    for (const home of homes) {
      const near = industry.filter(
        (i) => tileDistance(home, i) <= HAPPINESS.industrialRadius,
      ).length;
      if (near > 0) affected += Math.min(1, near / 2);
    }
    const penalty = Math.min(
      HAPPINESS.industrialPenaltyMax,
      (affected / homes.length) * HAPPINESS.industrialPenaltyPer * 2,
    );
    if (penalty > 0.5) {
      value -= penalty;
      reasons.push({
        text: "Industrial activity is affecting nearby homes",
        delta: -penalty,
      });
    }
  }

  // Power.
  if (power.shortage) {
    const severity = Math.min(1, power.unpowered / Math.max(1, stats.buildings));
    const penalty = HAPPINESS.powerShortagePenalty * (0.4 + severity * 0.6);
    value -= penalty;
    reasons.push({ text: "Power shortages are reducing happiness", delta: -penalty });
  } else if (stats.powerCapacity > 0) {
    value += 2;
  }

  // Jobs.
  if (stats.workforce > 0) {
    if (stats.unemployment > 0.08) {
      const penalty = HAPPINESS.unemploymentPenaltyScale * stats.unemployment;
      value -= penalty;
      reasons.push({ text: "Unemployment is rising", delta: -penalty });
    } else if (stats.jobs > stats.workforce) {
      const bonus = Math.min(
        HAPPINESS.jobSurplusBonusMax,
        ((stats.jobs - stats.workforce) / Math.max(1, stats.workforce)) * 10,
      );
      value += bonus;
      reasons.push({ text: "New jobs are improving confidence", delta: bonus });
    }
  }

  // Road access.
  // Parks are green space, not premises — they do not need road frontage.
  const cutOff = [...buildings.values()].filter(
    (b) => b.status !== "zoned" && !b.roadAccess && b.kind !== "park",
  ).length;
  if (cutOff > 0) {
    const penalty = Math.min(
      HAPPINESS.noRoadPenaltyMax,
      cutOff * HAPPINESS.noRoadPenaltyPer,
    );
    value -= penalty;
    reasons.push({ text: "Some buildings have no road access", delta: -penalty });
  }

  // Solvency.
  if (funds < HAPPINESS.brokeThreshold) {
    value -= HAPPINESS.brokePenalty;
    reasons.push({ text: "The city treasury is nearly empty", delta: -HAPPINESS.brokePenalty });
  }

  // An active disaster is the loudest thing happening to the city; it has to be
  // big enough to survive the top-3 reason cut.
  if (incident && incident.status !== "resolved") {
    const scale = incident.type === "rain" ? RAIN.happinessPenalty : FIRE.happinessPenalty;
    const penalty = scale * Math.max(0.35, incident.intensity);
    value -= penalty;
    reasons.push({
      text:
        incident.type === "rain"
          ? "Flooding and storm disruption are upsetting residents"
          : "A building fire is alarming the neighbourhood",
      delta: -penalty,
    });
  }

  const clamped = Math.max(HAPPINESS.min, Math.min(HAPPINESS.max, value));
  const eased = current + (clamped - current) * HAPPINESS.ease;

  reasons.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return { value: eased, reasons: reasons.slice(0, 3) };
}
