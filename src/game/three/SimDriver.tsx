"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { TICK } from "../config/balance";
import { speedMultiplier, useGame } from "../state/store";

/**
 * The single place simulation time advances. Ticks are fixed-step and decoupled from
 * the frame rate; simulation speed scales the accumulator, and pause simply stops
 * feeding it, leaving camera and UI fully interactive.
 */
export function SimDriver() {
  const cityAcc = useRef(0);
  const econAcc = useRef(0);

  useFrame((_, rawDelta) => {
    const state = useGame.getState();
    const speed = speedMultiplier(state.time.speed);
    if (speed === 0) return;

    // Clamp so a stalled tab does not fire a burst of ticks on return.
    const delta = Math.min(rawDelta, 0.25) * speed;

    state.advanceClock(delta);

    cityAcc.current += delta;
    let cityTicks = 0;
    while (cityAcc.current >= TICK.city && cityTicks < 4) {
      cityAcc.current -= TICK.city;
      cityTicks++;
      useGame.getState().cityTick();
    }
    if (cityAcc.current > TICK.city * 4) cityAcc.current = 0;

    econAcc.current += delta;
    let econTicks = 0;
    while (econAcc.current >= TICK.economy && econTicks < 3) {
      econAcc.current -= TICK.economy;
      econTicks++;
      useGame.getState().economyTick();
    }
    if (econAcc.current > TICK.economy * 3) econAcc.current = 0;
  });

  return null;
}
