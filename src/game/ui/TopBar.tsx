"use client";

import { Briefcase, Coins, Pause, Smile, Users, Zap } from "lucide-react";
import {
  CITY_NAME,
  CITY_TAGLINE,
  SPEEDS,
  formatCompact,
  formatMoney,
} from "../config/balance";
import { useGame } from "../state/store";

function Stat({
  icon,
  color,
  value,
  note,
  noteTone,
}: {
  icon: React.ReactNode;
  color: string;
  value: string;
  note: string;
  noteTone?: "up" | "down" | "warn";
}) {
  return (
    <div className="hb-stat">
      <div className="hb-stat-icon" style={{ color }}>
        {icon}
      </div>
      <div className="hb-stat-body">
        <div className="hb-stat-value">{value}</div>
        <div className={`hb-stat-note${noteTone ? ` ${noteTone}` : ""}`}>{note}</div>
      </div>
    </div>
  );
}

function happinessMood(value: number): string {
  if (value >= 82) return "Thriving";
  if (value >= 68) return "Content";
  if (value >= 52) return "Restless";
  if (value >= 35) return "Unhappy";
  return "In revolt";
}

export function TopBar() {
  const funds = useGame((s) => s.economy.funds);
  const net = useGame((s) => s.economy.net);
  const stats = useGame((s) => s.stats);
  const power = useGame((s) => s.power);
  const hour = useGame((s) => s.time.hour);
  const day = useGame((s) => s.time.day);
  const speed = useGame((s) => s.time.speed);
  const setSpeed = useGame((s) => s.setSpeed);

  const hh = Math.floor(hour);
  const mm = Math.floor((hour - hh) * 60);
  const clock = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;

  const powerPct =
    power.capacity > 0 ? Math.round((power.usage / power.capacity) * 100) : 0;
  const jobsFree = Math.max(0, stats.jobs - stats.jobsFilled);

  return (
    <div className="hb-top">
      <div className="hb-panel hb-brand">
        <div className="hb-brand-name">{CITY_NAME}</div>
        <div className="hb-brand-sub">{CITY_TAGLINE}</div>
      </div>

      <div className="hb-panel hb-stats">
        <Stat
          icon={<Coins size={15} strokeWidth={2.2} />}
          color="var(--hb-cash)"
          value={formatMoney(funds)}
          note={`${net >= 0 ? "+" : ""}${formatMoney(net)} / tick`}
          noteTone={net >= 0 ? "up" : "down"}
        />
        <Stat
          icon={<Users size={15} strokeWidth={2.2} />}
          color="var(--hb-res)"
          value={formatCompact(stats.population)}
          note={`${formatCompact(stats.housing)} homes`}
        />
        <Stat
          icon={<Briefcase size={15} strokeWidth={2.2} />}
          color="var(--hb-com)"
          value={formatCompact(stats.jobsFilled)}
          note={jobsFree > 0 ? `${formatCompact(jobsFree)} vacancies` : "No vacancies"}
          noteTone={stats.unemployment > 0.15 ? "warn" : undefined}
        />
        <Stat
          icon={<Smile size={15} strokeWidth={2.2} />}
          color="var(--hb-happy)"
          value={`${Math.round(stats.happiness)}%`}
          note={happinessMood(stats.happiness)}
          noteTone={stats.happiness < 50 ? "warn" : undefined}
        />
        <Stat
          icon={<Zap size={15} strokeWidth={2.2} />}
          color="var(--hb-power)"
          value={`${Math.round(power.usage)} / ${Math.round(power.capacity)}`}
          note={power.shortage ? `${power.unpowered} dark` : `${powerPct}% load`}
          noteTone={power.shortage ? "down" : powerPct > 88 ? "warn" : undefined}
        />
      </div>

      <div className="hb-panel hb-clock">
        <div className="hb-clock-read">
          <div className="hb-clock-time">{clock}</div>
          <div className="hb-clock-day">Day {day}</div>
        </div>
        <div className="hb-speeds">
          {SPEEDS.map((s) => (
            <button
              key={s.id}
              className="hb-speed"
              data-active={speed === s.id}
              onClick={() => setSpeed(s.id)}
              title={s.id === "pause" ? "Pause (Space)" : `${s.label} speed`}
              aria-label={s.id === "pause" ? "Pause simulation" : `Speed ${s.label}`}
            >
              {s.id === "pause" ? <Pause size={12} fill="currentColor" /> : s.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
