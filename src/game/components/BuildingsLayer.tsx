"use client";

import { memo, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { Building } from "../types";
import { asset } from "../assets";
import { useCityStore } from "../store";
import { useClonedModel } from "./models";
import { DustPuff } from "./Fx";
import { dayNight, getSoftCircle } from "./textures";
import { hash01 } from "../rng";

function footprintCenter(b: Building): [number, number] {
  return [b.x + b.w / 2 - 12, b.y + b.d / 2 - 12];
}

export function BuildingsLayer() {
  const buildings = useCityStore((s) => s.buildings);
  return (
    <group>
      {Object.values(buildings).map((b) =>
        b.kind === "park" ? (
          <ParkModel key={b.id} b={b} />
        ) : (
          <BuildingModel key={b.id} b={b} />
        ),
      )}
    </group>
  );
}

const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

const BuildingModel = memo(function BuildingModel({ b }: { b: Building }) {
  const def = asset(b.assetId);
  const model = useClonedModel(b.assetId, { cloneMaterials: true });
  const group = useRef<THREE.Group>(null);

  const materials = useMemo(() => {
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const mat = m.material as THREE.MeshStandardMaterial;
        // give the power plant a distinct warm-industrial cast
        if (b.kind === "power") mat.color.set("#ffd9a8");
        mat.userData.base = mat.color.clone();
      }
    });
    return null;
  }, [model, b.kind]);

  // refs below are only touched inside useFrame (never during render)
  const anim = useRef({ t: 1, key: -1 });
  const tint = useRef(1);
  const lastApplied = useRef({ tint: 1, storm: -1 });
  const [puff, setPuff] = useState(false);
  const [prevKey, setPrevKey] = useState(b.animKey);
  if (prevKey !== b.animKey) {
    setPrevKey(b.animKey);
    setPuff(true);
  }

  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    if (anim.current.key !== b.animKey) {
      anim.current.key = b.animKey;
      anim.current.t = 0;
    }
    if (anim.current.t < 1) {
      anim.current.t = Math.min(1, anim.current.t + delta / 0.55);
      const e = easeOutBack(anim.current.t);
      g.scale.set(def.scale, def.scale * Math.max(0.02, e), def.scale);
    } else if (g.scale.y !== def.scale) {
      g.scale.set(def.scale, def.scale, def.scale);
    }
    // power tint + disaster charring + wet sheen (applied only on change)
    const disasterDarken = b.damage > 0 ? (b.damage / 100) * 0.4 : 0;
    const burnDarken = b.disasterStatus === "burning" ? 0.15 : 0;
    const target = Math.max(0.32, (b.powered ? 1 : 0.48) - disasterDarken - burnDarken);
    tint.current += (target - tint.current) * Math.min(1, delta * 6);
    const storm = useCityStore.getState().incidentMods.stormFactor;
    const la = lastApplied.current;
    if (Math.abs(tint.current - la.tint) > 0.006 || Math.abs(storm - la.storm) > 0.01) {
      la.tint = tint.current;
      la.storm = storm;
      const v = tint.current;
      const wetRough = 1 - storm * 0.42;
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = m.material as THREE.MeshStandardMaterial;
        const base = mat.userData.base as THREE.Color | undefined;
        if (base) mat.color.copy(base).multiplyScalar(v);
        mat.roughness = wetRough;
      });
    }
    void materials;
  });

  const [cx, cz] = footprintCenter(b);
  const smokes = b.kind === "power" || (b.kind === "industrial" && b.powered);
  const smokeHeight = def.size[1] * def.scale;
  return (
    <group position={[cx, 0, cz]} rotation={[0, b.rot * (Math.PI / 2), 0]}>
      <group ref={group} scale={[def.scale, def.scale, def.scale]}>
        <primitive object={model} />
      </group>
      {smokes && <SmokeStack height={smokeHeight} heavy={b.kind === "power"} />}
      {puff && <DustPuff pos={[0, 0.15, 0]} color="#cfc0a4" onDone={() => setPuff(false)} />}
    </group>
  );
});

/** Gentle looping chimney smoke. */
function SmokeStack({ height, heavy }: { height: number; heavy?: boolean }) {
  const group = useRef<THREE.Group>(null);
  const count = heavy ? 6 : 4;
  const seeds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        phase: i / count,
        drift: 0.12 + (i % 3) * 0.05,
        size: (heavy ? 0.22 : 0.15) + (i % 2) * 0.06,
      })),
    [count, heavy],
  );
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const t = clock.elapsedTime;
    const dim = 0.45 + 0.55 * dayNight.dayF;
    for (let i = 0; i < g.children.length; i++) {
      const sp = g.children[i] as THREE.Sprite;
      const s = seeds[i];
      const life = (t * (heavy ? 0.22 : 0.18) + s.phase) % 1;
      sp.position.set(
        Math.sin((life + s.phase) * 5) * 0.1 + life * s.drift,
        life * (heavy ? 1.6 : 1.1),
        Math.cos((life + s.phase) * 4) * 0.08,
      );
      const sc = s.size * (0.5 + life * 1.6);
      sp.scale.set(sc, sc, 1);
      (sp.material as THREE.SpriteMaterial).opacity =
        (1 - life) * (heavy ? 0.34 : 0.22) * dim;
    }
  });
  return (
    <group ref={group} position={[0, height * 0.92, 0]}>
      {seeds.map((s, i) => (
        <sprite key={i}>
          <spriteMaterial
            map={getSoftCircle()}
            color="#c8ccd4"
            transparent
            opacity={0.2}
            depthWrite={false}
          />
        </sprite>
      ))}
    </group>
  );
}

/** Parks are composed from primitives + environment models. */
const ParkModel = memo(function ParkModel({ b }: { b: Building }) {
  const seed = useCityStore((s) => s.seed);
  const treeA = useClonedModel(
    hash01(seed, b.x, b.y, 41) > 0.5 ? "tree-large-01" : "tree-small-01",
  );
  const treeB = useClonedModel("tree-small-01");
  const planter = useClonedModel("planter-01");
  const lamp = useClonedModel("streetlight-curved-01");
  const group = useRef<THREE.Group>(null);

  const layout = useMemo(() => {
    const h = (salt: number) => hash01(seed, b.x, b.y, salt);
    return {
      treeA: { x: -0.26 + h(42) * 0.12, z: -0.24 + h(43) * 0.14, s: 1.05 + h(44) * 0.3 },
      treeB: { x: 0.24 - h(45) * 0.1, z: 0.26 - h(46) * 0.1, s: 1.0 + h(47) * 0.25 },
      planter: { x: 0.25 - h(48) * 0.08, z: -0.25 + h(49) * 0.08, r: h(50) * Math.PI },
      lamp: { x: -0.3, z: 0.32, r: Math.PI * (0.5 + h(51)) },
    };
  }, [seed, b.x, b.y]);

  const anim = useRef({ t: 1, key: -1 });
  const [puff, setPuff] = useState(false);
  const [prevKey, setPrevKey] = useState(b.animKey);
  if (prevKey !== b.animKey) {
    setPrevKey(b.animKey);
    setPuff(true);
  }
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    if (anim.current.key !== b.animKey) {
      anim.current.key = b.animKey;
      anim.current.t = 0;
    }
    if (anim.current.t < 1) {
      anim.current.t = Math.min(1, anim.current.t + delta / 0.45);
      const e = easeOutBack(anim.current.t);
      g.scale.set(1, Math.max(0.02, e), 1);
    } else if (g.scale.y !== 1) g.scale.set(1, 1, 1);
  });

  const [cx, cz] = footprintCenter(b);
  return (
    <group position={[cx, 0, cz]}>
      <group ref={group}>
        {/* lawn pad */}
        <mesh position={[0, 0.02, 0]} receiveShadow>
          <boxGeometry args={[0.94, 0.045, 0.94]} />
          <meshStandardMaterial color="#63ab58" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.045, 0]} receiveShadow>
          <boxGeometry args={[0.7, 0.012, 0.7]} />
          <meshStandardMaterial color="#74bd66" roughness={0.9} />
        </mesh>
        {/* path */}
        <mesh position={[0, 0.052, 0]} rotation={[0, Math.PI / 4, 0]} receiveShadow>
          <boxGeometry args={[1.1, 0.008, 0.16]} />
          <meshStandardMaterial color="#d8c9a3" roughness={0.95} />
        </mesh>
        <primitive object={treeA} position={[layout.treeA.x, 0.045, layout.treeA.z]} scale={layout.treeA.s} />
        <primitive object={treeB} position={[layout.treeB.x, 0.045, layout.treeB.z]} scale={layout.treeB.s} />
        <primitive object={planter} position={[layout.planter.x, 0.045, layout.planter.z]} rotation={[0, layout.planter.r, 0]} />
        <primitive object={lamp} position={[layout.lamp.x, 0.045, layout.lamp.z]} rotation={[0, layout.lamp.r, 0]} />
      </group>
      {puff && <DustPuff pos={[0, 0.15, 0]} color="#b9d9a4" onDone={() => setPuff(false)} />}
    </group>
  );
});
