"use client";

import { useState } from "react";
import {
  Briefcase,
  Building2,
  Camera,
  Crosshair,
  Landmark,
  MapPin,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Smile,
  Sun,
  Trash2,
  Users,
  Zap,
} from "lucide-react";
import { GAME_NAME } from "../constants";
import { useCityStore } from "../store";

const fmtMoney = (n: number) =>
  (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US");

export function TopBar() {
  const funds = useCityStore((s) => s.funds);
  const cashflow = useCityStore((s) => s.cashflow);
  const population = useCityStore((s) => s.population);
  const happiness = useCityStore((s) => s.happiness);
  const powerUsed = useCityStore((s) => s.powerUsed);
  const powerCap = useCityStore((s) => s.powerCap);
  const jobsFilled = useCityStore((s) => s.jobsFilled);
  const jobsTotal = useCityStore((s) => s.jobsTotal);
  const timeOfDay = useCityStore((s) => s.timeOfDay);
  const dayCount = useCityStore((s) => s.dayCount);
  const speed = useCityStore((s) => s.speed);
  const autoCycle = useCityStore((s) => s.autoCycle);
  const setSpeed = useCityStore((s) => s.setSpeed);
  const togglePause = useCityStore((s) => s.togglePause);
  const setTimeOfDay = useCityStore((s) => s.setTimeOfDay);
  const setAutoCycle = useCityStore((s) => s.setAutoCycle);
  const resetCamera = useCityStore((s) => s.resetCamera);
  const setResetOpen = useCityStore((s) => s.setResetOpen);
  const focusCamera = useCityStore((s) => s.focusCamera);
  const seed = useCityStore((s) => s.seed);

  const [bookmarksOpen, setBookmarksOpen] = useState(false);

  const net = cashflow.income - cashflow.expenses;
  const powerShort = powerUsed >= powerCap && powerCap > 0;
  const hour = Math.floor(timeOfDay);
  const minute = Math.floor((timeOfDay - hour) * 60);
  const isNight = timeOfDay < 5.8 || timeOfDay > 18.4;

  const bookmark = (name: string, target: [number, number], zoom: number) => (
    <button
      key={name}
      onClick={() => {
        focusCamera(target, zoom);
        setBookmarksOpen(false);
      }}
    >
      <MapPin size={13} /> {name}
    </button>
  );

  return (
    <header className="topbar panel">
      <div className="brand">
        <div className="brand-mark">
          <Landmark size={17} />
        </div>
        <div>
          <div className="brand-name">{GAME_NAME}</div>
          <div className="brand-sub">Bay District · Seed {seed}</div>
        </div>
      </div>

      <div className="stats">
        <div className="stat-chip" data-tip="City funds & net cash flow per cycle">
          <span className="icon" style={{ color: net >= 0 ? "#86efac" : "#fca5a5" }}>
            <Building2 size={15} />
          </span>
          <span className="value">{fmtMoney(funds)}</span>
          <span className={`sub ${net >= 0 ? "net-pos" : "net-neg"}`}>
            {net >= 0 ? "+" : ""}
            {Math.round(net)}/t
          </span>
        </div>

        <div className="stat-chip" data-tip="Population">
          <span className="icon" style={{ color: "#93c5fd" }}>
            <Users size={15} />
          </span>
          <span className="value">{population.toLocaleString()}</span>
        </div>

        <div className="stat-chip" data-tip="Jobs filled / total jobs">
          <span className="icon" style={{ color: "#fcd34d" }}>
            <Briefcase size={15} />
          </span>
          <span className="value">
            {jobsFilled}
            <span className="sub">/{jobsTotal}</span>
          </span>
        </div>

        <div className="stat-chip" data-tip="Resident happiness">
          <span className="icon" style={{ color: happiness >= 55 ? "#86efac" : "#fca5a5" }}>
            <Smile size={15} />
          </span>
          <span className="value">{Math.round(happiness)}%</span>
        </div>

        <div
          className={`stat-chip ${powerShort ? "warn" : ""}`}
          data-tip={powerShort ? "Power shortage! Build another plant" : "Power usage / capacity"}
        >
          <span className="icon" style={{ color: powerShort ? "#fca5a5" : "#fde047" }}>
            <Zap size={15} />
          </span>
          <span className="value">
            {powerUsed}
            <span className="sub">/{powerCap} MW</span>
          </span>
        </div>
      </div>

      <div className="controls">
        <div className="clock" data-tip="Time of day (drag slider to scrub)">
          {isNight ? <Moon size={14} color="#a5b4fc" /> : <Sun size={14} color="#fcd34d" />}
          <span>
            {String(hour).padStart(2, "0")}:{String(minute).padStart(2, "0")}
          </span>
          <span className="day-label">Day {dayCount}</span>
        </div>
        <input
          className="time-slider"
          type="range"
          min={0}
          max={24}
          step={0.25}
          value={timeOfDay}
          onChange={(e) => setTimeOfDay(Number(e.target.value))}
          data-tip="Scrub time of day"
        />
        <button
          className={`icon-btn ${autoCycle ? "active" : ""}`}
          onClick={() => setAutoCycle(!autoCycle)}
          data-tip={autoCycle ? "Auto day/night: on" : "Auto day/night: off"}
        >
          {autoCycle ? <Sun size={15} /> : <Moon size={15} />}
        </button>

        <div className="seg" data-tip="Simulation speed (Space to pause)">
          <button className={speed === 0 ? "active" : ""} onClick={togglePause}>
            {speed === 0 ? <Play size={13} /> : <Pause size={13} />}
          </button>
          {[1, 2, 3].map((s) => (
            <button key={s} className={speed === s ? "active" : ""} onClick={() => setSpeed(s)}>
              {s}x
            </button>
          ))}
        </div>

        <div className="popover-wrap">
          <button
            className={`icon-btn ${bookmarksOpen ? "active" : ""}`}
            onClick={() => setBookmarksOpen(!bookmarksOpen)}
            data-tip="Camera views"
          >
            <Camera size={15} />
          </button>
          {bookmarksOpen && (
            <div className="popover panel">
              {bookmark("Overview", [0.5, 1.8], 30)}
              {bookmark("Downtown", [1.5, -1.5], 52)}
              {bookmark("Residential West", [-4.5, -1], 52)}
              {bookmark("Industrial District", [8, -6.5], 52)}
              {bookmark("Waterfront", [-1, 5.5], 46)}
            </div>
          )}
        </div>
        <button className="icon-btn" onClick={resetCamera} data-tip="Reset camera (R)">
          <Crosshair size={15} />
        </button>
        <button className="icon-btn" onClick={() => setResetOpen(true)} data-tip="Reset city">
          <RotateCcw size={15} />
        </button>
      </div>
    </header>
  );
}

export function TrashIcon() {
  return <Trash2 size={15} />;
}
