"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { windowMaterials } from "@/hooks/useAssets";
import { atmo } from "@/systems/atmosphere";
import { dayClock } from "@/systems/dayClock";

interface Stop {
  h: number;
  sun: string;
  sunI: number;
  sky: string;
  ground: string;
  hemiI: number;
  bg: string;
  fog: string;
  glow: number;
  night: number;
}

const STOPS: Stop[] = [
  { h: 0, sun: "#7f97d6", sunI: 0.0, sky: "#33427a", ground: "#1a2038", hemiI: 0.6, bg: "#111a3e", fog: "#1a2450", glow: 1, night: 1 },
  { h: 4.5, sun: "#7f97d6", sunI: 0.0, sky: "#33427a", ground: "#1a2038", hemiI: 0.6, bg: "#111a3e", fog: "#1a2450", glow: 1, night: 1 },
  { h: 6.2, sun: "#ff9a5c", sunI: 0.9, sky: "#8d7ba8", ground: "#3d3a48", hemiI: 0.5, bg: "#5a5f94", fog: "#8d7fa0", glow: 0.55, night: 0.55 },
  { h: 8.5, sun: "#ffe8c4", sunI: 2.1, sky: "#bcd7f2", ground: "#7a8a68", hemiI: 0.55, bg: "#8db8e6", fog: "#b8cfe8", glow: 0, night: 0 },
  { h: 13, sun: "#fff6e8", sunI: 2.5, sky: "#cfe3f7", ground: "#89996f", hemiI: 0.6, bg: "#93c2ec", fog: "#c3d8ee", glow: 0, night: 0 },
  { h: 17, sun: "#ffdca3", sunI: 2.0, sky: "#bcd0ea", ground: "#7f8b66", hemiI: 0.55, bg: "#85afdd", fog: "#b5c8e2", glow: 0.05, night: 0.05 },
  { h: 19, sun: "#ff8e4f", sunI: 1.1, sky: "#9b7f9e", ground: "#4a4150", hemiI: 0.45, bg: "#67628f", fog: "#93809d", glow: 0.5, night: 0.5 },
  { h: 20.5, sun: "#8fa2dd", sunI: 0.1, sky: "#31406f", ground: "#171d38", hemiI: 0.58, bg: "#121b42", fog: "#1b2552", glow: 0.95, night: 0.95 },
  { h: 24, sun: "#7f97d6", sunI: 0.0, sky: "#33427a", ground: "#1a2038", hemiI: 0.6, bg: "#111a3e", fog: "#1a2450", glow: 1, night: 1 },
];

const cSun = new THREE.Color();
const cSky = new THREE.Color();
const cGround = new THREE.Color();
const cBg = new THREE.Color();
const cFog = new THREE.Color();
const cA = new THREE.Color();
const cB = new THREE.Color();
const warmWindow = new THREE.Color("#ffc36b");

function sample(h: number) {
  let i = 0;
  while (i < STOPS.length - 2 && STOPS[i + 1].h <= h) i++;
  const a = STOPS[i];
  const b = STOPS[i + 1];
  const t = THREE.MathUtils.smoothstep((h - a.h) / Math.max(b.h - a.h, 0.001), 0, 1);
  cSun.set(a.sun).lerp(cB.set(b.sun), t);
  cSky.set(a.sky).lerp(cB.set(b.sky), t);
  cGround.set(a.ground).lerp(cB.set(b.ground), t);
  cBg.set(a.bg).lerp(cB.set(b.bg), t);
  cFog.set(a.fog).lerp(cB.set(b.fog), t);
  return {
    sunI: THREE.MathUtils.lerp(a.sunI, b.sunI, t),
    hemiI: THREE.MathUtils.lerp(a.hemiI, b.hemiI, t),
    glow: THREE.MathUtils.lerp(a.glow, b.glow, t),
    night: THREE.MathUtils.lerp(a.night, b.night, t),
  };
}

export default function Lighting() {
  const sunRef = useRef<THREE.DirectionalLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const bgRef = useRef<THREE.Color>(null);
  const fogRef = useRef<THREE.Fog>(null);

  // Attach-props don't refresh the shadow camera's projection — do it explicitly.
  useEffect(() => {
    const sun = sunRef.current;
    if (!sun) return;
    const cam = sun.shadow.camera;
    cam.left = -48;
    cam.right = 48;
    cam.top = 48;
    cam.bottom = -48;
    cam.near = 5;
    cam.far = 220;
    cam.updateProjectionMatrix();
    sun.shadow.needsUpdate = true;
  }, []);

  useFrame(() => {
    const h = dayClock.hours;
    const s = sample(h);
    atmo.glow = s.glow;
    atmo.night = s.night;

    const sun = sunRef.current;
    const hemi = hemiRef.current;
    if (sun) {
      const dayT = THREE.MathUtils.clamp((h - 5.5) / 14.5, 0, 1); // 5:30 -> 20:00
      const az = Math.PI * 0.15 + dayT * Math.PI * 0.7;
      const el = 0.25 + Math.sin(dayT * Math.PI) * 0.85;
      const r = 80;
      sun.position.set(Math.cos(az) * r * Math.cos(el), Math.sin(el) * r, Math.sin(az) * r * Math.cos(el) - 10);
      sun.color.copy(cSun);
      sun.intensity = s.sunI;
    }
    if (hemi) {
      hemi.color.copy(cSky);
      hemi.groundColor.copy(cGround);
      hemi.intensity = s.hemiI;
    }
    bgRef.current?.copy(cBg);
    fogRef.current?.color.copy(cFog);

    // Warm lit windows at night — shared materials, all building clones follow
    for (const mat of windowMaterials) {
      mat.emissive.copy(cA.setRGB(0, 0, 0).lerp(warmWindow, s.glow));
      mat.emissiveIntensity = s.glow * 0.62;
    }
  });

  return (
    <>
      <color ref={bgRef} attach="background" args={["#93c2ec"]} />
      <fog ref={fogRef} attach="fog" args={["#c3d8ee", 65, 220]} />
      <hemisphereLight ref={hemiRef} intensity={0.55} />
      <directionalLight
        ref={sunRef}
        castShadow
        intensity={2.2}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-48}
        shadow-camera-right={48}
        shadow-camera-top={48}
        shadow-camera-bottom={-48}
        shadow-camera-near={5}
        shadow-camera-far={220}
      />
      {/* Faint constant moonlight so night never goes fully black */}
      <directionalLight position={[-20, 30, -10]} intensity={0.34} color="#6d84c8" />
    </>
  );
}
