import { leadHero, type World } from '@kiro-boss/game-engine';
import * as THREE from 'three';
import { damp, dampAngle } from './actors/assets.js';

export const FOV = 40;
/** Three-quarter rear view: close enough to "behind" to follow, open enough to see the hero's face. */
const YAW_OFFSET = 0.7;

/**
 * Follow camera: sits behind the lead hero, looking along the direction the harvest
 * advances, leaning toward nearby action. Slowly drifts back and around while Kiro rests.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  readonly focus = new THREE.Vector3();
  private yaw = Math.PI;
  private distance = 13;
  private trauma = 0;
  private restSpin = 0;
  private readonly look = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(FOV, aspect, 0.1, 700);
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  private placed = false;
  /** Cuts to the next lead hero instead of gliding there (a different World). */
  reset(): void {
    this.placed = false;
    this.trauma = 0;
    this.restSpin = 0;
  }

  update(world: World, dt: number, now: number): void {
    const lead = leadHero(world);
    if (!this.placed && lead) {
      // First sight of the hero: start on it instead of gliding in from the origin.
      this.placed = true;
      this.focus.set(lead.pos.x, 0, lead.pos.z);
      this.yaw = world.march + Math.PI + YAW_OFFSET;
    }
    let gx = lead ? lead.pos.x : 0;
    let gz = lead ? lead.pos.z : 0;
    if (lead) {
      let sx = 0;
      let sz = 0;
      let n = 0;
      for (const foe of world.foes) {
        if (foe.phase === 'dying') continue;
        const d = Math.hypot(foe.pos.x - lead.pos.x, foe.pos.z - lead.pos.z);
        if (d > 14) continue;
        const w = foe.kind === 'boss' ? 3 : 1;
        sx += foe.pos.x * w;
        sz += foe.pos.z * w;
        n += w;
      }
      if (n > 0) {
        gx += (sx / n - gx) * 0.3;
        gz += (sz / n - gz) * 0.3;
      }
    }
    this.goal.set(gx, 0, gz);
    this.focus.x = damp(this.focus.x, this.goal.x, 2.2, dt);
    this.focus.z = damp(this.focus.z, this.goal.z, 2.2, dt);

    const resting = !world.running && world.timeScale < 0.5;
    this.restSpin = resting ? this.restSpin + dt * 0.035 : damp(this.restSpin, 0, 0.8, dt);
    // The camera sits behind the march direction: yaw is where it looks from.
    this.yaw = dampAngle(this.yaw, world.march + Math.PI + YAW_OFFSET + this.restSpin, 0.5, dt);
    const portrait = this.camera.aspect < 1 ? 1 + (1 - this.camera.aspect) * 0.6 : 1;
    const hasBoss = world.foes.some((f) => f.kind === 'boss' && f.phase !== 'dying');
    const wanted = (resting ? 15.5 : hasBoss ? 15 : 12.5) * portrait;
    this.distance = damp(this.distance, wanted, 0.9, dt);
    const height = this.distance * 0.6;

    this.camera.position.set(
      this.focus.x + Math.sin(this.yaw) * this.distance,
      height,
      this.focus.z + Math.cos(this.yaw) * this.distance,
    );
    this.look.set(this.focus.x, 0.9, this.focus.z);

    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const shake = this.trauma * this.trauma;
    if (shake > 0) {
      this.camera.position.x += Math.sin(now * 47) * shake * 0.35;
      this.camera.position.y += Math.sin(now * 53 + 1) * shake * 0.28;
      this.look.x += Math.sin(now * 41 + 2) * shake * 0.12;
    }
    this.camera.lookAt(this.look);
  }

  /** Ground point (y = 0) under normalized device coordinates, or null when looking at the sky. */
  groundAt(ndcX: number, ndcY: number): { x: number; z: number } | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, hit) ? { x: hit.x, z: hit.z } : null;
  }
}
