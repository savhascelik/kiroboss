import * as THREE from 'three';
const SEGMENTS = 8;
const RADIAL = 6;
const ROOT_RADIUS = 0.045;
const TIP_RADIUS = 0.03;
const HAND_RADIUS = 0.06;
/** Below this blend the arms are not drawn at all. */
const HIDDEN = 0.02;
/** Shoulders in the hero's inner space: right arm first, then left. */
const SHOULDERS = [new THREE.Vector3(0.2, 0.68, 0.08), new THREE.Vector3(-0.2, 0.68, 0.08)];
interface Arm {
  mesh: THREE.Mesh;
  hand: THREE.Mesh;
  pos: Float32Array;
  normal: Float32Array;
  shoulder: THREE.Vector3;
  side: number;
}
/**
 * Two thin pearl arms that grow out of the spirit to grip its weapon during a strike and
 * melt back into the body after. Each arm is a tapering tube along a quadratic curve from
 * the shoulder past a soft elbow to the grip, rewritten every frame.
 */
export class SpiritArms {
  private readonly arms: Arm[] = [];
  private readonly handGeo = new THREE.SphereGeometry(HAND_RADIUS, 8, 6);
  private readonly grip = new THREE.Vector3();
  private readonly elbow = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly t = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  constructor(parent: THREE.Object3D, material: THREE.Material) {
    const index: number[] = [];
    for (let s = 0; s < SEGMENTS; s++) {
      for (let r = 0; r < RADIAL; r++) {
        const a = s * RADIAL + r;
        const b = s * RADIAL + ((r + 1) % RADIAL);
        index.push(a, a + RADIAL, b, b, a + RADIAL, b + RADIAL);
      }
    }
    for (const [i, shoulder] of SHOULDERS.entries()) {
      const count = (SEGMENTS + 1) * RADIAL;
      const pos = new Float32Array(count * 3);
      const normal = new Float32Array(count * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setIndex(index);
      const mesh = new THREE.Mesh(geo, material);
      mesh.frustumCulled = false;
      mesh.visible = false;
      const hand = new THREE.Mesh(this.handGeo, material);
      hand.visible = false;
      parent.add(mesh, hand);
      this.arms.push({ mesh, hand, pos, normal, shoulder, side: i === 0 ? 1 : -1 });
    }
  }
  /** `grips` are in the parent's space; `blend` 0..1 grows the arms out of the body. */
  update(grips: readonly THREE.Vector3[], blend: number): void {
    const on = blend >= HIDDEN;
    for (const [i, arm] of this.arms.entries()) {
      arm.mesh.visible = on;
      arm.hand.visible = on;
      if (!on) continue;
      const target = grips[i] ?? grips[0];
      if (!target) continue;
      this.shape(arm, target, blend);
    }
  }
  private shape(arm: Arm, target: THREE.Vector3, blend: number): void {
    // Melting back pulls the whole curve into the shoulder.
    this.grip.copy(arm.shoulder).lerp(target, blend);
    this.elbow.copy(arm.shoulder).add(this.grip).multiplyScalar(0.5);
    this.elbow.x += arm.side * 0.12 * blend;
    this.elbow.y -= 0.1 * blend;
    const s = arm.shoulder;
    const e = this.elbow;
    const g = this.grip;
    for (let k = 0; k <= SEGMENTS; k++) {
      const u = k / SEGMENTS;
      const a = (1 - u) * (1 - u);
      const m = 2 * u * (1 - u);
      const c = u * u;
      this.p.set(a * s.x + m * e.x + c * g.x, a * s.y + m * e.y + c * g.y, a * s.z + m * e.z + c * g.z);
      // Curve tangent, then any steady frame around it.
      this.t.set(
        2 * (1 - u) * (e.x - s.x) + 2 * u * (g.x - e.x),
        2 * (1 - u) * (e.y - s.y) + 2 * u * (g.y - e.y),
        2 * (1 - u) * (e.z - s.z) + 2 * u * (g.z - e.z),
      );
      if (this.t.lengthSq() < 1e-8) this.t.set(0, -1, 0);
      this.t.normalize();
      this.n.set(0, 0, 1);
      if (Math.abs(this.t.z) > 0.9) this.n.set(1, 0, 0);
      this.b.crossVectors(this.t, this.n).normalize();
      this.n.crossVectors(this.b, this.t).normalize();
      const radius = (ROOT_RADIUS + (TIP_RADIUS - ROOT_RADIUS) * u) * blend;
      for (let r = 0; r < RADIAL; r++) {
        const ang = (r / RADIAL) * Math.PI * 2;
        const cx = Math.cos(ang);
        const sy = Math.sin(ang);
        const nx = this.n.x * cx + this.b.x * sy;
        const ny = this.n.y * cx + this.b.y * sy;
        const nz = this.n.z * cx + this.b.z * sy;
        const j = (k * RADIAL + r) * 3;
        arm.pos[j] = this.p.x + nx * radius;
        arm.pos[j + 1] = this.p.y + ny * radius;
        arm.pos[j + 2] = this.p.z + nz * radius;
        arm.normal[j] = nx;
        arm.normal[j + 1] = ny;
        arm.normal[j + 2] = nz;
      }
    }
    const geo = arm.mesh.geometry;
    geo.getAttribute('position').needsUpdate = true;
    geo.getAttribute('normal').needsUpdate = true;
    arm.hand.position.copy(g);
    arm.hand.scale.setScalar(Math.max(0.001, blend));
  }
  dispose(): void {
    for (const arm of this.arms) {
      arm.mesh.removeFromParent();
      arm.hand.removeFromParent();
      arm.mesh.geometry.dispose();
    }
    this.handGeo.dispose();
  }
}
