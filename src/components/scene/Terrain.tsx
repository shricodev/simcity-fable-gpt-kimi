"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { GRID, TILE } from "@/config/constants";
import { DIRS, idx, inBounds, tileCenter } from "@/lib/grid";
import { hash2 } from "@/lib/random";
import { atmo } from "@/systems/atmosphere";
import { useGameStore } from "@/store/gameStore";

const GRASS = new THREE.Color("#79b356");
const GRASS_DARK = new THREE.Color("#699b4a");
const SAND = new THREE.Color("#dcc98f");
const ASPHALT_BED = new THREE.Color("#7d8187");
const WATER_DAY = new THREE.Color("#3d84c6");
const WATER_NIGHT = new THREE.Color("#152648");
const _c = new THREE.Color();
const _m = new THREE.Matrix4();

function LandTiles() {
  const tiles = useGameStore((s) => s.tiles);
  const seed = useGameStore((s) => s.seed);
  const ref = useRef<THREE.InstancedMesh>(null);

  const land = useMemo(() => tiles.filter((t) => t.kind !== "water"), [tiles]);

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    for (let i = 0; i < land.length; i++) {
      const t = land[i];
      const [wx, wz] = tileCenter(t.x, t.z);
      _m.makeTranslation(wx, -0.3, wz);
      mesh.setMatrixAt(i, _m);
      const nearWater = DIRS.some(([dx, dz]) => {
        const nx = t.x + dx, nz = t.z + dz;
        return inBounds(nx, nz) && tiles[idx(nx, nz)].kind === "water";
      });
      if (t.kind === "road") _c.copy(ASPHALT_BED);
      else if (nearWater) _c.copy(SAND);
      else _c.copy(GRASS).lerp(GRASS_DARK, hash2(t.x, t.z, seed + 31));
      mesh.setColorAt(i, _c);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.count = land.length;
  }, [land, tiles, seed]);

  return (
    <instancedMesh key={GRID} ref={ref} args={[undefined, undefined, GRID * GRID]} receiveShadow>
      <boxGeometry args={[TILE, 0.6, TILE]} />
      <meshStandardMaterial roughness={0.95} metalness={0} />
    </instancedMesh>
  );
}

function Water() {
  const matRef = useRef<THREE.MeshStandardMaterial>(null);
  const shimmerRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const mat = matRef.current;
    if (mat) {
      mat.color.copy(_c.copy(WATER_DAY).lerp(WATER_NIGHT, atmo.night));
      mat.opacity = 0.88;
    }
    const sh = shimmerRef.current;
    if (sh) {
      const t = clock.elapsedTime;
      sh.position.y = -0.14 + Math.sin(t * 0.7) * 0.015;
      const m = sh.material as THREE.MeshStandardMaterial;
      m.opacity = 0.1 + Math.sin(t * 1.3) * 0.05;
    }
  });

  const span = GRID * TILE + 80;
  return (
    <group>
      {/* Seabed */}
      <mesh position={[0, -1.1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[span, span]} />
        <meshStandardMaterial color="#1c3d5e" roughness={1} />
      </mesh>
      {/* Water surface */}
      <mesh position={[0, -0.18, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[span, span]} />
        <meshStandardMaterial
          ref={matRef}
          color="#3d84c6"
          transparent
          opacity={0.88}
          roughness={0.18}
          metalness={0.35}
        />
      </mesh>
      {/* Shimmer layer */}
      <mesh ref={shimmerRef} position={[0, -0.14, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[span, span]} />
        <meshStandardMaterial color="#bfe3ff" transparent opacity={0.12} roughness={0.05} metalness={0.6} depthWrite={false} />
      </mesh>
    </group>
  );
}

const ZONE_COLORS: Record<string, string> = {
  residential: "#4caf50",
  commercial: "#42a5f5",
  industrial: "#f0b429",
};

function ZoneLots() {
  const tiles = useGameStore((s) => s.tiles);
  const lots = useMemo(() => tiles.filter((t) => t.zone && !t.buildingId), [tiles]);

  return (
    <group>
      {lots.map((t) => {
        const [wx, wz] = tileCenter(t.x, t.z);
        const developing = t.devTimer >= 0;
        return (
          <group key={`${t.x}-${t.z}`} position={[wx, 0.02, wz]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[TILE * 0.92, TILE * 0.92]} />
              <meshStandardMaterial
                color={ZONE_COLORS[t.zone!]}
                transparent
                opacity={developing ? 0.42 : 0.26}
                roughness={0.9}
                polygonOffset
                polygonOffsetFactor={-1}
              />
            </mesh>
            {/* dirt construction pad once developing */}
            {developing && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
                <planeGeometry args={[TILE * 0.6, TILE * 0.6]} />
                <meshStandardMaterial color="#9c7b4f" roughness={1} polygonOffset polygonOffsetFactor={-2} />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
}

export default function Terrain() {
  return (
    <group>
      <LandTiles />
      <Water />
      <ZoneLots />
    </group>
  );
}
