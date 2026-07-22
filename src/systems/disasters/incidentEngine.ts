/**
 * Public facade of the disaster system. One major incident at a time;
 * runDisasterTick is called every frame from SimulationLoop with simDt.
 */
import { resetFire, startFireIncident, tickFire } from "@/systems/disasters/fire";
import { resetDisasterFx } from "@/systems/disasters/fx";
import { startRainIncident, tickRain } from "@/systems/disasters/rain";
import { engine, syncUI } from "@/systems/disasters/state";
import { resetEmergency } from "@/systems/disasters/emergencyVehicle";
import { clearReporterQueue } from "@/systems/reporting/reporter";
import { useIncidentStore } from "@/store/incidentStore";
import type { IncidentType } from "@/types/incidents";

export function activeIncident() {
  return engine.incident;
}

export function canTrigger(type: IncidentType): { ok: boolean; reason?: string } {
  void type;
  const i = engine.incident;
  if (i && i.status !== "resolved") {
    return {
      ok: false,
      reason: `${i.id} (${i.type === "rain" ? "heavy rain" : "building fire"}) is still ${i.status}. One major incident at a time.`,
    };
  }
  return { ok: true };
}

export function triggerRain(): { ok: boolean; reason?: string } {
  const gate = canTrigger("rain");
  if (!gate.ok) return gate;
  startRainIncident();
  return { ok: true };
}

export function triggerFire(): { ok: boolean; reason?: string } {
  const gate = canTrigger("fire");
  if (!gate.ok) return gate;
  const res = startFireIncident();
  if (!res.ok) engine.incident = null;
  return res;
}

/** Advance the active incident by simDt sim-seconds. */
export function runDisasterTick(simDt: number) {
  const i = engine.incident;
  if (!i || simDt <= 0) return;
  const alive = i.type === "rain" ? tickRain(simDt) : tickFire(simDt);
  if (!alive && engine.incident) {
    // Move the finished incident into history; UI shows its final summary there.
    syncUI();
    useIncidentStore.getState().archive({
      ...engine.incident,
      affectedBuildingIds: [...engine.incident.affectedBuildingIds],
      damagedBuildingIds: [...engine.incident.damagedBuildingIds],
      blockedRoadIdx: [...engine.incident.blockedRoadIdx],
      timeline: engine.incident.timeline.map((e) => ({ ...e })),
    });
    engine.incident = null;
  }
}

/** Full teardown (city reset). Restores tiles/buildings via the reset itself. */
export function resetDisasters() {
  engine.incident = null;
  resetFire();
  resetEmergency();
  resetDisasterFx();
  clearReporterQueue();
  useIncidentStore.getState().clearAll();
}
