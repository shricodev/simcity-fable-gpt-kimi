"use client";

import { Suspense, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { AdaptiveDpr, Preload } from "@react-three/drei";
import { NoToneMapping, PCFShadowMap } from "three";
import { BlockedRoads } from "./BlockedRoads";
import { CameraRig } from "./CameraRig";
import { CityLayers } from "./CityLayers";
import { FireFx } from "./FireFx";
import { Effects } from "./Effects";
import { Lighting } from "./Lighting";
import { NightLights } from "./NightLights";
import { Placement } from "./Placement";
import { Rain } from "./Rain";
import { Responder } from "./Responder";
import { SelectionFx } from "./SelectionFx";
import { SimDriver } from "./SimDriver";
import { SkyDome } from "./SkyDome";
import { SkyProvider } from "./SkyContext";
import { Smoke } from "./Smoke";
import { Terrain } from "./Terrain";
import { Traffic } from "./Traffic";
import { Water } from "./Water";
import { WetSurfaces } from "./WetSurfaces";

export function CityCanvas({ onReady }: { onReady: () => void }) {
  const [quality] = useState<"high" | "low">("high");

  return (
    <Canvas
      shadows={{ type: PCFShadowMap }}
      dpr={[1, 1.75]}
      gl={{
        antialias: false,
        powerPreference: "high-performance",
        // The composer owns tone mapping; leaving it on here would apply it twice
        // and flatten the palette.
        toneMapping: NoToneMapping,
        stencil: false,
      }}
      frameloop="always"
    >
      <SkyProvider>
        <SkyDome />
        <Lighting />
        <CameraRig />

        <Suspense fallback={null}>
          <CityScene onReady={onReady} />
        </Suspense>

        <Terrain />
        <Water />
        {/* Rain is procedural, so it does not need to wait on the GLB bundle. */}
        <Rain />
        <Placement />
        <SelectionFx />
        <SimDriver />
        <AdaptiveDpr pixelated={false} />
        <Effects quality={quality} />
      </SkyProvider>
    </Canvas>
  );
}

/** Everything that depends on loaded GLBs, so the rest of the scene renders first. */
function CityScene({ onReady }: { onReady: () => void }) {
  return (
    <>
      <CityLayers />
      <Traffic />
      <NightLights />
      <Smoke />
      {/* Disaster layers need the asset bundle, so they live inside Suspense. */}
      <WetSurfaces />
      <BlockedRoads />
      <FireFx />
      <Responder />
      <Preload all />
      <ReadySignal onReady={onReady} />
    </>
  );
}

function ReadySignal({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    // Let a couple of frames render with assets in place before the curtain lifts.
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => requestAnimationFrame(onReady)),
    );
    return () => cancelAnimationFrame(id);
  }, [onReady]);
  return null;
}
