"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { occupancyAt, isBuildable, type Draft } from "../city/engine";
import { tileToWorld, worldToTile, isWater } from "../city/grid";
import { MAP_SIZE } from "../constants";
import { TOOL_COSTS, useCityStore } from "../store";
import type { ToolId } from "../types";
import { useClonedModel } from "./models";
import { asset } from "../assets";

const ZONE_COLORS: Record<string, string> = {
  residential: "#4ade80",
  commercial: "#60a5fa",
  industrial: "#fbbf24",
};
const SERVICE_GHOST: Record<string, string> = {
  power: "industrial-factory-01",
  fire: "civic-hospital-01",
};

const PAINT_TOOLS: ToolId[] = ["road", "residential", "commercial", "industrial", "bulldoze"];

/**
 * Ground-plane raycasting, placement drag-painting, click selection, and the
 * placement ghost preview.
 */
export function PlacementController() {
  const activeTool = useCityStore((s) => s.activeTool);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const dragging = useRef(false);
  const lastTile = useRef<string | null>(null);
  const downAt = useRef<[number, number] | null>(null);

  const placeAt = useCityStore((s) => s.placeAt);
  const select = useCityStore((s) => s.select);

  const tryPlace = useCallback(
    (x: number, y: number) => {
      const k = `${x},${y}`;
      if (lastTile.current === k) return;
      lastTile.current = k;
      placeAt(x, y);
    },
    [placeAt],
  );

  const onMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const [tx, ty] = worldToTile(e.point.x, e.point.z);
      if (tx < 0 || ty < 0 || tx >= MAP_SIZE || ty >= MAP_SIZE) {
        setHover(null);
        return;
      }
      setHover((h) => (h && h[0] === tx && h[1] === ty ? h : [tx, ty]));
      if (dragging.current && PAINT_TOOLS.includes(activeTool)) {
        tryPlace(tx, ty);
      }
    },
    [activeTool, tryPlace],
  );

  const onDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (e.button !== 0) return;
      const [tx, ty] = worldToTile(e.point.x, e.point.z);
      if (tx < 0 || ty < 0 || tx >= MAP_SIZE || ty >= MAP_SIZE) return;
      if (activeTool === "select") {
        downAt.current = [e.clientX, e.clientY];
        return;
      }
      lastTile.current = null;
      tryPlace(tx, ty);
      if (PAINT_TOOLS.includes(activeTool)) {
        dragging.current = true;
        (e.target as Element).setPointerCapture?.(e.pointerId);
      }
    },
    [activeTool, tryPlace],
  );

  const onUp = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      dragging.current = false;
      lastTile.current = null;
      if (activeTool !== "select" || !downAt.current) return;
      const [cx, cy] = downAt.current;
      downAt.current = null;
      if (Math.hypot(e.clientX - cx, e.clientY - cy) > 6) return;
      const [tx, ty] = worldToTile(e.point.x, e.point.z);
      if (tx < 0 || ty < 0 || tx >= MAP_SIZE || ty >= MAP_SIZE) {
        select(null);
        return;
      }
      const s = useCityStore.getState();
      const d = {
        seed: s.seed,
        roads: s.roads,
        zones: s.zones,
        buildings: s.buildings,
      } as unknown as Draft;
      const occ = occupancyAt(d, tx, ty);
      if (!occ) select(null);
      else select({ type: occ.type, id: occ.id });
    },
    [activeTool, select],
  );

  // cancel hover when tool changes (derived-state adjustment during render)
  const [prevTool, setPrevTool] = useState(activeTool);
  if (prevTool !== activeTool) {
    setPrevTool(activeTool);
    setHover(null);
  }

  return (
    <group>
      {/* interaction surface */}
      <mesh
        position={[0, 0.015, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={onMove}
        onPointerDown={onDown}
        onPointerUp={onUp}
        onPointerLeave={() => setHover(null)}
        visible={false}
      >
        <planeGeometry args={[MAP_SIZE, MAP_SIZE]} />
        <meshBasicMaterial />
      </mesh>
      {hover && activeTool !== "select" && <Ghost tool={activeTool} tile={hover} />}
      {hover && activeTool === "select" && <SelectHover tile={hover} />}
    </group>
  );
}

function SelectHover({ tile }: { tile: [number, number] }) {
  const [wx, wz] = tileToWorld(tile[0], tile[1]);
  return (
    <mesh position={[wx, 0.03, wz]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[0.98, 0.98]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.08} depthWrite={false} />
    </mesh>
  );
}

function Ghost({ tool, tile }: { tool: ToolId; tile: [number, number] }) {
  const funds = useCityStore((s) => s.funds);
  const pad = useRef<THREE.Mesh>(null);
  const padMat = useRef<THREE.MeshBasicMaterial>(null);

  const info = useMemo(() => {
    const s = useCityStore.getState();
    const [x, y] = tile;
    const cost = TOOL_COSTS[tool as Exclude<ToolId, "select">] ?? 0;
    const d = {
      seed: s.seed,
      roads: s.roads,
      zones: s.zones,
      buildings: s.buildings,
    } as unknown as Draft;

    if (tool === "bulldoze") {
      const occ = occupancyAt(d, x, y);
      if (!occ) return { valid: false, reason: "Nothing to clear", cost };
      if (funds < cost) return { valid: false, reason: "Insufficient funds", cost };
      return { valid: true, reason: null, cost };
    }
    if (isWater(s.seed, x, y)) return { valid: false, reason: "Cannot build on water", cost };
    if (!isBuildable(d, x, y)) return { valid: false, reason: "Tile occupied", cost };
    if (funds < cost) return { valid: false, reason: "Insufficient funds", cost };
    return { valid: true, reason: null, cost };
  }, [tool, tile, funds]);

  useFrame(({ clock }) => {
    if (padMat.current) {
      padMat.current.opacity = 0.38 + Math.sin(clock.elapsedTime * 5) * 0.08;
    }
  });

  const [wx, wz] = tileToWorld(tile[0], tile[1]);
  const baseColor =
    tool === "bulldoze"
      ? "#f87171"
      : (ZONE_COLORS[tool] ?? (tool === "road" ? "#cbd5e1" : "#fde047"));
  const color = info.valid ? baseColor : "#f87171";

  return (
    <group position={[wx, 0, wz]}>
      <mesh ref={pad} position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.94, 0.94]} />
        <meshBasicMaterial
          ref={padMat}
          color={color}
          transparent
          opacity={0.4}
          depthWrite={false}
        />
      </mesh>
      {(tool === "power" || tool === "fire") && (
        <GhostModel assetId={SERVICE_GHOST[tool]} valid={info.valid} />
      )}
      {tool === "road" && info.valid && <GhostModel assetId="road-straight" valid />}
      <Html position={[0, 0.85, 0]} center zIndexRange={[20, 0]}>
        <div className={`ghost-label ${info.valid ? "" : "invalid"}`}>
          {info.reason ?? `-$${info.cost}`}
        </div>
      </Html>
    </group>
  );
}

function GhostModel({ assetId, valid }: { assetId: string; valid: boolean }) {
  const model = useClonedModel(assetId, { cloneMaterials: true, shadows: false });
  const def = asset(assetId);
  useMemo(() => {
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.transparent = true;
        mat.opacity = 0.55;
        mat.depthWrite = false;
        mat.color.set(valid ? "#ffffff" : "#ff8888");
      }
    });
  }, [model, valid]);
  return <primitive object={model} scale={[def.scale, def.scale, def.scale]} />;
}
