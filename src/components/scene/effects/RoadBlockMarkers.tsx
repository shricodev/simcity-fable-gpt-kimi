"use client";

import { useMemo } from "react";
import type * as THREE from "three";
import { GRID } from "@/config/constants";
import { useNormalizedScene } from "@/hooks/useAssets";
import { tileCenter } from "@/lib/grid";
import { useGameStore } from "@/store/gameStore";

function Marker({ tileIdx, cone }: { tileIdx: number; cone: THREE.Object3D }) {
  const coneA = useMemo(() => cone.clone(true), [cone]);
  const coneB = useMemo(() => cone.clone(true), [cone]);
  const [wx, wz] = tileCenter(tileIdx % GRID, Math.floor(tileIdx / GRID));
  return (
    <group position={[wx, 0, wz]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} renderOrder={2}>
        <ringGeometry args={[0.78, 0.92, 32]} />
        <meshBasicMaterial color="#ffb35c" transparent opacity={0.65} depthWrite={false} />
      </mesh>
      <group position={[-0.55, 0.02, -0.55]}>
        <primitive object={coneA} />
      </group>
      <group position={[0.55, 0.02, 0.55]}>
        <primitive object={coneB} />
      </group>
    </group>
  );
}

/** Traffic cones + hazard ring on every blocked road tile (flood or fire cordon). */
export default function RoadBlockMarkers() {
  const roadVersion = useGameStore((s) => s.roadVersion);
  const cone = useNormalizedScene("cone-01", "prop");

  const blocked = useMemo(() => {
    void roadVersion;
    const s = useGameStore.getState();
    const out: number[] = [];
    for (let i = 0; i < s.tiles.length; i++)
      if (s.tiles[i].kind === "road" && s.tiles[i].blocked) out.push(i);
    return out;
  }, [roadVersion]);

  if (!blocked.length) return null;

  return (
    <group>
      {blocked.map((i) => (
        <Marker key={i} tileIdx={i} cone={cone} />
      ))}
    </group>
  );
}
