import * as THREE from "three";

/**
 * Frame-level day/night factor shared by 3D components without React
 * re-renders. dayF: 1 = full day, 0 = deep night.
 */
export const dayNight = { dayF: 1, nightF: 0 };

/** Smooth day factor from hour of day (0..24). */
export function dayFactorAt(hour: number): number {
  const elev = Math.sin(((hour - 6) / 24) * Math.PI * 2);
  return THREE.MathUtils.clamp(elev * 2.4 + 0.3, 0, 1);
}

let seedCounter = 7;

/** Procedural canvas textures (no external assets). */
export function makeCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function waterTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = "#8fb8c8";
    ctx.fillRect(0, 0, s, s);
    // soft overlapping wave blobs
    let n = seedCounter++;
    const rand = () => {
      n = (n * 16807) % 2147483647;
      return n / 2147483647;
    };
    for (let i = 0; i < 260; i++) {
      const x = rand() * s;
      const y = rand() * s;
      const r = 6 + rand() * 26;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const light = rand() > 0.5;
      g.addColorStop(0, light ? "rgba(255,255,255,0.10)" : "rgba(40,80,100,0.10)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // thin wave lines
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 26; i++) {
      const y = rand() * s;
      ctx.beginPath();
      for (let x = 0; x <= s; x += 8) {
        ctx.lineTo(x, y + Math.sin((x + i * 40) * 0.08) * 2.4);
      }
      ctx.stroke();
    }
  });
}

export function softCircleTexture(inner = "rgba(255,255,255,1)"): THREE.CanvasTexture {
  return makeCanvasTexture(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.4, inner.replace(",1)", ",0.5)"));
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

let cachedCircle: THREE.CanvasTexture | null = null;
/** Shared soft-circle sprite texture (lazily created once). */
export function getSoftCircle(): THREE.CanvasTexture {
  if (!cachedCircle) cachedCircle = softCircleTexture();
  return cachedCircle;
}

export function cloudTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    let n = 13;
    const rand = () => {
      n = (n * 16807) % 2147483647;
      return n / 2147483647;
    };
    for (let i = 0; i < 22; i++) {
      const x = s * 0.5 + (rand() - 0.5) * s * 0.62;
      const y = s * 0.55 + (rand() - 0.5) * s * 0.3;
      const r = 22 + rand() * 42;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(255,255,255,0.55)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}
