"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  PointLight,
  Quaternion,
  Vector3,
} from "three";
import { GRID } from "../config/balance";
import { assetDef } from "../assets/useAssets";
import { useGame } from "../state/store";
import { noise2 } from "../sim/rng";
import type { Building } from "../state/types";
import { radialGlowTexture } from "./glow";
import { flameTexture } from "./textures";

/** Per burning building. Kept low — several small licks read better than one blob. */
const FLAMES_PER_FIRE = 9;
const SMOKE_PER_FIRE = 10;
const EMBERS_PER_FIRE = 12;
const MAX_FIRES = 4;

const matrix = new Matrix4();
const position = new Vector3();
const quaternion = new Quaternion();
const scaleVec = new Vector3();
const tint = new Color();

const FLAME_COLOR = new Color("#ff9433").convertSRGBToLinear();
const EMBER_COLOR = new Color("#ffb761").convertSRGBToLinear();
const LIGHT_COLOR = new Color("#ff8a3d");

type FireSite = {
  /** World position of the building's footprint centre. */
  x: number;
  z: number;
  /** Top of the model, so flames climb the façade rather than float. */
  height: number;
  /** Half-width, so licks spread across the roof rather than stacking. */
  spread: number;
  seed: number;
};

function siteFor(b: Building): FireSite {
  const [w, d] = b.footprint;
  const size = b.assetId ? assetDef(b.assetId) : null;
  const height = size ? size.size[1] * size.scale : 0.9;
  const width = size ? size.size[0] * size.scale : 0.8;
  return {
    x: b.origin.x + (w - 1) / 2 - GRID.half,
    z: b.origin.z + (d - 1) / 2 - GRID.half,
    height: Math.max(0.5, height),
    spread: Math.max(0.25, width * 0.42),
    seed: b.variantSeed,
  };
}

/**
 * Fire, smoke and embers for every burning building in the active incident.
 *
 * Three instanced billboard layers and exactly one point light, all sized for the
 * worst case up front and pooled — nothing is allocated while a fire burns, and the
 * layers simply go invisible when there is nothing alight. All three read their
 * positions from simulation state; this component decides nothing.
 */
export function FireFx() {
  const structureVersion = useGame((s) => s.structureVersion);
  const flamesRef = useRef<InstancedMesh>(null);
  const smokeRef = useRef<InstancedMesh>(null);
  const embersRef = useRef<InstancedMesh>(null);
  const lightRef = useRef<PointLight>(null);
  const fade = useRef(0);

  /** Recomputed only when the city's structure changes, never per frame. */
  const sites = useMemo(() => {
    const s = useGame.getState();
    const found: FireSite[] = [];
    for (const b of s.buildings.values()) {
      if (b.status !== "burning") continue;
      found.push(siteFor(b));
      if (found.length >= MAX_FIRES) break;
    }
    return found;
    // structureVersion is the invalidation signal on purpose: the simulation mutates
    // the building map in place and bumps this counter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structureVersion]);

  useFrame(({ clock, camera }, delta) => {
    const incident = useGame.getState().incident;
    const burning = sites.length > 0;

    // Suppression should visibly knock the fire down rather than cut it dead.
    const targetStrength = burning
      ? incident && incident.status !== "resolved"
        ? Math.max(0.6, incident.intensity)
        : 0.7
      : 0;
    fade.current += (targetStrength - fade.current) * Math.min(1, delta * 1.8);
    const strength = fade.current;

    const flames = flamesRef.current;
    const smoke = smokeRef.current;
    const embers = embersRef.current;
    const light = lightRef.current;

    if (strength < 0.01 || sites.length === 0) {
      if (flames) flames.visible = false;
      if (smoke) smoke.visible = false;
      if (embers) embers.visible = false;
      if (light) light.intensity = 0;
      return;
    }

    const t = clock.elapsedTime;

    // ── Flames ─────────────────────────────────────────────────────────────
    if (flames) {
      flames.visible = true;
      let i = 0;
      for (const site of sites) {
        for (let f = 0; f < FLAMES_PER_FIRE; f++) {
          const phase = noise2(site.seed % 512, f, 0x11) * Math.PI * 2;
          const sway = Math.sin(t * 3.1 + phase) * 0.06;
          const lick = 0.5 + 0.5 * Math.sin(t * (5 + (f % 3)) + phase);

          const spreadX = (noise2(f, site.seed % 256, 0x21) - 0.5) * site.spread * 2.1;
          const spreadZ = (noise2(site.seed % 256, f, 0x22) - 0.5) * site.spread * 2.1;
          // Flames hug the upper half of the building and climb with the lick.
          const base = site.height * (0.42 + (f % 3) * 0.18);

          position.set(
            site.x + spreadX + sway,
            base + lick * site.height * 0.3,
            site.z + spreadZ,
          );
          quaternion.copy(camera.quaternion);
          const s = (0.44 + lick * 0.42) * strength * (0.75 + (f % 3) * 0.25);
          scaleVec.set(s, s * 1.7, s);
          matrix.compose(position, quaternion, scaleVec);
          flames.setMatrixAt(i, matrix);
          tint.copy(FLAME_COLOR).multiplyScalar((0.8 + lick * 0.9) * strength);
          flames.setColorAt(i, tint);
          i++;
        }
      }
      flames.count = i;
      flames.instanceMatrix.needsUpdate = true;
      if (flames.instanceColor) flames.instanceColor.needsUpdate = true;
    }

    // ── Smoke ──────────────────────────────────────────────────────────────
    if (smoke) {
      smoke.visible = true;
      let i = 0;
      for (const site of sites) {
        for (let p = 0; p < SMOKE_PER_FIRE; p++) {
          const offset = noise2(site.seed % 512, p, 0x33);
          // Each puff runs its own 0-1 life, staggered so the column is continuous.
          const life = (t * 0.19 + offset + p / SMOKE_PER_FIRE) % 1;
          const rise = life * 3.4;
          const drift = life * 1.1;

          position.set(
            site.x + drift * 0.75 + Math.sin(life * 4 + offset * 8) * 0.16,
            site.height * 0.85 + rise,
            site.z + drift * 0.4,
          );
          quaternion.copy(camera.quaternion);
          const s = (0.55 + life * 1.9) * strength;
          scaleVec.set(s, s, s);
          matrix.compose(position, quaternion, scaleVec);
          smoke.setMatrixAt(i, matrix);
          // Dark near the fire, thinning as it climbs.
          const density = Math.sin(life * Math.PI) * 0.85 * strength;
          tint.setRGB(0.2, 0.19, 0.19).multiplyScalar(density + 0.001);
          smoke.setColorAt(i, tint);
          i++;
        }
      }
      smoke.count = i;
      smoke.instanceMatrix.needsUpdate = true;
      if (smoke.instanceColor) smoke.instanceColor.needsUpdate = true;
    }

    // ── Embers ─────────────────────────────────────────────────────────────
    if (embers) {
      embers.visible = strength > 0.45;
      if (embers.visible) {
        let i = 0;
        for (const site of sites) {
          for (let e = 0; e < EMBERS_PER_FIRE; e++) {
            const offset = noise2(e, site.seed % 512, 0x44);
            const life = (t * (0.42 + offset * 0.3) + offset) % 1;
            position.set(
              site.x + (offset - 0.5) * site.spread * 2 + Math.sin(life * 9 + e) * 0.22,
              site.height * 0.7 + life * 2.4,
              site.z + (noise2(site.seed % 128, e, 0x45) - 0.5) * site.spread * 2,
            );
            quaternion.copy(camera.quaternion);
            const s = 0.055 * (1 - life * 0.5) * strength;
            scaleVec.set(s, s, s);
            matrix.compose(position, quaternion, scaleVec);
            embers.setMatrixAt(i, matrix);
            tint
              .copy(EMBER_COLOR)
              .multiplyScalar(Math.max(0, 1 - life) * strength * 1.4 + 0.001);
            embers.setColorAt(i, tint);
            i++;
          }
        }
        embers.count = i;
        embers.instanceMatrix.needsUpdate = true;
        if (embers.instanceColor) embers.instanceColor.needsUpdate = true;
      }
    }

    // ── One light, on the primary fire only ────────────────────────────────
    if (light && sites.length > 0) {
      const primary = sites[0];
      light.position.set(primary.x, primary.height * 0.8, primary.z);
      // Irregular flicker: two out-of-phase sines beat against each other.
      const flicker =
        0.72 + Math.sin(t * 11.3) * 0.16 + Math.sin(t * 5.1 + 1.7) * 0.12;
      light.intensity = 9 * strength * flicker;
      light.distance = 9;
      light.color.copy(LIGHT_COLOR);
    }
  });

  if (sites.length === 0) return null;

  const flameCap = MAX_FIRES * FLAMES_PER_FIRE;
  const smokeCap = MAX_FIRES * SMOKE_PER_FIRE;
  const emberCap = MAX_FIRES * EMBERS_PER_FIRE;

  return (
    <group>
      <instancedMesh
        ref={(m) => {
          if (m) {
            flamesRef.current = m;
            m.instanceMatrix.setUsage(DynamicDrawUsage);
          }
        }}
        args={[undefined, undefined, flameCap]}
        frustumCulled={false}
        renderOrder={9}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={flameTexture()}
          transparent
          opacity={0.95}
          depthWrite={false}
          toneMapped={false}
          blending={AdditiveBlending}
        />
      </instancedMesh>

      <instancedMesh
        ref={(m) => {
          if (m) {
            smokeRef.current = m;
            m.instanceMatrix.setUsage(DynamicDrawUsage);
          }
        }}
        args={[undefined, undefined, smokeCap]}
        frustumCulled={false}
        renderOrder={8}
      >
        <planeGeometry args={[1, 1]} />
        {/* Normal blending, not additive — smoke must darken, not glow. */}
        <meshBasicMaterial
          map={radialGlowTexture()}
          transparent
          opacity={0.72}
          depthWrite={false}
        />
      </instancedMesh>

      <instancedMesh
        ref={(m) => {
          if (m) {
            embersRef.current = m;
            m.instanceMatrix.setUsage(DynamicDrawUsage);
          }
        }}
        args={[undefined, undefined, emberCap]}
        frustumCulled={false}
        renderOrder={10}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={radialGlowTexture()}
          transparent
          opacity={0.95}
          depthWrite={false}
          toneMapped={false}
          blending={AdditiveBlending}
        />
      </instancedMesh>

      {/* Exactly one dynamic light for the whole incident, and it casts no shadow. */}
      <pointLight ref={lightRef} intensity={0} castShadow={false} />
    </group>
  );
}
