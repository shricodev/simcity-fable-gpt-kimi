import { hashInts } from "../rng";
import type { Building, RoadTile } from "../types";
import { DIRS, key, shoreDistance } from "../city/grid";
import { findPath, reachableKeys } from "../city/roads";
import type { Draft } from "../city/engine";
import { FIRE, RAIN, makeIncidentId } from "./balance";
import {
  NEUTRAL_MODS,
  type CityIncident,
  type IncidentMods,
  type IncidentTimelineEvent,
  type ReportableEventType,
} from "./types";

// ------------------------------------------------------------ small helpers

function setRoad(draft: Draft, k: string, r: RoadTile) {
  draft.roads = { ...draft.roads, [k]: r };
}

function setBuilding(draft: Draft, id: string, b: Building) {
  draft.buildings = { ...draft.buildings, [id]: b };
}

function pushEvent(
  incident: CityIncident,
  type: ReportableEventType | "INFO",
  message: string,
  reportable = true,
) {
  const serial = (incident.eventSerial ?? 0) + 1;
  incident.eventSerial = serial;
  const ev: IncidentTimelineEvent = {
    id: `${incident.id}:${type}:${serial}`,
    type,
    message,
    timestamp: Date.now(),
    externalReportStatus: reportable ? "pending" : "skipped",
  };
  incident.timeline = [...incident.timeline.slice(-30), ev];
}

function mods(draft: Draft, patch: Partial<IncidentMods>) {
  draft.incidentMods = { ...draft.incidentMods, ...patch };
}

function lerpToward(current: number, target: number, rate: number, dt: number) {
  const d = target - current;
  const step = rate * dt;
  return Math.abs(d) <= step ? target : current + Math.sign(d) * step;
}

function elapsed(draft: Draft, incident: CityIncident): number {
  return draft.gameTime - incident.startedGameTime;
}

// ------------------------------------------------------------ incident start

export function startRainIncident(draft: Draft): CityIncident | null {
  if (draft.incident && draft.incident.status !== "resolved") return null;
  const incident: CityIncident = {
    id: makeIncidentId("rain", draft.incidentSerial++),
    type: "rain",
    status: "detected",
    severity: RAIN.severity,
    startedAt: Date.now(),
    startedGameTime: draft.gameTime,
    affectedBuildingIds: [],
    damagedBuildingIds: [],
    blockedRoadIds: [],
    peakBlockedRoadCount: 0,
    peakAffectedBuildingCount: 0,
    peakPowerCapacityLoss: 0,
    populationAffected: 0,
    economicLoss: 0,
    happinessAtStart: draft.happiness,
    happinessMin: draft.happiness,
    sheetLogged: false,
    timeline: [],
    sentExternalEventIds: [],
  };
  pushEvent(incident, "INCIDENT_STARTED", "Heavy rain front detected approaching the city");
  draft.incident = incident;
  mods(draft, { happinessPenalty: 2 });
  return incident;
}

const FIRE_TARGET_KINDS = new Set(["residential", "commercial", "industrial", "civic"]);

export function pickFireTarget(draft: Draft, preferredId?: string): Building | null {
  const candidates = Object.values(draft.buildings).filter(
    (b) => FIRE_TARGET_KINDS.has(b.kind) && b.disasterStatus === "normal",
  );
  if (preferredId) {
    const b = candidates.find((c) => c.id === preferredId);
    if (b) return b;
  }
  if (candidates.length === 0) return null;
  // deterministic pick weighted toward downtown area
  const idx = hashInts(draft.seed, draft.incidentSerial, 77) % candidates.length;
  return candidates[idx];
}

export function startFireIncident(draft: Draft, target: Building): CityIncident {
  const [wx, wz] = [target.x + target.w / 2 - 12, target.y + target.d / 2 - 12];
  const incident: CityIncident = {
    id: makeIncidentId("fire", draft.incidentSerial++),
    type: "fire",
    status: "detected",
    severity: FIRE.severity,
    startedAt: Date.now(),
    startedGameTime: draft.gameTime,
    targetBuildingId: target.id,
    targetName: target.name,
    targetPosition: [wx, wz],
    affectedBuildingIds: [target.id],
    damagedBuildingIds: [],
    blockedRoadIds: [],
    peakBlockedRoadCount: 0,
    peakAffectedBuildingCount: 1,
    peakPowerCapacityLoss: 0,
    populationAffected: 0,
    economicLoss: 0,
    happinessAtStart: draft.happiness,
    happinessMin: draft.happiness,
    sheetLogged: false,
    timeline: [],
    sentExternalEventIds: [],
  };
  draft.incident = incident;

  // ignite the target
  const displaced =
    target.kind === "residential"
      ? Math.round(target.occupancy * (1 - FIRE.targetOutputMultiplier))
      : Math.round(target.jobsFilled * (1 - FIRE.targetOutputMultiplier));
  setBuilding(draft, target.id, {
    ...target,
    disasterStatus: "burning",
    incidentId: incident.id,
    outputMultiplier: FIRE.targetOutputMultiplier,
    occupancy:
      target.kind === "residential"
        ? Math.round(target.occupancy * FIRE.targetOutputMultiplier)
        : target.occupancy,
  });
  incident.populationAffected = displaced;
  pushEvent(incident, "INCIDENT_STARTED", `Fire reported at ${target.name}`);
  pushEvent(incident, "BUILDING_DAMAGED", `${target.name} is burning — output disrupted`);

  // restrict the closest adjacent road
  const adjacent = adjacentRoadKeys(draft, target);
  if (adjacent.length > 0) {
    const rk = adjacent[0];
    const road = draft.roads[rk];
    setRoad(draft, rk, { ...road, blocked: true });
    incident.blockedRoadIds = [road.id];
    incident.peakBlockedRoadCount = 1;
    pushEvent(incident, "ROAD_BLOCKED", `Road closed near ${target.name} for emergency access`);
  }

  mods(draft, { happinessPenalty: FIRE.happinessPenaltyBurning });
  return incident;
}

function adjacentRoadKeys(draft: Draft, b: Building): string[] {
  const out: string[] = [];
  for (let ty = b.y; ty < b.y + b.d; ty++) {
    for (let tx = b.x; tx < b.x + b.w; tx++) {
      for (const dir of DIRS) {
        const k = key(tx + dir.dx, ty + dir.dy);
        if (draft.roads[k] && !out.includes(k)) out.push(k);
      }
    }
  }
  return out;
}

// ------------------------------------------------------------ response

function dispatchResponse(draft: Draft, incident: CityIncident, target: Building) {
  const stations = Object.values(draft.buildings).filter(
    (b) => b.kind === "fire" && b.roadAccess,
  );
  if (stations.length === 0 || !incident.targetPosition) {
    if (!incident.responseDispatchedAt) {
      incident.responseDispatchedAt = -1;
      pushEvent(incident, "INFO", "No operational fire station available — crews delayed", false);
    }
    return;
  }
  const tx = target.x + target.w / 2;
  const ty = target.y + target.d / 2;
  // candidate drop-off roads: unblocked road tiles near the target
  const candidates = Object.values(draft.roads)
    .filter((r) => !r.blocked && Math.hypot(r.x + 0.5 - tx, r.y + 0.5 - ty) <= 3.2)
    .sort((a, b) => Math.hypot(a.x + 0.5 - tx, a.y + 0.5 - ty) - Math.hypot(b.x + 0.5 - tx, b.y + 0.5 - ty))
    .slice(0, 6);
  if (candidates.length === 0) return; // retry later
  const station = stations[0];
  const stationRoads = adjacentRoadKeys(draft, station);
  let best: string[] | null = null;
  for (const sk of stationRoads) {
    for (const c of candidates) {
      const path = findPath(draft.roads, sk, key(c.x, c.y));
      if (path && (!best || path.length < best.length)) best = path;
    }
  }
  if (!best) return; // no route right now — retry later
  incident.responseVehicle = {
    path: best,
    progress: 0,
    status: "enroute",
    stationId: station.id,
  };
  incident.responseDispatchedAt = elapsed(draft, incident);
  incident.responseStationName = station.name;
  pushEvent(
    incident,
    "RESPONSE_DISPATCHED",
    `Engine dispatched from ${station.name} (${best.length} road segments)`,
  );
}

function isCovered(draft: Draft, target: Building): boolean {
  const tx = target.x + target.w / 2;
  const ty = target.y + target.d / 2;
  return Object.values(draft.buildings).some(
    (s) =>
      s.kind === "fire" &&
      Math.hypot(s.x + s.w / 2 - tx, s.y + s.d / 2 - ty) <= 6.5,
  );
}

// ------------------------------------------------------------ rain tick

function tickRain(draft: Draft, incident: CityIncident, dt: number) {
  const t = elapsed(draft, incident);
  const m = draft.incidentMods;

  if (incident.status === "detected") {
    incident.status = "active";
    pushEvent(incident, "INFO", "Rainfall beginning across the city", false);
  }

  // storm intensity envelope
  let stormTarget = 0;
  if (t < RAIN.peakAt) stormTarget = t / RAIN.peakAt;
  else if (t < RAIN.weakenAt) stormTarget = 1;
  else if (t < RAIN.recoverAt)
    stormTarget = 1 - ((t - RAIN.weakenAt) / (RAIN.recoverAt - RAIN.weakenAt)) * 0.7;
  else stormTarget = 0.3 * (1 - (t - RAIN.recoverAt) / (RAIN.resolveAt - RAIN.recoverAt));

  mods(draft, {
    stormFactor: Math.max(0, Math.min(1, stormTarget)),
    trafficFactor: lerpToward(m.trafficFactor, t > 2 ? RAIN.trafficFactorMin + (1 - Math.min(1, stormTarget)) * 0.45 : 1, 0.4, dt),
    happinessPenalty: t > 2 ? RAIN.happinessPenalty * Math.min(1, stormTarget + 0.3) : 2,
  });

  // peak phase: block low-lying roads + power strain
  if (incident.status === "active" && t >= RAIN.peakAt) {
    incident.status = "escalating";
    blockLowRoads(draft, incident);
    mods(draft, {
      powerCapFactor: RAIN.powerCapFactorMin,
      incomeFactor: RAIN.incomeFactorMin,
    });
    incident.peakPowerCapacityLoss = Math.round(
      draft.powerCap * (1 - RAIN.powerCapFactorMin),
    );
    pushEvent(incident, "RAIN_PEAK", "Rainfall at peak intensity — visibility reduced");
    pushEvent(
      incident,
      "POWER_DISRUPTED",
      `Power capacity reduced by flooding (${Math.round(draft.powerCap * (1 - RAIN.powerCapFactorMin))} MW offline)`,
    );
  }

  if (incident.status === "escalating" && t >= RAIN.weakenAt) {
    incident.status = "contained";
    pushEvent(incident, "INFO", "Rain is weakening — drainage crews deployed", false);
    mods(draft, { powerCapFactor: 1, incomeFactor: 1 });
  }

  if (incident.status === "contained" && t >= RAIN.recoverAt) {
    incident.status = "recovering";
    // reopen roads
    for (const id of incident.blockedRoadIds) {
      const road = Object.values(draft.roads).find((r) => r.id === id);
      if (road) setRoad(draft, key(road.x, road.y), { ...road, blocked: false });
    }
    incident.economicLoss += incident.blockedRoadIds.length * RAIN.roadRecoveryCostPerTile;
    pushEvent(
      incident,
      "RECOVERY_STARTED",
      `All ${incident.blockedRoadIds.length} flooded road${incident.blockedRoadIds.length === 1 ? "" : "s"} reopened`,
    );
  }

  if (incident.status === "recovering" && t >= RAIN.resolveAt) {
    resolveIncident(draft, incident);
  }

  incident.happinessMin = Math.min(incident.happinessMin, draft.happiness);
}

function blockLowRoads(draft: Draft, incident: CityIncident) {
  // deterministic low-lying roads near the waterfront on the connected graph
  const all = Object.values(draft.roads);
  if (all.length === 0) return;
  const reach = new Set(reachableKeys(draft.roads, key(all[0].x, all[0].y)));
  const candidates = all
    .filter((r) => reach.has(key(r.x, r.y)) && !r.blocked)
    .map((r) => ({ r, low: shoreDistance(draft.seed, r.x, r.y) }))
    .filter((c) => c.low <= 3.5)
    .sort((a, b) => a.low - b.low);
  const count = Math.min(
    RAIN.maxBlockedRoads,
    Math.max(RAIN.minBlockedRoads, 1 + (hashInts(draft.seed, draft.dayCount, 5) % 2)),
  );
  const chosen: RoadTile[] = [];
  for (const c of candidates) {
    if (chosen.length >= count) break;
    // avoid clustering: skip tiles adjacent to an already-chosen one
    if (
      chosen.some((o) => Math.abs(o.x - c.r.x) + Math.abs(o.y - c.r.y) < 2)
    )
      continue;
    chosen.push(c.r);
  }
  if (chosen.length === 0 && candidates.length > 0) chosen.push(candidates[0].r);
  for (const r of chosen) {
    setRoad(draft, key(r.x, r.y), { ...r, blocked: true });
    incident.blockedRoadIds.push(r.id);
  }
  incident.peakBlockedRoadCount = chosen.length;
  if (chosen.length > 0) {
    pushEvent(
      incident,
      "ROAD_BLOCKED",
      `${chosen.length} low-lying road${chosen.length === 1 ? "" : "s"} flooded near the waterfront`,
    );
  }
}

// ------------------------------------------------------------ fire tick

function tickFire(draft: Draft, incident: CityIncident, dt: number) {
  const t = elapsed(draft, incident);
  const target = incident.targetBuildingId
    ? draft.buildings[incident.targetBuildingId]
    : null;

  // dispatch response shortly after ignition (retry quietly until routed)
  if (!incident.responseVehicle && incident.responseDispatchedAt === undefined && t >= 1.2 && target) {
    if (t - (incident.lastDispatchTry ?? -10) >= 3) {
      incident.lastDispatchTry = t;
      dispatchResponse(draft, incident, target);
    }
  }

  // move the truck
  const truck = incident.responseVehicle;
  if (truck && truck.status === "enroute") {
    truck.progress += dt * FIRE.truckSpeed;
    if (truck.progress >= truck.path.length - 1) {
      truck.progress = truck.path.length - 1;
      truck.status = "onsite";
      incident.responseArrivedAt = t;
      if (incident.containedAt === undefined) {
        incident.status = "responding";
        pushEvent(
          incident,
          "INFO",
          `Fire engine on scene — suppression underway (${Math.round(t)}s response)`,
          false,
        );
      }
    }
  }

  const covered = target ? isCovered(draft, target) : false;
  const suppressing =
    (truck && truck.status === "onsite") || t >= FIRE.fallbackSuppressAt;

  // escalation / spread while unsuppressed
  if (!suppressing && target && incident.containedAt === undefined) {
    if (incident.status === "active" || incident.status === "detected") {
      incident.status = "escalating";
    }
    if (t >= FIRE.escalateAt && !incident.damagedBuildingIds.includes("spread-checked")) {
      incident.damagedBuildingIds.push("spread-checked");
      const neighbor = findSpreadTarget(draft, incident, target);
      if (neighbor && !covered) {
        igniteSecondary(draft, incident, neighbor);
      }
    }
  }

  // suppression progress → containment
  if (suppressing && incident.containedAt === undefined) {
    const rate =
      1 / (covered ? FIRE.suppressSecondsCovered : FIRE.suppressSecondsUncovered);
    incident.suppressProgress = (incident.suppressProgress ?? 0) + rate * dt * (truck?.status === "onsite" ? 1 : 0.6);
    if (incident.suppressProgress >= 1) {
      incident.containedAt = t;
      incident.status = "contained";
      containFire(draft, incident, target, covered);
    }
  }

  // recovery & resolution (driven purely by time since containment)
  if (incident.containedAt !== undefined && incident.status !== "resolved") {
    const sinceContained = t - incident.containedAt;
    if (sinceContained >= FIRE.containedSmokeSeconds && incident.status !== "recovering") {
      incident.status = "recovering";
      if (truck && truck.status === "onsite") truck.status = "returning";
      pushEvent(incident, "RECOVERY_STARTED", "Damage assessment complete — cleanup underway");
    }
    if (sinceContained >= FIRE.containedSmokeSeconds + FIRE.recoverSeconds) {
      resolveIncident(draft, incident);
    }
  }

  // truck return trip
  if (truck && truck.status === "returning") {
    truck.progress -= dt * FIRE.truckSpeed;
    if (truck.progress <= 0) {
      truck.progress = 0;
      truck.status = "done";
    }
  }

  incident.happinessMin = Math.min(incident.happinessMin, draft.happiness);
  if (incident.status !== "recovering" && incident.status !== "resolved") {
    mods(draft, { happinessPenalty: FIRE.happinessPenaltyBurning });
  } else {
    mods(draft, { happinessPenalty: FIRE.happinessPenaltyRecovering });
  }
}

function findSpreadTarget(
  draft: Draft,
  incident: CityIncident,
  target: Building,
): Building | null {
  const tx = target.x + target.w / 2;
  const ty = target.y + target.d / 2;
  let best: Building | null = null;
  let bestD = 2.2; // max spread distance in tiles
  for (const b of Object.values(draft.buildings)) {
    if (b.id === target.id) continue;
    if (b.disasterStatus !== "normal") continue;
    if (b.kind === "park" || b.kind === "power" || b.kind === "fire") continue;
    const d = Math.hypot(b.x + b.w / 2 - tx, b.y + b.d / 2 - ty);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

function igniteSecondary(draft: Draft, incident: CityIncident, b: Building) {
  setBuilding(draft, b.id, {
    ...b,
    disasterStatus: "burning",
    incidentId: incident.id,
    damage: FIRE.spreadDamage,
    outputMultiplier: FIRE.spreadOutputMultiplier,
  });
  incident.affectedBuildingIds.push(b.id);
  incident.damagedBuildingIds.push(b.id);
  incident.peakAffectedBuildingCount = incident.affectedBuildingIds.length;
  incident.populationAffected +=
    b.kind === "residential" ? Math.round(b.occupancy * 0.4) : Math.round(b.jobsFilled * 0.4);
  incident.severity = "critical";
  pushEvent(incident, "FIRE_SPREAD", `Fire spread to ${b.name}`);
}

function containFire(
  draft: Draft,
  incident: CityIncident,
  target: Building | null,
  covered: boolean,
) {
  const burning = Object.values(draft.buildings).filter(
    (b) => b.disasterStatus === "burning" && b.incidentId === incident.id,
  );
  for (const b of burning) {
    const isTarget = b.id === incident.targetBuildingId;
    const damage = isTarget
      ? covered
        ? FIRE.targetDamageCovered
        : FIRE.targetDamageUncovered
      : b.damage || FIRE.spreadDamage;
    setBuilding(draft, b.id, {
      ...b,
      disasterStatus: "damaged",
      damage: Math.max(b.damage, damage),
    });
    incident.economicLoss += Math.round(damage * FIRE.repairCostPerDamagePoint);
    if (!incident.damagedBuildingIds.includes(b.id)) {
      incident.damagedBuildingIds.push(b.id);
    }
  }
  // reopen the restricted road
  for (const id of incident.blockedRoadIds) {
    const road = Object.values(draft.roads).find((r) => r.id === id);
    if (road) setRoad(draft, key(road.x, road.y), { ...road, blocked: false });
  }
  incident.economicLoss += FIRE.responseCost + incident.blockedRoadIds.length * FIRE.roadRepairCost;
  pushEvent(
    incident,
    "INCIDENT_CONTAINED",
    `Fire contained after ${Math.round(incident.containedAt ?? 0)}s — ${incident.damagedBuildingIds.filter((id) => id !== "spread-checked").length} building(s) damaged`,
  );
  void target;
}

// ------------------------------------------------------------ shared

function resolveIncident(draft: Draft, incident: CityIncident) {
  incident.status = "resolved";
  incident.resolvedAt = Date.now();
  draft.incidentMods = { ...NEUTRAL_MODS };
  pushEvent(incident, "INCIDENT_RESOLVED", "Incident resolved — city returning to normal");
}

/** Gradual auto-repair of damaged buildings (runs without an active incident). */
export function tickRepairs(draft: Draft, dt: number) {
  for (const b of Object.values(draft.buildings)) {
    if (b.damage <= 0) continue;
    const damage = Math.max(0, b.damage - (dt / FIRE.repairSeconds) * 100);
    const outputMultiplier = 1 - (1 - FIRE.targetOutputMultiplier) * (damage / 100) * 2.2;
    const clamped = Math.max(FIRE.targetOutputMultiplier, Math.min(1, outputMultiplier));
    const done = damage <= 0;
    draft.buildings[b.id] = {
      ...b,
      damage,
      outputMultiplier: done ? 1 : clamped,
      disasterStatus: done ? "normal" : b.disasterStatus === "burning" ? b.disasterStatus : "damaged",
      incidentId: done ? undefined : b.incidentId,
    };
  }
}

// ------------------------------------------------------------ main entry

export function tickIncident(draft: Draft, dt: number) {
  // fold measured economic loss from the economy into the incident total
  if (draft.incident && draft.incident.status !== "resolved" && draft.incidentLossAcc > 0) {
    draft.incident.economicLoss += Math.round(draft.incidentLossAcc);
  }
  draft.incidentLossAcc = 0;

  tickRepairs(draft, dt);
  const incident = draft.incident;
  if (!incident || incident.status === "resolved") {
    if (draft.incidentMods.stormFactor > 0) {
      mods(draft, { stormFactor: Math.max(0, draft.incidentMods.stormFactor - dt * 0.25) });
    }
    return;
  }
  if (incident.type === "rain") tickRain(draft, incident, dt);
  else tickFire(draft, incident, dt);
}
