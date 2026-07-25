import { useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import {
  BufferGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  NearestFilter,
  Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ASSETS, ASSET_BY_ID, ASSET_PATHS, type AssetDef } from "./registry";

/**
 * Every supplied model is a single mesh with a single "colormap" material sharing one
 * of four tiny palette atlases. That lets us collapse each asset to one geometry + one
 * material and draw the whole city with one InstancedMesh per asset id.
 */
export type PreparedAsset = {
  def: AssetDef;
  geometry: BufferGeometry;
  material: MeshStandardMaterial;
};

export type AssetBundle = Record<string, PreparedAsset>;

const fixedTextures = new WeakSet<Texture>();

/** Palette atlases must sample nearest, otherwise neighbouring swatches bleed. */
function crispenTexture(map: Texture | null) {
  if (!map || fixedTextures.has(map)) return;
  map.magFilter = NearestFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  fixedTextures.add(map);
}

function collectMeshes(root: object): Mesh[] {
  const found: Mesh[] = [];
  (root as { traverse: (cb: (o: object) => void) => void }).traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.isMesh) found.push(mesh);
  });
  return found;
}

/**
 * Bakes each sub-mesh's world transform into its geometry and merges them, so
 * multi-part models (the vehicles) become a single instanceable geometry.
 */
function flatten(meshes: Mesh[]): {
  geometry: BufferGeometry;
  material: MeshStandardMaterial;
} | null {
  if (meshes.length === 0) return null;
  const source = meshes[0].material as MeshStandardMaterial;

  const parts = meshes.map((mesh) => {
    mesh.updateWorldMatrix(true, false);
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld as Matrix4);
    // Merging requires identical attribute sets across parts.
    for (const name of Object.keys(geo.attributes)) {
      if (name !== "position" && name !== "normal" && name !== "uv") {
        geo.deleteAttribute(name);
      }
    }
    if (!geo.attributes.uv) {
      geo.setAttribute("uv", geo.attributes.position.clone());
    }
    return geo;
  });

  const geometry =
    parts.length === 1 ? parts[0] : (mergeGeometries(parts, false) ?? parts[0]);
  if (parts.length > 1) parts.forEach((p) => p.dispose());
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const material = new MeshStandardMaterial({
    map: source.map ?? null,
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.02,
  });
  crispenTexture(material.map);

  return { geometry, material };
}

/**
 * Loads every catalog model once. `useGLTF` caches by URL, so repeated placement of
 * the same building never re-fetches. Suspends until all models are ready.
 */
export function useAssetBundle(): AssetBundle {
  const gltfs = useGLTF(ASSET_PATHS);

  return useMemo(() => {
    const bundle: AssetBundle = {};
    ASSETS.forEach((def, index) => {
      const gltf = gltfs[index];
      if (!gltf?.scene) return;
      const flat = flatten(collectMeshes(gltf.scene));
      if (!flat) return;
      bundle[def.id] = { def, ...flat };
    });
    return bundle;
  }, [gltfs]);
}

export function assetDef(id: string): AssetDef {
  const def = ASSET_BY_ID[id];
  if (!def) throw new Error(`Unknown asset id: ${id}`);
  return def;
}

