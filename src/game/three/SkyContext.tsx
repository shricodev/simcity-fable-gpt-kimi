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
import { createSkyState, sampleSky, type SkyState } from "../config/theme";
import { useGame } from "../state/store";

/**
 * The sky/lighting state changes every frame but must never re-render React. It is
 * published through a ref that consumers read inside their own useFrame.
 */
const SkyContext = createContext<RefObject<SkyState> | null>(null);

export function SkyProvider({ children }: { children: ReactNode }) {
  const state = useRef<SkyState>(createSkyState());
  const initial = useMemo(() => {
    sampleSky(useGame.getState().time.hour, state.current);
    return true;
  }, []);
  void initial;

  useFrame(() => {
    sampleSky(useGame.getState().time.hour, state.current);
  });

  return <SkyContext.Provider value={state}>{children}</SkyContext.Provider>;
}

export function useSkyState(): RefObject<SkyState> {
  const ctx = useContext(SkyContext);
  if (!ctx) throw new Error("useSkyState must be used inside <SkyProvider>");
  return ctx;
}
