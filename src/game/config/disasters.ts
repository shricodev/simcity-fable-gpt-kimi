/**
 * Every disaster tuning number lives here, the same way `balance.ts` owns the city's
 * economy. Nothing disaster-numeric should be hard-coded in a component or in the
 * incident lifecycle.
 *
 * Phase durations are in *simulation seconds* and are consumed by the incident
 * stepper, which is driven from the city tick — so pause and simulation speed apply
 * automatically. External (Slack) reporting is deliberately NOT time-driven; it is
 * driven by discrete phase transitions, so running at 3x cannot produce message spam.
 */

import type { DisasterType, IncidentSeverity, IncidentStatus } from "../state/types";

export type PhaseDef = {
  /** Lifecycle status this phase maps to. */
  status: IncidentStatus;
  /** Short label for the incident panel. */
  label: string;
  /** Simulation seconds this phase lasts. */
  seconds: number;
};

/** ~48 s end to end at 1x — short enough to demonstrate, long enough to read. */
export const RAIN_PHASES: PhaseDef[] = [
  { status: "detected", label: "Storm front detected", seconds: 4 },
  { status: "active", label: "Rain beginning", seconds: 7 },
  { status: "escalating", label: "Heavy rainfall", seconds: 9 },
  { status: "responding", label: "Peak impact", seconds: 12 },
  { status: "contained", label: "Rain weakening", seconds: 7 },
  { status: "recovering", label: "Drainage and recovery", seconds: 9 },
];

/** ~55 s end to end at 1x. */
export const FIRE_PHASES: PhaseDef[] = [
  { status: "detected", label: "Fire detected", seconds: 4 },
  { status: "active", label: "Building burning", seconds: 8 },
  { status: "responding", label: "Emergency response dispatched", seconds: 10 },
  { status: "escalating", label: "Fire escalating", seconds: 10 },
  { status: "contained", label: "Suppression underway", seconds: 12 },
  { status: "recovering", label: "Damage assessment", seconds: 11 },
];

export function phasesFor(type: DisasterType): PhaseDef[] {
  return type === "rain" ? RAIN_PHASES : FIRE_PHASES;
}

export function totalDuration(type: DisasterType): number {
  return phasesFor(type).reduce((sum, p) => sum + p.seconds, 0);
}

export const RAIN = {
  /** Traffic moves at this fraction of normal speed at peak rainfall. */
  trafficSpeedFactor: 0.55,
  /** Roads flooded at peak. Kept small so the city stays playable. */
  minFloodedRoads: 1,
  maxFloodedRoads: 3,
  /** Fraction of total generating capacity knocked out at peak. */
  powerCapacityLossFactor: 0.2,
  /** Commercial/industrial output multiplier while the storm is at its worst. */
  businessOutputFactor: 0.72,
  /** Happiness points subtracted at peak, eased in and out with intensity. */
  happinessPenalty: 9,
  /** Money lost per economy tick at peak, on top of the tax the city stops earning. */
  drainageCostPerTick: 34,
  /** One-off cost to clear each flooded road during recovery. */
  roadClearCost: 260,
} as const;

export const FIRE = {
  /** Damage added to the burning building per simulation second, before suppression. */
  damagePerSecond: 0.021,
  /** Damage rate multiplier once the responder is on scene. */
  suppressedDamageFactor: 0.12,
  /** Outside fire-station coverage everything burns harder and longer. */
  uncoveredDamageFactor: 1.65,
  /** Extra simulation seconds the escalation phase runs without coverage. */
  uncoveredExtraSeconds: 8,
  /** Chance a neighbour ignites during escalation, per eligible neighbour. */
  spreadChanceCovered: 0.22,
  spreadChanceUncovered: 0.55,
  /** Hard cap on secondary buildings — a demo fire must never eat the city. */
  maxSpread: 2,
  /** Tiles searched around the target for spread candidates. */
  spreadRadius: 2,
  /** Happiness points subtracted while a fire burns. */
  happinessPenalty: 12,
  /** Flat cost of running the emergency response, charged once on dispatch. */
  responseCost: 1_200,
  /** Repair cost is this much per damage point (0-1) per affected building. */
  repairCostPerDamage: 4_800,
  /** Damage at or above this leaves the building closed until it is repaired. */
  closedDamageThreshold: 0.55,
  /** Simulation seconds of post-incident repair before a damaged building reopens. */
  repairSeconds: 45,
  /** Responder speed in tiles/second at 1x — a little faster than civilian traffic. */
  responderSpeed: 2.1,
} as const;

/** Severity is derived from measured impact, never assigned arbitrarily. */
export function severityFor(
  type: DisasterType,
  impact: { damagedBuildings: number; blockedRoads: number; economicLoss: number },
): IncidentSeverity {
  const score =
    impact.damagedBuildings * 2 +
    impact.blockedRoads +
    Math.min(6, impact.economicLoss / 2_500);
  if (score >= 8) return "critical";
  if (score >= 5) return "high";
  if (score >= 2.5) return "moderate";
  return type === "fire" ? "moderate" : "low";
}

export const SEVERITY_LABEL: Record<IncidentSeverity, string> = {
  low: "Low",
  moderate: "Moderate",
  high: "High",
  critical: "Critical",
};

export const DISASTER_LABEL: Record<DisasterType, string> = {
  rain: "Heavy Rain",
  fire: "Building Fire",
};

/**
 * External reporting: only these transitions are worth a Slack message. Everything
 * else stays in the in-game timeline. This whitelist is what keeps a normal incident
 * to roughly 5-7 messages regardless of simulation speed.
 */
export const REPORTABLE_EVENTS = [
  "INCIDENT_STARTED",
  "ROAD_BLOCKED",
  "POWER_DISRUPTED",
  "RESPONSE_DISPATCHED",
  "FIRE_SPREAD",
  "BUILDING_DAMAGED",
  "INCIDENT_CONTAINED",
  "INCIDENT_RESOLVED",
] as const;

export type ReportableEventType = (typeof REPORTABLE_EVENTS)[number];

/** Minimum wall-clock gap between outbound reports, to smooth bursts at 3x speed. */
export const REPORT_MIN_INTERVAL_MS = 1_200;
