"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { MAX_CARS } from "@/config/constants";
import { VEHICLE_IDS } from "@/data/catalog";
import { useNormalizedScene } from "@/hooks/useAssets";
import { advanceCars, getCars } from "@/systems/traffic";
import { useGameStore } from "@/store/gameStore";

function CarSlot({ index, register }: { index: number; register: (i: number, g: THREE.Group | null) => void }) {
  const scene = useNormalizedScene(VEHICLE_IDS[index % VEHICLE_IDS.length], "vehicle");
  return (
    <group ref={(g) => register(index, g)} visible={false}>
      <primitive object={scene} />
    </group>
  );
}

export default function Vehicles() {
  const refs = useRef<(THREE.Group | null)[]>(new Array(MAX_CARS).fill(null));

  useFrame((_, delta) => {
    const speed = useGameStore.getState().speed;
    advanceCars(Math.min(delta, 0.1) * speed);
    const cars = getCars();
    for (let i = 0; i < cars.length; i++) {
      const g = refs.current[i];
      if (!g) continue;
      const car = cars[i];
      g.visible = car.active;
      if (car.active) {
        g.position.copy(car.pos);
        g.quaternion.copy(car.quat);
      }
    }
  });

  return (
    <group>
      {Array.from({ length: MAX_CARS }, (_, i) => (
        <CarSlot
          key={i}
          index={i}
          register={(idx, g) => {
            refs.current[idx] = g;
          }}
        />
      ))}
    </group>
  );
}
