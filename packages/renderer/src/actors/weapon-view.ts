import { PEAK_STATE, type WeaponFamily } from '@kiro-boss/protocol';
import * as THREE from 'three';
import { WEAPON_LENGTH } from '../geometry/weapons.js';
import { jitter, rand } from '../fx/random.js';
import type { Trail } from '../fx/trail.js';
import { damp, easeOutBack, type ActorContext } from './assets.js';
import type { WeaponPose } from './weapon-pose.js';
/** Length of the frost-shard morph into a new weapon (a model change). */
export const SHIFT_SECONDS = 0.6;
const SHIFT_SWAP = 0.25;
/** A thrown weapon flies out to the target and back in this time. */
export const THROW_SECONDS = 0.5;
interface Hand {
  pivot: THREE.Group;
  grip: THREE.Group;
  mesh: THREE.Mesh;
}
export interface WeaponFrame {
  weapon: WeaponFamily;
  pose: WeaponPose;
  striking: boolean;
  /** Seconds of the strike swing done; drives throw and spectral timing. */
  progress: number;
  technique: string;
  /** Distance from the grip to the target, for thrown flight. */
  targetDistance: number;
  peak: boolean;
  /** Extra brightness from hits and pulses. */
  pulse: number;
  dt: number;
  now: number;
  camera: THREE.Camera;
  presence: number;
}
/**
 * The hero's floating weapon: one mesh per family (two for the daggers), a translucent
 * spectral twin, a thrown flight, the peak state of a passing test and the morph on a model change.
 */
export class WeaponView {
  private readonly hands: Hand[] = [];
  private readonly spectral: Hand;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly ghostMat: THREE.MeshBasicMaterial;
  private readonly trail: Trail;
  private current: WeaponFamily;
  private next: WeaponFamily | null = null;
  private shiftT = SHIFT_SECONDS;
  private peakScale = 1;
  private spectralAlpha = 0;
  private flightT = THROW_SECONDS;
  private flightDist = 0;
  private flightArmed = true;
  private readonly tip = new THREE.Vector3();
  constructor(private readonly ctx: ActorContext, parent: THREE.Object3D, weapon: WeaponFamily, private readonly color: number, trail: number) {
    this.current = weapon;
    this.mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), toneMapped: false });
    this.ghostMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(1.2),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    for (const side of [1, -1]) this.hands.push(this.makeHand(parent, this.mat, side));
    this.spectral = this.makeHand(parent, this.ghostMat, -1);
    this.trail = ctx.makeTrail(trail);
    this.dress(weapon);
  }
  private makeHand(parent: THREE.Object3D, material: THREE.Material, side: number): Hand {
    const pivot = new THREE.Group();
    pivot.position.set(0.14 * side, 0.55, 0);
    const grip = new THREE.Group();
    grip.position.z = 0.52;
    const mesh = new THREE.Mesh(this.ctx.assets.weapons[this.current], material);
    mesh.rotation.x = Math.PI / 2;
    grip.add(mesh);
    pivot.add(grip);
    parent.add(pivot);
    return { pivot, grip, mesh };
  }
  /** Puts the family's geometry into the hands; only the daggers use the second hand. */
  private dress(weapon: WeaponFamily): void {
    const twin = weapon === 'daggers';
    for (const [i, hand] of this.hands.entries()) {
      hand.mesh.geometry = this.ctx.assets.weapons[weapon];
      hand.pivot.visible = i === 0 || twin;
      hand.pivot.position.x = twin ? (i === 0 ? 0.16 : -0.16) : 0;
    }
    this.spectral.mesh.geometry = this.ctx.assets.weapons[weapon];
    this.spectral.pivot.position.x = 0;
  }
  get weapon(): WeaponFamily {
    return this.next ?? this.current;
  }
  private burst(n: number): void {
    const hand = this.hands[0]!;
    hand.mesh.getWorldPosition(this.tip);
    for (let i = 0; i < n; i++) {
      this.ctx.glow.emit({
        x: this.tip.x + jitter(0.5),
        y: this.tip.y + jitter(0.5),
        z: this.tip.z + jitter(0.5),
        vx: jitter(3),
        vy: 0.5 + rand() * 2,
        vz: jitter(3),
        life: 0.5,
        size: 0.1,
        grow: 0.2,
        color: i % 3 === 0 ? 0xffffff : this.color,
        drag: 2,
      });
    }
  }
  update(f: WeaponFrame): void {
    if (f.weapon !== this.weapon) {
      this.next = f.weapon;
      this.shiftT = 0;
    }
    let morph = 1;
    if (this.shiftT < SHIFT_SECONDS) {
      const before = this.shiftT;
      this.shiftT = Math.min(SHIFT_SECONDS, this.shiftT + f.dt);
      if (before < SHIFT_SWAP && this.shiftT >= SHIFT_SWAP && this.next) {
        this.current = this.next;
        this.next = null;
        this.dress(this.current);
        this.burst(18);
      }
      morph = this.shiftT < SHIFT_SWAP ? 1 - this.shiftT / SHIFT_SWAP : easeOutBack((this.shiftT - SHIFT_SWAP) / (SHIFT_SECONDS - SHIFT_SWAP));
    }
    this.peakScale = damp(this.peakScale, f.peak ? PEAK_STATE.scale : 1, 6, f.dt);
    const rate = f.striking ? 60 : 8;
    for (const [i, hand] of this.hands.entries()) {
      const mirror = i === 1 ? -0.85 : 1;
      hand.pivot.rotation.y = damp(hand.pivot.rotation.y, f.pose.yaw * mirror, rate, f.dt);
      hand.pivot.rotation.x = damp(hand.pivot.rotation.x, f.pose.pitch, rate, f.dt);
      hand.grip.position.z = damp(hand.grip.position.z, f.pose.reach, 40, f.dt);
      hand.grip.rotation.z = damp(hand.grip.rotation.z, f.pose.roll * mirror, rate, f.dt);
      hand.mesh.scale.setScalar(Math.max(0.001, morph * this.peakScale));
    }
    this.fly(f);
    this.ghost(f, morph);
    const peakAmount = (this.peakScale - 1) / (PEAK_STATE.scale - 1);
    this.mat.color.set(this.color).multiplyScalar(1.4 * (1 + (PEAK_STATE.glow - 1) * peakAmount) + f.pulse);
    const lead = this.hands[0]!;
    this.tip.set(0, WEAPON_LENGTH[this.current], 0);
    lead.mesh.localToWorld(this.tip);
    const width = f.peak ? 0.09 * f.presence : this.flightT < THROW_SECONDS ? 0.05 : 0;
    this.trail.push(this.tip, f.now, width);
    this.trail.update(f.camera, f.now);
  }
  /** Throw: once the wind-up ends the weapon flies out to the target and spins back. */
  private fly(f: WeaponFrame): void {
    const throwing = f.striking && f.technique === 'throw';
    if (!throwing) this.flightArmed = true;
    if (throwing && this.flightArmed && f.progress >= 0.4) {
      this.flightArmed = false;
      this.flightT = 0;
      this.flightDist = Math.max(0.5, Math.min(6, f.targetDistance));
    }
    if (this.flightT >= THROW_SECONDS) return;
    this.flightT = Math.min(THROW_SECONDS, this.flightT + f.dt);
    const hand = this.hands[0]!;
    hand.pivot.rotation.y = 0;
    hand.pivot.rotation.x = 0;
    hand.grip.position.z = f.pose.reach + Math.sin((this.flightT / THROW_SECONDS) * Math.PI) * this.flightDist;
    hand.grip.rotation.z = this.flightT * 30;
  }
  /** Spectral: a translucent second weapon mirrors the swing on the other side. */
  private ghost(f: WeaponFrame, morph: number): void {
    const on = f.striking && f.technique === 'spectral';
    this.spectralAlpha = on ? Math.min(1, this.spectralAlpha + f.dt * 8) : Math.max(0, this.spectralAlpha - f.dt * 2.5);
    const hand = this.spectral;
    hand.pivot.visible = this.spectralAlpha > 0.01;
    if (!hand.pivot.visible) return;
    hand.pivot.rotation.y = -f.pose.yaw;
    hand.pivot.rotation.x = f.pose.pitch;
    hand.grip.position.z = f.pose.reach + 0.1;
    hand.grip.rotation.z = -f.pose.roll;
    hand.mesh.scale.setScalar(Math.max(0.001, morph * this.peakScale * 1.08));
    this.ghostMat.opacity = 0.45 * this.spectralAlpha * f.presence;
  }
  dispose(): void {
    for (const hand of [...this.hands, this.spectral]) hand.pivot.removeFromParent();
    this.trail.dispose();
    this.mat.dispose();
    this.ghostMat.dispose();
  }
}
