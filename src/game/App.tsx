"use client";

import {
  Component,
  Suspense,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useSearchParams } from "next/navigation";
import { CITY_NAME } from "./config/balance";
import { useGame } from "./state/store";
import { BootScreen } from "./ui/BootScreen";
import { EmergencyPanel, IntegrationHealthProbe } from "./ui/EmergencyPanel";
import { Inspector } from "./ui/Inspector";
import {
  Alerts,
  BudgetPanel,
  CameraViews,
  HoverReadout,
  ResetConfirm,
  WelcomePanel,
} from "./ui/Panels";
import { DemandPanel, Toolbar } from "./ui/Toolbar";
import { Toasts, useShortcuts } from "./ui/Toasts";
import { TopBar } from "./ui/TopBar";
import { CityCanvas } from "./three/CityCanvas";

class SceneBoundary extends Component<
  { children: ReactNode; onError: (message: string) => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    this.props.onError(error.message);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function App() {
  return (
    <Suspense fallback={<BootScreen />}>
      <Harborline />
    </Suspense>
  );
}

function Harborline() {
  const searchParams = useSearchParams();
  const init = useGame((s) => s.init);
  const terrainReady = useGame((s) => s.terrain.length > 0);
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);

  useShortcuts();

  useEffect(() => {
    const raw = searchParams.get("seed");
    const parsed = raw !== null ? Number.parseInt(raw, 10) : NaN;
    init(Number.isFinite(parsed) ? parsed : 42);
  }, [init, searchParams]);

  if (fatal) {
    return (
      <div className="hb-error">
        <div className="hb-panel" style={{ padding: 28, maxWidth: 460 }}>
          <div className="hb-welcome-title">{CITY_NAME} could not start</div>
          <div className="hb-welcome-sub" style={{ marginTop: 10 }}>
            The city models failed to load, so the map cannot be drawn.
          </div>
          <div
            className="hb-hints"
            style={{ marginTop: 14, fontFamily: "var(--hb-mono)" }}
          >
            {fatal}
          </div>
          <div style={{ marginTop: 20 }}>
            <button
              className="hb-btn hb-btn-primary"
              onClick={() => window.location.reload()}
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="hb-root">
      <div className="hb-canvas">
        {terrainReady && (
          <SceneBoundary onError={setFatal}>
            <CityCanvas onReady={() => setReady(true)} />
          </SceneBoundary>
        )}
      </div>

      {ready && (
        <>
          <div className="hb-hud">
            <TopBar />
            <div className="hb-bottom">
              <DemandPanel />
              <Toolbar />
            </div>
          </div>

          <CameraViews />

          <div className="hb-side">
            <Inspector />
            <Alerts />
            <EmergencyPanel />
            <BudgetPanel />
          </div>

          <IntegrationHealthProbe />

          <HoverReadout />
          <Toasts />
          <WelcomePanel />
          <ResetConfirm />
        </>
      )}

      <BootScreen
        hidden={ready}
        note={ready ? "Ready" : "Laying out the harbour district…"}
      />
    </div>
  );
}
