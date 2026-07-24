"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { ASSETS } from "../assets";
import { parseKey, tileToWorld } from "../city/grid";
import { useCityStore } from "../store";
import { useClonedModel } from "./models";

/**
 * Fire engine: recolored delivery truck with flashing light bar, driven along
 * the incident's response path (progress is advanced by the incident engine).
 */
export function EmergencyVehicleLayer() {
  const incident = useCityStore((s) => s.incident);
  const truck = incident?.responseVehicle;
  if (!truck || truck.status === "done" || truck.path.length < 2) return null;
  return <FireTruck path={truck.path} />;
}

function FireTruck({ path }: { path: string[] }) {
  const model = useClonedModel("vehicle-delivery", { cloneMaterials: true });
  const group = useRef<THREE.Group>(null);
  const lightA = useRef<THREE.Mesh>(null);
  const lightB = useRef<THREE.Mesh>(null);

  useMemo(() => {
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (m.name.toLowerCase().includes("body")) {
          mat.color.set("#d93a2b");
        }
      }
    });
  }, [model]);

  const points = useMemo(
    () =>
      path.map((k) => {
        const [x, y] = parseKey(k);
        const [wx, wz] = tileToWorld(x, y);
        return new THREE.Vector3(wx, 0.02, wz);
      }),
    [path],
  );

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const incident = useCityStore.getState().incident;
    const truck = incident?.responseVehicle;
    if (!truck) return;
    const p = Math.min(truck.progress, points.length - 1);
    const i = Math.min(Math.floor(p), points.length - 2);
    const t = p - i;
    g.position.lerpVectors(points[i], points[i + 1], t);
    const dir = tmpDir.subVectors(points[i + 1], points[i]);
    if (dir.lengthSq() > 0.0001) {
      const yaw = Math.atan2(dir.x, dir.z);
      g.rotation.y += (shortAngle(yaw - g.rotation.y)) * 0.2;
    }
    // flashing light bar
    const phase = Math.floor(clock.elapsedTime * 5) % 2;
    if (lightA.current) (lightA.current.material as THREE.MeshBasicMaterial).opacity = phase === 0 ? 1 : 0.15;
    if (lightB.current) (lightB.current.material as THREE.MeshBasicMaterial).opacity = phase === 1 ? 1 : 0.15;
  });

  const def = ASSETS["vehicle-delivery"];
  return (
    <group ref={group}>
      <group scale={[def.scale * 1.08, def.scale * 1.08, def.scale * 1.08]}>
        <primitive object={model} />
      </group>
      {/* light bar */}
      <mesh ref={lightA} position={[-0.09, 0.42, -0.05]}>
        <boxGeometry args={[0.07, 0.05, 0.1]} />
        <meshBasicMaterial color="#ff3b30" toneMapped={false} transparent opacity={1} />
      </mesh>
      <mesh ref={lightB} position={[0.09, 0.42, -0.05]}>
        <boxGeometry args={[0.07, 0.05, 0.1]} />
        <meshBasicMaterial color="#3b8bff" toneMapped={false} transparent opacity={0.2} />
      </mesh>
    </group>
  );
}

const tmpDir = new THREE.Vector3();
function shortAngle(a: number) {
  return ((a + Math.PI) % (Math.PI * 2)) - Math.PI;
}
