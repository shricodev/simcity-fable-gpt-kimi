"use client";

import { Html } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";
import { GRID, TILE } from "@/config/constants";
import { TOOL_COSTS } from "@/config/balance";
import { FIRE_STATION_ASSET, POWER_PLANT_ASSET } from "@/data/catalog";
import { useNormalizedScene } from "@/hooks/useAssets";
import { tileCenter } from "@/lib/grid";
import { useCursorStore } from "@/store/cursorStore";
import { useGameStore } from "@/store/gameStore";
import { Tool } from "@/types/game";

const ghostValidMat = new THREE.MeshStandardMaterial({
  color: "#bfe8ff",
  transparent: true,
  opacity: 0.5,
  depthWrite: false,
  roughness: 0.5,
});
const ghostInvalidMat = new THREE.MeshStandardMaterial({
  color: "#ff8a7a",
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
  roughness: 0.5,
});

const TOOL_TINT: Partial<Record<Tool, string>> = {
  [Tool.Road]: "#d8dde4",
  [Tool.ZoneResidential]: "#66d17a",
  [Tool.ZoneCommercial]: "#5db4f0",
  [Tool.ZoneIndustrial]: "#f0c052",
  [Tool.PowerPlant]: "#ffd97a",
  [Tool.FireStation]: "#ff9a8a",
  [Tool.Park]: "#7fdc8f",
  [Tool.Bulldoze]: "#ff7a66",
};

function GhostModel({ assetId, invalid }: { assetId: string; invalid: boolean }) {
  const scene = useNormalizedScene(assetId, "building");
  const ghost = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      }
    });
    return c;
  }, [scene]);
  useMemo(() => {
    ghost.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.material = invalid ? ghostInvalidMat : ghostValidMat;
    });
  }, [ghost, invalid]);
  return <primitive object={ghost} />;
}

function Pad({ x, z, color, opacity }: { x: number; z: number; color: string; opacity: number }) {
  const [wx, wz] = tileCenter(x, z);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[wx, 0.04, wz]}>
      <planeGeometry args={[TILE * 0.95, TILE * 0.95]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

export default function GhostPreview() {
  const cursor = useCursorStore();
  const tool = useGameStore((s) => s.tool);

  if (!cursor.visible || tool === Tool.Select) return null;

  const color = cursor.valid ? (TOOL_TINT[tool] ?? "#ffffff") : "#e0564a";
  const [wx, wz] = tileCenter(cursor.hoverX, cursor.hoverZ);
  const cost = TOOL_COSTS[tool];
  const label = cursor.valid
    ? tool === Tool.Road && cursor.dragPath.length > 1
      ? `-$${(cursor.dragPath.length * (cost ?? 0)).toLocaleString()}`
      : cost
        ? `-$${cost.toLocaleString()}`
        : ""
    : cursor.reason;

  return (
    <group>
      {cursor.dragPath.length > 0 && tool === Tool.Road
        ? cursor.dragPath.map((i) => <Pad key={i} x={i % GRID} z={Math.floor(i / GRID)} color={color} opacity={0.4} />)
        : <Pad x={cursor.hoverX} z={cursor.hoverZ} color={color} opacity={0.42} />}

      {(tool === Tool.PowerPlant || tool === Tool.FireStation) && (
        <group position={[wx, 0, wz]}>
          <GhostModel assetId={tool === Tool.PowerPlant ? POWER_PLANT_ASSET : FIRE_STATION_ASSET} invalid={!cursor.valid} />
        </group>
      )}

      {label && (
        <Html position={[wx, 1.4, wz]} center zIndexRange={[30, 20]}>
          <div className={`ghost-label ${cursor.valid ? "" : "ghost-label--bad"}`}>{label}</div>
        </Html>
      )}
    </group>
  );
}
