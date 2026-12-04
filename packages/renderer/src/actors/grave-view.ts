import { FOES, type Foe } from '@kiro-boss/game-engine';
import * as THREE from 'three';
import { HEADSTONE } from '../geometry/graveyard.js';
import { rand } from '../fx/random.js';
import { PALETTE } from '../palette.js';
import { idHash } from '../world/hash.js';
import { damp, type ActorContext } from './assets.js';
import { MonsterView } from './monster-base.js';

const SOIL = [PALETTE.dirt, PALETTE.soilLight, PALETTE.soilDark] as const;
const STONE = [PALETTE.stoneDust, PALETTE.stone, PALETTE.dirt] as const;
/** Seconds before its scarecrow climbs out that a climber grave starts to tremble. */
const TREMBLE = 1.4;

/**
 * A headstone that cracks up out of the soil, leans at its own angle, trembles before a
 * scarecrow climbs out, and crumbles back into the ground when a later run passes.
 */
export class GraveView extends MonsterView {
  private readonly stone: THREE.Mesh;
  private readonly mound: THREE.Mesh;
  private readonly stoneMat: THREE.MeshStandardMaterial;
  private readonly lean: { x: number; z: number };
  private readonly size: number;
  private opened = 0;

  constructor(ctx: ActorContext, foe: Foe) {
    super(ctx, foe);
    const { assets } = ctx;
    const variant = Math.floor(idHash(foe.look, 5) * assets.headstones.length);
    this.size = 0.85 + idHash(foe.look, 6) * 0.35;
    const grey = 0.85 + idHash(foe.look, 7) * 0.25;
    this.stoneMat = this.material({
      vertexColors: true,
      color: new THREE.Color(PALETTE.stone).multiplyScalar(grey),
      roughness: 0.95,
      metalness: 0,
    });
    this.stone = new THREE.Mesh(assets.headstones[variant]!, this.stoneMat);
    this.mound = new THREE.Mesh(assets.mound, this.own(new THREE.MeshStandardMaterial({ vertexColors: true, color: PALETTE.soilLight, roughness: 1 })));
    this.lean = { x: (idHash(foe.look, 8) - 0.5) * 0.28, z: (idHash(foe.look, 9) - 0.5) * 0.3 };
    this.body.add(this.stone, this.mound);
    this.body.scale.setScalar(this.size);
  }

  update(foe: Foe, dt: number, now: number): void {
    const spec = FOES.grave;
    this.place(foe, dt, null, 0);
    const h = HEADSTONE.height;
    let sink = 0;
    let shake = 0;
    let tilt = 0;
    let mound = 1;
    let shrink = 1;
    if (foe.phase === 'rising') {
      const p = Math.min(1, foe.phaseT / spec.riseTime);
      // Cracks up through the soil: a jerky climb that settles at the end.
      const steps = Math.floor(p * 5) / 5;
      const e = 1 - Math.pow(1 - (0.6 * p + 0.4 * steps), 2.2);
      sink = (1 - e) * (h + 0.1);
      shake = (1 - p) * 0.06;
      mound = 0.3 + 0.7 * Math.min(1, p * 1.6);
      if (p < 0.9 && rand() < 0.75) this.soil(foe, 0.45 * this.size, SOIL, 2.6, 0.12);
      if (p < 0.9 && rand() < 0.25) this.soil(foe, 0.3 * this.size, STONE, 1.6, 0.07);
    } else if (foe.phase === 'active') {
      // A climber trembles while its scarecrow pushes up from below, then the mound lies open.
      const waiting = foe.attacks === 0;
      if (waiting && foe.attackT < TREMBLE) {
        const k = 1 - Math.max(0, foe.attackT) / TREMBLE;
        shake = 0.025 + 0.05 * k;
        if (rand() < 0.5 * k) this.soil(foe, 0.6 * this.size, SOIL, 2.2, 0.1);
      }
      if (!waiting) this.opened = damp(this.opened, 1, 3, dt);
      mound = 1 - 0.35 * this.opened;
    } else {
      // Crumbling: whole until its turn in the stagger, then it breaks and sinks.
      const p = Math.max(0, Math.min(1, foe.phaseT / spec.dieTime));
      tilt = 0.7 * p * p;
      sink = p * p * (h + 0.15);
      shrink = 1 - 0.25 * p;
      shake = p > 0 && p < 0.5 ? 0.05 : 0;
      mound = 1 - 0.6 * p;
      if (p > 0 && p < 0.7 && rand() < 0.8) this.soil(foe, 0.35 * this.size, STONE, 2.4, 0.11);
    }
    const j = this.joltOffset(dt);
    this.body.position.set(j.x + Math.sin(now * 47 + foe.look) * shake, 0, j.z + Math.cos(now * 39 + foe.look) * shake);
    this.stone.position.y = -sink;
    this.stone.rotation.set(this.lean.x + tilt, 0, this.lean.z + tilt * 0.4);
    this.stone.scale.set(shrink, shrink, shrink);
    this.mound.scale.set(1, mound, 1);
    this.finish(foe, now, 1.6 * this.size, 0, h * this.size);
    // The stone's own shadow fades as it sinks.
    (this.shadow.material as THREE.MeshBasicMaterial).opacity *= Math.max(0, 1 - sink / h) * 0.8;
  }
}
