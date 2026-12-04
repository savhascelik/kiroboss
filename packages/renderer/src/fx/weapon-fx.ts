import { STYLES, type FxEvent, type World } from '@kiro-boss/game-engine';
import { PEAK_ATTACKS } from '@kiro-boss/protocol';
import { PALETTE } from '../palette.js';
import type { DirectorTargets } from './director.js';
import type { Burst } from './duel-fx.js';
import { jitter, rand } from './random.js';
type Of<T extends FxEvent['type']> = Extract<FxEvent, { type: T }>;
/**
 * The weapon family's own mark on every strike: the hammer shakes the ground in a wide ring,
 * the crescent leaves flowing arcs, the daggers two quick cuts, the lance one long thrust.
 */
export function weaponSwing(t: DirectorTargets, burst: Burst, fx: Of<'strike'>, hx: number, hz: number, color: number): void {
  const { strikes, glow, dust } = t;
  const side = fx.combo % 2 === 1;
  switch (fx.weapon) {
    case 'hammer':
      strikes.ring(fx.x, fx.z, color, STYLES.nova.splash + 0.4, 0.45, 0.06, 0.45);
      strikes.ring(fx.x, fx.z, PALETTE.frostDeep, STYLES.nova.splash * 0.6, 0.3, 0.3, 0.3);
      burst(glow, fx.x, 0.1, fx.z, 24, 3.5, PALETTE.frostDeep, { up: 2.4, size: 0.14 });
      burst(dust, fx.x, 0.1, fx.z, 14, 3, PALETTE.dirt, { gravity: 9, size: 0.12, life: 0.8 });
      t.shake(0.14);
      return;
    case 'crescent':
      strikes.arc(hx, 0.85, hz, fx.facing, color, 1.45, side ? 0.25 : -0.25, side);
      strikes.arc(hx, 0.95, hz, fx.facing, PALETTE.frost, 1.75, side ? 0.05 : -0.05, side);
      return;
    case 'daggers':
      strikes.arc(hx, 0.8, hz, fx.facing, color, 1.1, 0.5, false);
      strikes.arc(hx, 0.95, hz, fx.facing, 0xffffff, 0.95, -0.5, true);
      return;
    case 'lance': {
      const len = Math.hypot(fx.x - hx, fx.z - hz) + 0.9;
      strikes.lance(hx, 0.8, hz, fx.facing, color, len, 0.08);
      strikes.flash(hx + Math.sin(fx.facing) * len, 0.8, hz + Math.cos(fx.facing) * len, color, 0.8, 0.15);
      return;
    }
  }
}
/** A model change: frost shards burst from the old weapon while the new one forms. */
export function playWeaponShift(t: DirectorTargets, world: World, fx: Of<'weaponShift'>): void {
  const hero = world.heroes.find((h) => h.id === fx.heroId);
  const color = t.heroColor(fx.heroId)?.blade ?? PALETTE.frost;
  t.flashHero(fx.heroId, 0.8);
  if (hero) {
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      t.glow.emit({
        x: hero.pos.x + Math.sin(a) * 0.5,
        y: 0.7 + jitter(0.4),
        z: hero.pos.z + Math.cos(a) * 0.5,
        vx: Math.sin(a) * 2.2,
        vy: 0.6 + rand() * 1.4,
        vz: Math.cos(a) * 2.2,
        life: 0.6,
        size: 0.1,
        grow: 0.2,
        color: i % 4 === 0 ? 0xffffff : color,
        drag: 3,
      });
    }
    t.strikes.flash(hero.pos.x, 0.9, hero.pos.z, color, 1.6, 0.35);
  }
  t.listener.onFx?.('weaponShift', { weapon: fx.to });
}
/** The harvest charge released as the weapon's peak attack. */
export function playPeakAttack(t: DirectorTargets, burst: Burst, world: World, fx: Of<'peakAttack'>): void {
  const { strikes, glow, dust } = t;
  const from = world.heroes.find((h) => h.id === fx.heroId);
  const hx = from?.pos.x ?? fx.x;
  const hz = from?.pos.z ?? fx.z;
  const color = t.heroColor(fx.heroId)?.blade ?? PALETTE.frost;
  const range = PEAK_ATTACKS[fx.weapon].range;
  const reach = Math.min(range, Math.hypot(fx.x - hx, fx.z - hz) + 1.2);
  const dx = Math.sin(fx.facing);
  const dz = Math.cos(fx.facing);
  const power = 0.6 + fx.charge * 0.25;
  switch (fx.attack) {
    case 'fissure':
      // A ground crack runs from the hammer to the target, throwing soil up along it.
      strikes.lance(hx, 0.05, hz, fx.facing, PALETTE.frostDeep, reach, 0.16, 0.9);
      strikes.lance(hx, 0.08, hz, fx.facing, 0xffffff, reach, 0.05, 0.6);
      for (let i = 1; i <= 5; i++) {
        const d = (reach * i) / 5;
        burst(dust, hx + dx * d, 0.1, hz + dz * d, 10, 3, PALETTE.dirt, { gravity: 10, size: 0.14, life: 0.9, up: 1.8 });
      }
      strikes.ring(fx.x, fx.z, PALETTE.frostDeep, 2.6 * power, 0.7, 0.06, 0.7);
      t.shake(0.35 + fx.charge * 0.1);
      break;
    case 'frostArc':
      // A wide frost wave rolls forward in three growing arcs.
      for (let i = 0; i < 3; i++) {
        const d = (reach * (i + 1)) / 3.5;
        strikes.arc(hx + dx * d * 0.5, 0.7, hz + dz * d * 0.5, fx.facing, i === 1 ? 0xffffff : color, 1.4 + d * 0.5, 0, i === 1);
      }
      strikes.ring(fx.x, fx.z, PALETTE.frost, 2 * power, 0.55, 0.06, 0.7);
      t.shake(0.25);
      break;
    case 'shadowChain':
      // Three chained cuts crossing at the target from different angles.
      for (let i = 0; i < 3; i++) {
        const a = fx.facing + (i - 1) * 1.05;
        strikes.lance(fx.x - Math.sin(a) * 1.4, 0.8 + i * 0.12, fx.z - Math.cos(a) * 1.4, a, i === 1 ? 0xffffff : color, 2.8, 0.05, 0.3 + i * 0.08);
        strikes.flash(fx.x, 0.9, fx.z, color, 1.2 + i * 0.3, 0.2 + i * 0.08);
      }
      t.shake(0.22);
      break;
    case 'piercingLance':
      // One long beam that runs through the target and beyond.
      strikes.lance(hx, 0.85, hz, fx.facing, PALETTE.frost, range, 0.13, 0.45);
      strikes.lance(hx, 0.85, hz, fx.facing, 0xffffff, range, 0.04, 0.35);
      strikes.flash(hx + dx * range, 0.85, hz + dz * range, PALETTE.frost, 2, 0.3);
      t.shake(0.28);
      break;
  }
  if (fx.hit) {
    strikes.flash(fx.x, 0.9, fx.z, 0xffffff, 1.6 + fx.charge * 0.5, 0.3);
    burst(glow, fx.x, 0.5, fx.z, 16 + fx.charge * 8, 4.5, PALETTE.frostDeep, { up: 2, size: 0.13, life: 0.8 });
    t.flashHero(fx.targetId, 1.2);
  }
  t.listener.onFx?.('peakAttack', { weapon: fx.weapon, attack: fx.attack, value: fx.charge });
}
