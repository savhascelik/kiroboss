import type { Hero } from '@kiro-boss/game-engine';
import { STYLES } from '@kiro-boss/game-engine';
import { weaponForStyle, type Technique } from '@kiro-boss/protocol';
import * as THREE from 'three';
import type { Trail } from '../fx/trail.js';
import { heroLook, type HeroLook } from '../palette.js';
import { blobShadow, damp, dampAngle, easeOutBack, glowSprite, type ActorContext } from './assets.js';
import { bodyMotion } from './body-motion.js';
import { heroMaterial, type HeroMaterial } from './hero-material.js';
import { HeroLabel } from './label.js';
import { SpiritArms } from './spirit-arms.js';
import { weaponPose } from './weapon-pose.js';
import { WeaponView } from './weapon-view.js';
import { jitter, rand } from '../fx/random.js';
const AFTERIMAGES = 5;
/** Share of a strike pose's yaw the weapon keeps; the twisting body carries the rest. */
const POSE_YAW = 0.75;
/** What the hero is swinging at, derived from the snapshot (the target foe's tool category). */
export interface StrikeCue {
  technique: Technique;
  /** Step within the three-hit combo: 0, 1, then 2 = finisher. */
  combo: number;
  targetDistance: number;
}
/** Visual for one hero. Reads the hero's simulated state; owns only cosmetic motion. */
export class HeroView {
  readonly group = new THREE.Group();
  readonly look: HeroLook;
  private readonly inner = new THREE.Group();
  private readonly weapon: WeaponView;
  private readonly arms: SpiritArms;
  private readonly grips = [new THREE.Vector3(), new THREE.Vector3()];
  private armBlend = 0;
  private lean = 0;
  private readonly eyes: THREE.Mesh[] = [];
  private readonly glow: THREE.Sprite;
  private readonly shadow: THREE.Mesh;
  private readonly mat: HeroMaterial;
  private readonly trail: Trail;
  private readonly ghosts: Array<{ mesh: THREE.Mesh; t: number }> = [];
  private readonly label: HeroLabel | null;
  private folder: HeroLabel | null = null;
  private facing = 0;
  private height = 0.3;
  private stretch = 0;
  private pulse = 0;
  private ghostClock = 0;
  private readonly center = new THREE.Vector3();
  constructor(private readonly ctx: ActorContext, hero: Hero) {
    this.look = heroLook(hero);
    const { assets, scene } = ctx;
    this.mat = heroMaterial(this.look.body, this.look.rim);
    const body = new THREE.Mesh(assets.heroBody, this.mat.material);
    this.inner.add(body);
    const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x120e1c, roughness: 0.15, clearcoat: 1 });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(assets.heroEye, eyeMat);
      eye.position.set(side * 0.13, 0.75, 0.398);
      eye.rotation.y = side * 0.33;
      this.eyes.push(eye);
      this.inner.add(eye);
    }
    this.weapon = new WeaponView(ctx, this.inner, weaponForStyle(hero.style), this.look);
    this.arms = new SpiritArms(this.inner, this.mat.material);
    this.glow = glowSprite(assets, this.look.rim, 0.2);
    this.glow.position.set(0, 0.6, -0.05);
    this.glow.scale.setScalar(2.2);
    this.inner.add(this.glow);
    this.group.add(this.inner);
    this.shadow = blobShadow(assets);
    scene.add(this.group, this.shadow);
    this.trail = ctx.makeTrail(this.look.trail);
    for (let i = 0; i < AFTERIMAGES; i++) {
      const ghostMat = new THREE.MeshBasicMaterial({
        color: this.look.trail,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(assets.heroBody, ghostMat);
      mesh.visible = false;
      scene.add(mesh);
      this.ghosts.push({ mesh, t: 1 });
    }
    this.facing = hero.facing;
    this.label = hero.label ? new HeroLabel(scene, hero.label, this.look.rim) : null;
  }
  flash(amount = 1): void {
    this.pulse = Math.max(this.pulse, amount);
  }
  private spawnGhost(): void {
    const ghost = this.ghosts.find((g) => g.t >= 1) ?? this.ghosts[0]!;
    ghost.t = 0;
    ghost.mesh.visible = true;
    this.inner.updateWorldMatrix(true, false);
    this.inner.matrixWorld.decompose(ghost.mesh.position, ghost.mesh.quaternion, ghost.mesh.scale);
  }
  /** The folder name under the spirit; rebuilt when the session reports its folder later. */
  private syncFolder(text: string | null): void {
    if ((this.folder?.text ?? null) === text) return;
    this.folder?.dispose();
    this.folder = text ? new HeroLabel(this.ctx.scene, text, this.look.rim, { size: 0.2, opacity: 0.55 }) : null;
  }
  update(hero: Hero, cue: StrikeCue, dt: number, now: number, camera: THREE.Camera, running: boolean): void {
    const speed = Math.hypot(hero.vel.x, hero.vel.z);
    // A dodge reads like a dash: stretch, trail and afterimages.
    const dashing = hero.action === 'dash' || hero.action === 'dodge';
    // Dazed: the body sways, the rim dims and the eyes narrow. Nothing is drawn above the head.
    const dazed = hero.action === 'stagger' && hero.combat.daze > 0;
    const resting = hero.action === 'rest' || !running;
    this.facing = dampAngle(this.facing, hero.facing, dashing ? 30 : 12, dt);
    this.group.position.set(hero.pos.x, 0, hero.pos.z);
    this.group.rotation.y = this.facing;
    const bob = Math.sin(now * (resting ? 1.3 : 2.4) + hero.id) * (resting ? 0.035 : 0.06);
    this.height = damp(this.height, resting ? 0.12 : 0.3, 3, dt);
    this.inner.position.y = this.height + bob;
    this.stretch = damp(this.stretch, dashing ? 1 : 0, dashing ? 40 : 10, dt);
    const family = weaponForStyle(hero.style);
    const striking = hero.action === 'strike';
    const p = striking ? Math.min(1, hero.actionT / STYLES[hero.style].swing) : -1;
    // The body drives the strike: wind-up twist, swing through, follow-through settle.
    const motion = bodyMotion(family, p, STYLES[hero.style].hitAt);
    this.lean = damp(this.lean, Math.min(0.42, speed * 0.03) + this.stretch * 0.25, 10, dt);
    this.inner.rotation.x = this.lean + motion.lean;
    this.inner.rotation.y = motion.twist;
    const wobble = dazed
      ? Math.sin(now * 7 + hero.id) * 0.17
      : hero.action === 'stagger' ? Math.sin(now * 30) * 0.2 * Math.max(0, 1 - hero.actionT / 0.55) : 0;
    this.inner.rotation.z = wobble;
    const presence = easeOutBack(hero.presence) * this.look.scale;
    const s = this.stretch;
    this.inner.scale.set(presence * (1 - 0.16 * s), presence * (1 - 0.1 * s) * (1 - motion.squash), presence * (1 + 0.5 * s));
    const blink = (now + hero.id * 1.7) % 4.2 < 0.12 ? 0.15 : 1;
    const eyeOpen = resting ? 0.22 : dazed ? 0.45 * blink : blink;
    for (const eye of this.eyes) eye.scale.y = damp(eye.scale.y, eyeOpen, 18, dt);
    this.pulse = Math.max(0, this.pulse - dt * 2.5);
    const empowered = hero.empowered > 0 ? 1 : 0;
    const rim = ((resting ? 0.6 : 1) + empowered * 0.9 + this.pulse) * (dazed ? 0.45 : 1);
    const pose = weaponPose(family, cue.technique, cue.combo, p, hero.strikes, now, resting);
    if (striking) pose.yaw *= POSE_YAW;
    this.weapon.update({
      weapon: family,
      pose,
      striking,
      progress: Math.max(0, p),
      technique: cue.technique,
      targetDistance: cue.targetDistance,
      peak: empowered > 0,
      pulse: this.pulse,
      rim,
      dt,
      now,
      camera,
      presence: hero.presence,
    });
    // Arms grow out to hold the weapon through the strike, then melt back into the body.
    this.armBlend = striking && this.weapon.held ? motion.arms : damp(this.armBlend, 0, 8, dt);
    if (this.armBlend >= 0.02) this.weapon.gripPoints(this.grips, this.inner);
    this.arms.update(this.grips, this.armBlend * Math.min(1, hero.presence));
    this.mat.uniforms.uTime.value = now;
    this.mat.uniforms.uRimStrength.value = rim;
    this.mat.uniforms.uFlash.value = this.pulse * 0.25;
    this.mat.uniforms.uWave.value = resting ? 0.4 : 1 + s;
    const glowOpacity = (resting ? 0.1 : 0.12) + empowered * 0.18 + this.pulse * 0.3;
    this.glow.material.opacity = glowOpacity * hero.presence;
    this.shadow.position.set(hero.pos.x, 0.02, hero.pos.z);
    this.shadow.scale.setScalar(1.3 * presence * (1 - this.height * 0.6));
    this.inner.getWorldPosition(this.center);
    this.center.y += 0.5 * presence;
    // While striking only the blade tip leaves a trail.
    const width = striking ? 0 : dashing ? 0.34 : Math.min(0.16, speed * 0.025);
    this.trail.push(this.center, now, width * presence);
    this.trail.update(camera, now);
    this.label?.update(hero.pos.x, this.inner.position.y + 1.45 * presence, hero.pos.z, camera, hero.presence);
    this.syncFolder(hero.folder);
    this.folder?.update(hero.pos.x, 0.08, hero.pos.z, camera, hero.presence);
    this.ghostClock += dt;
    if (dashing && this.ghostClock > 0.03) {
      this.ghostClock = 0;
      this.spawnGhost();
    }
    for (const ghost of this.ghosts) {
      if (ghost.t >= 1) continue;
      ghost.t = Math.min(1, ghost.t + dt / 0.28);
      (ghost.mesh.material as THREE.MeshBasicMaterial).opacity = 0.35 * (1 - ghost.t);
      ghost.mesh.visible = ghost.t < 1;
    }
    if (empowered && Math.sin(now * 40 + hero.id) > 0.85) {
      this.ctx.glow.emit({
        x: this.center.x + jitter(1) * 0.7,
        y: this.center.y - 0.3 + rand() * 0.6,
        z: this.center.z + jitter(1) * 0.7,
        vy: 0.8 + rand(),
        life: 0.6,
        size: 0.1,
        grow: 0.2,
        color: this.look.blade,
      });
    }
  }
  dispose(): void {
    this.group.removeFromParent();
    this.shadow.removeFromParent();
    this.trail.dispose();
    this.label?.dispose();
    this.folder?.dispose();
    this.weapon.dispose();
    this.arms.dispose();
    for (const ghost of this.ghosts) ghost.mesh.removeFromParent();
    this.mat.material.dispose();
  }
}
