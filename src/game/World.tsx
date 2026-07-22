"use client";

import { Clone, Edges, Html, OrbitControls, OrthographicCamera, useGLTF } from "@react-three/drei";
import { Canvas, type ThreeElements, type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { CITY_ASSETS, VEHICLE_ASSETS } from "./assets";
import { TOOL_COSTS, TOOL_FOOTPRINTS } from "./config";
import { hash } from "./generator";
import { findRoute, roadVisual } from "./roads";
import { useCityStore } from "./store";
import { MAP_SIZE, toWorld, type BuildingEntity, type GridPosition, type ZoneEntity } from "./types";

type AssetModelProps = { assetId: string; castShadows?: boolean } & Omit<ThreeElements["group"], "ref" | "id">;

function LoadedAssetModel({ assetId, castShadows = true, ...props }: AssetModelProps) {
  const definition = CITY_ASSETS[assetId];
  const gltf = useGLTF(definition.path);
  return (
    <group {...props} scale={definition.scale ?? 1}>
      <group rotation-y={definition.rotationY ?? 0}><Clone object={gltf.scene} castShadow={castShadows} receiveShadow={castShadows} /></group>
    </group>
  );
}

function AssetModel(props: AssetModelProps) {
  return (
    <Suspense fallback={
      <mesh position={props.position} rotation={props.rotation} scale={props.scale}>
        <boxGeometry args={[0.34, 0.18, 0.34]} />
        <meshStandardMaterial color="#8b9a87" roughness={1} />
      </mesh>
    }>
      <LoadedAssetModel {...props} />
    </Suspense>
  );
}

function SelectionMark({ width = 1, depth = 1, color = "#d5f3ff" }: { width?: number; depth?: number; color?: string }) {
  return (
    <mesh position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[Math.max(width, depth) * 0.52, Math.max(width, depth) * 0.59, 48]} />
      <meshBasicMaterial color={color} transparent opacity={0.75} depthWrite={false} />
    </mesh>
  );
}

function RoadTile({ road }: { road: ReturnType<typeof useCityStore.getState>["roads"][string] }) {
  const selected = useCityStore((state) => state.selection?.kind === "road" && state.selection.id === road.id);
  const setSelection = useCityStore((state) => state.setSelection);
  const activeTool = useCityStore((state) => state.activeTool);
  const visual = roadVisual(road.connections);
  const [wx, , wz] = toWorld(road.x, road.z);
  return (
    <group
      position={[wx, 0.026, wz]}
      onPointerDown={(event) => {
        if (activeTool !== "select") return;
        event.stopPropagation();
        setSelection({ kind: "road", id: road.id });
      }}
    >
      <AssetModel assetId={visual.assetId} castShadows={false} rotation={[0, visual.rotation, 0]} />
      {selected && <SelectionMark color="#9ce4ff" />}
    </group>
  );
}

function ParkModel({ night }: { night: number }) {
  const positions = [[-0.55, -0.48], [0.52, -0.52], [-0.48, 0.5], [0.55, 0.47]];
  return (
    <group>
      <mesh position={[0, 0.015, 0]} receiveShadow>
        <boxGeometry args={[1.86, 0.05, 1.86]} />
        <meshStandardMaterial color="#7fa867" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.05, 0]} receiveShadow>
        <boxGeometry args={[0.25, 0.035, 1.82]} />
        <meshStandardMaterial color="#d8c9aa" roughness={1} />
      </mesh>
      <mesh position={[0, 0.052, 0]} receiveShadow>
        <boxGeometry args={[1.82, 0.035, 0.25]} />
        <meshStandardMaterial color="#d8c9aa" roughness={1} />
      </mesh>
      {positions.map(([x, z], index) => <AssetModel key={index} assetId={index % 2 ? "tree-small-01" : "tree-large-01"} position={[x, 0.06, z]} scale={0.92} />)}
      <AssetModel assetId="planter-01" position={[-0.22, 0.07, -0.26]} rotation={[0, Math.PI / 2, 0]} />
      <AssetModel assetId="planter-01" position={[0.22, 0.07, 0.26]} rotation={[0, Math.PI / 2, 0]} />
      {[[-0.72, 0], [0.72, 0]].map(([x, z], index) => (
        <group key={index} position={[x, 0.06, z]}>
          <AssetModel assetId="streetlight-square-01" castShadows={false} rotation={[0, index ? -Math.PI / 2 : Math.PI / 2, 0]} />
          <mesh position={[0, 0.56, 0]}>
            <sphereGeometry args={[0.045, 8, 8]} />
            <meshBasicMaterial color="#ffd98a" transparent opacity={0.25 + night * 0.75} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function PowerModel() {
  return (
    <group>
      <mesh position={[0, 0.025, 0]} receiveShadow>
        <boxGeometry args={[1.82, 0.06, 1.82]} />
        <meshStandardMaterial color="#a9a79b" roughness={0.95} />
      </mesh>
      <AssetModel assetId="industrial-utility-01" position={[-0.35, 0.06, -0.1]} scale={0.95} />
      <AssetModel assetId="industrial-factory-01" position={[0.35, 0.06, 0.18]} scale={0.82} />
      {[-0.82, 0.82].map((x) => <AssetModel key={x} assetId="fence-01" position={[x, 0.07, 0.58]} rotation={[0, Math.PI / 2, 0]} scale={1.65} />)}
      <Smoke position={[-0.35, 2.1, -0.1]} />
    </group>
  );
}

function Smoke({ position }: { position: [number, number, number] }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!group.current) return;
    group.current.children.forEach((child, index) => {
      const phase = (clock.elapsedTime * 0.18 + index / 4) % 1;
      child.position.y = phase * 0.9;
      child.position.x = phase * 0.18;
      child.scale.setScalar(0.35 + phase * 0.7);
      const material = (child as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
      if (material) material.opacity = (1 - phase) * 0.22;
    });
  });
  return (
    <group ref={group} position={position}>
      {[0, 1, 2, 3].map((index) => (
        <mesh key={index} position={[0, index * 0.2, 0]}>
          <sphereGeometry args={[0.16, 8, 8]} />
          <meshBasicMaterial color="#c8d1cf" transparent opacity={0.18} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

function Building({ building, night }: { building: BuildingEntity; night: number }) {
  const group = useRef<THREE.Group>(null);
  const selected = useCityStore((state) => state.selection?.kind === "building" && state.selection.id === building.id);
  const setSelection = useCityStore((state) => state.setSelection);
  const activeTool = useCityStore((state) => state.activeTool);
  const [wx, , wz] = toWorld(building.x + (building.footprint[0] - 1) / 2, building.z + (building.footprint[1] - 1) / 2);
  const rise = useRef(0);
  useFrame((_, delta) => {
    if (!group.current) return;
    rise.current += delta;
    const progress = Math.min(1, rise.current / 0.62);
    const eased = 1 - Math.pow(1 - progress, 3);
    group.current.position.y = -0.55 + eased * 0.55;
    group.current.scale.y = 0.55 + eased * 0.45;
  });
  const tint = building.kind === "residential" ? "#78b87b" : building.kind === "commercial" ? "#5da8d9" : building.kind === "industrial" ? "#d7a44f" : "#d8c89f";
  return (
    <group
      ref={group}
      position={[wx, 0, wz]}
      onPointerDown={(event: ThreeEvent<PointerEvent>) => {
        if (activeTool !== "select") return;
        event.stopPropagation();
        setSelection({ kind: "building", id: building.id });
      }}
    >
      <mesh position={[0, 0.018, 0]} receiveShadow>
        <boxGeometry args={[building.footprint[0] * 0.9, 0.045, building.footprint[1] * 0.9]} />
        <meshStandardMaterial color={building.powered ? tint : "#676b67"} roughness={0.95} />
      </mesh>
      {building.kind === "park" ? <ParkModel night={night} /> : building.kind === "power" ? <PowerModel /> : (
        <AssetModel assetId={building.assetId} position={[0, 0.05, 0]} rotation={[0, building.rotation, 0]} />
      )}
      {(building.kind === "residential" || building.kind === "commercial" || building.kind === "cityHall" || building.kind === "fire") && building.powered && (
        <group position={[0, building.kind === "cityHall" ? 1.15 : 0.55, 0.48]}>
          {[-0.22, 0.22].map((x) => (
            <mesh key={x} position={[x, 0, 0]}>
              <planeGeometry args={[0.12, 0.1]} />
              <meshBasicMaterial color="#ffd58a" transparent opacity={night * 0.82} toneMapped={false} />
            </mesh>
          ))}
        </group>
      )}
      {!building.powered && building.kind !== "park" && (
        <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.27, 0.34, 24]} />
          <meshBasicMaterial color="#e06d5d" transparent opacity={0.72} depthWrite={false} />
        </mesh>
      )}
      {selected && <SelectionMark width={building.footprint[0]} depth={building.footprint[1]} color={tint} />}
      {selected && (building.kind === "park" || building.kind === "fire") && (
        <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[4.65, 4.75, 64]} />
          <meshBasicMaterial color={building.kind === "park" ? "#74c985" : "#ef806e"} transparent opacity={0.24} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

function Zone({ zone }: { zone: ZoneEntity }) {
  const selected = useCityStore((state) => state.selection?.kind === "zone" && state.selection.id === zone.id);
  const setSelection = useCityStore((state) => state.setSelection);
  const activeTool = useCityStore((state) => state.activeTool);
  const [wx, , wz] = toWorld(zone.x, zone.z);
  const color = zone.category === "residential" ? "#5bbf72" : zone.category === "commercial" ? "#4b9ed3" : "#daa23d";
  return (
    <group position={[wx, 0.045, wz]} onPointerDown={(event) => {
      if (activeTool !== "select") return;
      event.stopPropagation();
      setSelection({ kind: "zone", id: zone.id });
    }}>
      <mesh receiveShadow>
        <boxGeometry args={[0.84, 0.07, 0.84]} />
        <meshStandardMaterial color={color} transparent opacity={0.62} roughness={1} />
        <Edges color="#ecf6ee" threshold={15} />
      </mesh>
      <mesh position={[0, 0.055, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.7 * Math.min(1, zone.progress), 0.08]} />
        <meshBasicMaterial color="#f5e5ad" />
      </mesh>
      {selected && <SelectionMark color={color} />}
    </group>
  );
}

function TerrainAndWater({ night }: { night: number }) {
  const water = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (water.current) water.current.position.y = -0.13 + Math.sin(clock.elapsedTime * 0.55) * 0.018;
  });
  return (
    <group>
      <mesh position={[0, -0.08, -2]} receiveShadow>
        <boxGeometry args={[24.6, 0.18, 20.3]} />
        <meshStandardMaterial color={night > 0.5 ? "#425548" : "#729765"} roughness={0.98} />
      </mesh>
      <gridHelper args={[24, 24, "#94b383", "#718a68"]} position={[0, 0.015, 0]} material-opacity={0.17} material-transparent />
      <mesh ref={water} position={[0, -0.13, 10]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[34, 8, 1, 1]} />
        <meshStandardMaterial color={night > 0.5 ? "#17415a" : "#3f8da0"} metalness={0.22} roughness={0.28} transparent opacity={0.93} />
      </mesh>
      <mesh position={[0, 0.02, 7.9]} receiveShadow>
        <boxGeometry args={[24.4, 0.32, 0.22]} />
        <meshStandardMaterial color="#a8a18d" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.04, 8.28]} receiveShadow>
        <boxGeometry args={[24, 0.08, 0.52]} />
        <meshStandardMaterial color="#d1c6a9" roughness={0.95} />
      </mesh>
    </group>
  );
}

const decorativeTrees: [number, number, number][] = [
  [-10.4, -10.3, 0.9], [-8.6, -7.8, 0.8], [-6.4, -10.2, 0.92], [-2.4, -10.2, 0.85], [2.4, -10.1, 0.9], [6.4, -10.1, 0.86],
  [-9.5, 6.3, 0.82], [-7.1, 6.4, 0.92], [-4.1, 6.4, 0.8], [-1.1, 6.38, 0.92], [2.1, 6.4, 0.8], [5.1, 6.4, 0.9], [8.2, 6.4, 0.84], [10.3, 6.4, 0.92],
];

function Decorations({ night }: { night: number }) {
  const lampPositions = [-10, -7.5, -5, -2.5, 0, 2.5, 5, 7.5, 10];
  return (
    <group>
      {decorativeTrees.map(([x, z, scale], index) => <AssetModel key={`tree-${index}`} assetId={index % 3 ? "tree-small-01" : "tree-large-01"} position={[x, 0.03, z]} scale={scale} rotation={[0, index * 1.9, 0]} />)}
      {lampPositions.map((x, index) => (
        <group key={x} position={[x, 0.1, 7.93]}>
          <AssetModel assetId="streetlight-curved-01" castShadows={false} rotation={[0, index % 2 ? Math.PI : 0, 0]} />
          <mesh position={[0, 0.63, 0.13]}>
            <sphereGeometry args={[0.055, 8, 8]} />
            <meshBasicMaterial color="#ffd58b" transparent opacity={0.25 + night * 0.75} toneMapped={false} />
          </mesh>
        </group>
      ))}
      {[-6.3, -0.6, 5.9].map((x) => <AssetModel key={x} assetId="planter-01" position={[x, 0.1, 8.26]} rotation={[0, Math.PI / 2, 0]} scale={1.2} />)}
    </group>
  );
}

function InteractionPlane() {
  const activeTool = useCityStore((state) => state.activeTool);
  const hovered = useCityStore((state) => state.hoveredTile);
  const setHovered = useCityStore((state) => state.setHoveredTile);
  const applyTool = useCityStore((state) => state.useToolAt);
  const validate = useCityStore((state) => state.validatePlacement);
  const dragging = useRef(false);
  const lastTile = useRef("");
  const tileFromEvent = (event: ThreeEvent<PointerEvent>) => ({ x: Math.floor(event.point.x + MAP_SIZE / 2), z: Math.floor(event.point.z + MAP_SIZE / 2) });
  const run = (position: GridPosition) => {
    const key = `${position.x}:${position.z}`;
    if (key === lastTile.current) return;
    lastTile.current = key;
    applyTool(position.x, position.z);
  };
  const footprint = TOOL_FOOTPRINTS[activeTool] ?? [1, 1];
  const result = hovered ? validate(hovered.x, hovered.z) : null;
  const [px, , pz] = hovered ? toWorld(hovered.x + (footprint[0] - 1) / 2, hovered.z + (footprint[1] - 1) / 2) : [0, 0, 0];
  return (
    <group>
      <mesh
        position={[0, 0.09, -2]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={(event) => {
          const position = tileFromEvent(event);
          setHovered(position);
          if (dragging.current && activeTool === "road") run(position);
        }}
        onPointerLeave={() => { dragging.current = false; lastTile.current = ""; setHovered(null); }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.stopPropagation();
          const position = tileFromEvent(event);
          run(position);
          dragging.current = activeTool === "road";
        }}
        onPointerUp={() => { dragging.current = false; lastTile.current = ""; }}
      >
        <planeGeometry args={[24, 20]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {hovered && activeTool !== "select" && (
        <group position={[px, 0.12, pz]}>
          <mesh>
            <boxGeometry args={[footprint[0] * 0.92, 0.08, footprint[1] * 0.92]} />
            <meshBasicMaterial color={result?.valid ? "#8ed5b0" : "#e88470"} transparent opacity={0.48} depthWrite={false} />
            <Edges color={result?.valid ? "#d6f8e4" : "#ffd6ce"} />
          </mesh>
          <Html center position={[0, 0.5, 0]} className={`placement-label ${result?.valid ? "valid" : "invalid"}`}>
            {result?.valid ? `$${(TOOL_COSTS[activeTool] ?? 0).toLocaleString()}` : result?.reason}
          </Html>
        </group>
      )}
    </group>
  );
}

function FeedbackLayer() {
  const feedback = useCityStore((state) => state.feedback);
  return <>{feedback.map((item) => {
    const [x, , z] = toWorld(item.x, item.z);
    return <Html key={item.id} center position={[x, 1, z]} className={`floating-feedback ${item.tone}`}>{item.text}</Html>;
  })}</>;
}

function Traffic() {
  const roads = useCityStore((state) => state.roads);
  const population = useCityStore((state) => state.population);
  const vehicles = useMemo(() => {
    const roadList = Object.values(roads);
    const count = Math.min(28, Math.max(15, Math.round(15 + population / 35)));
    const result = Array.from({ length: Math.min(count, roadList.length) }, (_, index) => {
      const start = roadList[hash(71, index, roadList.length) % roadList.length];
      let end = roadList[hash(197, index, roadList.length, 3) % roadList.length];
      let route = findRoute(roads, start, end);
      if (route.length < 4) {
        end = roadList[(roadList.indexOf(start) + Math.floor(roadList.length / 2)) % roadList.length];
        route = findRoute(roads, start, end);
      }
      return { id: index, route, progress: (index * 1.7) % Math.max(1, route.length - 1), asset: VEHICLE_ASSETS[index % VEHICLE_ASSETS.length], offset: index % 2 ? 0.12 : -0.12 };
    }).filter((item) => item.route.length > 1);
    return result;
  }, [roads, population]);
  useEffect(() => {
    const counts = new Map<string, number>();
    vehicles.forEach((vehicle) => vehicle.route.forEach((point) => {
      const key = `${point.x}:${point.z}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }));
    const state = useCityStore.getState();
    let changed = false;
    const next = Object.fromEntries(Object.entries(state.roads).map(([key, road]) => {
      const traffic = counts.get(key) ?? 0;
      if (traffic !== road.traffic) changed = true;
      return [key, { ...road, traffic }];
    }));
    if (changed) useCityStore.setState({ roads: next });
  }, [vehicles]);
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, delta) => {
    const speed = useCityStore.getState().speed;
    if (!speed) return;
    vehicles.forEach((vehicle, index) => {
      const group = refs.current[index];
      if (!group) return;
      vehicle.progress = (vehicle.progress + delta * 0.72 * speed) % (vehicle.route.length - 1);
      const segment = Math.floor(vehicle.progress);
      const t = vehicle.progress - segment;
      const from = vehicle.route[segment];
      const to = vehicle.route[Math.min(segment + 1, vehicle.route.length - 1)];
      const [fx, , fz] = toWorld(from.x, from.z);
      const [tx, , tz] = toWorld(to.x, to.z);
      const dx = tx - fx;
      const dz = tz - fz;
      group.position.set(THREE.MathUtils.lerp(fx, tx, t) + dz * vehicle.offset, 0.09, THREE.MathUtils.lerp(fz, tz, t) - dx * vehicle.offset);
      group.rotation.y = Math.atan2(dx, dz);
    });
  });
  return <>{vehicles.map((vehicle, index) => (
    <group key={vehicle.id} ref={(node) => { refs.current[index] = node; }}>
      <AssetModel assetId={vehicle.asset} castShadows={false} />
    </group>
  ))}</>;
}

const cameraPresets = {
  overview: { position: new THREE.Vector3(18, 20, 20), target: new THREE.Vector3(0, 0, -1.2), zoom: 42 },
  downtown: { position: new THREE.Vector3(12, 14, 12), target: new THREE.Vector3(0.5, 0, -1), zoom: 68 },
  homes: { position: new THREE.Vector3(10, 13, 12), target: new THREE.Vector3(-5, 0, -5), zoom: 70 },
  industry: { position: new THREE.Vector3(13, 14, 10), target: new THREE.Vector3(7, 0, -1), zoom: 68 },
  waterfront: { position: new THREE.Vector3(13, 13, 14), target: new THREE.Vector3(0, 0, 6), zoom: 62 },
};

function CameraRig() {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useRef<THREE.OrthographicCamera>(null);
  const command = useCityStore((state) => state.cameraCommand);
  const goal = useRef(cameraPresets.overview);
  const animating = useRef(false);
  useEffect(() => { goal.current = cameraPresets[command.preset]; animating.current = true; }, [command]);
  useEffect(() => {
    const instance = controls.current;
    if (!instance) return;
    instance.listenToKeyEvents(document.body);
    return () => instance.stopListenToKeyEvents();
  }, []);
  useFrame(() => {
    if (!animating.current || !camera.current) return;
    const preset = goal.current;
    camera.current.position.lerp(preset.position, 0.07);
    camera.current.zoom = THREE.MathUtils.lerp(camera.current.zoom, preset.zoom, 0.08);
    camera.current.updateProjectionMatrix();
    controls.current?.target.lerp(preset.target, 0.05);
    controls.current?.update();
    if (camera.current.position.distanceTo(preset.position) < 0.04 && Math.abs(camera.current.zoom - preset.zoom) < 0.05) animating.current = false;
  });
  return (
    <>
      <OrthographicCamera ref={camera} makeDefault position={[18, 20, 20]} zoom={42} near={0.1} far={120} />
      <OrbitControls
        ref={controls}
        makeDefault
        target={[0, 0, -1.2]}
        enableDamping dampingFactor={0.09}
        minZoom={28} maxZoom={105}
        minPolarAngle={0.62} maxPolarAngle={1.18}
        rotateSpeed={0.36} zoomSpeed={0.7} panSpeed={0.62} keyPanSpeed={18}
        screenSpacePanning={false}
      />
    </>
  );
}

function Lighting() {
  const time = useCityStore((state) => state.timeOfDay);
  const night = Math.min(1, Math.max(0, 1 - Math.max(0, Math.sin(((time - 6) / 24) * Math.PI * 2))));
  const background = night > 0.6 ? "#23354a" : night > 0.3 ? "#708ba0" : "#b9d9df";
  return (
    <>
      <color attach="background" args={[background]} />
      <fog attach="fog" args={[background, 28, 66]} />
      <hemisphereLight args={[night > 0.5 ? "#6e86ad" : "#e5f4f4", "#45513e", 1.7 - night * 0.65]} />
      <directionalLight castShadow position={[12, 20, 9]} intensity={2.25 - night * 1.45} color={night > 0.5 ? "#9db4db" : "#fff0cf"} shadow-mapSize={[1024, 1024]} shadow-camera-left={-18} shadow-camera-right={18} shadow-camera-top={18} shadow-camera-bottom={-18} shadow-bias={-0.00035} />
      <directionalLight position={[-10, 8, -12]} intensity={0.32 + night * 0.22} color="#7394bc" />
    </>
  );
}

function SimulationLoop() {
  const elapsed = useRef(0);
  useFrame((_, delta) => {
    elapsed.current += delta;
    if (elapsed.current >= 0.5) {
      useCityStore.getState().tick(elapsed.current);
      elapsed.current = 0;
    }
  });
  return null;
}

function FrameLimiter() {
  const invalidate = useThree((state) => state.invalidate);
  const speed = useCityStore((state) => state.speed);
  useEffect(() => {
    const timer = window.setInterval(invalidate, speed === 0 ? 100 : 33);
    return () => window.clearInterval(timer);
  }, [invalidate, speed]);
  return null;
}

function CityScene() {
  const roads = useCityStore((state) => state.roads);
  const buildings = useCityStore((state) => state.buildings);
  const zones = useCityStore((state) => state.zones);
  const time = useCityStore((state) => state.timeOfDay);
  const night = Math.min(1, Math.max(0, 1 - Math.max(0, Math.sin(((time - 6) / 24) * Math.PI * 2))));
  return (
    <>
      <CameraRig />
      <Lighting />
      <TerrainAndWater night={night} />
      <Decorations night={night} />
      {Object.values(roads).map((road) => <RoadTile key={road.id} road={road} />)}
      {Object.values(buildings).map((building) => <Building key={building.id} building={building} night={night} />)}
      {Object.values(zones).map((zone) => <Zone key={zone.id} zone={zone} />)}
      <Traffic />
      <InteractionPlane />
      <FeedbackLayer />
      <SimulationLoop />
      <FrameLimiter />
    </>
  );
}

function CanvasLoader() {
  return <Html center className="canvas-loader"><span className="loader-mark">M</span><strong>Building Meridian Bay</strong></Html>;
}

export function CityWorld({ onReady }: { onReady: () => void }) {
  const [created, setCreated] = useState(false);
  useEffect(() => { if (created) onReady(); }, [created, onReady]);
  return (
    <Canvas
      shadows="percentage"
      frameloop="demand"
      dpr={[1, 1.25]}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.06;
        gl.outputColorSpace = THREE.SRGBColorSpace;
        setCreated(true);
      }}
    >
      <Suspense fallback={<CanvasLoader />}><CityScene /></Suspense>
    </Canvas>
  );
}
