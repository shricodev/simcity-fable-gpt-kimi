export const CITY_NAME = "Rivermont";
export const GRID = 36;
export const TILE = 2;
export const HALF = ((GRID - 1) / 2) * TILE;

export const DAY_LENGTH_SECONDS = 200; // sim-seconds per full day at 1x
export const DEV_TICK = 1; // sim-seconds
export const ECON_TICK = 3; // sim-seconds

export const MAX_CARS = 45;
export const MIN_CARS = 18;

export const DPR_RANGE: [number, number] = [1, 1.75];

export interface CameraPreset {
  target: [number, number, number];
  azimuth: number;
  polar: number;
  zoom: number;
}

// Isometric-ish framing. Targets are world coords derived from the starter layout.
export const CAMERA_PRESETS: Record<string, CameraPreset> = {
  overview: { target: [-5, 0, -6], azimuth: Math.PI / 4, polar: 0.96, zoom: 22 },
  downtown: { target: [-9, 0, -13], azimuth: Math.PI / 4 + 0.2, polar: 0.9, zoom: 46 },
  residential: { target: [-25, 0, -5], azimuth: Math.PI / 4 - 0.25, polar: 0.9, zoom: 42 },
  industrial: { target: [12, 0, -9], azimuth: Math.PI / 4 + 0.5, polar: 0.9, zoom: 40 },
  waterfront: { target: [22, 0, -9], azimuth: Math.PI / 2 + 0.4, polar: 1.0, zoom: 34 },
};
export const DEFAULT_PRESET = "overview";
