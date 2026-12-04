import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export interface PumpkinShape {
  ribs: number;
  /** Height relative to width. */
  squash: number;
  /** How deep the grooves between ribs are, 0..0.3. */
  groove: number;
  /** Depth of the top and bottom dimples. */
  dimple: number;
  detail: number;
}

const DEFAULT_SHAPE: PumpkinShape = { ribs: 10, squash: 0.74, groove: 0.11, dimple: 0.2, detail: 1 };

/**
 * Unit pumpkin (radius 1, base at y = -squash). Ribs are carved from a sphere,
 * the front (+z) sits on a rib crest so a carved face fits, and grooves are
 * darkened through vertex colors so one material serves every pumpkin.
 */
export function pumpkinGeometry(shape: Partial<PumpkinShape> = {}): THREE.BufferGeometry {
  const s = { ...DEFAULT_SHAPE, ...shape };
  const base = new THREE.SphereGeometry(1, Math.round(56 * s.detail), Math.round(30 * s.detail));
  base.deleteAttribute('uv');
  base.deleteAttribute('normal');
  const geo = mergeVertices(base);
  base.dispose();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const ring = Math.hypot(v.x, v.z);
    const phi = Math.atan2(v.z, v.x) - Math.PI / 2;
    const crest = Math.pow(Math.abs(Math.cos((phi * s.ribs) / 2)), 0.55);
    const radial = 1 - s.groove * (1 - crest);
    const pole = Math.pow(Math.max(0, 1 - ring), 2.2);
    const y = v.y * s.squash - Math.sign(v.y) * s.dimple * pole * s.squash;
    pos.setXYZ(i, v.x * radial, y, v.z * radial);
    const shade = 0.62 + 0.38 * crest - 0.18 * pole;
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade * (0.94 + 0.06 * crest);
    colors[i * 3 + 2] = shade * 0.92;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Short bent stem that sits in the top dimple of a unit pumpkin. */
export function stemGeometry(height = 0.42, bend = 0.25, radius = 0.09): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.02, height * 0.45, 0),
    new THREE.Vector3(bend * 0.5, height * 0.85, 0.02),
    new THREE.Vector3(bend, height, 0.04),
  ]);
  const tube = new THREE.TubeGeometry(curve, 10, radius, 7, false);
  tube.translate(0, 0.54, 0);
  return tube;
}

/** Curved plane that hugs the front of a unit pumpkin, for the carved face mask. */
export function faceGeometry(squash = 0.74, width = 1.15, height = 0.86): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 28, 20);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i) * squash;
    const inside = 1 - x * x - (y / squash) * (y / squash);
    pos.setXYZ(i, x, y, Math.sqrt(Math.max(0, inside)) + 0.018);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Flat autumn leaf lying on the ground (in the XZ plane). */
export function leafGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.5);
  shape.bezierCurveTo(0.32, -0.3, 0.38, 0.2, 0, 0.55);
  shape.bezierCurveTo(-0.38, 0.2, -0.32, -0.3, 0, -0.5);
  const geo = new THREE.ShapeGeometry(shape, 6);
  geo.rotateX(-Math.PI / 2);
  return geo;
}
