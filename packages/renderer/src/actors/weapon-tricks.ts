import type * as THREE from 'three';
import type { WeaponPose } from './weapon-pose.js';
/** A thrown weapon flies out to the target and back in this time. */
export const THROW_SECONDS = 0.5;
export interface Hand {
  pivot: THREE.Group;
  grip: THREE.Group;
  mesh: THREE.Mesh;
}
/** Timers of the two weapon tricks, kept by the weapon view. */
export interface WeaponTricks {
  spectralAlpha: number;
  flightT: number;
  flightDist: number;
  flightArmed: boolean;
}
export interface TrickFrame {
  pose: WeaponPose;
  striking: boolean;
  progress: number;
  technique: string;
  targetDistance: number;
  dt: number;
  presence: number;
}
/** Throw: once the wind-up ends the weapon flies out to the target and spins back. */
export function flyWeapon(s: WeaponTricks, hand: Hand, f: TrickFrame): void {
  const throwing = f.striking && f.technique === 'throw';
  if (!throwing) s.flightArmed = true;
  if (throwing && s.flightArmed && f.progress >= 0.4) {
    s.flightArmed = false;
    s.flightT = 0;
    s.flightDist = Math.max(0.5, Math.min(6, f.targetDistance));
  }
  if (s.flightT >= THROW_SECONDS) return;
  s.flightT = Math.min(THROW_SECONDS, s.flightT + f.dt);
  hand.pivot.rotation.y = 0;
  hand.pivot.rotation.x = 0;
  hand.grip.position.z = f.pose.reach + Math.sin((s.flightT / THROW_SECONDS) * Math.PI) * s.flightDist;
  hand.grip.rotation.z = s.flightT * 30;
}
/** Spectral: a translucent second weapon mirrors the swing on the other side. */
export function ghostWeapon(s: WeaponTricks, hand: Hand, material: THREE.MeshBasicMaterial, f: TrickFrame, scale: number): void {
  const on = f.striking && f.technique === 'spectral';
  s.spectralAlpha = on ? Math.min(1, s.spectralAlpha + f.dt * 8) : Math.max(0, s.spectralAlpha - f.dt * 2.5);
  hand.pivot.visible = s.spectralAlpha > 0.01;
  if (!hand.pivot.visible) return;
  hand.pivot.rotation.y = -f.pose.yaw;
  hand.pivot.rotation.x = f.pose.pitch;
  hand.grip.position.z = f.pose.reach + 0.1;
  hand.grip.rotation.z = -f.pose.roll;
  hand.mesh.scale.setScalar(Math.max(0.001, scale * 1.08));
  material.opacity = 0.45 * s.spectralAlpha * f.presence;
}
