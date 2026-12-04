import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { leafGeometry } from '../geometry/pumpkin.js';
import { PALETTE } from '../palette.js';
import { cellHash, cellNoise } from './hash.js';

const CELL = 1.5;
const HALF = 34;
const CAPACITY = (HALF * 2 + 1) ** 2;

function tuftGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const blade = new THREE.ConeGeometry(0.025, 0.5 + (i % 3) * 0.14, 3, 1);
    blade.translate(0, 0.25, 0);
    blade.rotateZ((i - 2) * 0.22);
    blade.rotateY(i * 1.3);
    blades.push(blade);
  }
  const merged = mergeGeometries(blades);
  for (const b of blades) b.dispose();
  return merged ?? new THREE.BufferGeometry();
}

/** Fallen leaves and dry grass tufts scattered on the soil around the focus. */
export class FieldLitter {
  private readonly leaves: THREE.InstancedMesh;
  private readonly tufts: THREE.InstancedMesh;
  private center = { x: Number.NaN, z: Number.NaN };

  constructor(scene: THREE.Scene) {
    const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide });
    this.leaves = new THREE.InstancedMesh(leafGeometry(), leafMat, CAPACITY);
    const tuftMat = new THREE.MeshStandardMaterial({ roughness: 1 });
    this.tufts = new THREE.InstancedMesh(tuftGeometry(), tuftMat, Math.ceil(CAPACITY / 3));
    for (const mesh of [this.leaves, this.tufts]) {
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
  }

  update(focus: THREE.Vector3): void {
    const cx = Math.round(focus.x / CELL / 4) * 4;
    const cz = Math.round(focus.z / CELL / 4) * 4;
    if (cx === this.center.x && cz === this.center.z) return;
    this.center = { x: cx, z: cz };
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    let leaves = 0;
    let tufts = 0;
    for (let ix = cx - HALF; ix <= cx + HALF; ix++) {
      for (let iz = cz - HALF; iz <= cz + HALF; iz++) {
        const h = cellHash(ix, iz, 21);
        const x = (ix + cellHash(ix, iz, 22)) * CELL;
        const z = (iz + cellHash(ix, iz, 23)) * CELL;
        if (h < 0.42 + 0.3 * cellNoise(ix / 9, iz / 9)) {
          const k = 0.22 + cellHash(ix, iz, 24) * 0.22;
          e.set((cellHash(ix, iz, 25) - 0.5) * 0.5, cellHash(ix, iz, 26) * Math.PI * 2, 0);
          m.compose(p.set(x, 0.02, z), q.setFromEuler(e), s.set(k, k, k));
          this.leaves.setMatrixAt(leaves, m);
          const palette = PALETTE.leaves;
          c.setHex(palette[Math.floor(cellHash(ix, iz, 27) * palette.length)]!);
          this.leaves.setColorAt(leaves++, c);
        } else if (h > 0.9 && tufts < this.tufts.instanceMatrix.count) {
          const k = 0.6 + cellHash(ix, iz, 28) * 0.8;
          e.set(0, cellHash(ix, iz, 29) * Math.PI * 2, 0);
          m.compose(p.set(x, 0, z), q.setFromEuler(e), s.set(k, k * (0.7 + cellHash(ix, iz, 30) * 0.6), k));
          this.tufts.setMatrixAt(tufts, m);
          c.setHex(PALETTE.straw).multiplyScalar(0.55 + cellHash(ix, iz, 31) * 0.5);
          this.tufts.setColorAt(tufts++, c);
        }
      }
    }
    this.leaves.count = leaves;
    this.tufts.count = tufts;
    for (const mesh of [this.leaves, this.tufts]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
