"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import {
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
} from "three";
import { COSTS, GRID, type StructureKind } from "../config/balance";
import { PLACEMENT_COLORS, ZONE_COLORS } from "../config/theme";
import { TOOL_BY_ID } from "../config/tools";
import { useGame } from "../state/store";
import { canBulldoze, canPlace, roadRun } from "../sim/placement";
import { tileKey } from "../sim/roadGraph";

export type HoverInfo = {
  x: number;
  z: number;
  valid: boolean;
  reason: string | null;
  cost: number;
  tiles: number;
};

/** Published imperatively so mouse movement never re-renders the city. */
export const hoverStore = {
  current: null as HoverInfo | null,
  listeners: new Set<(h: HoverInfo | null) => void>(),
  set(next: HoverInfo | null) {
    const prev = this.current;
    const same =
      prev === next ||
      (prev &&
        next &&
        prev.x === next.x &&
        prev.z === next.z &&
        prev.valid === next.valid &&
        prev.tiles === next.tiles &&
        prev.reason === next.reason);
    this.current = next;
    if (!same) this.listeners.forEach((l) => l(next));
  },
  subscribe(l: (h: HoverInfo | null) => void): () => void {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  },
};

const MAX_PREVIEW = 40;

export function Placement() {
  const tool = useGame((s) => s.tool);
  const gl = useThree((s) => s.gl);

  const groupRef = useRef<Group>(null);
  const cursorRef = useRef<Mesh>(null);
  const dragStart = useRef<{ x: number; z: number } | null>(null);
  const pressOrigin = useRef<{
    x: number;
    y: number;
    tile: { x: number; z: number };
  } | null>(null);
  const dragging = useRef(false);
  const lastTile = useRef<{ x: number; z: number } | null>(null);
  const runTiles = useRef<Array<{ x: number; z: number }>>([]);

  const def = TOOL_BY_ID[tool];
  const kind = def.kind;
  const [fw, fd] = def.footprint;

  const geometry = useMemo(() => new PlaneGeometry(1, 1), []);
  const ringGeometry = useMemo(() => new RingGeometry(0.36, 0.46, 32), []);

  const validMat = useMemo(
    () =>
      new MeshBasicMaterial({
        color: new Color(PLACEMENT_COLORS.valid).convertSRGBToLinear(),
        transparent: true,
        opacity: 0.42,
        side: DoubleSide,
        depthWrite: false,
      }),
    [],
  );
  const invalidMat = useMemo(
    () =>
      new MeshBasicMaterial({
        color: new Color(PLACEMENT_COLORS.invalid).convertSRGBToLinear(),
        transparent: true,
        opacity: 0.42,
        side: DoubleSide,
        depthWrite: false,
      }),
    [],
  );
  const ghostMat = useMemo(
    () =>
      new MeshStandardMaterial({
        color: new Color(ZONE_COLORS[kind ?? "road"] ?? "#ffffff").convertSRGBToLinear(),
        transparent: true,
        opacity: 0.34,
        roughness: 0.7,
        depthWrite: false,
      }),
    [kind],
  );

  // Pool of preview quads reused across drags — never allocated per frame.
  const previewRefs = useRef<Mesh[]>([]);

  useEffect(() => {
    hoverStore.set(null);
    dragStart.current = null;
    dragging.current = false;
    runTiles.current = [];
  }, [tool]);

  useEffect(() => {
    const el = gl.domElement;
    const stop = (event?: PointerEvent) => {
      const press = pressOrigin.current;
      pressOrigin.current = null;
      if (press && event) {
        const moved = Math.hypot(
          event.clientX - press.x,
          event.clientY - press.y,
        );
        if (moved < 5) {
          const state = useGame.getState();
          const key = tileKey(press.tile.x, press.tile.z);
          const buildingId = state.occupancy.get(key);
          if (buildingId) {
            state.setSelection({ type: "building", id: buildingId });
          } else {
            const road = state.roads.get(key);
            state.setSelection(road ? { type: "road", id: road.id } : null);
          }
        }
      }

      if (!dragging.current) return;
      dragging.current = false;
      const start = dragStart.current;
      const end = lastTile.current;
      dragStart.current = null;
      if (tool === "road" && start && end) {
        useGame.getState().placeRoadRun(start, end);
      }
      runTiles.current = [];
    };
    const clearHover = () => hoverStore.set(null);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    el.addEventListener("pointerleave", clearHover);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      el.removeEventListener("pointerleave", clearHover);
    };
  }, [gl, tool]);

  const evaluate = (x: number, z: number) => {
    const state = useGame.getState();
    const snap = state.snapshot();

    if (tool === "select") {
      hoverStore.set({ x, z, valid: true, reason: null, cost: 0, tiles: 1 });
      runTiles.current = [{ x, z }];
      return;
    }

    if (tool === "bulldoze") {
      const check = canBulldoze(snap, x, z);
      hoverStore.set({
        x,
        z,
        valid: check.ok,
        reason: check.reason,
        cost: 0,
        tiles: 1,
      });
      runTiles.current = [{ x, z }];
      return;
    }

    if (!kind) return;

    if (tool === "road" && dragging.current && dragStart.current) {
      const tiles = roadRun(dragStart.current, { x, z }).slice(0, MAX_PREVIEW);
      const buildable = tiles.filter((t) => canPlace(snap, "road", t.x, t.z).ok);
      runTiles.current = tiles;
      hoverStore.set({
        x,
        z,
        valid: buildable.length > 0,
        reason:
          buildable.length > 0
            ? null
            : (canPlace(snap, "road", x, z).reason ?? "Cannot build here"),
        cost: buildable.length * COSTS.road,
        tiles: buildable.length,
      });
      return;
    }

    const check = canPlace(snap, kind as StructureKind, x, z, fw, fd);
    runTiles.current = [{ x, z }];
    hoverStore.set({
      x,
      z,
      valid: check.ok,
      reason: check.reason,
      cost: check.cost,
      tiles: 1,
    });
  };

  const tileFromEvent = (e: ThreeEvent<PointerEvent>) => {
    const p = e.point;
    // Multi-tile footprints anchor from their top-left tile so the ghost is centred.
    const x = Math.round(p.x + GRID.half - (fw - 1) / 2);
    const z = Math.round(p.z + GRID.half - (fd - 1) / 2);
    return { x, z };
  };

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const { x, z } = tileFromEvent(e);
    if (lastTile.current && lastTile.current.x === x && lastTile.current.z === z) {
      if (!dragging.current) return;
    }
    lastTile.current = { x, z };
    evaluate(x, z);

    // Painting: dragging with a zone tool keeps placing along the way.
    if (dragging.current && tool !== "road" && tool !== "select") {
      commitAt(x, z);
    }
  };

  const commitAt = (x: number, z: number) => {
    const state = useGame.getState();
    if (tool === "bulldoze") {
      state.bulldoze(x, z);
      return;
    }
    if (kind && kind !== "road") {
      state.place(kind as StructureKind, x, z);
    }
  };

  const onDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    const { x, z } = tileFromEvent(e);
    lastTile.current = { x, z };

    if (tool === "select") {
      // Defer to pointerup: a left-drag pans the camera and must not re-select.
      pressOrigin.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, tile: { x, z } };
      return;
    }

    dragging.current = true;
    if (tool === "road") {
      dragStart.current = { x, z };
      evaluate(x, z);
      return;
    }
    commitAt(x, z);
    evaluate(x, z);
  };

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;
    const hover = hoverStore.current;
    const visible = hover !== null && tool !== "select";
    group.visible = visible;
    if (!visible || !hover) return;

    const mat = hover.valid ? validMat : invalidMat;
    const tiles = runTiles.current;
    for (let i = 0; i < previewRefs.current.length; i++) {
      const mesh = previewRefs.current[i];
      if (!mesh) continue;
      if (i < tiles.length) {
        mesh.visible = true;
        mesh.position.set(
          tiles[i].x - GRID.half + (fw - 1) / 2,
          0.045,
          tiles[i].z - GRID.half + (fd - 1) / 2,
        );
        mesh.scale.set(fw * 0.94, fd * 0.94, 1);
        mesh.material = mat;
      } else {
        mesh.visible = false;
      }
    }

    const cursor = cursorRef.current;
    if (cursor) {
      cursor.visible = tool !== "road" || !dragging.current;
      cursor.position.set(
        hover.x - GRID.half + (fw - 1) / 2,
        0.055,
        hover.z - GRID.half + (fd - 1) / 2,
      );
      cursor.material = mat;
      const pulse = 1 + Math.sin(performance.now() * 0.006) * 0.035;
      cursor.scale.setScalar(Math.max(fw, fd) * pulse);
    }
  });

  return (
    <group>
      {/* Invisible ground plane: the single raycast target for all interaction. */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.001, 0]}
        onPointerMove={onMove}
        onPointerDown={onDown}
        visible={false}
      >
        <planeGeometry args={[GRID.size, GRID.size]} />
        <meshBasicMaterial />
      </mesh>

      <group ref={groupRef}>
        {Array.from({ length: MAX_PREVIEW }, (_, i) => (
          <mesh
            key={i}
            ref={(m) => {
              if (m) previewRefs.current[i] = m;
            }}
            geometry={geometry}
            material={validMat}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
          />
        ))}
        <mesh
          ref={cursorRef}
          geometry={ringGeometry}
          material={validMat}
          rotation={[-Math.PI / 2, 0, 0]}
        />
        <GhostPreview material={ghostMat} />
      </group>
    </group>
  );
}

/** A translucent block standing in for the structure about to be built. */
function GhostPreview({ material }: { material: MeshStandardMaterial }) {
  const ref = useRef<Mesh>(null);
  const tool = useGame((s) => s.tool);
  const def = TOOL_BY_ID[tool];

  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const hover = hoverStore.current;
    if (!hover || !def.kind || def.kind === "road" || tool === "bulldoze") {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    const [w, d] = def.footprint;
    const height = def.kind === "power" ? 1.4 : def.kind === "park" ? 0.24 : 0.85;
    mesh.position.set(
      hover.x - GRID.half + (w - 1) / 2,
      height / 2 + 0.05,
      hover.z - GRID.half + (d - 1) / 2,
    );
    mesh.scale.set(w * 0.62, height, d * 0.62);
    material.opacity = hover.valid ? 0.34 : 0.16;
  });

  return (
    <mesh ref={ref} material={material}>
      <boxGeometry args={[1, 1, 1]} />
    </mesh>
  );
}
