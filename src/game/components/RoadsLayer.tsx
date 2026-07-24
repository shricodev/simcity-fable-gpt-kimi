"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { roadVariant } from "../city/roads";
import { tileToWorld } from "../city/grid";
import { useCityStore } from "../store";
import { ModelInstances, type InstanceTransform } from "./Instanced";
import { useModelMesh } from "./models";

const ROAD_ASSETS = [
  "road-straight",
  "road-corner",
  "road-t-junction",
  "road-four-way",
  "road-dead-end",
] as const;

/** All road tiles, instanced per road piece variant. */
export function RoadsLayer() {
  const roads = useCityStore((s) => s.roads);
  const wet = useRef(0);

  const grouped = useMemo(() => {
    const map = new Map<string, InstanceTransform[]>();
    for (const a of ROAD_ASSETS) map.set(a, []);
    for (const r of Object.values(roads)) {
      const v = roadVariant(r.mask);
      const [wx, wz] = tileToWorld(r.x, r.y);
      map.get(v.asset)!.push({ pos: [wx, 0, wz], rotY: v.rot });
    }
    return map;
  }, [roads]);

  const materials = useRef<THREE.MeshStandardMaterial[]>([]);
  useFrame((_, delta) => {
    const target = useCityStore.getState().incidentMods.stormFactor;
    wet.current += (target - wet.current) * Math.min(1, delta * 1.4);
    const w = wet.current;
    if (w < 0.01 && materials.current.every((m) => m.roughness >= 0.99)) return;
    for (const m of materials.current) {
      m.roughness = 1 - w * 0.62;
      const c = 1 - w * 0.28;
      m.color.setRGB(c, c, c);
    }
  });

  return (
    <group>
      {ROAD_ASSETS.map((a) => (
        <RoadVariant
          key={a}
          assetId={a}
          transforms={grouped.get(a) ?? []}
          onMaterial={(m) => {
            if (!materials.current.includes(m)) materials.current.push(m);
          }}
        />
      ))}
    </group>
  );
}

function RoadVariant({
  assetId,
  transforms,
  onMaterial,
}: {
  assetId: string;
  transforms: InstanceTransform[];
  onMaterial: (m: THREE.MeshStandardMaterial) => void;
}) {
  const mesh = useModelMesh(assetId);
  const mat = mesh.material as THREE.MeshStandardMaterial;
  useMemo(() => onMaterial(mat), [mat, onMaterial]);
  return (
    <ModelInstances
      assetId={assetId}
      transforms={transforms}
      castShadow={false}
      receiveShadow
    />
  );
}
