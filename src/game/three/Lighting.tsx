"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AmbientLight,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Object3D,
} from "three";
import { GRID } from "../config/balance";
import { useSkyState } from "./SkyContext";

const SHADOW_EXTENT = GRID.size * 0.78;

/**
 * One shadow-casting sun, one hemisphere fill, one ambient lift. Everything animates
 * from the shared sky ramp, so day and night are a single art-directed curve rather
 * than two hard-coded modes.
 */
export function Lighting() {
  const sky = useSkyState();
  const scene = useThree((s) => s.scene);

  const sun = useRef<DirectionalLight>(null);
  const hemi = useRef<HemisphereLight>(null);
  const ambient = useRef<AmbientLight>(null);

  const sunTarget = useMemo(() => {
    const o = new Object3D();
    o.position.set(0, 0, 0);
    return o;
  }, []);

  /**
   * Linear fog, not exponential. The camera is orthographic and sits ~64 units out,
   * so every fragment has a large view-space depth; an exponential falloff tuned by
   * eye washes the whole city to grey. near/far are chosen around that fixed
   * distance so haze only builds on the far side of the map.
   */
  const fog = useMemo(() => new Fog(0x9fc0d8, 52, 148), []);
  useMemo(() => {
    scene.fog = fog;
  }, [scene, fog]);

  useFrame(() => {
    const s = sky.current;
    // The composer owns tone mapping, so overall brightness is driven here rather
    // than through renderer exposure.
    const gain = s.exposure;

    if (sun.current) {
      // Sun tracks a fixed azimuth arc so shadows sweep across the city.
      const elevation = (s.elevation * Math.PI) / 180;
      const azimuth = -0.9 + (1 - Math.max(0, Math.sin(elevation))) * 0.35;
      const radius = 34;
      const y = Math.sin(elevation) * radius;
      const horizontal = Math.cos(elevation) * radius;
      sun.current.position.set(
        Math.cos(azimuth) * horizontal,
        Math.max(3.5, y),
        Math.sin(azimuth) * horizontal,
      );
      sun.current.color.copy(s.sun);
      sun.current.intensity = s.sunIntensity * gain;
      // Below the horizon the "sun" becomes a soft moon: keep a hint of shape.
      if (s.elevation < 2) {
        sun.current.intensity = Math.max(0.18, s.sunIntensity * 0.4) * gain;
      }
      sun.current.target = sunTarget;
    }

    if (hemi.current) {
      hemi.current.color.copy(s.hemiSky);
      hemi.current.groundColor.copy(s.hemiGround);
      hemi.current.intensity = s.hemiIntensity * gain;
    }

    if (ambient.current) {
      ambient.current.color.copy(s.ambient);
      ambient.current.intensity = s.ambientIntensity * gain;
    }

    fog.color.copy(s.fog);
    // Haze stays light at night — pulling it in turned the city to mud.
    fog.near = 52 + s.night * 12;
    fog.far = 148 + s.night * 34;
  });

  return (
    <>
      <primitive object={sunTarget} />
      <ambientLight ref={ambient} intensity={0.6} />
      <hemisphereLight ref={hemi} intensity={0.8} />
      <directionalLight
        ref={sun}
        castShadow
        intensity={2.6}
        position={[-18, 26, 14]}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
        shadow-camera-near={0.5}
        shadow-camera-far={90}
        shadow-bias={-0.0006}
        shadow-normalBias={0.028}
        shadow-radius={2.4}
      />
    </>
  );
}
