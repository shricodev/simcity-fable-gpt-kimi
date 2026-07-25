"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CanvasTexture,
  Color,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  type Texture,
} from "three";
import { GRID } from "../config/balance";
import { WATER_COLORS } from "../config/theme";
import { useSkyState } from "./SkyContext";

/**
 * A tiling normal map drawn procedurally into a canvas — no downloaded textures and
 * no custom shaders, but enough surface detail for the sun to glitter on.
 */
function makeWaveNormalMap(size = 256): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(size, size);
  const data = image.data;

  const height = (x: number, y: number) => {
    const u = (x / size) * Math.PI * 2;
    const v = (y / size) * Math.PI * 2;
    return (
      Math.sin(u * 2 + Math.cos(v * 1) * 0.6) * 0.5 +
      Math.sin(v * 3 - u * 1) * 0.32 +
      Math.sin((u + v) * 4) * 0.18
    );
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = height((x - 1 + size) % size, y);
      const r = height((x + 1) % size, y);
      const d = height(x, (y - 1 + size) % size);
      const u = height(x, (y + 1) % size);
      // Central-difference gradient → tangent-space normal.
      const nx = (l - r) * 0.5;
      const ny = (d - u) * 0.5;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      data[i + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(15, 15);
  return texture;
}

const dayShallow = new Color(WATER_COLORS.shallow).convertSRGBToLinear();
const dayDeep = new Color(WATER_COLORS.deep).convertSRGBToLinear();
const nightWater = new Color(WATER_COLORS.night).convertSRGBToLinear();

export function Water() {
  const sky = useSkyState();
  const surface = useRef<Mesh>(null);
  const under = useRef<Mesh>(null);

  const normalMap = useMemo(() => makeWaveNormalMap(), []);
  const secondaryMap = useMemo(() => {
    const t = normalMap.clone();
    t.needsUpdate = true;
    t.repeat.set(7, 7);
    return t;
  }, [normalMap]);

  const material = useMemo(() => {
    const m = new MeshStandardMaterial({
      color: dayShallow.clone(),
      roughness: 0.14,
      metalness: 0.34,
      normalMap,
      transparent: true,
      opacity: 0.93,
      envMapIntensity: 1.5,
    });
    m.normalScale.set(0.5, 0.5);
    return m;
  }, [normalMap]);

  const deepMaterial = useMemo(
    () =>
      new MeshStandardMaterial({
        color: dayDeep.clone(),
        roughness: 0.55,
        metalness: 0.1,
        normalMap: secondaryMap,
      }),
    [secondaryMap],
  );

  useFrame((_, delta) => {
    const t = normalMap.offset;
    t.x = (t.x + delta * 0.014) % 1;
    t.y = (t.y + delta * 0.009) % 1;
    const t2 = secondaryMap.offset;
    t2.x = (t2.x - delta * 0.008) % 1;
    t2.y = (t2.y + delta * 0.011) % 1;

    // Water follows the sky: teal by day, deep navy after dusk.
    const night = sky.current.night;
    material.color.copy(dayShallow).lerp(nightWater, night);
    material.envMapIntensity = 1.5 - night * 0.7;
    material.roughness = 0.14 + night * 0.16;
    deepMaterial.color.copy(dayDeep).lerp(nightWater, night * 0.9);

    if (surface.current) {
      // A very gentle breathe keeps the surface alive without any wave sim.
      surface.current.position.y =
        -0.1 + Math.sin(performance.now() * 0.00042) * 0.006;
    }
    void under;
  });

  const span = GRID.size + 26;

  return (
    <group>
      {/* Deep water extends past the map edge so the horizon never shows a seam. */}
      <mesh
        ref={under}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.62, 0]}
        material={deepMaterial}
      >
        <planeGeometry args={[span, span]} />
      </mesh>
      <mesh
        ref={surface}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.1, 0]}
        material={material}
        receiveShadow
      >
        <planeGeometry args={[span, span, 1, 1]} />
      </mesh>
    </group>
  );
}
