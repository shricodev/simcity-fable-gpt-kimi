"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, type MeshStandardMaterial } from "three";
import { ASSETS } from "../assets/registry";
import { useAssetBundle } from "../assets/useAssets";
import { useSkyState } from "./SkyContext";
import { wetSpeckleTexture } from "./textures";

/** Asphalt goes near-black and glossy; rooftops just darken and pick up a sheen. */
const WET_ROAD = new Color("#5d6570").convertSRGBToLinear();
const WET_ROOF = new Color("#93a0ab").convertSRGBToLinear();

type Tracked = {
  material: MeshStandardMaterial;
  baseColor: Color;
  baseRoughness: number;
  baseMetalness: number;
  wet: Color;
  /** How strongly this surface reacts — roads much more than trees. */
  strength: number;
};

/**
 * Makes the city look rained-on by animating the shared palette materials rather
 * than laying transparent gloss planes over the map. Every model in the pack shares
 * one material per asset id, so this is a handful of writes per frame — and because
 * the original values are captured on mount, the storm reverses exactly.
 */
export function WetSurfaces() {
  const bundle = useAssetBundle();
  const sky = useSkyState();

  const tracked = useMemo(() => {
    const list: Tracked[] = [];
    const seen = new Set<MeshStandardMaterial>();

    for (const def of ASSETS) {
      const asset = bundle[def.id];
      if (!asset) continue;
      const material = asset.material;
      // The pack shares four palette atlases, so several ids map to one material.
      if (seen.has(material)) continue;
      seen.add(material);

      const isRoad = def.category === "road";
      const isProp = def.category === "prop";
      list.push({
        material,
        baseColor: material.color.clone(),
        baseRoughness: material.roughness,
        baseMetalness: material.metalness,
        wet: isRoad ? WET_ROAD.clone() : WET_ROOF.clone(),
        strength: isRoad ? 1 : isProp ? 0.35 : 0.62,
      });
    }
    return list;
  }, [bundle]);

  useFrame(() => {
    const storm = sky.current.storm;
    for (const t of tracked) {
      if (storm < 0.002) {
        // Fast path once the storm has cleared: restore exactly and stop touching it.
        if (t.material.roughness !== t.baseRoughness) {
          t.material.color.copy(t.baseColor);
          t.material.roughness = t.baseRoughness;
          t.material.metalness = t.baseMetalness;
          t.material.roughnessMap = null;
          t.material.needsUpdate = true;
        }
        continue;
      }

      const k = storm * t.strength;
      t.material.color.copy(t.baseColor).lerp(t.wet, k * 0.6);
      // Low roughness plus a little metalness is what turns a matte surface into
      // one that catches the sky — the speckle map keeps it from becoming a mirror.
      t.material.roughness = t.baseRoughness - k * 0.62;
      t.material.metalness = t.baseMetalness + k * 0.3;
      if (!t.material.roughnessMap) {
        t.material.roughnessMap = wetSpeckleTexture();
        t.material.needsUpdate = true;
      }
    }
  });

  return null;
}
