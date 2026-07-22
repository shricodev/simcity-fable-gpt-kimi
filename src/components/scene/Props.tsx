"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { GRID, TILE } from "@/config/constants";
import { useMeshSpecs } from "@/hooks/useAssets";
import { tileCenter } from "@/lib/grid";
import { atmo } from "@/systems/atmosphere";
import { useGameStore } from "@/store/gameStore";

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

interface Instance {
  x: number; // world
  z: number;
  rotY: number;
  scale: number;
}

function InstancedProp({ assetId, instances, max = 340 }: { assetId: string; instances: Instance[]; max?: number }) {
  const specs = useMeshSpecs(assetId, "prop");
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);

  useEffect(() => {
    specs.forEach((spec, si) => {
      const mesh = refs.current[si];
      if (!mesh) return;
      instances.forEach((inst, i) => {
        _q.setFromAxisAngle(UP, inst.rotY);
        _m.compose(_p.set(inst.x, 0, inst.z), _q, _s.set(inst.scale, inst.scale, inst.scale));
        _m.multiply(spec.matrix);
        mesh.setMatrixAt(i, _m);
      });
      mesh.count = instances.length;
      mesh.instanceMatrix.needsUpdate = true;
    });
  }, [specs, instances]);

  return (
    <group>
      {specs.map((spec, si) => (
        <instancedMesh
          key={si}
          ref={(m) => {
            refs.current[si] = m;
          }}
          args={[spec.geometry, spec.material, max]}
          count={instances.length}
          castShadow
          frustumCulled={false}
        />
      ))}
    </group>
  );
}

function useStreetlights() {
  const roadVersion = useGameStore((s) => s.roadVersion);
  return useMemo(() => {
    void roadVersion;
    const s = useGameStore.getState();
    const out: Instance[] = [];
    for (const t of s.tiles) {
      if (t.kind !== "road" || t.roundabout) continue;
      if ((t.x * 7 + t.z * 5) % 4 !== 0) continue;
      const [wx, wz] = tileCenter(t.x, t.z);
      const vertical = (t.roadMask & 0b0101) !== 0 && (t.roadMask & 0b1010) === 0;
      const sign = (t.x + t.z) % 2 === 0 ? 1 : -1;
      const off = 0.74 * (TILE / 2);
      let ox = 0, oz = 0, rot = 0;
      if (vertical) {
        ox = sign * off;
        rot = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
      } else {
        oz = sign * off;
        rot = sign > 0 ? Math.PI : 0;
      }
      out.push({ x: wx + ox, z: wz + oz, rotY: rot, scale: 1 });
    }
    return out;
  }, [roadVersion]);
}

let shadowTex: THREE.CanvasTexture | null = null;
function getShadowTexture() {
  if (shadowTex) return shadowTex;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 3, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(10, 14, 20, 0.7)");
  grad.addColorStop(1, "rgba(10, 14, 20, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  shadowTex = new THREE.CanvasTexture(canvas);
  return shadowTex;
}

const X_FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

/** Instanced soft blobs under trees so they don't float visually. */
function TreeShadows({ instances }: { instances: Instance[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: getShadowTexture(),
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      }),
    [],
  );

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    instances.forEach((inst, i) => {
      const size = 1.0 + inst.scale * 0.5;
      _m.compose(_p.set(inst.x, 0.04, inst.z), X_FLAT, _s.set(size, size, 1));
      mesh.setMatrixAt(i, _m);
    });
    mesh.count = instances.length;
    mesh.instanceMatrix.needsUpdate = true;
  }, [instances]);

  return (
    <instancedMesh ref={ref} args={[undefined, material, 340]} count={instances.length} frustumCulled={false} renderOrder={1}>
      <planeGeometry args={[1, 1]} />
    </instancedMesh>
  );
}

function makeGlowTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255, 214, 140, 0.95)");
  grad.addColorStop(0.35, "rgba(255, 190, 100, 0.4)");
  grad.addColorStop(1, "rgba(255, 180, 90, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let glowMaterial: THREE.SpriteMaterial | null = null;
function getGlowMaterial() {
  if (!glowMaterial) {
    glowMaterial = new THREE.SpriteMaterial({
      map: makeGlowTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }
  return glowMaterial;
}

function StreetlightGlows({ lights }: { lights: Instance[] }) {
  const material = getGlowMaterial();

  useFrame(() => {
    getGlowMaterial().opacity = atmo.glow * 0.5;
  });

  return (
    <group>
      {lights.map((l, i) => (
        <sprite key={i} position={[l.x, 1.9, l.z]} scale={[1.15, 1.15, 1]} material={material} />
      ))}
    </group>
  );
}

export default function Props() {
  const trees = useGameStore((s) => s.trees);
  const propVersion = useGameStore((s) => s.propVersion);

  const treeInstances = useMemo(() => {
    void propVersion;
    const large: Instance[] = [];
    const small: Instance[] = [];
    for (const [key, t] of Object.entries(trees)) {
      const i = Number(key);
      const [wx, wz] = tileCenter(i % GRID, Math.floor(i / GRID));
      const inst = { x: wx + t.offX, z: wz + t.offZ, rotY: t.rotY, scale: t.scale };
      (t.assetId === "tree-large-01" ? large : small).push(inst);
    }
    return { large, small };
  }, [trees, propVersion]);

  const lights = useStreetlights();

  return (
    <group>
      <InstancedProp assetId="tree-large-01" instances={treeInstances.large} />
      <InstancedProp assetId="tree-small-01" instances={treeInstances.small} />
      <TreeShadows instances={[...treeInstances.large, ...treeInstances.small]} />
      <InstancedProp assetId="streetlight-curved-01" instances={lights} max={200} />
      <StreetlightGlows lights={lights} />
    </group>
  );
}
