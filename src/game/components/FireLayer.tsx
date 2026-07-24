"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useCityStore } from "../store";
import { asset } from "../assets";
import { getSoftCircle, makeCanvasTexture } from "./textures";
import { mulberry32 } from "../rng";

let flameTex: THREE.CanvasTexture | null = null;
function getFlameTexture(): THREE.CanvasTexture {
  if (!flameTex) {
    flameTex = makeCanvasTexture(128, (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      // layered flame blob
      const blob = (cx: number, cy: number, r: number, inner: string, outer: string) => {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, inner);
        g.addColorStop(1, outer);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      };
      blob(s * 0.5, s * 0.62, s * 0.42, "rgba(255,180,60,0.95)", "rgba(255,120,20,0)");
      blob(s * 0.42, s * 0.55, s * 0.3, "rgba(255,220,120,0.9)", "rgba(255,150,40,0)");
      blob(s * 0.58, s * 0.5, s * 0.24, "rgba(255,240,190,0.95)", "rgba(255,190,80,0)");
      blob(s * 0.5, s * 0.4, s * 0.16, "rgba(255,255,230,0.9)", "rgba(255,220,120,0)");
    });
  }
  return flameTex;
}

const EMBER_COUNT = 22;

/** Fire effects for every burning building (state-driven). */
export function FireLayer() {
  const buildings = useCityStore((s) => s.buildings);
  const burning = Object.values(buildings).filter((b) => b.disasterStatus === "burning");
  const damaged = Object.values(buildings).filter(
    (b) => b.disasterStatus === "damaged" && b.damage > 25,
  );
  return (
    <group>
      {burning.map((b) => (
        <FireEffect key={b.id} buildingId={b.id} />
      ))}
      {damaged.map((b) => (
        <DamageWisp key={b.id} buildingId={b.id} />
      ))}
    </group>
  );
}

function FireEffect({ buildingId }: { buildingId: string }) {
  const buildings = useCityStore((s) => s.buildings);
  const b = buildings[buildingId];
  const group = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);

  const rand = useMemo(() => mulberry32(buildingId.length * 131 + 17), [buildingId]);
  const flames = useMemo(
    () =>
      Array.from({ length: 5 }, (_, i) => ({
        x: (rand() - 0.5) * 0.4,
        z: (rand() - 0.5) * 0.4,
        size: 0.48 + rand() * 0.34,
        phase: rand() * Math.PI * 2,
        speed: 9 + rand() * 5,
        yOff: 0.12 + i * 0.1,
      })),
    [rand],
  );
  const smokes = useMemo(
    () =>
      Array.from({ length: 6 }, () => ({
        phase: rand(),
        drift: 0.15 + rand() * 0.2,
        size: 0.35 + rand() * 0.3,
      })),
    [rand],
  );
  const embers = useMemo(
    () =>
      Array.from({ length: EMBER_COUNT }, () => ({
        x: (rand() - 0.5) * 0.5,
        z: (rand() - 0.5) * 0.5,
        speed: 0.5 + rand() * 0.8,
        phase: rand(),
      })),
    [rand],
  );
  const emberGroup = useRef<THREE.Group>(null);

  useFrame(({ clock }, delta) => {
    const g = group.current;
    if (!g || !b) return;
    const t = clock.elapsedTime;
    const def = asset(b.assetId);
    const baseY = def.size[1] * def.scale * 0.55;

    for (let i = 0; i < g.children.length; i++) {
      const child = g.children[i] as THREE.Sprite;
      if (child.userData.kind !== "flame") continue;
      const f = flames[child.userData.i];
      const flick = 0.75 + Math.sin(t * f.speed + f.phase) * 0.18 + Math.sin(t * 23 + f.phase * 3) * 0.08;
      const sc = f.size * flick;
      child.scale.set(sc, sc * (1.25 + Math.sin(t * 7 + f.phase) * 0.15), 1);
      child.position.set(f.x, baseY + f.yOff + Math.sin(t * 3 + f.phase) * 0.03, f.z);
      (child.material as THREE.SpriteMaterial).opacity = 0.75 + flick * 0.25;
      (child.material as THREE.SpriteMaterial).rotation = Math.sin(t * 2 + f.phase) * 0.2;
    }
    // smoke
    for (const child of g.children) {
      const sp = child as THREE.Sprite;
      if (sp.userData.kind !== "smoke") continue;
      const s = smokes[sp.userData.i];
      const life = (t * 0.16 + s.phase) % 1;
      sp.position.set(
        Math.sin((life + s.phase) * 6) * 0.15 + life * s.drift,
        baseY + 0.4 + life * 2.1,
        Math.cos((life + s.phase) * 5) * 0.12,
      );
      const sc = s.size * (0.6 + life * 1.9);
      sp.scale.set(sc, sc, 1);
      (sp.material as THREE.SpriteMaterial).opacity = (1 - life) * 0.32;
    }
    // embers (sprite-based, cycling upward)
    const eg = emberGroup.current;
    if (eg) {
      for (let i = 0; i < eg.children.length; i++) {
        const sp = eg.children[i] as THREE.Sprite;
        const e = embers[i];
        const life = (t * e.speed * 0.5 + e.phase) % 1;
        sp.position.set(
          e.x + Math.sin(t * 4 + i) * 0.08,
          baseY * 0.6 + life * (baseY + 1.2),
          e.z,
        );
        const sc = 0.045 * (1 - life * 0.6);
        sp.scale.set(sc, sc, 1);
        (sp.material as THREE.SpriteMaterial).opacity = (1 - life) * 0.9;
      }
    }
    if (light.current) {
      light.current.intensity = 2.4 + Math.sin(t * 11) * 0.7 + Math.sin(t * 27) * 0.4;
      light.current.position.y = baseY + 0.5;
    }
    void delta;
  });

  if (!b) return null;
  const cx = b.x + b.w / 2 - 12;
  const cz = b.y + b.d / 2 - 12;

  return (
    <group position={[cx, 0, cz]}>
      <group ref={group}>
        {flames.map((f, i) => (
          <sprite key={i} userData={{ kind: "flame", i }}>
            <spriteMaterial
              map={getFlameTexture()}
              transparent
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
        ))}
        {smokes.map((s, i) => (
          <sprite key={`s${i}`} userData={{ kind: "smoke", i }}>
            <spriteMaterial
              map={getSoftCircle()}
              color="#43434e"
              transparent
              opacity={0.25}
              depthWrite={false}
            />
          </sprite>
        ))}
      </group>
      <group ref={emberGroup} position={[0, 0.3, 0]}>
        {embers.map((e, i) => (
          <sprite key={i}>
            <spriteMaterial
              map={getSoftCircle()}
              color="#ffb14d"
              transparent
              opacity={0.9}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
        ))}
      </group>
      <pointLight ref={light} color="#ff8a3c" intensity={2.4} distance={4.5} decay={2} />
    </group>
  );
}

/** Thin smoke wisp over recently damaged buildings (fades out). */
function DamageWisp({ buildingId }: { buildingId: string }) {
  const buildings = useCityStore((s) => s.buildings);
  const b = buildings[buildingId];
  const group = useRef<THREE.Group>(null);
  const born = useRef(-1);

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g || !b) return;
    if (born.current < 0) born.current = clock.elapsedTime;
    const age = clock.elapsedTime - born.current;
    const def = asset(b.assetId);
    const baseY = def.size[1] * def.scale * 0.7;
    const fade = Math.max(0, 1 - age / 14);
    for (let i = 0; i < g.children.length; i++) {
      const sp = g.children[i] as THREE.Sprite;
      const life = (clock.elapsedTime * 0.14 + i * 0.31) % 1;
      sp.position.set(Math.sin((life + i) * 5) * 0.12, baseY + life * 1.4, 0);
      const sc = 0.28 * (0.6 + life * 1.4);
      sp.scale.set(sc, sc, 1);
      (sp.material as THREE.SpriteMaterial).opacity = (1 - life) * 0.16 * fade;
    }
  });

  if (!b) return null;
  return (
    <group position={[b.x + b.w / 2 - 12, 0, b.y + b.d / 2 - 12]}>
      <group ref={group}>
        {[0, 1, 2].map((i) => (
          <sprite key={i}>
            <spriteMaterial
              map={getSoftCircle()}
              color="#4a4a52"
              transparent
              opacity={0}
              depthWrite={false}
            />
          </sprite>
        ))}
      </group>
    </group>
  );
}
