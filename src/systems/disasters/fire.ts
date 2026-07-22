import { BALANCE } from "@/config/balance";
import { DISASTER } from "@/config/disasters";
import { TILE } from "@/config/constants";
import { getAsset } from "@/data/catalog";
import { KIND_LABEL } from "@/lib/buildings";
import { tileCenter } from "@/lib/grid";
import { simClock } from "@/systems/dayClock";
import {
  beginReturn,
  dispatchEmergency,
  nearestRoadTile,
  resetEmergency,
  tickEmergency,
} from "@/systems/disasters/emergencyVehicle";
import { disasterModifiers, fireFx, type FireSite } from "@/systems/disasters/fx";
import {
  addEvent,
  chargeCost,
  createIncident,
  drainLoss,
  engine,
  setRoadsBlocked,
  setStatus,
  syncUI,
  trackHappiness,
  updateBuilding,
  updateBuildings,
  updateSeverity,
} from "@/systems/disasters/state";
import { useGameStore } from "@/store/gameStore";
import type { Building } from "@/types/game";

const F = DISASTER.fire;

type FirePhase = "detected" | "burning" | "assessment" | "recovery";

let phase: FirePhase = "detected";
let phaseT = 0;
let burnT = 0;
let primaryId = "";
let burningIds: string[] = [];
const damage = new Map<string, number>();
let blockedIdx = -1;
let spreadDone = false;
let suppressing = false;
let dispatchFailed = false;
let dispatchedAtSim = 0;
let inCoverage = false;
let contained = false;
let metricsAcc = 0;
let dmgAcc = 0;

const ELIGIBLE = new Set(["residential", "commercial", "industrial", "civic"]);

export function isFireEligible(b: Building | undefined): b is Building {
  return !!b && ELIGIBLE.has(b.kind) && b.status === "ok";
}

/** The building a Start Fire press would target right now. */
export function fireTargetPreview(): Building | null {
  const s = useGameStore.getState();
  const sel = s.selectedId ? s.buildings[s.selectedId] : undefined;
  if (isFireEligible(sel)) return sel;
  const eligible = Object.values(s.buildings).filter(isFireEligible);
  if (!eligible.length) return null;
  eligible.sort((a, b) => b.occupancy - a.occupancy || a.id.localeCompare(b.id));
  return eligible[0];
}

export function buildingDisplayName(b: Building): string {
  return b.kind === "fire"
    ? "Fire Station No. 1"
    : b.kind === "power"
      ? "Coal Power Plant"
      : (getAsset(b.assetId)?.name ?? KIND_LABEL[b.kind]);
}

function flameAnchor(b: Building): [number, number, number] {
  const [ox, oz] = tileCenter(b.x, b.z);
  const wx = ox + ((b.w - 1) * TILE) / 2;
  const wz = oz + ((b.d - 1) * TILE) / 2;
  let y = 0.9;
  if (b.kind === "commercial" && b.level >= 2) y = 2.4;
  else if (b.kind === "civic") y = 2.0;
  else if (b.kind === "industrial") y = 1.1;
  else if (b.level >= 2) y = 1.3;
  return [wx, y, wz];
}

function ignite(b: Building) {
  const i = engine.incident!;
  burningIds.push(b.id);
  damage.set(b.id, 0.02);
  i.affectedBuildingIds.push(b.id);
  i.peakAffectedBuildings = Math.max(i.peakAffectedBuildings, burningIds.length);
  i.populationAffected += Math.round(b.occupancy);
  const [x, y, z] = flameAnchor(b);
  const site: FireSite = { buildingId: b.id, x, y, z, intensity: 0.05, smoke: 0.1 };
  fireFx.sites.push(site);
  updateBuilding(b.id, { status: "burning" });
}

export function startFireIncident(): { ok: boolean; reason?: string } {
  const target = fireTargetPreview();
  if (!target) return { ok: false, reason: "No eligible building to ignite." };

  phase = "detected";
  phaseT = 0;
  burnT = 0;
  burningIds = [];
  damage.clear();
  blockedIdx = -1;
  spreadDone = false;
  suppressing = false;
  dispatchFailed = false;
  contained = false;
  metricsAcc = 0;
  dmgAcc = 0;
  fireFx.sites = [];

  const incident = createIncident("fire");
  primaryId = target.id;
  incident.targetBuildingId = target.id;
  incident.targetName = buildingDisplayName(target);

  // Coverage check — the fire station radius finally matters.
  const s = useGameStore.getState();
  inCoverage = Object.values(s.buildings).some(
    (b) =>
      b.kind === "fire" &&
      Math.max(Math.abs(b.x - target.x), Math.abs(b.z - target.z)) <= BALANCE.fireCoverageRadius,
  );

  ignite(target);
  addEvent(
    "INCIDENT_STARTED",
    `Structure fire reported at ${incident.targetName}. One building affected — fire response requested.`,
    true,
  );
  s.pushAlert("warn", `Fire reported at ${incident.targetName}!`);
  return { ok: true };
}

function enterBurning() {
  const i = engine.incident!;
  setStatus("active");
  const b = useGameStore.getState().buildings[primaryId];
  if (b) {
    blockedIdx = nearestRoadTile(b.x, b.z, b.w, b.d, 2);
    if (blockedIdx >= 0) {
      setRoadsBlocked([blockedIdx], true);
      i.blockedRoadIdx = [blockedIdx];
      i.peakBlockedRoads = 1;
      addEvent("ROAD_BLOCKED", "The street next to the incident has been closed; traffic is rerouting.", true);
    }
  }
  // Dispatch from the nearest reachable fire station
  if (blockedIdx >= 0) {
    const res = dispatchEmergency(blockedIdx);
    if (res.ok) {
      dispatchedAtSim = simClock.t;
      const i2 = engine.incident!;
      i2.responseDispatched = true;
      chargeCost(F.responseCost);
      setStatus("responding");
      const eta = Math.ceil((res.routeLength ?? 8) / F.vehicleSpeed);
      addEvent(
        "RESPONSE_DISPATCHED",
        `Engine 1 dispatched from Fire Station No. 1 — ETA about ${eta}s. ${inCoverage ? "The building is inside station coverage." : "The building is outside station coverage; suppression will be slower."}`,
        true,
      );
      return;
    }
  }
  dispatchFailed = true;
  setStatus("escalating");
  addEvent(
    "INCIDENT_STATUS_CHANGED",
    "No fire response is available (no reachable fire station) — the fire is burning uncontrolled.",
    true,
  );
}

function trySpread() {
  const i = engine.incident!;
  const s = useGameStore.getState();
  const primary = s.buildings[primaryId];
  if (!primary) return;
  const candidates = Object.values(s.buildings)
    .filter(
      (b) =>
        isFireEligible(b) &&
        Math.max(Math.abs(b.x - primary.x), Math.abs(b.z - primary.z)) <= F.spreadRadius,
    )
    .sort(
      (a, b) =>
        Math.abs(a.x - primary.x) + Math.abs(a.z - primary.z) -
        (Math.abs(b.x - primary.x) + Math.abs(b.z - primary.z)),
    );
  const count = Math.min(F.maxSpread, candidates.length, 1 + Math.floor(engine.rng() * F.maxSpread));
  if (count <= 0) return;
  const names: string[] = [];
  for (let k = 0; k < count; k++) {
    ignite(candidates[k]);
    names.push(buildingDisplayName(candidates[k]));
    i.spreadCount += 1;
  }
  setStatus("escalating");
  addEvent(
    "FIRE_SPREAD",
    `The fire has spread to ${count} nearby building${count === 1 ? "" : "s"} (${names.join(", ")}).`,
    true,
  );
  useGameStore.getState().pushAlert("warn", "The fire is spreading!");
}

function syncDamageToStore() {
  const patches: Record<string, Partial<Building>> = {};
  for (const id of burningIds) patches[id] = { damage: Math.min(F.maxDamage, damage.get(id) ?? 0) };
  updateBuildings(patches);
}

function containFire(reason: "suppressed" | "burnout") {
  if (contained) return;
  contained = true;
  const i = engine.incident!;
  i.containedAtSim = simClock.t - i.startedAtSim;

  // Finalize damage; buildings stay visibly damaged and operate at reduced output.
  const patches: Record<string, Partial<Building>> = {};
  for (const id of burningIds) {
    const d = Math.max(F.minDamage, Math.min(F.maxDamage, damage.get(id) ?? F.minDamage));
    damage.set(id, d);
    patches[id] = { status: "damaged", damage: d };
    i.damagedBuildingIds.push(id);
  }
  updateBuildings(patches);

  if (blockedIdx >= 0) setRoadsBlocked([blockedIdx], false);
  beginReturn();
  setStatus("contained");
  const secs = Math.round(i.containedAtSim);
  addEvent(
    "INCIDENT_CONTAINED",
    reason === "suppressed"
      ? `The fire is contained after ${secs}s. The closed street has reopened; damage assessment has begun.`
      : `The fire burned itself out after ${secs}s with no response available. Damage assessment has begun.`,
    true,
  );
  const dmgPct = Math.round((damage.get(primaryId) ?? 0) * 100);
  addEvent(
    "BUILDING_DAMAGED",
    `${i.targetName} sustained ${dmgPct}% structural damage${i.spreadCount ? ` (+${i.spreadCount} more damaged)` : ""}.`,
    false,
  );
  useGameStore.getState().pushAlert("info", "Fire contained — damage assessment underway.");
  phase = "assessment";
  phaseT = 0;
}

function resolveFire() {
  const i = engine.incident!;
  drainLoss();
  trackHappiness();
  updateSeverity();
  setStatus("resolved");
  i.resolvedAtWall = Date.now();
  i.elapsedSim = simClock.t - i.startedAtSim;
  const dmgPct = Math.round((damage.get(primaryId) ?? 0) * 100);
  addEvent(
    "INCIDENT_RESOLVED",
    `Fire incident resolved. ${i.damagedBuildingIds.length} building${i.damagedBuildingIds.length === 1 ? "" : "s"} damaged (primary at ${dmgPct}%), est. losses $${Math.round(i.economicLoss).toLocaleString()}. Damaged structures will recover over time or can be repaired.`,
    true,
  );
  useGameStore.getState().pushAlert("info", "Fire incident resolved.");
  fireFx.sites = [];
  disasterModifiers.happinessPenalty = 0;
  resetOnDone();
}

function resetOnDone() {
  burningIds = [];
  damage.clear();
}

/** Returns true while the incident remains active. */
export function tickFire(simDt: number): boolean {
  const i = engine.incident;
  if (!i) return false;
  phaseT += simDt;

  // Emergency vehicle motion (also runs during return in later phases)
  const ev = tickEmergency(simDt);
  if (ev === "arrived" && !contained) {
    suppressing = true;
    i.responseTimeSec = Math.round(simClock.t - dispatchedAtSim);
    addEvent(
      "INCIDENT_STATUS_CHANGED",
      `Engine 1 is on scene after ${i.responseTimeSec}s — suppression underway.`,
      false,
    );
  }

  if (phase === "detected") {
    rampSites(simDt, 0.25);
    if (phaseT >= F.phases.detected) {
      phase = "burning";
      phaseT = 0;
      enterBurning();
    }
  } else if (phase === "burning") {
    burnT += simDt;
    disasterModifiers.happinessPenalty = F.happinessPenalty;
    disasterModifiers.happinessLabel = F.happinessLabel;

    if (suppressing) {
      const rate = inCoverage ? F.suppressionRateInCoverage : F.suppressionRateOutOfCoverage;
      let allOut = true;
      for (const site of fireFx.sites) {
        site.intensity = Math.max(0, site.intensity - rate * simDt);
        site.smoke = Math.max(site.intensity, site.smoke - 0.1 * simDt);
        if (site.intensity > 0) allOut = false;
      }
      if (allOut) containFire("suppressed");
    } else {
      rampSites(simDt, 0.4);
      if (!spreadDone && burnT >= F.spreadDelay) {
        spreadDone = true;
        trySpread();
      }
    }

    // Damage accrual on all burning buildings
    let allMaxed = true;
    for (const id of burningIds) {
      const base = id === primaryId ? F.burnDamageRate : F.spreadDamageRate;
      const rate = suppressing ? base * 0.45 : base;
      const d = Math.min(F.maxDamage, (damage.get(id) ?? 0) + rate * simDt);
      damage.set(id, d);
      if (d < F.maxDamage) allMaxed = false;
    }
    if (!suppressing && dispatchFailed && allMaxed) containFire("burnout");

    dmgAcc += simDt;
    if (dmgAcc >= 1 && !contained) {
      dmgAcc = 0;
      syncDamageToStore();
    }
  } else if (phase === "assessment") {
    fadeSmoke(simDt, 0.12);
    if (phaseT >= F.phases.assessment) {
      phase = "recovery";
      phaseT = 0;
      setStatus("recovering");
      disasterModifiers.happinessPenalty = Math.round(F.happinessPenalty * 0.4);
    }
  } else if (phase === "recovery") {
    fadeSmoke(simDt, 0.2);
    if (phaseT >= F.phases.recovery) {
      resolveFire();
      return false;
    }
  }

  // Coarse metrics sync
  metricsAcc += simDt;
  if (metricsAcc >= 1) {
    metricsAcc = 0;
    drainLoss();
    trackHappiness();
    i.elapsedSim = simClock.t - i.startedAtSim;
    updateSeverity();
    syncUI();
  }
  return true;
}

function rampSites(simDt: number, rate: number) {
  for (const site of fireFx.sites) {
    site.intensity = Math.min(1, site.intensity + rate * simDt);
    site.smoke = Math.min(1, site.smoke + rate * 1.2 * simDt);
  }
}

function fadeSmoke(simDt: number, rate: number) {
  for (const site of fireFx.sites) {
    site.intensity = Math.max(0, site.intensity - 0.5 * simDt);
    site.smoke = Math.max(0, site.smoke - rate * simDt);
  }
}

/** Instant repair action from the inspector. Returns false if unaffordable. */
export function repairBuilding(id: string): boolean {
  const s = useGameStore.getState();
  const b = s.buildings[id];
  if (!b || b.status !== "damaged") return false;
  const cost = Math.ceil(b.damage * F.repairCostPerDamage);
  if (s.cash < cost) return false;
  useGameStore.setState({ cash: s.cash - cost });
  updateBuilding(id, { status: "ok", damage: 0 });
  s.pushAlert("info", `Repairs completed ($${cost.toLocaleString()}).`);
  return true;
}

export function resetFire() {
  resetOnDone();
  fireFx.sites = [];
  resetEmergency();
  contained = false;
  suppressing = false;
}
