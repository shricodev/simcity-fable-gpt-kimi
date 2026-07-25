import { Color } from "three";
import { GRID } from "../config/balance";
import { assetDef } from "../assets/useAssets";
import { hash2, noise2 } from "../sim/rng";
import {
  ROAD_TILE_LOOKUP,
  roadDirection,
  tileKey,
  yawToward,
  type RoadMap,
} from "../sim/roadGraph";
import { isBuildable, T_SAND, terrainAt } from "../sim/terrain";
import type { Building } from "../state/types";
import type { InstanceSpec } from "./InstancedLayer";

export type DrawLists = {
  /** assetId -> instances */
  models: Map<string, InstanceSpec[]>;
  /** Undeveloped lots, drawn as construction pads rather than models. */
  pads: Array<{
    key: string;
    x: number;
    z: number;
    w: number;
    d: number;
    kind: string;
    bornAt: number;
  }>;
};

const DEG = Math.PI / 180;
const unpoweredTint = new Color(0.4, 0.42, 0.5);
const fireTint = new Color(1.25, 0.62, 0.55);
/**
 * Disaster tints. These are shared module-level Colors multiplied over the palette
 * texture — the same channel `unpoweredTint` already uses. They are read once per
 * buildDrawLists call, so the animated flicker lives in FireFx, not here; the
 * building itself just carries a static scorch.
 */
const burningTint = new Color(0.52, 0.34, 0.28);
const damagedTint = new Color(0.6, 0.55, 0.52);
const closedTint = new Color(0.44, 0.41, 0.4);
const threatenedTint = new Color(1.08, 0.92, 0.78);

function disasterTint(b: Building): Color | undefined {
  switch (b.status) {
    case "burning":
      return burningTint;
    case "closed":
      return closedTint;
    case "damaged":
      return damagedTint;
    case "threatened":
      return threatenedTint;
    default:
      return undefined;
  }
}

function push(map: Map<string, InstanceSpec[]>, assetId: string, spec: InstanceSpec) {
  let list = map.get(assetId);
  if (!list) {
    list = [];
    map.set(assetId, list);
  }
  list.push(spec);
}

function worldX(tileX: number): number {
  return tileX - GRID.half;
}
function worldZ(tileZ: number): number {
  return tileZ - GRID.half;
}

/**
 * Turns the city's structural state into per-asset instance lists.
 *
 * Lots are composed rather than dropped: a house gets a tree and a fence, a shop gets
 * a planter and a lamp, an industrial lot gets a shed plus a stack, a silo and cones.
 * That composition is what makes the districts read as designed instead of generated.
 */
export function buildDrawLists(
  buildings: Map<string, Building>,
  roads: RoadMap,
  terrain: Uint8Array,
  occupancy: Map<string, string>,
  seed: number,
): DrawLists {
  const models = new Map<string, InstanceSpec[]>();
  const pads: DrawLists["pads"] = [];

  // ── Roads ────────────────────────────────────────────────────────────────
  for (const tile of roads.values()) {
    const lookup = ROAD_TILE_LOOKUP[tile.mask] ?? ROAD_TILE_LOOKUP[0];
    // Straight runs near downtown occasionally become pedestrian crossings.
    let assetId = lookup.asset;
    if (
      assetId === "road-straight" &&
      tile.x >= 10 &&
      tile.z >= 8 &&
      noise2(tile.x, tile.z, seed ^ 0xc0de) > 0.86
    ) {
      assetId = "road-crossing";
    }
    push(models, assetId, {
      key: tile.id,
      x: worldX(tile.x),
      y: 0.006,
      z: worldZ(tile.z),
      rotationY: lookup.rotation * DEG,
      scale: 1,
      bornAt: tile.builtAt,
      instant: tile.builtAt === 0,
    });
  }

  // Street furniture along the roads, placed on the verge of dead ends, corners and
  // junctions so lamps line the avenues instead of peppering every tile.
  for (const tile of roads.values()) {
    const r = noise2(tile.x, tile.z, seed ^ 0x1a3f);
    const bits = (tile.mask & 1) + ((tile.mask >> 1) & 1) + ((tile.mask >> 2) & 1) + ((tile.mask >> 3) & 1);
    if (bits < 2) continue;
    if (r > 0.34) continue;
    const side = r < 0.17 ? 1 : -1;
    // Offset onto the verge, perpendicular to the road's dominant axis.
    const horizontal = (tile.mask & 2) !== 0 || (tile.mask & 8) !== 0;
    const ox = horizontal ? 0 : side * 0.56;
    const oz = horizontal ? side * 0.56 : 0;
    const lampX = tile.x + ox;
    const lampZ = tile.z + oz;
    if (!isBuildable(terrain, Math.round(lampX), Math.round(lampZ))) continue;
    push(models, r < 0.09 ? "streetlight-curved-01" : "streetlight-square-01", {
      key: `sl:${tile.id}`,
      x: worldX(lampX),
      y: 0,
      z: worldZ(lampZ),
      rotationY: Math.atan2(-ox, -oz),
      scale: 1,
      instant: true,
    });
  }

  // ── Buildings and their lot compositions ─────────────────────────────────
  for (const b of buildings.values()) {
    const [w, d] = b.footprint;
    const cx = b.origin.x + (w - 1) / 2;
    const cz = b.origin.z + (d - 1) / 2;
    const dir = roadDirection(roads, b.origin.x, b.origin.z, w, d) ?? { x: 0, z: 1 };
    const side = { x: -dir.z, z: dir.x };
    const yaw = yawToward(cx, cz, cx + dir.x, cz + dir.z);
    const rnd = (salt: number) => noise2(b.origin.x, b.origin.z, seed ^ salt);
    const dim = !b.powered && b.status !== "zoned";
    const damageTint = disasterTint(b);
    const tint = damageTint ?? (dim ? unpoweredTint : undefined);

    if (b.status === "zoned") {
      pads.push({
        key: b.id,
        x: worldX(cx),
        z: worldZ(cz),
        w,
        d,
        kind: b.kind,
        bornAt: b.builtAt,
      });
      continue;
    }

    // Main model, set back from the road so there is a front garden / forecourt.
    if (b.assetId) {
      const def = assetDef(b.assetId);
      const setBack = b.kind === "residential" ? 0.12 : 0.05;
      push(models, b.assetId, {
        key: b.id,
        x: worldX(cx - dir.x * setBack),
        y: 0,
        z: worldZ(cz - dir.z * setBack),
        rotationY: yaw,
        scale: def.scale * (0.96 + rnd(0x11) * 0.08),
        tint,
        bornAt: b.builtAt,
        instant: b.builtAt === 0,
      });
    }

    const at = (fx: number, fz: number) => ({
      x: worldX(cx + dir.x * fz + side.x * fx),
      z: worldZ(cz + dir.z * fz + side.z * fx),
    });

    // Debris marks a building that has been through a fire, so the damage still
    // reads after the flames are out.
    if (b.status === "damaged" || b.status === "closed") {
      const pieces = b.status === "closed" ? 4 : 2;
      for (let i = 0; i < pieces; i++) {
        const angle = rnd(0x91 + i) * Math.PI * 2;
        const radius = 0.36 + rnd(0xa1 + i) * 0.22;
        push(models, "cone-01", {
          key: `dbg:${b.id}:${i}`,
          x: worldX(cx + Math.cos(angle) * radius),
          y: 0,
          z: worldZ(cz + Math.sin(angle) * radius),
          rotationY: angle,
          scale: 1.3 + rnd(0xb1 + i) * 0.7,
          instant: true,
        });
      }
    }

    switch (b.kind) {
      case "residential": {
        const p = at(0.34 * (rnd(0x21) > 0.5 ? 1 : -1), -0.3);
        push(models, rnd(0x22) > 0.45 ? "tree-large-01" : "tree-small-01", {
          key: `t:${b.id}`,
          x: p.x,
          y: 0,
          z: p.z,
          rotationY: rnd(0x23) * Math.PI * 2,
          scale: 0.85 + rnd(0x24) * 0.35,
          instant: true,
        });
        if (rnd(0x25) > 0.55) {
          const f = at(0, 0.42);
          push(models, "fence-01", {
            key: `f:${b.id}`,
            x: f.x,
            y: 0,
            z: f.z,
            rotationY: yaw + Math.PI / 2,
            scale: 1,
            instant: true,
          });
        }
        break;
      }
      case "commercial": {
        const p = at(0.36, 0.36);
        push(models, "planter-01", {
          key: `pl:${b.id}`,
          x: p.x,
          y: 0,
          z: p.z,
          rotationY: yaw,
          scale: 1,
          instant: true,
        });
        if (rnd(0x31) > 0.6) {
          const t = at(-0.38, 0.34);
          push(models, "tree-small-01", {
            key: `t:${b.id}`,
            x: t.x,
            y: 0,
            z: t.z,
            rotationY: rnd(0x32) * Math.PI * 2,
            scale: 0.8,
            instant: true,
          });
        }
        break;
      }
      case "industrial": {
        // A second shed behind the first fills the lot without stretching anything.
        const back = at(0.02, -0.42);
        push(
          models,
          rnd(0x41) > 0.5 ? "industrial-warehouse-02" : "industrial-warehouse-01",
          {
            key: `w2:${b.id}`,
            x: back.x,
            y: 0,
            z: back.z,
            rotationY: yaw + Math.PI,
            scale: 0.95,
            tint,
            instant: true,
          },
        );
        if (b.level === 2 || rnd(0x42) > 0.55) {
          const stack = at(0.38, -0.1);
          push(
            models,
            rnd(0x43) > 0.5 ? "industrial-factory-01" : "industrial-utility-01",
            {
              key: `st:${b.id}`,
              x: stack.x,
              y: 0,
              z: stack.z,
              rotationY: yaw,
              scale: 0.85,
              tint,
              instant: true,
            },
          );
        }
        const cone = at(-0.4, 0.34);
        push(models, "cone-01", {
          key: `c:${b.id}`,
          x: cone.x,
          y: 0,
          z: cone.z,
          rotationY: 0,
          scale: 1.4,
          instant: true,
        });
        break;
      }
      case "park": {
        for (let i = 0; i < 3; i++) {
          const angle = rnd(0x51 + i) * Math.PI * 2;
          const radius = 0.16 + rnd(0x61 + i) * 0.26;
          push(models, i === 0 ? "tree-large-01" : "tree-small-01", {
            key: `pt:${b.id}:${i}`,
            x: worldX(cx + Math.cos(angle) * radius),
            y: 0,
            z: worldZ(cz + Math.sin(angle) * radius),
            rotationY: angle,
            scale: 0.9 + rnd(0x71 + i) * 0.4,
            instant: true,
          });
        }
        const bench = at(0.3, 0.3);
        push(models, "planter-01", {
          key: `pb:${b.id}`,
          x: bench.x,
          y: 0,
          z: bench.z,
          rotationY: yaw,
          scale: 1,
          instant: true,
        });
        push(models, "streetlight-curved-01", {
          key: `pls:${b.id}`,
          x: worldX(cx - side.x * 0.34),
          y: 0,
          z: worldZ(cz - side.z * 0.34),
          rotationY: yaw,
          scale: 1,
          instant: true,
        });
        break;
      }
      case "power": {
        // Composed plant: two sheds, two stacks, a silo and a fenced yard.
        const layout: Array<[string, number, number, number, number]> = [
          ["industrial-warehouse-02", -0.5, -0.42, 0, 1.45],
          ["industrial-warehouse-01", 0.58, -0.42, Math.PI, 1.3],
          ["industrial-factory-01", -0.62, 0.5, 0, 1.2],
          ["industrial-factory-01", -0.16, 0.62, 0, 1.0],
          ["industrial-utility-01", 0.62, 0.46, 0, 1.05],
        ];
        for (const [assetId, fx, fz, rot, sc] of layout) {
          const p = at(fx, fz);
          push(models, assetId, {
            key: `pw:${b.id}:${assetId}:${fx}:${fz}`,
            x: p.x,
            y: 0,
            z: p.z,
            rotationY: yaw + rot,
            scale: sc,
            tint,
            bornAt: b.builtAt,
            instant: b.builtAt === 0,
          });
        }
        for (let i = -1; i <= 1; i++) {
          const f = at(i * 0.48, 0.86);
          push(models, "fence-01", {
            key: `pf:${b.id}:${i}`,
            x: f.x,
            y: 0,
            z: f.z,
            rotationY: yaw + Math.PI / 2,
            scale: 1,
            instant: true,
          });
        }
        break;
      }
      case "fire": {
        const p = at(0, 0);
        push(models, "commercial-store-01", {
          key: `fs:${b.id}`,
          x: p.x,
          y: 0,
          z: p.z,
          rotationY: yaw,
          scale: 0.86,
          tint: damageTint ?? (dim ? unpoweredTint : fireTint),
          bornAt: b.builtAt,
          instant: b.builtAt === 0,
        });
        const c1 = at(0.36, 0.36);
        const c2 = at(0.24, 0.4);
        push(models, "cone-01", {
          key: `fc1:${b.id}`,
          x: c1.x,
          y: 0,
          z: c1.z,
          rotationY: 0,
          scale: 1.5,
          instant: true,
        });
        push(models, "cone-01", {
          key: `fc2:${b.id}`,
          x: c2.x,
          y: 0,
          z: c2.z,
          rotationY: 0,
          scale: 1.5,
          instant: true,
        });
        push(models, "streetlight-square-01", {
          key: `fl:${b.id}`,
          x: worldX(cx - side.x * 0.4),
          y: 0,
          z: worldZ(cz - side.z * 0.4),
          rotationY: yaw,
          scale: 1,
          instant: true,
        });
        break;
      }
      case "civic": {
        for (let i = -1; i <= 1; i += 2) {
          const p = at(i * 0.74, 0.72);
          push(models, "planter-01", {
            key: `cp:${b.id}:${i}`,
            x: p.x,
            y: 0,
            z: p.z,
            rotationY: yaw,
            scale: 1.2,
            instant: true,
          });
          const l = at(i * 0.9, 0.5);
          push(models, "streetlight-curved-01", {
            key: `cl:${b.id}:${i}`,
            x: l.x,
            y: 0,
            z: l.z,
            rotationY: yaw + (i > 0 ? Math.PI : 0),
            scale: 1.1,
            instant: true,
          });
        }
        break;
      }
      default:
        break;
    }
  }

  // ── Ambient greenery on open land and along the shoreline ────────────────
  for (let z = 0; z < GRID.size; z++) {
    for (let x = 0; x < GRID.size; x++) {
      const key = tileKey(x, z);
      if (roads.has(key) || occupancy.has(key)) continue;
      const t = terrainAt(terrain, x, z);
      if (t === 2) continue;

      const shoreline = t === T_SAND;
      const r = noise2(x, z, seed ^ 0x77);
      const density = shoreline ? 0.22 : 0.34;
      if (r > density) continue;

      const jx = (noise2(x, z, seed ^ 0x81) - 0.5) * 0.62;
      const jz = (noise2(x, z, seed ^ 0x82) - 0.5) * 0.62;
      const big = noise2(x, z, seed ^ 0x83);
      push(models, big > 0.45 && !shoreline ? "tree-large-01" : "tree-small-01", {
        key: `amb:${x},${z}`,
        x: worldX(x + jx),
        y: shoreline ? -0.03 : 0,
        z: worldZ(z + jz),
        rotationY: big * Math.PI * 2,
        scale: (shoreline ? 0.7 : 0.85) + big * 0.4,
        instant: true,
      });

      // A promenade rail here and there where land meets the water.
      if (shoreline && noise2(x, z, seed ^ 0x91) > 0.72) {
        push(models, "fence-01", {
          key: `sf:${x},${z}`,
          x: worldX(x),
          y: 0,
          z: worldZ(z),
          rotationY: (hash2(x, z, 0x5) % 2) * (Math.PI / 2),
          scale: 1.1,
          instant: true,
        });
      }
    }
  }

  return { models, pads };
}
