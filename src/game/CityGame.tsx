"use client";

import { Component, useCallback, useEffect, useState, type ReactNode } from "react";
import { CityWorld } from "./World";
import { GameUI } from "./GameUI";
import { useCityStore } from "./store";

class WorldErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <div className="fatal-state"><span>M</span><h1>Meridian Bay could not be loaded</h1><p>Refresh the page to retry loading the city assets.</p></div>;
    return this.props.children;
  }
}

export function CityGame({ seed }: { seed: number }) {
  const initialize = useCityStore((state) => state.initialize);
  const [ready, setReady] = useState(false);
  useEffect(() => initialize(seed), [initialize, seed]);
  const onReady = useCallback(() => window.setTimeout(() => setReady(true), 700), []);
  return (
    <main className="game-shell">
      <WorldErrorBoundary><CityWorld onReady={onReady} /></WorldErrorBoundary>
      <GameUI />
      <div className={`loading-screen ${ready ? "is-ready" : ""}`}>
        <div className="loading-brand"><span>M</span><h1>Meridian Bay</h1><p>Preparing the waterfront</p><i /></div>
      </div>
    </main>
  );
}
