import * as THREE from 'three';
import { PALETTE } from './palette.js';

/** Small deterministic generator for procedural textures and scattering. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  return [c, ctx];
}

function hex(color: number, alpha = 1): string {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function finish(c: HTMLCanvasElement, srgb: boolean, repeat = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** White radial falloff, used by particles, glows and blob shadows. */
export function softDotTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return finish(c, false);
}

/** Tileable soil detail: clods, specks and a little straw. */
export function soilTexture(): THREE.CanvasTexture {
  const size = 512;
  const [c, ctx] = canvas(size, size);
  const rnd = seeded(91);
  ctx.fillStyle = hex(0x2e2018);
  ctx.fillRect(0, 0, size, size);
  const blot = (x: number, y: number, r: number, color: string) => {
    const ry = r * (0.6 + rnd() * 0.4);
    const rot = rnd() * Math.PI;
    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        ctx.beginPath();
        ctx.fillStyle = color;
        ctx.ellipse(x + dx, y + dy, r, ry, rot, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  for (let i = 0; i < 900; i++) {
    const shade = rnd() < 0.5 ? PALETTE.soilDark : PALETTE.soilLight;
    blot(rnd() * size, rnd() * size, 2 + rnd() * 9, hex(shade, 0.18 + rnd() * 0.25));
  }
  for (let i = 0; i < 2600; i++) {
    blot(rnd() * size, rnd() * size, 0.6 + rnd() * 1.4, hex(rnd() < 0.7 ? 0x140e0a : 0x6b5440, 0.5));
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 120; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const a = rnd() * Math.PI;
    const l = 4 + rnd() * 10;
    ctx.strokeStyle = hex(PALETTE.straw, 0.35 + rnd() * 0.3);
    ctx.lineWidth = 0.8 + rnd();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  return finish(c, true, true);
}

/**
 * Burlap sack wrapped around a sphere (u = 0.25 faces +z): woven texture, two dark
 * eye holes crossed with thread, and a stitched mouth.
 */
export function sackTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 128);
  const rnd = seeded(41);
  ctx.fillStyle = hex(PALETTE.sack);
  ctx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 128; i += 3) {
    ctx.fillStyle = hex(0x000000, 0.06 + rnd() * 0.06);
    ctx.fillRect(0, i, 256, 1);
  }
  for (let i = 0; i < 256; i += 3) {
    ctx.fillStyle = hex(0xffffff, 0.03 + rnd() * 0.04);
    ctx.fillRect(i, 0, 1, 128);
  }
  ctx.strokeStyle = hex(0x1e140c, 0.9);
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.4;
  for (const ex of [50, 78]) {
    ctx.fillStyle = hex(0x140c08, 0.85);
    ctx.beginPath();
    ctx.ellipse(ex, 56, 9, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(ex - 8, 48);
    ctx.lineTo(ex + 8, 64);
    ctx.moveTo(ex + 8, 48);
    ctx.lineTo(ex - 8, 64);
    ctx.stroke();
  }
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(42, 82);
  ctx.quadraticCurveTo(64, 90, 86, 81);
  ctx.stroke();
  for (let x = 46; x <= 82; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, 79);
    ctx.lineTo(x + 1, 90);
    ctx.stroke();
  }
  return finish(c, true);
}

export type FaceVariant = 'grin' | 'wisp' | 'boss';

/** Carved face mask: white where light shines through, black elsewhere (used additively). */
export function faceTexture(variant: FaceVariant): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 192);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 256, 192);
  const glow = ctx.createRadialGradient(128, 100, 4, 128, 100, 110);
  glow.addColorStop(0, '#fff');
  glow.addColorStop(1, '#c9b48a');
  ctx.fillStyle = glow;
  const poly = (pts: number[]) => {
    ctx.beginPath();
    ctx.moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i]!, pts[i + 1]!);
    ctx.closePath();
    ctx.fill();
  };
  if (variant === 'wisp') {
    ctx.beginPath();
    ctx.ellipse(92, 78, 17, 22, 0, 0, Math.PI * 2);
    ctx.ellipse(164, 78, 17, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(128, 136, 16, 20, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 'boss') {
    poly([58, 58, 116, 86, 70, 104]);
    poly([198, 58, 140, 86, 186, 104]);
    poly([118, 104, 138, 104, 128, 122]);
    poly([40, 120, 72, 132, 84, 150, 100, 134, 128, 156, 156, 134, 172, 150, 184, 132, 216, 120, 196, 166, 156, 178, 128, 170, 100, 178, 60, 166]);
  } else {
    poly([70, 92, 98, 52, 120, 94]);
    poly([136, 94, 158, 52, 186, 92]);
    poly([120, 108, 136, 108, 128, 122]);
    poly([56, 124, 82, 132, 92, 146, 108, 134, 128, 148, 148, 134, 164, 146, 174, 132, 200, 124, 184, 158, 128, 170, 72, 158]);
  }
  return finish(c, true);
}
