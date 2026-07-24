"use client";

import { useMemo } from "react";
import { roadVariant } from "../city/roads";
import { tileToWorld } from "../city/grid";
import { useCityStore } from "../store";
import { ModelInstances, type InstanceTransform } from "./Instanced";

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

  return (
    <group>
      {ROAD_ASSETS.map((a) => (
        <ModelInstances
          key={a}
          assetId={a}
          transforms={grouped.get(a) ?? []}
          castShadow={false}
          receiveShadow
        />
      ))}
    </group>
  );
}
