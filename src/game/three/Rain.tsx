"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
  Points,
  PointsMaterial,
  Quaternion,
  Vector3,
} from "three";
import { GRID } from "../config/balance";
import { useGame } from "../state/store";
import { mulberry32, noise2 } from "../sim/rng";
import { T_LAND, terrainAt } from "../sim/terrain";
import { radialGlowTexture } from "./glow";
import { rainStreakTexture, rippleTexture } from "./textures";

/** Enough to fill the frame at diorama scale without drowning the GPU. */
const DROP_COUNT = 4200;
/** The column of world space drops live in; it follows the camera target. */
const VOLUME = { width: 42, height: 22, depth: 42 };
const FALL_SPEED = 26;

const MAX_PUDDLES = 90;

const matrix = new Matrix4();
const position = new Vector3();
const quaternion = new Quaternion();
const euler = new Euler();
const scaleVec = new Vector3();
const tint = new Color();
const centre = new Vector3();

const PUDDLE_COLOR = new Color("#9fd4e8").convertSRGBToLinear();

/**
 * Procedural heavy rain.
 *
 * One `THREE.Points` cloud of streak sprites, one shared geometry and material, and
 * a preallocated position buffer that is advanced in place — no allocation per frame
 * and no React state anywhere. The volume recentres on the camera each frame so a
 * modest particle count always covers the visible city.
 *
 * Puddles are a separate instanced layer placed on deterministic low-lying tiles;
 * they fade in with storm intensity and ripple continuously.
 */
export function Rain() {
  const pointsRef = useRef<Points>(null);
  const puddlesRef = useRef<InstancedMesh>(null);
  const intensityRef = useRef(0);
  const respawn = useRef(mulberry32(0x2b91));

  // ── Drop cloud ───────────────────────────────────────────────────────────
  const { geometry, material, positions, speeds } = useMemo(() => {
    const pos = new Float32Array(DROP_COUNT * 3);
    const spd = new Float32Array(DROP_COUNT);
    // Seeded rather than Math.random: the initial layout is computed during render,
    // and a deterministic scatter is just as good for a rain volume.
    const rand = mulberry32(0x5a17);
    for (let i = 0; i < DROP_COUNT; i++) {
      pos[i * 3] = (rand() - 0.5) * VOLUME.width;
      pos[i * 3 + 1] = rand() * VOLUME.height;
      pos[i * 3 + 2] = (rand() - 0.5) * VOLUME.depth;
      spd[i] = 0.75 + rand() * 0.5;
    }

    const geo = new BufferGeometry();
    const attribute = new BufferAttribute(pos, 3);
    attribute.setUsage(DynamicDrawUsage);
    geo.setAttribute("position", attribute);
    // The cloud is always around the camera, so culling it is pointless and wrong.
    geo.boundingSphere = null;

    const mat = new PointsMaterial({
      map: rainStreakTexture(),
      color: new Color("#cfe4f2").convertSRGBToLinear(),
      // The city camera is orthographic. With sizeAttenuation three divides by the
      // view-space depth, which is a large constant here, so attenuated points
      // collapse to a few pixels. Fixed pixel size is both visible and stable.
      // Sprite is deliberately large while the streak drawn inside it is thin, so
      // each drop renders as a long fine line rather than a fuzzy dot.
      size: 13,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    });

    return { geometry: geo, material: mat, positions: pos, speeds: spd };
  }, []);

  // ── Puddle sites ─────────────────────────────────────────────────────────
  const puddles = useMemo(() => {
    const s = useGame.getState();
    const sites: Array<{ x: number; z: number; scale: number; phase: number }> = [];
    if (s.terrain.length === 0) return sites;

    // Water pools on roads and on the low ground near the shoreline. Deterministic
    // from the seed, so the same city always puddles in the same places.
    for (const tile of s.roads.values()) {
      if (sites.length >= MAX_PUDDLES) break;
      const r = noise2(tile.x, tile.z, s.seed ^ 0x7ee1);
      if (r > 0.34) continue;
      sites.push({
        x: tile.x - GRID.half + (r - 0.17) * 0.9,
        z: tile.z - GRID.half + (noise2(tile.z, tile.x, s.seed ^ 0x22) - 0.5) * 0.7,
        scale: 0.45 + r * 1.5,
        phase: (tile.x * 5 + tile.z * 11) % 17,
      });
    }
    for (let z = 0; z < GRID.size && sites.length < MAX_PUDDLES; z++) {
      for (let x = 0; x < GRID.size && sites.length < MAX_PUDDLES; x++) {
        if (terrainAt(s.terrain, x, z) === T_LAND) continue;
        const r = noise2(x, z, s.seed ^ 0x3319);
        if (r > 0.16) continue;
        sites.push({
          x: x - GRID.half,
          z: z - GRID.half,
          scale: 0.7 + r * 2.4,
          phase: (x * 3 + z * 7) % 17,
        });
      }
    }
    return sites;
  }, []);

  useFrame(({ clock, camera, controls }, delta) => {
    const incident = useGame.getState().incident;
    const target =
      incident && incident.type === "rain" && incident.status !== "resolved"
        ? incident.intensity
        : 0;

    // Ease so the storm arrives and leaves smoothly rather than snapping on.
    intensityRef.current += (target - intensityRef.current) * Math.min(1, delta * 1.6);
    const intensity = intensityRef.current;

    const points = pointsRef.current;
    const puddleMesh = puddlesRef.current;

    if (intensity < 0.004) {
      if (points) points.visible = false;
      if (puddleMesh) puddleMesh.visible = false;
      return;
    }

    // ── Advance the drop cloud ─────────────────────────────────────────────
    if (points) {
      points.visible = true;
      material.opacity = Math.min(0.68, intensity * 0.78);

      // Recentre on what the camera is looking at, clamped to the map so drops
      // never fall in empty space beyond the island.
      const ctrl = controls as { target?: Vector3 } | null;
      if (ctrl?.target) centre.copy(ctrl.target);
      else centre.set(0, 0, 0);
      centre.x = Math.max(-GRID.half, Math.min(GRID.half, centre.x));
      centre.z = Math.max(-GRID.half, Math.min(GRID.half, centre.z));
      points.position.set(centre.x, 0, centre.z);

      // Wind picks up with the storm and shears the column slightly.
      const wind = 2.4 * intensity;
      const step = delta * FALL_SPEED * (0.5 + intensity * 0.5);

      for (let i = 0; i < DROP_COUNT; i++) {
        const iy = i * 3 + 1;
        positions[iy] -= step * speeds[i];
        positions[i * 3] += delta * wind * speeds[i];

        if (positions[iy] < 0) {
          // Recycle from the top rather than allocating anything.
          positions[iy] = VOLUME.height;
          positions[i * 3] = (respawn.current() - 0.5) * VOLUME.width;
          positions[i * 3 + 2] = (respawn.current() - 0.5) * VOLUME.depth;
        } else if (positions[i * 3] > VOLUME.width / 2) {
          positions[i * 3] -= VOLUME.width;
        }
      }

      // Only the visible slice of the buffer needs uploading.
      const count = Math.max(600, Math.floor(DROP_COUNT * Math.min(1, intensity * 1.25)));
      geometry.setDrawRange(0, count);
      geometry.attributes.position.needsUpdate = true;
      material.size = 9 + intensity * 6;
    }

    // ── Puddles ────────────────────────────────────────────────────────────
    if (puddleMesh && puddles.length > 0) {
      puddleMesh.visible = intensity > 0.08;
      if (puddleMesh.visible) {
        const t = clock.elapsedTime;
        for (let i = 0; i < puddles.length; i++) {
          const p = puddles[i];
          const ripple = 1 + Math.sin(t * 2.4 + p.phase) * 0.07;
          position.set(p.x, 0.022, p.z);
          euler.set(-Math.PI / 2, 0, 0);
          quaternion.setFromEuler(euler);
          const s = p.scale * ripple * Math.min(1, intensity * 1.4);
          scaleVec.set(s, s, s);
          matrix.compose(position, quaternion, scaleVec);
          puddleMesh.setMatrixAt(i, matrix);
          tint
            .copy(PUDDLE_COLOR)
            .multiplyScalar(0.35 * intensity * (0.8 + Math.sin(t * 1.7 + p.phase) * 0.2));
          puddleMesh.setColorAt(i, tint);
        }
        puddleMesh.count = puddles.length;
        puddleMesh.instanceMatrix.needsUpdate = true;
        if (puddleMesh.instanceColor) puddleMesh.instanceColor.needsUpdate = true;
      }
    }

    void camera;
  });

  return (
    <group>
      <points
        ref={pointsRef}
        geometry={geometry}
        material={material}
        frustumCulled={false}
        renderOrder={7}
        visible={false}
      />
      {puddles.length > 0 && (
        <instancedMesh
          ref={(m) => {
            if (m) {
              puddlesRef.current = m;
              m.instanceMatrix.setUsage(DynamicDrawUsage);
            }
          }}
          args={[undefined, undefined, puddles.length]}
          frustumCulled={false}
          renderOrder={2}
          visible={false}
        >
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            map={rippleTexture()}
            transparent
            opacity={0.85}
            depthWrite={false}
            side={DoubleSide}
            toneMapped={false}
            blending={AdditiveBlending}
          />
        </instancedMesh>
      )}
      <GroundMist />
    </group>
  );
}

/**
 * A few very soft billboards drifting at ground level. Deliberately restrained —
 * large transparent planes over a whole city are the fastest way to wreck both the
 * frame rate and the readability of the streets.
 */
function GroundMist() {
  const meshRef = useRef<InstancedMesh>(null);
  const intensityRef = useRef(0);

  const bands = useMemo(
    () =>
      Array.from({ length: 10 }, (_, i) => ({
        x: (i % 5) * 5 - 10,
        z: Math.floor(i / 5) * 10 - 5,
        scale: 9 + (i % 3) * 3,
        phase: i * 1.7,
      })),
    [],
  );

  useFrame(({ clock, camera }, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const incident = useGame.getState().incident;
    const target =
      incident && incident.type === "rain" && incident.status !== "resolved"
        ? incident.intensity
        : 0;
    intensityRef.current += (target - intensityRef.current) * Math.min(1, delta * 1.4);
    const intensity = intensityRef.current;

    mesh.visible = intensity > 0.05;
    if (!mesh.visible) return;

    const t = clock.elapsedTime;
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i];
      position.set(
        b.x + Math.sin(t * 0.08 + b.phase) * 3,
        0.7 + Math.sin(t * 0.2 + b.phase) * 0.15,
        b.z + Math.cos(t * 0.06 + b.phase) * 2.4,
      );
      quaternion.copy(camera.quaternion);
      const s = b.scale;
      scaleVec.set(s, s * 0.45, s);
      matrix.compose(position, quaternion, scaleVec);
      mesh.setMatrixAt(i, matrix);
      tint.setRGB(0.55, 0.62, 0.72).multiplyScalar(intensity * 0.1);
      mesh.setColorAt(i, tint);
    }
    mesh.count = bands.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={(m) => {
        if (m) {
          meshRef.current = m;
          m.instanceMatrix.setUsage(DynamicDrawUsage);
        }
      }}
      args={[undefined, undefined, bands.length]}
      frustumCulled={false}
      renderOrder={6}
      visible={false}
    >
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        map={radialGlowTexture()}
        transparent
        opacity={0.5}
        depthWrite={false}
        toneMapped={false}
      />
    </instancedMesh>
  );
}
