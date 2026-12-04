import { PEAK_STATE, type WeaponFamily } from '@kiro-boss/protocol';
import * as THREE from 'three';
import { WEAPON_LENGTH } from '../geometry/weapons.js';
import { jitter, rand } from '../fx/random.js';
import type { Trail } from '../fx/trail.js';
import type { HeroLook } from '../palette.js';
import { damp, easeOutBack, type ActorContext } from './assets.js';
import { weaponMaterial, type WeaponMaterial } from './weapon-material.js';
import type { WeaponPose } from './weapon-pose.js';
import { flyWeapon, ghostWeapon, THROW_SECONDS, type Hand, type WeaponTricks } from './weapon-tricks.js';
/** Length of the frost-shard morph into a new weapon (a model change). */
export const SHIFT_SECONDS = 0.6;
const SHIFT_SWAP = 0.25;
/** Second hand on a single weapon: this far up the handle from the first. */
const SECOND_GRIP = 0.18;
/** Swing progress during which the blade tip leaves a trail. */
const TRAIL_FROM = 0.12;
const TRAIL_TO = 0.9;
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
  /** The hero's own rim strength, so the weapon's rim breathes with the body. */
  rim: number;
  dt: number;
  now: number;
  camera: THREE.Camera;
  presence: number;
}
/**
 * The hero's weapon in its own pearl: one mesh per family (two for the daggers), a translucent
 * spectral twin, a thrown flight, the peak state of a passing test and the morph on a model change.
 */
export class WeaponView {
  private readonly hands: Hand[] = [];
  private readonly spectral: Hand;
  private readonly mat: WeaponMaterial;
  private readonly ghostMat: THREE.MeshBasicMaterial;
  private readonly trail: Trail;
  private readonly color: number;
  private current: WeaponFamily;
  private next: WeaponFamily | null = null;
  private shiftT = SHIFT_SECONDS;
  private peakScale = 1;
  private readonly tricks: WeaponTricks = { spectralAlpha: 0, flightT: THROW_SECONDS, flightDist: 0, flightArmed: true };
  private readonly tip = new THREE.Vector3();
  constructor(private readonly ctx: ActorContext, parent: THREE.Object3D, weapon: WeaponFamily, look: HeroLook) {
    this.current = weapon;
    this.color = look.blade;
    this.mat = weaponMaterial(look.body, look.rim, look.blade);
    this.ghostMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(look.blade).multiplyScalar(1.2),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    for (const side of [1, -1]) this.hands.push(this.makeHand(parent, this.mat.material, side));
    this.spectral = this.makeHand(parent, this.ghostMat, -1);
    this.trail = ctx.makeTrail(look.trail);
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
  /** False while the weapon is out of the hands in a thrown flight. */
  get held(): boolean {
    return this.tricks.flightT >= THROW_SECONDS;
  }
  /**
   * Where the hands hold the weapon, in `space`. The daggers give one grip per blade; the
   * other weapons give the handle and a point further up it, so both hands share the haft.
   */
  gripPoints(out: readonly THREE.Vector3[], space: THREE.Object3D): void {
    const twin = this.current === 'daggers';
    const first = this.hands[0]!;
    const second = twin ? this.hands[1]! : first;
    first.mesh.updateWorldMatrix(true, false);
    second.mesh.updateWorldMatrix(true, false);
    space.updateWorldMatrix(true, false);
    out[0]?.set(0, 0, 0).applyMatrix4(first.mesh.matrixWorld);
    out[1]?.set(0, twin ? 0 : SECOND_GRIP, 0).applyMatrix4(second.mesh.matrixWorld);
    for (const p of out) space.worldToLocal(p);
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
    flyWeapon(this.tricks, this.hands[0]!, f);
    ghostWeapon(this.tricks, this.spectral, this.ghostMat, f, morph * this.peakScale);
    const peakAmount = (this.peakScale - 1) / (PEAK_STATE.scale - 1);
    const u = this.mat.uniforms;
    u.uTime.value = f.now;
    u.uGlow.value = 1 + (PEAK_STATE.glow - 1) * peakAmount + f.pulse;
    u.uRimStrength.value = f.rim;
    const lead = this.hands[0]!;
    this.tip.set(0, WEAPON_LENGTH[this.current], 0);
    lead.mesh.localToWorld(this.tip);
    const swinging = f.striking && f.progress >= TRAIL_FROM && f.progress <= TRAIL_TO;
    const width = f.peak ? 0.09 * f.presence : !this.held ? 0.05 : swinging ? 0.06 * f.presence : 0;
    this.trail.push(this.tip, f.now, width);
    this.trail.update(f.camera, f.now);
  }
  dispose(): void {
    for (const hand of [...this.hands, this.spectral]) hand.pivot.removeFromParent();
    this.trail.dispose();
    this.mat.material.dispose();
    this.ghostMat.dispose();
  }
}
