"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  Color,
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";
import { GRID } from "../config/balance";
import { NIGHT_LIGHT } from "../config/theme";
import { assetDef } from "../assets/useAssets";
import { noise2 } from "../sim/rng";
import { useGame } from "../state/store";
import { useSkyState } from "./SkyContext";
import { roadDirection } from "../sim/roadGraph";
import { radialGlowTexture, windowGlowTexture } from "./glow";

const matrix = new Matrix4();
const position = new Vector3();
const quaternion = new Quaternion();
const euler = new Euler();
const scaleVec = new Vector3();
const color = new Color();

type WindowQuad = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
  h: number;
  phase: number;
};

type LightPool = { x: number; z: number; radius: number; phase: number };

/**
 * Night lighting without a light per window: emissive quads pinned to building
 * façades, plus soft ground pools under the street lamps. Both are single instanced
 * draws and fade in with the sky ramp.
 */
export function NightLights() {
  const sky = useSkyState();
  const structureVersion = useGame((s) => s.structureVersion);
  const windowsRef = useRef<InstancedMesh>(null);
  const poolsRef = useRef<InstancedMesh>(null);

  const { windows, pools } = useMemo(() => {
    const s = useGame.getState();
    const win: WindowQuad[] = [];
    const pool: LightPool[] = [];

    for (const b of s.buildings.values()) {
      if (b.status === "zoned" || !b.assetId) continue;
      if (b.kind === "park") continue;
      const def = assetDef(b.assetId);
      const [w, d] = b.footprint;
      const cx = b.origin.x + (w - 1) / 2;
      const cz = b.origin.z + (d - 1) / 2;
      const dir = roadDirection(s.roads, b.origin.x, b.origin.z, w, d) ?? {
        x: 0,
        z: 1,
      };
      const side = { x: -dir.z, z: dir.x };

      const height = def.size[1] * def.scale;
      const width = def.size[0] * def.scale;
      const depth = def.size[2] * def.scale;

      // Two to five lit windows per building, deterministic per tile.
      const rows = height > 2.2 ? 5 : height > 1.6 ? 4 : height > 0.95 ? 3 : 2;
      const cols = width > 0.85 ? 3 : 2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const n = noise2(b.origin.x * 7 + c, b.origin.z * 11 + r, 0x5eed);
          if (n > 0.82) continue; // some windows stay dark
          const fx = (c - (cols - 1) / 2) * (width * 0.3);
          const fy = height * (0.22 + (r / Math.max(1, rows)) * 0.64);
          // Front façade, nudged just proud of the wall.
          const front = depth * 0.5 + 0.012;
          win.push({
            x: cx - GRID.half + dir.x * front + side.x * fx,
            y: fy,
            z: cz - GRID.half + dir.z * front + side.z * fx,
            yaw: Math.atan2(dir.x, dir.z),
            w: Math.min(0.19, width * 0.2),
            h: Math.min(0.15, height * 0.12),
            phase: n * Math.PI * 2,
          });
        }
      }
    }

    // Ground pools beneath the lamps chosen by the same rule the props use.
    for (const tile of s.roads.values()) {
      const r = noise2(tile.x, tile.z, s.seed ^ 0x1a3f);
      const bits =
        (tile.mask & 1) +
        ((tile.mask >> 1) & 1) +
        ((tile.mask >> 2) & 1) +
        ((tile.mask >> 3) & 1);
      if (bits < 2 || r > 0.34) continue;
      const sideSign = r < 0.17 ? 1 : -1;
      const horizontal = (tile.mask & 2) !== 0 || (tile.mask & 8) !== 0;
      pool.push({
        x: tile.x - GRID.half + (horizontal ? 0 : sideSign * 0.56),
        z: tile.z - GRID.half + (horizontal ? sideSign * 0.56 : 0),
        radius: 0.4 + r * 0.75,
        phase: r * 40,
      });
    }

    return { windows: win, pools: pool };
  // structureVersion is the invalidation signal on purpose: the simulation mutates
  // the building and road maps in place and bumps this counter, so the collections
  // themselves keep their identity and cannot be used as dependencies.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structureVersion]);

  useFrame(({ clock }) => {
    const night = sky.current.night;
    const lit = Math.max(0, (night - 0.12) / 0.88);
    const t = clock.elapsedTime;

    const wm = windowsRef.current;
    if (wm) {
      wm.visible = lit > 0.01;
      if (wm.visible) {
        for (let i = 0; i < windows.length; i++) {
          const q = windows[i];
          position.set(q.x, q.y, q.z);
          euler.set(0, q.yaw, 0);
          quaternion.setFromEuler(euler);
          scaleVec.set(q.w, q.h, 1);
          matrix.compose(position, quaternion, scaleVec);
          wm.setMatrixAt(i, matrix);
          // A barely-there flicker keeps the windows from looking like decals.
          const flicker = 0.86 + Math.sin(t * 0.7 + q.phase) * 0.14;
          color
            .set(NIGHT_LIGHT.window)
            .convertSRGBToLinear()
            .multiplyScalar(lit * flicker * 1.35);
          wm.setColorAt(i, color);
        }
        wm.count = windows.length;
        wm.instanceMatrix.needsUpdate = true;
        if (wm.instanceColor) wm.instanceColor.needsUpdate = true;
      }
    }

    const pm = poolsRef.current;
    if (pm) {
      pm.visible = lit > 0.01;
      if (pm.visible) {
        for (let i = 0; i < pools.length; i++) {
          const p = pools[i];
          position.set(p.x, 0.024, p.z);
          euler.set(-Math.PI / 2, 0, 0);
          quaternion.setFromEuler(euler);
          const s = p.radius;
          scaleVec.set(s, s, s);
          matrix.compose(position, quaternion, scaleVec);
          pm.setMatrixAt(i, matrix);
          color
            .set(NIGHT_LIGHT.street)
            .convertSRGBToLinear()
            .multiplyScalar(lit * 0.85);
          pm.setColorAt(i, color);
        }
        pm.count = pools.length;
        pm.instanceMatrix.needsUpdate = true;
        if (pm.instanceColor) pm.instanceColor.needsUpdate = true;
      }
    }
  });

  return (
    <group>
      {windows.length > 0 && (
        <instancedMesh
          ref={(m) => {
            if (m) {
              windowsRef.current = m;
              m.instanceMatrix.setUsage(DynamicDrawUsage);
            }
          }}
          args={[undefined, undefined, windows.length]}
          frustumCulled={false}
          renderOrder={3}
        >
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            map={windowGlowTexture()}
            transparent
            opacity={0.95}
            depthWrite={false}
            toneMapped={false}
            blending={AdditiveBlending}
          />
        </instancedMesh>
      )}
      {pools.length > 0 && (
        <instancedMesh
          ref={(m) => {
            if (m) {
              poolsRef.current = m;
              m.instanceMatrix.setUsage(DynamicDrawUsage);
            }
          }}
          args={[undefined, undefined, pools.length]}
          frustumCulled={false}
          renderOrder={2}
        >
          <planeGeometry args={[2, 2]} />
          <meshBasicMaterial
            map={radialGlowTexture()}
            transparent
            opacity={0.5}
            depthWrite={false}
            toneMapped={false}
            blending={AdditiveBlending}
          />
        </instancedMesh>
      )}
    </group>
  );
}
