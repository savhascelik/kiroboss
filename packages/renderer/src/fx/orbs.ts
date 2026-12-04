import type { World } from '@kiro-boss/game-engine';
import * as THREE from 'three';
import { PALETTE } from '../palette.js';
import { idHash } from '../world/hash.js';
import type { ParticleSystem } from './particles.js';

const MAX = 256;

/** Code orbs: small bright shards that arc from a harvested foe into the hero. */
export class OrbView {
  private readonly mesh: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly e = new THREE.Euler();
  private readonly practice = new THREE.Color(0xf2efe8);
  private readonly code = new THREE.Color(PALETTE.code).multiplyScalar(2.2);

  constructor(scene: THREE.Scene, private readonly glow: ParticleSystem) {
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.11, 0), mat, MAX);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  update(world: World, now: number): void {
    let n = 0;
    for (const orb of world.orbs) {
      if (n >= MAX) break;
      const hero = world.heroes.find((h) => h.id === orb.heroId);
      const tx = hero ? hero.pos.x : orb.from.x;
      const tz = hero ? hero.pos.z : orb.from.z;
      const t = Math.max(0, orb.t);
      const e = t * t * (3 - 2 * t);
      const swirl = (idHash(orb.id) - 0.5) * 3.2 * Math.sin(Math.PI * e);
      const dx = tx - orb.from.x;
      const dz = tz - orb.from.z;
      const len = Math.hypot(dx, dz) || 1;
      this.p.set(
        orb.from.x + dx * e + (-dz / len) * swirl,
        0.7 + Math.sin(Math.PI * e) * (1.8 + idHash(orb.id, 3) * 1.2) + (orb.t < 0 ? 0.2 : 0),
        orb.from.z + dz * e + (dx / len) * swirl,
      );
      this.e.set(now * 3 + orb.id, now * 4, 0);
      const size = orb.t < 0 ? 0.6 : 1 + 0.4 * Math.sin(Math.PI * e);
      this.m.compose(this.p, this.q.setFromEuler(this.e), this.s.set(size, size, size));
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, orb.value > 0 ? this.code : this.practice);
      if (orb.t >= 0 && (orb.id + Math.floor(now * 60)) % 2 === 0) {
        this.glow.emit({
          x: this.p.x,
          y: this.p.y,
          z: this.p.z,
          life: 0.35,
          size: 0.26,
          grow: 0.2,
          color: orb.value > 0 ? PALETTE.code : 0xffffff,
        });
      }
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
