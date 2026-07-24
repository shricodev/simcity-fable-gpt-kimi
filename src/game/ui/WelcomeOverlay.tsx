"use client";

import {
  Flag,
  Home,
  MousePointer2,
  Route,
  Smile,
  Zap,
} from "lucide-react";
import { GAME_NAME, TAGLINE } from "../constants";
import { useCityStore } from "../store";

export function WelcomeOverlay() {
  const open = useCityStore((s) => s.welcomeOpen);
  const setOpen = useCityStore((s) => s.setWelcomeOpen);
  const setTool = useCityStore((s) => s.setTool);

  if (!open) return null;

  const start = () => {
    setOpen(false);
    setTool("road");
  };

  return (
    <div className="welcome-backdrop">
      <div className="welcome-card panel">
        <div>
          <div className="welcome-title">{GAME_NAME}</div>
          <div className="welcome-tag">{TAGLINE} Your city is already alive — help it grow.</div>
        </div>

        <div className="welcome-tips">
          <div className="tip">
            <span className="tip-icon">
              <Route size={14} color="#cbd5e1" />
            </span>
            Expand outward — paint roads into open land
          </div>
          <div className="tip">
            <span className="tip-icon">
              <Home size={14} color="#86efac" />
            </span>
            Zone homes, shops and industry next to roads
          </div>
          <div className="tip">
            <span className="tip-icon">
              <Zap size={14} color="#fde047" />
            </span>
            Keep the grid ahead of demand with power plants
          </div>
          <div className="tip">
            <span className="tip-icon">
              <Smile size={14} color="#86efac" />
            </span>
            Balance jobs and housing — parks keep residents happy
          </div>
          <div className="tip">
            <span className="tip-icon">
              <MousePointer2 size={14} color="#7cc4ff" />
            </span>
            Right mouse drags to pan — scroll to zoom, WASD to glide
          </div>
        </div>

        <button className="btn-primary" onClick={start}>
          <Flag size={15} /> Start Building
        </button>

        <div className="welcome-hints">
          <span className="hint">
            <span className="kbd">1–9</span> tools
          </span>
          <span className="hint">
            <span className="kbd">Space</span> pause
          </span>
          <span className="hint">
            <span className="kbd">R</span> reset camera
          </span>
          <span className="hint">
            <span className="kbd">WASD</span> pan
          </span>
          <span className="hint">
            <span className="kbd">Esc</span> cancel
          </span>
        </div>
      </div>
    </div>
  );
}

export function ResetModal() {
  const open = useCityStore((s) => s.resetOpen);
  const setOpen = useCityStore((s) => s.setResetOpen);
  const resetCity = useCityStore((s) => s.resetCity);

  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div className="modal panel" onClick={(e) => e.stopPropagation()}>
        <h3>Reset {GAME_NAME}?</h3>
        <p>
          The city will return to its original founding state. All districts, roads and funds
          you have built will be lost. This cannot be undone.
        </p>
        <div className="modal-actions">
          <button className="btn-ghost" onClick={() => setOpen(false)}>
            Keep my city
          </button>
          <button className="btn-danger" onClick={resetCity}>
            Reset city
          </button>
        </div>
      </div>
    </div>
  );
}
