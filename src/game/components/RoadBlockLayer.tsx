"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { tileToWorld } from "../city/grid";
import { useCityStore } from "../store";
import { useClonedModel } from "./models";

/** Warning treatment on blocked road tiles (cones + hazard pad). */
export function RoadBlockLayer() {
  const roads = useCityStore((s) => s.roads);
  const incident = useCityStore((s) => s.incident);
  const blocked = useMemo(
    () => Object.values(roads).filter((r) => r.blocked),
    [roads],
  );
  if (blocked.length === 0) return null;
  const isFire = incident?.type === "fire";
  return (
    <group>
      {blocked.map((r) => (
        <BlockMarker key={r.id} x={r.x} y={r.y} fire={isFire} />
      ))}
    </group>
  );
}

let barrierMat: THREE.MeshBasicMaterial | null = null;
let waterBarrierMat: THREE.MeshBasicMaterial | null = null;

function getBarrierMat(fire: boolean): THREE.MeshBasicMaterial {
  if (fire) {
    if (!barrierMat) {
      barrierMat = new THREE.MeshBasicMaterial({
        color: "#f59e0b",
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      });
    }
    return barrierMat;
  }
  if (!waterBarrierMat) {
    waterBarrierMat = new THREE.MeshBasicMaterial({
      color: "#3b82c4",
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
  }
  return waterBarrierMat;
}

function BlockMarker({ x, y, fire }: { x: number; y: number; fire: boolean }) {
  const cone1 = useClonedModel("cone-01");
  const cone2 = useClonedModel("cone-01");
  const [wx, wz] = tileToWorld(x, y);
  const mat = getBarrierMat(fire);

  useFrame(({ clock }) => {
    getBarrierMat(fire).opacity =
      (fire ? 0.3 : 0.34) + Math.sin(clock.elapsedTime * 3.5) * 0.08;
  });

  return (
    <group position={[wx, 0, wz]}>
      <mesh position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
        <planeGeometry args={[0.96, 0.96]} />
      </mesh>
      <primitive object={cone1} position={[-0.26, 0.02, -0.26]} scale={1.6} />
      <primitive object={cone2} position={[0.26, 0.02, 0.26]} scale={1.6} />
    </group>
  );
}
