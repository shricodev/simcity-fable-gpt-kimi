"use client";

import type { ThreeEvent } from "@react-three/fiber";
import { useRef } from "react";
import { GRID, TILE } from "@/config/constants";
import { idx, inBounds, tileCenter, worldToTile } from "@/lib/grid";
import { addFloat } from "@/components/scene/FloatingTexts";
import {
  commitBulldoze,
  commitPlacement,
  commitRoadPath,
  validatePlacement,
} from "@/systems/placement";
import { useCursorStore } from "@/store/cursorStore";
import { useGameStore } from "@/store/gameStore";
import { Tool } from "@/types/game";

/** L-shaped path between two tiles: x-leg then z-leg. */
function lPath(x0: number, z0: number, x1: number, z1: number): number[] {
  const out: number[] = [];
  const sx = Math.sign(x1 - x0) || 1;
  for (let x = x0; x !== x1 + sx; x += sx) out.push(idx(x, z0));
  const sz = Math.sign(z1 - z0) || 1;
  for (let z = z0 + sz; sz > 0 ? z <= z1 : z >= z1; z += sz) out.push(idx(x1, z));
  return out;
}

export default function PlacementController() {
  const dragStart = useRef<[number, number] | null>(null);

  const handleMove = (e: ThreeEvent<PointerEvent>) => {
    const [x, z] = worldToTile(e.point.x, e.point.z);
    const cursor = useCursorStore.getState();
    const tool = useGameStore.getState().tool;

    if (!inBounds(x, z)) {
      if (cursor.visible) cursor.set({ visible: false });
      return;
    }

    if (tool === Tool.Select) {
      if (cursor.visible) cursor.set({ visible: false });
      return;
    }

    let dragPath: number[] = cursor.dragPath;
    if (tool === Tool.Road && dragStart.current) {
      const [sx, sz] = dragStart.current;
      dragPath = lPath(sx, sz, x, z);
    }

    const v = validatePlacement(tool, x, z);
    if (
      cursor.hoverX !== x ||
      cursor.hoverZ !== z ||
      !cursor.visible ||
      cursor.valid !== v.ok ||
      dragPath !== cursor.dragPath
    ) {
      cursor.set({ hoverX: x, hoverZ: z, visible: true, valid: v.ok, reason: v.reason, dragPath });
    }
  };

  const handleDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    const s = useGameStore.getState();
    const [x, z] = worldToTile(e.point.x, e.point.z);
    if (!inBounds(x, z)) return;

    if (s.tool === Tool.Road) {
      dragStart.current = [x, z];
      useCursorStore.getState().set({ dragging: true, dragPath: [idx(x, z)] });
    }
  };

  const handleUp = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    const s = useGameStore.getState();
    const [x, z] = worldToTile(e.point.x, e.point.z);
    const [wx, wz] = inBounds(x, z) ? tileCenter(x, z) : [0, 0];

    if (s.tool === Tool.Road) {
      const start = dragStart.current;
      dragStart.current = null;
      const cursor = useCursorStore.getState();
      const path = cursor.dragPath.length ? cursor.dragPath : start ? [idx(start[0], start[1])] : [];
      cursor.set({ dragging: false, dragPath: [] });
      if (path.length) {
        const spent = commitRoadPath(path.map((i) => ({ x: i % GRID, z: Math.floor(i / GRID) })));
        if (spent > 0) addFloat(wx, wz, `-$${spent.toLocaleString()}`, "#ffd27d");
        else {
          const v = validatePlacement(Tool.Road, x, z);
          if (v.reason) addFloat(wx, wz, v.reason, "#ff8a7a");
        }
      }
      return;
    }

    if (!inBounds(x, z)) return;

    if (s.tool === Tool.Select) {
      const t = s.tiles[idx(x, z)];
      if (t.buildingId) s.select(t.buildingId);
      else if (t.kind === "road") s.select(null, idx(x, z));
      else s.select(null, null);
      return;
    }

    if (s.tool === Tool.Bulldoze) {
      const fee = commitBulldoze(x, z);
      if (fee > 0) addFloat(wx, wz, `-$${fee}`, "#ff9d8a");
      return;
    }

    const v = validatePlacement(s.tool, x, z);
    if (!v.ok) {
      addFloat(wx, wz, v.reason, "#ff8a7a");
      return;
    }
    const spent = commitPlacement(s.tool, x, z);
    if (spent > 0) addFloat(wx, wz, `-$${spent.toLocaleString()}`, "#ffd27d");
  };

  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0, 0]}
      onPointerMove={handleMove}
      onPointerDown={handleDown}
      onPointerUp={handleUp}
      onPointerLeave={() => {
        useCursorStore.getState().set({ visible: false, dragging: false, dragPath: [] });
        dragStart.current = null;
      }}
    >
      <planeGeometry args={[GRID * TILE + 8, GRID * TILE + 8]} />
      <meshBasicMaterial visible={false} />
    </mesh>
  );
}
