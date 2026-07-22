"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { useNormalizedScene } from "@/hooks/useAssets";
import { emergencyUnit } from "@/systems/disasters/emergencyVehicle";

let beaconTex: THREE.CanvasTexture | null = null;
function getBeaconTexture() {
  if (beaconTex) return beaconTex;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.4, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  beaconTex = new THREE.CanvasTexture(canvas);
  return beaconTex;
}

// Module-level beacon materials (mutated per frame like Props glow material).
let beaconMats: { redMat: THREE.SpriteMaterial; blueMat: THREE.SpriteMaterial } | null = null;
function getBeaconMaterials() {
  if (beaconMats) return beaconMats;
  const tex = getBeaconTexture();
  beaconMats = {
    redMat: new THREE.SpriteMaterial({
      map: tex,
      color: "#ff3b30",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    blueMat: new THREE.SpriteMaterial({
      map: tex,
      color: "#3b7bff",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  };
  return beaconMats;
}

/** The dispatched fire-response unit (police model with emergency beacons). */
export default function EmergencyVehicle() {
  const scene = useNormalizedScene("vehicle-police", "vehicle");
  const groupRef = useRef<THREE.Group>(null);
  const mats = getBeaconMaterials();

  useFrame((state) => {
    const g = groupRef.current;
    if (!g) return;
    const u = emergencyUnit;
    g.visible = u.active;
    if (!u.active) return;
    g.position.copy(u.pos);
    g.quaternion.copy(u.quat);
    // Alternating strobes (~4 Hz, wall clock so they read even when paused)
    const { redMat, blueMat } = getBeaconMaterials();
    const phase = Math.sin(state.clock.elapsedTime * Math.PI * 8);
    redMat.opacity = phase > 0 ? 0.95 : 0.12;
    blueMat.opacity = phase > 0 ? 0.12 : 0.95;
  });

  return (
    <group ref={groupRef} visible={false}>
      <primitive object={scene} />
      <sprite position={[0.16, 0.62, 0]} scale={[0.42, 0.42, 1]} material={mats.redMat} />
      <sprite position={[-0.16, 0.62, 0]} scale={[0.42, 0.42, 1]} material={mats.blueMat} />
    </group>
  );
}
