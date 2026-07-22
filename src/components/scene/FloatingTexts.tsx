"use client";

import { Html } from "@react-three/drei";
import { create } from "zustand";

interface FloatItem {
  id: number;
  x: number;
  z: number;
  text: string;
  color: string;
}

interface FloatStore {
  items: FloatItem[];
  add: (x: number, z: number, text: string, color?: string) => void;
  remove: (id: number) => void;
}

let floatId = 0;

export const useFloatStore = create<FloatStore>((set) => ({
  items: [],
  add: (x, z, text, color = "#eaf2ff") => {
    const id = ++floatId;
    set((s) => ({ items: [...s.items.slice(-7), { id, x, z, text, color }] }));
    setTimeout(() => set((s) => ({ items: s.items.filter((i) => i.id !== id) })), 1300);
  },
  remove: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));

export function addFloat(x: number, z: number, text: string, color?: string) {
  useFloatStore.getState().add(x, z, text, color);
}

export default function FloatingTexts() {
  const items = useFloatStore((s) => s.items);
  return (
    <group>
      {items.map((i) => (
        <Html key={i.id} position={[i.x, 1.6, i.z]} center zIndexRange={[30, 20]}>
          <div className="float-text" style={{ color: i.color }}>
            {i.text}
          </div>
        </Html>
      ))}
    </group>
  );
}
