"use client";

import { Flame, Hammer, Wrench, X } from "lucide-react";
import { GRID } from "@/config/constants";
import { BALANCE } from "@/config/balance";
import { DISASTER } from "@/config/disasters";
import { getAsset } from "@/data/catalog";
import { KIND_LABEL, maintenanceOf, taxOf } from "@/lib/buildings";
import { repairBuilding } from "@/systems/disasters/fire";
import { getCars } from "@/systems/traffic";
import { commitBulldoze } from "@/systems/placement";
import { useGameStore } from "@/store/gameStore";
import { useIncidentStore } from "@/store/incidentStore";

function Row({ label, value, cls }: { label: string; value: string; cls?: string }) {
  return (
    <div className="insp-row">
      <span>{label}</span>
      <span className={cls}>{value}</span>
    </div>
  );
}

function StatusPill({ ok, good, bad }: { ok: boolean; good: string; bad: string }) {
  return <span className={`pill ${ok ? "pill--good" : "pill--bad"}`}>{ok ? good : bad}</span>;
}

export default function InspectorPanel() {
  const selectedRoad = useGameStore((s) => s.selectedRoad);
  const building = useGameStore((s) => (s.selectedId ? s.buildings[s.selectedId] : undefined));
  const tiles = useGameStore((s) => s.tiles);
  const select = useGameStore((s) => s.select);
  const cash = useGameStore((s) => s.cash);
  const activeIncident = useIncidentStore((s) => s.active);

  if (!building && selectedRoad === null) return null;

  if (building) {
    const b = building;
    const asset = getAsset(b.assetId);
    const name = b.kind === "park" ? "City Park" : b.kind === "power" ? "Coal Power Plant" : b.kind === "fire" ? "Fire Station No. 1" : (asset?.name ?? KIND_LABEL[b.kind]);
    const tax = taxOf(b.kind, b.level);
    const maint = maintenanceOf(b.kind);
    const isZone = b.kind === "residential" || b.kind === "commercial" || b.kind === "industrial";

    return (
      <aside className="inspector">
        <div className="insp-head">
          <div>
            <h3>{name}</h3>
            <span className={`insp-kind insp-kind--${b.kind}`}>{KIND_LABEL[b.kind]}</span>
          </div>
          <button className="hud-btn" onClick={() => select(null, null)} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        {isZone && (
          <>
            <Row label="Level" value={`${b.level} ${b.level === 2 ? "★" : ""}`} />
            <Row
              label={b.kind === "residential" ? "Residents" : "Jobs filled"}
              value={`${Math.round(b.occupancy)} / ${b.capacity}`}
            />
            <div className="insp-bar">
              <div className="insp-bar-fill" style={{ width: `${(b.occupancy / Math.max(b.capacity, 1)) * 100}%` }} />
            </div>
          </>
        )}

        <div className="insp-pills">
          <StatusPill ok={b.powered} good="Powered" bad="No power" />
          <StatusPill ok={b.hasRoadAccess} good="Road access" bad="No road access" />
          {b.status === "burning" && (
            <span className="pill pill--bad">
              <Flame size={11} style={{ marginRight: 3 }} />
              On fire
            </span>
          )}
          {b.status === "damaged" && <span className="pill pill--bad">Fire damaged</span>}
        </div>

        {b.status !== "ok" && (
          <>
            <Row label="Structural damage" value={`${Math.round(b.damage * 100)}%`} cls="stat--bad" />
            <Row
              label="Output"
              value={b.status === "burning" ? "Offline" : `${Math.round((1 - b.damage) * 100)}%`}
              cls={b.status === "burning" ? "stat--bad" : "stat--warn"}
            />
            {activeIncident && activeIncident.affectedBuildingIds.includes(b.id) && (
              <Row label="Incident" value={activeIncident.id} />
            )}
            {b.status === "damaged" && (
              <p className="insp-note">Recovering slowly on its own — or fund repairs to restore it now.</p>
            )}
          </>
        )}

        {b.status === "damaged" && (
          <button
            className="btn btn--primary btn--wide"
            disabled={cash < Math.ceil(b.damage * DISASTER.fire.repairCostPerDamage)}
            onClick={() => repairBuilding(b.id)}
          >
            <Wrench size={14} /> Fund repairs (${Math.ceil(b.damage * DISASTER.fire.repairCostPerDamage).toLocaleString()})
          </button>
        )}

        {tax > 0 && <Row label="Tax income" value={`+$${tax}/cycle`} cls="stat--good" />}
        {maint > 0 && <Row label="Maintenance" value={`-$${maint}/cycle`} cls="stat--bad" />}
        {b.kind === "power" && (
          <Row label="Capacity" value={`${BALANCE.powerPlantCapacity} MW`} cls="stat--good" />
        )}
        {b.kind === "fire" && <Row label="Coverage" value={`${BALANCE.fireCoverageRadius} tiles`} />}
        {b.kind === "park" && <Row label="Happiness aura" value={`${BALANCE.parkCoverageRadius} tiles`} cls="stat--good" />}
        {b.kind === "industrial" && <Row label="Local effect" value="Lowers nearby happiness" cls="stat--warn" />}
        {isZone && b.kind !== "industrial" && b.level === 1 && (
          <p className="insp-note">Upgrades with high occupancy, happiness over {BALANCE.upgrade.minHappiness}% and strong demand.</p>
        )}

        <button
          className="btn btn--danger btn--wide"
          onClick={() => {
            commitBulldoze(b.x, b.z);
            select(null, null);
          }}
        >
          <Hammer size={14} /> Demolish (${BALANCE.bulldozeFee})
        </button>
      </aside>
    );
  }

  // Road inspector
  const t = tiles[selectedRoad!];
  if (!t || t.kind !== "road") return null;
  const dirs = [
    t.roadMask & 1 ? "North" : null,
    t.roadMask & 2 ? "East" : null,
    t.roadMask & 4 ? "South" : null,
    t.roadMask & 8 ? "West" : null,
  ].filter(Boolean);
  const traffic = getCars().filter((c) => c.active && c.path.includes(selectedRoad!)).length;

  return (
    <aside className="inspector">
      <div className="insp-head">
        <div>
          <h3>{t.roundabout ? "Roundabout" : "City Street"}</h3>
          <span className="insp-kind insp-kind--road">Road</span>
        </div>
        <button className="hud-btn" onClick={() => select(null, null)} aria-label="Close">
          <X size={15} />
        </button>
      </div>
      <Row label="Location" value={`${selectedRoad! % GRID}, ${Math.floor(selectedRoad! / GRID)}`} />
      <Row label="Connections" value={dirs.length ? dirs.join(", ") : "None"} />
      <Row label="Traffic" value={traffic === 0 ? "Quiet" : traffic < 3 ? "Light" : traffic < 6 ? "Busy" : "Heavy"} />
      <Row label="Maintenance" value={`-$${BALANCE.maintenance.road}/cycle`} cls="stat--bad" />
      <p className="insp-note">Zones develop within {BALANCE.roadAccessRadius} tiles of a road.</p>
    </aside>
  );
}
