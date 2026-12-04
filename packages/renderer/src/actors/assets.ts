import type { Foe } from '@kiro-boss/game-engine';
import * as THREE from 'three';
import { crowGeometries, type CrowGeometries } from '../geometry/crow.js';
import { headstoneVariants, moundGeometry } from '../geometry/graveyard.js';
import { heroBodyGeometry, heroEyeGeometry } from '../geometry/hero.js';
import { scarecrowGeometries, type ScarecrowGeometries } from '../geometry/scarecrow.js';
import { weaponGeometries, type WeaponGeometries } from '../geometry/weapons.js';
import { faceGeometry, pumpkinGeometry, stemGeometry } from '../geometry/pumpkin.js';
import { faceTexture, sackTexture, softDotTexture, type FaceVariant } from '../textures.js';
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
  headstones: THREE.BufferGeometry[];
  mound: THREE.BufferGeometry;
  scarecrow: ScarecrowGeometries;
  sack: THREE.Texture;
  crow: CrowGeometries;
  /** The spitter's mouth tube, in unit-pumpkin space. */
  spitterTube: THREE.BufferGeometry;
}

/** What ActorSync needs from any foe view: pumpkins, graves, scarecrows and crows. */
export interface FoeActor {
  update(foe: Foe, dt: number, now: number, faceToward: { x: number; z: number } | null): void;
  /** A landed strike pushes the view back along (dirX, dirZ). */
  hit(dirX: number, dirZ: number, strength: number): void;
  dispose(): void;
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
    headstones: headstoneVariants(),
    mound: moundGeometry(),
    scarecrow: scarecrowGeometries(),
    sack: sackTexture(),
    crow: crowGeometries(),
    spitterTube: new THREE.CylinderGeometry(0.2, 0.15, 0.4, 10, 1, true).rotateX(Math.PI / 2).translate(0, -0.1, 0.92),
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
