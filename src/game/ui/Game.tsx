"use client";

import { useEffect } from "react";
import { CityCanvas } from "../components/CityCanvas";
import { preloadAllModels } from "../components/models";
import { useCityStore } from "../store";
import { TopBar } from "../ui/TopBar";
import { Toolbar } from "../ui/Toolbar";
import { Inspector } from "../ui/Inspector";
import { CityPanel } from "../ui/CityPanel";
import { WelcomeOverlay, ResetModal } from "../ui/WelcomeOverlay";
import { LoadingOverlay, Toasts } from "../ui/Toasts";
import { EmergencyPanel } from "../ui/EmergencyPanel";
import { IncidentReporter } from "../incidents/reporter";
import type { ToolId } from "../types";

const HOTKEYS: Record<string, ToolId> = {
  "1": "select",
  "2": "road",
  "3": "residential",
  "4": "commercial",
  "5": "industrial",
  "6": "power",
  "7": "fire",
  "8": "park",
  "9": "bulldoze",
};

export function Game() {
  useEffect(() => {
    useCityStore.getState().initFromLocation();
    preloadAllModels();
  }, []);

  // simulation loop: 4 ticks per real second, scaled by speed
  useEffect(() => {
    const id = setInterval(() => {
      useCityStore.getState().tick(0.25);
    }, 250);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const s = useCityStore.getState();
      if (e.key === " ") {
        e.preventDefault();
        if (!e.repeat) s.togglePause();
        return;
      }
      if (e.key === "Escape") {
        s.setTool("select");
        s.select(null);
        return;
      }
      if (e.key === "r" || e.key === "R") {
        s.resetCamera();
        return;
      }
      const tool = HOTKEYS[e.key];
      if (tool) s.setTool(tool);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <CityCanvas />
      <TopBar />
      <CityPanel />
      <Inspector />
      <EmergencyPanel />
      <Toolbar />
      <Toasts />
      <WelcomeOverlay />
      <ResetModal />
      <LoadingOverlay />
      <IncidentReporter />
    </div>
  );
}
