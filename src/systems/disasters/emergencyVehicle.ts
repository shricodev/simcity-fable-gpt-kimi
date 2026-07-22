import * as THREE from "three";
import { DISASTER } from "@/config/disasters";
import { GRID } from "@/config/constants";
import { idx, inBounds } from "@/lib/grid";
import { bfsPath } from "@/lib/roadGraph";
import { advanceMover, type PathMover } from "@/systems/traffic";
import { useGameStore } from "@/store/gameStore";

export type EmergencyPhase = "toScene" | "onScene" | "returning";

export interface EmergencyUnit extends PathMover {
  active: boolean;
  phase: EmergencyPhase;
  homeIdx: number;
  sceneIdx: number;
}

export const emergencyUnit: EmergencyUnit = {
  active: false,
  phase: "toScene",
  homeIdx: -1,
  sceneIdx: -1,
  path: [],
  seg: 0,
  t: 0,
  speed: DISASTER.fire.vehicleSpeed,
  pos: new THREE.Vector3(),
  quat: new THREE.Quaternion(),
};

/** Nearest unblocked road tile within `radius` of a building footprint. */
export function nearestRoadTile(bx: number, bz: number, w: number, d: number, radius = 2): number {
  const s = useGameStore.getState();
  let best = -1;
  let bestDist = Infinity;
  for (let z = bz - radius; z < bz + d + radius; z++) {
    for (let x = bx - radius; x < bx + w + radius; x++) {
      if (!inBounds(x, z)) continue;
      const i = idx(x, z);
      const t = s.tiles[i];
      if (t.kind !== "road" || t.blocked) continue;
      const dx = Math.max(bx - x, 0, x - (bx + w - 1));
      const dz = Math.max(bz - z, 0, z - (bz + d - 1));
      const dist = dx + dz;
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
  }
  return best;
}

export interface DispatchResult {
  ok: boolean;
  stationId?: string;
  routeLength?: number;
}

/**
 * Route the engine from the nearest reachable fire station to `sceneIdx`
 * (a cordoned road tile the unit is allowed to enter).
 */
export function dispatchEmergency(sceneIdx: number): DispatchResult {
  const s = useGameStore.getState();
  const tx = sceneIdx % GRID;
  const tz = Math.floor(sceneIdx / GRID);
  const stations = Object.values(s.buildings)
    .filter((b) => b.kind === "fire")
    .sort((a, b) => Math.abs(a.x - tx) + Math.abs(a.z - tz) - (Math.abs(b.x - tx) + Math.abs(b.z - tz)));

  for (const st of stations) {
    const homeIdx = nearestRoadTile(st.x, st.z, st.w, st.d, 2);
    if (homeIdx < 0) continue;
    const path = bfsPath(s.tiles, homeIdx, sceneIdx, sceneIdx);
    if (!path) continue;
    emergencyUnit.active = true;
    emergencyUnit.phase = "toScene";
    emergencyUnit.homeIdx = homeIdx;
    emergencyUnit.sceneIdx = sceneIdx;
    emergencyUnit.path = path;
    emergencyUnit.seg = 0;
    emergencyUnit.t = 0;
    return { ok: true, stationId: st.id, routeLength: path.length };
  }
  return { ok: false };
}

/** Advance the unit; returns "arrived" exactly once when it reaches the scene. */
export function tickEmergency(simDt: number): "arrived" | null {
  if (!emergencyUnit.active || simDt <= 0) return null;
  if (emergencyUnit.phase === "toScene") {
    if (!advanceMover(emergencyUnit, simDt)) {
      emergencyUnit.phase = "onScene";
      return "arrived";
    }
  } else if (emergencyUnit.phase === "returning") {
    if (!advanceMover(emergencyUnit, simDt)) emergencyUnit.active = false;
  }
  return null;
}

/** Send the unit home along real roads; despawn if no route exists. */
export function beginReturn() {
  if (!emergencyUnit.active || emergencyUnit.phase === "returning") return;
  const s = useGameStore.getState();
  const cur = emergencyUnit.path[emergencyUnit.path.length - 1] ?? emergencyUnit.sceneIdx;
  const path = bfsPath(s.tiles, cur, emergencyUnit.homeIdx, cur);
  if (!path || path.length < 2) {
    emergencyUnit.active = false;
    return;
  }
  emergencyUnit.phase = "returning";
  emergencyUnit.path = path;
  emergencyUnit.seg = 0;
  emergencyUnit.t = 0;
}

export function resetEmergency() {
  emergencyUnit.active = false;
  emergencyUnit.path = [];
  emergencyUnit.seg = 0;
  emergencyUnit.t = 0;
}
