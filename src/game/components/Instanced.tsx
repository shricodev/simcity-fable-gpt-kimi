"use client";

import { useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { useModelMesh } from "./models";

export interface InstanceTransform {
  pos: [number, number, number];
  rotY?: number;
  scale?: number;
  color?: THREE.Color;
}

const tmpObj = new THREE.Object3D();

/** Instancing for plain geometry/material pairs (glows, pools, windows). */
export function RawInstances({
  geometry,
  material,
  transforms,
  castShadow = false,
  receiveShadow = false,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  transforms: InstanceTransform[];
  castShadow?: boolean;
  receiveShadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const im = ref.current;
    if (!im) return;
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      tmpObj.position.set(t.pos[0], t.pos[1], t.pos[2]);
      tmpObj.rotation.set(0, t.rotY ?? 0, 0);
      const s = t.scale ?? 1;
      tmpObj.scale.set(s, s, s);
      tmpObj.updateMatrix();
      im.setMatrixAt(i, tmpObj.matrix);
      if (t.color) im.setColorAt(i, t.color);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }, [transforms]);

  if (transforms.length === 0) return null;
  return (
    <instancedMesh
      key={transforms.length}
      ref={ref}
      args={[geometry, material, transforms.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      frustumCulled={false}
    />
  );
}

/** Generic single-mesh instancing from a GLTF model. */
export function ModelInstances({
  assetId,
  transforms,
  castShadow = true,
  receiveShadow = true,
  materialOverride,
}: {
  assetId: string;
  transforms: InstanceTransform[];
  castShadow?: boolean;
  receiveShadow?: boolean;
  materialOverride?: THREE.Material;
}) {
  const mesh = useModelMesh(assetId);
  const ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const im = ref.current;
    if (!im) return;
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      tmpObj.position.set(t.pos[0], t.pos[1], t.pos[2]);
      tmpObj.rotation.set(0, t.rotY ?? 0, 0);
      const s = t.scale ?? 1;
      tmpObj.scale.set(s, s, s);
      tmpObj.updateMatrix();
      im.setMatrixAt(i, tmpObj.matrix);
      if (t.color) im.setColorAt(i, t.color);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }, [transforms]);

  if (transforms.length === 0) return null;
  return (
    <instancedMesh
      key={transforms.length}
      ref={ref}
      args={[mesh.geometry, materialOverride ?? mesh.material, transforms.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      frustumCulled={false}
    />
  );
}
