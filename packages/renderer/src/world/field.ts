import * as THREE from 'three';
import { faceGeometry, pumpkinGeometry, stemGeometry } from '../geometry/pumpkin.js';
import { PALETTE } from '../palette.js';
import { faceTexture, softDotTexture } from '../textures.js';
import { cellHash, cellNoise } from './hash.js';

const CELL = 2.7;
const HALF = 22;
const CAPACITY = (HALF * 2 + 1) ** 2;

interface Slot {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  scale: number;
  /** Current scale factor (pumpkins duck away when an actor stands on them). */
  give: number;
  sleeper: boolean;
}

export interface Avoider {
  x: number;
  z: number;
  r: number;
}

/**
 * The endless field: half-buried pumpkins scattered by a hash of their cell,
 * rebuilt around the camera focus whenever it crosses a cell boundary.
 */
export class PumpkinField {
  private readonly bodies: THREE.InstancedMesh;
  private readonly stems: THREE.InstancedMesh;
  private readonly shadows: THREE.InstancedMesh;
  private readonly faces: THREE.InstancedMesh;
  private readonly faceMaterial: THREE.MeshBasicMaterial;
  private slots: Slot[] = [];
  private center = { x: Number.NaN, z: Number.NaN };
  private readonly m = new THREE.Matrix4();
  private readonly s = new THREE.Vector3();
  private readonly color = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });
    this.bodies = new THREE.InstancedMesh(pumpkinGeometry({ detail: 0.6 }), bodyMat, CAPACITY);
    const stemMat = new THREE.MeshStandardMaterial({ color: PALETTE.stem, roughness: 0.9 });
    this.stems = new THREE.InstancedMesh(stemGeometry(), stemMat, CAPACITY);
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: softDotTexture(),
      color: 0x000000,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    this.shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, CAPACITY);
    this.faceMaterial = new THREE.MeshBasicMaterial({
      map: faceTexture('grin'),
      color: PALETTE.face,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.faces = new THREE.InstancedMesh(faceGeometry(), this.faceMaterial, 64);
    for (const mesh of [this.bodies, this.stems, this.shadows, this.faces]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);
    }
    this.shadows.renderOrder = -4;
  }

  private rebuild(cx: number, cz: number): void {
    this.slots = [];
    let faceCount = 0;
    for (let ix = cx - HALF; ix <= cx + HALF; ix++) {
      for (let iz = cz - HALF; iz <= cz + HALF; iz++) {
        const density = 0.1 + 0.4 * cellNoise(ix / 7, iz / 7);
        if (cellHash(ix, iz, 1) > density) continue;
        const big = cellHash(ix, iz, 2) < 0.05;
        const scale = (big ? 0.85 : 0.32) + cellHash(ix, iz, 3) * (big ? 0.4 : 0.4);
        const x = (ix + 0.15 + cellHash(ix, iz, 4) * 0.7) * CELL;
        const z = (iz + 0.15 + cellHash(ix, iz, 5) * 0.7) * CELL;
        const sink = 0.74 * scale * (0.25 + cellHash(ix, iz, 6) * 0.3);
        const euler = new THREE.Euler(
          (cellHash(ix, iz, 7) - 0.5) * 0.35,
          cellHash(ix, iz, 8) * Math.PI * 2,
          (cellHash(ix, iz, 9) - 0.5) * 0.35,
        );
        const ripe = cellHash(ix, iz, 10) < 0.68;
        const palette = ripe ? PALETTE.ripe : PALETTE.dormant;
        this.color.setHex(palette[Math.floor(cellHash(ix, iz, 11) * palette.length)]!);
        this.bodies.setColorAt(this.slots.length, this.color);
        const sleeper = ripe && faceCount < 64 && cellHash(ix, iz, 12) < 0.05;
        if (sleeper) faceCount++;
        this.slots.push({
          pos: new THREE.Vector3(x, 0.74 * scale - sink, z),
          quat: new THREE.Quaternion().setFromEuler(euler),
          scale,
          give: 1,
          sleeper,
        });
      }
    }
    this.bodies.count = this.stems.count = this.shadows.count = this.slots.length;
    this.faces.count = faceCount;
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
    this.writeAll();
  }

  private writeAll(): void {
    let face = 0;
    this.slots.forEach((slot, i) => {
      const k = slot.scale * slot.give;
      this.s.set(k, k, k);
      this.m.compose(slot.pos, slot.quat, this.s);
      this.bodies.setMatrixAt(i, this.m);
      this.stems.setMatrixAt(i, this.m);
      if (slot.sleeper) this.faces.setMatrixAt(face++, this.m);
      this.s.set(slot.scale * 2.3 * slot.give, 1, slot.scale * 2.3 * slot.give);
      this.m.compose(new THREE.Vector3(slot.pos.x, 0.015, slot.pos.z), new THREE.Quaternion(), this.s);
      this.shadows.setMatrixAt(i, this.m);
    });
    for (const mesh of [this.bodies, this.stems, this.shadows, this.faces]) mesh.instanceMatrix.needsUpdate = true;
  }

  update(focus: THREE.Vector3, avoid: Avoider[], dt: number, time: number): void {
    const cx = Math.round(focus.x / CELL);
    const cz = Math.round(focus.z / CELL);
    if (cx !== this.center.x || cz !== this.center.z) {
      this.center = { x: cx, z: cz };
      this.rebuild(cx, cz);
    }
    let changed = false;
    const ease = 1 - Math.exp(-dt * 6);
    for (const slot of this.slots) {
      let goal = 1;
      for (const a of avoid) {
        const d = Math.hypot(slot.pos.x - a.x, slot.pos.z - a.z) - slot.scale;
        if (d < a.r) goal = Math.min(goal, Math.max(0, d / a.r));
      }
      const next = slot.give + (goal - slot.give) * ease;
      if (Math.abs(next - slot.give) > 0.002) {
        slot.give = next;
        changed = true;
      }
    }
    if (changed) this.writeAll();
    this.faceMaterial.opacity = 0.35 + 0.25 * Math.sin(time * 0.9) ** 2;
  }
}
