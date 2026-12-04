import { leadHero, type FxEvent, type World } from '@kiro-boss/game-engine';
import { PALETTE } from '../palette.js';
import type { RendererListener } from '../types.js';
import { glowCount } from './feel.js';
import type { ParticleSystem } from './particles.js';
import { jitter, rand } from './random.js';

type Of<T extends FxEvent['type']> = Extract<FxEvent, { type: T }>;
export type FieldLifeFx = Of<'essence' | 'crumble' | 'midnight'>;

/** Most motes one essence pickup draws: it stays a quiet trickle, never a number. */
const ESSENCE_MOTES = 9;
/** Dim cold blue: drawn additively it reads as a faint haze, not a glow. */
const MIST = 0x1c2338;

/**
 * Field-life effects: graves crumbling into soil and stone dust (each on its turn in the
 * stagger), dim frost motes drifting into the hero for essence, and a cold breath of mist
 * when midnight falls. Small and quiet: essence is never shown as a number.
 */
export class FieldFx {
  private clock = 0;
  private readonly pending: Array<{ at: number; x: number; z: number }> = [];

  constructor(
    private readonly glow: ParticleSystem,
    private readonly dust: ParticleSystem,
    private readonly listener: RendererListener,
  ) {}

  play(world: World, fx: FieldLifeFx): void {
    switch (fx.type) {
      case 'crumble':
        this.pending.push({ at: this.clock + Math.max(0, fx.delay), x: fx.x, z: fx.z });
        return;
      case 'essence':
        return this.essence(world, fx);
      case 'midnight':
        if (fx.on) this.mist(world);
        this.listener.onFx?.('midnight', { value: fx.on ? 1 : 0 });
        return;
    }
  }

  /** Advances scheduled crumbles by scene seconds. */
  update(dt: number): void {
    this.clock += Math.max(0, dt);
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const c = this.pending[i]!;
      if (c.at > this.clock) continue;
      this.pending.splice(i, 1);
      this.crumble(c.x, c.z);
    }
  }

  /** Drops scheduled effects (a different World is about to be drawn). */
  reset(): void {
    this.pending.length = 0;
  }

  private crumble(x: number, z: number): void {
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2;
      const v = 0.6 + rand() * 1.8;
      const stone = i % 3 !== 0;
      this.dust.emit({
        x: x + jitter(0.35),
        y: 0.2 + rand() * 0.7,
        z: z + jitter(0.25),
        vx: Math.sin(a) * v,
        vy: 0.6 + rand() * 1.8,
        vz: Math.cos(a) * v,
        life: 0.8 + rand() * 0.6,
        size: stone ? 0.07 + rand() * 0.09 : 0.12 + rand() * 0.1,
        color: stone ? (rand() < 0.5 ? PALETTE.stoneDust : PALETTE.stone) : PALETTE.dirt,
        gravity: stone ? 9 : 3,
        drag: stone ? 1 : 2.5,
      });
    }
    this.listener.onFx?.('crumble', {});
  }

  private essence(world: World, fx: Of<'essence'>): void {
    const hero = world.heroes.find((h) => h.id === fx.heroId) ?? leadHero(world);
    const toX = hero?.pos.x ?? fx.x;
    const toZ = hero?.pos.z ?? fx.z;
    const n = glowCount(Math.min(ESSENCE_MOTES, 2 + fx.value));
    for (let i = 0; i < n; i++) {
      const life = 0.7 + rand() * 0.35;
      const x = fx.x + jitter(0.4);
      const z = fx.z + jitter(0.4);
      this.glow.emit({
        x,
        y: 0.5 + rand() * 0.5,
        z,
        vx: (toX - x) / life,
        vy: 0.5 + rand() * 0.3,
        vz: (toZ - z) / life,
        life,
        size: 0.08 + rand() * 0.04,
        grow: 0.3,
        color: i % 2 ? PALETTE.essence : PALETTE.frost,
        drag: 0,
      });
    }
    this.listener.onFx?.('essence', {});
  }

  /** A low, faint cold haze rolling out over the soil around the lead hero as midnight falls. */
  private mist(world: World): void {
    const lead = leadHero(world);
    const cx = lead?.pos.x ?? 0;
    const cz = lead?.pos.z ?? 0;
    for (let i = 0, n = glowCount(48); i < n; i++) {
      const a = rand() * Math.PI * 2;
      const r = 2 + rand() * 9;
      this.glow.emit({
        x: cx + Math.sin(a) * r,
        y: 0.15 + rand() * 0.3,
        z: cz + Math.cos(a) * r,
        vx: Math.sin(a) * 0.4,
        vy: 0.04,
        vz: Math.cos(a) * 0.4,
        life: 2.4 + rand() * 1.2,
        size: 0.9 + rand() * 0.6,
        grow: 1.8,
        color: MIST,
        drag: 0.5,
      });
    }
  }
}
