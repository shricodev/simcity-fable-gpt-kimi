"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { Color, DoubleSide, Group, MeshStandardMaterial } from "three";
import { useAssetBundle } from "../assets/useAssets";
import { ZONE_COLORS } from "../config/theme";
import { useGame } from "../state/store";
import { buildDrawLists, type DrawLists } from "./composition";
import { InstancedLayer } from "./InstancedLayer";

/** Non-shadowing, non-colliding categories keep the shadow pass cheap. */
const NO_SHADOW = new Set(["cone-01", "fence-01", "planter-01"]);
const FLAT = new Set([
  "road-straight",
  "road-corner",
  "road-t-junction",
  "road-four-way",
  "road-dead-end",
  "road-crossing",
]);

export function CityLayers() {
  const bundle = useAssetBundle();
  const structureVersion = useGame((s) => s.structureVersion);

  const lists: DrawLists = useMemo(() => {
    const s = useGame.getState();
    return buildDrawLists(s.buildings, s.roads, s.terrain, s.occupancy, s.seed);
  // structureVersion is the invalidation signal on purpose: the simulation mutates
  // the building and road maps in place and bumps this counter, so the collections
  // themselves keep their identity and cannot be used as dependencies.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structureVersion]);

  return (
    <group>
      {[...lists.models.entries()].map(([assetId, instances]) => {
        const asset = bundle[assetId];
        if (!asset) return null;
        return (
          <InstancedLayer
            key={assetId}
            asset={asset}
            instances={instances}
            castShadow={!NO_SHADOW.has(assetId) && !FLAT.has(assetId)}
            receiveShadow
            renderOrder={FLAT.has(assetId) ? -1 : undefined}
          />
        );
      })}
      <ZonePads pads={lists.pads} />
    </group>
  );
}

/**
 * Undeveloped lots read as fenced-off development pads: a tinted pad plus a low
 * foundation block, so the player can see the zone exists before anything is built.
 */
function ZonePads({ pads }: { pads: DrawLists["pads"] }) {
  const group = useRef<Group>(null);

  const materials = useMemo(() => {
    const make = (hex: string) =>
      new MeshStandardMaterial({
        color: new Color(hex).convertSRGBToLinear(),
        roughness: 0.9,
        metalness: 0,
        transparent: true,
        opacity: 0.5,
        side: DoubleSide,
        depthWrite: false,
      });
    return {
      residential: make(ZONE_COLORS.residential),
      commercial: make(ZONE_COLORS.commercial),
      industrial: make(ZONE_COLORS.industrial),
    } as Record<string, MeshStandardMaterial>;
  }, []);

  const foundation = useMemo(
    () =>
      new MeshStandardMaterial({
        color: new Color("#8d8577").convertSRGBToLinear(),
        roughness: 0.95,
        metalness: 0,
      }),
    [],
  );

  useFrame(({ clock }) => {
    if (!group.current) return;
    // A slow breathe marks these as "waiting to develop" without being noisy.
    const pulse = 0.42 + Math.sin(clock.elapsedTime * 1.9) * 0.12;
    for (const key of Object.keys(materials)) materials[key].opacity = pulse;
  });

  if (pads.length === 0) return null;

  return (
    <group ref={group}>
      {pads.map((pad) => (
        <group key={pad.key} position={[pad.x, 0, pad.z]}>
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.03, 0]}
            material={materials[pad.kind] ?? materials.residential}
          >
            <planeGeometry args={[pad.w * 0.92, pad.d * 0.92]} />
          </mesh>
          <mesh position={[0, 0.045, 0]} material={foundation} receiveShadow>
            <boxGeometry args={[pad.w * 0.62, 0.09, pad.d * 0.62]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
