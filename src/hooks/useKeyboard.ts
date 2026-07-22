"use client";

import { useEffect } from "react";
import { cameraBus } from "@/lib/cameraBus";
import { useCursorStore } from "@/store/cursorStore";
import { useGameStore } from "@/store/gameStore";
import { Tool } from "@/types/game";

const TOOL_KEYS: Record<string, Tool> = {
  "1": Tool.Select,
  "2": Tool.Road,
  "3": Tool.ZoneResidential,
  "4": Tool.ZoneCommercial,
  "5": Tool.ZoneIndustrial,
  "6": Tool.PowerPlant,
  "7": Tool.FireStation,
  "8": Tool.Park,
  "9": Tool.Bulldoze,
};

export function useKeyboard() {
  useEffect(() => {
    const held = new Set<string>();

    const updatePan = () => {
      cameraBus.pan.x = (held.has("d") || held.has("arrowright") ? 1 : 0) - (held.has("a") || held.has("arrowleft") ? 1 : 0);
      cameraBus.pan.z = (held.has("s") || held.has("arrowdown") ? 1 : 0) - (held.has("w") || held.has("arrowup") ? 1 : 0);
    };

    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      const s = useGameStore.getState();

      if (TOOL_KEYS[key]) {
        s.setTool(TOOL_KEYS[key]);
        return;
      }
      if (key === "escape") {
        s.setTool(Tool.Select);
        useCursorStore.getState().set({ visible: false, dragging: false, dragPath: [] });
        s.select(null, null);
        return;
      }
      if (key === " ") {
        e.preventDefault();
        s.togglePause();
        return;
      }
      if (key === "r") {
        cameraBus.preset = "overview";
        return;
      }
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
        if (key.startsWith("arrow")) e.preventDefault();
        held.add(key);
        updatePan();
      }
    };
    const up = (e: KeyboardEvent) => {
      held.delete(e.key.toLowerCase());
      updatePan();
    };
    const blur = () => {
      held.clear();
      updatePan();
    };

    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      cameraBus.pan.x = 0;
      cameraBus.pan.z = 0;
    };
  }, []);
}
