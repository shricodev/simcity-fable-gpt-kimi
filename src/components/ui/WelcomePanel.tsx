"use client";

import { Landmark } from "lucide-react";
import { useEffect, useState } from "react";
import { CITY_NAME } from "@/config/constants";
import { useGameStore } from "@/store/gameStore";

const KEY = "rivermont-welcome-seen";

export default function WelcomePanel() {
  const started = useGameStore((s) => s.started);
  const setStarted = useGameStore((s) => s.setStarted);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    const seen = !!localStorage.getItem(KEY);
    const t = setTimeout(() => {
      if (seen) setStarted(true);
      else setHidden(false);
    }, 0);
    return () => clearTimeout(t);
  }, [setStarted]);

  if (hidden || started) return null;

  return (
    <div className="welcome">
      <div className="welcome-card">
        <div className="welcome-title">
          <Landmark size={22} />
          <h2>Welcome to {CITY_NAME}</h2>
        </div>
        <p className="welcome-sub">A riverside city is counting on you, Mayor.</p>
        <ul>
          <li>Drag roads to open new land, then zone it for homes, shops and industry.</li>
          <li>Zones only grow with road access, power and demand.</li>
          <li>Parks keep residents happy — industry next door does not.</li>
          <li>Watch the R / C / I bars and your power meter.</li>
        </ul>
        <div className="welcome-hints">
          <span><kbd>1–9</kbd> tools</span>
          <span><kbd>Space</kbd> pause</span>
          <span><kbd>R</kbd> reset view</span>
          <span><kbd>Right-drag</kbd> rotate</span>
          <span><kbd>Scroll</kbd> zoom</span>
        </div>
        <button
          className="btn btn--primary btn--wide"
          onClick={() => {
            localStorage.setItem(KEY, "1");
            setStarted(true);
          }}
        >
          Start Building
        </button>
      </div>
    </div>
  );
}
