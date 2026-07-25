"use client";

import {
  createContext,
  useContext,
  useMemo,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { useFrame } from "@react-three/fiber";
import { Color } from "three";
import { createSkyState, sampleSky, type SkyState } from "../config/theme";
import { useGame } from "../state/store";

/**
 * The sky/lighting state changes every frame but must never re-render React. It is
 * published through a ref that consumers read inside their own useFrame.
 *
 * This is also the single hook point for weather. Eight renderers — Lighting,
 * SkyDome, Water, Terrain, NightLights, Smoke, Traffic headlights and the fire
 * effects — all read this same ref in the same frame, so mutating it once here after
 * `sampleSky` gives a coherent storm across the entire scene rather than a patchwork
 * of per-component overrides.
 */
const SkyContext = createContext<RefObject<SkyState> | null>(null);

/** Desaturated slate the sky is pulled toward at full storm. */
const STORM_ZENITH = new Color("#33414f").convertSRGBToLinear();
const STORM_HORIZON = new Color("#5b6873").convertSRGBToLinear();
const STORM_GROUND = new Color("#454f59").convertSRGBToLinear();
const STORM_FOG = new Color("#69757f").convertSRGBToLinear();
const STORM_SUN = new Color("#b8c6d4").convertSRGBToLinear();
const STORM_HEMI = new Color("#6f8092").convertSRGBToLinear();

type Flash = { at: number; strength: number };

/** Lightning bookkeeping lives outside React; it is pure presentation. */
const flash: Flash = { at: -99, strength: 0 };
let nextStrikeAt = 0;

export function SkyProvider({ children }: { children: ReactNode }) {
  const state = useRef<SkyState>(createSkyState());
  const initial = useMemo(() => {
    sampleSky(useGame.getState().time.hour, state.current);
    return true;
  }, []);
  void initial;
  const storm = useRef(0);

  useFrame(({ clock }, delta) => {
    const s = state.current;
    sampleSky(useGame.getState().time.hour, s);

    const incident = useGame.getState().incident;
    const target =
      incident && incident.type === "rain" && incident.status !== "resolved"
        ? incident.intensity
        : 0;
    // Ease so the sky darkens and clears gradually, never in a single frame.
    storm.current += (target - storm.current) * Math.min(1, delta * 1.5);
    const k = storm.current;

    if (k > 0.002) {
      s.zenith.lerp(STORM_ZENITH, k * 0.85);
      s.horizon.lerp(STORM_HORIZON, k * 0.85);
      s.ground.lerp(STORM_GROUND, k * 0.7);
      s.fog.lerp(STORM_FOG, k * 0.8);
      s.sun.lerp(STORM_SUN, k * 0.9);
      s.hemiSky.lerp(STORM_HEMI, k * 0.8);

      // Overcast: the sun all but disappears, ambient carries the scene so the
      // city stays readable instead of going black.
      s.sunIntensity *= 1 - 0.62 * k;
      s.ambientIntensity *= 1 + 0.52 * k;
      s.hemiIntensity *= 1 + 0.16 * k;
      // Nudging `night` lights the windows and streetlights for free.
      s.night = Math.min(1, s.night + 0.22 * k);
      s.exposure *= 1 - 0.06 * k;

      // ── Lightning ────────────────────────────────────────────────────────
      const now = clock.elapsedTime;
      if (k > 0.55 && now > nextStrikeAt) {
        nextStrikeAt = now + 4 + Math.random() * 7;
        flash.at = now;
        flash.strength = 0.55 + Math.random() * 0.45;
      }
      const since = now - flash.at;
      if (since >= 0 && since < 0.45) {
        // Two quick pulses, then decay — reads as a strike rather than a fade.
        const envelope =
          Math.exp(-since * 9) * (since < 0.06 || (since > 0.11 && since < 0.17) ? 1 : 0.35);
        const boost = envelope * flash.strength * k;
        s.ambientIntensity *= 1 + boost * 3.2;
        s.sunIntensity += boost * 2.2;
        s.zenith.lerp(WHITE, boost * 0.5);
        s.horizon.lerp(WHITE, boost * 0.4);
        s.fog.lerp(WHITE, boost * 0.3);
      }
    } else {
      nextStrikeAt = 0;
    }

    // Published so SkyDome can fold the storm into its env-map cache key, and so
    // any other consumer can react without recomputing it.
    s.storm = k;
  });

  return <SkyContext.Provider value={state}>{children}</SkyContext.Provider>;
}

const WHITE = new Color(1, 1, 1);

export function useSkyState(): RefObject<SkyState> {
  const ctx = useContext(SkyContext);
  if (!ctx) throw new Error("useSkyState must be used inside <SkyProvider>");
  return ctx;
}
