"use client";

import { useFrame } from "@react-three/fiber";
import React, { Component, type ReactNode, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { TILE } from "@/config/constants";
import { darkVariant, useNormalizedScene } from "@/hooks/useAssets";
import { tileCenter } from "@/lib/grid";
import { hash2 } from "@/lib/random";
import { simClock } from "@/systems/dayClock";
import { useGameStore } from "@/store/gameStore";
import type { Building } from "@/types/game";

const FALLBACK_COLORS: Record<string, string> = {
  residential: "#7fbf6a",
  commercial: "#6aa7d8",
  industrial: "#d8b46a",
  civic: "#b0a3d8",
  power: "#e0c46a",
  fire: "#d87a6a",
  park: "#5da24f",
};

let blobTexture: THREE.CanvasTexture | null = null;
/** Soft dark radial blob — cheap contact shadow that grounds each building. */
function getBlobTexture() {
  if (blobTexture) return blobTexture;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(10, 14, 20, 0.85)");
  grad.addColorStop(0.55, "rgba(10, 14, 20, 0.55)");
  grad.addColorStop(1, "rgba(10, 14, 20, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  blobTexture = new THREE.CanvasTexture(canvas);
  return blobTexture;
}

function ContactShadow({ w, d }: { w: number; d: number }) {
  const tex = getBlobTexture();
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.045, 0]} renderOrder={1}>
      <planeGeometry args={[w * TILE * 1.3, d * TILE * 1.3]} />
      <meshBasicMaterial map={tex} transparent opacity={0.42} depthWrite={false} />
    </mesh>
  );
}

class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function FallbackBox({ b }: { b: Building }) {
  return (
    <mesh position={[0, 0.6, 0]} castShadow receiveShadow>
      <boxGeometry args={[b.w * TILE * 0.8, 1.2, b.d * TILE * 0.8]} />
      <meshStandardMaterial color={FALLBACK_COLORS[b.kind] ?? "#999"} roughness={0.8} />
    </mesh>
  );
}

const easeOutBack = (t: number) => {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

const ANIM = 0.8;

/** Rise/scale-in construction animation + a dust ring while building. */
function useConstructionAnim(builtAt: number, group: React.RefObject<THREE.Group | null>) {
  const done = useRef(false);
  useEffect(() => {
    done.current = simClock.t - builtAt > ANIM;
  }, [builtAt]);
  useFrame(() => {
    const g = group.current;
    if (!g || done.current) return;
    const age = simClock.t - builtAt;
    if (age >= ANIM) {
      g.scale.set(1, 1, 1);
      done.current = true;
      return;
    }
    const t = Math.max(age / ANIM, 0.001);
    const s = easeOutBack(t);
    g.scale.set(0.4 + 0.6 * s, Math.max(s, 0.02), 0.4 + 0.6 * s);
  });
}

const CHAR_COLOR = new THREE.Color("#241d18");

function ModelBuilding({ b }: { b: Building }) {
  const scene = useNormalizedScene(b.assetId, "building");

  // Material state: scorched (fire damage) > unpowered dark > original.
  // Scorch clones per mesh (GLTF materials are shared across building clones).
  useEffect(() => {
    const scorched = b.status === "burning" || b.damage > 0.02;
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (!mesh.userData.origMat) mesh.userData.origMat = mesh.material;
      const orig = mesh.userData.origMat as THREE.Material;
      if (scorched) {
        const src = orig as THREE.MeshStandardMaterial;
        let scorch = mesh.userData.scorchMat as THREE.MeshStandardMaterial | undefined;
        if (!scorch) {
          scorch = src.clone();
          mesh.userData.scorchMat = scorch;
        }
        if (scorch.isMeshStandardMaterial && src.isMeshStandardMaterial) {
          const d = Math.min(1, Math.max(b.damage, b.status === "burning" ? 0.15 : 0));
          scorch.color.copy(src.color).multiplyScalar(1 - 0.5 * d).lerp(CHAR_COLOR, 0.55 * d);
          scorch.roughness = Math.min(1, src.roughness + 0.3 * d);
          scorch.emissive.setRGB(0, 0, 0);
          scorch.emissiveIntensity = 0; // burned windows stay dark at night
        }
        mesh.material = scorch;
      } else {
        mesh.material = b.powered ? orig : darkVariant(orig);
        const scorch = mesh.userData.scorchMat as THREE.Material | undefined;
        if (scorch) {
          scorch.dispose();
          delete mesh.userData.scorchMat;
        }
      }
    });
    return () => {
      // Dispose per-building scorch clones when the mesh unmounts
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const scorch = mesh.userData.scorchMat as THREE.Material | undefined;
        if (scorch) {
          scorch.dispose();
          delete mesh.userData.scorchMat;
        }
      });
    };
  }, [scene, b.powered, b.status, b.damage]);

  return <primitive object={scene} />;
}

function ParkTile({ b }: { b: Building }) {
  const large = useNormalizedScene("tree-large-01", "prop");
  const small = useNormalizedScene("tree-small-01", "prop");
  const planter = useNormalizedScene("planter-01", "prop");
  const j = (n: number) => (hash2(b.x, b.z, b.variantSeed + n) - 0.5) * 0.5;

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]} receiveShadow>
        <planeGeometry args={[TILE * 0.94, TILE * 0.94]} />
        <meshStandardMaterial color="#63a851" roughness={0.95} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
        <planeGeometry args={[TILE * 0.24, TILE * 0.9]} />
        <meshStandardMaterial color="#cbb98d" roughness={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[0, 0.025, 0]}>
        <planeGeometry args={[TILE * 0.24, TILE * 0.9]} />
        <meshStandardMaterial color="#cbb98d" roughness={1} />
      </mesh>
      <group position={[-0.55 + j(1), 0.02, -0.5 + j(2)]} scale={0.85}>
        <primitive object={large} />
      </group>
      <group position={[0.55 + j(3), 0.02, 0.5 + j(4)]} scale={0.7}>
        <primitive object={small} />
      </group>
      <group position={[0.55, 0.02, -0.55]}>
        <primitive object={planter} />
      </group>
      <group position={[-0.55, 0.02, 0.55]}>
        <primitive object={useMemo(() => planter.clone(true), [planter])} />
      </group>
    </group>
  );
}

function BuildingMesh({ b }: { b: Building }) {
  const group = useRef<THREE.Group>(null);
  useConstructionAnim(b.builtAt, group);

  const [wx, wz] = useMemo(() => {
    const [ox, oz] = tileCenter(b.x, b.z);
    return [ox + ((b.w - 1) * TILE) / 2, oz + ((b.d - 1) * TILE) / 2];
  }, [b.x, b.z, b.w, b.d]);

  return (
    <group position={[wx, 0, wz]}>
      <group ref={group} rotation={[0, b.rotY, 0]}>
        {b.kind !== "park" && <ContactShadow w={b.w} d={b.d} />}
        <ModelBoundary fallback={<FallbackBox b={b} />}>
          {b.kind === "park" ? <ParkTile b={b} /> : <ModelBuilding b={b} />}
        </ModelBoundary>
        {b.kind === "fire" && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
            <ringGeometry args={[TILE * 0.42, TILE * 0.5, 32]} />
            <meshBasicMaterial color="#e05548" transparent opacity={0.7} />
          </mesh>
        )}
      </group>
    </group>
  );
}

const MemoBuilding = React.memo(BuildingMesh, (a, z) => {
  const p = a.b, n = z.b;
  return (
    p.assetId === n.assetId &&
    p.level === n.level &&
    p.powered === n.powered &&
    p.builtAt === n.builtAt &&
    p.rotY === n.rotY &&
    p.status === n.status &&
    p.damage === n.damage
  );
});

export default function Buildings() {
  const buildings = useGameStore((s) => s.buildings);
  return (
    <group>
      {Object.values(buildings).map((b) => (
        <MemoBuilding key={b.id} b={b} />
      ))}
    </group>
  );
}
