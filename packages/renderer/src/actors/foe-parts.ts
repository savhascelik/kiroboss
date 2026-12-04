import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../palette.js';

/** Dark curling tendrils on the boss's crown. Built in unit-pumpkin space. */
export function bossCrown(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x3a361c, roughness: 0.8 });
  for (let i = 0; i < 3; i++) {
    const base = (i / 3) * Math.PI * 2 + 0.4;
    const points: THREE.Vector3[] = [];
    for (let s = 0; s <= 12; s++) {
      const t = s / 12;
      const a = base + t * 4.2;
      const r = 0.12 + t * 0.42 * (1 - t * 0.4);
      points.push(new THREE.Vector3(Math.cos(a) * r, 0.5 + t * 0.32 - t * t * 0.35, Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    const tube = new THREE.TubeGeometry(curve, 40, 0.028, 6, false);
    // Taper the tendril toward its tip.
    const pos = tube.getAttribute('position') as THREE.BufferAttribute;
    const segments = 41;
    const radial = 7;
    for (let s = 0; s < segments; s++) {
      const t = s / (segments - 1);
      const center = curve.getPoint(t);
      for (let r = 0; r < radial; r++) {
        const idx = s * radial + r;
        const k = 1 - t * 0.85;
        pos.setXYZ(
          idx,
          center.x + (pos.getX(idx) - center.x) * k,
          center.y + (pos.getY(idx) - center.y) * k,
          center.z + (pos.getZ(idx) - center.z) * k,
        );
      }
    }
    tube.computeVertexNormals();
    group.add(new THREE.Mesh(tube, mat));
  }
  return group;
}

/** Ground ring under a foe the player marked. Four short arcs, slowly turning. */
export function markRing(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const ring = new THREE.RingGeometry(0.92, 1, 24, 1, (i / 4) * Math.PI * 2 + 0.25, Math.PI / 2 - 0.5);
    ring.rotateX(-Math.PI / 2);
    parts.push(ring);
  }
  const geo = mergeGeometries(parts) ?? new THREE.BufferGeometry();
  for (const part of parts) part.dispose();
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(PALETTE.mark).multiplyScalar(1.5),
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 6;
  return mesh;
}
