import { CanvasTexture, type Texture } from "three";

let radial: Texture | null = null;
let soft: Texture | null = null;

/**
 * A radial falloff drawn once into a canvas. Flat circles read as hard discs at
 * night; multiplying them by this makes lamp pools, headlights and smoke look like
 * light rather than geometry — without writing a shader.
 */
export function radialGlowTexture(): Texture {
  if (radial) return radial;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.55)");
  gradient.addColorStop(0.68, "rgba(255,255,255,0.16)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  radial = new CanvasTexture(canvas);
  return radial;
}

/** A rounded, vertically softened rectangle for lit windows. */
export function windowGlowTexture(): Texture {
  if (soft) return soft;
  const w = 64;
  const h = 64;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.45, "rgba(255,255,255,0.78)");
  gradient.addColorStop(0.8, "rgba(255,255,255,0.2)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  soft = new CanvasTexture(canvas);
  return soft;
}
