"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  Color,
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";
import { GRID, TRAFFIC } from "../config/balance";
import { RAIN } from "../config/disasters";
import { VEHICLE_IDS } from "../assets/registry";
import { useAssetBundle } from "../assets/useAssets";
import { findPath, tileKey, type RoadMap } from "../sim/roadGraph";
import { speedMultiplier, useGame } from "../state/store";
import { useSkyState } from "./SkyContext";
import { radialGlowTexture } from "./glow";
import { RESPONDER_ASSET_ID } from "./Responder";

type Vehicle = {
  model: number;
  path: Array<{ x: number; z: number }>;
  leg: number;
  t: number;
  speed: number;
  lane: number;
  /** Fades in on spawn and out when its route dies, so cars never pop. */
  alpha: number;
  dying: boolean;
  heading: number;
  x: number;
  z: number;
};

const matrix = new Matrix4();
const position = new Vector3();
const quaternion = new Quaternion();
const euler = new Euler();
const scaleVec = new Vector3();
const tint = new Color();

function randomRoad(roads: RoadMap, rnd: () => number) {
  const size = roads.size;
  if (size === 0) return null;
  let i = Math.floor(rnd() * size);
  for (const tile of roads.values()) {
    if (i-- <= 0) return tile;
  }
  return null;
}

function assignRoute(
  v: Vehicle,
  roads: RoadMap,
  rnd: () => number,
  origin?: { x: number; z: number },
): boolean {
  const from =
    origin ?? (v.path.length > 0 ? v.path[v.path.length - 1] : randomRoad(roads, rnd));
  if (!from) return false;
  const fromTile = roads.get(tileKey(from.x, from.z));
  if (!fromTile) return false;

  for (let attempt = 0; attempt < 6; attempt++) {
    const to = randomRoad(roads, rnd);
    if (!to) return false;
    const dist = Math.abs(to.x - from.x) + Math.abs(to.z - from.z);
    if (dist < 5) continue;
    const path = findPath(roads, from, to);
    if (path && path.length > 2) {
      v.path = path;
      v.leg = 0;
      v.t = 0;
      return true;
    }
  }
  return false;
}

/**
 * Vehicles live entirely in a ref array and are written straight into instanced
 * matrices. Nothing here touches React state, so 30 cars cost zero renders.
 */
export function Traffic() {
  const bundle = useAssetBundle();
  const sky = useSkyState();
  const structureVersion = useGame((s) => s.structureVersion);

  const vehicles = useRef<Vehicle[]>([]);
  const meshes = useRef<Array<InstancedMesh | null>>([]);
  const headlights = useRef<InstancedMesh>(null);
  const rnd = useRef(() => Math.random());

  const models = useMemo(
    () =>
      VEHICLE_IDS.filter((id) => bundle[id] && id !== RESPONDER_ASSET_ID).map(
        (id) => bundle[id],
      ),
    [bundle],
  );

  /**
   * The road network changed: a tile was bulldozed, or a disaster closed one.
   * Any car whose remaining route crosses a gone-or-closed tile is rerouted from
   * where it currently is. Only a car with nowhere left to go fades out — that is
   * what makes a flooded street read as a detour rather than a cull.
   */
  useEffect(() => {
    const roads = useGame.getState().roads;
    for (const v of vehicles.current) {
      if (v.dying) continue;
      const remaining = v.path.slice(v.leg);
      const passable = remaining.every((p) => {
        const tile = roads.get(tileKey(p.x, p.z));
        return tile !== undefined && !tile.blocked;
      });
      if (passable) continue;

      // Fall back to the last tile the car has actually reached.
      const here = v.path[Math.min(v.leg, v.path.length - 1)];
      const hereTile = here ? roads.get(tileKey(here.x, here.z)) : undefined;
      if (!hereTile || hereTile.blocked) {
        v.dying = true;
        continue;
      }
      v.path = [here];
      v.leg = 0;
      v.t = 0;
      if (!assignRoute(v, roads, rnd.current, here)) v.dying = true;
    }
  }, [structureVersion]);

  useFrame((_, rawDelta) => {
    const state = useGame.getState();
    const roads = state.roads;
    // Wet roads slow everyone down. Folding it into `speed` covers both the
    // advance and the turn rate in one place.
    const incident = state.incident;
    const weatherScale =
      incident && incident.type === "rain" && incident.status !== "resolved"
        ? 1 - (1 - RAIN.trafficSpeedFactor) * incident.intensity
        : 1;
    const speed = speedMultiplier(state.time.speed) * weatherScale;
    const delta = Math.min(rawDelta, 0.1);
    const list = vehicles.current;

    // Target fleet size scales with the city.
    const target = Math.max(
      0,
      Math.min(
        TRAFFIC.maxVehicles,
        Math.max(
          roads.size > 6 ? TRAFFIC.minVehicles : 0,
          Math.round(
            roads.size / TRAFFIC.roadTilesPerVehicle +
              state.stats.population / TRAFFIC.populationPerVehicle,
          ),
        ),
      ),
    );

    if (models.length > 0) {
      while (list.length < target) {
        const seat = randomRoad(roads, rnd.current);
        if (!seat) break;
        const v: Vehicle = {
          model: Math.floor(rnd.current() * models.length),
          path: [{ x: seat.x, z: seat.z }],
          leg: 0,
          t: 0,
          speed:
            TRAFFIC.speedMin +
            rnd.current() * (TRAFFIC.speedMax - TRAFFIC.speedMin),
          lane: rnd.current() > 0.5 ? 1 : -1,
          alpha: 0,
          dying: false,
          heading: 0,
          x: seat.x,
          z: seat.z,
        };
        if (!assignRoute(v, roads, rnd.current)) break;
        list.push(v);
      }
      while (list.length > target) {
        const v = list[list.length - 1];
        if (v.alpha <= 0.02) list.pop();
        else {
          v.dying = true;
          break;
        }
      }
    }

    // ── Advance ───────────────────────────────────────────────────────────
    for (let i = list.length - 1; i >= 0; i--) {
      const v = list[i];

      v.alpha = v.dying
        ? Math.max(0, v.alpha - delta * 2.2)
        : Math.min(1, v.alpha + delta * 2.2);
      if (v.dying && v.alpha <= 0.001) {
        list.splice(i, 1);
        continue;
      }

      if (speed > 0 && v.path.length > 1) {
        v.t += delta * v.speed * speed;
        while (v.t >= 1) {
          v.t -= 1;
          v.leg++;
          if (v.leg >= v.path.length - 1) {
            if (!assignRoute(v, roads, rnd.current)) {
              v.dying = true;
              v.leg = Math.max(0, v.path.length - 2);
              v.t = 0;
              break;
            }
          }
        }
      }

      const a = v.path[Math.min(v.leg, v.path.length - 1)];
      const b = v.path[Math.min(v.leg + 1, v.path.length - 1)];
      if (!a || !b) continue;
      // A stranded car (its road was demolished) fades out instead of teleporting.
      if (!roads.has(tileKey(a.x, a.z))) {
        v.dying = true;
      }

      const t = v.path.length > 1 ? v.t : 0;
      const px = a.x + (b.x - a.x) * t;
      const pz = a.z + (b.z - a.z) * t;

      // Lane offset perpendicular to travel, eased through corners so cars sweep
      // round junctions rather than snapping across them.
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      const targetHeading = Math.atan2(dx, dz);

      v.x = px + nx * TRAFFIC.laneOffset * v.lane;
      v.z = pz + nz * TRAFFIC.laneOffset * v.lane;

      let diff = targetHeading - v.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      v.heading += diff * Math.min(1, delta * 12 * Math.max(1, speed));
    }

    // ── Write instance buffers ────────────────────────────────────────────
    const night = sky.current.night;
    for (let m = 0; m < models.length; m++) {
      const mesh = meshes.current[m];
      if (!mesh) continue;
      let count = 0;
      for (const v of list) {
        if (v.model !== m || v.alpha <= 0.001) continue;
        position.set(v.x - GRID.half, 0.02, v.z - GRID.half);
        euler.set(0, v.heading, 0);
        quaternion.setFromEuler(euler);
        const s = TRAFFIC.scale * (0.55 + 0.45 * v.alpha);
        scaleVec.set(s, s * v.alpha, s);
        matrix.compose(position, quaternion, scaleVec);
        mesh.setMatrixAt(count, matrix);
        count++;
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }

    // Headlight pools on the road ahead of each car, only after dusk.
    const hl = headlights.current;
    if (hl) {
      let count = 0;
      if (night > 0.25) {
        for (const v of list) {
          if (v.alpha <= 0.2) continue;
          const fx = Math.sin(v.heading);
          const fz = Math.cos(v.heading);
          position.set(
            v.x - GRID.half + fx * 0.34,
            0.028,
            v.z - GRID.half + fz * 0.34,
          );
          euler.set(-Math.PI / 2, 0, 0);
          quaternion.setFromEuler(euler);
          const s = 0.19 * v.alpha;
          scaleVec.set(s, s, s);
          matrix.compose(position, quaternion, scaleVec);
          hl.setMatrixAt(count, matrix);
          tint.setRGB(1, 0.86, 0.6).multiplyScalar(((night - 0.25) / 0.75) * 0.8);
          hl.setColorAt(count, tint);
          count++;
        }
      }
      hl.count = count;
      hl.instanceMatrix.needsUpdate = true;
      if (hl.instanceColor) hl.instanceColor.needsUpdate = true;
    }
  });

  if (models.length === 0) return null;

  return (
    <group>
      {models.map((asset, i) => (
        <instancedMesh
          key={asset.def.id}
          ref={(m) => {
            meshes.current[i] = m;
            if (m) m.instanceMatrix.setUsage(DynamicDrawUsage);
          }}
          args={[asset.geometry, asset.material, TRAFFIC.maxVehicles]}
          castShadow
          frustumCulled={false}
        />
      ))}
      <instancedMesh
        ref={headlights}
        args={[undefined, undefined, TRAFFIC.maxVehicles]}
        frustumCulled={false}
        renderOrder={4}
      >
        <planeGeometry args={[2, 2]} />
        <meshBasicMaterial
          map={radialGlowTexture()}
          transparent
          opacity={0.6}
          depthWrite={false}
          toneMapped={false}
          blending={AdditiveBlending}
        />
      </instancedMesh>
    </group>
  );
}
