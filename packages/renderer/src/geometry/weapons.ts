import type { WeaponFamily } from '@kiro-boss/protocol';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
/**
 * Procedural frost weapons. Every geometry has its origin at the grip and points along +y,
 * like the old crystal blade, so the hero view can hold any of them on the same pivot.
 */
function flat(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = geo.index ? geo.toNonIndexed() : geo;
  if (!out.getAttribute('uv')) out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(out.getAttribute('position').count * 2), 2));
  return out;
}
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts.map(flat), false);
  if (!merged) throw new Error('weapon geometry merge failed');
  merged.computeVertexNormals();
  return merged;
}
function extrude(shape: THREE.Shape, depth: number): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 1,
    curveSegments: 14,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}
function shaft(radius: number, length: number, at = 0): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius, radius * 0.85, length, 8, 1);
  geo.translate(0, at + length / 2, 0);
  return geo;
}
function crystal(sx: number, sy: number, sz: number, x: number, y: number, z = 0): THREE.BufferGeometry {
  const geo = new THREE.OctahedronGeometry(1, 0);
  geo.scale(sx, sy, sz);
  geo.translate(x, y, z);
  return geo;
}
/** Frost hammer: a long haft under a broad ice block with a spike on each face. */
export function hammerGeometry(): THREE.BufferGeometry {
  const head = new THREE.BoxGeometry(0.44, 0.22, 0.24);
  head.translate(0, 0.98, 0);
  return merge([
    shaft(0.03, 0.92),
    head,
    crystal(0.12, 0.09, 0.09, 0.28, 0.98),
    crystal(0.12, 0.09, 0.09, -0.28, 0.98),
    crystal(0.05, 0.1, 0.05, 0, 1.15),
    crystal(0.045, 0.07, 0.045, 0, -0.04),
  ]);
}
/** Crescent blade: a curved sweep that thins to a hooked tip. */
export function crescentGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.03, 0);
  shape.lineTo(0.05, 0.08);
  shape.quadraticCurveTo(0.46, 0.5, 0.08, 1.08);
  shape.quadraticCurveTo(0.24, 0.52, -0.05, 0.12);
  shape.closePath();
  const guard = new THREE.BoxGeometry(0.2, 0.035, 0.05);
  guard.translate(0, 0.04, 0);
  return merge([extrude(shape, 0.016), guard, crystal(0.03, 0.06, 0.03, 0, -0.05)]);
}
/** One of the twin daggers: short, wide at the guard, quick to read in motion. */
export function daggerGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.055, 0.07);
  shape.lineTo(0.042, 0.38);
  shape.lineTo(0, 0.56);
  shape.lineTo(-0.042, 0.38);
  shape.lineTo(-0.055, 0.07);
  shape.closePath();
  const guard = new THREE.BoxGeometry(0.16, 0.03, 0.04);
  guard.translate(0, 0.02, 0);
  return merge([extrude(shape, 0.012), guard]);
}
/** Frost lance: a thin shaft with a long diamond point and a crystal collar. */
export function lanceGeometry(): THREE.BufferGeometry {
  return merge([
    shaft(0.022, 1.32, -0.12),
    crystal(0.075, 0.3, 0.075, 0, 1.46),
    crystal(0.06, 0.05, 0.06, 0, 1.14),
    crystal(0.03, 0.06, 0.03, 0, -0.16),
  ]);
}
export type WeaponGeometries = Readonly<Record<WeaponFamily, THREE.BufferGeometry>>;
/** Built once per renderer; daggers share one geometry for both hands. */
export function weaponGeometries(): WeaponGeometries {
  return {
    hammer: hammerGeometry(),
    crescent: crescentGeometry(),
    daggers: daggerGeometry(),
    lance: lanceGeometry(),
  };
}
/** Distance from the grip to the striking end, for trails and thrown flight. */
export const WEAPON_LENGTH: Readonly<Record<WeaponFamily, number>> = {
  hammer: 1.05,
  crescent: 1.0,
  daggers: 0.56,
  lance: 1.6,
};
