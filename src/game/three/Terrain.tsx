"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  MeshStandardMaterial,
} from "three";
import { GRID } from "../config/balance";
import { TERRAIN_COLORS } from "../config/theme";
import { noise2 } from "../sim/rng";
import { T_SAND, T_WATER, terrainAt } from "../sim/terrain";
import { useGame } from "../state/store";
import { tileKey } from "../sim/roadGraph";
import { useSkyState } from "./SkyContext";

const SUBDIV = 2; // vertices per tile edge — enough to blend the shoreline
/** Tiles of shore carried past the map edge so the island slopes into the sea. */
const MARGIN = 3;

/**
 * The ground is one vertex-coloured mesh built from the tile grid rather than a flat
 * plane, so grass tone varies, the shoreline blends into sand, and roads/parks tint
 * their own tiles. It extends a few tiles past the map and slopes under the water,
 * so the island has a beach all the way round instead of a sheer cut-off edge.
 */
const NIGHT_GROUND = new Color("#7d93bb").convertSRGBToLinear();
const DAY_GROUND = new Color(1, 1, 1);
/** Rain-soaked ground: darker and cooler, never blue-washed. */
const WET_GROUND = new Color("#8a97a4").convertSRGBToLinear();

export function Terrain() {
  const sky = useSkyState();
  const terrain = useGame((s) => s.terrain);
  const seed = useGame((s) => s.seed);
  const structureVersion = useGame((s) => s.structureVersion);

  const geometry = useMemo(() => {
    if (terrain.length === 0) return null;
    const roads = useGame.getState().roads;
    const buildings = useGame.getState().buildings;
    const occupancy = useGame.getState().occupancy;

    const n = GRID.size;
    const verts = (n + MARGIN * 2) * SUBDIV + 1;
    const positions = new Float32Array(verts * verts * 3);
    const colors = new Float32Array(verts * verts * 3);
    const normals = new Float32Array(verts * verts * 3);

    const c = new Color();
    const grassA = new Color(TERRAIN_COLORS.grassA).convertSRGBToLinear();
    const grassB = new Color(TERRAIN_COLORS.grassB).convertSRGBToLinear();
    const grassC = new Color(TERRAIN_COLORS.grassC).convertSRGBToLinear();
    const sand = new Color(TERRAIN_COLORS.sand).convertSRGBToLinear();
    const sandWet = new Color(TERRAIN_COLORS.sandWet).convertSRGBToLinear();
    const plaza = new Color(TERRAIN_COLORS.plaza).convertSRGBToLinear();
    const parkGrass = new Color(TERRAIN_COLORS.parkGrass).convertSRGBToLinear();
    const dirt = new Color(TERRAIN_COLORS.dirt).convertSRGBToLinear();

    // Which tiles get a paved or park tint.
    const paved = new Set<string>();
    const parks = new Set<string>();
    const industrialTiles = new Set<string>();
    for (const b of buildings.values()) {
      for (let iz = b.origin.z; iz < b.origin.z + b.footprint[1]; iz++) {
        for (let ix = b.origin.x; ix < b.origin.x + b.footprint[0]; ix++) {
          const key = tileKey(ix, iz);
          if (b.kind === "park") parks.add(key);
          else if (b.kind === "industrial" || b.kind === "power")
            industrialTiles.add(key);
          else if (b.kind === "commercial" || b.kind === "civic") paved.add(key);
        }
      }
    }

    let p = 0;
    for (let vz = 0; vz < verts; vz++) {
      for (let vx = 0; vx < verts; vx++) {
        const tx = vx / SUBDIV - MARGIN;
        const tz = vz / SUBDIV - MARGIN;
        const wx = tx - 0.5 - GRID.half;
        const wz = tz - 0.5 - GRID.half;

        const cellX = Math.max(0, Math.min(n - 1, Math.floor(tx)));
        const cellZ = Math.max(0, Math.min(n - 1, Math.floor(tz)));
        const kind = terrainAt(terrain, cellX, cellZ);
        const key = tileKey(cellX, cellZ);

        // How far this vertex lies outside the playable map, in tiles.
        const outside = Math.max(
          0,
          -tx,
          tx - n,
          -tz,
          tz - n,
        );

        // Very slight undulation keeps large grass areas from looking dead flat.
        let h =
          kind === T_WATER
            ? -0.46
            : kind === T_SAND
              ? -0.04
              : 0.012 * Math.sin(tx * 0.9 + seed) + 0.012 * Math.cos(tz * 0.75);

        if (outside > 0) {
          // Beyond the border the ground drops away steeply, so the map ends in a
          // shoreline rather than a sheer cut-off — but almost all of it sits below
          // the waterline, leaving only a thin beach visible.
          const t = Math.min(1, outside / MARGIN);
          h = Math.min(h, 0) - Math.pow(t, 0.55) * 2.1;
        }

        positions[p] = wx;
        positions[p + 1] = h;
        positions[p + 2] = wz;
        normals[p] = 0;
        normals[p + 1] = 1;
        normals[p + 2] = 0;

        const variation = noise2(Math.floor(tx * 2), Math.floor(tz * 2), seed);
        if (outside > 0) {
          const t = Math.min(1, outside / (MARGIN * 0.4));
          c.copy(sand)
            .lerp(sandWet, Math.min(1, t * 2.2))
            .lerp(dirt, Math.max(0, t - 0.3));
        } else if (kind === T_WATER) {
          c.copy(sandWet).lerp(dirt, 0.4);
        } else if (kind === T_SAND) {
          c.copy(sand).lerp(sandWet, variation * 0.6);
        } else if (parks.has(key)) {
          c.copy(parkGrass).lerp(grassC, variation * 0.4);
        } else if (paved.has(key)) {
          c.copy(plaza).lerp(grassB, variation * 0.15);
        } else if (industrialTiles.has(key)) {
          c.copy(dirt).lerp(plaza, variation * 0.4);
        } else if (roads.has(key)) {
          c.copy(grassB).lerp(plaza, 0.25);
        } else if (occupancy.has(key)) {
          c.copy(grassB).lerp(grassC, variation);
        } else {
          c.copy(grassA).lerp(variation > 0.55 ? grassC : grassB, variation);
        }

        colors[p] = c.r;
        colors[p + 1] = c.g;
        colors[p + 2] = c.b;
        p += 3;
      }
    }

    const quads = verts - 1;
    const indices = new Uint32Array(quads * quads * 6);
    let i = 0;
    for (let z = 0; z < quads; z++) {
      for (let x = 0; x < quads; x++) {
        const a = z * verts + x;
        const b = a + 1;
        const d = a + verts;
        const e = d + 1;
        indices[i++] = a;
        indices[i++] = d;
        indices[i++] = b;
        indices[i++] = b;
        indices[i++] = d;
        indices[i++] = e;
      }
    }

    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(positions, 3));
    geo.setAttribute("color", new BufferAttribute(colors, 3));
    geo.setAttribute("normal", new BufferAttribute(normals, 3));
    geo.setIndex(new BufferAttribute(indices, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
    // structureVersion is a deliberate dependency: new buildings retint their tiles.
  // structureVersion is the invalidation signal on purpose: the simulation mutates
  // the building and road maps in place and bumps this counter, so the collections
  // themselves keep their identity and cannot be used as dependencies.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terrain, seed, structureVersion]);

  const material = useMemo(
    () =>
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.94,
        metalness: 0,
        side: DoubleSide,
      }),
    [],
  );

  // Grass stays stubbornly green under a blue night sky, so the whole ground is
  // tinted cool after dusk — the cheapest way to make night actually feel like night.
  useFrame(() => {
    const { night, storm } = sky.current;
    material.color.copy(DAY_GROUND).lerp(NIGHT_GROUND, night * 0.85);
    if (storm > 0.002) {
      // Wet earth darkens and takes a low, broad sheen.
      material.color.lerp(WET_GROUND, storm * 0.55);
      material.roughness = 0.94 - storm * 0.34;
      material.metalness = storm * 0.12;
    } else {
      material.roughness = 0.94;
      material.metalness = 0;
    }
  });

  if (!geometry) return null;

  return <mesh geometry={geometry} material={material} receiveShadow />;
}
