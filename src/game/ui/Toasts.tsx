"use client";

import { useEffect } from "react";
import { useProgress } from "@react-three/drei";
import { GAME_NAME, TAGLINE } from "../constants";
import { useCityStore } from "../store";

/** Branded loading screen shown until all models are ready. */
export function LoadingOverlay() {
  const { progress, active } = useProgress();
  const ready = !active && progress >= 100;

  return (
    <div className={`loading ${ready ? "done" : ""}`}>
      <div>
        <div className="loading-title">{GAME_NAME}</div>
        <div className="loading-sub" style={{ textAlign: "center", marginTop: 6 }}>
          {TAGLINE}
        </div>
      </div>
      <div className="loading-bar">
        <div style={{ width: `${progress}%` }} />
      </div>
      <div className="loading-sub">{Math.round(progress)}%</div>
    </div>
  );
}

/** Auto-dismiss toasts after a few seconds. */
export function Toasts() {
  const toasts = useCityStore((s) => s.toasts);
  const dismiss = useCityStore((s) => s.dismissToast);

  return (
    <div className="toasts">
      {toasts.map((t) => (
        <ToastItem key={t.id} id={t.id} kind={t.kind} text={t.text} onDone={() => dismiss(t.id)} />
      ))}
    </div>
  );
}

function ToastItem({
  id,
  kind,
  text,
  onDone,
}: {
  id: number;
  kind: string;
  text: string;
  onDone: () => void;
}) {
  useEffect(() => {
    const t = setTimeout(onDone, 4200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return (
    <div className={`toast ${kind}`} onClick={onDone}>
      {text}
    </div>
  );
}
