"use client";

import {
  Briefcase,
  Landmark,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Smile,
  Sun,
  TrendingDown,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { CITY_NAME } from "@/config/constants";
import { cameraBus } from "@/lib/cameraBus";
import { dayClock } from "@/systems/dayClock";
import { resetGame } from "@/systems/gameControl";
import { useGameStore } from "@/store/gameStore";
import ConfirmDialog from "@/components/ui/ConfirmDialog";

function formatClock(h: number) {
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  const ampm = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${mm.toString().padStart(2, "0")} ${ampm}`;
}

function HappinessFace({ value }: { value: number }) {
  const cls = value >= 70 ? "stat--good" : value >= 45 ? "stat--warn" : "stat--bad";
  return (
    <span className={`hud-stat ${cls}`} title="Citizen happiness">
      <Smile size={15} />
      {Math.round(value)}%
    </span>
  );
}

export default function HUD() {
  const cash = useGameStore((s) => s.cash);
  const population = useGameStore((s) => s.population);
  const jobs = useGameStore((s) => s.jobs);
  const jobCapacity = useGameStore((s) => s.jobCapacity);
  const happiness = useGameStore((s) => s.happiness);
  const happinessFactors = useGameStore((s) => s.happinessFactors);
  const power = useGameStore((s) => s.power);
  const netIncome = useGameStore((s) => s.netIncome);
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const day = useGameStore((s) => s.day);
  const speed = useGameStore((s) => s.speed);
  const setSpeed = useGameStore((s) => s.setSpeed);
  const autoDayNight = useGameStore((s) => s.autoDayNight);
  const setAutoDayNight = useGameStore((s) => s.setAutoDayNight);
  const [confirmReset, setConfirmReset] = useState(false);

  const powerPct = power.capacity > 0 ? Math.min(100, (power.usage / power.capacity) * 100) : 100;
  const powerBad = power.usage > power.capacity;
  const night = timeOfDay < 6 || timeOfDay >= 19.5;

  return (
    <>
      <header className="hud">
        <div className="hud-brand">
          <Landmark size={18} />
          <span>{CITY_NAME}</span>
        </div>

        <div className="hud-stats">
          <span className="hud-stat hud-cash" title="City funds">
            ${Math.round(cash).toLocaleString()}
          </span>
          <span className="hud-stat" title="Population">
            <Users size={15} />
            {population.toLocaleString()}
          </span>
          <span className="hud-stat" title="Jobs filled / job capacity">
            <Briefcase size={15} />
            {jobs.toLocaleString()}/{jobCapacity.toLocaleString()}
          </span>
          <span className="hud-happy">
            <HappinessFace value={happiness} />
            {happinessFactors.length > 0 && (
              <div className="hud-tooltip">
                {happinessFactors.map((f, i) => (
                  <div key={i} className={f.delta >= 0 ? "stat--good" : "stat--bad"}>
                    {f.delta >= 0 ? "+" : ""}
                    {f.delta} {f.label}
                  </div>
                ))}
              </div>
            )}
          </span>
          <span className={`hud-stat hud-power ${powerBad ? "stat--bad" : ""}`} title="Power usage / capacity">
            <Zap size={15} />
            <span className="power-bar">
              <span className={`power-bar-fill ${powerBad ? "power-bar-fill--over" : ""}`} style={{ width: `${powerPct}%` }} />
            </span>
            {power.usage}/{power.capacity} MW
          </span>
          <span className={`hud-stat ${netIncome >= 0 ? "stat--good" : "stat--bad"}`} title="Net income per cycle">
            {netIncome >= 0 ? <TrendingUp size={15} /> : <TrendingDown size={15} />}
            {netIncome >= 0 ? "+" : "−"}${Math.abs(netIncome).toLocaleString()}
          </span>
        </div>

        <div className="hud-right">
          <span className="hud-clock" title={`Day ${day}`}>
            Day {day} · {formatClock(timeOfDay)}
          </span>
          <button
            className={`hud-btn ${!autoDayNight ? "hud-btn--active" : ""}`}
            title={autoDayNight ? "Switch to manual night" : "Resume day cycle"}
            onClick={() => {
              if (autoDayNight) {
                setAutoDayNight(false);
                dayClock.set(night ? 13 : 22.5);
              } else {
                setAutoDayNight(true);
              }
            }}
          >
            {night ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <div className="hud-speed">
            <button className={`hud-btn ${speed === 0 ? "hud-btn--active" : ""}`} title="Pause (Space)" onClick={() => setSpeed(0)}>
              <Pause size={14} />
            </button>
            {[1, 2, 3].map((sp) => (
              <button
                key={sp}
                className={`hud-btn ${speed === sp ? "hud-btn--active" : ""}`}
                title={sp === 1 ? "Normal speed" : sp === 2 ? "Fast" : "Very fast"}
                onClick={() => setSpeed(sp as 1 | 2 | 3)}
              >
                {sp === 1 ? <Play size={14} /> : <span className="speed-label">{sp}×</span>}
              </button>
            ))}
          </div>
          <button className="hud-btn" title="Reset camera (R)" onClick={() => (cameraBus.preset = "overview")}>
            <RotateCcw size={15} />
          </button>
          <button className="hud-btn hud-btn--danger" title="Reset city" onClick={() => setConfirmReset(true)}>
            Reset
          </button>
        </div>
      </header>

      {confirmReset && (
        <ConfirmDialog
          title="Reset Rivermont?"
          body="This clears everything you have built and restores the original city. This cannot be undone."
          confirmLabel="Reset city"
          onConfirm={() => {
            resetGame();
            setConfirmReset(false);
          }}
          onCancel={() => setConfirmReset(false)}
        />
      )}
    </>
  );
}
