"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";
import { GRID } from "../config/balance";
import { noise2 } from "../sim/rng";
import { roadDirection } from "../sim/roadGraph";
import { speedMultiplier, useGame } from "../state/store";
import { radialGlowTexture } from "./glow";
import { useSkyState } from "./SkyContext";

const matrix = new Matrix4();
const position = new Vector3();
const quaternion = new Quaternion();
const scaleVec = new Vector3();
const color = new Color();

const PUFFS_PER_STACK = 6;
const RISE = 1.9;

/** Slow chimney puffs above the power plant and heavier industry. */
export function Smoke() {
  const sky = useSkyState();
  const structureVersion = useGame((s) => s.structureVersion);
  const meshRef = useRef<InstancedMesh>(null);
  const clock = useRef(0);

  const stacks = useMemo(() => {
    const s = useGame.getState();
    const out: Array<{ x: number; y: number; z: number; speed: number; offset: number }> = [];
    for (const b of s.buildings.values()) {
      if (b.status === "zoned") continue;
      const isPlant = b.kind === "power";
      // Only a couple of the heaviest plots smoke, otherwise the skyline turns
      // into a row of identical grey columns.
      const isHeavy =
        b.kind === "industrial" &&
        b.level === 2 &&
        noise2(b.origin.x, b.origin.z, 0xbb) > 0.55;
      if (!isPlant && !isHeavy) continue;
      if (!b.powered) continue;

      const [w, d] = b.footprint;
      const cx = b.origin.x + (w - 1) / 2;
      const cz = b.origin.z + (d - 1) / 2;
      const dir = roadDirection(s.roads, b.origin.x, b.origin.z, w, d) ?? { x: 0, z: 1 };
      const side = { x: -dir.z, z: dir.x };

      // side, forward, height of each stack top — matched to the prefab layout.
      const spots: Array<[number, number, number]> = isPlant
        ? [
            [-0.62, 0.5, 2.06],
            [-0.16, 0.62, 1.72],
          ]
        : [[0.38, -0.1, 1.46]];

      for (const [fx, fz, top] of spots) {
        out.push({
          x: cx - GRID.half + dir.x * fz + side.x * fx,
          y: top,
          z: cz - GRID.half + dir.z * fz + side.z * fx,
          speed: 0.24 + noise2(b.origin.x, b.origin.z, 0x99) * 0.14,
          offset: noise2(b.origin.x + fx * 10, b.origin.z, 0xaa),
        });
      }
    }
    return out;
  // structureVersion is the invalidation signal on purpose: the simulation mutates
  // the building and road maps in place and bumps this counter, so the collections
  // themselves keep their identity and cannot be used as dependencies.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structureVersion]);

  useFrame(({ camera }, delta) => {
    const mesh = meshRef.current;
    if (!mesh || stacks.length === 0) return;
    const speed = speedMultiplier(useGame.getState().time.speed);
    clock.current += delta * Math.max(0.25, speed);
    // Smoke is unlit, so it has to be dimmed by hand once the sun goes down.
    const daylight = 1 - sky.current.night * 0.72;
    // Billboard the puffs so they read as soft volume from any camera angle.
    quaternion.copy(camera.quaternion);

    let i = 0;
    for (const stack of stacks) {
      for (let p = 0; p < PUFFS_PER_STACK; p++) {
        const life =
          ((clock.current * stack.speed + stack.offset + p / PUFFS_PER_STACK) % 1);
        const rise = life * RISE;
        const drift = life * 0.42;
        const size = 0.045 + life * 0.15;
        const fade = Math.sin(life * Math.PI) * 0.38;

        position.set(
          stack.x + drift * 0.7 + Math.sin(life * 5 + stack.offset * 9) * 0.05,
          stack.y + rise,
          stack.z + drift * 0.35,
        );
        scaleVec.setScalar(size);
        matrix.compose(position, quaternion, scaleVec);
        mesh.setMatrixAt(i, matrix);
        color.setScalar(0.66 * daylight).multiplyScalar(fade + 0.001);
        mesh.setColorAt(i, color);
        i++;
      }
    }
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  if (stacks.length === 0) return null;

  return (
    <instancedMesh
      ref={(m) => {
        if (m) {
          meshRef.current = m;
          m.instanceMatrix.setUsage(DynamicDrawUsage);
        }
      }}
      args={[undefined, undefined, stacks.length * PUFFS_PER_STACK]}
      frustumCulled={false}
      renderOrder={5}
    >
      <planeGeometry args={[2, 2]} />
      <meshBasicMaterial
        map={radialGlowTexture()}
        transparent
        opacity={0.42}
        depthWrite={false}
      />
    </instancedMesh>
  );
}
