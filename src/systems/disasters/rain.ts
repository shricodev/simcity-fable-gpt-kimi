import { GRID } from "@/config/constants";
import { DISASTER } from "@/config/disasters";
import { idx, inBounds } from "@/lib/grid";
import { useGameStore } from "@/store/gameStore";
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
  updateSeverity,
} from "@/systems/disasters/state";
import { disasterModifiers, stormFx } from "@/systems/disasters/fx";
import { simClock } from "@/systems/dayClock";

type RainPhase = "detected" | "building" | "peak" | "weakening" | "drainage";

const R = DISASTER.rain;

let phase: RainPhase = "detected";
let phaseT = 0;
let floodTiles: number[] = [];
let nextLightning = 0;
let metricsAcc = 0;

/** Road tiles with water nearby — deterministic low-lying flood candidates. */
function pickFloodTiles(rng: () => number): number[] {
  const s = useGameStore.getState();
  const candidates: number[] = [];
  for (let i = 0; i < s.tiles.length; i++) {
    const t = s.tiles[i];
    if (t.kind !== "road" || t.blocked) continue;
    let nearWater = false;
    outer: for (let dz = -R.floodWaterRadius; dz <= R.floodWaterRadius; dz++) {
      for (let dx = -R.floodWaterRadius; dx <= R.floodWaterRadius; dx++) {
        const nx = t.x + dx, nz = t.z + dz;
        if (inBounds(nx, nz) && s.tiles[idx(nx, nz)].kind === "water") {
          nearWater = true;
          break outer;
        }
      }
    }
    if (nearWater) candidates.push(i);
  }
  // Fallback if the waterfront was bulldozed away: any road tiles, seeded.
  const pool = candidates.length
    ? candidates
    : s.tiles.filter((t) => t.kind === "road" && !t.blocked).map((t) => idx(t.x, t.z));
  const want = Math.min(
    pool.length,
    R.floodTiles.min + Math.floor(rng() * (R.floodTiles.max - R.floodTiles.min + 1)),
  );
  const picked: number[] = [];
  let guard = 0;
  while (picked.length < want && guard++ < 200) {
    const i = pool[Math.floor(rng() * pool.length)];
    const x = i % GRID, z = Math.floor(i / GRID);
    const farEnough = picked.every((p) => Math.abs((p % GRID) - x) + Math.abs(Math.floor(p / GRID) - z) >= 3);
    if (!picked.includes(i) && (farEnough || guard > 120)) picked.push(i);
  }
  return picked;
}

export function startRainIncident() {
  const incident = createIncident("rain");
  phase = "detected";
  phaseT = 0;
  metricsAcc = 0;
  nextLightning = 0;
  floodTiles = pickFloodTiles(engine.rng);
  incident.severity = "moderate";
  addEvent(
    "INCIDENT_STARTED",
    "Severe weather front detected — heavy rain is moving into the city. Traffic slowing, drainage monitoring active.",
    true,
  );
  useGameStore.getState().pushAlert("warn", "Severe weather warning: heavy rain approaching.");
  return incident;
}

function phaseDuration(p: RainPhase): number {
  return R.phases[p];
}

function intensityFor(p: RainPhase, t01: number): number {
  switch (p) {
    case "detected": return 0.2 * t01;
    case "building": return 0.2 + 0.7 * t01;
    case "peak": return 0.9 + 0.1 * Math.min(1, t01 * 4);
    case "weakening": return 1 - 0.65 * t01;
    case "drainage": return 0.35 * (1 - t01);
  }
}

function enterPeak() {
  const i = engine.incident!;
  setStatus("escalating");
  setRoadsBlocked(floodTiles, true);
  stormFx.floodTiles = [...floodTiles];
  i.blockedRoadIdx = [...floodTiles];
  i.peakBlockedRoads = floodTiles.length;

  disasterModifiers.powerCapacityMult = R.powerCapacityMult;
  const s = useGameStore.getState();
  const plantCount = Object.values(s.buildings).filter((b) => b.kind === "power").length;
  const powerLoss = Math.round(plantCount * 240 * (1 - R.powerCapacityMult));
  i.peakPowerLoss = Math.max(i.peakPowerLoss, powerLoss);

  addEvent(
    "ROAD_BLOCKED",
    `Rainfall has peaked — ${floodTiles.length} low-lying road tile${floodTiles.length === 1 ? " is" : "s are"} flooded near the waterfront. Traffic is rerouting.`,
    true,
  );
  addEvent(
    "POWER_DISRUPTED",
    `Storm damage has cut available power capacity by ${powerLoss} MW (${Math.round((1 - R.powerCapacityMult) * 100)}%).`,
    true,
  );
  s.pushAlert("warn", `${floodTiles.length} road${floodTiles.length === 1 ? "" : "s"} flooded — traffic rerouting.`);
}

function enterWeakening() {
  setStatus("recovering");
  setRoadsBlocked(floodTiles, false);
  stormFx.floodTiles = [];
  disasterModifiers.powerCapacityMult = 1;
  const cost = floodTiles.length * R.drainageCostPerTile;
  chargeCost(cost);
  addEvent(
    "INCIDENT_CONTAINED",
    `Rain is weakening. Drainage crews cleared and reopened ${floodTiles.length} flooded road${floodTiles.length === 1 ? "" : "s"} ($${cost.toLocaleString()} recovery cost). Power capacity restored.`,
    true,
  );
  useGameStore.getState().pushAlert("info", "Flooded roads reopened — city recovering.");
}

function resolveRain() {
  const i = engine.incident!;
  i.containedAtSim = i.containedAtSim ?? simClock.t - i.startedAtSim;
  drainLoss();
  trackHappiness();
  updateSeverity();
  setStatus("resolved");
  i.resolvedAtWall = Date.now();
  i.elapsedSim = simClock.t - i.startedAtSim;
  addEvent(
    "INCIDENT_RESOLVED",
    `The storm has passed. ${i.peakBlockedRoads} road${i.peakBlockedRoads === 1 ? "" : "s"} flooded at peak, est. losses $${Math.round(i.economicLoss).toLocaleString()}. All systems back to normal.`,
    true,
  );
  useGameStore.getState().pushAlert("info", "Heavy rain incident resolved.");
  // Modifiers off; visuals fade out on their own (intensity is already ~0).
  stormFx.intensity = 0;
  stormFx.trafficMult = 1;
  disasterModifiers.commerceIncomeMult = 1;
  disasterModifiers.happinessPenalty = 0;
  disasterModifiers.stormActive = false;
  disasterModifiers.powerCapacityMult = 1;
}

/** Returns true while the incident remains active. */
export function tickRain(simDt: number): boolean {
  const i = engine.incident;
  if (!i) return false;
  phaseT += simDt;

  const dur = phaseDuration(phase);
  const t01 = Math.min(1, phaseT / dur);
  stormFx.intensity = intensityFor(phase, t01);
  stormFx.trafficMult = 1 - (1 - R.trafficSlowdown) * stormFx.intensity;

  const stormy = stormFx.intensity > 0.3;
  disasterModifiers.stormActive = stormy;
  disasterModifiers.commerceIncomeMult = stormy ? R.commerceIncomeMult : 1;
  disasterModifiers.happinessPenalty = Math.round(R.happinessPenalty * stormFx.intensity);
  disasterModifiers.happinessLabel = R.happinessLabel;

  // Lightning during the storm's core
  if ((phase === "peak" || phase === "building") && stormFx.intensity > 0.6) {
    nextLightning -= simDt;
    if (nextLightning <= 0) {
      stormFx.lightning = 1;
      nextLightning = R.lightning.minGap + engine.rng() * (R.lightning.maxGap - R.lightning.minGap);
    }
  }

  // Coarse metrics sync (1 Hz sim time)
  metricsAcc += simDt;
  if (metricsAcc >= 1) {
    metricsAcc = 0;
    drainLoss();
    trackHappiness();
    const s = useGameStore.getState();
    const unpowered = Object.values(s.buildings).filter((b) => !b.powered);
    i.peakAffectedBuildings = Math.max(i.peakAffectedBuildings, unpowered.length);
    i.affectedBuildingIds = unpowered.slice(0, 50).map((b) => b.id);
    i.populationAffected = Math.max(
      i.populationAffected,
      Math.round(unpowered.filter((b) => b.kind === "residential").reduce((a, b) => a + b.occupancy, 0)),
    );
    i.elapsedSim = simClock.t - i.startedAtSim;
    updateSeverity();
    syncUI();
  }

  if (phaseT >= dur) {
    phaseT = 0;
    switch (phase) {
      case "detected":
        phase = "building";
        setStatus("active");
        break;
      case "building":
        phase = "peak";
        enterPeak();
        break;
      case "peak":
        phase = "weakening";
        enterWeakening();
        break;
      case "weakening":
        phase = "drainage";
        break;
      case "drainage":
        resolveRain();
        return false;
    }
  }
  return true;
}
