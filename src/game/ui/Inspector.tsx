"use client";

import {
  Activity,
  ArrowUpCircle,
  Coins,
  Factory,
  Flame,
  Home,
  Route,
  Store,
  Trees,
  Users,
  X,
  Zap,
} from "lucide-react";
import { BALANCE, COLORS } from "../constants";
import { useCityStore } from "../store";
import type { Building, ZoneTile } from "../types";
import { hasRoadAccess } from "../city/engine";

const KIND_COLORS: Record<string, string> = {
  residential: COLORS.residential,
  commercial: COLORS.commercial,
  industrial: COLORS.industrial,
  power: COLORS.power,
  fire: "#fca5a5",
  park: COLORS.park,
  civic: COLORS.civic,
};

const KIND_LABELS: Record<string, string> = {
  residential: "Residential",
  commercial: "Commercial",
  industrial: "Industrial",
  power: "Power Plant",
  fire: "Fire Station",
  park: "Park",
  civic: "Civic",
};

export function Inspector() {
  const selection = useCityStore((s) => s.selection);
  const select = useCityStore((s) => s.select);
  const buildings = useCityStore((s) => s.buildings);
  const zones = useCityStore((s) => s.zones);
  const roads = useCityStore((s) => s.roads);
  const powerUsed = useCityStore((s) => s.powerUsed);
  const powerCap = useCityStore((s) => s.powerCap);
  const demand = useCityStore((s) => s.demand);

  if (!selection) return null;

  if (selection.type === "building") {
    const b = buildings[selection.id];
    if (!b) return null;
    return (
      <div className="inspector panel">
        <BuildingInspector
          b={b}
          powerUsed={powerUsed}
          powerCap={powerCap}
          demand={demand}
          onClose={() => select(null)}
        />
      </div>
    );
  }

  if (selection.type === "zone") {
    const z = Object.values(zones).find((zz) => zz.id === selection.id);
    if (!z) return null;
    return (
      <div className="inspector panel">
        <ZoneInspector z={z} onClose={() => select(null)} />
      </div>
    );
  }

  const r = Object.values(roads).find((rr) => rr.id === selection.id);
  if (!r) return null;
  const dirs = [
    { bit: 1, label: "N" },
    { bit: 2, label: "E" },
    { bit: 4, label: "S" },
    { bit: 8, label: "W" },
  ];
  const degree = dirs.filter((d) => r.mask & d.bit);
  return (
    <div className="inspector panel">
      <div className="insp-head">
        <div className="insp-icon" style={{ background: "rgba(226,232,240,0.12)", color: "#e2e8f0" }}>
          <Route size={17} />
        </div>
        <div>
          <div className="insp-title">Road Segment</div>
          <div className="insp-sub">
            {degree.length === 4
              ? "Intersection"
              : degree.length === 3
                ? "T-Junction"
                : degree.length === 2
                  ? "Through Road"
                  : degree.length === 1
                    ? "Dead End"
                    : "Isolated"}
          </div>
        </div>
        <button className="insp-close" onClick={() => select(null)}>
          <X size={15} />
        </button>
      </div>

      <div className="chip-row">
        {dirs.map((d) => (
          <span key={d.label} className={`state-chip ${r.mask & d.bit ? "ok" : "neutral"}`}>
            {d.label} {r.mask & d.bit ? "✓" : "—"}
          </span>
        ))}
      </div>

      <div className="budget-rows">
        <div className="budget-row">
          <span>Upkeep</span>
          <b>${BALANCE.upkeep.road.toFixed(2)}/cycle</b>
        </div>
        <div className="budget-row">
          <span>Traffic</span>
          <b>{degree.length >= 3 ? "Busy" : degree.length === 2 ? "Moderate" : "Light"}</b>
        </div>
      </div>

      <div className="insp-note">
        Roads connect zones to the city network. Buildings need <b>road access</b> to develop
        and operate at full output.
      </div>
    </div>
  );
}

function BuildingInspector({
  b,
  powerUsed,
  powerCap,
  demand,
  onClose,
}: {
  b: Building;
  powerUsed: number;
  powerCap: number;
  demand: { r: number; c: number; i: number };
  onClose: () => void;
}) {
  const color = KIND_COLORS[b.kind];
  const icon =
    b.kind === "residential" ? <Home size={17} />
    : b.kind === "commercial" ? <Store size={17} />
    : b.kind === "industrial" ? <Factory size={17} />
    : b.kind === "power" ? <Zap size={17} />
    : b.kind === "fire" ? <Flame size={17} />
    : b.kind === "park" ? <Trees size={17} />
    : <Home size={17} />;

  const wide = b.w * b.d > 1;
  const wideMult = b.kind === "industrial" ? 1.7 : 1.8;
  const taxBase =
    b.kind === "residential"
      ? BALANCE.residential[b.level as 1 | 2].tax * (wide ? wideMult : 1)
      : b.kind === "commercial"
        ? BALANCE.commercial[b.level as 1 | 2].tax * (wide ? wideMult : 1)
        : b.kind === "industrial"
          ? BALANCE.industrial.tax * (wide ? wideMult : 1)
          : 0;
  const ratio =
    b.kind === "residential"
      ? b.occupancy / Math.max(1, b.capacity)
      : b.jobs > 0
        ? b.jobsFilled / b.jobs
        : 0;
  const taxNow = taxBase * ratio * (b.powered ? 1 : 0.25) * (b.roadAccess ? 1 : 0.5);

  const canUpgrade =
    b.level === 1 && (b.kind === "residential" || b.kind === "commercial");
  const upgradePct = canUpgrade
    ? Math.min(100, Math.round((b.age / BALANCE.upgrade.minAgeSeconds) * 100))
    : 0;

  return (
    <>
      <div className="insp-head">
        <div className="insp-icon" style={{ background: color + "22", color }}>
          {icon}
        </div>
        <div>
          <div className="insp-title">{b.name}</div>
          <div className="insp-sub">
            {KIND_LABELS[b.kind]}
            {wide ? " · Large Lot" : ""}
          </div>
        </div>
        {b.level > 1 && <span className="level-badge">Lvl {b.level}</span>}
        <button className="insp-close" onClick={onClose}>
          <X size={15} />
        </button>
      </div>

      {b.kind === "residential" && (
        <div className="meter-row">
          <div className="meter-head">
            <span style={{ display: "flex", gap: 4, alignItems: "center" }}>
              <Users size={11} /> Occupancy
            </span>
            <b>
              {Math.floor(b.occupancy)}/{b.capacity}
            </b>
          </div>
          <div className="meter-track">
            <div
              className="meter-fill"
              style={{ width: `${ratio * 100}%`, background: COLORS.residential }}
            />
          </div>
        </div>
      )}

      {(b.kind === "commercial" || b.kind === "industrial") && (
        <div className="meter-row">
          <div className="meter-head">
            <span>Jobs filled</span>
            <b>
              {b.jobsFilled}/{b.jobs}
            </b>
          </div>
          <div className="meter-track">
            <div
              className="meter-fill"
              style={{
                width: `${ratio * 100}%`,
                background: b.kind === "commercial" ? COLORS.commercial : COLORS.industrial,
              }}
            />
          </div>
        </div>
      )}

      {b.kind === "power" && (
        <div className="meter-row">
          <div className="meter-head">
            <span>City power</span>
            <b>
              {powerUsed}/{powerCap} MW
            </b>
          </div>
          <div className="meter-track">
            <div
              className="meter-fill"
              style={{
                width: `${Math.min(100, (powerUsed / Math.max(1, powerCap)) * 100)}%`,
                background: powerUsed >= powerCap ? COLORS.danger : COLORS.power,
              }}
            />
          </div>
        </div>
      )}

      <div className="chip-row">
        {b.kind !== "park" && (
          <span className={`state-chip ${b.powered ? "ok" : "bad"}`}>
            <Zap size={10} /> {b.powered ? "Powered" : "No power"}
          </span>
        )}
        {b.kind !== "park" && (
          <span className={`state-chip ${b.roadAccess ? "ok" : "bad"}`}>
            <Route size={10} /> {b.roadAccess ? "Road access" : "No road"}
          </span>
        )}
        {b.disasterStatus === "burning" && (
          <span className="state-chip bad">
            <Flame size={10} /> Burning
          </span>
        )}
        {b.disasterStatus === "damaged" && (
          <span className="state-chip bad">
            <Flame size={10} /> Damaged {Math.round(b.damage)}%
          </span>
        )}
        {b.disasterStatus === "threatened" && (
          <span className="state-chip bad">
            <Flame size={10} /> Threatened
          </span>
        )}
        {b.kind === "power" && (
          <span className="state-chip ok">
            <Activity size={10} /> Operational
          </span>
        )}
        {b.kind === "fire" && <span className="state-chip ok">Covering nearby homes</span>}
        {b.kind === "park" && <span className="state-chip ok">+Happiness nearby</span>}
      </div>

      {b.damage > 0 && (
        <div className="meter-row">
          <div className="meter-head">
            <span>Structural damage</span>
            <b>{Math.round(b.damage)}%</b>
          </div>
          <div className="meter-track">
            <div
              className="meter-fill"
              style={{ width: `${Math.min(100, b.damage)}%`, background: "#f87171" }}
            />
          </div>
          <div className="em-sub" style={{ fontSize: 10 }}>
            Output at {Math.round(b.outputMultiplier * 100)}% —{" "}
            {b.disasterStatus === "damaged" ? "repair crews restoring automatically" : "repairs pending"}
            {b.incidentId ? ` · ${b.incidentId}` : ""}
          </div>
        </div>
      )}

      <div className="budget-rows">
        {taxBase > 0 && (
          <div className="budget-row">
            <span style={{ display: "flex", gap: 5, alignItems: "center" }}>
              <Coins size={11} /> Tax contribution
            </span>
            <b>${taxNow.toFixed(1)}/cycle</b>
          </div>
        )}
        {(b.kind === "power" || b.kind === "fire" || b.kind === "park" || b.kind === "civic") && (
          <div className="budget-row">
            <span>Maintenance</span>
            <b>
              $
              {b.kind === "power"
                ? BALANCE.upkeep.power
                : b.kind === "fire"
                  ? BALANCE.upkeep.fire
                  : b.kind === "park"
                    ? BALANCE.upkeep.park
                    : BALANCE.upkeep.civic}
              /cycle
            </b>
          </div>
        )}
        {b.kind === "power" && (
          <div className="budget-row">
            <span>Capacity</span>
            <b>+{BALANCE.powerPlantCapacity} MW</b>
          </div>
        )}
      </div>

      {canUpgrade && (
        <div className="meter-row">
          <div className="meter-head">
            <span style={{ display: "flex", gap: 4, alignItems: "center" }}>
              <ArrowUpCircle size={11} /> Upgrade progress
            </span>
            <b>{upgradePct}%</b>
          </div>
          <div className="meter-track">
            <div
              className="meter-fill"
              style={{ width: `${upgradePct}%`, background: "#c4b5fd" }}
            />
          </div>
        </div>
      )}

      <div className="insp-note">
        {b.kind === "residential" &&
          (b.powered && b.roadAccess
            ? demand.r > 40
              ? "Strong housing demand — this home is filling quickly."
              : "Growth is steady. Parks and jobs keep residents happy."
            : "Connect power and roads so families can move in.")}
        {b.kind === "commercial" &&
          "Commercial zones thrive near population and steady power."}
        {b.kind === "industrial" &&
          "Industry brings jobs but nearby homes lose happiness."}
        {b.kind === "power" &&
          "Plants supply the whole city. Build another before demand exceeds capacity."}
        {b.kind === "fire" && "Station coverage improves safety and confidence in the district."}
        {b.kind === "park" && "Green space raises happiness for homes within its radius."}
        {b.kind === "civic" && "The heart of the city — a landmark for all citizens."}
      </div>
    </>
  );
}

function ZoneInspector({ z, onClose }: { z: ZoneTile; onClose: () => void }) {
  const roads = useCityStore((s) => s.roads);
  const powerUsed = useCityStore((s) => s.powerUsed);
  const powerCap = useCityStore((s) => s.powerCap);
  const demand = useCityStore((s) => s.demand);
  const color = KIND_COLORS[z.kind];
  const roadOk = hasRoadAccess(roads, z.x, z.y, 1, 1);
  const powerOk = powerUsed <= powerCap;
  const demandVal = z.kind === "residential" ? demand.r : z.kind === "commercial" ? demand.c : demand.i;
  const demandOk = demandVal > 15;

  return (
    <>
      <div className="insp-head">
        <div className="insp-icon" style={{ background: color + "22", color }}>
          {z.kind === "residential" ? <Home size={17} /> : z.kind === "commercial" ? <Store size={17} /> : <Factory size={17} />}
        </div>
        <div>
          <div className="insp-title">{KIND_LABELS[z.kind]} Zone</div>
          <div className="insp-sub">Awaiting development</div>
        </div>
        <button className="insp-close" onClick={onClose}>
          <X size={15} />
        </button>
      </div>

      <div className="meter-row">
        <div className="meter-head">
          <span>Development</span>
          <b>{Math.round(z.progress * 100)}%</b>
        </div>
        <div className="meter-track">
          <div className="meter-fill" style={{ width: `${z.progress * 100}%`, background: color }} />
        </div>
      </div>

      <div className="chip-row">
        <span className={`state-chip ${roadOk ? "ok" : "bad"}`}>
          <Route size={10} /> Road {roadOk ? "✓" : "✗"}
        </span>
        <span className={`state-chip ${powerOk ? "ok" : "bad"}`}>
          <Zap size={10} /> Power {powerOk ? "✓" : "✗"}
        </span>
        <span className={`state-chip ${demandOk ? "ok" : "bad"}`}>
          <Activity size={10} /> Demand {Math.round(demandVal)}%
        </span>
      </div>

      <div className="insp-note">
        {!roadOk
          ? "This lot needs a road connection before construction can begin."
          : !powerOk
            ? "The grid is at capacity — build another power plant."
            : !demandOk
              ? `City ${z.kind} demand is low. Grow population and jobs first.`
              : "Construction crews are on the way."}
      </div>
    </>
  );
}
