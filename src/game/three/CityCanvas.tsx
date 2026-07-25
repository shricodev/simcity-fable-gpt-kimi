"use client";

import { Suspense, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { AdaptiveDpr, Preload } from "@react-three/drei";
import { NoToneMapping, PCFShadowMap } from "three";
import { CameraRig } from "./CameraRig";
import { CityLayers } from "./CityLayers";
import { Effects } from "./Effects";
import { Lighting } from "./Lighting";
import { NightLights } from "./NightLights";
import { Placement } from "./Placement";
import { SelectionFx } from "./SelectionFx";
import { SimDriver } from "./SimDriver";
import { SkyDome } from "./SkyDome";
import { SkyProvider } from "./SkyContext";
import { Smoke } from "./Smoke";
import { Terrain } from "./Terrain";
import { Traffic } from "./Traffic";
import { Water } from "./Water";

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
