import { HEADLINE_TONES, type HeadlineTone, type HeadlineWord } from '@kiro-boss/protocol';
import * as THREE from 'three';
import type { ParticleSystem } from '../fx/particles.js';
import { jitter, rand } from '../fx/random.js';
import { PALETTE } from '../palette.js';
import { idHash } from '../world/hash.js';
import { cameraYaw, HEADLINE_WORLD, headlinePlacement } from './headline-place.js';
import { LetterGeometries } from './letter-geometry.js';
import { LetterMaterials } from './letter-materials.js';
/** Headline timeline in seconds: letters rise out of the soil, hold, then crumble back. */
export const HEADLINE_TIMING = { rise: 0.45, hold: 1.2, crumble: 0.7 } as const;
/** Seconds between one letter starting to rise and the next. */
const STAGGER = 0.05;
interface StandingLetter {
  mesh: THREE.Mesh;
  delay: number;
  /** Width of the letter in world units, for the soil it throws and sheds. */
  width: number;
  /** Cosmetic per-letter variety: tilt direction and sway phase. */
  tilt: number;
  burst: boolean;
}
interface Standing {
  group: THREE.Group;
  letters: StandingLetter[];
  tone: HeadlineTone;
  t: number;
  total: number;
}
function easeOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - x, 3);
}
/**
 * Headlines as solid letters standing in the field behind the action. They are lit, fogged
 * and depth-tested like everything else, so a spirit or pumpkin in front hides them. One
 * headline at a time; a new one ends the old one.
 */
export class WorldHeadline {
  private readonly letters = new LetterGeometries();
  private readonly materials = new LetterMaterials();
  private readonly point = new THREE.Vector3();
  private standing: Standing | null = null;
  private count = 0;
  constructor(private readonly scene: THREE.Scene, private readonly glow: ParticleSystem, private readonly dust: ParticleSystem) {}
  get active(): boolean {
    return this.standing !== null;
  }
  play(word: HeadlineWord, x: number, z: number, camera: THREE.Camera, side: number): void {
    this.end();
    const tone = HEADLINE_TONES[word];
    const size = HEADLINE_WORLD.height;
    const chars = [...word.toUpperCase()];
    const built = chars.map((c) => this.letters.get(c));
    const gap = HEADLINE_WORLD.letterGap;
    const width = built.reduce((sum, l) => sum + l.advance, 0) + gap * Math.max(0, built.length - 1);
    camera.updateMatrixWorld();
    const yaw = cameraYaw(camera);
    const at = headlinePlacement(camera.position, yaw, x, z, side);
    const group = new THREE.Group();
    group.position.set(at.x, 0, at.z);
    group.rotation.y = at.yaw;
    group.scale.setScalar(size);
    this.count += 1;
    let cursor = -width / 2;
    const letters: StandingLetter[] = [];
    for (const [i, letter] of built.entries()) {
      const mesh = new THREE.Mesh(letter.geometry, this.materials.get(tone));
      mesh.position.set(cursor + letter.advance / 2, -1.2, 0);
      mesh.visible = false;
      group.add(mesh);
      letters.push({ mesh, delay: i * STAGGER, width: letter.advance * size, tilt: idHash(this.count * 37 + i, 4) - 0.5, burst: false });
      cursor += letter.advance + gap;
    }
    this.scene.add(group);
    const total = HEADLINE_TIMING.rise + HEADLINE_TIMING.hold + HEADLINE_TIMING.crumble + STAGGER * Math.max(0, chars.length - 1);
    this.standing = { group, letters, tone, t: 0, total };
  }
  /** Real seconds, so the letters stay readable through slow motion. */
  update(dt: number): void {
    const show = this.standing;
    if (!show) return;
    show.t += dt;
    const { rise, hold, crumble } = HEADLINE_TIMING;
    for (const [i, l] of show.letters.entries()) {
      const t = show.t - l.delay;
      const mesh = l.mesh;
      mesh.visible = t > 0;
      if (t <= 0) continue;
      if (!l.burst) {
        l.burst = true;
        this.soil(mesh, l.width, 10, 2.6);
      }
      if (t < rise + hold) {
        const up = easeOut(t / rise);
        mesh.position.y = -1.15 * (1 - up);
        // A faint sway while the word stands.
        mesh.rotation.z = Math.sin(show.t * 1.3 + i * 0.9) * 0.015 * up;
        mesh.rotation.x = (1 - up) * 0.25 * l.tilt;
        continue;
      }
      const p = Math.min(1, (t - rise - hold) / crumble);
      mesh.position.y = -1.15 * p * p;
      mesh.rotation.x = p * 0.5 * Math.sign(l.tilt || 1);
      mesh.rotation.z = p * 0.35 * l.tilt;
      if (p < 1 && rand() < 0.55) this.shed(mesh, l.width, show.tone);
    }
    if (show.t >= show.total) this.end();
  }
  /** A burst of soil at a letter's foot as it breaks out of the ground. */
  private soil(mesh: THREE.Mesh, width: number, n: number, speed: number): void {
    mesh.getWorldPosition(this.point);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      this.dust.emit({
        x: this.point.x + jitter(width),
        y: 0.05,
        z: this.point.z + jitter(0.5),
        vx: Math.sin(a) * speed * 0.4,
        vy: 1.4 + rand() * speed,
        vz: Math.cos(a) * speed * 0.4,
        life: 0.7 + rand() * 0.4,
        size: 0.1 + rand() * 0.12,
        color: rand() < 0.6 ? PALETTE.dirt : PALETTE.soilLight,
        gravity: 9,
        drag: 1,
      });
    }
  }
  /** While sinking, a letter sheds soil and a few shards of its own surface. */
  private shed(mesh: THREE.Mesh, width: number, tone: HeadlineTone): void {
    mesh.getWorldPosition(this.point);
    const y = Math.max(0.1, this.point.y + HEADLINE_WORLD.height * (0.3 + rand() * 0.6));
    this.dust.emit({
      x: this.point.x + jitter(width),
      y,
      z: this.point.z + jitter(0.3),
      vx: jitter(0.6),
      vy: rand() * 0.6,
      vz: jitter(0.6),
      life: 0.6,
      size: 0.08 + rand() * 0.08,
      color: PALETTE.dirt,
      gravity: 9,
      drag: 0.6,
    });
    if (rand() < 0.4) {
      this.glow.emit({
        x: this.point.x + jitter(width),
        y,
        z: this.point.z + jitter(0.3),
        vx: jitter(1.2),
        vy: 0.6 + rand(),
        vz: jitter(1.2),
        life: 0.5,
        size: 0.07,
        grow: 0.4,
        color: this.materials.shardColor(tone),
        gravity: 6,
        drag: 1.2,
      });
    }
  }
  /** Ends the current headline at once. */
  end(): void {
    const show = this.standing;
    if (!show) return;
    show.group.removeFromParent();
    this.standing = null;
  }
  dispose(): void {
    this.end();
    this.letters.dispose();
    this.materials.dispose();
  }
}
