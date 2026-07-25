"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  Color,
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";
import type { PreparedAsset } from "../assets/useAssets";

export type InstanceSpec = {
  key: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scale: number;
  /** Multiplied over the palette texture; used to dim unpowered buildings. */
  tint?: Color;
  /** Wall-clock ms the object appeared; drives the rise-in animation. */
  bornAt?: number;
  /** Objects that should not animate in (the founding city). */
  instant?: boolean;
};

const RISE_MS = 620;

const matrix = new Matrix4();
const position = new Vector3();
const quaternion = new Quaternion();
const euler = new Euler();
const scaleVec = new Vector3();
const white = new Color(1, 1, 1);

function easeOutBack(t: number): number {
  const c1 = 1.42;
  const c3 = c1 + 1;
  const p = t - 1;
  return 1 + c3 * p * p * p + c1 * p * p;
}

/**
 * One InstancedMesh per asset id. Because every supplied model is a single mesh with
 * a single material, the entire city draws in roughly one call per model type — and
 * per-instance transforms are written straight into the buffer from useFrame, so
 * animating a building into place never touches React.
 */
export function InstancedLayer({
  asset,
  instances,
  castShadow = true,
  receiveShadow = true,
  renderOrder,
}: {
  asset: PreparedAsset;
  instances: InstanceSpec[];
  castShadow?: boolean;
  receiveShadow?: boolean;
  renderOrder?: number;
}) {
  const meshRef = useRef<InstancedMesh>(null);
  // Grows in blocks so the buffer is not reallocated on every single placement.
  const capacity = useMemo(
    () => Math.max(16, Math.ceil((instances.length + 8) / 32) * 32),
    [instances.length],
  );
  const animating = useRef(true);

  useEffect(() => {
    animating.current = true;
  }, [instances]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    if (mesh.instanceColor) mesh.instanceColor.setUsage(DynamicDrawUsage);
  }, [capacity]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const now = performance.now();
    let stillAnimating = false;

    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      let grow = 1;
      if (!inst.instant && inst.bornAt !== undefined) {
        const age = now - inst.bornAt;
        if (age < RISE_MS) {
          grow = easeOutBack(Math.max(0, age) / RISE_MS);
          stillAnimating = true;
        }
      }

      position.set(inst.x, inst.y, inst.z);
      euler.set(0, inst.rotationY, 0);
      quaternion.setFromEuler(euler);
      const s = inst.scale;
      // Rise from the ground: squash vertically and shrink slightly on the way up.
      scaleVec.set(s * (0.86 + 0.14 * grow), s * grow, s * (0.86 + 0.14 * grow));
      matrix.compose(position, quaternion, scaleVec);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, inst.tint ?? white);
    }

    mesh.count = instances.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    if (!stillAnimating && animating.current) {
      animating.current = false;
    }
  });

  if (instances.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[asset.geometry, asset.material, capacity]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      renderOrder={renderOrder}
      frustumCulled={false}
    />
  );
}
