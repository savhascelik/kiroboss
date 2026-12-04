import { leadHero, type FxEvent, type World } from '@kiro-boss/game-engine';
import { PALETTE } from '../palette.js';
import type { DirectorTargets } from './director.js';
import type { ParticleSystem } from './particles.js';
import { jitter, rand } from './random.js';
export type Burst = (
  sys: ParticleSystem,
  x: number,
  y: number,
  z: number,
  n: number,
  speed: number,
  color: number,
  opts?: { up?: number; gravity?: number; size?: number; life?: number },
) => void;
type Of<T extends FxEvent['type']> = Extract<FxEvent, { type: T }>;
/** Warm gold of a git contribution: the quiet reward for real committed work. */
const GOLD = 0xf5cf4f;
/** One spirit striking another: a crescent blade, plus a frost lance and burst when charged. */
export function playClash(t: DirectorTargets, burst: Burst, world: World, fx: Of<'clash'>): void {
  const { glow, strikes } = t;
  const from = world.heroes.find((h) => h.id === fx.heroId);
  const hx = from?.pos.x ?? fx.x;
  const hz = from?.pos.z ?? fx.z;
  const color = t.heroColor(fx.heroId)?.blade ?? PALETTE.frost;
  const mirror = (from?.strikes ?? 0) % 2 === 1;
  strikes.arc(hx, 0.85, hz, fx.facing, color, 1.5, mirror ? 0.25 : -0.25, mirror);
  strikes.flash(fx.x, 0.9, fx.z, color, fx.frost ? 2.4 : 1.2);
  burst(glow, fx.x, 0.9, fx.z, 12, 4, color, { size: 0.09 });
  t.flashHero(fx.targetId, fx.frost ? 1.2 : 0.7);
  if (fx.frost) {
    const len = Math.hypot(fx.x - hx, fx.z - hz) + 0.6;
    strikes.lance(hx, 0.8, hz, fx.facing, PALETTE.frost, len);
    strikes.ring(fx.x, fx.z, PALETTE.frost, 1.6 + fx.damage / 20, 0.55, 0.06, 0.7);
    strikes.ring(fx.x, fx.z, PALETTE.frostDeep, 1 + fx.damage / 40, 0.4, 0.5, 0.4);
    burst(glow, fx.x, 0.4, fx.z, 18 + fx.damage, 4.5, PALETTE.frostDeep, { up: 2.2, size: 0.13, life: 0.8 });
    t.shake(0.2 + Math.min(0.4, fx.damage / 75));
  } else {
    t.shake(0.08);
  }
  t.listener.onFx?.('clash', { frost: fx.frost, value: fx.damage });
}
/** A harvested duel pumpkin charges the spirit: motes rise around it in its own color. */
export function playCharge(t: DirectorTargets, world: World, fx: Of<'charge'>): void {
  const hero = world.heroes.find((h) => h.id === fx.heroId);
  const color = t.heroColor(fx.heroId)?.rim ?? PALETTE.code;
  t.flashHero(fx.heroId, 0.5);
  if (hero) {
    const n = 10 + fx.charge * 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      t.glow.emit({
        x: hero.pos.x + Math.sin(a) * 0.65,
        y: 0.15 + rand() * 0.3,
        z: hero.pos.z + Math.cos(a) * 0.65,
        vx: jitter(0.2),
        vy: 1.3 + rand() * 1.2,
        life: 0.9,
        size: 0.1,
        grow: 0.3,
        color: i % 3 === 0 ? 0xffffff : color,
        drag: 1.2,
      });
    }
  }
  t.listener.onFx?.('charge', { value: fx.charge });
}
/** Git work counted at Stop: a quiet golden harvest burst around the hero. */
export function playContribution(t: DirectorTargets, burst: Burst, world: World, fx: Of<'contribution'>): void {
  const hero = (fx.heroId !== null ? world.heroes.find((h) => h.id === fx.heroId) : null) ?? leadHero(world);
  if (hero) {
    const { x, z } = hero.pos;
    t.strikes.ring(x, z, GOLD, 3.4, 1.1, 0.06, 0.45);
    t.strikes.flash(x, 1, z, GOLD, 3, 0.45);
    burst(t.glow, x, 0.4, z, 40, 3, GOLD, { up: 1.8, size: 0.15, life: 1.1 });
    t.flashHero(hero.id, 1);
  }
  t.listener.onFx?.('contribution', { value: fx.value });
}
