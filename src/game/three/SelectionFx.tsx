"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, Color, DoubleSide, Group, Mesh, MeshBasicMaterial } from "three";
import { FIRE_STATION, GRID, type CivicKind } from "../config/balance";
import { ZONE_COLORS } from "../config/theme";
import { HAPPINESS } from "../config/balance";
import { useGame } from "../state/store";

/**
 * A ground ring plus a soft glow disc, tinted to the object's category. Deliberately
 * not an outline pass — a coloured footprint reads as part of the art direction
 * rather than a debug overlay.
 */
export function SelectionFx() {
  const selection = useGame((s) => s.selection);
  const structureVersion = useGame((s) => s.structureVersion);
  const group = useRef<Group>(null);
  const ring = useRef<Mesh>(null);
  const glow = useRef<Mesh>(null);
  const coverage = useRef<Mesh>(null);

  const ringMat = useMemo(
    () =>
      new MeshBasicMaterial({
        transparent: true,
        opacity: 0.9,
        side: DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const glowMat = useMemo(
    () =>
      new MeshBasicMaterial({
        transparent: true,
        opacity: 0.24,
        side: DoubleSide,
        depthWrite: false,
        toneMapped: false,
        blending: AdditiveBlending,
      }),
    [],
  );
  const coverageMat = useMemo(
    () =>
      new MeshBasicMaterial({
        transparent: true,
        opacity: 0.09,
        side: DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const target = useMemo(() => {
    if (!selection) return null;
    const s = useGame.getState();
    if (selection.type === "building") {
      const b = s.buildings.get(selection.id);
      if (!b) return null;
      const [w, d] = b.footprint;
      return {
        x: b.origin.x + (w - 1) / 2 - GRID.half,
        z: b.origin.z + (d - 1) / 2 - GRID.half,
        size: Math.max(w, d),
        color: ZONE_COLORS[b.kind] ?? "#9db0c4",
        // Service buildings show the area they actually influence.
        radius:
          b.kind === "park"
            ? HAPPINESS.parkRadius
            : b.kind === "fire"
              ? FIRE_STATION.coverageRadius
              : (b.kind as CivicKind) === "power"
                ? 0
                : 0,
      };
    }
    // Road ids are `r:x,z`; the map is keyed on `x,z`.
    const tile = s.roads.get(selection.id.slice(2));
    if (!tile) return null;
    return {
      x: tile.x - GRID.half,
      z: tile.z - GRID.half,
      size: 1,
      color: ZONE_COLORS.road,
      radius: 0,
    };
  // structureVersion keeps the highlight glued to its object after edits, and is
  // the invalidation signal on purpose: the simulation mutates
  // the building and road maps in place and bumps this counter, so the collections
  // themselves keep their identity and cannot be used as dependencies.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, structureVersion]);

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    g.visible = target !== null;
    if (!target) return;

    g.position.set(target.x, 0, target.z);
    const c = new Color(target.color).convertSRGBToLinear();
    ringMat.color.copy(c);
    glowMat.color.copy(c);
    coverageMat.color.copy(c);

    const pulse = 1 + Math.sin(clock.elapsedTime * 3.1) * 0.045;
    if (ring.current) ring.current.scale.setScalar(target.size * pulse);
    if (glow.current) {
      glow.current.scale.setScalar(target.size * 1.5 * pulse);
      glowMat.opacity = 0.18 + Math.sin(clock.elapsedTime * 3.1) * 0.06;
    }
    if (coverage.current) {
      coverage.current.visible = target.radius > 0;
      coverage.current.scale.setScalar(Math.max(0.001, target.radius));
    }
  });

  return (
    <group ref={group}>
      <mesh
        ref={coverage}
        material={coverageMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.018, 0]}
        renderOrder={1}
      >
        <circleGeometry args={[1, 48]} />
      </mesh>
      <mesh
        ref={glow}
        material={glowMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.026, 0]}
        renderOrder={2}
      >
        <circleGeometry args={[0.55, 32]} />
      </mesh>
      <mesh
        ref={ring}
        material={ringMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.032, 0]}
        renderOrder={3}
      >
        <ringGeometry args={[0.47, 0.55, 40]} />
      </mesh>
    </group>
  );
}
