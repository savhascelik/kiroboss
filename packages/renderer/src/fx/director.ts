import { BOSS_SLAM_RADIUS, NOVA_RADIUS, type FoeAttack, type FxEvent, type World } from '@kiro-boss/game-engine';
import { PALETTE } from '../palette.js';
import type { RendererListener } from '../types.js';
import { playCombatFx } from './combat-fx.js';
import type { FieldFx } from './field-fx.js';
import { glowCount } from './feel.js';
import type { ParticleSystem } from './particles.js';
import { jitter, rand } from './random.js';
import type { StrikeFx } from './strikes.js';
import { playCharge, playClash, playContribution, playKnockout, playWeaponClash, type Burst } from './duel-fx.js';
import { playStrike } from './techniques.js';
import { playPeakAttack, playWeaponShift } from './weapon-fx.js';

export interface DirectorTargets {
  glow: ParticleSystem;
  dust: ParticleSystem;
  strikes: StrikeFx;
  shake(amount: number): void;
  heroColor(heroId: number): { blade: number; rim: number } | null;
  flashHero(heroId: number, amount: number): void;
  /** Knocks a foe view back along a strike: strength 1, more for heavy hits. */
  joltFoe(foeId: number, facing: number, strength: number): void;
  /** The attack a foe wound up most recently, so its resolution can be drawn in shape. */
  attackOf(foeId: number): FoeAttack | null;
  /** Crumbling graves, essence motes and the fall of midnight. */
  field: FieldFx;
  listener: RendererListener;
  /** Sees every effect first: the camera director and the word layers listen here. */
  notice(world: World, fx: FxEvent): void;
}

/** Turns the engine's effect log into particles, swooshes, shakes and sound cues. */
export class FxDirector {
  private lastSeq = 0;

  constructor(private readonly t: DirectorTargets) {}

  /** Moves the cursor to seq, so effects logged before a world swap are not replayed. */
  reset(seq: number): void {
    this.lastSeq = seq;
  }
  consume(world: World): void {
    for (const record of world.fx) {
      if (record.seq <= this.lastSeq) continue;
      this.lastSeq = record.seq;
      this.t.notice(world, record.fx);
      this.play(world, record.fx);
    }
  }

  private readonly burstFn: Burst = (sys, x, y, z, n, speed, color, opts) => this.burst(sys, x, y, z, n, speed, color, opts);
  private burst(sys: ParticleSystem, x: number, y: number, z: number, n: number, speed: number, color: number, opts: { up?: number; gravity?: number; size?: number; life?: number } = {}): void {
    const count = sys === this.t.glow ? glowCount(n) : n;
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const v = speed * (0.4 + rand() * 0.8);
      sys.emit({
        x, y, z,
        vx: Math.sin(a) * v,
        vy: (opts.up ?? 1) * (0.5 + rand() * 1.5) * speed * 0.6,
        vz: Math.cos(a) * v,
        life: (opts.life ?? 0.6) * (0.6 + rand() * 0.6),
        size: (opts.size ?? 0.12) * (0.6 + rand() * 0.8),
        grow: 0.3,
        color,
        gravity: opts.gravity ?? 0,
        drag: 2.5,
      });
    }
  }

  private play(world: World, fx: FxEvent): void {
    const { glow, dust, strikes } = this.t;
    switch (fx.type) {
      case 'strike':
        return playStrike(this.t, this.burstFn, world, fx);
      case 'dash':
        this.burst(glow, fx.x, 0.5, fx.z, 10, 2.2, this.t.heroColor(fx.heroId)?.rim ?? PALETTE.frost, { size: 0.12, life: 0.45 });
        this.t.listener.onFx?.('dash', {});
        return;
      case 'spawn': {
        const boss = fx.kind === 'boss';
        this.burst(dust, fx.x, 0.1, fx.z, boss ? 70 : 18, boss ? 6 : 3, PALETTE.dirt, { gravity: 9, size: boss ? 0.22 : 0.13, life: 1.1 });
        if (boss) {
          strikes.ring(fx.x, fx.z, PALETTE.face, 7, 1.1);
          strikes.flash(fx.x, 1.6, fx.z, PALETTE.face, 7, 0.6);
          this.t.shake(0.55);
        }
        this.t.listener.onFx?.('spawn', { kind: fx.kind });
        return;
      }
      case 'harvest': {
        const boss = fx.kind === 'boss';
        const y = fx.kind === 'wisp' || fx.kind === 'crow' ? 1.2 : fx.kind === 'scarecrow' ? 1.3 : boss ? 1.6 : 0.6;
        this.burst(dust, fx.x, y, fx.z, boss ? 80 : 22, boss ? 7 : 4, PALETTE.chunk, { gravity: 11, size: boss ? 0.24 : 0.15, life: 1.2, up: 1.6 });
        this.burst(dust, fx.x, y, fx.z, boss ? 30 : 8, 3, 0xf1e3c4, { gravity: 9, size: 0.07, life: 1 });
        this.burst(glow, fx.x, y, fx.z, boss ? 40 : 10, boss ? 5 : 2.5, PALETTE.face, { size: 0.2, life: 0.5 });
        strikes.flash(fx.x, y, fx.z, PALETTE.faceHot, boss ? 5 : 1.2, boss ? 0.45 : 0.18);
        if (boss) {
          strikes.ring(fx.x, fx.z, PALETTE.code, 9, 1.2);
          this.t.shake(0.7);
        }
        this.t.listener.onFx?.('harvest', { kind: fx.kind, value: fx.value });
        return;
      }
      case 'collect':
        this.t.flashHero(fx.heroId, fx.value > 0 ? 0.55 : 0.2);
        this.t.listener.onFx?.('collect', { value: fx.value });
        return;
      case 'slam':
        strikes.ring(fx.x, fx.z, 0xff7a3a, BOSS_SLAM_RADIUS * 1.15, 0.6);
        strikes.ring(fx.x, fx.z, PALETTE.face, BOSS_SLAM_RADIUS * 0.7, 0.4, 0.3);
        this.burst(dust, fx.x, 0.1, fx.z, 60, 7, PALETTE.dirt, { gravity: 10, size: 0.2, life: 1 });
        this.t.shake(0.65);
        this.t.listener.onFx?.('slam', {});
        return;
      case 'nova':
        strikes.ring(fx.x, fx.z, PALETTE.frost, NOVA_RADIUS, 0.8);
        strikes.ring(fx.x, fx.z, PALETTE.frostDeep, NOVA_RADIUS * 0.6, 0.6, 0.4);
        strikes.flash(fx.x, 1, fx.z, PALETTE.frost, 6, 0.4);
        for (let i = 0, n = glowCount(90); i < n; i++) {
          const a = rand() * Math.PI * 2;
          const r = rand() * NOVA_RADIUS;
          glow.emit({ x: fx.x + Math.sin(a) * r, y: 0.1, z: fx.z + Math.cos(a) * r, vy: 2 + rand() * 4, life: 0.9, size: 0.12, grow: 0.2, color: i % 3 ? PALETTE.frost : 0xffffff, drag: 1.5 });
        }
        this.t.shake(0.25);
        this.t.listener.onFx?.('nova', {});
        return;
      case 'seed':
        this.burst(dust, fx.x, 0.1, fx.z, 10, 1.6, PALETTE.dirt, { gravity: 8, size: 0.1 });
        this.burst(glow, fx.x, 0.3, fx.z, 8, 1.2, 0xf4ead2, { size: 0.12 });
        this.t.listener.onFx?.('seed', {});
        return;
      case 'empower': {
        const hero = world.heroes.find((h) => h.id === fx.heroId);
        this.t.flashHero(fx.heroId, 1.2);
        if (hero) {
          for (let i = 0, n = glowCount(40); i < n; i++) {
            const a = (i / n) * Math.PI * 6;
            glow.emit({ x: hero.pos.x + Math.sin(a) * 0.8, y: 0.1 + i * 0.04, z: hero.pos.z + Math.cos(a) * 0.8, vy: 1.6, vx: jitter(0.4), life: 0.9, size: 0.14, color: PALETTE.frost, drag: 1 });
          }
        }
        this.t.listener.onFx?.('empower', {});
        return;
      }
      case 'heroJoin':
      case 'heroLeave': {
        const hero = world.heroes.find((h) => h.id === fx.heroId);
        const color = this.t.heroColor(fx.heroId)?.rim ?? PALETTE.code;
        if (hero) {
          for (let i = 0, n = glowCount(36); i < n; i++) {
            glow.emit({ x: hero.pos.x + jitter(0.9), y: rand() * 0.4, z: hero.pos.z + jitter(0.9), vy: 1.5 + rand() * 2.5, life: 1.1, size: 0.13, color, drag: 0.6 });
          }
        }
        this.t.listener.onFx?.(fx.type, {});
        return;
      }
      case 'clash':
        return playClash(this.t, this.burstFn, world, fx);
      case 'charge':
        return playCharge(this.t, world, fx);
      case 'contribution':
        return playContribution(this.t, this.burstFn, world, fx);
      case 'weaponShift':
        return playWeaponShift(this.t, world, fx);
      case 'weaponClash':
        return playWeaponClash(this.t, this.burstFn, fx);
      case 'peakAttack':
        return playPeakAttack(this.t, this.burstFn, world, fx);
      case 'knockout':
        return playKnockout(this.t, this.burstFn, world, fx);
      case 'telegraph':
      case 'foeAttack':
      case 'heroHit':
      case 'dodge':
      case 'counter':
      case 'steal':
      case 'recover':
        return playCombatFx(this.t, this.burstFn, world, fx);
      case 'essence':
      case 'crumble':
      case 'midnight':
        return this.t.field.play(world, fx);
      case 'headline':
        this.t.listener.onFx?.('headline', { word: fx.word });
        return;
      case 'whisper':
        // Words are drawn by the word layers; whispers stay silent.
        return;
      case 'pause':
      case 'resume':
        this.t.listener.onFx?.(fx.type, {});
        return;
    }
  }
}
