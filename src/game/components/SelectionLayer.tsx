"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useCityStore } from "../store";
import { tileToWorld } from "../city/grid";
import { COLORS } from "../constants";

/** Highlight outline + service radius for the current selection. */
const selMats = new Map<string, { cornerMat: THREE.MeshBasicMaterial; fillMat: THREE.MeshBasicMaterial }>();
function getSelectionMaterials(color: string) {
  let m = selMats.get(color);
  if (!m) {
    m = {
      cornerMat: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
      fillMat: new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
      }),
    };
    selMats.set(color, m);
  }
  return m;
}

export function SelectionLayer() {
  const selection = useCityStore((s) => s.selection);
  const buildings = useCityStore((s) => s.buildings);
  const zones = useCityStore((s) => s.zones);
  const roads = useCityStore((s) => s.roads);

  const target = useMemo(() => {
    if (!selection) return null;
    if (selection.type === "building") {
      const b = buildings[selection.id];
      if (!b) return null;
      return {
        cx: b.x + b.w / 2 - 12,
        cz: b.y + b.d / 2 - 12,
        w: b.w,
        d: b.d,
        radius: b.kind === "park" ? 3.5 : b.kind === "fire" ? 6.5 : 0,
        color:
          b.kind === "park" ? "#86efac" : b.kind === "fire" ? "#fca5a5" : "#7cc4ff",
      };
    }
    if (selection.type === "zone") {
      const z = Object.values(zones).find((zz) => zz.id === selection.id);
      if (!z) return null;
      const [wx, wz] = tileToWorld(z.x, z.y);
      return { cx: wx, cz: wz, w: 1, d: 1, radius: 0, color: COLORS[z.kind] };
    }
    const r = Object.values(roads).find((rr) => rr.id === selection.id);
    if (!r) return null;
    const [wx, wz] = tileToWorld(r.x, r.y);
    return { cx: wx, cz: wz, w: 1, d: 1, radius: 0, color: "#e2e8f0" };
  }, [selection, buildings, zones, roads]);

  if (!target) return null;
  return <SelectionVisual key={target.cx + ":" + target.cz} {...target} />;
}

function SelectionVisual({
  cx,
  cz,
  w,
  d,
  radius,
  color,
}: {
  cx: number;
  cz: number;
  w: number;
  d: number;
  radius: number;
  color: string;
}) {
  const group = useRef<THREE.Group>(null);
  const { cornerMat, fillMat } = getSelectionMaterials(color);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    getSelectionMaterials(color).cornerMat.opacity = 0.65 + Math.sin(t * 4) * 0.25;
    if (group.current) {
      const s = 1 + Math.sin(t * 4) * 0.012;
      group.current.scale.set(s, 1, s);
    }
  });

  const corners = useMemo(() => {
    const hw = w / 2 - 0.02;
    const hd = d / 2 - 0.02;
    const L = 0.3;
    const t = 0.05;
    const defs: { x: number; z: number; sx: number; sz: number }[] = [
      { x: -hw, z: -hd, sx: 1, sz: 1 },
      { x: hw, z: -hd, sx: -1, sz: 1 },
      { x: hw, z: hd, sx: -1, sz: -1 },
      { x: -hw, z: hd, sx: 1, sz: -1 },
    ];
    return defs.map((c) => ({ ...c, L, t }));
  }, [w, d]);

  return (
    <group position={[cx, 0.055, cz]}>
      <group ref={group}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} material={fillMat}>
          <planeGeometry args={[w * 0.98, d * 0.98]} />
        </mesh>
        {corners.map((c, i) => (
          <group key={i} position={[c.x, 0, c.z]}>
            <mesh material={cornerMat} position={[(c.sx * c.L) / 2, 0, 0]}>
              <boxGeometry args={[c.L, 0.02, c.t]} />
            </mesh>
            <mesh material={cornerMat} position={[0, 0, (c.sz * c.L) / 2]}>
              <boxGeometry args={[c.t, 0.02, c.L]} />
            </mesh>
          </group>
        ))}
      </group>
      {radius > 0 && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
          <ringGeometry args={[radius - 0.06, radius, 64]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.3}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
}
