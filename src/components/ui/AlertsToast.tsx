"use client";

import { AlertTriangle, Info, X } from "lucide-react";
import { useGameStore } from "@/store/gameStore";

export default function AlertsToast() {
  const alerts = useGameStore((s) => s.alerts);
  const dismiss = useGameStore((s) => s.dismissAlert);
  if (!alerts.length) return null;
  return (
    <div className="toasts">
      {alerts.map((a) => (
        <div key={a.id} className={`toast toast--${a.kind}`}>
          {a.kind === "warn" ? <AlertTriangle size={15} /> : <Info size={15} />}
          <span>{a.text}</span>
          <button onClick={() => dismiss(a.id)} aria-label="Dismiss">
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
