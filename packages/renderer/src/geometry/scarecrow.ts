import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from '../textures.js';

/** Where the scythe hand sits on the crossbar (scarecrow space, base at y = 0, facing +z). */
export const SCYTHE_HAND = { x: 0.72, y: 1.5, z: 0.08 } as const;
/** Height of the sack head's center. */
export const SCARECROW_HEAD_Y = 1.88;

export interface ScarecrowGeometries {
  /** Pole and crossbar (wood). */
  frame: THREE.BufferGeometry;
  /** Sack head with uvs for the stitched face (u = 0.25 faces +z). */
  head: THREE.BufferGeometry;
  hat: THREE.BufferGeometry;
  /** Ragged shirt and sleeves hanging from the crossbar, plus the rope at the neck. */
  coat: THREE.BufferGeometry;
  /** Scythe in grip space: the hand at the origin, the handle up +y, the blade out along -x. */
  scytheHandle: THREE.BufferGeometry;
  scytheBlade: THREE.BufferGeometry;
}

/** Adds a flat white vertex color so every merged part shares the same attributes. */
function plain(geo: THREE.BufferGeometry, shade = 1): THREE.BufferGeometry {
  const count = geo.getAttribute('position').count;
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(shade), 3));
  return geo;
}

/**
 * A hanging rag: a plane whose bottom edge is torn, bulged toward `bulge` z and
 * shaded darker in its folds. `top` is the y of its upper edge, `x0`..`x1` its span.
 */
function rag(rnd: () => number, x0: number, x1: number, top: number, height: number, bulge: number): THREE.BufferGeometry {
  const w = x1 - x0;
  const geo = new THREE.PlaneGeometry(w, height, 7, 6);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tears = Array.from({ length: 8 }, () => rnd() * height * 0.35);
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / w + 0.5;
    const v = pos.getY(i) / height + 0.5;
    const col = Math.min(7, Math.round(u * 7));
    // Torn hem: the lowest rows are pulled up by a per-column tear.
    const y = top - height + v * height + (v < 0.2 ? tears[col]! * (1 - v / 0.2) : 0);
    const z = bulge * Math.sin(u * Math.PI) * (0.4 + 0.6 * v);
    pos.setXYZ(i, x0 + u * w, y, z);
    const fold = 0.72 + 0.28 * Math.abs(Math.sin(u * 11 + rnd() * 0.6));
    colors[i * 3] = fold;
    colors[i * 3 + 1] = fold;
    colors[i * 3 + 2] = fold;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function lathe(points: Array<[number, number]>, segments: number): THREE.BufferGeometry {
  return new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments);
}

/** Every scarecrow part, built once and shared by all scarecrow views. */
export function scarecrowGeometries(): ScarecrowGeometries {
  const rnd = seeded(23);
  const pole = new THREE.CylinderGeometry(0.04, 0.05, 2.0, 6).translate(0, 1.0, 0);
  const bar = new THREE.CylinderGeometry(0.032, 0.032, 1.5, 6).rotateZ(Math.PI / 2).translate(0, 1.52, 0);
  const frame = mergeGeometries([pole, bar]) ?? pole;

  const head = new THREE.SphereGeometry(0.24, 18, 12).scale(1, 1.12, 0.95).translate(0, SCARECROW_HEAD_Y, 0);

  const hat = lathe(
    [[0, 0], [0.44, 0], [0.45, 0.02], [0.2, 0.045], [0.18, 0.2], [0.11, 0.34], [0.04, 0.44], [0, 0.45]],
    14,
  ).translate(0, 2.06, 0);
  // Bend the hat's tip over to one side.
  const hp = hat.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < hp.count; i++) {
    const lift = Math.max(0, hp.getY(i) - 2.3);
    hp.setX(i, hp.getX(i) + lift * lift * 1.8);
  }
  hat.computeVertexNormals();

  const parts = [
    rag(rnd, -0.3, 0.3, 1.56, 0.88, 0.1),
    rag(rnd, -0.3, 0.3, 1.56, 0.82, -0.08),
    rag(rnd, 0.26, 0.86, 1.58, 0.3, 0.05),
    rag(rnd, 0.26, 0.86, 1.58, 0.28, -0.05),
    rag(rnd, -0.86, -0.26, 1.58, 0.3, 0.05),
    rag(rnd, -0.86, -0.26, 1.58, 0.28, -0.05),
    plain(new THREE.TorusGeometry(0.1, 0.03, 6, 12).rotateX(Math.PI / 2).translate(0, 1.66, 0), 0.6),
  ];
  const coat = mergeGeometries(parts) ?? parts[0]!;
  coat.computeVertexNormals();

  const scytheHandle = new THREE.CylinderGeometry(0.024, 0.028, 1.6, 6).translate(0, 0.3, 0);
  const blade = new THREE.Shape();
  blade.moveTo(0, 0.04);
  blade.quadraticCurveTo(-0.36, 0.22, -0.8, -0.14);
  blade.quadraticCurveTo(-0.38, 0.04, 0, -0.06);
  blade.closePath();
  const scytheBlade = new THREE.ExtrudeGeometry(blade, { depth: 0.014, bevelEnabled: false, curveSegments: 10 }).translate(0, 1.08, -0.007);
  for (const part of [pole, bar, ...parts]) if (part !== frame && part !== coat) part.dispose();
  return { frame, head, hat, coat, scytheHandle, scytheBlade };
}
