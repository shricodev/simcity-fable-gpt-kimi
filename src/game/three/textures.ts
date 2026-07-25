/**
 * Runtime CanvasTextures for the disaster effects. Nothing is downloaded and no
 * shader is written — every sprite is drawn once into a 2D canvas at startup and
 * then shared by every instance that needs it.
 *
 * Companion to `glow.ts`, which already supplies the soft radial falloff used by
 * street lamps, headlights and smoke.
 */

import { CanvasTexture, RepeatWrapping, type Texture } from "three";

let rainStreak: Texture | null = null;
let flame: Texture | null = null;
let ripple: Texture | null = null;
let wetNoise: Texture | null = null;

/**
 * One raindrop. The canvas is square because PointsMaterial always draws a square
 * sprite — a tall thin canvas would just be squashed back into a square and the
 * streak would read as a blob. So the streak is drawn *inside* a square instead,
 * a few pixels wide down the middle with soft ends.
 */
export function rainStreakTexture(): Texture {
  if (rainStreak) return rainStreak;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, size, size);

  const half = size / 2;
  const streakHalfWidth = 2.4;

  const gradient = ctx.createLinearGradient(0, 0, 0, size);
  gradient.addColorStop(0, "rgba(255,255,255,0)");
  gradient.addColorStop(0.3, "rgba(255,255,255,0.7)");
  gradient.addColorStop(0.85, "rgba(255,255,255,1)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");

  for (let x = 0; x < size; x++) {
    const dx = Math.abs(x - half) / streakHalfWidth;
    if (dx > 1) continue;
    ctx.globalAlpha = Math.pow(1 - dx, 1.5);
    ctx.fillStyle = gradient;
    ctx.fillRect(x, 0, 1, size);
  }
  ctx.globalAlpha = 1;

  rainStreak = new CanvasTexture(canvas);
  return rainStreak;
}

/**
 * A flame lick: hot near-white core, orange body, soft top. Several of these at
 * different scales and phases read as fire far better than one big sprite.
 */
export function flameTexture(): Texture {
  if (flame) return flame;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const cx = size / 2;

  // Body: a teardrop built from stacked ellipses, widest low down.
  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    const y = size * (0.94 - t * 0.86);
    const width = size * 0.34 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.9)) * (1 - t * 0.35);
    const height = size * 0.1;
    const alpha = 0.16 * (1 - t * 0.55);
    const hot = Math.max(0, 1 - t * 1.6);
    const r = 255;
    const g = Math.round(120 + hot * 120);
    const b = Math.round(20 + hot * 130);
    ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
    ctx.beginPath();
    ctx.ellipse(cx, y, Math.max(1, width), height, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Core: a small white-hot centre near the base.
  const core = ctx.createRadialGradient(cx, size * 0.74, 0, cx, size * 0.74, size * 0.2);
  core.addColorStop(0, "rgba(255,246,214,0.85)");
  core.addColorStop(0.5, "rgba(255,190,90,0.35)");
  core.addColorStop(1, "rgba(255,150,40,0)");
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  flame = new CanvasTexture(canvas);
  return flame;
}

/** Concentric rings — a rain ripple sitting in a puddle. */
export function rippleTexture(): Texture {
  if (ripple) return ripple;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const cx = size / 2;

  // Base puddle: a soft filled disc.
  const base = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  base.addColorStop(0, "rgba(255,255,255,0.5)");
  base.addColorStop(0.65, "rgba(255,255,255,0.26)");
  base.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Rings.
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  for (const [radius, width, alpha] of [
    [size * 0.2, 2, 0.5],
    [size * 0.33, 1.6, 0.34],
    [size * 0.44, 1.2, 0.2],
  ] as const) {
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(cx, cx, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ripple = new CanvasTexture(canvas);
  return ripple;
}

/**
 * A tiling speckle used as a roughness map on wet roads, so the sheen breaks up
 * instead of turning the asphalt into a mirror.
 */
export function wetSpeckleTexture(): Texture {
  if (wetNoise) return wetNoise;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(size, size);
  const data = image.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Smooth-ish blotches from a couple of sine octaves; cheap and tileable.
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const n =
        Math.sin(u * 3 + Math.cos(v * 2)) * 0.5 +
        Math.sin(v * 5 - u) * 0.3 +
        Math.sin((u + v) * 7) * 0.2;
      const value = Math.round(120 + n * 60);
      const i = (y * size + x) * 4;
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(8, 8);
  wetNoise = texture;
  return wetNoise;
}
