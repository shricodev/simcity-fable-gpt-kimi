"use client";

import { X } from "lucide-react";
import {
  BULLDOZE,
  CAPACITY,
  COSTS,
  FIRE_STATION,
  GROWTH,
  HAPPINESS,
  POWER_PLANT_CAPACITY,
  TAX,
  UPKEEP,
  formatMoney,
} from "../config/balance";
import { assetDef } from "../assets/useAssets";
import { ZONE_COLORS } from "../config/theme";
import { buildingPower, isZone } from "../sim/tick";
import { ROAD_TILE_LOOKUP } from "../sim/roadGraph";
import { useGame } from "../state/store";
import type { Building, RoadTile } from "../state/types";

function Row({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad" | "warn" | "dim";
}) {
  return (
    <div className="hb-row">
      <span className="hb-row-key">{label}</span>
      <span className={`hb-row-val${tone ? ` ${tone}` : ""}`}>{value}</span>
    </div>
  );
}

function Meter({
  label,
  value,
  max,
  color,
  suffix,
  readout,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
  suffix?: string;
  /** Overrides the default "value / max" text. */
  readout?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="hb-row hb-meter-row">
      <div style={{ width: "100%" }}>
        <div className="hb-meter-head">
          <span className="hb-row-key">{label}</span>
          <span className="hb-row-val">
            {readout ??
              `${Math.round(value)} / ${Math.round(max)}${suffix ?? ""}`}
          </span>
        </div>
        <div className="hb-meter">
          <div
            className="hb-meter-fill"
            style={{ width: `${pct}%`, background: color }}
          />
        </div>
      </div>
    </div>
  );
}

const KIND_LABEL: Record<string, string> = {
  residential: "Residential",
  commercial: "Commercial",
  industrial: "Industrial",
  park: "Park",
  power: "Power Plant",
  fire: "Fire Station",
  civic: "Civic Landmark",
};

const DIRECTIONS = ["North", "East", "South", "West"];

export function Inspector() {
  const selection = useGame((s) => s.selection);
  const setSelection = useGame((s) => s.setSelection);
  const buildings = useGame((s) => s.buildings);
  const roads = useGame((s) => s.roads);
  const stats = useGame((s) => s.stats);
  const power = useGame((s) => s.power);
  // Re-read on every sim tick so occupancy stays live while a panel is open.
  useGame((s) => s.simVersion);

  if (!selection) return null;

  if (selection.type === "road") {
    // Road ids are `r:x,z`; the map is keyed on `x,z`.
    const road = roads.get(selection.id.slice(2));
    if (!road) return null;
    return <RoadCard road={road} onClose={() => setSelection(null)} />;
  }

  const building = buildings.get(selection.id);
  if (!building) return null;

  return (
    <BuildingCard
      building={building}
      onClose={() => setSelection(null)}
      cityHappiness={stats.happiness}
      powerCapacity={power.capacity}
      powerUsage={power.usage}
    />
  );
}

function StatusChip({ building }: { building: Building }) {
  if (building.status === "burning") {
    return (
      <span className="hb-chip" style={{ color: "var(--hb-crit)" }}>
        On fire
      </span>
    );
  }
  if (building.status === "closed") {
    return (
      <span className="hb-chip" style={{ color: "var(--hb-crit)" }}>
        Closed — under repair
      </span>
    );
  }
  if (building.status === "damaged") {
    return (
      <span className="hb-chip" style={{ color: "var(--hb-warn)" }}>
        Damaged — reduced output
      </span>
    );
  }
  if (building.status === "threatened") {
    return (
      <span className="hb-chip" style={{ color: "var(--hb-warn)" }}>
        Threatened by fire
      </span>
    );
  }
  if (building.status === "zoned") {
    return (
      <span className="hb-chip" style={{ color: "var(--hb-warn)" }}>
        Awaiting development
      </span>
    );
  }
  if (!building.powered) {
    return (
      <span className="hb-chip" style={{ color: "var(--hb-crit)" }}>
        No power
      </span>
    );
  }
  if (!building.roadAccess) {
    return (
      <span className="hb-chip" style={{ color: "var(--hb-crit)" }}>
        No road access
      </span>
    );
  }
  return (
    <span className="hb-chip" style={{ color: "var(--hb-res)" }}>
      Operational
    </span>
  );
}

function BuildingCard({
  building: b,
  onClose,
  cityHappiness,
  powerCapacity,
  powerUsage,
}: {
  building: Building;
  onClose: () => void;
  cityHappiness: number;
  powerCapacity: number;
  powerUsage: number;
}) {
  const bulldoze = useGame((s) => s.bulldoze);
  const zone = isZone(b.kind);
  const name = b.assetId
    ? assetDef(b.assetId).name
    : b.kind === "power"
      ? "Power Plant"
      : b.kind === "fire"
        ? "Fire Station"
        : b.kind === "park"
          ? "Neighbourhood Park"
          : `${KIND_LABEL[b.kind]} Lot`;

  const occupancyLabel = b.kind === "residential" ? "Residents" : "Jobs filled";
  const taxRate = zone ? TAX[b.kind as "residential"] : 0;
  const income = zone && b.powered && b.roadAccess ? b.occupancy * taxRate : 0;

  const upgradeReady =
    zone &&
    b.level === 1 &&
    b.status === "operational" &&
    b.footprint[0] === 1 &&
    b.footprint[1] === 1;
  const upgradeProgress = upgradeReady
    ? Math.min(1, b.ageTicks / GROWTH.upgradeMinAgeTicks)
    : 0;

  return (
    <div className="hb-panel hb-card">
      <div className="hb-card-head">
        <div style={{ minWidth: 0 }}>
          <div className="hb-card-title">{name}</div>
          <div className="hb-card-sub">
            <span style={{ color: ZONE_COLORS[b.kind] ?? "var(--hb-text-dim)" }}>
              {KIND_LABEL[b.kind]}
            </span>
            {zone && ` · Level ${b.level}`} · Tile {b.origin.x}, {b.origin.z}
          </div>
        </div>
        <button className="hb-close" onClick={onClose} aria-label="Close inspector">
          <X size={15} />
        </button>
      </div>

      <div style={{ marginBottom: 10 }}>
        <StatusChip building={b} />
      </div>

      <DisasterRows building={b} />

      <div className="hb-rows">
        {b.status === "zoned" ? (
          <>
            <Row
              label="Road access"
              value={b.roadAccess ? "Connected" : "Missing"}
              tone={b.roadAccess ? "good" : "bad"}
            />
            <Row
              label="Power"
              value={b.powered ? "Available" : "Unavailable"}
              tone={b.powered ? "good" : "bad"}
            />
            <Row
              label="Develops in"
              value={
                b.roadAccess && b.powered
                  ? `${Math.max(0, b.developTicks)} tick${b.developTicks === 1 ? "" : "s"}`
                  : "Blocked"
              }
              tone={b.roadAccess && b.powered ? "dim" : "warn"}
            />
            <Row
              label="Will hold"
              value={`${CAPACITY[b.kind as "residential"][0]} ${
                b.kind === "residential" ? "residents" : "jobs"
              }`}
              tone="dim"
            />
          </>
        ) : zone ? (
          <>
            <Meter
              label={occupancyLabel}
              value={b.occupancy}
              max={b.capacity}
              color={ZONE_COLORS[b.kind]}
            />
            <Row
              label="Road access"
              value={b.roadAccess ? "Connected" : "Missing"}
              tone={b.roadAccess ? "good" : "bad"}
            />
            <Row
              label="Power draw"
              value={`${buildingPower(b)} MW`}
              tone={b.powered ? "dim" : "bad"}
            />
            <Row
              label="Tax contribution"
              value={`${formatMoney(income)} / tick`}
              tone={income > 0 ? "good" : "dim"}
            />
            {b.kind === "industrial" && (
              <Row
                label="Local effect"
                value={`−${HAPPINESS.industrialPenaltyPer.toFixed(1)} happiness within ${HAPPINESS.industrialRadius} tiles`}
                tone="warn"
              />
            )}
            {upgradeReady ? (
              <Meter
                label="Upgrade progress"
                value={upgradeProgress * 100}
                max={100}
                color="var(--hb-accent)"
                readout={`${Math.round(upgradeProgress * 100)}%`}
              />
            ) : (
              b.level === 2 && (
                <Row label="Development" value="Fully upgraded" tone="good" />
              )
            )}
            {upgradeReady && (
              <Row
                label="Upgrade needs"
                value={`${Math.round(GROWTH.upgradeMinOccupancy * 100)}% full · ${GROWTH.upgradeMinHappiness}% happy`}
                tone={
                  cityHappiness >= GROWTH.upgradeMinHappiness ? "dim" : "warn"
                }
              />
            )}
          </>
        ) : b.kind === "power" ? (
          <>
            <Meter
              label="Citywide load"
              value={powerUsage}
              max={powerCapacity}
              color="var(--hb-power)"
              readout={`${Math.round(powerUsage)} / ${Math.round(powerCapacity)} MW`}
            />
            <Row label="This plant supplies" value={`${POWER_PLANT_CAPACITY} MW`} />
            <Row
              label="Status"
              value={powerUsage > powerCapacity ? "Overloaded" : "Nominal"}
              tone={powerUsage > powerCapacity ? "bad" : "good"}
            />
            <Row label="Maintenance" value={`${formatMoney(UPKEEP.power)} / tick`} />
          </>
        ) : b.kind === "fire" ? (
          <>
            <Row label="Coverage radius" value={`${FIRE_STATION.coverageRadius} tiles`} />
            <Row
              label="Power draw"
              value={`${buildingPower(b)} MW`}
              tone={b.powered ? "dim" : "bad"}
            />
            <Row label="Maintenance" value={`${formatMoney(UPKEEP.fire)} / tick`} />
            <Row
              label="Road access"
              value={b.roadAccess ? "Connected" : "Missing"}
              tone={b.roadAccess ? "good" : "bad"}
            />
          </>
        ) : b.kind === "park" ? (
          <>
            <Row
              label="Happiness bonus"
              value={`up to +${HAPPINESS.parkBonusPer.toFixed(1)}`}
              tone="good"
            />
            <Row label="Coverage radius" value={`${HAPPINESS.parkRadius} tiles`} />
            <Row label="Maintenance" value={`${formatMoney(UPKEEP.park)} / tick`} />
          </>
        ) : (
          <>
            <Row label="Founded with the city" value="Landmark" tone="dim" />
            <Row
              label="Power draw"
              value={`${buildingPower(b)} MW`}
              tone={b.powered ? "dim" : "bad"}
            />
            <Row label="Maintenance" value={`${formatMoney(UPKEEP.civic)} / tick`} />
          </>
        )}
      </div>

      {b.kind !== "civic" && (
        <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
          <button
            className="hb-btn hb-btn-ghost"
            onClick={() => bulldoze(b.origin.x, b.origin.z)}
          >
            Demolish · refund {formatMoney(COSTS[b.kind] * BULLDOZE.refund)}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Condition readout for a building caught up in an incident. Renders nothing at all
 * for a healthy building, so the inspector stays uncluttered in normal play.
 */
function DisasterRows({ building: b }: { building: Building }) {
  const damage = Math.max(0, Math.min(1, 1 - b.integrity));
  const affected =
    b.status === "burning" ||
    b.status === "damaged" ||
    b.status === "closed" ||
    b.status === "threatened" ||
    damage > 0.005;

  if (!affected) return null;

  return (
    <div
      style={{
        marginBottom: 10,
        paddingBottom: 8,
        borderBottom: "1px solid var(--hb-line)",
      }}
    >
      <div className="hb-row hb-meter-row">
        <div style={{ width: "100%" }}>
          <div className="hb-meter-head">
            <span className="hb-row-key">Structural damage</span>
            <span className="hb-row-val bad">{Math.round(damage * 100)}%</span>
          </div>
          <div className="hb-damage-bar">
            <div className="hb-damage-fill" style={{ width: `${damage * 100}%` }} />
          </div>
        </div>
      </div>

      <div className="hb-rows">
        <Row
          label="Output"
          value={`${Math.round(b.outputMultiplier * 100)}% of normal`}
          tone={b.outputMultiplier >= 0.99 ? "good" : b.outputMultiplier > 0 ? "warn" : "bad"}
        />
        {b.temporarilyUninhabitable && (
          <Row label="Occupants" value="Displaced" tone="bad" />
        )}
        {b.repairSecondsLeft > 0 && (
          <Row
            label="Repairs"
            value={`${Math.ceil(b.repairSecondsLeft)}s remaining`}
            tone="warn"
          />
        )}
        {b.incidentId && (
          <div className="hb-row">
            <span className="hb-row-key">Incident</span>
            <span
              className="hb-row-val"
              style={{ fontFamily: "var(--hb-mono)", fontSize: 10.5 }}
            >
              {b.incidentId}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function RoadCard({ road, onClose }: { road: RoadTile; onClose: () => void }) {
  const bulldoze = useGame((s) => s.bulldoze);
  const connections = DIRECTIONS.filter((_, i) => road.mask & (1 << i));
  const piece = ROAD_TILE_LOOKUP[road.mask] ?? ROAD_TILE_LOOKUP[0];
  const trafficPct = Math.round(Math.min(1, road.traffic) * 100);

  return (
    <div className="hb-panel hb-card">
      <div className="hb-card-head">
        <div style={{ minWidth: 0 }}>
          <div className="hb-card-title">Street</div>
          <div className="hb-card-sub">
            <span style={{ color: ZONE_COLORS.road }}>Road network</span> · Tile{" "}
            {road.x}, {road.z}
          </div>
        </div>
        <button className="hb-close" onClick={onClose} aria-label="Close inspector">
          <X size={15} />
        </button>
      </div>

      <div className="hb-rows">
        {road.blocked && (
          <Row
            label="Status"
            value={
              road.blockedReason === "flood"
                ? "Flooded — closed to traffic"
                : "Closed for emergency response"
            }
            tone="bad"
          />
        )}
        <Row label="Layout" value={piece.asset.replace("road-", "").replace(/-/g, " ")} />
        <Row
          label="Connects"
          value={connections.length ? connections.join(", ") : "Isolated"}
          tone={connections.length ? undefined : "warn"}
        />
        <Meter
          label="Traffic"
          value={trafficPct}
          max={100}
          color="var(--hb-com)"
          readout={
            trafficPct > 66 ? "Busy" : trafficPct > 33 ? "Moderate" : "Quiet"
          }
        />
        <Row label="Maintenance" value={`${formatMoney(UPKEEP.road)} / tick`} />
        <Row label="Gives road access to" value="Adjacent tiles" tone="dim" />
      </div>

      <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
        <button
          className="hb-btn hb-btn-ghost"
          onClick={() => bulldoze(road.x, road.z)}
        >
          Demolish · {formatMoney(BULLDOZE.roadFee)}
        </button>
      </div>
    </div>
  );
}
