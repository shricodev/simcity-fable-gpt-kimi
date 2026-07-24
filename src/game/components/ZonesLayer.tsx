"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { tileToWorld } from "../city/grid";
import { useCityStore } from "../store";
import { useClonedModel } from "./models";
import { dayNight } from "./textures";
import type { ZoneTile } from "../types";

const ZONE_COLORS: Record<string, string> = {
  residential: "#4ade80",
  commercial: "#60a5fa",
  industrial: "#fbbf24",
};

/** Undeveloped zone lots: tinted pad, border, progress fill, a cone. */
export function ZonesLayer() {
  const zones = useCityStore((s) => s.zones);
  const lots = useMemo(
    () => Object.values(zones).filter((z) => !z.buildingId),
    [zones],
  );
  return (
    <group>
      {lots.map((z) => (
        <ZoneLot key={z.id} z={z} />
      ))}
    </group>
  );
}

function ZoneLot({ z }: { z: ZoneTile }) {
  const cone = useClonedModel("cone-01");
  const fillRef = useRef<THREE.Mesh>(null);
  const overlayRef = useRef<THREE.MeshBasicMaterial>(null);
  const fillMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const [wx, wz] = tileToWorld(z.x, z.y);
  const color = ZONE_COLORS[z.kind];

  useFrame(() => {
    if (fillRef.current) {
      const p = Math.max(0.03, z.progress);
      fillRef.current.scale.set(p, 1, p);
    }
    // dim the emissive-looking overlays at night
    const dim = 0.35 + 0.65 * dayNight.dayF;
    if (overlayRef.current) overlayRef.current.opacity = 0.28 * dim;
    if (fillMatRef.current) fillMatRef.current.opacity = 0.4 * dim;
  });

  return (
    <group position={[wx, 0, wz]}>
      {/* base pad */}
      <mesh position={[0, 0.018, 0]} receiveShadow>
        <boxGeometry args={[0.9, 0.03, 0.9]} />
        <meshStandardMaterial color="#b8ac8f" roughness={0.95} />
      </mesh>
      {/* tinted overlay */}
      <mesh position={[0, 0.036, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.84, 0.84]} />
        <meshBasicMaterial ref={overlayRef} color={color} transparent opacity={0.28} depthWrite={false} />
      </mesh>
      {/* development progress fill */}
      <mesh ref={fillRef} position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.84, 0.84]} />
        <meshBasicMaterial ref={fillMatRef} color={color} transparent opacity={0.4} depthWrite={false} />
      </mesh>
      {/* border */}
      <ZoneBorder color={color} />
      <primitive object={cone} position={[0.3, 0.03, 0.3]} />
    </group>
  );
}

const borderMats = new Map<string, THREE.MeshBasicMaterial>();
function getBorderMaterial(color: string): THREE.MeshBasicMaterial {
  let m = borderMats.get(color);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 });
    borderMats.set(color, m);
  }
  return m;
}

function ZoneBorder({ color }: { color: string }) {
  const mat = getBorderMaterial(color);
  useFrame(() => {
    getBorderMaterial(color).opacity = 0.85 * (0.35 + 0.65 * dayNight.dayF);
  });
  const t = 0.035;
  const l = 0.88;
  return (
    <group position={[0, 0.045, 0]}>
      <mesh material={mat} position={[0, 0, -l / 2]}>
        <boxGeometry args={[l, 0.01, t]} />
      </mesh>
      <mesh material={mat} position={[0, 0, l / 2]}>
        <boxGeometry args={[l, 0.01, t]} />
      </mesh>
      <mesh material={mat} position={[-l / 2, 0, 0]}>
        <boxGeometry args={[t, 0.01, l]} />
      </mesh>
      <mesh material={mat} position={[l / 2, 0, 0]}>
        <boxGeometry args={[t, 0.01, l]} />
      </mesh>
    </group>
  );
}
