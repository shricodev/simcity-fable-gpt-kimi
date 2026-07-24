"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useCityStore } from "../store";
import { makeCanvasTexture, dayNight } from "./textures";
import { mulberry32 } from "../rng";

const DROP_COUNT = 2400;
const BOX = { x: 34, y: 13, z: 34 };

// module-level rain buffers (single RainLayer instance; never touched in render)
let rainGeo: THREE.BufferGeometry | null = null;
let rainSpeeds: Float32Array | null = null;
function getRainBuffers() {
  if (!rainGeo || !rainSpeeds) {
    const rng = mulberry32(4177);
    const pos = new Float32Array(DROP_COUNT * 3);
    rainSpeeds = new Float32Array(DROP_COUNT);
    for (let i = 0; i < DROP_COUNT; i++) {
      pos[i * 3] = (rng() - 0.5) * BOX.x;
      pos[i * 3 + 1] = rng() * BOX.y;
      pos[i * 3 + 2] = (rng() - 0.5) * BOX.z;
      rainSpeeds[i] = 7.5 + rng() * 4.5;
    }
    rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  }
  return { geometry: rainGeo, speeds: rainSpeeds };
}

function streakTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(32, (ctx, s) => {
    const g = ctx.createLinearGradient(s / 2, 0, s / 2, s);
    g.addColorStop(0, "rgba(190,215,235,0)");
    g.addColorStop(0.5, "rgba(190,215,235,0.85)");
    g.addColorStop(1, "rgba(190,215,235,0)");
    ctx.fillStyle = g;
    ctx.fillRect(s / 2 - 1.2, 0, 2.4, s);
  });
}

/** Procedural rainfall that recenters around the camera target. */
export function RainLayer() {
  const points = useRef<THREE.Points>(null);
  const mat = useRef<THREE.PointsMaterial>(null);
  const smooth = useRef(0);
  const center = useRef(new THREE.Vector3(0, 0, 0));
  const resetRng = useRef(mulberry32(20260722));

  const geometry = getRainBuffers().geometry;

  const tex = useMemo(() => streakTexture(), []);

  useFrame((state, delta) => {
    const target = useCityStore.getState().incidentMods.stormFactor;
    smooth.current += (target - smooth.current) * Math.min(1, delta * 1.6);
    const s = smooth.current;
    const pts = points.current;
    if (!pts) return;
    pts.visible = s > 0.02;
    if (!pts.visible) return;
    if (mat.current) mat.current.opacity = 0.78 * s * (0.55 + dayNight.dayF * 0.45);

    // follow the camera target
    const controls = state.controls as unknown as { target?: THREE.Vector3 };
    if (controls?.target) center.current.lerp(controls.target, 0.08);
    pts.position.set(center.current.x, 0, center.current.z);

    const { geometry: geo, speeds } = getRainBuffers();
    const attr = geo.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const dt = Math.min(delta, 0.05);
    const fall = s > 0.5 ? 1 : 0.6 + s * 0.8;
    const rng = resetRng.current;
    for (let i = 0; i < DROP_COUNT; i++) {
      arr[i * 3 + 1] -= speeds[i] * dt * fall;
      arr[i * 3] -= dt * 0.9; // slight wind
      if (arr[i * 3 + 1] < 0) {
        arr[i * 3] = (rng() - 0.5) * BOX.x;
        arr[i * 3 + 1] = BOX.y * (0.75 + rng() * 0.25);
        arr[i * 3 + 2] = (rng() - 0.5) * BOX.z;
      }
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={points} geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        ref={mat}
        map={tex}
        color="#b8cddb"
        size={0.42}
        sizeAttenuation
        transparent
        opacity={0}
        depthWrite={false}
      />
    </points>
  );
}

/** Low drifting mist patches during the storm. */
export function MistLayer() {
  const group = useRef<THREE.Group>(null);
  const smooth = useRef(0);
  const tex = useMemo(
    () =>
      makeCanvasTexture(128, (ctx, s) => {
        const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        g.addColorStop(0, "rgba(200,215,228,0.5)");
        g.addColorStop(1, "rgba(200,215,228,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
      }),
    [],
  );
  const mats = useRef<(THREE.SpriteMaterial | null)[]>([]);

  useFrame((_, delta) => {
    const target = useCityStore.getState().incidentMods.stormFactor;
    smooth.current += (target - smooth.current) * Math.min(1, delta * 1.2);
    const g = group.current;
    if (!g) return;
    g.visible = smooth.current > 0.25;
    if (!g.visible) return;
    for (let i = 0; i < g.children.length; i++) {
      const sp = g.children[i] as THREE.Sprite;
      sp.position.x += delta * 0.35 * (i % 2 === 0 ? 1 : -0.7);
      if (sp.position.x > 16) sp.position.x = -16;
      if (sp.position.x < -16) sp.position.x = 16;
      const m = mats.current[i];
      if (m) m.opacity = 0.09 * smooth.current;
    }
  });

  const patches = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => ({
        x: -12 + i * 5,
        z: -6 + ((i * 7) % 14),
        s: 9 + (i % 3) * 3,
      })),
    [],
  );

  return (
    <group ref={group} visible={false}>
      {patches.map((p, i) => (
        <sprite key={i} position={[p.x, 0.6, p.z]} scale={[p.s, p.s * 0.32, 1]}>
          <spriteMaterial
            ref={(m) => {
              mats.current[i] = m;
            }}
            map={tex}
            transparent
            opacity={0}
            depthWrite={false}
          />
        </sprite>
      ))}
    </group>
  );
}
