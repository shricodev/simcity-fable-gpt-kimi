"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MapControls, OrthographicCamera } from "@react-three/drei";
import { MOUSE, MathUtils, Vector3, type OrthographicCamera as OrthoCam } from "three";
import type { MapControls as MapControlsImpl } from "three-stdlib";
import { GRID } from "../config/balance";
import { useGame } from "../state/store";

export type CameraView = {
  id: string;
  label: string;
  target: [number, number];
  zoom: number;
  azimuth: number;
  polar: number;
};

/**
 * Views are authored in tile space so they stay meaningful if the map changes.
 * Azimuth 0.78 rad puts the camera to the south-east, looking across the harbour
 * into the city — the framing the whole map was laid out for.
 */
export const CAMERA_VIEWS: CameraView[] = [
  { id: "overview", label: "Overview", target: [10.5, 11], zoom: 1.16, azimuth: 0.78, polar: 0.95 },
  { id: "downtown", label: "Downtown", target: [14.5, 13.5], zoom: 1.85, azimuth: 0.72, polar: 1.02 },
  { id: "residential", label: "Neighbourhoods", target: [6.5, 10.5], zoom: 1.7, azimuth: 0.95, polar: 1.0 },
  { id: "industrial", label: "Port District", target: [14.5, 5.5], zoom: 1.8, azimuth: 0.6, polar: 1.0 },
  { id: "waterfront", label: "Waterfront", target: [11, 17], zoom: 1.75, azimuth: 0.85, polar: 1.14 },
];

const BASE_DISTANCE = 60;
const MIN_ZOOM = 0.62;
const MAX_ZOOM = 3.6;
const MIN_POLAR = 0.34;
const MAX_POLAR = 1.16;

function tileToWorld(t: [number, number]): Vector3 {
  return new Vector3(t[0] - GRID.half, 0, t[1] - GRID.half);
}

type RigState = {
  goalTarget: Vector3 | null;
  goalZoom: number | null;
  goalAzimuth: number | null;
  goalPolar: number | null;
};

let pendingView: CameraView | null = CAMERA_VIEWS[0];
let introPlaying = true;

export function requestCameraView(view: CameraView) {
  pendingView = view;
}

export function resetCamera() {
  pendingView = CAMERA_VIEWS[0];
}

export function CameraRig() {
  const controls = useRef<MapControlsImpl>(null);
  const camera = useRef<OrthoCam>(null);
  const size = useThree((s) => s.size);
  const tool = useGame((s) => s.tool);
  const keys = useRef<Record<string, boolean>>({});
  const rig = useRef<RigState>({
    goalTarget: null,
    goalZoom: null,
    goalAzimuth: null,
    goalPolar: null,
  });

  /** Pixels per world unit that makes ~23 tiles fill the viewport height. */
  const baseZoom = useMemo(() => Math.max(18, size.height / 23), [size.height]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      keys.current[e.key.toLowerCase()] = true;
    };
    const up = (e: KeyboardEvent) => {
      keys.current[e.key.toLowerCase()] = false;
    };
    const blur = () => {
      keys.current = {};
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  /**
   * With a build tool active, left-drag has to draw — otherwise every attempt to
   * lay a road just pans the map. Panning moves to the middle button (and the
   * keyboard); rotation stays on the right button either way.
   */
  useEffect(() => {
    const ctrl = controls.current;
    if (!ctrl) return;
    const building = tool !== "select";
    ctrl.mouseButtons = {
      LEFT: building ? (null as unknown as MOUSE) : MOUSE.PAN,
      MIDDLE: MOUSE.PAN,
      RIGHT: MOUSE.ROTATE,
    };
  }, [tool]);

  // Open on a slow push-in so the first seconds read as a title shot.
  const intro = useRef({ t: 0 });

  useFrame((_, delta) => {
    const ctrl = controls.current;
    const cam = camera.current;
    if (!ctrl || !cam) return;

    if (pendingView) {
      const view = pendingView;
      pendingView = null;
      rig.current.goalTarget = tileToWorld(view.target);
      rig.current.goalZoom = baseZoom * view.zoom;
      rig.current.goalAzimuth = view.azimuth;
      rig.current.goalPolar = view.polar;
      if (introPlaying) {
        // Start slightly wider and higher, then settle.
        cam.zoom = baseZoom * view.zoom * 0.74;
        cam.updateProjectionMatrix();
      }
    }

    const goal = rig.current;
    const settle = 1 - Math.pow(0.0016, delta);

    if (goal.goalTarget) {
      ctrl.target.lerp(goal.goalTarget, settle);
      if (ctrl.target.distanceTo(goal.goalTarget) < 0.01) goal.goalTarget = null;
    }
    if (goal.goalZoom !== null) {
      cam.zoom = MathUtils.lerp(cam.zoom, goal.goalZoom, settle);
      cam.updateProjectionMatrix();
      if (Math.abs(cam.zoom - goal.goalZoom) < 0.15) {
        goal.goalZoom = null;
        introPlaying = false;
      }
    }
    if (goal.goalAzimuth !== null || goal.goalPolar !== null) {
      const azimuth = ctrl.getAzimuthalAngle();
      const polar = ctrl.getPolarAngle();
      const nextAz =
        goal.goalAzimuth === null
          ? azimuth
          : MathUtils.lerp(azimuth, goal.goalAzimuth, settle);
      const nextPolar =
        goal.goalPolar === null
          ? polar
          : MathUtils.lerp(polar, goal.goalPolar, settle);
      ctrl.setAzimuthalAngle(nextAz);
      ctrl.setPolarAngle(nextPolar);
      if (
        (goal.goalAzimuth === null || Math.abs(nextAz - goal.goalAzimuth) < 0.002) &&
        (goal.goalPolar === null || Math.abs(nextPolar - goal.goalPolar) < 0.002)
      ) {
        goal.goalAzimuth = null;
        goal.goalPolar = null;
      }
    }

    // Keyboard panning, oriented to the current camera azimuth.
    const k = keys.current;
    const panX = (k["d"] || k["arrowright"] ? 1 : 0) - (k["a"] || k["arrowleft"] ? 1 : 0);
    const panZ = (k["s"] || k["arrowdown"] ? 1 : 0) - (k["w"] || k["arrowup"] ? 1 : 0);
    if (panX !== 0 || panZ !== 0) {
      goal.goalTarget = null;
      const az = ctrl.getAzimuthalAngle();
      const speed = (delta * 620) / cam.zoom;
      const sin = Math.sin(az);
      const cos = Math.cos(az);
      ctrl.target.x += (panX * cos + panZ * sin) * speed;
      ctrl.target.z += (panZ * cos - panX * sin) * speed;
    }

    // Keep the camera over the island, and never let it dip under the terrain.
    const limit = GRID.size * 0.52;
    ctrl.target.x = MathUtils.clamp(ctrl.target.x, -limit, limit);
    ctrl.target.z = MathUtils.clamp(ctrl.target.z, -limit, limit);
    ctrl.target.y = 0;

    intro.current.t += delta;
  });

  return (
    <>
      <OrthographicCamera
        ref={camera}
        makeDefault
        position={[BASE_DISTANCE * 0.62, BASE_DISTANCE * 0.62, BASE_DISTANCE * 0.62]}
        zoom={baseZoom}
        near={-220}
        far={420}
      />
      <MapControls
        ref={controls}
        makeDefault
        enableDamping
        dampingFactor={0.075}
        screenSpacePanning={false}
        panSpeed={1.15}
        zoomSpeed={0.9}
        rotateSpeed={0.42}
        minZoom={baseZoom * MIN_ZOOM}
        maxZoom={baseZoom * MAX_ZOOM}
        minPolarAngle={MIN_POLAR}
        maxPolarAngle={MAX_POLAR}
        target={[0, 0, 0]}
      />
    </>
  );
}
