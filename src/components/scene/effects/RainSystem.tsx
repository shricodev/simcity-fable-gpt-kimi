"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { GRID, HALF } from "@/config/constants";
import { roadMaterials } from "@/hooks/useAssets";
import { tileCenter } from "@/lib/grid";
import { stormFx } from "@/systems/disasters/fx";

const RAIN_COUNT = 4200;
const VOL = HALF + 8; // rain volume half-extent (city is bounded, camera ortho)
const VOL_H = 26;
const MAX_PUDDLES = 6;

const WET_ROUGHNESS = 0.22;
const WET_DARKEN = 0.3;

interface RainResources {
  geometry: THREE.BufferGeometry;
  speeds: Float32Array;
  material: THREE.PointsMaterial;
  puddleMaterial: THREE.MeshStandardMaterial;
}

// Module-level singletons (same pattern as Props.tsx glow material) — created
// once, mutated freely from useFrame, reused across mounts.
let rainRes: RainResources | null = null;
function getRainResources(): RainResources {
  if (rainRes) return rainRes;
  const positions = new Float32Array(RAIN_COUNT * 3);
  const speeds = new Float32Array(RAIN_COUNT);
  for (let i = 0; i < RAIN_COUNT; i++) {
    positions[i * 3] = (Math.random() * 2 - 1) * VOL;
    positions[i * 3 + 1] = Math.random() * VOL_H;
    positions[i * 3 + 2] = (Math.random() * 2 - 1) * VOL;
    speeds[i] = 19 + Math.random() * 11;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, VOL_H / 2, 0), VOL * 1.6);
  const material = new THREE.PointsMaterial({
    color: "#b9c9e2",
    size: 2.1,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const puddleMaterial = new THREE.MeshStandardMaterial({
    color: "#3f6390",
    roughness: 0.06,
    metalness: 0.55,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  rainRes = { geometry, speeds, material, puddleMaterial };
  return rainRes;
}

/**
 * Procedural heavy-rain renderer: one THREE.Points cloud over the whole city,
 * shared wet-road material lerping, and pooled puddle decals on flooded tiles.
 * All per-frame data lives in module singletons/typed arrays — no React state.
 */
export default function RainSystem() {
  const res = getRainResources();
  const pointsRef = useRef<THREE.Object3D | null>(null);
  const puddleRefs = useRef<(THREE.Mesh | null)[]>(new Array(MAX_PUDDLES).fill(null));
  const lastFlood = useRef<number[]>([]);
  const wetApplied = useRef(false);

  useFrame((state, delta) => {
    const { geometry, speeds, material, puddleMaterial } = getRainResources();
    const dt = Math.min(delta, 0.1);
    const intensity = stormFx.intensity;

    // --- Wetness follows intensity: soaks fast, dries slowly -------------
    if (intensity > stormFx.wetness) {
      stormFx.wetness = Math.min(intensity, stormFx.wetness + 0.5 * dt);
    } else {
      stormFx.wetness = Math.max(0, stormFx.wetness - 0.05 * dt);
    }
    const wet = stormFx.wetness;

    // --- Raindrops -------------------------------------------------------
    const points = pointsRef.current;
    if (points) {
      const visible = intensity > 0.01;
      points.visible = visible;
      material.opacity = intensity * 0.55;
      if (visible) {
        const attr = geometry.getAttribute("position") as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        for (let i = 0; i < RAIN_COUNT; i++) {
          let y = arr[i * 3 + 1] - speeds[i] * dt;
          if (y < 0.05) {
            y += VOL_H;
            arr[i * 3] = (Math.random() * 2 - 1) * VOL;
            arr[i * 3 + 2] = (Math.random() * 2 - 1) * VOL;
          }
          arr[i * 3 + 1] = y;
        }
        attr.needsUpdate = true;
      }
    }

    // --- Wet roads (shared instanced materials) --------------------------
    if (wet > 0.001) {
      wetApplied.current = true;
      for (const r of roadMaterials) {
        r.mat.roughness = THREE.MathUtils.lerp(r.origRoughness, WET_ROUGHNESS, wet);
        r.mat.color.copy(r.origColor).multiplyScalar(1 - WET_DARKEN * wet);
      }
    } else if (wetApplied.current) {
      wetApplied.current = false;
      for (const r of roadMaterials) {
        r.mat.roughness = r.origRoughness;
        r.mat.color.copy(r.origColor);
      }
    }

    // --- Puddle decals on flooded tiles ----------------------------------
    if (stormFx.floodTiles.length && stormFx.floodTiles !== lastFlood.current) {
      lastFlood.current = stormFx.floodTiles;
    }
    const tiles = lastFlood.current;
    const t = state.clock.elapsedTime;
    puddleMaterial.opacity = Math.min(0.8, wet * 0.9) * (0.88 + Math.sin(t * 1.7) * 0.12);
    for (let i = 0; i < MAX_PUDDLES; i++) {
      const mesh = puddleRefs.current[i];
      if (!mesh) continue;
      const show = i < tiles.length && wet > 0.03;
      mesh.visible = show;
      if (show) {
        const idx = tiles[i];
        const [wx, wz] = tileCenter(idx % GRID, Math.floor(idx / GRID));
        mesh.position.set(wx, 0.055, wz);
        const grow = 0.72 + wet * 0.24 + Math.sin(t * 1.1 + i) * 0.02;
        mesh.scale.set(grow, grow, 1);
      }
    }
    if (wet <= 0.03 && tiles.length && !stormFx.floodTiles.length) lastFlood.current = [];
  });

  return (
    <group>
      <points
        ref={(p) => {
          pointsRef.current = p;
        }}
        geometry={res.geometry}
        material={res.material}
        frustumCulled={false}
        visible={false}
      />
      {Array.from({ length: MAX_PUDDLES }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            puddleRefs.current[i] = m;
          }}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
          material={res.puddleMaterial}
          renderOrder={2}
        >
          <circleGeometry args={[1.05, 20]} />
        </mesh>
      ))}
    </group>
  );
}
