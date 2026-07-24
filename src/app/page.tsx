"use client";

import { useEffect, useState } from "react";
import { Game } from "@/game/ui/Game";
import { GAME_NAME, TAGLINE } from "@/game/constants";

export default function Home() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  if (!mounted) {
    return (
      <div className="loading">
        <div>
          <div className="loading-title">{GAME_NAME}</div>
          <div className="loading-sub" style={{ textAlign: "center", marginTop: 6 }}>
            {TAGLINE}
          </div>
        </div>
        <div className="loading-bar">
          <div style={{ width: "12%" }} />
        </div>
      </div>
    );
  }
  return <Game />;
}
