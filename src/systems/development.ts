import { BALANCE } from "@/config/balance";
import { ZONE_POOLS } from "@/data/catalog";
import { capacityFor, makeBuilding } from "@/lib/buildings";
import { gameEvents } from "@/lib/events";
import { DIRS, idx, inBounds } from "@/lib/grid";
import { hash2, pick } from "@/lib/random";
import { roadDistanceField } from "@/lib/roadGraph";
import { simClock } from "@/systems/dayClock";
import { useGameStore } from "@/store/gameStore";
import type { Building, Tile, ZoneType } from "@/types/game";

function facingRot(tiles: Tile[], x: number, z: number): number {
  const rots = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
  for (let i = 0; i < 4; i++) {
    const [dx, dz] = DIRS[i];
    if (inBounds(x + dx, z + dz) && tiles[idx(x + dx, z + dz)].kind === "road") return rots[i];
  }
  return 0;
}

/** Zone development + one-step upgrades. Runs every 1 sim-second. */
export function runDevTick(dt: number) {
  const s = useGameStore.getState();
  const shortage = s.power.usage > s.power.capacity;
  const dist = roadDistanceField(s.tiles);

  let tiles: Tile[] | null = null;
  let buildings: Record<string, Building> | null = null;
  const developed: Building[] = [];

  for (let i = 0; i < s.tiles.length; i++) {
    const t = (tiles ?? s.tiles)[i];
    if (!t.zone || t.buildingId) continue;
    const demand = t.zone === "residential" ? s.demand.r : t.zone === "commercial" ? s.demand.c : s.demand.i;
    const eligible = !shortage && dist[i] <= BALANCE.roadAccessRadius && demand > BALANCE.devDemandThreshold;

    if (!eligible) {
      if (t.devTimer >= 0) {
        tiles = tiles ?? [...s.tiles];
        tiles[i] = { ...t, devTimer: -1 };
      }
      continue;
    }

    tiles = tiles ?? [...s.tiles];
    if (t.devTimer < 0) {
      const [min, max] = BALANCE.devDelay;
      tiles[i] = { ...t, devTimer: min + hash2(t.x, t.z, s.seed + 13) * (max - min) };
      continue;
    }

    const remaining = t.devTimer - dt;
    if (remaining > 0) {
      tiles[i] = { ...t, devTimer: remaining };
      continue;
    }

    // Develop!
    const zone = t.zone as ZoneType;
    const poolId = pick(hash2(t.x, t.z, s.seed + 17), ZONE_POOLS[zone][1]);
    const b = makeBuilding(zone, poolId, t.x, t.z, 1, 1, facingRot(tiles, t.x, t.z), 1, simClock.t, Math.floor(hash2(t.x, t.z, s.seed) * 1e6));
    b.occupancy = zone === "residential" ? 1 : 0;
    buildings = buildings ?? { ...s.buildings };
    buildings[b.id] = b;
    tiles[i] = { ...t, buildingId: b.id, devTimer: -1 };
    developed.push(b);
  }

  // --- Upgrades: at most one per tick for pleasant pacing ---
  let upgraded: Building | null = null;
  if (!shortage && s.happiness >= BALANCE.upgrade.minHappiness) {
    const source = buildings ?? s.buildings;
    for (const b of Object.values(source)) {
      if (upgraded) break;
      if (b.level !== 1) continue;
      if (b.kind !== "residential" && b.kind !== "commercial") continue;
      const demand = b.kind === "residential" ? s.demand.r : s.demand.c;
      if (
        (b.builtAt >= 0 ? simClock.t - b.builtAt >= BALANCE.upgrade.minAge : simClock.t >= 45) &&
        b.powered &&
        b.hasRoadAccess &&
        b.capacity > 0 &&
        b.occupancy / b.capacity >= BALANCE.upgrade.minOccupancy &&
        demand >= BALANCE.upgrade.minDemand
      ) {
        buildings = buildings ?? { ...s.buildings };
        const pool = ZONE_POOLS[b.kind][2];
        upgraded = {
          ...b,
          level: 2,
          assetId: pick(hash2(b.x, b.z, s.seed + 23), pool),
          capacity: capacityFor(b.kind, 2),
          builtAt: simClock.t,
        };
        buildings[b.id] = upgraded;
      }
    }
  }

  if (tiles || buildings) {
    useGameStore.setState({
      ...(tiles ? { tiles } : {}),
      ...(buildings ? { buildings } : {}),
      simTime: simClock.t,
    });
    for (const b of developed) gameEvents.emit("BUILDING_DEVELOPED", { building: b });
    if (upgraded) gameEvents.emit("BUILDING_UPGRADED", { building: upgraded });
  } else if (Math.abs(s.simTime - simClock.t) > 0.5) {
    useGameStore.setState({ simTime: simClock.t });
  }
}
