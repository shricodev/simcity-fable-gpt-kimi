"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { shoreDistance, tileToWorld } from "../city/grid";
import { useCityStore } from "../store";
import { dayNight } from "./textures";

interface Puddle {
  x: number;
  z: number;
  scale: number;
  rippleSeed: number;
}

/** Rain puddles on low-lying roads with expanding ripple rings. */
export function PuddleLayer() {
  const seed = useCityStore((s) => s.seed);
  const roads = useCityStore((s) => s.roads);
  const smooth = useRef(0);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const rippleMats = useRef<THREE.MeshBasicMaterial[]>([]);
  const rippleMeshes = useRef<THREE.Mesh[]>([]);

  const puddles = useMemo(() => {
    const lows = Object.values(roads)
      .map((r) => ({ r, low: shoreDistance(seed, r.x, r.y) }))
      .filter((c) => c.low <= 3.2)
      .sort((a, b) => a.low - b.low)
      .slice(0, 14);
    return lows.map(({ r }, i): Puddle => {
      const [wx, wz] = tileToWorld(r.x, r.y);
      return {
        x: wx + ((i * 37 % 10) / 10 - 0.5) * 0.3,
        z: wz + ((i * 53 % 10) / 10 - 0.5) * 0.3,
        scale: 0.55 + ((i * 29) % 10) / 22,
        rippleSeed: (i * 0.37) % 1,
      };
    });
  }, [roads, seed]);

  const rippleGeo = useMemo(() => new THREE.RingGeometry(0.8, 1, 24), []);
  const puddleGeo = useMemo(() => new THREE.CircleGeometry(0.5, 20), []);

  useFrame(({ clock }, delta) => {
    const target = useCityStore.getState().incidentMods.stormFactor;
    smooth.current += (target - smooth.current) * Math.min(1, delta * 0.9);
    const s = Math.max(0, smooth.current - 0.35) / 0.65; // puddles form after rain starts
    if (mat.current) {
      mat.current.opacity = Math.min(0.52, s * 0.52) * (0.7 + dayNight.dayF * 0.3);
    }
    const t = clock.elapsedTime;
    for (let i = 0; i < rippleMeshes.current.length; i++) {
      const mesh = rippleMeshes.current[i];
      const m = rippleMats.current[i];
      if (!mesh || !m) continue;
      const puddle = puddles[Math.floor(i / 2)];
      const phase = (t * 0.45 + puddle.rippleSeed + (i % 2) * 0.5) % 1;
      const sc = (0.08 + phase * 0.3) * puddle.scale;
      mesh.scale.set(sc, sc, sc);
      m.opacity = (1 - phase) * 0.22 * s;
    }
  });

  if (puddles.length === 0) return null;
  return (
    <group renderOrder={2}>
      {puddles.map((p, i) => (
        <mesh
          key={i}
          geometry={puddleGeo}
          position={[p.x, 0.028, p.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[p.scale, p.scale * 0.8, p.scale]}
        >
          <meshBasicMaterial
            ref={i === 0 ? mat : undefined}
            color="#22475e"
            transparent
            opacity={0}
            depthWrite={false}
          />
        </mesh>
      ))}
      {puddles.flatMap((p, i) =>
        [0, 1].map((j) => (
          <mesh
            key={`r${i}-${j}`}
            geometry={rippleGeo}
            position={[p.x, 0.032, p.z]}
            rotation={[-Math.PI / 2, 0, 0]}
            ref={(m) => {
              if (m) rippleMeshes.current[i * 2 + j] = m;
            }}
          >
            <meshBasicMaterial
              ref={(m) => {
                if (m) rippleMats.current[i * 2 + j] = m;
              }}
              color="#9fc4d8"
              transparent
              opacity={0}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        )),
      )}
    </group>
  );
}
