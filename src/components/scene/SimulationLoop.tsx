"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { DEV_TICK, ECON_TICK } from "@/config/constants";
import { runDevTick } from "@/systems/development";
import { dayClock, simClock } from "@/systems/dayClock";
import { runDisasterTick } from "@/systems/disasters/incidentEngine";
import { runEconomyTick } from "@/systems/simulation";
import { useGameStore } from "@/store/gameStore";

export default function SimulationLoop() {
  const devAcc = useRef(0);
  const econAcc = useRef(0);
  const lastSyncedHour = useRef(-1);

  useFrame((_, delta) => {
    const s = useGameStore.getState();
    const simDt = Math.min(delta, 0.1) * s.speed;
    if (simDt > 0) {
      simClock.t += simDt;
      if (s.autoDayNight) dayClock.advance(simDt);

      devAcc.current += simDt;
      econAcc.current += simDt;
      if (devAcc.current >= DEV_TICK) {
        runDevTick(devAcc.current);
        devAcc.current = 0;
      }
      if (econAcc.current >= ECON_TICK) {
        runEconomyTick();
        econAcc.current = 0;
      }
      runDisasterTick(simDt);
    }

    // Coarse HUD clock sync (~4x/sec at most)
    if (Math.abs(dayClock.hours - lastSyncedHour.current) > 0.04 || dayClock.day !== s.day) {
      lastSyncedHour.current = dayClock.hours;
      s.syncTimeOfDay(dayClock.hours, dayClock.day);
    }
  });

  return null;
}
