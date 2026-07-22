import { BALANCE } from "@/config/balance";
import { maintenanceOf, powerUseOf, taxOf } from "@/lib/buildings";
import { gameEvents } from "@/lib/events";
import { idx } from "@/lib/grid";
import { hasRoadAccess, roadDistanceField } from "@/lib/roadGraph";
import { useGameStore } from "@/store/gameStore";
import type { Building, HappinessFactor } from "@/types/game";

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

let hadShortage = false;
let hadLowFunds = false;

/** One economy tick: power -> population/jobs -> cashflow -> demand -> happiness. */
export function runEconomyTick() {
  const s = useGameStore.getState();
  const list = Object.values(s.buildings);
  const buildings: Record<string, Building> = {};

  // --- Power allocation (civic first, then oldest first) ---
  const plantCount = list.filter((b) => b.kind === "power").length;
  const capacity = plantCount * BALANCE.powerPlantCapacity;
  const priority = [...list].sort((a, b) => {
    const pa = a.kind === "power" || a.kind === "fire" || a.kind === "civic" ? 0 : 1;
    const pb = b.kind === "power" || b.kind === "fire" || b.kind === "civic" ? 0 : 1;
    return pa - pb || a.builtAt - b.builtAt;
  });
  let usage = 0;
  let demandedPower = 0;
  const dist = roadDistanceField(s.tiles);
  for (const b of priority) {
    const use = powerUseOf(b.kind, b.level);
    demandedPower += use;
    const powered = usage + use <= capacity;
    if (powered) usage += use;
    buildings[b.id] = {
      ...b,
      powered,
      hasRoadAccess: hasRoadAccess(dist, b.x, b.z, b.w, b.d, BALANCE.roadAccessRadius),
    };
  }
  const shortage = demandedPower > capacity;
  if (shortage && !hadShortage) {
    s.pushAlert("warn", "Power shortage! Build another power plant.");
    gameEvents.emit("POWER_SHORTAGE", { deficit: demandedPower - capacity });
  }
  hadShortage = shortage;

  // --- Occupancy drift, population, jobs ---
  const all = Object.values(buildings);
  const res = all.filter((b) => b.kind === "residential");
  const work = all.filter((b) => b.kind === "commercial" || b.kind === "industrial");
  const drift = BALANCE.occupancyDrift;

  for (const b of res) {
    const target =
      b.powered && b.hasRoadAccess
        ? b.capacity * clamp01(0.5 + s.demand.r * 0.55)
        : b.occupancy * 0.55;
    b.occupancy = Math.min(b.capacity, b.occupancy + (target - b.occupancy) * drift);
  }
  const population = Math.round(res.reduce((a, b) => a + b.occupancy, 0));
  const workforce = population * BALANCE.employmentRate;
  const jobCapacity = work.reduce((a, b) => a + b.capacity, 0);
  const fillRatio = jobCapacity > 0 ? clamp01(workforce / jobCapacity) : 0;
  for (const b of work) {
    const target = b.powered && b.hasRoadAccess ? b.capacity * fillRatio : b.occupancy * 0.5;
    b.occupancy = Math.min(b.capacity, b.occupancy + (target - b.occupancy) * drift);
  }
  const jobs = Math.round(work.reduce((a, b) => a + b.occupancy, 0));

  // --- Cashflow ---
  let income = 0;
  let expenses = 0;
  for (const b of all) {
    if (b.powered && b.capacity > 0) income += taxOf(b.kind, b.level) * (b.occupancy / b.capacity);
    expenses += maintenanceOf(b.kind);
  }
  const roadTiles = s.tiles.reduce((a, t) => a + (t.kind === "road" ? 1 : 0), 0);
  expenses += roadTiles * BALANCE.maintenance.road;
  income = Math.round(income);
  expenses = Math.round(expenses);
  const netIncome = income - expenses;
  const cash = s.cash + netIncome;

  if (cash < 1500 && !hadLowFunds) s.pushAlert("warn", "City funds are running low.");
  hadLowFunds = cash < 1500;

  // --- Demand ---
  const comCap = all.filter((b) => b.kind === "commercial").reduce((a, b) => a + b.capacity, 0);
  const indCap = all.filter((b) => b.kind === "industrial").reduce((a, b) => a + b.capacity, 0);
  const jobOpenings = Math.max(0, jobCapacity - workforce);
  const demand = {
    r: clamp01(0.3 + (jobOpenings / Math.max(workforce, 40)) * 0.28 + (s.happiness - 55) / 180 - (shortage ? 0.25 : 0)),
    c: clamp01(population / Math.max(comCap, 1) / 2.4 + (s.happiness - 55) / 250 - (shortage ? 0.2 : 0)),
    i: clamp01(workforce / (indCap + 60) / 1.6 - (shortage ? 0.2 : 0)),
  };

  // --- Happiness ---
  const factors: HappinessFactor[] = [];
  let target: number = BALANCE.happiness.base;

  const parks = all.filter((b) => b.kind === "park");
  if (res.length && parks.length) {
    const near = res.filter((r) =>
      parks.some((p) => Math.abs(p.x - r.x) + Math.abs(p.z - r.z) <= BALANCE.happiness.parkRadius),
    ).length;
    const bonus = (near / res.length) * BALANCE.happiness.parkBonusMax;
    if (bonus >= 1) factors.push({ label: "Residents enjoy nearby parks", delta: Math.round(bonus) });
    target += bonus;
  }

  const industrial = all.filter((b) => b.kind === "industrial");
  if (res.length && industrial.length) {
    const near = res.filter((r) =>
      industrial.some((i) => Math.abs(i.x - r.x) + Math.abs(i.z - r.z) <= BALANCE.happiness.industryRadius),
    ).length;
    const penalty = (near / res.length) * BALANCE.happiness.industryPenaltyMax;
    if (penalty >= 1) factors.push({ label: "Industry is affecting nearby homes", delta: -Math.round(penalty) });
    target -= penalty;
  }

  if (workforce > 0) {
    const employment = clamp01(jobs / workforce);
    const delta = (employment - 0.65) * 20;
    factors.push({
      label: delta >= 0 ? "New jobs are boosting confidence" : "Unemployment is rising",
      delta: Math.round(delta),
    });
    target += delta;
  }

  if (shortage) {
    factors.push({ label: "Power shortages are hurting the city", delta: -BALANCE.happiness.powerShortagePenalty });
    target -= BALANCE.happiness.powerShortagePenalty;
  } else if (plantCount > 0) {
    factors.push({ label: "Reliable power keeps the lights on", delta: 3 });
    target += 3;
  }

  if (cash < 1000) {
    factors.push({ label: "Low city funds worry residents", delta: -BALANCE.happiness.lowFundsPenalty });
    target -= BALANCE.happiness.lowFundsPenalty;
  }
  if (netIncome > 0) {
    factors.push({ label: "A healthy economy lifts spirits", delta: 2 });
    target += 2;
  }

  target = Math.max(5, Math.min(98, target));
  const happiness = s.happiness + (target - s.happiness) * BALANCE.happiness.lerp;

  const stats = {
    population,
    jobs,
    jobCapacity,
    happiness,
    happinessFactors: factors,
    demand,
    power: { capacity, usage: demandedPower },
    income,
    expenses,
    netIncome,
  };

  useGameStore.setState({ buildings, cash, ...stats });
  gameEvents.emit("ECONOMY_TICK", { stats, cash });
  gameEvents.emit("POPULATION_CHANGED", { population });
}

/** Distance field is also needed by the development system. */
export function currentRoadDistanceField() {
  return roadDistanceField(useGameStore.getState().tiles);
}

export function tileHasAccess(dist: Uint8Array, x: number, z: number) {
  return dist[idx(x, z)] <= BALANCE.roadAccessRadius;
}
