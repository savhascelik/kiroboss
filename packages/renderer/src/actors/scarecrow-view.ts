import { FOES, type Foe } from '@kiro-boss/game-engine';
import * as THREE from 'three';
import { rand } from '../fx/random.js';
import { SCARECROW_HEAD_Y, SCYTHE_HAND } from '../geometry/scarecrow.js';
import { PALETTE } from '../palette.js';
import { idHash } from '../world/hash.js';
import { damp, easeOutBack, glowSprite, type ActorContext } from './assets.js';
import { MonsterView } from './monster-base.js';

const SOIL = [PALETTE.dirt, PALETTE.soilLight, PALETTE.soilDark] as const;
const SCALE = 0.95;
/** Scythe angles about the hand: resting low, raised back for the wind-up, swung through. */
const REST = 0.35;
const RAISED = -1.9;
const THROUGH = 1.5;

/** Scythe angle for the foe's current wind-up progress, or null when it is not winding up. */
export function scythePose(foe: Foe): number | null {
  const attack = foe.attack;
  if (!attack || attack.kind !== 'scythe' || foe.frozen > 0 || !(attack.duration > 0)) return null;
  const p = Math.min(1, Math.max(0, attack.t / attack.duration));
  if (p < 0.8) return REST + (RAISED - REST) * Math.sin((p / 0.8) * Math.PI * 0.5);
  return RAISED + (THROUGH - RAISED) * ((p - 0.8) / 0.2);
}

/**
 * A ragged scarecrow on its pole that climbs out of a grave, shuffles after the heroes
 * with a stiff hop, raises its scythe high before it swings, and folds over when harvested.
 */
export class ScarecrowView extends MonsterView {
  private readonly scythe = new THREE.Group();
  private readonly hat: THREE.Mesh;
  private readonly coat: THREE.Mesh;
  private readonly eyes: THREE.Sprite;
  private swing = REST;

  constructor(ctx: ActorContext, foe: Foe) {
    super(ctx, foe);
    const { assets } = ctx;
    const g = assets.scarecrow;
    const wood = this.material({ color: PALETTE.wood, roughness: 0.9 });
    const rag = new THREE.Color(PALETTE.rag).offsetHSL((idHash(foe.look, 3) - 0.5) * 0.08, 0, (idHash(foe.look, 4) - 0.5) * 0.08);
    this.coat = new THREE.Mesh(g.coat, this.material({ vertexColors: true, color: rag, roughness: 1, side: THREE.DoubleSide }));
    const head = new THREE.Mesh(g.head, this.material({ map: assets.sack, roughness: 1 }));
    this.hat = new THREE.Mesh(g.hat, this.material({ color: 0x2a221e, roughness: 0.95, side: THREE.DoubleSide }));
    this.body.add(new THREE.Mesh(g.frame, wood), this.coat, head, this.hat);
    // A faint ember glow behind the stitched eyes.
    this.eyes = glowSprite(assets, PALETTE.face, 0.3);
    this.eyes.position.set(0, SCARECROW_HEAD_Y + 0.02, 0.24);
    this.eyes.scale.setScalar(0.5);
    this.body.add(this.eyes);
    const handle = new THREE.Mesh(g.scytheHandle, wood);
    const blade = new THREE.Mesh(g.scytheBlade, this.material({ color: PALETTE.blade, roughness: 0.35, metalness: 0.7 }));
    this.scythe.add(handle, blade);
    this.scythe.position.set(SCYTHE_HAND.x, SCYTHE_HAND.y, SCYTHE_HAND.z);
    // Blade points forward, past the scarecrow's face.
    this.scythe.rotation.y = Math.PI / 2;
    this.body.add(this.scythe);
    this.body.scale.setScalar(SCALE);
  }

  update(foe: Foe, dt: number, now: number, faceToward: { x: number; z: number } | null): void {
    const spec = FOES.scarecrow;
    this.place(foe, dt, faceToward, 2.5);
    let y = 0;
    let lean = 0;
    let roll = Math.sin(now * 1.3 + foe.look) * 0.05;
    let squash = 1;
    let glow = 0.3;
    if (foe.phase === 'rising') {
      // Climbs out: pushed up from below, leaning forward, wobbling as it frees itself.
      const p = Math.min(1, foe.phaseT / spec.riseTime);
      y = -2.3 * SCALE * (1 - easeOutBack(Math.min(1, p * 1.1)));
      lean = 0.55 * (1 - p);
      roll = Math.sin(now * 16) * 0.12 * (1 - p);
      glow = 0.3 * p;
      if (p < 0.85 && rand() < 0.8) this.soil(foe, 0.5, SOIL, 2.8, 0.13);
    } else if (foe.phase === 'active') {
      if (foe.frozen <= 0) {
        // A stiff hop on its one pole.
        const hop = Math.max(0, Math.sin(foe.age * 4.2 + foe.look));
        y = hop * 0.14;
        squash = 1 - (hop < 0.08 ? 0.05 : 0);
      }
      const pose = scythePose(foe);
      if (pose !== null) lean = pose < 0 ? -0.08 : 0.12;
    } else {
      // Harvested: folds over backward and sinks into the soil.
      const p = Math.min(1, foe.phaseT / spec.dieTime);
      lean = -1.25 * p * p;
      y = -0.6 * p;
      squash = 1 - 0.3 * p;
      glow = 0.3 * (1 - p);
    }
    const pose = foe.phase === 'active' ? scythePose(foe) : null;
    // Fast through the swing, slow back to rest.
    this.swing = pose !== null ? pose : damp(this.swing, REST, 4, dt);
    this.scythe.rotation.z = this.swing;
    this.coat.rotation.x = Math.sin(now * 2.1 + foe.look) * 0.04;
    this.hat.rotation.z = Math.sin(now * 1.7 + foe.look) * 0.05;
    this.eyes.material.opacity = glow * (0.8 + 0.2 * Math.sin(now * 9 + foe.look));
    const j = this.joltOffset(dt);
    this.body.position.set(j.x, y, j.z);
    this.body.rotation.set(lean, 0, roll);
    this.body.scale.set(SCALE, SCALE * squash * j.squash, SCALE);
    this.finish(foe, now, 1.8, Math.max(0, y), 1.4);
  }
}
