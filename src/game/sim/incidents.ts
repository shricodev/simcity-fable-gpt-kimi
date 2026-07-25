/**
 * The incident lifecycle: pure functions over city state.
 *
 * `stepIncident` is called from the store's city tick, before power and stats are
 * recomputed, so damage feeds the economy in the same tick. It never renders, never
 * touches React, and never calls Slack — it returns the transitions that happened and
 * the store decides what to report.
 */

import { FIRE_STATION, GRID, POWER_PLANT_CAPACITY } from "../config/balance";
import { FIRE, RAIN, phasesFor, severityFor } from "../config/disasters";
import { assetDef } from "../assets/useAssets";
import type {
  Building,
  CityIncident,
  CityStats,
  DisasterType,
  Economy,
  IncidentTimelineEvent,
  ResponderState,
  RoadTile,
  Vec2,
} from "../state/types";
import { hash2, noise2 } from "./rng";
import {
  DIR_OFFSETS,
  facingRoad,
  findPath,
  tileKey,
  type RoadMap,
} from "./roadGraph";
import { isZone } from "./tick";
import { T_LAND, terrainAt } from "./terrain";

// ── Ids ────────────────────────────────────────────────────────────────────

const HEX = "0123456789ABCDEF";

/** Human-readable and unique, e.g. FIRE-1721648095123-A4C2. */
export function makeIncidentId(type: DisasterType, now: number): string {
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += HEX[Math.floor(Math.random() * 16)];
  }
  return `${type.toUpperCase()}-${now}-${suffix}`;
}

/** Stable per-event id so a resend can never duplicate an external action. */
export function eventId(incidentId: string, type: string, suffix?: string): string {
  return suffix ? `${incidentId}:${type}:${suffix}` : `${incidentId}:${type}`;
}

// ── Geometry helpers ───────────────────────────────────────────────────────

export function buildingCentre(b: Building): Vec2 {
  return {
    x: b.origin.x + (b.footprint[0] - 1) / 2,
    z: b.origin.z + (b.footprint[1] - 1) / 2,
  };
}

/** Chebyshev distance between two footprint centres, in tiles. */
export function tileDistance(a: Building, b: Building): number {
  const ac = buildingCentre(a);
  const bc = buildingCentre(b);
  return Math.max(Math.abs(ac.x - bc.x), Math.abs(ac.z - bc.z));
}

export function buildingLabel(b: Building): string {
  if (b.assetId) return assetDef(b.assetId).name;
  if (b.kind === "power") return "Power Plant";
  if (b.kind === "fire") return "Fire Station";
  if (b.kind === "park") return "Neighbourhood Park";
  return `${b.kind} lot`;
}

// ── Target selection ───────────────────────────────────────────────────────

/** Civic infrastructure and empty lots are never set alight by the demo trigger. */
export function isFireEligible(b: Building): boolean {
  return (
    isZone(b.kind) &&
    b.status !== "zoned" &&
    b.status !== "burning" &&
    b.status !== "closed" &&
    b.assetId !== null &&
    b.integrity > 0.4
  );
}

/**
 * Prefers the player's selection when it is eligible, otherwise picks
 * deterministically from the seed — favouring a building that has neighbours, so
 * the spread mechanic has something to work with.
 */
export function pickFireTarget(
  buildings: Map<string, Building>,
  selectedId: string | undefined,
  seed: number,
): Building | null {
  if (selectedId) {
    const chosen = buildings.get(selectedId);
    if (chosen && isFireEligible(chosen)) return chosen;
  }

  const candidates = [...buildings.values()].filter(isFireEligible);
  if (candidates.length === 0) return null;

  let best: Building | null = null;
  let bestScore = -Infinity;
  for (const b of candidates) {
    const neighbours = candidates.filter(
      (o) => o !== b && tileDistance(o, b) <= FIRE.spreadRadius,
    ).length;
    // Deterministic tie-break so the same seed always burns the same building.
    const score = neighbours * 2 + noise2(b.origin.x, b.origin.z, seed ^ 0xf1e2) * 3;
    if (score > bestScore) {
      bestScore = score;
      best = b;
    }
  }
  return best;
}

/**
 * "Low-lying" roads for flooding. The map has no elevation, but it does have a
 * shoreline — so the roads closest to sand or water are the ones that flood. That is
 * a real property of the generated map, which makes the choice deterministic and
 * visually sensible rather than random.
 */
export function pickFloodRoads(
  roads: RoadMap,
  terrain: Uint8Array,
  seed: number,
  count: number,
): RoadTile[] {
  const scored: Array<{ tile: RoadTile; score: number }> = [];

  for (const tile of roads.values()) {
    if (tile.blocked) continue;
    // Distance to the nearest non-land tile, searched outward and capped.
    let distance = 99;
    for (let r = 1; r <= 6 && distance === 99; r++) {
      for (let dz = -r; dz <= r && distance === 99; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const tx = tile.x + dx;
          const tz = tile.z + dz;
          if (tx < 0 || tz < 0 || tx >= GRID.size || tz >= GRID.size) continue;
          if (terrainAt(terrain, tx, tz) !== T_LAND) {
            distance = r;
            break;
          }
        }
      }
    }
    // Lower is wetter. Jitter keeps two equally low roads from always tying.
    scored.push({
      tile,
      score: distance + noise2(tile.x, tile.z, seed ^ 0x9a71) * 0.9,
    });
  }

  scored.sort((a, b) => a.score - b.score);

  // Spread the closures out so we never wall off one junction completely.
  const picked: RoadTile[] = [];
  for (const { tile } of scored) {
    if (picked.length >= count) break;
    const tooClose = picked.some(
      (p) => Math.max(Math.abs(p.x - tile.x), Math.abs(p.z - tile.z)) < 3,
    );
    if (tooClose) continue;
    if (wouldStrandNeighbours(roads, tile)) continue;
    picked.push(tile);
  }
  return picked;
}

/**
 * Refuses to close a tile that is the only link for one of its neighbours — a dead
 * end would strand traffic with no route rather than producing a visible detour.
 */
function wouldStrandNeighbours(roads: RoadMap, tile: RoadTile): boolean {
  for (const [, dx, dz] of DIR_OFFSETS) {
    const neighbour = roads.get(tileKey(tile.x + dx, tile.z + dz));
    if (!neighbour) continue;
    let open = 0;
    for (const [, ndx, ndz] of DIR_OFFSETS) {
      const other = roads.get(tileKey(neighbour.x + ndx, neighbour.z + ndz));
      if (other && !other.blocked && other !== tile) open++;
    }
    if (open === 0) return true;
  }
  return false;
}

/** The road tile beside a building, used as a routing endpoint. */
export function accessRoad(roads: RoadMap, b: Building): Vec2 | null {
  return facingRoad(roads, b.origin.x, b.origin.z, b.footprint[0], b.footprint[1]);
}

/** Road tiles touching a building, for closing the street beside a fire. */
export function adjacentRoads(roads: RoadMap, b: Building): RoadTile[] {
  const found: RoadTile[] = [];
  const [w, d] = b.footprint;
  for (let ix = b.origin.x; ix < b.origin.x + w; ix++) {
    for (let iz = b.origin.z; iz < b.origin.z + d; iz++) {
      for (const [, dx, dz] of DIR_OFFSETS) {
        const tile = roads.get(tileKey(ix + dx, iz + dz));
        if (tile && !found.includes(tile)) found.push(tile);
      }
    }
  }
  return found;
}

/** Nearest operational fire station with road access, or null. */
export function nearestStation(
  buildings: Map<string, Building>,
  target: Building,
  roads: RoadMap,
): Building | null {
  let best: Building | null = null;
  let bestDist = Infinity;
  for (const b of buildings.values()) {
    if (b.kind !== "fire") continue;
    if (b.status === "closed" || b.integrity <= 0) continue;
    if (!accessRoad(roads, b)) continue;
    const dist = tileDistance(b, target);
    if (dist < bestDist) {
      bestDist = dist;
      best = b;
    }
  }
  return best;
}

// ── Incident creation ──────────────────────────────────────────────────────

export type IncidentContext = {
  buildings: Map<string, Building>;
  roads: RoadMap;
  terrain: Uint8Array;
  seed: number;
  stats: CityStats;
  economy: Economy;
  now: number;
};

function baseIncident(
  type: DisasterType,
  ctx: IncidentContext,
): CityIncident {
  return {
    id: makeIncidentId(type, ctx.now),
    type,
    status: "detected",
    severity: type === "fire" ? "moderate" : "low",
    phase: 0,
    phaseElapsed: 0,
    elapsed: 0,
    extraSeconds: 0,
    startedAt: ctx.now,
    affectedBuildingIds: [],
    damagedBuildingIds: [],
    blockedRoadIds: [],
    peakBlockedRoadCount: 0,
    peakAffectedBuildingCount: 0,
    peakPowerCapacityLoss: 0,
    populationAffected: 0,
    economicLoss: 0,
    happinessDelta: 0,
    baselineIncome: ctx.economy.lastIncome,
    baselineHappiness: ctx.stats.happiness,
    withinCoverage: false,
    intensity: 0,
    sheetLogged: false,
    timeline: [],
    sentExternalEventIds: [],
  };
}

export function createRainIncident(ctx: IncidentContext): CityIncident {
  const incident = baseIncident("rain", ctx);
  pushTimeline(
    incident,
    "INCIDENT_STARTED",
    "Severe weather front detected over the harbour.",
    ctx.now,
    true,
  );
  return incident;
}

export function createFireIncident(
  ctx: IncidentContext,
  target: Building,
): CityIncident {
  const incident = baseIncident("fire", ctx);
  const station = nearestStation(ctx.buildings, target, ctx.roads);

  incident.targetBuildingId = target.id;
  incident.targetName = buildingLabel(target);
  incident.targetPosition = { x: target.origin.x, z: target.origin.z };
  incident.affectedBuildingIds = [target.id];
  incident.peakAffectedBuildingCount = 1;
  incident.withinCoverage =
    station !== null && tileDistance(station, target) <= FIRE_STATION.coverageRadius;
  incident.extraSeconds = incident.withinCoverage ? 0 : FIRE.uncoveredExtraSeconds;
  incident.populationAffected = Math.round(target.occupancy);

  pushTimeline(
    incident,
    "INCIDENT_STARTED",
    `Fire reported at ${incident.targetName}.`,
    ctx.now,
    true,
  );
  if (!incident.withinCoverage) {
    pushTimeline(
      incident,
      "COVERAGE_GAP",
      station
        ? "Target is outside fire-station coverage — response will be slower."
        : "No operational fire station can reach this building.",
      ctx.now,
      false,
    );
  }
  return incident;
}

// ── Timeline ───────────────────────────────────────────────────────────────

export function pushTimeline(
  incident: CityIncident,
  type: string,
  message: string,
  now: number,
  reportable: boolean,
  suffix?: string,
): IncidentTimelineEvent {
  const entry: IncidentTimelineEvent = {
    id: eventId(incident.id, type, suffix),
    type,
    message,
    timestamp: now,
    externalReportStatus: reportable ? "pending" : "skipped",
  };
  incident.timeline.push(entry);
  // The panel only ever shows the tail; keep memory bounded across long sessions.
  if (incident.timeline.length > 40) incident.timeline.splice(0, incident.timeline.length - 40);
  return entry;
}

// ── Stepping ───────────────────────────────────────────────────────────────

export type StepResult = {
  /** Structural change happened (roads or buildings) — bump structureVersion. */
  structural: boolean;
  /** Newly created timeline entries that should be reported externally. */
  reportable: IncidentTimelineEvent[];
  /** Set when the incident just finished. */
  resolved: boolean;
};

/** Rain intensity curve: ramps in, holds through peak, eases out. */
function rainIntensity(incident: CityIncident): number {
  switch (incident.phase) {
    case 0:
      return 0.12 * (incident.phaseElapsed / RAIN_PHASE_SECONDS(incident, 0));
    case 1:
      return 0.12 + 0.5 * (incident.phaseElapsed / RAIN_PHASE_SECONDS(incident, 1));
    case 2:
      return 0.62 + 0.28 * (incident.phaseElapsed / RAIN_PHASE_SECONDS(incident, 2));
    case 3:
      return 1;
    case 4:
      return 1 - 0.55 * (incident.phaseElapsed / RAIN_PHASE_SECONDS(incident, 4));
    case 5:
      return 0.45 * (1 - incident.phaseElapsed / RAIN_PHASE_SECONDS(incident, 5));
    default:
      return 0;
  }
}

function RAIN_PHASE_SECONDS(incident: CityIncident, index: number): number {
  return Math.max(0.001, phasesFor(incident.type)[index]?.seconds ?? 1);
}

function phaseDuration(incident: CityIncident): number {
  const phases = phasesFor(incident.type);
  const def = phases[incident.phase];
  if (!def) return 0;
  // Uncovered fires spend longer escalating before anyone gets on top of them.
  const extra =
    incident.type === "fire" && def.status === "escalating" ? incident.extraSeconds : 0;
  return def.seconds + extra;
}

/**
 * Advances one incident by `dt` simulation seconds and applies its effects to the
 * city. Mutates `buildings` / `roads` in place, matching how the rest of the sim works.
 */
export function stepIncident(
  incident: CityIncident,
  ctx: IncidentContext,
  dt: number,
): StepResult {
  const result: StepResult = { structural: false, reportable: [], resolved: false };
  if (incident.status === "resolved") return result;

  const before = incident.timeline.length;
  incident.elapsed += dt;
  incident.phaseElapsed += dt;

  const phases = phasesFor(incident.type);

  // ── Phase advance ────────────────────────────────────────────────────────
  while (
    incident.phase < phases.length &&
    incident.phaseElapsed >= phaseDuration(incident)
  ) {
    incident.phaseElapsed -= phaseDuration(incident);
    incident.phase += 1;
    if (incident.phase < phases.length) {
      incident.status = phases[incident.phase].status;
      onPhaseEnter(incident, ctx, result);
    }
  }

  if (incident.phase >= phases.length) {
    resolveIncident(incident, ctx, result);
  } else {
    incident.status = phases[incident.phase].status;
    if (incident.type === "rain") {
      stepRain(incident, ctx, dt, result);
    } else {
      stepFire(incident, ctx, dt, result);
    }
  }

  // Severity always reflects what has actually happened so far.
  incident.severity = severityFor(incident.type, {
    damagedBuildings: incident.damagedBuildingIds.length,
    blockedRoads: incident.peakBlockedRoadCount,
    economicLoss: incident.economicLoss,
  });

  for (let i = before; i < incident.timeline.length; i++) {
    const entry = incident.timeline[i];
    if (entry.externalReportStatus === "pending") result.reportable.push(entry);
  }
  return result;
}

/** One-shot effects that fire the moment a phase begins. */
function onPhaseEnter(
  incident: CityIncident,
  ctx: IncidentContext,
  result: StepResult,
) {
  const status = incident.status;

  if (incident.type === "rain") {
    if (status === "responding") {
      // Peak impact: flood the low-lying roads and brown out part of the grid.
      const count =
        RAIN.minFloodedRoads +
        Math.floor(
          noise2(ctx.seed, incident.startedAt % 1000, 0x5a5a) *
            (RAIN.maxFloodedRoads - RAIN.minFloodedRoads + 1),
        );
      const flooded = pickFloodRoads(ctx.roads, ctx.terrain, ctx.seed, count);
      for (const tile of flooded) {
        tile.blocked = true;
        tile.blockedReason = "flood";
        tile.blockedByIncidentId = incident.id;
        incident.blockedRoadIds.push(tile.id);
      }
      if (flooded.length > 0) {
        result.structural = true;
        incident.peakBlockedRoadCount = Math.max(
          incident.peakBlockedRoadCount,
          incident.blockedRoadIds.length,
        );
        pushTimeline(
          incident,
          "ROAD_BLOCKED",
          `${flooded.length} low-lying road ${flooded.length === 1 ? "tile is" : "tiles are"} flooded and closed to traffic.`,
          ctx.now,
          true,
        );
      }

      const capacityLost = Math.round(
        countPlants(ctx.buildings) * POWER_PLANT_CAPACITY * RAIN.powerCapacityLossFactor,
      );
      if (capacityLost > 0) {
        incident.peakPowerCapacityLoss = capacityLost;
        pushTimeline(
          incident,
          "POWER_DISRUPTED",
          `Storm damage has cut ${capacityLost} MW of generating capacity.`,
          ctx.now,
          true,
        );
      }
    }

    if (status === "recovering") {
      reopenRoads(incident, ctx, result);
    }
  }

  if (incident.type === "fire") {
    const target = incident.targetBuildingId
      ? ctx.buildings.get(incident.targetBuildingId)
      : undefined;

    if (status === "active" && target) {
      target.status = "burning";
      target.outputMultiplier = 0;
      target.powered = false;
      target.incidentId = incident.id;
      target.temporarilyUninhabitable = true;
      result.structural = true;

      // Close the street outside the fire so responders own the block.
      const nearby = adjacentRoads(ctx.roads, target).filter((t) => !t.blocked);
      const closed = nearby.slice(0, 1);
      for (const tile of closed) {
        tile.blocked = true;
        tile.blockedReason = "incident";
        tile.blockedByIncidentId = incident.id;
        incident.blockedRoadIds.push(tile.id);
      }
      if (closed.length > 0) {
        incident.peakBlockedRoadCount = Math.max(
          incident.peakBlockedRoadCount,
          incident.blockedRoadIds.length,
        );
        pushTimeline(
          incident,
          "ROAD_BLOCKED",
          "The street beside the fire has been closed to traffic.",
          ctx.now,
          true,
        );
      }
      pushTimeline(
        incident,
        "POWER_DISRUPTED",
        "Power has been disconnected from the affected building.",
        ctx.now,
        true,
      );
    }

    if (status === "responding" && target) {
      dispatchResponder(incident, ctx, target, result);
    }

    if (status === "escalating" && target) {
      trySpread(incident, ctx, target, result);
    }

    if (status === "contained") {
      incident.containedAt = ctx.now;
      pushTimeline(
        incident,
        "INCIDENT_CONTAINED",
        "The fire is contained. Damage assessment has begun.",
        ctx.now,
        true,
      );
      // Flames out: burning buildings become damaged and start repairing.
      for (const id of incident.affectedBuildingIds) {
        const b = ctx.buildings.get(id);
        if (!b || b.status !== "burning") continue;
        settleDamage(b, incident);
        result.structural = true;
      }
    }

    if (status === "recovering") {
      reopenRoads(incident, ctx, result);
      if (incident.responder) incident.responder.returning = true;
    }
  }

  if (status !== "resolved") {
    // Suffixed with the phase index: every phase change is a distinct event, so
    // the ids stay unique and the timeline keys never collide.
    pushTimeline(
      incident,
      "INCIDENT_STATUS_CHANGED",
      phases_label(incident),
      ctx.now,
      false,
      String(incident.phase),
    );
  }
}

function phases_label(incident: CityIncident): string {
  return phasesFor(incident.type)[incident.phase]?.label ?? incident.status;
}

function countPlants(buildings: Map<string, Building>): number {
  let n = 0;
  for (const b of buildings.values()) {
    if (b.kind === "power" && b.status !== "zoned" && b.integrity > 0) n++;
  }
  return Math.max(1, n);
}

function reopenRoads(
  incident: CityIncident,
  ctx: IncidentContext,
  result: StepResult,
) {
  let reopened = 0;
  for (const tile of ctx.roads.values()) {
    if (tile.blockedByIncidentId !== incident.id) continue;
    tile.blocked = false;
    tile.blockedReason = undefined;
    tile.blockedByIncidentId = undefined;
    reopened++;
  }
  if (reopened > 0) {
    incident.economicLoss += reopened * RAIN.roadClearCost;
    result.structural = true;
    pushTimeline(
      incident,
      "ROADS_REOPENED",
      `Crews have cleared and reopened ${reopened} road ${reopened === 1 ? "tile" : "tiles"}.`,
      ctx.now,
      false,
      String(incident.phase),
    );
  }
}

// ── Rain ───────────────────────────────────────────────────────────────────

function stepRain(
  incident: CityIncident,
  ctx: IncidentContext,
  dt: number,
  result: StepResult,
) {
  incident.intensity = Math.max(0, Math.min(1, rainIntensity(incident)));

  const businesses: Building[] = [];
  for (const b of ctx.buildings.values()) {
    if (b.status === "zoned" || !isZone(b.kind)) continue;
    if (b.kind === "commercial" || b.kind === "industrial") businesses.push(b);
  }

  // Wet weather suppresses trade; the multiplier eases with storm intensity.
  const factor = 1 - (1 - RAIN.businessOutputFactor) * incident.intensity;
  for (const b of businesses) {
    if (b.status === "burning" || b.status === "closed") continue;
    b.outputMultiplier = factor;
    if (!incident.affectedBuildingIds.includes(b.id)) {
      incident.affectedBuildingIds.push(b.id);
    }
  }
  incident.peakAffectedBuildingCount = Math.max(
    incident.peakAffectedBuildingCount,
    incident.affectedBuildingIds.length,
  );

  // Real money: the tax the city is not collecting, plus drainage crews.
  const lostIncome = incident.baselineIncome * (1 - factor) * dt * 0.4;
  incident.economicLoss += lostIncome + RAIN.drainageCostPerTick * incident.intensity * dt * 0.4;

  incident.populationAffected = Math.round(
    ctx.stats.population * Math.min(0.85, incident.intensity * 0.8),
  );
  void result;
}

// ── Fire ───────────────────────────────────────────────────────────────────

function dispatchResponder(
  incident: CityIncident,
  ctx: IncidentContext,
  target: Building,
  result: StepResult,
) {
  if (incident.responder) return;
  const station = nearestStation(ctx.buildings, target, ctx.roads);
  if (!station) {
    pushTimeline(
      incident,
      "RESPONSE_UNAVAILABLE",
      "No fire station is able to respond. The fire will burn itself out.",
      ctx.now,
      false,
    );
    return;
  }

  const from = accessRoad(ctx.roads, station);
  const to = accessRoad(ctx.roads, target);
  if (!from || !to) return;

  // Emergency traffic may cross a closure; civilian traffic may not.
  const path = findPath(ctx.roads, from, to, { ignoreBlocked: true });
  if (!path || path.length === 0) {
    pushTimeline(
      incident,
      "RESPONSE_UNAVAILABLE",
      "No route from the fire station to the incident.",
      ctx.now,
      false,
    );
    return;
  }

  const responder: ResponderState = {
    stationId: station.id,
    path,
    leg: 0,
    t: 0,
    arrived: false,
    returning: false,
    done: false,
  };
  incident.responder = responder;
  incident.responseDispatchedAt = ctx.now;
  incident.economicLoss += FIRE.responseCost;
  pushTimeline(
    incident,
    "RESPONSE_DISPATCHED",
    `Emergency response dispatched from ${buildingLabel(station)}.`,
    ctx.now,
    true,
  );
  void result;
}

function trySpread(
  incident: CityIncident,
  ctx: IncidentContext,
  target: Building,
  result: StepResult,
) {
  const alreadySpread = incident.affectedBuildingIds.length - 1;
  if (alreadySpread >= FIRE.maxSpread) return;

  const chance = incident.withinCoverage
    ? FIRE.spreadChanceCovered
    : FIRE.spreadChanceUncovered;

  const neighbours = [...ctx.buildings.values()].filter(
    (b) =>
      b.id !== target.id &&
      !incident.affectedBuildingIds.includes(b.id) &&
      isFireEligible(b) &&
      tileDistance(b, target) <= FIRE.spreadRadius,
  );
  if (neighbours.length === 0) return;

  // Deterministic per incident and per candidate — same seed, same outcome.
  for (const b of neighbours) {
    if (incident.affectedBuildingIds.length - 1 >= FIRE.maxSpread) break;
    const roll = noise2(b.origin.x, b.origin.z, hash2(0, 0, incident.startedAt & 0xffff));
    if (roll > chance) {
      if (b.status === "operational") b.status = "threatened";
      continue;
    }
    b.status = "burning";
    b.outputMultiplier = 0;
    b.powered = false;
    b.incidentId = incident.id;
    b.temporarilyUninhabitable = true;
    incident.affectedBuildingIds.push(b.id);
    incident.populationAffected += Math.round(b.occupancy);
    incident.peakAffectedBuildingCount = Math.max(
      incident.peakAffectedBuildingCount,
      incident.affectedBuildingIds.length,
    );
    result.structural = true;
    pushTimeline(
      incident,
      "FIRE_SPREAD",
      `Fire spread to ${buildingLabel(b)}.`,
      ctx.now,
      true,
      b.id,
    );
  }
}

function stepFire(
  incident: CityIncident,
  ctx: IncidentContext,
  dt: number,
  result: StepResult,
) {
  // Move the responder along its route.
  const responder = incident.responder;
  if (responder && !responder.done) {
    advanceResponder(responder, dt);
  }

  const suppressing = responder?.arrived === true;
  const coverageFactor = incident.withinCoverage ? 1 : FIRE.uncoveredDamageFactor;
  const rate =
    FIRE.damagePerSecond *
    coverageFactor *
    (suppressing ? FIRE.suppressedDamageFactor : 1);

  incident.intensity = suppressing ? 0.5 : 1;

  let burning = 0;
  for (const id of incident.affectedBuildingIds) {
    const b = ctx.buildings.get(id);
    if (!b || b.status !== "burning") continue;
    burning++;
    const applied = Math.min(b.integrity, rate * dt);
    b.integrity -= applied;
    // Repair cost accrues from the damage that actually landed.
    incident.economicLoss += applied * FIRE.repairCostPerDamage;
    if (b.integrity <= 0.02) {
      b.integrity = 0.02;
    }
  }

  if (burning === 0) incident.intensity = Math.max(0, incident.intensity - dt);

  // Lost trade from every building that is offline.
  incident.economicLoss += incident.baselineIncome * 0.08 * dt * burning;
  void result;
}

function advanceResponder(responder: ResponderState, dt: number) {
  if (responder.arrived && !responder.returning) return;
  if (responder.done) return;

  responder.t += dt * FIRE.responderSpeed;
  while (responder.t >= 1) {
    responder.t -= 1;
    responder.leg += 1;
    if (responder.leg >= responder.path.length - 1) {
      responder.leg = Math.max(0, responder.path.length - 2);
      responder.t = 1;
      if (responder.returning) {
        responder.done = true;
      } else {
        responder.arrived = true;
      }
      return;
    }
  }
}

/** Turns a burning building into a damaged (or closed) one. */
function settleDamage(b: Building, incident: CityIncident) {
  const damage = 1 - b.integrity;
  b.temporarilyUninhabitable = false;
  b.repairSecondsLeft = FIRE.repairSeconds * Math.max(0.3, damage);

  if (damage >= FIRE.closedDamageThreshold) {
    b.status = "closed";
    b.outputMultiplier = 0;
  } else {
    b.status = "damaged";
    b.outputMultiplier = Math.max(0.25, b.integrity);
  }
  if (!incident.damagedBuildingIds.includes(b.id)) {
    incident.damagedBuildingIds.push(b.id);
  }
}

// ── Resolution ─────────────────────────────────────────────────────────────

function resolveIncident(
  incident: CityIncident,
  ctx: IncidentContext,
  result: StepResult,
) {
  if (incident.status === "resolved") return;

  reopenRoads(incident, ctx, result);

  for (const b of ctx.buildings.values()) {
    if (b.incidentId !== incident.id && !incident.affectedBuildingIds.includes(b.id)) {
      continue;
    }
    if (b.status === "burning") settleDamage(b, incident);
    if (b.status === "threatened") b.status = "operational";
    b.temporarilyUninhabitable = false;
    // Rain leaves no lasting damage — trade simply returns to normal.
    if (incident.type === "rain") {
      b.outputMultiplier = 1;
      b.incidentId = undefined;
    }
  }

  incident.status = "resolved";
  incident.resolvedAt = ctx.now;
  incident.intensity = 0;
  incident.happinessDelta =
    Math.round((ctx.stats.happiness - incident.baselineHappiness) * 10) / 10;
  incident.economicLoss = Math.round(incident.economicLoss);
  incident.responder = undefined;
  result.structural = true;
  result.resolved = true;

  pushTimeline(
    incident,
    "INCIDENT_RESOLVED",
    incident.type === "rain"
      ? "The storm has cleared. All roads are open and services are restored."
      : "Incident closed. Damaged buildings are under repair.",
    ctx.now,
    true,
  );
}

// ── Post-incident repair ───────────────────────────────────────────────────

/**
 * Runs every city tick regardless of whether an incident is active, so damaged
 * buildings keep recovering after the incident panel has cleared.
 */
export function stepRepairs(buildings: Map<string, Building>, dt: number): boolean {
  let changed = false;
  for (const b of buildings.values()) {
    if (b.repairSecondsLeft <= 0) continue;
    b.repairSecondsLeft = Math.max(0, b.repairSecondsLeft - dt);

    const progress = b.integrity;
    b.integrity = Math.min(1, b.integrity + dt * 0.014);

    if (b.repairSecondsLeft <= 0) {
      b.integrity = 1;
      b.outputMultiplier = 1;
      b.status = "operational";
      b.incidentId = undefined;
      b.temporarilyUninhabitable = false;
      changed = true;
    } else if (b.status === "closed" && b.integrity > FIRE.closedDamageThreshold) {
      // Enough of the structure is back for it to reopen at reduced capacity.
      b.status = "damaged";
      b.outputMultiplier = Math.max(0.25, b.integrity);
      changed = true;
    } else if (b.status === "damaged") {
      b.outputMultiplier = Math.max(0.25, b.integrity);
    }
    if (progress !== b.integrity) changed = changed || false;
  }
  return changed;
}
