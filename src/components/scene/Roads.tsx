"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { catalog } from "@/data/catalog";
import { useMeshSpecs } from "@/hooks/useAssets";
import { tileCenter } from "@/lib/grid";
import { hash2 } from "@/lib/random";
import { ROAD_LUT } from "@/lib/roadGraph";
import { useGameStore } from "@/store/gameStore";
import type { Tile } from "@/types/game";

interface RoadInstance {
  x: number;
  z: number;
  rotY: number;
}

/** Resolve which model + rotation a road tile uses (incl. roundabout + crossings). */
function resolvePiece(t: Tile, tiles: Tile[], seed: number): { assetId: string; rotY: number } {
  if (t.roundabout) return { assetId: "road-roundabout", rotY: 0 };
  const piece = ROAD_LUT[t.roadMask];
  if (
    piece.assetId === "road-straight" &&
    hash2(t.x, t.z, seed + 41) < 0.16 &&
    tiles.some(
      (n) =>
        Math.abs(n.x - t.x) + Math.abs(n.z - t.z) === 1 &&
        n.buildingId &&
        // crossings only make sense next to developed frontage
        n.kind === "grass",
    )
  ) {
    return { assetId: "road-crossing", rotY: piece.rotY };
  }
  return piece;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const _spec = new THREE.Matrix4();

function RoadPieceInstances({ assetId, instances }: { assetId: string; instances: RoadInstance[] }) {
  const specs = useMeshSpecs(assetId, "road");
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);

  useEffect(() => {
    specs.forEach((spec, si) => {
      const mesh = refs.current[si];
      if (!mesh) return;
      instances.forEach((inst, i) => {
        const [wx, wz] = tileCenter(inst.x, inst.z);
        _q.setFromAxisAngle(UP, inst.rotY);
        _m.compose(_p.set(wx, 0.005, wz), _q, _s);
        _spec.copy(spec.matrix);
        _m.multiply(_spec);
        mesh.setMatrixAt(i, _m);
      });
      mesh.count = instances.length;
      mesh.instanceMatrix.needsUpdate = true;
    });
  }, [specs, instances]);

  const MAX = 620;
  return (
    <group>
      {specs.map((spec, si) => (
        <instancedMesh
          key={si}
          ref={(m) => {
            refs.current[si] = m;
          }}
          args={[spec.geometry, spec.material, MAX]}
          count={instances.length}
          receiveShadow
          castShadow
          frustumCulled={false}
        />
      ))}
    </group>
  );
}

export default function Roads() {
  const roadVersion = useGameStore((s) => s.roadVersion);

  const groups = useMemo(() => {
    void roadVersion;
    const s = useGameStore.getState();
    const map = new Map<string, RoadInstance[]>();
    for (const a of catalog.roads) map.set(a.id, []);
    for (const t of s.tiles) {
      if (t.kind !== "road") continue;
      const { assetId, rotY } = resolvePiece(t, s.tiles, s.seed);
      map.get(assetId)!.push({ x: t.x, z: t.z, rotY });
    }
    return map;
  }, [roadVersion]);

  return (
    <group>
      {catalog.roads.map((a) => (
        <RoadPieceInstances key={a.id} assetId={a.id} instances={groups.get(a.id) ?? []} />
      ))}
    </group>
  );
}
