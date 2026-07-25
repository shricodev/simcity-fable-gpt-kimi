import { Color } from "three";

export type SkyStop = {
  /** Hour of day, 0-24. */
  at: number;
  zenith: string;
  horizon: string;
  ground: string;
  fog: string;
  sun: string;
  sunIntensity: number;
  ambient: string;
  ambientIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  /** 0 = full day, 1 = full night. Drives windows, streetlights, stars. */
  night: number;
  /** Sun elevation in degrees above the horizon. */
  elevation: number;
  exposure: number;
};

/**
 * Hand-picked ramp. Dawn and dusk are deliberately short and saturated so the
 * transition reads as an event; midday is clean and neutral; night stays legible.
 */
export const SKY_RAMP: SkyStop[] = [
  {
    at: 0,
    zenith: "#0b1830",
    horizon: "#1d3552",
    ground: "#14202f",
    fog: "#22364f",
    sun: "#caddff",
    sunIntensity: 0.95,
    ambient: "#6f8ec6",
    ambientIntensity: 1.15,
    hemiSky: "#41689f",
    hemiGround: "#161f2c",
    hemiIntensity: 0.95,
    night: 1,
    elevation: -18,
    exposure: 1.4,
  },
  {
    at: 5.2,
    zenith: "#152a45",
    horizon: "#4a4463",
    ground: "#1b2130",
    fog: "#33354e",
    sun: "#c79cbe",
    sunIntensity: 1.2,
    ambient: "#8090bb",
    ambientIntensity: 1.12,
    hemiSky: "#54779f",
    hemiGround: "#20262f",
    hemiIntensity: 0.95,
    night: 0.82,
    elevation: -4,
    exposure: 1.22,
  },
  {
    at: 6.6,
    zenith: "#3d6ea8",
    horizon: "#f0a271",
    ground: "#4a3b3a",
    fog: "#c2896f",
    sun: "#ffb476",
    sunIntensity: 2.9,
    ambient: "#8d9dbd",
    ambientIntensity: 0.82,
    hemiSky: "#77a3d4",
    hemiGround: "#3a3128",
    hemiIntensity: 0.7,
    night: 0.34,
    elevation: 7,
    exposure: 1.0,
  },
  {
    at: 9,
    zenith: "#3f88d4",
    horizon: "#a9d3ef",
    ground: "#6f7f74",
    fog: "#b3d0e4",
    sun: "#ffe3bd",
    sunIntensity: 4.3,
    ambient: "#9db9d8",
    ambientIntensity: 1.25,
    hemiSky: "#9cc7ef",
    hemiGround: "#5c6a52",
    hemiIntensity: 1.45,
    night: 0,
    elevation: 38,
    exposure: 0.96,
  },
  {
    at: 13,
    zenith: "#2f7fd0",
    horizon: "#bcdcf2",
    ground: "#7a8a78",
    fog: "#c2dcee",
    sun: "#fff3dd",
    sunIntensity: 4.6,
    ambient: "#a8c3de",
    ambientIntensity: 1.32,
    hemiSky: "#a8d0f2",
    hemiGround: "#66735a",
    hemiIntensity: 1.55,
    night: 0,
    elevation: 62,
    exposure: 0.94,
  },
  {
    at: 17,
    zenith: "#3a80c9",
    horizon: "#d8cfae",
    ground: "#7d7f68",
    fog: "#c9cdb4",
    sun: "#ffdfa8",
    sunIntensity: 4.1,
    ambient: "#a4b5cc",
    ambientIntensity: 1.2,
    hemiSky: "#9cc2e6",
    hemiGround: "#63684f",
    hemiIntensity: 1.38,
    night: 0,
    elevation: 30,
    exposure: 0.97,
  },
  {
    at: 19.2,
    zenith: "#2c4a7d",
    horizon: "#e78b5c",
    ground: "#4d3b34",
    fog: "#b0745f",
    sun: "#ff9b52",
    sunIntensity: 2.8,
    ambient: "#8e96b8",
    ambientIntensity: 0.8,
    hemiSky: "#6a8cc4",
    hemiGround: "#3a2f26",
    hemiIntensity: 0.68,
    night: 0.4,
    elevation: 5,
    exposure: 1.02,
  },
  {
    at: 20.6,
    zenith: "#101f3d",
    horizon: "#5a4165",
    ground: "#20202e",
    fog: "#3d3552",
    sun: "#bb8ac9",
    sunIntensity: 1.2,
    ambient: "#8290bb",
    ambientIntensity: 1.12,
    hemiSky: "#4e6c9f",
    hemiGround: "#20262f",
    hemiIntensity: 0.95,
    night: 0.85,
    elevation: -5,
    exposure: 1.22,
  },
  {
    at: 24,
    zenith: "#0b1830",
    horizon: "#1d3552",
    ground: "#14202f",
    fog: "#22364f",
    sun: "#caddff",
    sunIntensity: 0.95,
    ambient: "#6f8ec6",
    ambientIntensity: 1.15,
    hemiSky: "#41689f",
    hemiGround: "#161f2c",
    hemiIntensity: 0.95,
    night: 1,
    elevation: -18,
    exposure: 1.4,
  },
];

export type SkyState = {
  /** 0 = clear, 1 = full storm. Written by SkyProvider, read by every renderer. */
  storm: number;
  zenith: Color;
  horizon: Color;
  ground: Color;
  fog: Color;
  sun: Color;
  sunIntensity: number;
  ambient: Color;
  ambientIntensity: number;
  hemiSky: Color;
  hemiGround: Color;
  hemiIntensity: number;
  night: number;
  elevation: number;
  exposure: number;
};

const scratchA = new Color();
const scratchB = new Color();

function lerpColorInto(target: Color, a: string, b: string, t: number) {
  scratchA.set(a).convertSRGBToLinear();
  scratchB.set(b).convertSRGBToLinear();
  target.copy(scratchA).lerp(scratchB, t);
}

export function createSkyState(): SkyState {
  return {
    storm: 0,
    zenith: new Color(),
    horizon: new Color(),
    ground: new Color(),
    fog: new Color(),
    sun: new Color(),
    sunIntensity: 1,
    ambient: new Color(),
    ambientIntensity: 1,
    hemiSky: new Color(),
    hemiGround: new Color(),
    hemiIntensity: 1,
    night: 0,
    elevation: 45,
    exposure: 1,
  };
}

/** Samples the ramp at an hour (0-24) into a reusable object — allocation free. */
export function sampleSky(hour: number, out: SkyState): SkyState {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < SKY_RAMP.length - 2 && SKY_RAMP[i + 1].at <= h) i++;
  const a = SKY_RAMP[i];
  const b = SKY_RAMP[i + 1];
  const span = b.at - a.at;
  const raw = span <= 0 ? 0 : (h - a.at) / span;
  const t = raw * raw * (3 - 2 * raw); // smoothstep

  lerpColorInto(out.zenith, a.zenith, b.zenith, t);
  lerpColorInto(out.horizon, a.horizon, b.horizon, t);
  lerpColorInto(out.ground, a.ground, b.ground, t);
  lerpColorInto(out.fog, a.fog, b.fog, t);
  lerpColorInto(out.sun, a.sun, b.sun, t);
  lerpColorInto(out.ambient, a.ambient, b.ambient, t);
  lerpColorInto(out.hemiSky, a.hemiSky, b.hemiSky, t);
  lerpColorInto(out.hemiGround, a.hemiGround, b.hemiGround, t);

  out.sunIntensity = a.sunIntensity + (b.sunIntensity - a.sunIntensity) * t;
  out.ambientIntensity =
    a.ambientIntensity + (b.ambientIntensity - a.ambientIntensity) * t;
  out.hemiIntensity = a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * t;
  out.night = a.night + (b.night - a.night) * t;
  out.elevation = a.elevation + (b.elevation - a.elevation) * t;
  out.exposure = a.exposure + (b.exposure - a.exposure) * t;
  return out;
}

/** Terrain vertex palette. sRGB hex; converted to linear at build time. */
export const TERRAIN_COLORS = {
  grassA: "#7fa657",
  grassB: "#6f9a4e",
  grassC: "#8cb063",
  sand: "#d9c79a",
  sandWet: "#c3ad7f",
  plaza: "#b9b3a4",
  parkGrass: "#79b05a",
  dirt: "#a08a63",
} as const;

export const WATER_COLORS = {
  shallow: "#3f8fa6",
  deep: "#1c4b66",
  night: "#1d4767",
} as const;

export const ZONE_COLORS: Record<string, string> = {
  residential: "#5fd08a",
  commercial: "#55a8f5",
  industrial: "#efb047",
  park: "#7ed957",
  power: "#ffd166",
  fire: "#ef6560",
  road: "#9db0c4",
};

export const PLACEMENT_COLORS = {
  valid: "#79e6c0",
  invalid: "#e8807c",
} as const;

export const NIGHT_LIGHT = {
  window: "#ffd9a2",
  street: "#ffdca8",
  headlight: "#fff3d6",
} as const;
