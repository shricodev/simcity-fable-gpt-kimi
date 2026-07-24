"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { MAP_SIZE } from "../constants";
import { shoreRow } from "../city/grid";
import { hash01 } from "../rng";
import { useCityStore } from "../store";
import { cloudTexture, dayNight, waterTexture } from "./textures";

const GRASS_A = new THREE.Color("#57a04d");
const GRASS_B = new THREE.Color("#63ac55");
const GRASS_DRY = new THREE.Color("#87a852");
const SAND = new THREE.Color("#dcc98f");
const DEEP = new THREE.Color("#33604f");
const OUTER = new THREE.Color("#4a8145");
const tmpColor2 = new THREE.Color();

let cachedWaterTex: THREE.CanvasTexture | null = null;
function getWaterTexture(): THREE.CanvasTexture {
  if (!cachedWaterTex) {
    cachedWaterTex = waterTexture();
    cachedWaterTex.repeat.set(14, 14);
  }
  return cachedWaterTex;
}

function buildTerrainGeometry(seed: number): THREE.BufferGeometry {
  const width = 130;
  const depth = 120;
  const segX = 220;
  const segZ = 200;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  // center terrain slightly south so the bay extends beyond the map
  geo.translate(0, 0, 7);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const color = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i);
    const wz = pos.getZ(i);
    const tx = wx + MAP_SIZE / 2; // tile-space
    const tz = wz + MAP_SIZE / 2;
    const shore = shoreRow(seed, tx) - 0.5;
    const d = tz - shore; // > 0 → water side

    // height
    let h = 0;
    if (d > 0) {
      const t = Math.min(1, d / 2.4);
      h = -1.2 * t * t * (3 - 2 * t); // smoothstep basin
    }
    pos.setY(i, h);

    // color
    const n = hash01(seed, Math.floor(tx * 3), Math.floor(tz * 3), 3);
    color.copy(GRASS_A).lerp(GRASS_B, n * 0.7);
    if (hash01(seed, Math.floor(tx), Math.floor(tz), 9) > 0.88) {
      color.lerp(GRASS_DRY, 0.3);
    }
    if (d > -1.0 && d <= 0.4) {
      color.lerp(SAND, Math.min(1, (d + 1.0) / 1.4) * 0.9);
    } else if (d > 0.4) {
      color.copy(SAND).lerp(DEEP, Math.min(1, (d - 0.4) / 1.6));
    }
    // mute land outside the playable map
    const outside =
      tx < -0.5 || tz < -0.5 || tx > MAP_SIZE + 0.5 || (tz > MAP_SIZE + 0.5 && d <= 0);
    if (outside) color.lerp(OUTER, 0.55);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function Terrain() {
  const seed = useCityStore((s) => s.seed);
  const geometry = useMemo(() => buildTerrainGeometry(seed), [seed]);

  const waterMat = useRef<THREE.MeshStandardMaterial>(null);
  const waterTex = getWaterTexture();
  const waterDay = useMemo(() => new THREE.Color("#2f7099"), []);
  const waterNight = useMemo(() => new THREE.Color("#12283e"), []);

  useFrame((_, delta) => {
    const t = getWaterTexture();
    t.offset.x += delta * 0.008;
    t.offset.y += delta * 0.0055;
    if (waterMat.current) {
      tmpColor2.copy(waterNight).lerp(waterDay, dayNight.dayF);
      waterMat.current.color.copy(tmpColor2);
      waterMat.current.opacity = 0.82 + dayNight.nightF * 0.06;
    }
  });

  return (
    <group>
      <mesh geometry={geometry} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.95} metalness={0} />
      </mesh>
      {/* bay water */}
      <mesh position={[0, -0.26, 8]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[110, 110]} />
        <meshStandardMaterial
          ref={waterMat}
          map={waterTex}
          color="#2f7099"
          transparent
          opacity={0.84}
          roughness={0.14}
          metalness={0.08}
        />
      </mesh>
      <ShoreFoam seed={seed} />
      <Clouds />
      <Stars />
    </group>
  );
}

/** Lapping foam ribbons along the waterline. */
function ShoreFoam({ seed }: { seed: number }) {
  const matA = useRef<THREE.MeshBasicMaterial>(null);
  const matB = useRef<THREE.MeshBasicMaterial>(null);
  const stripB = useRef<THREE.Mesh>(null);

  const { geoA, geoB } = useMemo(() => {
    const buildStrip = (inner: number, outer: number) => {
      const positions: number[] = [];
      const indices: number[] = [];
      let i = 0;
      for (let x = -30; x <= 30; x += 0.75) {
        const shore = shoreRow(seed, x + 12) - 0.5 - 12; // world z of waterline
        const zIn = shore + inner;
        const zOut = shore + outer;
        const yIn = zIn - shore > 0 ? -0.02 : 0.015;
        positions.push(x, yIn, zIn, x, -0.09, zOut);
        if (i > 0) {
          const a = (i - 1) * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        i++;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
      g.setIndex(indices);
      g.computeVertexNormals();
      return g;
    };
    return { geoA: buildStrip(0.12, 0.85), geoB: buildStrip(0.3, 1.15) };
  }, [seed]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const dim = 0.25 + 0.75 * dayNight.dayF;
    if (matA.current) matA.current.opacity = (0.22 + Math.sin(t * 0.9) * 0.08) * dim;
    if (matB.current) matB.current.opacity = (0.14 + Math.sin(t * 0.9 + 1.8) * 0.07) * dim;
    if (stripB.current) stripB.current.position.z = Math.sin(t * 0.55) * 0.22;
  });

  return (
    <group renderOrder={1}>
      <mesh geometry={geoA}>
        <meshBasicMaterial ref={matA} color="#eaf6ff" transparent opacity={0.24} depthWrite={false} />
      </mesh>
      <mesh ref={stripB} geometry={geoB}>
        <meshBasicMaterial ref={matB} color="#eaf6ff" transparent opacity={0.16} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Clouds() {
  const tex = useMemo(() => cloudTexture(), []);
  const group = useRef<THREE.Group>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const clouds = useMemo(
    () =>
      Array.from({ length: 4 }, (_, i) => ({
        x: -34 + i * 19 + (i % 2) * 6,
        y: 17 + (i % 2) * 2.5,
        z: -20 + ((i * 11) % 14),
        s: 13 + (i % 3) * 5,
        speed: 0.12 + (i % 3) * 0.04,
      })),
    [],
  );
  useFrame((_, delta) => {
    if (!group.current) return;
    for (let i = 0; i < group.current.children.length; i++) {
      const child = group.current.children[i];
      child.position.x += clouds[i].speed * delta;
      if (child.position.x > 38) child.position.x = -38;
    }
    if (mat.current) mat.current.opacity = 0.3 * dayNight.dayF;
  });
  return (
    <group ref={group}>
      {clouds.map((c, i) => (
        <mesh key={i} position={[c.x, c.y, c.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[c.s, c.s * 0.55]} />
          <meshBasicMaterial
            ref={i === 0 ? mat : undefined}
            map={tex}
            transparent
            opacity={0.5}
            depthWrite={false}
            fog={false}
          />
        </mesh>
      ))}
    </group>
  );
}

function Stars() {
  const mat = useRef<THREE.PointsMaterial>(null);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const n = 420;
    const arr = new Float32Array(n * 3);
    let s = 31;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    for (let i = 0; i < n; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = rand() * Math.PI * 0.42;
      const r = 70;
      arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      arr[i * 3 + 1] = r * Math.cos(phi) + 4;
      arr[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    return g;
  }, []);
  useFrame(() => {
    if (mat.current) mat.current.opacity = dayNight.nightF * 0.9;
  });
  return (
    <points geometry={geo}>
      <pointsMaterial
        ref={mat}
        color="#cfe0ff"
        size={0.28}
        sizeAttenuation
        transparent
        opacity={0}
        depthWrite={false}
        fog={false}
      />
    </points>
  );
}
