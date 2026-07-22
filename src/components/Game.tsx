"use client";

import { Canvas } from "@react-three/fiber";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import CityScene from "@/components/scene/CityScene";
import AlertsToast from "@/components/ui/AlertsToast";
import CameraViews from "@/components/ui/CameraViews";
import DemandWidget from "@/components/ui/DemandWidget";
import EmergencyOpsPanel from "@/components/ui/EmergencyOpsPanel";
import HUD from "@/components/ui/HUD";
import InspectorPanel from "@/components/ui/InspectorPanel";
import LoadingScreen from "@/components/ui/LoadingScreen";
import Toolbar from "@/components/ui/Toolbar";
import WelcomePanel from "@/components/ui/WelcomePanel";
import { DPR_RANGE } from "@/config/constants";
import { useKeyboard } from "@/hooks/useKeyboard";
import { initGame } from "@/systems/gameControl";
import { initReporter } from "@/systems/reporting/reporter";
import { useGameStore } from "@/store/gameStore";
import { Tool } from "@/types/game";

export default function Game() {
  const params = useSearchParams();
  const seed = Number(params.get("seed") ?? "42") || 42;
  const [ready, setReady] = useState(false);
  const tool = useGameStore((s) => s.tool);
  useKeyboard();

  useEffect(() => {
    initGame(seed);
    initReporter();
    const t = setTimeout(() => setReady(true), 0);
    return () => clearTimeout(t);
  }, [seed]);

  return (
    <div className="game-root" data-tool={tool}>
      <Canvas
        shadows
        dpr={DPR_RANGE}
        gl={{ antialias: false, powerPreference: "high-performance" }}
        onPointerMissed={() => {
          if (useGameStore.getState().tool === Tool.Select) useGameStore.getState().select(null, null);
        }}
      >
        <Suspense fallback={null}>{ready && <CityScene />}</Suspense>
      </Canvas>
      <LoadingScreen />
      <HUD />
      <Toolbar />
      <EmergencyOpsPanel />
      <DemandWidget />
      <CameraViews />
      <InspectorPanel />
      <AlertsToast />
      <WelcomePanel />
    </div>
  );
}
