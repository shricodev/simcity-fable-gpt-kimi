"use client";

import Buildings from "@/components/scene/Buildings";
import CameraRig from "@/components/scene/CameraRig";
import Effects from "@/components/scene/Effects";
import FloatingTexts from "@/components/scene/FloatingTexts";
import GhostPreview from "@/components/scene/GhostPreview";
import Lighting from "@/components/scene/Lighting";
import EmergencyVehicle from "@/components/scene/effects/EmergencyVehicle";
import FireEffect from "@/components/scene/effects/FireEffect";
import RainSystem from "@/components/scene/effects/RainSystem";
import RoadBlockMarkers from "@/components/scene/effects/RoadBlockMarkers";
import PlacementController from "@/components/scene/PlacementController";
import Props from "@/components/scene/Props";
import Roads from "@/components/scene/Roads";
import SelectionHighlight from "@/components/scene/SelectionHighlight";
import SimulationLoop from "@/components/scene/SimulationLoop";
import Terrain from "@/components/scene/Terrain";
import Vehicles from "@/components/scene/Vehicles";

export default function CityScene() {
  return (
    <>
      <CameraRig />
      <Lighting />
      <Terrain />
      <Roads />
      <Buildings />
      <Props />
      <Vehicles />
      <RainSystem />
      <FireEffect />
      <EmergencyVehicle />
      <RoadBlockMarkers />
      <PlacementController />
      <GhostPreview />
      <SelectionHighlight />
      <FloatingTexts />
      <SimulationLoop />
      <Effects />
    </>
  );
}
