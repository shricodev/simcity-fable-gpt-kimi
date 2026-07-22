import { dayClock, simClock } from "@/systems/dayClock";
import { resetDisasters } from "@/systems/disasters/incidentEngine";
import { commitBulldoze, commitPlacement, commitRoadPath } from "@/systems/placement";
import { runEconomyTick } from "@/systems/simulation";
import { resetTraffic } from "@/systems/traffic";
import { useGameStore } from "@/store/gameStore";

/** Initialize (or re-initialize) the whole game world deterministically. */
export function initGame(seed: number) {
  resetDisasters();
  useGameStore.getState().init(seed);
  simClock.reset();
  dayClock.reset();
  resetTraffic();
  // Prime stats so the HUD is correct before the first economy tick
  runEconomyTick();
  if (typeof window !== "undefined") {
    (window as unknown as Record<string, unknown>).__rivermont = {
      store: useGameStore,
      dayClock,
      simClock,
      commitPlacement,
      commitRoadPath,
      commitBulldoze,
    };
  }
}

export function resetGame() {
  initGame(useGameStore.getState().seed);
}
