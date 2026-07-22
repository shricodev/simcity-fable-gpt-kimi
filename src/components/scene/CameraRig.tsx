"use client";

import { MapControls, OrthographicCamera } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { MapControls as MapControlsImpl } from "three-stdlib";
import { CAMERA_PRESETS, DEFAULT_PRESET, HALF } from "@/config/constants";
import { cameraBus } from "@/lib/cameraBus";
import { useGameStore } from "@/store/gameStore";
import { Tool } from "@/types/game";

const DIST = 70;

function presetPosition(name: string, out: THREE.Vector3) {
  const p = CAMERA_PRESETS[name];
  const sph = new THREE.Spherical(DIST, p.polar, p.azimuth);
  out.setFromSpherical(sph).add(new THREE.Vector3(...p.target));
  return out;
}

const _v = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _sph = new THREE.Spherical();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

interface Tween {
  t: number;
  fromTarget: THREE.Vector3;
  fromSph: THREE.Spherical;
  fromZoom: number;
  to: (typeof CAMERA_PRESETS)[string];
}

export default function CameraRig() {
  const controls = useRef<MapControlsImpl>(null);
  const camRef = useRef<THREE.OrthographicCamera>(null);
  const tween = useRef<Tween | null>(null);
  const tool = useGameStore((s) => s.tool);

  const initial = CAMERA_PRESETS[DEFAULT_PRESET];
  const initialPos = presetPosition(DEFAULT_PRESET, new THREE.Vector3());

  // Left mouse: pan with Select tool, reserved for placement otherwise.
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    c.mouseButtons = {
      LEFT: tool === Tool.Select ? THREE.MOUSE.PAN : (-1 as unknown as THREE.MOUSE),
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
  }, [tool]);

  useFrame((state, delta) => {
    const c = controls.current;
    const cam = camRef.current;
    if (!c || !cam) return;

    // Preset tween request
    if (cameraBus.preset) {
      const to = CAMERA_PRESETS[cameraBus.preset];
      cameraBus.preset = null;
      if (to) {
        _offset.copy(cam.position).sub(c.target);
        tween.current = {
          t: 0,
          fromTarget: c.target.clone(),
          fromSph: new THREE.Spherical().setFromVector3(_offset),
          fromZoom: cam.zoom,
          to,
        };
        c.enabled = false;
      }
    }

    const tw = tween.current;
    if (tw) {
      tw.t = Math.min(1, tw.t + delta / 0.7);
      const e = 1 - Math.pow(1 - tw.t, 3); // easeOutCubic
      const target = _v.copy(tw.fromTarget).lerp(new THREE.Vector3(...tw.to.target), e);
      _sph.radius = DIST;
      _sph.phi = THREE.MathUtils.lerp(tw.fromSph.phi, tw.to.polar, e);
      _sph.theta = THREE.MathUtils.lerp(tw.fromSph.theta, tw.to.azimuth, e);
      cam.position.setFromSpherical(_sph).add(target);
      cam.zoom = THREE.MathUtils.lerp(tw.fromZoom, tw.to.zoom, e);
      cam.updateProjectionMatrix();
      c.target.copy(target);
      c.update();
      if (tw.t >= 1) {
        tween.current = null;
        c.enabled = true;
      }
      return;
    }

    // Keyboard panning (screen-relative on the ground plane)
    const pan = cameraBus.pan;
    if (pan.x !== 0 || pan.z !== 0) {
      cam.getWorldDirection(_fwd);
      _fwd.y = 0;
      if (_fwd.lengthSq() < 1e-4) _fwd.set(0, 0, -1);
      _fwd.normalize();
      _right.crossVectors(_fwd, UP).negate();
      const speed = (55 / cam.zoom) * 22 * delta;
      _v.set(0, 0, 0).addScaledVector(_fwd, -pan.z * speed).addScaledVector(_right, -pan.x * speed);
      c.target.add(_v);
      cam.position.add(_v);
    }

    // Clamp target to the map
    const cl = _v.set(
      THREE.MathUtils.clamp(c.target.x, -HALF - 4, HALF + 4),
      0,
      THREE.MathUtils.clamp(c.target.z, -HALF - 4, HALF + 4),
    );
    if (!cl.equals(c.target)) {
      _offset.copy(cl).sub(c.target);
      c.target.copy(cl);
      cam.position.add(_offset);
    }
    c.update();
  });

  return (
    <>
      <OrthographicCamera
        ref={camRef}
        makeDefault
        position={initialPos}
        zoom={initial.zoom}
        near={-200}
        far={400}
      />
      <MapControls
        ref={controls}
        makeDefault
        target={initial.target}
        enableDamping
        dampingFactor={0.09}
        minZoom={12}
        maxZoom={130}
        minPolarAngle={0.32}
        maxPolarAngle={1.22}
        zoomSpeed={1.1}
        panSpeed={1.05}
        rotateSpeed={0.55}
        screenSpacePanning={false}
      />
    </>
  );
}
