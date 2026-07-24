"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import { ASSETS, asset } from "../assets";

/** Preload every registered model (call from a client-only effect). */
export function preloadAllModels() {
  for (const def of Object.values(ASSETS)) {
    useGLTF.preload(def.path);
  }
}

function prepare(scene: THREE.Object3D, opts: { cloneMaterials: boolean; shadows: boolean }) {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = opts.shadows;
      mesh.receiveShadow = true;
      if (opts.cloneMaterials) {
        mesh.material = (mesh.material as THREE.Material).clone();
      }
    }
  });
  return scene;
}

/**
 * Clone a cached GLTF scene for one placed instance. When cloneMaterials is
 * set the clone gets its own materials (for per-building tinting).
 */
export function useClonedModel(
  assetId: string,
  opts: { cloneMaterials?: boolean; shadows?: boolean } = {},
): THREE.Object3D {
  const def = asset(assetId);
  const { scene } = useGLTF(def.path);
  const cloneMaterials = opts.cloneMaterials ?? false;
  const shadows = opts.shadows ?? true;
  return useMemo(() => {
    const c = scene.clone(true);
    return prepare(c, { cloneMaterials, shadows });
  }, [scene, cloneMaterials, shadows]);
}

/** Extract the first mesh (geometry + material) of a model for instancing. */
export function useModelMesh(assetId: string): {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
} {
  const def = asset(assetId);
  const { scene } = useGLTF(def.path);
  return useMemo(() => {
    let found: THREE.Mesh | null = null;
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!found && m.isMesh) found = m;
    });
    if (!found) throw new Error(`No mesh in ${assetId}`);
    const mesh: THREE.Mesh = found;
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material;
    material.side = THREE.FrontSide;
    return { geometry: mesh.geometry, material };
  }, [scene, assetId]);
}
