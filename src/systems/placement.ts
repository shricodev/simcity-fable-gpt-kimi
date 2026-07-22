import { BALANCE, TOOL_COSTS } from "@/config/balance";
import { FIRE_STATION_ASSET, POWER_PLANT_ASSET } from "@/data/catalog";
import { makeBuilding } from "@/lib/buildings";
import { gameEvents } from "@/lib/events";
import { idx, inBounds } from "@/lib/grid";
import { hash2 } from "@/lib/random";
import { computeMask } from "@/lib/roadGraph";
import { useGameStore } from "@/store/gameStore";
import type { Tile } from "@/types/game";
import { Tool } from "@/types/game";

export interface Validation {
  ok: boolean;
  reason: string;
  cost: number;
}

export function validatePlacement(tool: Tool, x: number, z: number): Validation {
  const s = useGameStore.getState();
  const cost = TOOL_COSTS[tool] ?? 0;

  if (!inBounds(x, z)) return { ok: false, reason: "Outside city limits", cost };
  const t = s.tiles[idx(x, z)];

  if (tool === Tool.Bulldoze) {
    const has = t.buildingId || t.zone || t.kind === "road" || s.trees[idx(x, z)];
    return has
      ? { ok: true, reason: "", cost: BALANCE.bulldozeFee }
      : { ok: false, reason: "Nothing to demolish", cost: BALANCE.bulldozeFee };
  }

  if (t.kind === "water") return { ok: false, reason: "Cannot build on water", cost };
  if (t.kind === "road") return { ok: false, reason: "Road is in the way", cost };
  if (t.buildingId) return { ok: false, reason: "Tile is occupied", cost };
  if (t.zone) return { ok: false, reason: "Already zoned", cost };
  if (s.cash < cost) return { ok: false, reason: "Insufficient funds", cost };
  return { ok: true, reason: "", cost };
}

function retileRoads(tiles: Tile[], x: number, z: number) {
  for (const [dx, dz] of [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
    const nx = x + dx, nz = z + dz;
    if (!inBounds(nx, nz)) continue;
    const i = idx(nx, nz);
    if (tiles[i].kind === "road")
      tiles[i] = { ...tiles[i], roadMask: computeMask(tiles, nx, nz) };
  }
}

/** Place a single non-road item. Returns cost spent, or -1 if invalid. */
export function commitPlacement(tool: Tool, x: number, z: number): number {
  const v = validatePlacement(tool, x, z);
  if (!v.ok) return -1;
  const s = useGameStore.getState();
  const i = idx(x, z);
  const tiles = [...s.tiles];
  const trees = { ...s.trees };
  let propBump = 0;
  if (trees[i]) {
    delete trees[i];
    propBump = 1;
  }

  if (tool === Tool.ZoneResidential || tool === Tool.ZoneCommercial || tool === Tool.ZoneIndustrial) {
    const zone = tool === Tool.ZoneResidential ? "residential" : tool === Tool.ZoneCommercial ? "commercial" : "industrial";
    tiles[i] = { ...tiles[i], zone, devTimer: -1 };
    useGameStore.setState({ tiles, trees, cash: s.cash - v.cost, propVersion: s.propVersion + propBump });
    return v.cost;
  }

  // Park / power plant / fire station: instant building with construction animation
  const kind = tool === Tool.Park ? "park" : tool === Tool.PowerPlant ? "power" : "fire";
  const assetId = kind === "power" ? POWER_PLANT_ASSET : kind === "fire" ? FIRE_STATION_ASSET : "";
  const b = makeBuilding(kind, assetId, x, z, 1, 1, rotTowardRoad(tiles, x, z), 1, s.simTime, Math.floor(hash2(x, z, s.seed) * 1e6));
  tiles[i] = { ...tiles[i], buildingId: b.id };
  useGameStore.setState({
    tiles,
    trees,
    buildings: { ...s.buildings, [b.id]: b },
    cash: s.cash - v.cost,
    propVersion: s.propVersion + 1,
  });
  gameEvents.emit("BUILDING_PLACED", { building: b });
  return v.cost;
}

function rotTowardRoad(tiles: Tile[], x: number, z: number): number {
  const dirs: [number, number, number][] = [
    [0, -1, Math.PI],
    [1, 0, Math.PI / 2],
    [0, 1, 0],
    [-1, 0, -Math.PI / 2],
  ];
  for (const [dx, dz, rot] of dirs) {
    if (inBounds(x + dx, z + dz) && tiles[idx(x + dx, z + dz)].kind === "road") return rot;
  }
  return 0;
}

/** Place a path of road tiles (drag). Returns total cost spent. */
export function commitRoadPath(path: { x: number; z: number }[]): number {
  const s = useGameStore.getState();
  const tiles = [...s.tiles];
  const trees = { ...s.trees };
  let cash = s.cash;
  let spent = 0;
  let propBump = 0;
  const placedTiles: { x: number; z: number }[] = [];

  for (const { x, z } of path) {
    if (!inBounds(x, z)) continue;
    const i = idx(x, z);
    const t = tiles[i];
    if (t.kind !== "grass" || t.buildingId || t.zone) continue;
    if (cash < BALANCE.costs.road) break;
    if (trees[i]) {
      delete trees[i];
      propBump = 1;
    }
    tiles[i] = { ...t, kind: "road", zone: null, devTimer: -1 };
    retileRoads(tiles, x, z);
    cash -= BALANCE.costs.road;
    spent += BALANCE.costs.road;
    placedTiles.push({ x, z });
  }

  if (!placedTiles.length) return 0;
  useGameStore.setState({
    tiles,
    trees,
    cash,
    roadVersion: s.roadVersion + 1,
    propVersion: s.propVersion + propBump,
  });
  gameEvents.emit("ROAD_PLACED", { tiles: placedTiles });
  return spent;
}

/** Bulldoze whatever occupies the tile. Returns fee spent, or -1. */
export function commitBulldoze(x: number, z: number): number {
  const s = useGameStore.getState();
  if (!inBounds(x, z)) return -1;
  const i = idx(x, z);
  const t = s.tiles[i];
  const tiles = [...s.tiles];
  const fee = BALANCE.bulldozeFee;
  if (s.cash < fee) return -1;

  if (t.buildingId) {
    const b = s.buildings[t.buildingId];
    const buildings = { ...s.buildings };
    delete buildings[b.id];
    for (let dz = 0; dz < b.d; dz++)
      for (let dx = 0; dx < b.w; dx++) {
        const j = idx(b.x + dx, b.z + dz);
        tiles[j] = { ...tiles[j], buildingId: null, zone: null, devTimer: -1 };
      }
    useGameStore.setState({
      tiles,
      buildings,
      cash: s.cash - fee,
      propVersion: s.propVersion + 1,
      selectedId: s.selectedId === b.id ? null : s.selectedId,
    });
    gameEvents.emit("BUILDING_BULLDOZED", { id: b.id, kind: b.kind });
    return fee;
  }

  if (t.kind === "road") {
    tiles[i] = { ...t, kind: "grass", roadMask: 0, roundabout: undefined };
    retileRoads(tiles, x, z);
    useGameStore.setState({ tiles, cash: s.cash - fee, roadVersion: s.roadVersion + 1 });
    gameEvents.emit("ROAD_REMOVED", { x, z });
    return fee;
  }

  if (t.zone) {
    tiles[i] = { ...t, zone: null, devTimer: -1 };
    useGameStore.setState({ tiles, cash: s.cash - fee });
    return fee;
  }

  if (s.trees[i]) {
    const trees = { ...s.trees };
    delete trees[i];
    useGameStore.setState({ trees, cash: s.cash - fee, propVersion: s.propVersion + 1 });
    return fee;
  }

  return -1;
}
