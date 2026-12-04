import * as THREE from 'three';

/**
 * Kiro hero body: a smooth floating spirit with a rounded head and a flowing hem.
 * Height about 1.1, origin at the hem. The hem ripples in the vertex shader.
 */
export function heroBodyGeometry(): THREE.BufferGeometry {
  const profile: Array<[number, number]> = [
    [0.0, 0.2],
    [0.16, 0.15],
    [0.3, 0.07],
    [0.45, 0.0],
    [0.41, 0.12],
    [0.385, 0.3],
    [0.41, 0.5],
    [0.43, 0.66],
    [0.4, 0.82],
    [0.32, 0.96],
    [0.19, 1.06],
    [0.07, 1.11],
    [0.0, 1.12],
  ];
  const points = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(points, 64);
  geo.computeVertexNormals();
  return geo;
}

/** One eye: a tall rounded oval, placed by the hero view. */
export function heroEyeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 20, 14);
  geo.scale(0.052, 0.098, 0.03);
  return geo;
}

/** Frost blade: a long, thin crystal with a sharp tip. Origin at the grip, pointing +y. */
export function bladeGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.05, 0.1);
  shape.lineTo(0.045, 0.72);
  shape.lineTo(0, 0.95);
  shape.lineTo(-0.045, 0.72);
  shape.lineTo(-0.05, 0.1);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.006);
  return geo;
}

/** Crescent arc in the XZ plane used by blade strikes (sweeps around +z). */
export function arcGeometry(inner = 0.85, outer = 1.35, sweep = Math.PI * 0.95): THREE.BufferGeometry {
  const geo = new THREE.RingGeometry(inner, outer, 40, 1, Math.PI / 2 - sweep / 2, sweep);
  // (x, y, 0) -> (x, 0, y): the arc is centered on +z and seen from both sides.
  geo.rotateX(Math.PI / 2);
  // Store the normalized angle along the arc in uv.x so shaders can shape the swoosh.
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const start = Math.PI / 2 - sweep / 2;
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    uv.setXY(i, (a - start) / sweep, (r - inner) / (outer - inner));
  }
  return geo;
}
