"use client";

import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { ASSETS } from "../assets";
import { findPath, reachableKeys } from "../city/roads";
import { parseKey, tileToWorld, worldToTile, key } from "../city/grid";
import { BALANCE, SPEED_MULTIPLIERS } from "../constants";
import { mulberry32 } from "../rng";
import { useCityStore } from "../store";
import { dayNight } from "./textures";

interface Car {
  id: number;
  obj: THREE.Group;
  points: THREE.Vector3[];
  cum: number[];
  total: number;
  dist: number;
  speed: number;
  pathKeys: string[];
  born: number;
  variant: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const tmpV = new THREE.Vector3();
const tmpT = new THREE.Vector3();

/** Mutable car world outside React (one TrafficLayer instance). */
const carStore = {
  cars: [] as Car[],
  nextId: 1,
  lastSeed: -1,
};
const randRef = { current: mulberry32(1) as () => number };

let carLightMats: { head: THREE.MeshBasicMaterial; tail: THREE.MeshBasicMaterial } | null = null;
function getCarLightMaterials() {
  if (!carLightMats) {
    carLightMats = {
      head: new THREE.MeshBasicMaterial({
        color: "#fff6d8",
        transparent: true,
        opacity: 0,
        toneMapped: false,
      }),
      tail: new THREE.MeshBasicMaterial({
        color: "#ff4d3d",
        transparent: true,
        opacity: 0,
        toneMapped: false,
      }),
    };
  }
  return carLightMats;
}

function buildRoute(
  roads: ReturnType<typeof useCityStore.getState>["roads"],
  rand: () => number,
  fromKey?: string,
): { points: THREE.Vector3[]; keys: string[] } | null {
  const allKeys = Object.keys(roads);
  if (allKeys.length < 2) return null;
  let start = fromKey && roads[fromKey] ? fromKey : allKeys[Math.floor(rand() * allKeys.length)];
  let reach = reachableKeys(roads, start);
  if (reach.length < 2) {
    start = allKeys[Math.floor(rand() * allKeys.length)];
    reach = reachableKeys(roads, start);
    if (reach.length < 2) return null;
  }
  let dest = start;
  for (let tries = 0; tries < 6 && dest === start; tries++) {
    dest = reach[Math.floor(rand() * reach.length)];
  }
  if (dest === start) return null;
  const path = findPath(roads, start, dest);
  if (!path || path.length < 2) return null;

  // waypoints with right-hand lane offset
  const pts: THREE.Vector3[] = path.map((k) => {
    const [x, y] = parseKey(k);
    const [wx, wz] = tileToWorld(x, y);
    return new THREE.Vector3(wx, 0.02, wz);
  });
  const offset = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const lanePts = pts.map((p, i) => {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    dir.subVectors(next, prev).normalize();
    offset.crossVectors(dir, UP).multiplyScalar(0.17);
    return p.clone().add(offset);
  });
  // Chaikin smooth (keep endpoints)
  const smoothed: THREE.Vector3[] = [lanePts[0]];
  for (let i = 0; i < lanePts.length - 1; i++) {
    const a = lanePts[i];
    const b = lanePts[i + 1];
    smoothed.push(a.clone().lerp(b, 0.25), a.clone().lerp(b, 0.75));
  }
  smoothed.push(lanePts[lanePts.length - 1]);
  return { points: smoothed, keys: path };
}

export function TrafficLayer() {
  const sedan = useGLTF(ASSETS["vehicle-sedan"].path).scene;
  const suv = useGLTF(ASSETS["vehicle-suv"].path).scene;
  const taxi = useGLTF(ASSETS["vehicle-taxi"].path).scene;
  const van = useGLTF(ASSETS["vehicle-van"].path).scene;
  const delivery = useGLTF(ASSETS["vehicle-delivery"].path).scene;
  const scenes = useMemo(
    () => [sedan, suv, taxi, van, delivery],
    [sedan, suv, taxi, van, delivery],
  );

  const [, setVersion] = useState(0);
  const nextReconcile = useRef(0);

  useFrame((state, delta) => {
    const store = useCityStore.getState();
    const lights = getCarLightMaterials();
    lights.head.opacity = dayNight.nightF;
    lights.tail.opacity = dayNight.nightF * 0.9;

    // periodic reconciliation against the road graph / population
    if (state.clock.elapsedTime >= nextReconcile.current) {
      nextReconcile.current = state.clock.elapsedTime + 1.2;
      const changed = reconcileCars(scenes, state.clock.elapsedTime);
      if (changed) setVersion((v) => v + 1);
    }

    const mult = SPEED_MULTIPLIERS[store.speed] ?? 0;
    if (mult === 0) return;
    const dt = delta * mult * store.incidentMods.trafficFactor;
    const { roads } = store;
    const rand = randRef.current;
    for (const car of carStore.cars) {
      // hold position if the road ahead is blocked (e.g. flooding)
      const lookX = car.obj.position.x + Math.sin(car.obj.rotation.y) * 0.4;
      const lookZ = car.obj.position.z + Math.cos(car.obj.rotation.y) * 0.4;
      const [lookTx, lookTy] = worldToTile(lookX, lookZ);
      const ahead = roads[key(lookTx, lookTy)];
      if (ahead?.blocked) continue;

      car.dist += car.speed * dt;
      if (car.dist >= car.total) {
        const endKey = car.pathKeys[car.pathKeys.length - 1];
        const route = buildRoute(roads, rand, endKey);
        if (route) {
          applyRoute(car, route);
        } else {
          car.dist = 0;
        }
      }
      // spawn scale-in
      const age = state.clock.elapsedTime - car.born;
      const s = Math.min(1, age / 0.4);
      if (s < 1) car.obj.scale.setScalar(0.3 + 0.7 * s);
      positionOnRoute(car, car.dist, tmpV, tmpT);
      car.obj.position.copy(tmpV);
      const targetYaw = Math.atan2(tmpT.x, tmpT.z);
      car.obj.rotation.y = dampAngle(car.obj.rotation.y, targetYaw, 10, delta);
    }
  });

  return (
    <group>
      {carStore.cars.map((car) => (
        <primitive key={car.id} object={car.obj} />
      ))}
    </group>
  );
}

/** Spawn/despawn/reroute cars to match the current city. Returns true if the
 * rendered list changed. */
function reconcileCars(scenes: THREE.Group[], now: number): boolean {
  const store = useCityStore.getState();
  const { roads, population, seed } = store;
  let changed = false;

  if (carStore.lastSeed !== seed) {
    carStore.lastSeed = seed;
    for (const car of carStore.cars) car.obj.removeFromParent();
    carStore.cars = [];
    randRef.current = mulberry32(seed ^ 0x51ab);
    changed = true;
  }

  const rand = randRef.current;
  const roadCount = Object.keys(roads).length;
  const target =
    roadCount < 2
      ? 0
      : Math.max(
          4,
          Math.min(
            BALANCE.carMax,
            Math.round(
              BALANCE.carBaseCount + roadCount * BALANCE.carPerRoadTiles + population * 0.012,
            ),
          ),
        );

  // reroute cars whose paths cross blocked/removed roads; despawn only if
  // no route exists at all
  const before = carStore.cars.length;
  carStore.cars = carStore.cars.filter((car) => {
    const ok = car.pathKeys.every((k) => roads[k] && !roads[k].blocked);
    if (ok) return true;
    const [tx, ty] = worldToTile(car.obj.position.x, car.obj.position.z);
    const near = nearestRoadKey(roads, tx, ty);
    const route = near ? buildRoute(roads, rand, near) : null;
    if (route) {
      applyRoute(car, route);
      return true;
    }
    car.obj.removeFromParent();
    return false;
  });
  if (carStore.cars.length !== before) changed = true;

  while (carStore.cars.length > target) {
    const car = carStore.cars.pop();
    if (car) car.obj.removeFromParent();
    changed = true;
  }
  while (carStore.cars.length < target) {
    const car = makeCar(carStore.nextId++, scenes, rand);
    const route = buildRoute(roads, rand);
    if (!route) {
      car.obj.removeFromParent();
      break;
    }
    applyRoute(car, route);
    car.dist = rand() * car.total;
    car.born = now;
    carStore.cars.push(car);
    changed = true;
  }
  return changed;
}

function applyRoute(car: Car, route: { points: THREE.Vector3[]; keys: string[] }) {
  car.points = route.points;
  car.pathKeys = route.keys;
  car.cum = [0];
  let total = 0;
  for (let i = 1; i < route.points.length; i++) {
    total += route.points[i].distanceTo(route.points[i - 1]);
    car.cum.push(total);
  }
  car.total = total;
  car.dist = 0;
}

function positionOnRoute(car: Car, dist: number, outPos: THREE.Vector3, outTan: THREE.Vector3) {
  const d = Math.min(dist, car.total - 0.0001);
  let i = 0;
  while (i < car.cum.length - 2 && car.cum[i + 1] < d) i++;
  const segStart = car.cum[i];
  const segLen = car.cum[i + 1] - segStart || 1;
  const t = (d - segStart) / segLen;
  outPos.lerpVectors(car.points[i], car.points[i + 1], t);
  outTan.subVectors(car.points[i + 1], car.points[i]).normalize();
}

function makeCar(id: number, scenes: THREE.Group[], rand: () => number): Car {
  const variant = Math.floor(rand() * scenes.length);
  const model = scenes[variant].clone(true);
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.castShadow = true;
  });
  const def = ASSETS[["vehicle-sedan", "vehicle-suv", "vehicle-taxi", "vehicle-van", "vehicle-delivery"][variant]];
  const group = new THREE.Group();
  const inner = new THREE.Group();
  inner.scale.setScalar(def.scale);
  inner.add(model);
  group.add(inner);

  const lights = getCarLightMaterials();
  const zf = 0.36;
  const headGeo = new THREE.IcosahedronGeometry(0.028, 1);
  const tailGeo = new THREE.IcosahedronGeometry(0.022, 1);
  for (const sx of [-0.11, 0.11]) {
    const h = new THREE.Mesh(headGeo, lights.head);
    h.position.set(sx, 0.09, zf);
    group.add(h);
    const t = new THREE.Mesh(tailGeo, lights.tail);
    t.position.set(sx, 0.09, -zf);
    group.add(t);
  }

  return {
    id,
    obj: group,
    points: [],
    cum: [0],
    total: 1,
    dist: 0,
    speed: 1.05 + rand() * 0.65,
    pathKeys: [],
    born: 0,
    variant,
  };
}

function nearestRoadKey(
  roads: ReturnType<typeof useCityStore.getState>["roads"],
  tx: number,
  ty: number,
): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const k of Object.keys(roads)) {
    const [x, y] = parseKey(k);
    const d = Math.abs(x - tx) + Math.abs(y - ty);
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  return best;
}

function dampAngle(current: number, target: number, lambda: number, dt: number) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}
