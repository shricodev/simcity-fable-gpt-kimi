"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { mulberry32 } from "../rng";
import { useCityStore } from "../store";
import { getSoftCircle } from "./textures";

/** Short-lived dust puff burst. */
export function DustPuff({
  pos,
  color = "#cfc0a4",
  onDone,
}: {
  pos: [number, number, number];
  color?: string;
  onDone?: () => void;
}) {
  const life = useRef(0);
  const group = useRef<THREE.Group>(null);
  const sprites = useMemo(() => {
    const rand = mulberry32(Math.floor(pos[0] * 91 + pos[2] * 57 + 13));
    return Array.from({ length: 7 }, () => {
      const a = rand() * Math.PI * 2;
      return {
        dir: [Math.cos(a) * (0.25 + rand() * 0.3), 0.18 + rand() * 0.28, Math.sin(a) * (0.25 + rand() * 0.3)] as const,
        size: 0.14 + rand() * 0.16,
        spin: rand() * Math.PI,
      };
    });
  }, [pos]);

  useFrame((_, delta) => {
    life.current += delta;
    const t = life.current / 0.55;
    if (t >= 1) {
      onDone?.();
      if (group.current) group.current.visible = false;
      return;
    }
    const g = group.current;
    if (!g) return;
    for (let i = 0; i < g.children.length; i++) {
      const sp = g.children[i] as THREE.Sprite;
      const d = sprites[i];
      sp.position.set(d.dir[0] * t, d.dir[1] * t, d.dir[2] * t);
      const sc = d.size * (0.5 + t * 1.3);
      sp.scale.set(sc, sc, 1);
      (sp.material as THREE.SpriteMaterial).opacity = (1 - t) * 0.65;
    }
  });

  return (
    <group ref={group} position={pos}>
      {sprites.map((s, i) => (
        <sprite key={i} scale={[s.size, s.size, 1]}>
          <spriteMaterial
            map={getSoftCircle()}
            color={color}
            transparent
            opacity={0.6}
            depthWrite={false}
            rotation={s.spin}
          />
        </sprite>
      ))}
    </group>
  );
}

/** Store-driven effects: floating costs, placement puffs, upgrade sparkles. */
export function FxLayer() {
  const fx = useCityStore((s) => s.fx);
  const removeFx = useCityStore((s) => s.removeFx);
  return (
    <group>
      {fx.map((f) => {
        if (f.kind === "cost") {
          return <FloatingText key={f.id} id={f.id} pos={f.pos} text={f.text ?? ""} />;
        }
        return (
          <DustPuff
            key={f.id}
            pos={f.pos}
            color={f.kind === "upgrade" ? "#ffd34d" : "#cfc0a4"}
            onDone={() => removeFx(f.id)}
          />
        );
      })}
    </group>
  );
}

function FloatingText({ id, pos, text }: { id: number; pos: [number, number, number]; text: string }) {
  const removeFx = useCityStore((s) => s.removeFx);
  return (
    <Html position={pos} center zIndexRange={[30, 0]}>
      <div className="float-cost" onAnimationEnd={() => removeFx(id)}>
        {text}
      </div>
    </Html>
  );
}
