"use client";

import { useProgress } from "@react-three/drei";
import { useEffect, useState } from "react";
import { CITY_NAME } from "@/config/constants";

export default function LoadingScreen() {
  const { progress, active } = useProgress();
  const [gone, setGone] = useState(false);
  const done = !active && progress >= 100;

  useEffect(() => {
    if (done) {
      const t = setTimeout(() => setGone(true), 650);
      return () => clearTimeout(t);
    }
  }, [done]);

  if (gone) return null;

  return (
    <div className={`loading ${done ? "loading--fade" : ""}`}>
      <div className="loading-inner">
        <h1>{CITY_NAME}</h1>
        <p>Surveying the riverfront…</p>
        <div className="loading-track">
          <div className="loading-fill" style={{ width: `${Math.max(6, progress)}%` }} />
        </div>
      </div>
    </div>
  );
}
