import { leadHero, type FxEvent, type World } from '@kiro-boss/game-engine';
import * as THREE from 'three';
import { damp, dampAngle } from './actors/assets.js';
import { CameraDirector } from './camera/director.js';
import {
  bossFraming,
  duelFraming,
  followFraming,
  MAX_DAMP_RATE,
  orbitFraming,
  type Framing,
} from './camera/shots.js';
export const FOV = 40;
/** Seconds after a shot change during which the focus glides at the slow transition rate. */
const TRANSITION_SECONDS = 2.5;
/**
 * Camera rig: a director picks the shot (wide follow, boss pull-back, duel, knockout orbit,
 * round replay drift) and the rig glides toward its framing, adding shake on impacts.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  readonly focus = new THREE.Vector3();
  readonly director = new CameraDirector();
  private yaw = Math.PI;
  private distance = 14;
  private height = 0.58;
  private trauma = 0;
  private restSpin = 0;
  private drift = 0;
  private orbitT = 0;
  private orbitYaw = 0;
  private clock = 0;
  private placed = false;
  private resetPending = false;
  private readonly look = new THREE.Vector3();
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
  /** Cuts to the next World instead of gliding there (a duel, a replay, or back to the field). */
  reset(): void {
    this.placed = false;
    this.resetPending = true;
    this.trauma = 0;
    this.restSpin = 0;
    this.drift = 0;
  }
  /** Lets the director see an effect (boss rise, critical hit, weapon clash, knockout). */
  notice(world: World, fx: FxEvent, now: number): void {
    this.director.notice(world, fx, now);
  }
  /** Slow-motion factor of the current moment at real time `now`. */
  timeScale(now: number): number {
    return this.director.timeScale(now);
  }
  private framing(world: World, dt: number): Framing {
    const lead = leadHero(world);
    const leadPos = lead ? lead.pos : null;
    switch (this.director.update(world, this.clock)) {
      case 'bossRise': {
        const boss = this.director.livingBoss(world);
        if (boss) return bossFraming(world, leadPos, boss.pos);
        break;
      }
      case 'duel': {
        const other = world.heroes.find((h) => h !== lead);
        if (leadPos && other) return duelFraming(leadPos, other.pos, this.yaw);
        break;
      }
      case 'knockout': {
        this.orbitT += dt;
        const loser = world.heroes.find((h) => h.id === this.director.loserId) ?? world.heroes.find((h) => h !== lead) ?? lead;
        if (loser) return orbitFraming(loser.pos, this.orbitYaw, this.orbitT);
        break;
      }
      case 'roundReplay':
        this.drift += dt * 0.06;
        return followFraming(world, leadPos, this.drift);
      case 'follow':
        break;
    }
    return followFraming(world, leadPos, this.restSpin);
  }
  update(world: World, dt: number, now: number): void {
    this.clock = now;
    if (this.resetPending) {
      this.resetPending = false;
      this.director.reset(world, now);
    }
    const resting = !world.running && world.timeScale < 0.5;
    this.restSpin = resting ? this.restSpin + dt * 0.035 : damp(this.restSpin, 0, 0.8, dt);
    const frame = this.framing(world, dt);
    const lead = leadHero(world);
    if (!this.placed && lead) {
      // First sight of this World: start on its framing instead of gliding in from elsewhere.
      this.placed = true;
      this.focus.set(frame.x, 0, frame.z);
      this.yaw = frame.yaw;
      this.distance = frame.distance;
      this.height = frame.height;
      this.orbitT = 0;
      this.orbitYaw = this.yaw;
    }
    const transition = now - this.director.shotAt < TRANSITION_SECONDS;
    const focusRate = transition ? MAX_DAMP_RATE : 2.2;
    this.focus.x = damp(this.focus.x, frame.x, focusRate, dt);
    this.focus.z = damp(this.focus.z, frame.z, focusRate, dt);
    this.yaw = dampAngle(this.yaw, frame.yaw, 0.5, dt);
    const portrait = this.camera.aspect < 1 ? 1 + (1 - this.camera.aspect) * 0.6 : 1;
    this.distance = damp(this.distance, frame.distance * portrait, MAX_DAMP_RATE, dt);
    this.height = damp(this.height, frame.height, MAX_DAMP_RATE, dt);
    const height = this.distance * this.height;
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
