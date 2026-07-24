"use client";

import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { EffectComposer, Bloom, Vignette, ToneMapping, N8AO } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { SceneEnvironment } from "./SceneEnvironment";
import { Terrain } from "./Terrain";
import { RoadsLayer } from "./RoadsLayer";
import { BuildingsLayer } from "./BuildingsLayer";
import { ZonesLayer } from "./ZonesLayer";
import { PropsLayer } from "./PropsLayer";
import { WindowsLayer } from "./WindowsLayer";
import { TrafficLayer } from "./TrafficLayer";
import { PlacementController } from "./PlacementController";
import { SelectionLayer } from "./SelectionLayer";
import { FxLayer } from "./Fx";
import { CameraRig, DEFAULT_OFFSET, DEFAULT_TARGET, DEFAULT_ZOOM } from "./CameraRig";
import { RainLayer, MistLayer } from "./RainLayer";
import { PuddleLayer } from "./PuddleLayer";
import { FireLayer } from "./FireLayer";
import { EmergencyVehicleLayer } from "./EmergencyVehicleLayer";
import { RoadBlockLayer } from "./RoadBlockLayer";

export function CityCanvas() {
  return (
    <Canvas
      orthographic
      shadows
      dpr={[1, 1.75]}
      gl={{
        antialias: false,
        powerPreference: "high-performance",
        toneMapping: THREE.NoToneMapping,
      }}
      camera={{
        position: DEFAULT_TARGET.clone().add(DEFAULT_OFFSET).toArray(),
        zoom: DEFAULT_ZOOM,
        near: -80,
        far: 220,
      }}
      style={{ position: "absolute", inset: 0 }}
    >
      <Suspense fallback={null}>
        <SceneEnvironment />
        <Terrain />
        <RoadsLayer />
        <ZonesLayer />
        <BuildingsLayer />
        <PropsLayer />
        <WindowsLayer />
        <TrafficLayer />
        <SelectionLayer />
        <FxLayer />
        <PlacementController />
        <RainLayer />
        <MistLayer />
        <PuddleLayer />
        <FireLayer />
        <EmergencyVehicleLayer />
        <RoadBlockLayer />
        <EffectComposer multisampling={4}>
          <N8AO halfRes intensity={2.1} aoRadius={1.15} distanceFalloff={0.9} quality="performance" />
          <Bloom mipmapBlur intensity={0.42} luminanceThreshold={0.68} luminanceSmoothing={0.22} />
          <Vignette offset={0.16} darkness={0.42} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      </Suspense>
      <CameraRig />
    </Canvas>
  );
}
