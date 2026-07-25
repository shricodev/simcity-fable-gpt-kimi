"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
} from "three";
import { GRID, TRAFFIC } from "../config/balance";
import { useAssetBundle } from "../assets/useAssets";
import { useGame } from "../state/store";
import { radialGlowTexture } from "./glow";

/**
 * The delivery truck stands in for a fire appliance — it has the right silhouette
 * and it is already in the asset pack, so nothing new is downloaded. Traffic.tsx
 * removes this id from the civilian pool so the same model never appears twice.
 */
export const RESPONDER_ASSET_ID = "vehicle-delivery";

const matrix = new Matrix4();
const position = new Vector3();
const quaternion = new Quaternion();
const scaleVec = new Vector3();
const beaconColor = new Color();

const RED = new Color("#ff3b30").convertSRGBToLinear();
const BLUE = new Color("#4da3ff").convertSRGBToLinear();
/** Multiplied over the palette so the truck reads as an emergency vehicle. */
const EMERGENCY_TINT = new Color(1.35, 0.5, 0.42);

/**
 * Renders the dispatched fire appliance. Position comes straight from the incident's
 * `responder` state, which the simulation advances along a real `findPath` route —
 * this component only draws it, and never decides anything.
 */
export function Responder() {
  const bundle = useAssetBundle();
  const truckRef = useRef<Mesh>(null);
  const beaconsRef = useRef<InstancedMesh>(null);
  const heading = useRef(0);

  useFrame(({ clock, camera }) => {
    const truck = truckRef.current;
    const beacons = beaconsRef.current;
    if (!truck) return;

    const incident = useGame.getState().incident;
    const responder = incident?.responder;

    if (!responder || responder.done || responder.path.length < 2) {
      truck.visible = false;
      if (beacons) beacons.visible = false;
      return;
    }

    const path = responder.path;
    const legIndex = Math.min(responder.leg, path.length - 2);
    const a = path[legIndex];
    const b = path[legIndex + 1];
    if (!a || !b) {
      truck.visible = false;
      if (beacons) beacons.visible = false;
      return;
    }

    const t = Math.min(1, Math.max(0, responder.t));
    const px = a.x + (b.x - a.x) * t;
    const pz = a.z + (b.z - a.z) * t;

    // Hug the same lane offset civilian traffic uses, so it sits on the road.
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;

    const wx = px + nx * TRAFFIC.laneOffset - GRID.half;
    const wz = pz + nz * TRAFFIC.laneOffset - GRID.half;

    // Smooth the heading exactly like civilian cars so corners are not snapped.
    const target = Math.atan2(dx, dz);
    let diff = target - heading.current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    heading.current += diff * 0.18;

    truck.visible = true;
    truck.position.set(wx, 0.02, wz);
    truck.rotation.set(0, heading.current, 0);
    const s = TRAFFIC.scale * 1.08;
    truck.scale.set(s, s, s);

    // Two alternating beacons, readable in daylight (unlike the night-only headlights).
    if (beacons) {
      beacons.visible = true;
      const flash = Math.sin(clock.elapsedTime * 9);
      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? -1 : 1;
        const fx = Math.sin(heading.current);
        const fz = Math.cos(heading.current);
        position.set(
          wx - fx * 0.02 + -fz * side * 0.09,
          0.34,
          wz - fz * 0.02 + fx * side * 0.09,
        );
        // Billboard the beacons so they never go edge-on as the camera rotates.
        quaternion.copy(camera.quaternion);
        const lit = i === 0 ? Math.max(0, flash) : Math.max(0, -flash);
        const size = 0.28 * (0.45 + lit * 0.55);
        scaleVec.set(size, size, size);
        matrix.compose(position, quaternion, scaleVec);
        beacons.setMatrixAt(i, matrix);
        beaconColor.copy(i === 0 ? RED : BLUE).multiplyScalar(0.35 + lit * 1.1);
        beacons.setColorAt(i, beaconColor);
      }
      beacons.count = 2;
      beacons.instanceMatrix.needsUpdate = true;
      if (beacons.instanceColor) beacons.instanceColor.needsUpdate = true;
    }
  });

  const asset = bundle[RESPONDER_ASSET_ID];
  if (!asset) return null;

  return (
    <group>
      <mesh
        ref={truckRef}
        geometry={asset.geometry}
        castShadow
        frustumCulled={false}
        visible={false}
      >
        <meshStandardMaterial
          map={asset.material.map}
          color={EMERGENCY_TINT}
          roughness={0.68}
          metalness={0.05}
        />
      </mesh>
      <instancedMesh
        ref={(m) => {
          if (m) {
            beaconsRef.current = m;
            m.instanceMatrix.setUsage(DynamicDrawUsage);
          }
        }}
        args={[undefined, undefined, 2]}
        frustumCulled={false}
        renderOrder={6}
        visible={false}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={radialGlowTexture()}
          transparent
          opacity={0.9}
          depthWrite={false}
          toneMapped={false}
          blending={AdditiveBlending}
        />
      </instancedMesh>
    </group>
  );
}
