"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { asset } from "../assets";
import { hash01 } from "../rng";
import { useCityStore } from "../store";
import { dayNight } from "./textures";

const tmpObj = new THREE.Object3D();
const litColor = new THREE.Color("#ffc978");
const litColor2 = new THREE.Color("#ffe3a8");
const litColor3 = new THREE.Color("#f0a860");
const dimColor = new THREE.Color("#3a3325");

/**
 * Warm lit windows at night: one instanced mesh of tiny facade quads for all
 * buildings. Unpowered buildings stay dark via instance color.
 */
export function WindowsLayer() {
  const buildings = useCityStore((s) => s.buildings);
  const seed = useCityStore((s) => s.seed);

  const items = useMemo(() => {
    const out: { matrix: THREE.Matrix4; color: THREE.Color }[] = [];
    for (const b of Object.values(buildings)) {
      if (b.kind === "park") continue;
      const def = asset(b.assetId);
      if (!def) continue;
      const s = def.scale;
      const w = def.size[0] * s;
      const h = def.size[1] * s;
      const d = def.size[2] * s;
      if (h < 0.42) continue;
      const cx = b.x + b.w / 2 - 12;
      const cz = b.y + b.d / 2 - 12;
      const rotY = b.rot * (Math.PI / 2);

      const rows = Math.max(1, Math.floor((h * 0.72) / 0.19));
      const addFace = (faceW: number, faceOffset: number, faceRot: number, salt: number) => {
        const cols = Math.max(1, Math.floor((faceW - 0.14) / 0.15));
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const roll = hash01(seed, b.x * 7 + c, b.y * 13 + r, salt);
            if (roll > 0.58) continue;
            const tone = roll < 0.18 ? litColor2 : roll < 0.38 ? litColor3 : litColor;
            const lx = (c - (cols - 1) / 2) * 0.15;
            const ly = 0.16 + r * 0.19;
            tmpObj.position.set(lx, ly, faceOffset);
            tmpObj.rotation.set(0, faceRot, 0);
            tmpObj.scale.setScalar(1);
            tmpObj.updateMatrix();
            const local = tmpObj.matrix.clone();
            tmpObj.position.set(cx, 0, cz);
            tmpObj.rotation.set(0, rotY, 0);
            tmpObj.updateMatrix();
            const m = tmpObj.matrix.clone().multiply(local);
            out.push({ matrix: m, color: b.powered ? tone : dimColor });
          }
        }
      };
      addFace(w, d / 2 + 0.006, 0, 71);
      addFace(w, -(d / 2 + 0.006), Math.PI, 72);
      addFace(d, w / 2 + 0.006, Math.PI / 2, 73);
      addFace(d, -(w / 2 + 0.006), -Math.PI / 2, 74);
    }
    return out;
  }, [buildings, seed]);

  const geometry = useMemo(() => new THREE.PlaneGeometry(0.065, 0.085), []);
  const material = getWindowMaterial();
  const ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const im = ref.current;
    if (!im) return;
    for (let i = 0; i < items.length; i++) {
      im.setMatrixAt(i, items[i].matrix);
      im.setColorAt(i, items[i].color);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }, [items]);

  useFrame(() => {
    getWindowMaterial().opacity = dayNight.nightF * 0.9;
  });

  if (items.length === 0) return null;
  return (
    <instancedMesh
      key={items.length}
      ref={ref}
      args={[geometry, material, items.length]}
      frustumCulled={false}
      renderOrder={3}
    />
  );
}

let windowMat: THREE.MeshBasicMaterial | null = null;
function getWindowMaterial(): THREE.MeshBasicMaterial {
  if (!windowMat) {
    windowMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
  }
  return windowMat;
}
