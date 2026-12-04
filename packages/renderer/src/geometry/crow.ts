import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface CrowGeometries {
  /** Low-poly body, head and tail, facing +z, centered on the origin. */
  body: THREE.BufferGeometry;
  beak: THREE.BufferGeometry;
  /** One wing plane hinged at the shoulder (x = 0), reaching out along +x. Mirror it for the other side. */
  wing: THREE.BufferGeometry;
}

function strip(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.deleteAttribute('uv');
  return geo;
}

/** A crow small enough to read as a silhouette against the fog. */
export function crowGeometries(): CrowGeometries {
  const torso = strip(new THREE.SphereGeometry(0.17, 7, 5).scale(0.8, 0.72, 1.55));
  const head = strip(new THREE.SphereGeometry(0.1, 6, 4).translate(0, 0.07, 0.25));
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-0.04, 0);
  tailShape.lineTo(0.04, 0);
  tailShape.lineTo(0.11, -0.26);
  tailShape.lineTo(0, -0.22);
  tailShape.lineTo(-0.11, -0.26);
  tailShape.closePath();
  const tail = strip(new THREE.ShapeGeometry(tailShape).rotateX(Math.PI / 2).translate(0, 0.02, -0.2));
  // ShapeGeometry is indexed like the spheres, so the parts merge into one mesh.
  const body = mergeGeometries([torso, head, tail]) ?? torso;
  body.computeVertexNormals();

  const beak = new THREE.ConeGeometry(0.035, 0.14, 5).rotateX(Math.PI / 2).translate(0, 0.06, 0.38);

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.1);
  wingShape.quadraticCurveTo(0.22, 0.14, 0.46, 0.02);
  wingShape.lineTo(0.42, -0.04);
  wingShape.lineTo(0.36, -0.02);
  wingShape.lineTo(0.31, -0.1);
  wingShape.lineTo(0.24, -0.06);
  wingShape.lineTo(0.17, -0.13);
  wingShape.lineTo(0.08, -0.08);
  wingShape.lineTo(0, -0.12);
  wingShape.closePath();
  // Lay the wing flat (XZ plane): shape y becomes the body's +z.
  const wing = new THREE.ShapeGeometry(wingShape).rotateX(Math.PI / 2);
  for (const part of [torso, head, tail]) if (part !== body) part.dispose();
  return { body, beak, wing };
}
