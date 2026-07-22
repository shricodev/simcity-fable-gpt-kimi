"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { GRID, TILE } from "@/config/constants";
import { BALANCE } from "@/config/balance";
import { tileCenter } from "@/lib/grid";
import { useGameStore } from "@/store/gameStore";

export default function SelectionHighlight() {
  const selectedId = useGameStore((s) => s.selectedId);
  const selectedRoad = useGameStore((s) => s.selectedRoad);
  const building = useGameStore((s) => (s.selectedId ? s.buildings[s.selectedId] : undefined));
  const ringMat = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(({ clock }) => {
    if (ringMat.current) ringMat.current.opacity = 0.55 + Math.sin(clock.elapsedTime * 3.5) * 0.2;
  });

  if (!selectedId && selectedRoad === null) return null;

  let wx = 0, wz = 0, radius = TILE * 0.62;
  let coverage = 0;
  if (building) {
    const [ox, oz] = tileCenter(building.x, building.z);
    wx = ox + ((building.w - 1) * TILE) / 2;
    wz = oz + ((building.d - 1) * TILE) / 2;
    radius = Math.max(building.w, building.d) * TILE * 0.62;
    if (building.kind === "fire") coverage = BALANCE.fireCoverageRadius * TILE;
    if (building.kind === "park") coverage = BALANCE.parkCoverageRadius * TILE;
  } else if (selectedRoad !== null) {
    [wx, wz] = tileCenter(selectedRoad % GRID, Math.floor(selectedRoad / GRID));
  }

  return (
    <group position={[wx, 0, wz]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[radius * 0.82, radius, 48]} />
        <meshBasicMaterial ref={ringMat} color="#ffe9a8" transparent opacity={0.6} depthWrite={false} />
      </mesh>
      {coverage > 0 && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.045, 0]}>
          <ringGeometry args={[coverage - 0.12, coverage, 64]} />
          <meshBasicMaterial
            color={building?.kind === "fire" ? "#ff8a6a" : "#8fdc8f"}
            transparent
            opacity={0.35}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}
