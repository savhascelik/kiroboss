import { FOES, type Foe } from '@kiro-boss/game-engine';
import * as THREE from 'three';
import { jitter, rand } from '../fx/random.js';
import { PALETTE } from '../palette.js';
import { idHash } from '../world/hash.js';
import { blobShadow, damp, dampAngle, easeOutBack, glowSprite, type ActorContext, type FoeActor } from './assets.js';
import { feedLevel, windupPose } from './foe-combat-look.js';
import { FoeJolt } from './foe-motion.js';
import { bossCrown, markRing } from './foe-parts.js';

const FROST = new THREE.Color(PALETTE.frost);

function skinFor(foe: Foe): number {
  if (foe.kind === 'boss') return PALETTE.bossSkin;
  if (foe.kind === 'wisp') return PALETTE.wispSkin;
  if (foe.kind === 'spitter') return PALETTE.spitterSkin;
  if (foe.practice) return PALETTE.dormant[2];
  return PALETTE.ripe[Math.floor(idHash(foe.look, 1) * PALETTE.ripe.length)]!;
}

/** How far a spitter's mouth tube swells while its volley winds up, 0..1. */
function tubeSwell(foe: Foe): number {
  const attack = foe.attack;
  if (!attack || attack.kind !== 'volley' || !(attack.duration > 0)) return 0;
  const p = Math.min(1, Math.max(0, attack.t / attack.duration));
  return p < 0.85 ? p / 0.85 : 1 - (p - 0.85) / 0.15;
}

/** Visual for one foe: a pumpkin that grows out of the soil, hops, glows and bursts. A spitter wears a mouth tube. */
export class FoeView implements FoeActor {
  readonly group = new THREE.Group();
  private readonly inner = new THREE.Group();
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly faceMat: THREE.MeshBasicMaterial;
  private readonly glow: THREE.Sprite;
  private readonly feed: THREE.Sprite;
  private readonly shadow: THREE.Mesh;
  private readonly mark: THREE.Mesh;
  private readonly skin: THREE.Color;
  private readonly scale: number;
  private readonly light: THREE.PointLight | null = null;
  private turn: number;
  private readonly jolt = new FoeJolt();
  private readonly tube: THREE.Mesh | null = null;

  constructor(private readonly ctx: ActorContext, foe: Foe) {
    const { assets, scene } = ctx;
    const boss = foe.kind === 'boss';
    this.scale = FOES[foe.kind].radius * (foe.kind === 'boss' ? 1 : 1.05);
    this.skin = new THREE.Color(skinFor(foe));
    this.bodyMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: this.skin,
      roughness: boss ? 0.5 : 0.58,
      transparent: foe.kind === 'wisp',
      opacity: foe.kind === 'wisp' ? 0.82 : 1,
    });
    const body = new THREE.Mesh(boss ? assets.bossPumpkin : assets.pumpkin, this.bodyMat);
    const stem = new THREE.Mesh(
      boss ? assets.bossStem : assets.stem,
      new THREE.MeshStandardMaterial({ color: PALETTE.stem, roughness: 0.85 }),
    );
    this.faceMat = new THREE.MeshBasicMaterial({
      // A spitter's round eyes and open mouth sit behind its tube.
      map: assets.faces[boss ? 'boss' : foe.kind === 'wisp' || foe.kind === 'spitter' ? 'wisp' : 'grin'],
      color: new THREE.Color(PALETTE.face).multiplyScalar(foe.practice ? 0.5 : 1.6),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const face = new THREE.Mesh(assets.face, this.faceMat);
    face.renderOrder = 12;
    this.inner.add(body, stem, face);
    if (foe.kind === 'spitter') {
      this.tube = new THREE.Mesh(assets.spitterTube, stem.material);
      this.inner.add(this.tube);
    }
    if (boss) {
      this.inner.add(bossCrown());
      this.light = new THREE.PointLight(PALETTE.face, 6, 9, 1.6);
      this.light.position.set(0, 0, 1.4);
      this.inner.add(this.light);
    }
    this.inner.scale.setScalar(this.scale);
    this.glow = glowSprite(assets, PALETTE.face, foe.practice ? 0.1 : 0.35);
    this.glow.position.set(0, 0, 1.15);
    this.inner.add(this.glow);
    this.feed = glowSprite(assets, PALETTE.code, 0);
    this.feed.scale.setScalar(3.2);
    this.feed.visible = false;
    this.inner.add(this.feed);
    this.group.add(this.inner);

    this.shadow = blobShadow(assets, 0.6);
    this.mark = markRing();
    this.mark.visible = false;
    scene.add(this.group, this.shadow, this.mark);
    this.turn = idHash(foe.look, 2) * Math.PI * 2;
    this.group.rotation.y = this.turn;
  }

  update(foe: Foe, dt: number, now: number, faceToward: { x: number; z: number } | null): void {
    const spec = FOES[foe.kind];
    const k = this.scale;
    const rest = 0.74 * k * 0.86;
    let y = rest;
    let sx = 1;
    let sy = 1;
    this.group.position.set(foe.pos.x, 0, foe.pos.z);
    if (faceToward && foe.phase !== 'dying') {
      const aim = Math.atan2(faceToward.x - foe.pos.x, faceToward.z - foe.pos.z);
      this.turn = dampAngle(this.turn, aim, foe.kind === 'boss' ? 1.5 : 4, dt);
    }
    this.group.rotation.y = this.turn;

    if (foe.phase === 'rising') {
      const p = Math.min(1, foe.phaseT / spec.riseTime);
      y = -0.74 * k * 1.15 + (rest + 0.74 * k * 1.15) * easeOutBack(p);
      this.inner.rotation.z = Math.sin(now * 38) * 0.08 * (1 - p);
      sx = 0.8 + 0.2 * p;
      sy = 0.7 + 0.3 * easeOutBack(p);
      if (p < 0.85 && rand() < 0.7) this.dirt(foe, k);
    } else if (foe.phase === 'active') {
      this.inner.rotation.z = damp(this.inner.rotation.z, 0, 6, dt);
      if (foe.kind === 'sprout' && foe.frozen <= 0) {
        const hop = Math.max(0, Math.sin(foe.age * 6 + foe.look));
        y += hop * 0.42 * k;
        sy = 1 + hop * 0.12 - (hop < 0.05 ? 0.12 : 0);
        sx = 1 / Math.sqrt(sy);
      } else if (foe.kind === 'wisp') {
        y = 1.25 + Math.sin(foe.age * 2.1 + foe.look) * 0.22;
        if (rand() < 0.5) this.ember(foe, y);
      } else {
        const breathe = Math.sin(now * (foe.kind === 'boss' ? 1.6 : 2.4) + foe.look) * 0.025;
        sy = 1 + breathe;
        sx = 1 - breathe * 0.5;
      }
      // Wind-up: rock back and squat, then snap forward as the attack lands.
      const wind = windupPose(foe);
      y += wind.lift;
      sy *= 1 - wind.squash;
      sx *= 1 + wind.squash * 0.5;
      this.inner.rotation.x = damp(this.inner.rotation.x, wind.lean, 14, dt);
      if (this.tube) {
        const swell = tubeSwell(foe);
        this.tube.scale.set(1 + 0.35 * swell, 1 + 0.35 * swell, 1 + 0.25 * swell);
      }
    } else {
      const p = Math.min(1, foe.phaseT / spec.dieTime);
      sy = Math.max(0.001, 1 - p * 1.1) * (1 + 0.25 * Math.sin(p * Math.PI));
      sx = 1 + 0.45 * Math.sin(p * Math.PI * 0.8);
      y = rest * sy;
    }
    // A thief fed on stolen Code swells and glows in the Code color.
    const fed = feedLevel(foe);
    const pop = (1 + foe.hitFlash * 0.12) * (1 + 0.25 * fed);
    // Knockback is a world direction; turn it into the rotated group's own space.
    const jolt = this.jolt.update(dt);
    const cos = Math.cos(this.turn);
    const sin = Math.sin(this.turn);
    this.inner.position.set(jolt.dx * cos - jolt.dz * sin, y, jolt.dx * sin + jolt.dz * cos);
    const jx = jolt.squashXZ;
    this.inner.scale.set(k * sx * pop * jx, k * sy * pop * jolt.squashY, k * sx * pop * jx);

    const frost = foe.frozen > 0 ? Math.min(1, foe.frozen * 2) : 0;
    this.bodyMat.color.copy(this.skin).lerp(FROST, frost * 0.55);
    this.bodyMat.emissive.setRGB(foe.hitFlash * 0.42 + frost * 0.05, foe.hitFlash * 0.3 + frost * 0.1, foe.hitFlash * 0.2 + frost * 0.2);
    const dying = foe.phase === 'dying' ? Math.min(1, foe.phaseT / spec.dieTime) : 0;
    const flicker = 0.85 + 0.15 * Math.sin(now * 13 + foe.look) * Math.sin(now * 7.3 + foe.look * 0.5);
    const rising = foe.phase === 'rising' ? Math.min(1, foe.phaseT / spec.riseTime) : 1;
    const intensity = flicker * rising * (1 - dying) * (1 - frost * 0.6) + dying * (1 - dying) * 1.2;
    this.faceMat.opacity = Math.min(1, intensity);
    this.glow.material.opacity = (foe.practice ? 0.08 : 0.22) * intensity;
    this.glow.scale.setScalar(1.5 + dying);
    if (this.light) this.light.intensity = 6 * intensity;
    this.feed.visible = fed > 0 && foe.phase !== 'dying';
    this.feed.material.opacity = (0.15 + 0.45 * fed) * (0.85 + 0.15 * Math.sin(now * 5 + foe.look));

    const ground = foe.kind === 'wisp' ? 0.45 : 1;
    this.shadow.position.set(foe.pos.x, 0.02, foe.pos.z);
    this.shadow.scale.setScalar(k * 2.6 * sx * ground * Math.max(0, Math.min(1, (y + 0.74 * k) / (rest + 0.74 * k))));

    this.mark.visible = foe.marked;
    if (foe.marked) {
      this.mark.position.set(foe.pos.x, 0.05, foe.pos.z);
      this.mark.rotation.y = now * 0.8;
      this.mark.scale.setScalar(k * 1.6 * (1 + Math.sin(now * 4) * 0.04));
    }
  }

  /** A landed strike pushes the pumpkin back along (dirX, dirZ) and squashes it. */
  hit(dirX: number, dirZ: number, strength: number): void {
    this.jolt.hit(dirX, dirZ, strength);
  }

  private dirt(foe: Foe, k: number): void {
    const a = rand() * Math.PI * 2;
    const r = k * (0.7 + rand() * 0.4);
    this.ctx.dust.emit({
      x: foe.pos.x + Math.sin(a) * r,
      y: 0.05,
      z: foe.pos.z + Math.cos(a) * r,
      vx: Math.sin(a) * (0.6 + rand()),
      vy: 1.5 + rand() * 2.5,
      vz: Math.cos(a) * (0.6 + rand()),
      life: 0.7 + rand() * 0.4,
      size: 0.08 + rand() * 0.1 * k,
      color: rand() < 0.5 ? PALETTE.dirt : PALETTE.soilLight,
      gravity: 9,
      drag: 1,
    });
  }

  private ember(foe: Foe, y: number): void {
    this.ctx.glow.emit({
      x: foe.pos.x + jitter(0.5),
      y: y - 0.2,
      z: foe.pos.z + jitter(0.5),
      vy: -0.2 - rand() * 0.3,
      vx: jitter(0.4),
      life: 0.9,
      size: 0.12,
      grow: 0.1,
      color: PALETTE.face,
    });
  }

  dispose(): void {
    this.group.removeFromParent();
    this.shadow.removeFromParent();
    this.mark.removeFromParent();
    this.bodyMat.dispose();
    this.faceMat.dispose();
  }
}
