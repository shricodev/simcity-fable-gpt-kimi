"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";
import { GRID } from "../config/balance";
import { useAssetBundle } from "../assets/useAssets";
import { useGame } from "../state/store";
import { InstancedLayer, type InstanceSpec } from "./InstancedLayer";
import { rippleTexture } from "./textures";

const matrix = new Matrix4();
const position = new Vector3();
const quaternion = new Quaternion();
const euler = new Euler();
const scaleVec = new Vector3();
const tint = new Color();

const FLOOD_COLOR = new Color("#3f8fa6").convertSRGBToLinear();
const CLOSURE_COLOR = new Color("#f2913d").convertSRGBToLinear();

/**
 * Blocked road tiles still render as ordinary connected road (mask calculation
 * deliberately ignores `blocked`, so the network's shape never changes). This layer
 * is what tells the player they are closed: cones across the tile plus either a
 * shimmering flood pool or an amber closure glow.
 */
export function BlockedRoads() {
  const bundle = useAssetBundle();
  const structureVersion = useGame((s) => s.structureVersion);
  const poolRef = useRef<InstancedMesh>(null);

  const { cones, pools } = useMemo(() => {
    const s = useGame.getState();
    const coneSpecs: InstanceSpec[] = [];
    const poolSpecs: Array<{ x: number; z: number; flood: boolean; phase: number }> = [];

    for (const tile of s.roads.values()) {
      if (!tile.blocked) continue;
      const wx = tile.x - GRID.half;
      const wz = tile.z - GRID.half;
      const flood = tile.blockedReason !== "incident";

      poolSpecs.push({ x: wx, z: wz, flood, phase: (tile.x * 7 + tile.z * 13) % 10 });

      // Three cones strung across the tile read as a closure from any angle.
      for (let i = -1; i <= 1; i++) {
        coneSpecs.push({
          key: `${tile.id}:cone:${i}`,
          x: wx + i * 0.3,
          y: 0.02,
          z: wz + (i === 0 ? 0.16 : -0.14),
          rotationY: i * 0.4,
          scale: 1.9,
          instant: true,
        });
      }
    }
    return { cones: coneSpecs, pools: poolSpecs };
    // structureVersion is the invalidation signal on purpose: the simulation mutates
    // the road map in place and bumps this counter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structureVersion]);

  useFrame(({ clock }) => {
    const mesh = poolRef.current;
    if (!mesh) return;
    const t = clock.elapsedTime;

    for (let i = 0; i < pools.length; i++) {
      const p = pools[i];
      // Slow breathing ripple so a flooded tile never looks like a static decal.
      const pulse = 1 + Math.sin(t * 1.6 + p.phase) * 0.06;
      position.set(p.x, 0.03, p.z);
      euler.set(-Math.PI / 2, 0, 0);
      quaternion.setFromEuler(euler);
      scaleVec.set(0.94 * pulse, 0.94 * pulse, 1);
      matrix.compose(position, quaternion, scaleVec);
      mesh.setMatrixAt(i, matrix);

      const flicker = p.flood ? 0.55 + Math.sin(t * 2.1 + p.phase) * 0.12 : 0.75;
      tint.copy(p.flood ? FLOOD_COLOR : CLOSURE_COLOR).multiplyScalar(flicker);
      mesh.setColorAt(i, tint);
    }
    mesh.count = pools.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  const coneAsset = bundle["cone-01"];

  return (
    <group>
      {pools.length > 0 && (
        <instancedMesh
          ref={(m) => {
            if (m) {
              poolRef.current = m;
              m.instanceMatrix.setUsage(DynamicDrawUsage);
            }
          }}
          args={[undefined, undefined, pools.length]}
          frustumCulled={false}
          renderOrder={2}
        >
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            map={rippleTexture()}
            transparent
            opacity={0.72}
            depthWrite={false}
            side={DoubleSide}
            toneMapped={false}
            blending={AdditiveBlending}
          />
        </instancedMesh>
      )}
      {coneAsset && cones.length > 0 && (
        <InstancedLayer asset={coneAsset} instances={cones} castShadow={false} />
      )}
    </group>
  );
}
