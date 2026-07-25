"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Stars } from "@react-three/drei";
import {
  BackSide,
  Color,
  DataTexture,
  FloatType,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  Points,
  PointsMaterial,
  RGBAFormat,
  Scene,
  SphereGeometry,
  type Texture,
  type WebGLRenderTarget,
} from "three";

import { useSkyState } from "./SkyContext";

const RAMP_HEIGHT = 96;

/** A three-band sphere the PMREM generator bakes into the scene environment map. */
function createEnvScene() {
  const scene = new Scene();
  const bands: Array<[number, number]> = [
    [0.55, 1.0],
    [0.0, 0.55],
    [-1.0, 0.0],
  ];
  const meshes = bands.map(([lo, hi]) => {
    const phiStart = Math.acos(hi);
    const phiLength = Math.acos(lo) - phiStart;
    const geometry = new SphereGeometry(10, 12, 8, 0, Math.PI * 2, phiStart, phiLength);
    const mesh = new Mesh(
      geometry,
      new MeshBasicMaterial({ side: BackSide, toneMapped: false }),
    );
    scene.add(mesh);
    return mesh;
  });
  return { scene, meshes };
}

/**
 * A gradient dome driven by the same ramp as the lights. The gradient lives in a tiny
 * 1xN float texture rewritten each frame — cheap, fully art-directed, and it doubles
 * as the source for the scene's environment map.
 */
export function SkyDome() {
  const sky = useSkyState();
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const starsRef = useRef<Points>(null);

  const { texture, data } = useMemo(() => {
    const buffer = new Float32Array(RAMP_HEIGHT * 4);
    const tex = new DataTexture(buffer, 1, RAMP_HEIGHT, RGBAFormat, FloatType);
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    tex.needsUpdate = true;
    return { texture: tex as Texture, data: buffer };
  }, []);

  const material = useMemo(
    () =>
      new MeshBasicMaterial({
        map: texture,
        side: BackSide,
        depthWrite: false,
        fog: false,
      }),
    [texture],
  );

  const env = useMemo(() => createEnvScene(), []);
  const pmrem = useMemo(() => new PMREMGenerator(gl), [gl]);
  const envTarget = useRef<WebGLRenderTarget | null>(null);
  const envBucket = useRef(-999);
  const scratch = useMemo(() => new Color(), []);

  useEffect(() => {
    const currentEnv = env;
    return () => {
      envTarget.current?.dispose();
      pmrem.dispose();
      texture.dispose();
      material.dispose();
      currentEnv.meshes.forEach((m) => {
        m.geometry.dispose();
        (m.material as MeshBasicMaterial).dispose();
      });
      scene.environment = null;
    };
  }, [env, pmrem, texture, material, scene]);

  useFrame(() => {
    const s = sky.current;

    // Rebuild the vertical ramp: ground -> horizon -> zenith.
    for (let i = 0; i < RAMP_HEIGHT; i++) {
      const t = i / (RAMP_HEIGHT - 1);
      if (t < 0.46) {
        scratch.copy(s.ground).lerp(s.horizon, Math.pow(t / 0.46, 0.7));
      } else {
        scratch.copy(s.horizon).lerp(s.zenith, Math.pow((t - 0.46) / 0.54, 0.75));
      }
      const o = i * 4;
      data[o] = scratch.r;
      data[o + 1] = scratch.g;
      data[o + 2] = scratch.b;
      data[o + 3] = 1;
    }
    texture.needsUpdate = true;

    const stars = starsRef.current;
    if (stars) {
      const mat = stars.material as PointsMaterial;
      mat.transparent = true;
      mat.opacity = Math.max(0, (s.night - 0.3) / 0.7);
      stars.visible = mat.opacity > 0.01;
    }

    // The environment only needs to track the broad phase of the day.
    const bucket = skyBucket(s.night, s.elevation, s.storm);
    if (bucket !== envBucket.current) {
      envBucket.current = bucket;
      (env.meshes[0].material as MeshBasicMaterial).color.copy(s.zenith);
      (env.meshes[1].material as MeshBasicMaterial).color.copy(s.horizon);
      (env.meshes[2].material as MeshBasicMaterial).color.copy(s.ground);

      envTarget.current?.dispose();
      const rt = pmrem.fromScene(env.scene);
      envTarget.current = rt;
      scene.environment = rt.texture;
      scene.environmentIntensity = 0.5 + (1 - s.night) * 0.4;
    }
  });

  return (
    <group>
      <mesh material={material} renderOrder={-1000} frustumCulled={false}>
        <sphereGeometry args={[160, 32, 24]} />
      </mesh>
      <Stars
        ref={starsRef}
        radius={110}
        depth={34}
        count={900}
        factor={3.4}
        saturation={0}
        fade
        speed={0.35}
      />
    </group>
  );
}

/**
 * Quantises the sky so the (relatively costly) PMREM bake happens rarely. Storm is
 * part of the key: without it an overcast sky would keep the clear-weather
 * environment map and the whole city would stay lit for sunshine.
 */
function skyBucket(night: number, elevation: number, storm: number): number {
  return (
    Math.round(night * 12) * 512 +
    Math.round(elevation / 8) * 16 +
    Math.round(storm * 6)
  );
}
