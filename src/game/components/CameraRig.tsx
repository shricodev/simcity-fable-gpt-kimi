"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useCityStore } from "../store";

export const DEFAULT_TARGET = new THREE.Vector3(0.5, 0, 0.8);
export const DEFAULT_OFFSET = new THREE.Vector3(0.18, 1.05, 1).normalize().multiplyScalar(27);
export const DEFAULT_ZOOM = 40;

interface Tween {
  t: number;
  dur: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTgt: THREE.Vector3;
  toTgt: THREE.Vector3;
  fromZoom: number;
  toZoom: number;
}

// module-level frame temps (never touched during render)
const panVec = new THREE.Vector3();
const fwdVec = new THREE.Vector3();
const rightVec = new THREE.Vector3();

/** City-builder camera: weighted pan/zoom, limited tilt, keyboard panning. */
export function CameraRig() {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera);
  const camResetToken = useCityStore((s) => s.camResetToken);
  const camFocus = useCityStore((s) => s.camFocus);
  const keys = useRef<Set<string>>(new Set());
  const tween = useRef<Tween | null>(null);

  const startTween = (target: THREE.Vector3, zoom: number) => {
    const c = controls.current;
    if (!c) return;
    const offset = camera.position.clone().sub(c.target);
    // keep current viewing direction, but ease toward the default one if extreme
    const dir = offset.clone().normalize();
    const dist = THREE.MathUtils.clamp(offset.length(), 18, 40);
    tween.current = {
      t: 0,
      dur: 0.75,
      fromPos: camera.position.clone(),
      toPos: target.clone().add(dir.multiplyScalar(dist)),
      fromTgt: c.target.clone(),
      toTgt: target.clone(),
      fromZoom: camera.zoom,
      toZoom: zoom,
    };
  };

  useEffect(() => {
    if (camResetToken > 0) {
      const c = controls.current;
      if (!c) return;
      tween.current = {
        t: 0,
        dur: 0.8,
        fromPos: camera.position.clone(),
        toPos: DEFAULT_TARGET.clone().add(DEFAULT_OFFSET),
        fromTgt: c.target.clone(),
        toTgt: DEFAULT_TARGET.clone(),
        fromZoom: camera.zoom,
        toZoom: DEFAULT_ZOOM,
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camResetToken]);

  useEffect(() => {
    if (camFocus) {
      startTween(new THREE.Vector3(camFocus.target[0], 0, camFocus.target[1]), camFocus.zoom);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camFocus?.token]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    (window as unknown as { __cam: unknown }).__cam = { camera, controls };
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [camera]);

  useFrame((state, delta) => {
    const c = controls.current;
    if (!c) return;
    const k = keys.current;
    const camera = state.camera;

    // tween takes priority
    if (tween.current) {
      const tw = tween.current;
      tw.t = Math.min(1, tw.t + delta / tw.dur);
      const e = tw.t < 0.5 ? 4 * tw.t ** 3 : 1 - Math.pow(-2 * tw.t + 2, 3) / 2;
      camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
      c.target.lerpVectors(tw.fromTgt, tw.toTgt, e);
      camera.zoom = THREE.MathUtils.lerp(tw.fromZoom, tw.toZoom, e);
      camera.updateProjectionMatrix();
      if (tw.t >= 1) tween.current = null;
      return;
    }

    // keyboard pan (WASD + arrows), screen-relative on the ground plane
    let dx = 0;
    let dz = 0;
    if (k.has("w") || k.has("arrowup")) dz -= 1;
    if (k.has("s") || k.has("arrowdown")) dz += 1;
    if (k.has("a") || k.has("arrowleft")) dx -= 1;
    if (k.has("d") || k.has("arrowright")) dx += 1;
    if (dx !== 0 || dz !== 0) {
      camera.getWorldDirection(fwdVec);
      fwdVec.y = 0;
      fwdVec.normalize();
      rightVec.crossVectors(fwdVec, new THREE.Vector3(0, 1, 0)).negate();
      const speed = (34 / camera.zoom) * delta * 1.6;
      panVec.set(0, 0, 0).addScaledVector(rightVec, -dx * speed).addScaledVector(fwdVec, -dz * speed);
      c.target.add(panVec);
      camera.position.add(panVec);
      clampTarget(c.target);
    }
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.09}
      rotateSpeed={0.55}
      zoomSpeed={1.35}
      panSpeed={0.9}
      zoomToCursor
      screenSpacePanning={false}
      minZoom={16}
      maxZoom={120}
      minPolarAngle={0.62}
      maxPolarAngle={1.31}
      mouseButtons={{
        LEFT: undefined,
        MIDDLE: THREE.MOUSE.ROTATE,
        RIGHT: THREE.MOUSE.PAN,
      }}
      onChange={() => {
        const c = controls.current;
        if (c) clampTarget(c.target);
      }}
    />
  );
}

function clampTarget(t: THREE.Vector3) {
  t.x = THREE.MathUtils.clamp(t.x, -16, 16);
  t.z = THREE.MathUtils.clamp(t.z, -16, 16);
  t.y = 0;
}
