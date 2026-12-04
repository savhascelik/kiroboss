import type { Foe } from '@kiro-boss/game-engine';
import * as THREE from 'three';
import { rand } from '../fx/random.js';
import { PALETTE } from '../palette.js';
import { idHash } from '../world/hash.js';
import { blobShadow, dampAngle, glowSprite, type ActorContext, type FoeActor } from './assets.js';
import { feedLevel } from './foe-combat-look.js';
import { FoeJolt } from './foe-motion.js';
import { markRing } from './foe-parts.js';

const FROST = new THREE.Color(PALETTE.frost);

/**
 * Shared parts of the field monsters that are not pumpkins (graves, scarecrows, crows):
 * a turning root, a blob shadow, the player's mark ring, a fed-thief glow and the hit jolt.
 */
export abstract class MonsterView implements FoeActor {
  readonly group = new THREE.Group();
  protected readonly body = new THREE.Group();
  protected readonly shadow: THREE.Mesh;
  protected readonly mark: THREE.Mesh;
  protected readonly feed: THREE.Sprite;
  protected readonly jolt = new FoeJolt();
  protected turn: number;
  private readonly materials: THREE.Material[] = [];
  private readonly tints: Array<{ mat: THREE.MeshStandardMaterial; base: THREE.Color }> = [];

  constructor(protected readonly ctx: ActorContext, foe: Foe) {
    this.shadow = blobShadow(ctx.assets, 0.5);
    this.mark = markRing();
    this.mark.visible = false;
    this.feed = glowSprite(ctx.assets, PALETTE.code, 0);
    this.feed.visible = false;
    this.feed.scale.setScalar(2.4);
    this.group.add(this.body);
    this.body.add(this.feed);
    ctx.scene.add(this.group, this.shadow, this.mark);
    this.turn = idHash(foe.look, 2) * Math.PI * 2;
    this.group.rotation.y = this.turn;
  }

  abstract update(foe: Foe, dt: number, now: number, faceToward: { x: number; z: number } | null): void;

  hit(dirX: number, dirZ: number, strength: number): void {
    this.jolt.hit(dirX, dirZ, strength);
  }

  /** A standard material that frost and hit flashes tint; disposed with the view. */
  protected material(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial(params);
    this.materials.push(mat);
    this.tints.push({ mat, base: mat.color.clone() });
    return mat;
  }

  /** Any other material owned by the view. */
  protected own<M extends THREE.Material>(mat: M): M {
    this.materials.push(mat);
    return mat;
  }

  /** Places the root at the foe and turns it toward `faceToward` at `rate`. */
  protected place(foe: Foe, dt: number, faceToward: { x: number; z: number } | null, rate: number): void {
    this.group.position.set(foe.pos.x, 0, foe.pos.z);
    if (faceToward && foe.phase !== 'dying' && rate > 0) {
      const aim = Math.atan2(faceToward.x - foe.pos.x, faceToward.z - foe.pos.z);
      this.turn = dampAngle(this.turn, aim, rate, dt);
    }
    this.group.rotation.y = this.turn;
  }

  /** Knockback in the root's own space. */
  protected joltOffset(dt: number): { x: number; z: number; squash: number } {
    const j = this.jolt.update(dt);
    const cos = Math.cos(this.turn);
    const sin = Math.sin(this.turn);
    return { x: j.dx * cos - j.dz * sin, z: j.dx * sin + j.dz * cos, squash: j.squashY };
  }

  /** Frost tint and hit flash on every tinted material, the fed glow, the shadow and the mark. */
  protected finish(foe: Foe, now: number, size: number, height: number, feedY: number): void {
    const frost = foe.frozen > 0 ? Math.min(1, foe.frozen * 2) : 0;
    for (const { mat, base } of this.tints) {
      mat.color.copy(base).lerp(FROST, frost * 0.55);
      mat.emissive.setRGB(foe.hitFlash * 0.42 + frost * 0.05, foe.hitFlash * 0.3 + frost * 0.1, foe.hitFlash * 0.2 + frost * 0.2);
    }
    const fed = feedLevel(foe);
    this.feed.visible = fed > 0 && foe.phase !== 'dying';
    this.feed.position.set(0, feedY, 0);
    this.feed.material.opacity = (0.15 + 0.45 * fed) * (0.85 + 0.15 * Math.sin(now * 5 + foe.look));
    const lift = Math.max(0, Math.min(1, 1 - height / 3));
    this.shadow.position.set(foe.pos.x, 0.02, foe.pos.z);
    this.shadow.scale.setScalar(size * (0.5 + 0.5 * lift));
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.5 * lift;
    this.mark.visible = foe.marked;
    if (foe.marked) {
      this.mark.position.set(foe.pos.x, 0.05, foe.pos.z);
      this.mark.rotation.y = now * 0.8;
      this.mark.scale.setScalar(size * 0.6 * (1 + Math.sin(now * 4) * 0.04));
    }
  }

  /** Soil (or stone) kicked up in a ring of radius `r` around the foe. */
  protected soil(foe: Foe, r: number, colors: readonly number[], up: number, size = 0.1): void {
    const a = rand() * Math.PI * 2;
    const rr = r * (0.6 + rand() * 0.5);
    this.ctx.dust.emit({
      x: foe.pos.x + Math.sin(a) * rr,
      y: 0.05,
      z: foe.pos.z + Math.cos(a) * rr,
      vx: Math.sin(a) * (0.4 + rand()),
      vy: up * (0.6 + rand()),
      vz: Math.cos(a) * (0.4 + rand()),
      life: 0.6 + rand() * 0.5,
      size: size * (0.6 + rand() * 0.8),
      color: colors[Math.floor(rand() * colors.length)]!,
      gravity: 9,
      drag: 1,
    });
  }

  dispose(): void {
    this.group.removeFromParent();
    this.shadow.removeFromParent();
    this.mark.removeFromParent();
    for (const mat of this.materials) mat.dispose();
    this.feed.material.dispose();
    (this.shadow.material as THREE.Material).dispose();
    (this.mark.material as THREE.Material).dispose();
    this.mark.geometry.dispose();
  }
}
