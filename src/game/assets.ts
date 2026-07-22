export type AssetDefinition = {
  path: string;
  scale?: number;
  rotationY?: number;
};

const asset = (path: string, scale = 1, rotationY = 0): AssetDefinition => ({ path, scale, rotationY });

export const CITY_ASSETS: Record<string, AssetDefinition> = {
  ...Object.fromEntries(Array.from({ length: 11 }, (_, index) => {
    const id = `residential-house-${String(index + 1).padStart(2, "0")}`;
    return [id, asset(`/assets/city/buildings/residential/${id}.glb`)];
  })),
  "commercial-shop-01": asset("/assets/city/buildings/commercial/commercial-shop-01.glb"),
  "commercial-office-01": asset("/assets/city/buildings/commercial/commercial-office-01.glb"),
  "commercial-corner-shop-01": asset("/assets/city/buildings/commercial/commercial-corner-shop-01.glb"),
  "commercial-shop-02": asset("/assets/city/buildings/commercial/commercial-shop-02.glb"),
  "commercial-market-01": asset("/assets/city/buildings/commercial/commercial-market-01.glb"),
  "commercial-tower-01": asset("/assets/city/buildings/commercial/commercial-tower-01.glb", 0.92),
  "industrial-warehouse-01": asset("/assets/city/buildings/industrial/industrial-warehouse-01.glb"),
  "industrial-warehouse-02": asset("/assets/city/buildings/industrial/industrial-warehouse-02.glb"),
  "industrial-utility-01": asset("/assets/city/buildings/industrial/industrial-utility-01.glb"),
  "industrial-factory-01": asset("/assets/city/buildings/industrial/industrial-factory-01.glb"),
  "civic-hospital-01": asset("/assets/city/buildings/civic/civic-hospital-01.glb", 0.58),
  "civic-city-hall-01": asset("/assets/city/buildings/civic/civic-city-hall-01.glb", 0.78),
  "civic-tower-01": asset("/assets/city/buildings/civic/civic-tower-01.glb", 0.72),
  "road-straight": asset("/assets/city/roads/road-straight.glb"),
  "road-corner": asset("/assets/city/roads/road-corner.glb"),
  "road-t-junction": asset("/assets/city/roads/road-t-junction.glb"),
  "road-four-way": asset("/assets/city/roads/road-four-way.glb"),
  "road-dead-end": asset("/assets/city/roads/road-dead-end.glb"),
  ...Object.fromEntries(["sedan", "suv", "taxi", "van", "delivery"].map((name) => [
    `vehicle-${name}`,
    asset(`/assets/city/vehicles/vehicle-${name}.glb`, name === "delivery" ? 0.095 : 0.11),
  ])),
  "tree-large-01": asset("/assets/city/environment/tree-large-01.glb"),
  "tree-small-01": asset("/assets/city/environment/tree-small-01.glb"),
  "planter-01": asset("/assets/city/environment/planter-01.glb"),
  "fence-01": asset("/assets/city/environment/fence-01.glb"),
  "streetlight-square-01": asset("/assets/city/environment/streetlight-square-01.glb"),
  "streetlight-curved-01": asset("/assets/city/environment/streetlight-curved-01.glb"),
  "cone-01": asset("/assets/city/environment/cone-01.glb"),
  "sign-01": asset("/assets/city/environment/sign-01.glb"),
};

export const VEHICLE_ASSETS = ["vehicle-sedan", "vehicle-suv", "vehicle-taxi", "vehicle-van", "vehicle-delivery"];
