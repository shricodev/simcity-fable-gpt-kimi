"use client";

import { useGLTF } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";
import { TILE } from "@/config/constants";
import { ALL_MODEL_PATHS, assetPath, getAsset, type BuildingAsset } from "@/data/catalog";

ALL_MODEL_PATHS.forEach((p) => useGLTF.preload(p));

export type NormKind = "building" | "road" | "vehicle" | "prop";

interface Norm {
  scale: number;
  offset: THREE.Vector3;
}

const normCache = new Map<string, Norm>();
/**
 * The kit textures use KHR_texture_transform; the renderer's shared depth
 * override chokes on them and the meshes never reach the shadow map. A plain
 * depth material per mesh restores shadow casting (windows are opaque anyway).
 */
export const plainDepthMaterial = new THREE.MeshDepthMaterial();
const box = new THREE.Box3();
const size = new THREE.Vector3();
const center = new THREE.Vector3();

/** Target heights (world units) for point props. */
const PROP_HEIGHTS: Record<string, number> = {
  "tree-large-01": 2.6,
  "tree-small-01": 1.7,
  "planter-01": 0.5,
  "fence-01": 0.75,
  "streetlight-square-01": 2.3,
  "streetlight-curved-01": 2.4,
  "sign-01": 1.6,
  "cone-01": 0.35,
};

export function getNormalization(
  assetId: string,
  scene: THREE.Object3D,
  kind: NormKind,
  footprint: [number, number] = [1, 1],
): Norm {
  const key = `${assetId}:${footprint[0]}x${footprint[1]}`;
  const cached = normCache.get(key);
  if (cached) return cached;

  box.setFromObject(scene);
  box.getSize(size);
  box.getCenter(center);
  const sx = Math.max(size.x, 0.001);
  const sy = Math.max(size.y, 0.001);
  const sz = Math.max(size.z, 0.001);

  let scale = 1;
  if (kind === "building") {
    scale = Math.min((footprint[0] * TILE * 0.92) / sx, (footprint[1] * TILE * 0.92) / sz);
    if (sy * scale > 3.4 * TILE) scale = (3.4 * TILE) / sy;
  } else if (kind === "road") {
    scale = TILE / Math.max(sx, sz);
  } else if (kind === "vehicle") {
    scale = (0.52 * TILE) / Math.max(sx, sz);
  } else {
    const target = PROP_HEIGHTS[assetId] ?? 1.2;
    scale = target / sy;
    // Keep props from sprawling wider than a tile
    if (Math.max(sx, sz) * scale > TILE * 1.1) scale = (TILE * 1.1) / Math.max(sx, sz);
  }

  const norm: Norm = {
    scale,
    offset: new THREE.Vector3(-center.x * scale, -box.min.y * scale, -center.z * scale),
  };
  normCache.set(key, norm);
  return norm;
}

// ---------------------------------------------------------------------------
// Night windows: shared materials collected once per GLB. Lighting lerps the
// whole Set per frame; every clone shares these materials so all buildings
// light up together.
// ---------------------------------------------------------------------------
export const windowMaterials: THREE.MeshStandardMaterial[] = [];
const scannedAssets = new Set<string>();

/**
 * The kit uses one flat "colormap" material per building with painted windows,
 * so night lighting reuses each building's own texture as an emissive map and
 * fades it in after dusk — the classic lowpoly "lit city" trick.
 */
export function registerWindowMaterials(assetId: string, scene: THREE.Object3D) {
  if (scannedAssets.has(assetId)) return;
  scannedAssets.add(assetId);
  const seen = new Set<THREE.Material>();
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      const std = m as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial) continue;
      std.emissiveMap = std.map;
      std.emissiveIntensity = 0;
      std.needsUpdate = true;
      windowMaterials.push(std);
    }
  });
}

// ---------------------------------------------------------------------------
// Wet roads: shared road materials registered once so the rain system can
// lerp roughness/color for every instanced road piece at once, and restore
// the exact originals afterwards.
// ---------------------------------------------------------------------------
export interface WetRoadMaterial {
  mat: THREE.MeshStandardMaterial;
  origRoughness: number;
  origColor: THREE.Color;
}
export const roadMaterials: WetRoadMaterial[] = [];
const roadMatSeen = new Set<THREE.Material>();

function registerRoadMaterial(m: THREE.Material) {
  if (roadMatSeen.has(m)) return;
  roadMatSeen.add(m);
  const std = m as THREE.MeshStandardMaterial;
  if (!std.isMeshStandardMaterial) return;
  roadMaterials.push({ mat: std, origRoughness: std.roughness, origColor: std.color.clone() });
}

// ---------------------------------------------------------------------------
// Unpowered-building darkening: cached dark variants per original material.
// ---------------------------------------------------------------------------
const darkCache = new Map<THREE.Material, THREE.Material>();
export function darkVariant(m: THREE.Material): THREE.Material {
  let d = darkCache.get(m);
  if (!d) {
    d = m.clone();
    const std = d as THREE.MeshStandardMaterial;
    if (std.isMeshStandardMaterial) {
      std.color.multiplyScalar(0.45);
      std.emissive.setRGB(0, 0, 0);
      std.emissiveIntensity = 0;
    }
    darkCache.set(m, d);
  }
  return d;
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

/** Normalized, cloned scene ready to drop at a tile origin. */
export function useNormalizedScene(assetId: string, kind: NormKind, footprint: [number, number] = [1, 1]) {
  const path = assetPath(assetId);
  const gltf = useGLTF(path);
  return useMemo(() => {
    const asset = getAsset(assetId);
    const fp =
      kind === "building" && asset && "footprint" in asset
        ? ((asset as BuildingAsset).footprint as [number, number])
        : footprint;
    const norm = getNormalization(assetId, gltf.scene, kind, fp);
    if (kind === "building") registerWindowMaterials(assetId, gltf.scene);
    const clone = gltf.scene.clone(true);
    const group = new THREE.Group();
    clone.scale.setScalar(norm.scale);
    clone.position.copy(norm.offset);
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.customDepthMaterial = plainDepthMaterial;
      }
    });
    group.add(clone);
    return group;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId, kind, gltf.scene, footprint[0], footprint[1]]);
}

export interface MeshSpec {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrix: THREE.Matrix4;
}

/** Flattened mesh specs (geometry, material, baked local matrix incl. normalization) for instancing. */
export function useMeshSpecs(assetId: string, kind: NormKind): MeshSpec[] {
  const path = assetPath(assetId);
  const gltf = useGLTF(path);
  return useMemo(() => {
    const norm = getNormalization(assetId, gltf.scene, kind);
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const normMatrix = new THREE.Matrix4().compose(
      norm.offset,
      new THREE.Quaternion(),
      new THREE.Vector3(norm.scale, norm.scale, norm.scale),
    );
    const specs: MeshSpec[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const local = new THREE.Matrix4().multiplyMatrices(rootInverse, mesh.matrixWorld);
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (kind === "road") registerRoadMaterial(mats[0]);
      specs.push({
        geometry: mesh.geometry,
        material: mats[0],
        matrix: new THREE.Matrix4().multiplyMatrices(normMatrix, local),
      });
    });
    return specs;
  }, [assetId, kind, gltf.scene]);
}
