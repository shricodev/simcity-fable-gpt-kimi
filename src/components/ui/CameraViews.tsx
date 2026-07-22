"use client";

import { cameraBus } from "@/lib/cameraBus";

const VIEWS: { key: string; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "downtown", label: "Downtown" },
  { key: "residential", label: "Homes" },
  { key: "industrial", label: "Industry" },
  { key: "waterfront", label: "Riverside" },
];

export default function CameraViews() {
  return (
    <div className="views">
      {VIEWS.map((v) => (
        <button key={v.key} className="views-btn" onClick={() => (cameraBus.preset = v.key)}>
          {v.label}
        </button>
      ))}
    </div>
  );
}
