import { BOSS_SLAM_RADIUS, NOVA_RADIUS, STYLES, type FxEvent, type World } from '@kiro-boss/game-engine';
import { PALETTE } from '../palette.js';
import type { RendererListener } from '../types.js';
import type { ParticleSystem } from './particles.js';
import { jitter, rand } from './random.js';
import type { StrikeFx } from './strikes.js';
import { playCharge, playClash, playContribution, type Burst } from './duel-fx.js';

export interface DirectorTargets {
  glow: ParticleSystem;
  dust: ParticleSystem;
  strikes: StrikeFx;
  shake(amount: number): void;
  heroColor(heroId: number): { blade: number; rim: number } | null;
  flashHero(heroId: number, amount: number): void;
  listener: RendererListener;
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
      this.play(world, record.fx);
    }
  }

  private readonly burstFn: Burst = (sys, x, y, z, n, speed, color, opts) => this.burst(sys, x, y, z, n, speed, color, opts);
  private burst(sys: ParticleSystem, x: number, y: number, z: number, n: number, speed: number, color: number, opts: { up?: number; gravity?: number; size?: number; life?: number } = {}): void {
    for (let i = 0; i < n; i++) {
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
      case 'strike': {
        const hero = world.heroes.find((h) => h.id === fx.heroId);
        const color = this.t.heroColor(fx.heroId)?.blade ?? PALETTE.frost;
        const hx = hero?.pos.x ?? fx.x;
        const hz = hero?.pos.z ?? fx.z;
        const mirror = (hero?.strikes ?? 0) % 2 === 1;
        if (fx.style === 'blade') strikes.arc(hx, 0.85, hz, fx.facing, color, 1.45, mirror ? 0.25 : -0.25, mirror);
        if (fx.style === 'swift') {
          strikes.arc(hx, 0.8, hz, fx.facing, color, 1.15, 0.45, false);
          strikes.arc(hx, 0.95, hz, fx.facing, 0xffffff, 1.0, -0.45, true);
        }
        if (fx.style === 'nova') {
          strikes.ring(fx.x, fx.z, color, STYLES.nova.splash + 0.4, 0.4, 0.06, 0.4);
          this.burst(glow, fx.x, 0.1, fx.z, 26, 3.5, PALETTE.frostDeep, { up: 2.4, size: 0.14 });
        }
        if (fx.style === 'lance') {
          const len = Math.hypot(fx.x - hx, fx.z - hz) + 0.8;
          strikes.lance(hx, 0.8, hz, fx.facing, color, len);
        }
        strikes.flash(fx.x, 0.9, fx.z, fx.crit ? 0xffffff : color, fx.crit ? 2.2 : 1.1);
        this.burst(glow, fx.x, 0.9, fx.z, fx.crit ? 30 : 12, fx.crit ? 6 : 4, PALETTE.frost, { size: 0.09 });
        if (fx.crit) {
          strikes.ring(fx.x, fx.z, 0xffffff, 1.6, 0.25, 0.9, 0.35);
          this.t.shake(0.18);
        }
        this.t.listener.onFx?.('strike', { style: fx.style, crit: fx.crit });
        return;
      }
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
        const y = fx.kind === 'wisp' ? 1.2 : boss ? 1.6 : 0.6;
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
        for (let i = 0; i < 90; i++) {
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
          for (let i = 0; i < 40; i++) {
            const a = (i / 40) * Math.PI * 6;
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
          for (let i = 0; i < 36; i++) {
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
      case 'pause':
      case 'resume':
        this.t.listener.onFx?.(fx.type, {});
        return;
    }
  }
}
