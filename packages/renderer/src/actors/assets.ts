import * as THREE from 'three';
import { heroBodyGeometry, heroEyeGeometry } from '../geometry/hero.js';
import { weaponGeometries, type WeaponGeometries } from '../geometry/weapons.js';
import { faceGeometry, pumpkinGeometry, stemGeometry } from '../geometry/pumpkin.js';
import { faceTexture, softDotTexture, type FaceVariant } from '../textures.js';
import type { ParticleSystem } from '../fx/particles.js';
import type { Trail } from '../fx/trail.js';

/** Geometry and textures shared by every actor view. Created once per renderer. */
export interface Assets {
  heroBody: THREE.BufferGeometry;
  heroEye: THREE.BufferGeometry;
  weapons: WeaponGeometries;
  pumpkin: THREE.BufferGeometry;
  bossPumpkin: THREE.BufferGeometry;
  stem: THREE.BufferGeometry;
  bossStem: THREE.BufferGeometry;
  face: THREE.BufferGeometry;
  faces: Record<FaceVariant, THREE.Texture>;
  dot: THREE.Texture;
  shadow: THREE.BufferGeometry;
}

export interface ActorContext {
  scene: THREE.Scene;
  assets: Assets;
  glow: ParticleSystem;
  dust: ParticleSystem;
  makeTrail(color: THREE.ColorRepresentation): Trail;
}

export function createAssets(): Assets {
  const shadow = new THREE.PlaneGeometry(1, 1);
  shadow.rotateX(-Math.PI / 2);
  return {
    heroBody: heroBodyGeometry(),
    heroEye: heroEyeGeometry(),
    weapons: weaponGeometries(),
    pumpkin: pumpkinGeometry(),
    bossPumpkin: pumpkinGeometry({ ribs: 14, squash: 0.7, groove: 0.14, dimple: 0.24, detail: 1.3 }),
    stem: stemGeometry(),
    bossStem: stemGeometry(0.7, 0.45, 0.12),
    face: faceGeometry(),
    faces: { grin: faceTexture('grin'), wisp: faceTexture('wisp'), boss: faceTexture('boss') },
    dot: softDotTexture(),
    shadow,
  };
}

export function blobShadow(assets: Assets, opacity = 0.55): THREE.Mesh {
  const mesh = new THREE.Mesh(
    assets.shadow,
    new THREE.MeshBasicMaterial({ map: assets.dot, color: 0x000000, transparent: true, opacity, depthWrite: false }),
  );
  mesh.position.y = 0.02;
  mesh.renderOrder = -3;
  return mesh;
}

export function glowSprite(assets: Assets, color: THREE.ColorRepresentation, opacity: number): THREE.Sprite {
  return new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: assets.dot,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
}

export function easeOutBack(t: number): number {
  const c = 1.70158;
  const x = Math.min(1, Math.max(0, t)) - 1;
  return 1 + (c + 1) * x * x * x + c * x * x;
}

export function dampAngle(current: number, target: number, rate: number, dt: number): number {
  let delta = target - current;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * (1 - Math.exp(-rate * dt));
}

export function damp(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}
