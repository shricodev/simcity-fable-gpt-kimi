"use client";

import { useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useCityStore } from "../store";
import { dayFactorAt, dayNight } from "./textures";

const SKY_DAY = new THREE.Color("#8fc0e4");
const SKY_DUSK = new THREE.Color("#e9a26e");
const SKY_NIGHT = new THREE.Color("#0a1024");
const FOG_DAY = new THREE.Color("#a5cde8");
const FOG_NIGHT = new THREE.Color("#0b1226");
const SUN_WARM = new THREE.Color("#ffedd2");
const SUN_LOW = new THREE.Color("#ffb87a");
const MOON = new THREE.Color("#7d92c4");
const STORM_SKY = new THREE.Color("#3d4a5c");
const STORM_FOG = new THREE.Color("#46536a");
const STORM_LIGHT = new THREE.Color("#8fa5bd");
const FLASH_COLOR = new THREE.Color("#dceaff");

const tmpColor = new THREE.Color();
const fog = new THREE.Fog("#a5cde8", 34, 95);
const bg = new THREE.Color("#8fc0e4");

export function SceneEnvironment() {
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const lightning = useRef<THREE.DirectionalLight>(null);
  const stormSmooth = useRef(0);
  const nextFlash = useRef(6);
  const flash = useRef(0);

  useFrame((state, delta) => {
    const scene = state.scene;
    const hour = useCityStore.getState().timeOfDay;
    const target = dayFactorAt(hour);
    dayNight.dayF += (target - dayNight.dayF) * 0.06;
    if (Math.abs(target - dayNight.dayF) < 0.002) dayNight.dayF = target;
    dayNight.nightF = 1 - dayNight.dayF;
    const dayF = dayNight.dayF;
    const nightF = 1 - dayF;

    // storm intensity (smooth)
    const stormTarget = useCityStore.getState().incidentMods.stormFactor;
    stormSmooth.current += (stormTarget - stormSmooth.current) * Math.min(1, delta * 1.8);
    const storm = stormSmooth.current;

    // lightning flashes during peak storm
    if (storm > 0.55) {
      nextFlash.current -= delta;
      if (nextFlash.current <= 0) {
        nextFlash.current = 5 + Math.random() * 9;
        flash.current = 1;
      }
    }
    if (flash.current > 0) {
      flash.current = Math.max(0, flash.current - delta * 5);
      // double-pulse envelope
      const e = Math.abs(Math.sin(flash.current * Math.PI * 2.2)) * flash.current;
      if (lightning.current) lightning.current.intensity = e * 3.2;
    } else if (lightning.current) {
      lightning.current.intensity = 0;
    }

    // Sun path: rises east (+x), sets west (-x)
    const sunAngle = ((hour - 6) / 24) * Math.PI * 2; // -PI/2 .. 3PI/2
    const elev = Math.sin(sunAngle);
    const horizontal = Math.cos(sunAngle);
    const isDay = elev > -0.08;

    if (sun.current) {
      const l = sun.current;
      if (isDay) {
        l.position.set(horizontal * 26, Math.max(3.5, elev * 30), 12 + elev * 4);
        l.intensity = (0.25 + dayF * 2.1) * (1 - storm * 0.72);
        tmpColor.copy(SUN_LOW).lerp(SUN_WARM, Math.min(1, elev * 2.2));
      } else {
        // moonlight
        l.position.set(-14, 26, -10);
        l.intensity = 0.24 * (1 - storm * 0.6);
        tmpColor.copy(MOON);
      }
      if (storm > 0.02) tmpColor.lerp(STORM_LIGHT, storm * 0.5);
      l.color.copy(tmpColor);
    }
    if (hemi.current) {
      hemi.current.intensity = (0.2 + dayF * 0.74) * (1 - storm * 0.25);
      tmpColor.copy(SKY_NIGHT).lerp(SKY_DAY, dayF).lerp(STORM_SKY, storm * 0.75);
      hemi.current.color.copy(tmpColor);
    }
    if (ambient.current) {
      ambient.current.intensity = 0.06 + nightF * 0.07 + storm * 0.05;
    }

    // sky + fog
    if (dayF > 0.55) {
      tmpColor.copy(SKY_DUSK).lerp(SKY_DAY, (dayF - 0.55) / 0.45);
    } else {
      tmpColor.copy(SKY_NIGHT).lerp(SKY_DUSK, dayF / 0.55);
    }
    tmpColor.lerp(STORM_SKY, storm * (0.55 + dayF * 0.3));
    if (flash.current > 0) {
      tmpColor.lerp(FLASH_COLOR, Math.abs(Math.sin(flash.current * Math.PI * 2.2)) * flash.current * 0.5);
    }
    bg.copy(tmpColor);
    scene.background = bg;
    const fogC = tmpColor.copy(FOG_NIGHT).lerp(FOG_DAY, dayF).lerp(STORM_FOG, storm * 0.8);
    fog.color.copy(fogC);
    fog.near = 30 - nightF * 6 - storm * 8;
    fog.far = 92 - nightF * 22 - storm * 30;
    scene.fog = fog;
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={["#bcd8ee", "#5d7a54", 0.9]} />
      <ambientLight ref={ambient} intensity={0.12} />
      <directionalLight
        ref={sun}
        castShadow
        position={[20, 24, 12]}
        intensity={2.2}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-camera-near={1}
        shadow-camera-far={80}
        shadow-bias={-0.00035}
        shadow-normalBias={0.025}
      />
      <directionalLight ref={lightning} position={[6, 30, 4]} intensity={0} color="#cfe0ff" />
    </>
  );
}
