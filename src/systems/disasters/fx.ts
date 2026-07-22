/**
 * Per-frame disaster visual state — module singletons in the style of `atmo`.
 * Written by the incident engine (sim tick), read by render loops. Never put
 * this data in React state.
 */

export const stormFx = {
  /** 0..1 rainfall intensity (drives particles, lighting, traffic). */
  intensity: 0,
  /** 0..1 ground wetness — lags intensity, dries slowly. */
  wetness: 0,
  /** Lightning flash factor; set to 1 by the engine, decayed by the renderer. */
  lightning: 0,
  /** Traffic speed multiplier applied to ambient cars. */
  trafficMult: 1,
  /** Tile indices currently flooded (for puddle decals + cones). */
  floodTiles: [] as number[],
};

export interface FireSite {
  buildingId: string;
  /** World position of the flame anchor. */
  x: number;
  y: number;
  z: number;
  /** 0..1 flame intensity (ramps in, decays during suppression). */
  intensity: number;
  /** 0..1 smoke intensity (lingers after flames die). */
  smoke: number;
}

export const fireFx = {
  sites: [] as FireSite[],
};

export function getFireSite(buildingId: string): FireSite | undefined {
  return fireFx.sites.find((s) => s.buildingId === buildingId);
}

/**
 * Simulation modifiers applied by disasters, read by runEconomyTick.
 * `lossAccumulator.pending` collects real suppressed income / extra costs;
 * the engine drains it into the active incident's economicLoss.
 */
export const disasterModifiers = {
  powerCapacityMult: 1,
  commerceIncomeMult: 1,
  happinessPenalty: 0,
  happinessLabel: "",
  stormActive: false,
};

export const lossAccumulator = { pending: 0 };

export function recordLoss(amount: number) {
  if (amount > 0) lossAccumulator.pending += amount;
}

export function resetDisasterFx() {
  stormFx.intensity = 0;
  stormFx.wetness = 0;
  stormFx.lightning = 0;
  stormFx.trafficMult = 1;
  stormFx.floodTiles = [];
  fireFx.sites = [];
  disasterModifiers.powerCapacityMult = 1;
  disasterModifiers.commerceIncomeMult = 1;
  disasterModifiers.happinessPenalty = 0;
  disasterModifiers.happinessLabel = "";
  disasterModifiers.stormActive = false;
  lossAccumulator.pending = 0;
}
