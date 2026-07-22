import * as THREE from "three";
import { GRID, MAX_CARS, MIN_CARS } from "@/config/constants";
import { VEHICLE_IDS } from "@/data/catalog";
import { tileCenter } from "@/lib/grid";
import { bfsPath, laneOffset } from "@/lib/roadGraph";
import { stormFx } from "@/systems/disasters/fx";
import { useGameStore } from "@/store/gameStore";

/** Anything that travels along a road-tile path with the shared Bezier motion. */
export interface PathMover {
  path: number[];
  seg: number;
  t: number;
  speed: number; // tiles/sec
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

export interface Car extends PathMover {
  id: number;
  assetId: string;
  active: boolean;
}

const cars: Car[] = [];
let knownRoadVersion = -1;
let roadTiles: number[] = [];
let spawnAcc = 0;

for (let i = 0; i < MAX_CARS; i++) {
  cars.push({
    id: i,
    assetId: VEHICLE_IDS[i % VEHICLE_IDS.length],
    path: [],
    seg: 0,
    t: 0,
    speed: 0.9 + (i % 5) * 0.12,
    active: false,
    pos: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
  });
}

export function getCars() {
  return cars;
}

export function resetTraffic() {
  for (const c of cars) c.active = false;
  knownRoadVersion = -1;
  spawnAcc = 0;
}

function refreshRoads() {
  const s = useGameStore.getState();
  if (s.roadVersion === knownRoadVersion) return;
  knownRoadVersion = s.roadVersion;
  roadTiles = [];
  for (let i = 0; i < s.tiles.length; i++)
    if (s.tiles[i].kind === "road" && !s.tiles[i].blocked) roadTiles.push(i);
  // Invalidate cars whose path crosses removed or blocked roads
  for (const c of cars) {
    if (!c.active) continue;
    for (const p of c.path) {
      const t = s.tiles[p];
      if (t.kind !== "road" || t.blocked) {
        c.active = false;
        break;
      }
    }
  }
}

function targetCount() {
  return Math.max(MIN_CARS, Math.min(MAX_CARS, Math.floor(10 + roadTiles.length / 6)));
}

function tryAssignRoute(car: Car, fromIdx?: number) {
  const s = useGameStore.getState();
  if (roadTiles.length < 8) return false;
  const from = fromIdx ?? roadTiles[Math.floor(Math.random() * roadTiles.length)];
  for (let attempt = 0; attempt < 5; attempt++) {
    const to = roadTiles[Math.floor(Math.random() * roadTiles.length)];
    const fx = from % GRID, fz = Math.floor(from / GRID);
    const tx = to % GRID, tz = Math.floor(to / GRID);
    if (Math.abs(fx - tx) + Math.abs(fz - tz) < 6) continue;
    const path = bfsPath(s.tiles, from, to);
    if (path && path.length >= 4) {
      car.path = path;
      car.seg = 0;
      car.t = 0;
      car.active = true;
      return true;
    }
  }
  return false;
}

const _center = (i: number, out: THREE.Vector3) => {
  const [wx, wz] = tileCenter(i % GRID, Math.floor(i / GRID));
  return out.set(wx, 0, wz);
};

const vA = new THREE.Vector3();
const vB = new THREE.Vector3();
const vC = new THREE.Vector3();
const mA = new THREE.Vector3();
const mB = new THREE.Vector3();
const pos = new THREE.Vector3();
const tangent = new THREE.Vector3();
const side = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4();
const _target = new THREE.Vector3();

/**
 * Write pos/quat for a mover. Position on segment i sweeps
 * midpoint(prev,cur) -> midpoint(cur,next) as a quadratic Bezier with the
 * tile center as control point — straight on straights, smooth on turns.
 */
export function poseMover(m: PathMover) {
  const p = m.path;
  const i = m.seg;
  const cur = _center(p[i], vB);
  const prev = i > 0 ? _center(p[i - 1], vA) : cur;
  const next = i < p.length - 1 ? _center(p[i + 1], vC) : cur;
  mA.addVectors(prev, cur).multiplyScalar(0.5);
  mB.addVectors(cur, next).multiplyScalar(0.5);

  // Quadratic Bezier: (1-t)^2*mA + 2(1-t)t*cur + t^2*mB
  const t = m.t;
  const u = 1 - t;
  pos
    .copy(mA)
    .multiplyScalar(u * u)
    .addScaledVector(cur, 2 * u * t)
    .addScaledVector(mB, t * t);

  // Derivative for heading
  tangent
    .copy(cur)
    .sub(mA)
    .multiplyScalar(2 * u)
    .addScaledVector(vC.copy(mB).sub(cur), 2 * t);
  if (tangent.lengthSq() < 1e-6) tangent.set(0, 0, 1);
  tangent.normalize();

  // Right-hand lane offset
  side.crossVectors(tangent, UP).multiplyScalar(-laneOffset);
  pos.add(side);
  pos.y = 0.02;

  m.pos.copy(pos);
  // Matrix4.lookAt(target, eye, up) orients +Z toward the target (object convention)
  _m.lookAt(_target.copy(pos).add(tangent), pos, UP);
  m.quat.setFromRotationMatrix(_m);
}

/**
 * Advance a standalone mover (emergency vehicle). Unlike ambient cars it
 * finishes at the exact center of its final tile. Returns false on arrival.
 */
export function advanceMover(m: PathMover, dt: number): boolean {
  if (m.path.length < 2) {
    poseMover(m);
    return false;
  }
  m.t += m.speed * dt;
  while (m.t >= 1 && m.seg < m.path.length - 1) {
    m.t -= 1;
    m.seg += 1;
  }
  const arrived = m.seg >= m.path.length - 1 && m.t >= 1;
  if (arrived) m.t = 1;
  poseMover(m);
  return !arrived;
}

/** Advance all ambient cars by dt sim-seconds. */
export function advanceCars(dt: number) {
  refreshRoads();

  // Rain slows normal traffic; emergency vehicles are advanced separately.
  const effDt = dt * stormFx.trafficMult;

  if (dt > 0) {
    spawnAcc += dt;
    const want = targetCount();
    const activeCount = cars.filter((c) => c.active).length;
    if (spawnAcc > 0.4 && activeCount < want) {
      spawnAcc = 0;
      const idle = cars.find((c) => !c.active);
      if (idle) tryAssignRoute(idle);
    }
  }

  for (const car of cars) {
    if (!car.active) continue;
    if (dt > 0) {
      car.t += car.speed * effDt; // speed is tiles/sec
      while (car.t >= 1) {
        car.t -= 1;
        car.seg += 1;
        if (car.seg >= car.path.length - 1) {
          // Arrived: pick a new destination from here
          const last = car.path[car.path.length - 1];
          if (!tryAssignRoute(car, last)) car.active = false;
          break;
        }
      }
      if (!car.active) continue;
    }
    poseMover(car);
  }
}
