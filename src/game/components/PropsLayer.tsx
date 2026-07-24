"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { generateStarterCity } from "../city/starter";
import { tileToWorld } from "../city/grid";
import { hash01 } from "../rng";
import { useCityStore } from "../store";
import { ModelInstances, RawInstances, type InstanceTransform } from "./Instanced";
import { useClonedModel } from "./models";
import { dayNight, getSoftCircle } from "./textures";

/**
 * Environment dressing: starter-city trees/planters/signs, park trees, and
 * streetlights derived from the road network (with night glow).
 */
export function PropsLayer() {
  const seed = useCityStore((s) => s.seed);
  const roads = useCityStore((s) => s.roads);

  // ---- trees: starter scatter + one per park (instanced per variant) ----
  const trees = useMemo(() => {
    const large: InstanceTransform[] = [];
    const small: InstanceTransform[] = [];
    for (const p of generateStarterCity(seed).props) {
      if (p.asset === "tree-large-01")
        large.push({ pos: [p.x, 0, p.z], rotY: p.rot, scale: p.scale });
      else if (p.asset === "tree-small-01")
        small.push({ pos: [p.x, 0, p.z], rotY: p.rot, scale: p.scale });
    }
    return { large, small };
  }, [seed]);

  // ---- decorative non-tree props from the starter layout ----
  const decor = useMemo(
    () => generateStarterCity(seed).props.filter((p) => !p.asset.startsWith("tree")),
    [seed],
  );

  // ---- streetlights along roads ----
  const lights = useMemo(() => {
    const poles: InstanceTransform[] = [];
    const heads: InstanceTransform[] = [];
    const pools: InstanceTransform[] = [];
    for (const r of Object.values(roads)) {
      const degree = [1, 2, 4, 8].reduce((n, b) => n + (r.mask & b ? 1 : 0), 0);
      const h = hash01(seed, r.x, r.y, 61);
      const want = degree >= 3 ? true : degree === 2 ? h < 0.4 : h < 0.2;
      if (!want) continue;
      const [wx, wz] = tileToWorld(r.x, r.y);
      // pick a corner (deterministic); pole stands on the sidewalk corner
      const corner = Math.floor(hash01(seed, r.x, r.y, 62) * 4);
      const cx = corner === 1 || corner === 2 ? 0.42 : -0.42;
      const cz = corner >= 2 ? 0.42 : -0.42;
      const px = wx + cx;
      const pz = wz + cz;
      // lamp head overhangs toward the tile center
      const dx = wx - px;
      const dz = wz - pz;
      const rotY = Math.atan2(dx, dz) + Math.PI;
      poles.push({ pos: [px, 0, pz], rotY, scale: 1.15 });
      const len = Math.hypot(dx, dz) || 1;
      const hx = px + (dx / len) * 0.2;
      const hz = pz + (dz / len) * 0.2;
      heads.push({ pos: [hx, 0.58, hz] });
      pools.push({ pos: [hx, 0.03, hz] });
    }
    return { poles, heads, pools };
  }, [roads, seed]);

  return (
    <group>
      <ModelInstances assetId="tree-large-01" transforms={trees.large} />
      <ModelInstances assetId="tree-small-01" transforms={trees.small} />
      <ModelInstances assetId="streetlight-square-01" transforms={lights.poles} />
      {decor.map((p, i) => (
        <DecorProp key={i} asset={p.asset} pos={[p.x, 0, p.z]} rot={p.rot ?? 0} scale={p.scale ?? 1} />
      ))}
      <LightGlows heads={lights.heads} pools={lights.pools} />
    </group>
  );
}

function DecorProp({
  asset,
  pos,
  rot,
  scale,
}: {
  asset: string;
  pos: [number, number, number];
  rot: number;
  scale: number;
}) {
  const model = useClonedModel(asset);
  return <primitive object={model} position={pos} rotation={[0, rot, 0]} scale={[scale, scale, scale]} />;
}

function LightGlows({
  heads,
  pools,
}: {
  heads: InstanceTransform[];
  pools: InstanceTransform[];
}) {
  const sphereGeo = useMemo(() => new THREE.IcosahedronGeometry(0.045, 1), []);
  const poolGeo = useMemo(() => new THREE.CircleGeometry(0.62, 20), []);
  const headMat = getGlowMaterials().head;
  const poolMat = getGlowMaterials().pool;
  useFrame(() => {
    const m = getGlowMaterials();
    m.head.opacity = dayNight.nightF * 0.95;
    m.pool.opacity = dayNight.nightF * 0.34;
  });
  const flatPools = useMemo(() => pools.map((p) => ({ ...p })), [pools]);
  return (
    <group>
      <RawInstances geometry={sphereGeo} material={headMat} transforms={heads} />
      {/* pools lie flat */}
      <PoolInstances geometry={poolGeo} material={poolMat} transforms={flatPools} />
    </group>
  );
}

let glowMats: { head: THREE.MeshBasicMaterial; pool: THREE.MeshBasicMaterial } | null = null;
function getGlowMaterials() {
  if (!glowMats) {
    glowMats = {
      head: new THREE.MeshBasicMaterial({
        color: "#ffe2b0",
        transparent: true,
        opacity: 0,
        toneMapped: false,
      }),
      pool: new THREE.MeshBasicMaterial({
        map: getSoftCircle(),
        color: "#ffc978",
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    };
  }
  return glowMats;
}

function PoolInstances({
  geometry,
  material,
  transforms,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  transforms: InstanceTransform[];
}) {
  const tmp = useMemo(() => new THREE.Object3D(), []);
  if (transforms.length === 0) return null;
  return (
    <instancedMesh
      key={transforms.length}
      ref={(im) => {
        if (!im) return;
        for (let i = 0; i < transforms.length; i++) {
          const t = transforms[i];
          tmp.position.set(t.pos[0], t.pos[1], t.pos[2]);
          tmp.rotation.set(-Math.PI / 2, 0, 0);
          tmp.scale.setScalar(t.scale ?? 1);
          tmp.updateMatrix();
          im.setMatrixAt(i, tmp.matrix);
        }
        im.instanceMatrix.needsUpdate = true;
      }}
      args={[geometry, material, transforms.length]}
      frustumCulled={false}
      renderOrder={2}
    />
  );
}
