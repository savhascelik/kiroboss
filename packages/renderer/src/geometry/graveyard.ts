import * as THREE from 'three';
import { seeded } from '../textures.js';

/** Headstone size (world units, before the per-grave scale). */
export const HEADSTONE = { width: 0.64, height: 0.98, depth: 0.15 } as const;

type Point = { x: number; y: number };

/** A crack as a jagged polyline down the stone face, from a point on the top edge. */
function crackPath(rnd: () => number, w: number, h: number): Point[] {
  const path: Point[] = [];
  let x = (rnd() - 0.5) * w * 0.7;
  let y = h * (0.9 + rnd() * 0.1);
  const steps = 4 + Math.floor(rnd() * 4);
  for (let i = 0; i <= steps; i++) {
    path.push({ x, y });
    x += (rnd() - 0.5) * w * 0.3;
    y -= h * (0.06 + rnd() * 0.1);
  }
  return path;
}

function distanceToPath(px: number, py: number, path: readonly Point[]): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(px - a.x - dx * t, py - a.y - dy * t));
  }
  return best;
}

/**
 * Weathered headstone with a rounded top, base at y = 0, front facing +z. A finely
 * subdivided box is bent into the arch, so procedural cracks, chips and grime can
 * live in vertex colors and one stone material serves every grave.
 */
export function headstoneGeometry(variant: number): THREE.BufferGeometry {
  const { width: w, height: h, depth: d } = HEADSTONE;
  const rnd = seeded(1 + Math.floor(variant * 9973));
  const geo = new THREE.BoxGeometry(w, 1, d, 14, 20, 2);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const r = w / 2;
  const shoulder = h - r * (0.55 + rnd() * 0.45);
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) / r) * 0.999;
    const v = pos.getY(i) + 0.5;
    // Top edge of the arch above this column; v runs from the base to it.
    const top = shoulder + (h - shoulder) * Math.sqrt(1 - u * u);
    const taper = 1 - 0.06 * v;
    pos.setXYZ(i, pos.getX(i) * taper, v * top, pos.getZ(i) * (1 - 0.1 * v));
  }
  const cracks = [crackPath(rnd, w, h), crackPath(rnd, w, h)];
  if (rnd() < 0.5) cracks.pop();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let shade = 0.78 + (rnd() - 0.5) * 0.12;
    // Grime and damp soil creeping up from the base.
    shade *= 0.62 + 0.38 * Math.min(1, y / (h * 0.35));
    if (Math.abs(z) > d * 0.3) {
      for (const crack of cracks) {
        const gap = distanceToPath(x, y, crack);
        shade *= 1 - 0.7 * Math.max(0, 1 - gap / 0.05);
      }
    }
    // Lichen: a faint green cast in a few patches.
    const lichen = Math.max(0, Math.sin(x * 9 + variant * 20) * Math.sin(y * 7 + variant * 11) - 0.6);
    colors[i * 3] = shade * (1 - lichen * 0.4);
    colors[i * 3 + 1] = shade * (1 - lichen * 0.15);
    colors[i * 3 + 2] = shade * (0.97 - lichen * 0.45);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();
  return geo;
}

/** Low soil mound in front of a headstone (base at y = 0, lying along +z). */
export function moundGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 18, 7, 0, Math.PI * 2, 0, Math.PI / 2);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const rnd = seeded(77);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const lump = 1 + (rnd() - 0.5) * 0.18;
    pos.setXYZ(i, pos.getX(i) * 0.5 * lump, pos.getY(i) * 0.17 * lump, pos.getZ(i) * 0.78 * lump + 0.62);
    const shade = 0.75 + rnd() * 0.3;
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade * 0.92;
    colors[i * 3 + 2] = shade * 0.85;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Three stone variants are enough: each grave also gets its own tilt, turn and scale. */
export function headstoneVariants(): THREE.BufferGeometry[] {
  return [0.17, 0.53, 0.81].map((v) => headstoneGeometry(v));
}
