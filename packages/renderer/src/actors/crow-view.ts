import { FOES, type Foe } from '@kiro-boss/game-engine';
import * as THREE from 'three';
import { jitter, rand } from '../fx/random.js';
import { PALETTE } from '../palette.js';
import { idHash } from '../world/hash.js';
import { damp, type ActorContext } from './assets.js';
import { MonsterView } from './monster-base.js';

/** Cruising height above the field. */
const FLY = 1.35;

/** Height and wing beat of a crow at this moment: cruising, climbing before a swoop, diving through it. */
export function crowFlight(foe: Foe, now: number): { y: number; flap: number; pitch: number } {
  const bob = Math.sin(now * 2.3 + foe.look * 3) * 0.12;
  const attack = foe.attack;
  if (attack && attack.kind === 'swoop' && foe.frozen <= 0 && attack.duration > 0) {
    const p = Math.min(1, Math.max(0, attack.t / attack.duration));
    if (p < 0.75) return { y: FLY + bob + 0.7 * (p / 0.75), flap: 1.6, pitch: -0.25 };
    // Wings folded, diving at the hero.
    const d = (p - 0.75) / 0.25;
    return { y: FLY + 0.7 - (FLY + 0.25) * d, flap: 0.15, pitch: 0.7 };
  }
  return { y: FLY + bob, flap: 1, pitch: 0 };
}

/** A crow: a dark silhouette that beats its wings on a sine, circles, climbs and dives. */
export class CrowView extends MonsterView {
  private readonly left: THREE.Mesh;
  private readonly right: THREE.Mesh;
  private readonly beat: number;
  private y = 0.2;
  private pitch = 0;
  private spin = 0;

  constructor(ctx: ActorContext, foe: Foe) {
    super(ctx, foe);
    const g = ctx.assets.crow;
    const feathers = this.material({ color: PALETTE.crow, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide });
    const body = new THREE.Mesh(g.body, feathers);
    const beak = new THREE.Mesh(g.beak, this.material({ color: PALETTE.beak, roughness: 0.7 }));
    this.right = new THREE.Mesh(g.wing, feathers);
    this.left = new THREE.Mesh(g.wing, feathers);
    this.left.scale.x = -1;
    this.right.position.set(0.08, 0.04, 0);
    this.left.position.set(-0.08, 0.04, 0);
    this.body.add(body, beak, this.left, this.right);
    this.beat = 12 + idHash(foe.look, 3) * 4;
    this.body.scale.setScalar(1.25);
  }

  update(foe: Foe, dt: number, now: number, faceToward: { x: number; z: number } | null): void {
    const spec = FOES.crow;
    this.place(foe, dt, faceToward, 5);
    const flight = crowFlight(foe, now);
    let target = flight.y;
    let flap = flight.flap;
    let pitch = flight.pitch;
    let shrink = 1;
    if (foe.phase === 'rising') {
      // Takes off from the soil with fast, hard beats.
      const p = Math.min(1, foe.phaseT / spec.riseTime);
      target = 0.15 + (flight.y - 0.15) * p;
      this.y = target;
      flap = 2;
      pitch = -0.4 * (1 - p);
    } else if (foe.phase === 'dying') {
      // Tumbles down, shedding a few dark feathers.
      const p = Math.min(1, foe.phaseT / spec.dieTime);
      target = Math.max(0.1, this.y - 4 * dt);
      this.spin += dt * 9;
      flap = 0.2;
      shrink = 1 - p * 0.7;
      if (rand() < 0.5) this.feather(foe);
    }
    this.y = foe.phase === 'active' ? damp(this.y, target, flight.flap < 0.5 ? 14 : 5, dt) : target;
    this.pitch = damp(this.pitch, pitch, 8, dt);
    const wing = Math.sin(now * this.beat * Math.min(1.6, flap) + foe.look) * 0.75 * Math.min(1, flap);
    const folded = flap < 0.5 ? 1.1 : 0;
    this.right.rotation.z = wing + folded;
    this.left.rotation.z = -wing - folded;
    const j = this.joltOffset(dt);
    this.body.position.set(j.x, this.y, j.z);
    this.body.rotation.set(this.pitch, 0, this.spin);
    this.body.scale.setScalar(1.25 * shrink);
    this.finish(foe, now, 0.9, this.y, 0);
  }

  private feather(foe: Foe): void {
    this.ctx.dust.emit({
      x: foe.pos.x + jitter(0.3),
      y: this.y,
      z: foe.pos.z + jitter(0.3),
      vx: jitter(1),
      vy: 0.5,
      vz: jitter(1),
      life: 0.9,
      size: 0.08,
      color: PALETTE.crow,
      gravity: 2,
      drag: 2,
    });
  }
}
