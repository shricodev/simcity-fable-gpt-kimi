"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { fireFx } from "@/systems/disasters/fx";

const MAX_SITES = 3;
const FLAMES = 3;
const SMOKE = 9;
const EMBERS = 54;

function makeRadialTexture(stops: [number, string][]): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  for (const [o, c] of stops) grad.addColorStop(o, c);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let flameTex: THREE.CanvasTexture | null = null;
let smokeTex: THREE.CanvasTexture | null = null;

function getFlameTexture() {
  flameTex ??= makeRadialTexture([
    [0, "rgba(255,244,214,0.98)"],
    [0.25, "rgba(255,205,92,0.92)"],
    [0.55, "rgba(255,199,25,0.55)"],
    [1, "rgba(255,90,10,0)"],
  ]);
  return flameTex;
}

function getSmokeTexture() {
  smokeTex ??= makeRadialTexture([
    [0, "rgba(52,50,52,0.62)"],
    [0.55, "rgba(58,56,58,0.34)"],
    [1, "rgba(60,60,64,0)"],
  ]);
  return smokeTex;
}

interface SiteRefs {
  group: THREE.Group | null;
  flames: (THREE.Sprite | null)[];
  smoke: (THREE.Sprite | null)[];
  light: THREE.PointLight | null;
  ring: THREE.Mesh | null;
  embers: THREE.Object3D | null;
}

interface SiteResources {
  flameMat: THREE.SpriteMaterial;
  smokeMats: THREE.SpriteMaterial[];
  emberGeo: THREE.BufferGeometry;
  emberMat: THREE.PointsMaterial;
  emberSpeeds: Float32Array;
  smokeAge: Float32Array;
  smokeLife: Float32Array;
  smokeSeed: Float32Array;
  ringMat: THREE.MeshBasicMaterial;
}

function buildSiteResources(): SiteResources {
  const flameMat = new THREE.SpriteMaterial({
    map: getFlameTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const smokeMats = Array.from(
    { length: SMOKE },
    () =>
      new THREE.SpriteMaterial({
        map: getSmokeTexture(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
  );
  const emberPos = new Float32Array(EMBERS * 3);
  const emberSpeeds = new Float32Array(EMBERS);
  for (let i = 0; i < EMBERS; i++) {
    emberPos[i * 3] = (Math.random() - 0.5) * 1.4;
    emberPos[i * 3 + 1] = Math.random() * 2.4;
    emberPos[i * 3 + 2] = (Math.random() - 0.5) * 1.4;
    emberSpeeds[i] = 0.7 + Math.random() * 1.1;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPos, 3));
  emberGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.4, 0), 3.5);
  const emberMat = new THREE.PointsMaterial({
    color: "#ffb056",
    size: 2.4,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const smokeAge = new Float32Array(SMOKE);
  const smokeLife = new Float32Array(SMOKE);
  const smokeSeed = new Float32Array(SMOKE);
  for (let i = 0; i < SMOKE; i++) {
    smokeLife[i] = 2.1 + Math.random() * 1.4;
    smokeAge[i] = Math.random() * smokeLife[i];
    smokeSeed[i] = Math.random() * Math.PI * 2;
  }
  const ringMat = new THREE.MeshBasicMaterial({
    color: "#ff5f4a",
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return { flameMat, smokeMats, emberGeo, emberMat, emberSpeeds, smokeAge, smokeLife, smokeSeed, ringMat };
}

// Module-level singleton pool — created once, mutated from useFrame.
let siteResources: SiteResources[] | null = null;
function getSiteResources(): SiteResources[] {
  siteResources ??= Array.from({ length: MAX_SITES }, buildSiteResources);
  return siteResources;
}

/**
 * Pooled fire renderer: up to MAX_SITES simultaneous burning buildings.
 * Reads fireFx.sites (module singleton) every frame — no React state.
 */
export default function FireEffect() {
  const resources = getSiteResources();
  const refs = useRef<SiteRefs[]>(
    Array.from({ length: MAX_SITES }, () => ({
      group: null,
      flames: new Array(FLAMES).fill(null),
      smoke: new Array(SMOKE).fill(null),
      light: null,
      ring: null,
      embers: null,
    })),
  );

  useFrame((state, delta) => {
    const resources = getSiteResources();
    const dt = Math.min(delta, 0.1);
    const t = state.clock.elapsedTime;
    for (let si = 0; si < MAX_SITES; si++) {
      const r = refs.current[si];
      const res = resources[si];
      const site = fireFx.sites[si];
      const g = r.group;
      if (!g) continue;
      const active = !!site && (site.intensity > 0.01 || site.smoke > 0.01);
      g.visible = active;
      if (!active) {
        if (res.emberMat.opacity !== 0) res.emberMat.opacity = 0;
        continue;
      }
      g.position.set(site.x, site.y, site.z);
      const fi = site.intensity;
      const sm = site.smoke;

      // Flames: overlapping sprites with staggered flicker
      res.flameMat.opacity = Math.min(1, fi * 1.1);
      for (let k = 0; k < FLAMES; k++) {
        const spr = r.flames[k];
        if (!spr) continue;
        const ph = k * 2.1;
        const flick = 0.82 + 0.22 * Math.sin(t * (9 + k * 2.7) + ph) + 0.1 * Math.sin(t * 23 + ph * 3);
        const s = (0.65 + k * 0.22) * flick * (0.35 + 0.65 * fi);
        spr.scale.set(s, s * 1.35, 1);
        spr.position.set(
          Math.sin(ph + t * 1.3) * 0.16,
          0.18 + k * 0.24 + Math.sin(t * 5 + ph) * 0.05,
          Math.cos(ph + t * 1.1) * 0.16,
        );
        spr.visible = fi > 0.02;
      }

      // Point light flicker (kept below bloom-blowout territory)
      if (r.light) {
        const flick = 0.5 * (Math.sin(t * 13) + Math.sin(t * 7.3));
        r.light.intensity = fi * (2.3 + flick * 0.6);
      }

      // Smoke plume: pooled sprites rising and drifting
      for (let k = 0; k < SMOKE; k++) {
        const spr = r.smoke[k];
        if (!spr) continue;
        res.smokeAge[k] += dt * (0.8 + sm * 0.5);
        if (res.smokeAge[k] >= res.smokeLife[k]) {
          res.smokeAge[k] = 0;
          res.smokeSeed[k] = Math.random() * Math.PI * 2;
        }
        const age = res.smokeAge[k];
        const life = res.smokeLife[k];
        const a01 = age / life;
        const seed = res.smokeSeed[k];
        spr.position.set(
          Math.sin(seed) * 0.25 + Math.sin(seed * 3 + age) * 0.22 * a01 + a01 * 0.5,
          0.5 + age * 1.35,
          Math.cos(seed) * 0.25 + Math.cos(seed * 2 + age) * 0.2 * a01,
        );
        const s = 0.55 + a01 * 1.7;
        spr.scale.set(s, s, 1);
        const fade = a01 < 0.2 ? a01 / 0.2 : 1 - (a01 - 0.2) / 0.8;
        res.smokeMats[k].opacity = sm * 0.5 * fade;
        spr.visible = sm > 0.02;
      }

      // Embers: additive points rising with wrap
      if (r.embers) {
        res.emberMat.opacity = fi * 0.85;
        r.embers.visible = fi > 0.05;
        if (fi > 0.05) {
          const attr = res.emberGeo.getAttribute("position") as THREE.BufferAttribute;
          const arr = attr.array as Float32Array;
          for (let k = 0; k < EMBERS; k++) {
            let y = arr[k * 3 + 1] + res.emberSpeeds[k] * dt;
            arr[k * 3] += Math.sin(t * 2 + k) * 0.15 * dt;
            if (y > 2.4) {
              y = 0.1;
              arr[k * 3] = (Math.random() - 0.5) * 1.2;
              arr[k * 3 + 2] = (Math.random() - 0.5) * 1.2;
            }
            arr[k * 3 + 1] = y;
          }
          attr.needsUpdate = true;
        }
      }

      // Ground warning ring: pulses while the fire burns
      if (r.ring) {
        const pulse = 0.55 + 0.35 * Math.sin(t * 3.2);
        res.ringMat.opacity = Math.max(fi, sm * 0.4) * pulse * 0.75;
        const rs = 1 + 0.08 * Math.sin(t * 3.2);
        r.ring.scale.set(rs, rs, 1);
        r.ring.position.y = -site.y + 0.04; // ring sits on the ground
      }
    }
  });

  return (
    <group>
      {Array.from({ length: MAX_SITES }, (_, si) => {
        const res = resources[si];
        return (
          <group
            key={si}
            visible={false}
            ref={(g) => {
              refs.current[si].group = g;
            }}
          >
            {Array.from({ length: FLAMES }, (_, k) => (
              <sprite
                key={`f${k}`}
                material={res.flameMat}
                ref={(s) => {
                  refs.current[si].flames[k] = s;
                }}
              />
            ))}
            {Array.from({ length: SMOKE }, (_, k) => (
              <sprite
                key={`s${k}`}
                material={res.smokeMats[k]}
                ref={(s) => {
                  refs.current[si].smoke[k] = s;
                }}
              />
            ))}
            <points
              geometry={res.emberGeo}
              material={res.emberMat}
              frustumCulled={false}
              ref={(p) => {
                refs.current[si].embers = p;
              }}
            />
            <pointLight
              color="#ff7733"
              distance={11}
              decay={2}
              intensity={0}
              ref={(l) => {
                refs.current[si].light = l;
              }}
            />
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              material={res.ringMat}
              renderOrder={2}
              ref={(m) => {
                refs.current[si].ring = m;
              }}
            >
              <ringGeometry args={[1.15, 1.32, 40]} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
