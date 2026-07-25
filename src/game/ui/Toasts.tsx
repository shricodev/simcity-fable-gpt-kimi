"use client";

import { useEffect, useRef, useState } from "react";
import { COSTS, formatMoney } from "../config/balance";
import { on } from "../state/events";
import { useGame } from "../state/store";
import { resetCamera } from "../three/CameraRig";
import type { Toast } from "../state/types";

/**
 * Floating "−$500" / "+$125" text at the pointer, plus the reason a placement was
 * refused. Driven by the event bus so any system can produce feedback.
 */
export function Toasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const pointer = useRef({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const nextId = useRef(0);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      pointer.current.x = e.clientX;
      pointer.current.y = e.clientY;
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);

  useEffect(() => {
    const spawn = (text: string, tone: Toast["tone"]) => {
      const toast: Toast = {
        id: ++nextId.current,
        text,
        tone,
        x: pointer.current.x + (Math.random() - 0.5) * 20,
        y: pointer.current.y - 18,
        at: performance.now(),
      };
      setToasts((prev) => [...prev.slice(-9), toast]);
      window.setTimeout(
        () => setToasts((prev) => prev.filter((t) => t.id !== toast.id)),
        1450,
      );
    };

    const offs = [
      on("BUILDING_PLACED", (e) => {
        if (e.type !== "BUILDING_PLACED") return;
        spawn(`−${formatMoney(COSTS[e.building.kind])}`, "cost");
      }),
      on("ROAD_PLACED", (e) => {
        if (e.type !== "ROAD_PLACED") return;
        spawn(`−${formatMoney(e.cost)}`, "cost");
      }),
      on("BUILDING_BULLDOZED", (e) => {
        if (e.type !== "BUILDING_BULLDOZED") return;
        spawn(`+${formatMoney(e.refund)}`, "gain");
      }),
      on("PLACEMENT_REJECTED", (e) => {
        if (e.type !== "PLACEMENT_REJECTED") return;
        spawn(e.reason, "error");
      }),
    ];
    return () => offs.forEach((off) => off());
  }, []);

  // Rejections repeat while dragging over invalid ground; keep the stack short.
  const visible = toasts.slice(-6);

  return (
    <div className="hb-toasts" aria-live="polite">
      {visible.map((t) => (
        <span
          key={t.id}
          className="hb-toast"
          data-tone={t.tone}
          style={{ left: t.x, top: t.y }}
        >
          {t.text}
        </span>
      ))}
    </div>
  );
}

/** Global keyboard shortcuts. */
export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      const state = useGame.getState();
      const key = e.key.toLowerCase();

      if (key >= "1" && key <= "9") {
        const tools = [
          "select",
          "road",
          "residential",
          "commercial",
          "industrial",
          "power",
          "fire",
          "park",
          "bulldoze",
        ] as const;
        const tool = tools[Number(key) - 1];
        if (tool) {
          state.setTool(tool);
          if (state.showWelcome) state.dismissWelcome();
        }
        return;
      }

      if (key === "escape") {
        if (state.confirmReset) state.setConfirmReset(false);
        else if (state.showWelcome) state.dismissWelcome();
        else if (state.tool !== "select") state.setTool("select");
        else state.setSelection(null);
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        state.togglePause();
        return;
      }

      if (key === "r" && !e.metaKey && !e.ctrlKey) {
        resetCamera();
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
